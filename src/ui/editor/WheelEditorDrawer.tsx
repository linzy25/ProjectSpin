import React, { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import type {
  SourceColumnRule,
  SpinContext,
  SpinProject,
  SpinRecord,
  WheelConfig,
  WheelMode,
} from '../../core/types';
import { defaultWheelEngine } from '../../core/WheelEngine';
import {
  formatBackendAnnotatedValue,
  resolveTextItemRawValueLabel,
} from '../../core/valueFormat';
import { i18n } from '../../core/i18n';
import { DistributionPreviewChart } from './DistributionPreviewChart';
import { NumericWheelEditor } from './NumericWheelEditor';
import { SourceColumnRulesEditor } from './SourceColumnRulesEditor';
import { TextWheelEditor } from './TextWheelEditor';
import type { UpstreamVarItem } from './VariableChipBar';

export interface WheelEditorDrawerProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialWheel: WheelConfig;
  project: SpinProject;
  context: SpinContext;
  onSave: (wheel: WheelConfig) => void;
  onCancel: () => void;
}

/**
 * 全屏滑入式转盘编辑器抽屉
 * 统一承载基础信息编辑、文本盘（批量/逐项）与数字盘（预设曲线/实时预览/自定义公式）
 */
export const WheelEditorDrawer: React.FC<WheelEditorDrawerProps> = ({
  open,
  mode,
  initialWheel,
  project,
  context,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<WheelConfig>(initialWheel);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [simulatedVars, setSimulatedVars] = useState<Record<string, string | number>>({});
  const [focusRuleId, setFocusRuleId] = useState<string | null>(null);

  useEffect(() => {
    setDraft(initialWheel);
    setErrorMsg(null);
    setSimulatedVars({});
    setFocusRuleId(null);
  }, [initialWheel, open]);

  // 合并临时模拟前置变量，仅用于编辑器下方实时预览
  const previewContext = useMemo<SpinContext>(() => {
    const entries = Object.entries(simulatedVars);
    if (entries.length === 0) return context;

    const nextVars: Record<string, string | number> = {
      ...context.variables,
      ...simulatedVars,
    };
    const nextRecords: SpinRecord[] = [...context.records];

    for (const [wheelName, val] of entries) {
      const w = project.wheels.find((item) => item.name === wheelName);
      if (!w) continue;
      nextVars[w.id] = val;
      const catalogOpt = defaultWheelEngine
        .getWheelOptionCatalog(w, context)
        .find((opt) => String(opt.value) === String(val));
      const syntheticRecord: SpinRecord = {
        wheelId: w.id,
        wheelName: w.name,
        sliceId: `sim_${w.id}`,
        label: catalogOpt?.label ?? String(val),
        value: val,
        rawValueLabel: catalogOpt?.rawValueLabel,
        color: '#2F80ED',
        timestamp: Date.now(),
      };
      const idx = nextRecords.findIndex((r) => r.wheelId === w.id);
      if (idx >= 0) {
        nextRecords[idx] = syntheticRecord;
      } else {
        nextRecords.push(syntheticRecord);
      }
    }

    return { records: nextRecords, variables: nextVars };
  }, [context, simulatedVars, project.wheels]);

  // 实时用核心引擎计算预览（单一数据源，绝不在 UI 层重算权重）
  const resolvedPreview = useMemo(() => {
    const exists = project.wheels.some((w) => w.id === draft.id);
    const previewProject: SpinProject = {
      ...project,
      wheels: exists
        ? project.wheels.map((w) => (w.id === draft.id ? draft : w))
        : [...project.wheels, draft],
    };
    return defaultWheelEngine.resolveWheel(draft, previewProject, previewContext);
  }, [draft, project, previewContext]);

  // 收集可引用的其他转盘变量（带上本局已抽出的值及表面文字标注，直观方便调试）
  const availableVars = useMemo<UpstreamVarItem[]>(() => {
    const latestByWheelId = new Map<string, SpinRecord>();
    for (const rec of context.records) {
      latestByWheelId.set(rec.wheelId, rec);
    }

    return project.wheels
      .filter((w) => w.id !== draft.id && w.name.trim())
      .map((w) => {
        const rec = latestByWheelId.get(w.id);
        const currentValue = rec?.value ?? context.variables[w.name];
        const fallbackRaw =
          rec && !rec.rawValueLabel && w.mode === 'text'
            ? resolveTextItemRawValueLabel(rec.label, rec.value)
            : undefined;
        return {
          name: w.name,
          currentValue,
          currentLabel: rec?.label,
          currentRawValueLabel: rec?.rawValueLabel ?? fallbackRaw,
        };
      });
  }, [project.wheels, draft.id, context.variables, context.records]);

  if (!open) return null;

  const t = i18n.dict.editor;

  const handleModeSwitch = (nextMode: WheelMode) => {
    if (nextMode === draft.mode) return;
    if (nextMode === 'numeric') {
      setDraft({
        ...draft,
        mode: 'numeric',
        numeric: draft.numeric ?? { start: 1, end: 10, step: 1 },
        distribution: draft.distribution ?? { type: 'normal', spread: 2.2 },
      });
    } else {
      setDraft({
        ...draft,
        mode: 'text',
        items:
          draft.items && draft.items.length > 0
            ? draft.items
            : [
                { id: `item_${Date.now()}_0`, label: '选项 A', weight: 1 },
                { id: `item_${Date.now()}_1`, label: '选项 B', weight: 1 },
                { id: `item_${Date.now()}_2`, label: '选项 C', weight: 1 },
              ],
      });
    }
  };

  const handleSubmit = () => {
    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      setErrorMsg(t.nameRequired);
      return;
    }
    onSave({
      ...draft,
      name: trimmedName,
      zone: draft.zone?.trim() || undefined,
      description: draft.description?.trim() || undefined,
    });
  };

  const handleSimulateVar = (
    wheelName: string,
    value: string | number | null
  ) => {
    setSimulatedVars((prev) => {
      if (value === null) {
        const next = { ...prev };
        delete next[wheelName];
        return next;
      }
      return { ...prev, [wheelName]: value };
    });
  };

  const handleAddItemColumnRule = (itemId: string) => {
    const rules = draft.sourceColumnRules ?? [];
    const existing = rules.find(
      (r) => r.scope === 'item' && r.targetItemId === itemId
    );
    if (existing) {
      setFocusRuleId(existing.id);
      return;
    }

    const firstSource = project.wheels.find((w) => w.id !== draft.id);
    if (!firstSource) return;

    const now = Date.now();
    const newRule: SourceColumnRule = {
      id: `colrule_${now}_${rules.length}`,
      sourceWheelId: firstSource.id,
      scope: 'item',
      targetItemId: itemId,
      columns: [
        { id: `col_${now}_1`, name: '第 1 列', values: [], defaultMultiplier: 1 },
        { id: `col_${now}_2`, name: '第 2 列', values: [], defaultMultiplier: 1 },
      ],
    };
    setDraft({ ...draft, sourceColumnRules: [...rules, newRule] });
    setFocusRuleId(newRule.id);
  };

  const simEntries = Object.entries(simulatedVars);

  return (
    <div className="editor-overlay">
      <header className="editor-header">
        <button
          type="button"
          className="icon-btn"
          onClick={onCancel}
          title={t.cancel}
        >
          <X size={20} />
        </button>
        <h2>{mode === 'create' ? t.createTitle : t.editTitle}</h2>
        <button
          type="button"
          className="editor-save-btn"
          onClick={handleSubmit}
        >
          <Check size={15} />
          <span>{t.save}</span>
        </button>
      </header>

      <div className="editor-body">
        {errorMsg && <div className="editor-error-banner">{errorMsg}</div>}

        {/* 基础信息 */}
        <div className="editor-card">
          <label className="field-col">
            <span>{t.nameLabel}</span>
            <input
              type="text"
              placeholder={t.namePlaceholder}
              value={draft.name}
              onChange={(e) => {
                setErrorMsg(null);
                setDraft({ ...draft, name: e.target.value });
              }}
            />
            <span className="field-hint">
              {i18n.format(t.nameVarHint, {
                name: draft.name.trim() || '转盘名',
              })}
            </span>
          </label>

          <div className="numeric-grid-2">
            <label className="field-col">
              <span>{t.zoneLabel}</span>
              <input
                type="text"
                placeholder={t.zonePlaceholder}
                value={draft.zone ?? ''}
                onChange={(e) => setDraft({ ...draft, zone: e.target.value })}
              />
            </label>

            <label className="field-col">
              <span>{t.descLabel}</span>
              <input
                type="text"
                placeholder={t.descPlaceholder}
                value={draft.description ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </label>
          </div>

          <label className="inline-check">
            <input
              type="checkbox"
              checked={Boolean(draft.isBranchOnly)}
              onChange={(e) =>
                setDraft({ ...draft, isBranchOnly: e.target.checked })
              }
            />
            <span>{t.branchOnlyLabel}</span>
          </label>
        </div>

        {/* 模式切换：文本选项盘 vs 数字区间盘 */}
        <div className="segment-tabs">
          <button
            type="button"
            className={draft.mode === 'text' ? 'is-active' : ''}
            onClick={() => handleModeSwitch('text')}
          >
            {t.modeText}
          </button>
          <button
            type="button"
            className={draft.mode === 'numeric' ? 'is-active' : ''}
            onClick={() => handleModeSwitch('numeric')}
          >
            {t.modeNumeric}
          </button>
        </div>

        {draft.mode === 'numeric' ? (
          <NumericWheelEditor
            wheel={draft}
            context={previewContext}
            availableVars={availableVars}
            resolvedPreview={resolvedPreview}
            onChange={setDraft}
          />
        ) : (
          <TextWheelEditor
            wheel={draft}
            allWheels={project.wheels}
            availableVars={availableVars}
            resolvedPreview={resolvedPreview}
            onAddItemColumnRule={handleAddItemColumnRule}
            onChange={setDraft}
          />
        )}

        {/* 前置盘分列乘数可视化配置（文本盘与数字盘共用） */}
        <SourceColumnRulesEditor
          wheel={draft}
          allWheels={project.wheels}
          context={previewContext}
          simulatedVars={simulatedVars}
          onSimulateVar={handleSimulateVar}
          onChange={setDraft}
          focusRuleId={focusRuleId}
        />

        {simEntries.length > 0 && (
          <div className="sim-preview-banner">
            <span>
              {i18n.format(t.simPreviewBanner, {
                vars: simEntries
                  .map(([k, v]) => {
                    const srcW = project.wheels.find((item) => item.name === k);
                    if (!srcW) return `@${k}=${v}`;
                    const catalogOpt = defaultWheelEngine
                      .getWheelOptionCatalog(srcW, context)
                      .find((opt) => String(opt.value) === String(v));
                    const disp = catalogOpt
                      ? formatBackendAnnotatedValue(
                          catalogOpt.label,
                          catalogOpt.value,
                          catalogOpt.rawValueLabel
                        )
                      : String(v);
                    return `@${k}=${disp}`;
                  })
                  .join(' · '),
              })}
            </span>
            <button
              type="button"
              className="text-action-btn"
              onClick={() => setSimulatedVars({})}
            >
              {t.clearSimBtn}
            </button>
          </div>
        )}

        <DistributionPreviewChart resolved={resolvedPreview} />
      </div>
    </div>
  );
};
