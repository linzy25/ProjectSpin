import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, Plus, Trash2 } from 'lucide-react';
import type {
  MultiplierStackMode,
  NumericDistributionDelta,
  NumericRangeMultiplier,
  SourceColumnRule,
  SourceResultColumn,
  SpinContext,
  SpinRecord,
  WheelConfig,
} from '../../core/types';
import { defaultWheelEngine } from '../../core/WheelEngine';
import { findMatchedColumnForRule } from '../../core/modifiers/ModifierPipeline';
import { pickSliceColor } from '../../core/palette';
import {
  formatBackendAnnotatedValue,
  formatCompactAnnotatedValue,
  resolveTextItemRawValueLabel,
} from '../../core/valueFormat';
import { i18n } from '../../core/i18n';

export interface SourceColumnRulesEditorProps {
  wheel: WheelConfig;
  allWheels: WheelConfig[];
  context: SpinContext;
  simulatedVars: Record<string, string | number>;
  onSimulateVar: (wheelName: string, value: string | number | null) => void;
  onChange: (next: WheelConfig) => void;
  focusRuleId?: string | null;
}

const MULT_PRESETS = [0, 0.5, 0.8, 1, 1.5, 2, 3];

interface DragPayload {
  ruleId: string;
  fromColId: string | null;
  value: string | number;
}

/** 支持输入小数与清空的受控乘数输入框，失焦或输入有效非负数时同步 */
const MultiplierInput: React.FC<{
  value: number | undefined;
  placeholder?: string;
  className?: string;
  onCommit: (next: number | undefined) => void;
}> = ({ value, placeholder, className, onCommit }) => {
  const [text, setText] = useState(value !== undefined ? String(value) : '');
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(value !== undefined ? String(value) : '');
    }
  }, [value, focused]);

  const handleChange = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (placeholder) onCommit(undefined);
      return;
    }
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed >= 0) {
        onCommit(parsed);
      }
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = text.trim();
    if (trimmed === '') {
      if (placeholder) {
        onCommit(undefined);
        setText('');
      } else {
        const fallback = value ?? 1;
        onCommit(fallback);
        setText(String(fallback));
      }
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onCommit(parsed);
      setText(String(parsed));
    } else {
      setText(value !== undefined ? String(value) : '');
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className={className}
      placeholder={placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
    />
  );
};

function formatSignedDelta(val: number | undefined): string {
  if (val === undefined || val === 0) return '';
  return val > 0 ? `+${val}` : String(val);
}

/** 支持正负增减偏移量（如 +5、-3、-0.5）的输入框，留空或为 0 自动移除字段 */
const SignedDeltaInput: React.FC<{
  value: number | undefined;
  placeholder?: string;
  onCommit: (next: number | undefined) => void;
}> = ({ value, placeholder = '±0', onCommit }) => {
  const [text, setText] = useState(() => formatSignedDelta(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(formatSignedDelta(value));
    }
  }, [value, focused]);

  const handleChange = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (trimmed === '') {
      onCommit(undefined);
      return;
    }
    if (/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        onCommit(parsed === 0 ? undefined : parsed);
      }
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = text.trim();
    if (trimmed === '') {
      onCommit(undefined);
      setText('');
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clean = parsed === 0 ? undefined : parsed;
      onCommit(clean);
      setText(formatSignedDelta(clean));
    } else {
      setText(formatSignedDelta(value));
    }
  };

  const toneClass =
    value !== undefined && value > 0
      ? 'is-pos'
      : value !== undefined && value < 0
        ? 'is-neg'
        : '';

  return (
    <input
      type="text"
      inputMode="text"
      className={`delta-input mono-input ${toneClass}`}
      placeholder={placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
    />
  );
};

function makeStarterColumns(seed: number): SourceResultColumn[] {
  return [
    { id: `col_${seed}_1`, name: '第 1 列', values: [], defaultMultiplier: 1 },
    { id: `col_${seed}_2`, name: '第 2 列', values: [], defaultMultiplier: 1 },
  ];
}

function getDrawnSourceRecord(
  sourceWheel: WheelConfig,
  context: SpinContext
): SpinRecord | undefined {
  for (let i = context.records.length - 1; i >= 0; i--) {
    const rec = context.records[i];
    if (rec.wheelId === sourceWheel.id) return rec;
  }
  return undefined;
}

function getDrawnSourceDisplay(
  sourceWheel: WheelConfig,
  context: SpinContext
): string | number | undefined {
  const rec = getDrawnSourceRecord(sourceWheel, context);
  if (rec) return rec.value;
  if (sourceWheel.id in context.variables) {
    return context.variables[sourceWheel.id];
  }
  if (sourceWheel.name in context.variables) {
    return context.variables[sourceWheel.name];
  }
  return undefined;
}

interface ColumnRuleCardProps {
  rule: SourceColumnRule;
  wheel: WheelConfig;
  otherWheels: WheelConfig[];
  context: SpinContext;
  simulatedVars: Record<string, string | number>;
  isFocused: boolean;
  onSimulateVar: (wheelName: string, value: string | number | null) => void;
  onUpdateRule: (next: SourceColumnRule) => void;
  onDeleteRule: () => void;
}

const ColumnRuleCard: React.FC<ColumnRuleCardProps> = ({
  rule,
  wheel,
  otherWheels,
  context,
  simulatedVars,
  isFocused,
  onSimulateVar,
  onUpdateRule,
  onDeleteRule,
}) => {
  const t = i18n.dict.editor;
  const cardRef = useRef<HTMLDivElement | null>(null);

  const sourceWheel =
    otherWheels.find((w) => w.id === rule.sourceWheelId) ?? otherWheels[0];

  const [selectedColId, setSelectedColId] = useState<string>(
    () => rule.columns[0]?.id ?? ''
  );
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [rangeMin, setRangeMin] = useState('');
  const [rangeMax, setRangeMax] = useState('');
  const [specificPickByCol, setSpecificPickByCol] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!rule.columns.some((c) => c.id === selectedColId) && rule.columns[0]) {
      setSelectedColId(rule.columns[0].id);
    }
  }, [rule.columns, selectedColId]);

  useEffect(() => {
    if (isFocused && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isFocused]);

  const sourceCatalog = useMemo(
    () =>
      sourceWheel ? defaultWheelEngine.getWheelOptionCatalog(sourceWheel, context) : [],
    [sourceWheel, context]
  );

  const targetCatalog = useMemo(
    () => defaultWheelEngine.getWheelOptionCatalog(wheel, context),
    [wheel, context]
  );

  const assignedSet = useMemo(() => {
    const set = new Set<string>();
    for (const col of rule.columns) {
      for (const val of col.values) {
        set.add(String(val));
      }
    }
    return set;
  }, [rule.columns]);

  const unassignedOptions = useMemo(
    () =>
      sourceCatalog.filter(
        (opt) => !assignedSet.has(String(opt.value)) && !assignedSet.has(opt.label)
      ),
    [sourceCatalog, assignedSet]
  );

  const matchedCol = sourceWheel
    ? findMatchedColumnForRule(rule, sourceWheel, context)
    : null;
  const drawnRecord = sourceWheel
    ? getDrawnSourceRecord(sourceWheel, context)
    : undefined;
  const drawnValue = sourceWheel ? getDrawnSourceDisplay(sourceWheel, context) : undefined;
  const selectedCol =
    rule.columns.find((c) => c.id === selectedColId) ?? rule.columns[0];

  const updateColumns = (cols: SourceResultColumn[]) => {
    onUpdateRule({ ...rule, columns: cols });
  };

  const updateSingleColumn = (colId: string, patch: Partial<SourceResultColumn>) => {
    updateColumns(rule.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)));
  };

  const updateDeltaField = (
    col: SourceResultColumn,
    key: keyof NumericDistributionDelta,
    nextVal: number | undefined
  ) => {
    const nextDelta: NumericDistributionDelta = { ...(col.distributionDelta ?? {}) };
    if (nextVal === undefined || nextVal === 0) {
      delete nextDelta[key];
    } else {
      nextDelta[key] = nextVal;
    }
    updateSingleColumn(col.id, {
      distributionDelta: Object.keys(nextDelta).length > 0 ? nextDelta : undefined,
    });
  };

  const assignValueToColumn = (value: string | number, targetColId: string) => {
    if (!targetColId) return;
    const key = String(value);
    const nextCols = rule.columns.map((col) => {
      const cleaned = col.values.filter((v) => String(v) !== key);
      if (col.id !== targetColId) {
        return { ...col, values: cleaned };
      }
      return { ...col, values: [...cleaned, value] };
    });
    updateColumns(nextCols);
  };

  const removeValueFromColumn = (value: string | number, colId: string) => {
    const key = String(value);
    updateColumns(
      rule.columns.map((col) =>
        col.id === colId
          ? { ...col, values: col.values.filter((v) => String(v) !== key) }
          : col
      )
    );
  };

  const handleBatchRangeAssign = () => {
    if (!selectedCol) return;
    const lo = Number(rangeMin);
    const hi = Number(rangeMax);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    const minBound = Math.min(lo, hi);
    const maxBound = Math.max(lo, hi);
    const toAdd = unassignedOptions
      .filter((opt) => {
        const n = Number(opt.value);
        return Number.isFinite(n) && n >= minBound && n <= maxBound;
      })
      .map((opt) => opt.value);
    if (toAdd.length === 0) return;

    const addKeys = new Set(toAdd.map((v) => String(v)));
    updateColumns(
      rule.columns.map((col) => {
        const cleaned = col.values.filter((v) => !addKeys.has(String(v)));
        return col.id === selectedCol.id
          ? { ...col, values: [...cleaned, ...toAdd] }
          : { ...col, values: cleaned };
      })
    );
    setRangeMin('');
    setRangeMax('');
  };

  const handleDragStart = (
    e: React.DragEvent,
    fromColId: string | null,
    value: string | number
  ) => {
    const payload: DragPayload = { ruleId: rule.id, fromColId, value };
    e.dataTransfer.setData('application/json', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'move';
  };

  const parseDragPayload = (e: React.DragEvent): DragPayload | null => {
    try {
      const raw = e.dataTransfer.getData('application/json');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DragPayload;
      return parsed && parsed.ruleId === rule.id ? parsed : null;
    } catch {
      return null;
    }
  };

  const handleDropToColumn = (e: React.DragEvent, targetColId: string) => {
    e.preventDefault();
    setDragOverTarget(null);
    const payload = parseDragPayload(e);
    if (!payload) return;
    assignValueToColumn(payload.value, targetColId);
    setSelectedColId(targetColId);
  };

  const handleDropToPool = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverTarget(null);
    const payload = parseDragPayload(e);
    if (!payload || !payload.fromColId) return;
    removeValueFromColumn(payload.value, payload.fromColId);
  };

  const handleAddColumn = () => {
    const newCol: SourceResultColumn = {
      id: `col_${Date.now()}_${rule.columns.length + 1}`,
      name: `第 ${rule.columns.length + 1} 列`,
      values: [],
      defaultMultiplier: 1,
    };
    updateColumns([...rule.columns, newCol]);
    setSelectedColId(newCol.id);
  };

  const handleDeleteColumn = (colId: string) => {
    if (rule.columns.length <= 1) return;
    const next = rule.columns.filter((c) => c.id !== colId);
    updateColumns(next);
    if (selectedColId === colId && next[0]) {
      setSelectedColId(next[0].id);
    }
  };

  const handleScopeSelect = (val: string) => {
    if (val === 'wheel') {
      onUpdateRule({ ...rule, scope: 'wheel', targetItemId: undefined });
    } else if (val.startsWith('item:')) {
      onUpdateRule({
        ...rule,
        scope: 'item',
        targetItemId: val.slice('item:'.length),
      });
    }
  };

  const scopeSelectValue =
    rule.scope === 'item' && rule.targetItemId
      ? `item:${rule.targetItemId}`
      : 'wheel';

  const simVal = sourceWheel ? simulatedVars[sourceWheel.name] : undefined;

  return (
    <div ref={cardRef} className={`col-rule-card ${isFocused ? 'is-focused' : ''}`}>
      {/* 规则顶栏：选前置盘 + 作用范围 + 命中状态 + 删除 */}
      <div className="col-rule-head">
        <div className="col-rule-selects">
          <label className="col-inline-select">
            <span>{t.sourceWheelLabel}</span>
            <select
              value={sourceWheel?.id ?? ''}
              onChange={(e) => {
                const nextSourceId = e.target.value;
                onUpdateRule({
                  ...rule,
                  sourceWheelId: nextSourceId,
                  columns: rule.columns.map((c) => ({ ...c, values: [] })),
                });
              }}
            >
              {otherWheels.map((w) => {
                const rec = getDrawnSourceRecord(w, context);
                const cur = rec
                  ? formatCompactAnnotatedValue(
                      rec.label,
                      rec.value,
                      rec.rawValueLabel ??
                        (w.mode === 'text'
                          ? resolveTextItemRawValueLabel(rec.label, rec.value)
                          : undefined)
                    )
                  : getDrawnSourceDisplay(w, context);
                return (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {cur !== undefined ? ` (${cur})` : ''}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="col-inline-select">
            <span>{t.ruleScopeLabel}</span>
            <select
              value={scopeSelectValue}
              onChange={(e) => handleScopeSelect(e.target.value)}
            >
              <option value="wheel">{t.scopeWholeWheel}</option>
              {targetCatalog.map((opt) => (
                <option key={opt.id} value={`item:${opt.id}`}>
                  {t.scopeSingleItem}：
                  {formatCompactAnnotatedValue(opt.label, opt.value, opt.rawValueLabel)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="col-rule-status-row">
          <span
            className={`col-match-badge ${matchedCol ? 'is-matched' : 'is-idle'}`}
          >
            {matchedCol
              ? i18n.format(t.colMatchedBadge, { col: matchedCol.name })
              : drawnValue !== undefined
                ? `当前「${
                    drawnRecord
                      ? formatBackendAnnotatedValue(
                          drawnRecord.label,
                          drawnRecord.value,
                          drawnRecord.rawValueLabel ??
                            (sourceWheel?.mode === 'text'
                              ? resolveTextItemRawValueLabel(
                                  drawnRecord.label,
                                  drawnRecord.value
                                )
                              : undefined)
                        )
                      : drawnValue
                  }」未分列`
                : t.colNotSpunBadge}
          </span>

          <button
            type="button"
            className="icon-btn-sm"
            onClick={onDeleteRule}
            title="删除该分列规则"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* 待分配结果池 */}
      <div
        className={`pool-box ${dragOverTarget === 'pool' ? 'is-drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverTarget('pool');
        }}
        onDragLeave={() => setDragOverTarget((p) => (p === 'pool' ? null : p))}
        onDrop={handleDropToPool}
      >
        <div className="pool-header">
          <span className="pool-title">{t.unassignedPoolLabel}</span>
          {selectedCol && unassignedOptions.length > 0 && (
            <span className="pool-target-hint">
              {i18n.format(t.poolClickHint, { col: selectedCol.name })}
            </span>
          )}
        </div>

        {unassignedOptions.length === 0 ? (
          <div className="pool-empty">{t.allAssignedHint}</div>
        ) : (
          <div className="pool-chips">
            {unassignedOptions.map((opt) => {
              const isCurrent =
                drawnValue !== undefined &&
                (String(opt.value) === String(drawnValue) ||
                  opt.label === String(drawnValue));
              const displayText = formatCompactAnnotatedValue(
                opt.label,
                opt.value,
                opt.rawValueLabel
              );
              const fullTitle = formatBackendAnnotatedValue(
                opt.label,
                opt.value,
                opt.rawValueLabel
              );
              return (
                <button
                  key={opt.id}
                  type="button"
                  draggable
                  onDragStart={(e) => handleDragStart(e, null, opt.value)}
                  onClick={() => selectedCol && assignValueToColumn(opt.value, selectedCol.id)}
                  className={`value-chip ${isCurrent ? 'is-current-val' : ''}`}
                  title={fullTitle}
                >
                  {displayText}
                </button>
              );
            })}
          </div>
        )}

        {(sourceWheel?.mode === 'numeric' ||
          unassignedOptions.some((opt) => typeof opt.value === 'number')) &&
          unassignedOptions.length > 0 && (
          <div className="pool-range-assign">
            <input
              type="number"
              className="mono-input"
              placeholder={t.rangeAssignMin}
              value={rangeMin}
              onChange={(e) => setRangeMin(e.target.value)}
            />
            <span>~</span>
            <input
              type="number"
              className="mono-input"
              placeholder={t.rangeAssignMax}
              value={rangeMax}
              onChange={(e) => setRangeMax(e.target.value)}
            />
            <button
              type="button"
              className="text-action-btn"
              onClick={handleBatchRangeAssign}
            >
              {t.rangeAssignBtn}
            </button>
          </div>
        )}
      </div>

      {/* 可视化分组列面板 */}
      <div className="columns-board">
        {rule.columns.map((col) => {
          const isSelected = col.id === selectedCol?.id;
          const isMatched = matchedCol?.id === col.id;
          const isPreviewing =
            simVal !== undefined &&
            col.values.some((v) => String(v) === String(simVal));
          const isOverridesOpen = Boolean(expandedOverrides[col.id]);
          const overrideCount =
            Object.keys(col.itemMultipliers ?? {}).length +
            (col.numericRanges?.length ?? 0);

          return (
            <div
              key={col.id}
              onClick={() => setSelectedColId(col.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverTarget(col.id);
              }}
              onDragLeave={() =>
                setDragOverTarget((p) => (p === col.id ? null : p))
              }
              onDrop={(e) => handleDropToColumn(e, col.id)}
              className={[
                'column-card',
                isSelected ? 'is-selected' : '',
                isMatched ? 'is-matched' : '',
                dragOverTarget === col.id ? 'is-drag-over' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {/* 列标题行 */}
              <div className="column-card-head">
                <input
                  type="text"
                  className="column-name-input"
                  value={col.name}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateSingleColumn(col.id, { name: e.target.value })
                  }
                />

                <div className="column-head-actions">
                  {sourceWheel && (
                    <button
                      type="button"
                      className={`col-preview-btn ${isPreviewing ? 'is-active' : ''}`}
                      disabled={col.values.length === 0}
                      title={
                        col.values.length === 0
                          ? '请先向此列移入至少一个前置结果'
                          : '临时模拟命中此列，在下方预览概率变化'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onSimulateVar(
                          sourceWheel.name,
                          isPreviewing ? null : col.values[0]
                        );
                      }}
                    >
                      <Eye size={11} />
                      <span>{isPreviewing ? t.colPreviewingBtn : t.colPreviewBtn}</span>
                    </button>
                  )}

                  {rule.columns.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteColumn(col.id);
                      }}
                      title="删除此列"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* 列内已分配前置结果胶囊 */}
              <div className="column-values-wrap">
                {col.values.length === 0 ? (
                  <span className="column-values-empty">
                    点击上方词条或拖放到这里
                  </span>
                ) : (
                  col.values.map((val) => {
                    const catalogItem =
                      sourceCatalog.find((o) => String(o.value) === String(val)) ??
                      sourceCatalog.find((o) => o.label === String(val));
                    const isCur =
                      drawnValue !== undefined &&
                      String(val) === String(drawnValue);
                    const chipLabel = catalogItem
                      ? formatCompactAnnotatedValue(
                          catalogItem.label,
                          catalogItem.value,
                          catalogItem.rawValueLabel
                        )
                      : String(val);
                    const chipTitle = catalogItem
                      ? formatBackendAnnotatedValue(
                          catalogItem.label,
                          catalogItem.value,
                          catalogItem.rawValueLabel
                        )
                      : String(val);
                    return (
                      <span
                        key={String(val)}
                        draggable
                        onDragStart={(e) => handleDragStart(e, col.id, val)}
                        className={`value-chip is-assigned ${
                          isCur ? 'is-current-val' : ''
                        }`}
                        title={chipTitle}
                      >
                        <span>{chipLabel}</span>
                        <button
                          type="button"
                          className="value-chip-remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeValueFromColumn(val, col.id);
                          }}
                          title="移回待分配区"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })
                )}
              </div>

              {/* 列默认乘数 + 快捷预设 */}
              <div
                className="column-mult-box"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="column-mult-row">
                  <span>{t.colDefaultMult}</span>
                  <div className="mult-input-wrap">
                    <span className="mult-x">×</span>
                    <MultiplierInput
                      className="mult-num-input mono-input"
                      value={col.defaultMultiplier}
                      onCommit={(next) =>
                        updateSingleColumn(col.id, {
                          defaultMultiplier: next ?? 1,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="mult-presets">
                  {MULT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`mult-preset-btn ${
                        col.defaultMultiplier === preset ? 'is-active' : ''
                      }`}
                      onClick={() =>
                        updateSingleColumn(col.id, { defaultMultiplier: preset })
                      }
                    >
                      ×{preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* 数字盘整盘模式：该列对分布参数（中心/宽度/陡峭度/起止区间）的加减偏移 */}
              {wheel.mode === 'numeric' && rule.scope === 'wheel' && (
                <div
                  className="col-dist-delta-box"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="col-dist-delta-title">{t.distDeltaTitle}</div>
                  <div className="col-dist-delta-grid">
                    {(wheel.distribution?.type ?? 'uniform') === 'normal' && (
                      <>
                        <label className="delta-field">
                          <span>{t.deltaCenter}</span>
                          <SignedDeltaInput
                            value={col.distributionDelta?.centerDelta}
                            onCommit={(next) =>
                              updateDeltaField(col, 'centerDelta', next)
                            }
                          />
                        </label>
                        <label className="delta-field">
                          <span>{t.deltaSpread}</span>
                          <SignedDeltaInput
                            value={col.distributionDelta?.spreadDelta}
                            onCommit={(next) =>
                              updateDeltaField(col, 'spreadDelta', next)
                            }
                          />
                        </label>
                      </>
                    )}

                    {((wheel.distribution?.type ?? 'uniform') === 'decay' ||
                      (wheel.distribution?.type ?? 'uniform') === 'u-shape') && (
                      <label className="delta-field">
                        <span>{t.deltaSteepness}</span>
                        <SignedDeltaInput
                          value={col.distributionDelta?.steepnessDelta}
                          onCommit={(next) =>
                            updateDeltaField(col, 'steepnessDelta', next)
                          }
                        />
                      </label>
                    )}

                    <label className="delta-field">
                      <span>{t.deltaStart}</span>
                      <SignedDeltaInput
                        value={col.distributionDelta?.startDelta}
                        onCommit={(next) =>
                          updateDeltaField(col, 'startDelta', next)
                        }
                      />
                    </label>
                    <label className="delta-field">
                      <span>{t.deltaEnd}</span>
                      <SignedDeltaInput
                        value={col.distributionDelta?.endDelta}
                        onCommit={(next) =>
                          updateDeltaField(col, 'endDelta', next)
                        }
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* 整盘模式：各选项独立乘数 / 数字区间乘数 */}
              {rule.scope === 'wheel' && (
                <div
                  className="col-overrides-section"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="col-overrides-toggle"
                    onClick={() =>
                      setExpandedOverrides((prev) => ({
                        ...prev,
                        [col.id]: !prev[col.id],
                      }))
                    }
                  >
                    {isOverridesOpen ? (
                      <ChevronDown size={13} />
                    ) : (
                      <ChevronRight size={13} />
                    )}
                    <span>
                      {wheel.mode === 'numeric'
                        ? `${t.numericRangeTitle} / ${t.specificValueTitle}`
                        : t.perOptionMultTitle}
                    </span>
                    {overrideCount > 0 && (
                      <span className="col-override-count">{overrideCount}</span>
                    )}
                  </button>

                  {isOverridesOpen && wheel.mode === 'text' && (
                    <div className="per-item-mult-list">
                      {(wheel.items ?? []).map((item, idx) => {
                        const dotColor =
                          item.color ??
                          pickSliceColor(idx, wheel.items?.length ?? 1);
                        const itemMult = col.itemMultipliers?.[item.id];
                        const resolvedVal =
                          item.value !== undefined ? item.value : item.label;
                        const rawNumLabel = resolveTextItemRawValueLabel(
                          item.label,
                          resolvedVal
                        );
                        const itemDisplay = formatCompactAnnotatedValue(
                          item.label,
                          resolvedVal,
                          rawNumLabel
                        );
                        const itemTitle = formatBackendAnnotatedValue(
                          item.label,
                          resolvedVal,
                          rawNumLabel
                        );
                        return (
                          <div key={item.id} className="per-item-mult-row">
                            <span
                              className="prob-dot"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span className="per-item-label" title={itemTitle}>
                              {itemDisplay}
                            </span>
                            <div className="mult-input-wrap compact">
                              <span className="mult-x">×</span>
                              <MultiplierInput
                                className="mult-num-input mono-input"
                                placeholder={`默认(${col.defaultMultiplier})`}
                                value={itemMult}
                                onCommit={(next) => {
                                  const nextMap = {
                                    ...(col.itemMultipliers ?? {}),
                                  };
                                  if (next === undefined) {
                                    delete nextMap[item.id];
                                  } else {
                                    nextMap[item.id] = next;
                                  }
                                  updateSingleColumn(col.id, {
                                    itemMultipliers:
                                      Object.keys(nextMap).length > 0
                                        ? nextMap
                                        : undefined,
                                  });
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isOverridesOpen && wheel.mode === 'numeric' && (
                    <div className="numeric-overrides-wrap">
                      {/* 区间乘数 */}
                      <div className="numeric-subhead">
                        <span>{t.numericRangeTitle}</span>
                        <button
                          type="button"
                          className="text-action-btn"
                          onClick={() => {
                            const spec = wheel.numeric ?? {
                              start: 1,
                              end: 10,
                              step: 1,
                            };
                            const newRange: NumericRangeMultiplier = {
                              id: `rng_${Date.now()}`,
                              min: Math.min(spec.start, spec.end),
                              max: Math.max(spec.start, spec.end),
                              multiplier: 2,
                            };
                            updateSingleColumn(col.id, {
                              numericRanges: [
                                ...(col.numericRanges ?? []),
                                newRange,
                              ],
                            });
                          }}
                        >
                          <Plus size={11} />
                          <span>{t.addRangeBtn}</span>
                        </button>
                      </div>

                      {(col.numericRanges ?? []).map((rng) => (
                        <div key={rng.id} className="range-mult-row">
                          <input
                            type="number"
                            className="range-num-input mono-input"
                            value={rng.min}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value) || 0;
                              updateSingleColumn(col.id, {
                                numericRanges: (col.numericRanges ?? []).map((r) =>
                                  r.id === rng.id ? { ...r, min: nextVal } : r
                                ),
                              });
                            }}
                          />
                          <span>~</span>
                          <input
                            type="number"
                            className="range-num-input mono-input"
                            value={rng.max}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value) || 0;
                              updateSingleColumn(col.id, {
                                numericRanges: (col.numericRanges ?? []).map((r) =>
                                  r.id === rng.id ? { ...r, max: nextVal } : r
                                ),
                              });
                            }}
                          />
                          <div className="mult-input-wrap compact">
                            <span className="mult-x">×</span>
                            <MultiplierInput
                              className="mult-num-input mono-input"
                              value={rng.multiplier}
                              onCommit={(next) => {
                                updateSingleColumn(col.id, {
                                  numericRanges: (col.numericRanges ?? []).map((r) =>
                                    r.id === rng.id
                                      ? { ...r, multiplier: next ?? 1 }
                                      : r
                                  ),
                                });
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            className="icon-btn-sm"
                            onClick={() =>
                              updateSingleColumn(col.id, {
                                numericRanges: (col.numericRanges ?? []).filter(
                                  (r) => r.id !== rng.id
                                ),
                              })
                            }
                            title="删除区间"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}

                      {/* 单值覆盖 */}
                      <div className="numeric-subhead">
                        <span>{t.specificValueTitle}</span>
                      </div>
                      <div className="specific-add-row">
                        <select
                          value={specificPickByCol[col.id] ?? targetCatalog[0]?.id ?? ''}
                          onChange={(e) =>
                            setSpecificPickByCol((prev) => ({
                              ...prev,
                              [col.id]: e.target.value,
                            }))
                          }
                        >
                          {targetCatalog.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {formatCompactAnnotatedValue(
                                opt.label,
                                opt.value,
                                opt.rawValueLabel
                              )}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="text-action-btn"
                          onClick={() => {
                            const pickId =
                              specificPickByCol[col.id] ?? targetCatalog[0]?.id;
                            if (!pickId) return;
                            const nextMap = { ...(col.itemMultipliers ?? {}) };
                            if (!(pickId in nextMap)) {
                              nextMap[pickId] = 2;
                            }
                            updateSingleColumn(col.id, { itemMultipliers: nextMap });
                          }}
                        >
                          <Plus size={11} />
                          <span>{t.addSpecificValueBtn}</span>
                        </button>
                      </div>

                      {Object.entries(col.itemMultipliers ?? {}).map(
                        ([optId, multVal]) => {
                          const opt = targetCatalog.find((o) => o.id === optId);
                          return (
                            <div key={optId} className="per-item-mult-row">
                              <span
                                className="per-item-label"
                                title={
                                  opt
                                    ? formatBackendAnnotatedValue(
                                        opt.label,
                                        opt.value,
                                        opt.rawValueLabel
                                      )
                                    : undefined
                                }
                              >
                                {opt
                                  ? formatCompactAnnotatedValue(
                                      opt.label,
                                      opt.value,
                                      opt.rawValueLabel
                                    )
                                  : optId}
                              </span>
                              <div className="mult-input-wrap compact">
                                <span className="mult-x">×</span>
                                <MultiplierInput
                                  className="mult-num-input mono-input"
                                  value={multVal}
                                  onCommit={(next) => {
                                    const nextMap = {
                                      ...(col.itemMultipliers ?? {}),
                                    };
                                    if (next === undefined) {
                                      delete nextMap[optId];
                                    } else {
                                      nextMap[optId] = next;
                                    }
                                    updateSingleColumn(col.id, {
                                      itemMultipliers:
                                        Object.keys(nextMap).length > 0
                                          ? nextMap
                                          : undefined,
                                    });
                                  }}
                                />
                              </div>
                              <button
                                type="button"
                                className="icon-btn-sm"
                                onClick={() => {
                                  const nextMap = {
                                    ...(col.itemMultipliers ?? {}),
                                  };
                                  delete nextMap[optId];
                                  updateSingleColumn(col.id, {
                                    itemMultipliers:
                                      Object.keys(nextMap).length > 0
                                        ? nextMap
                                        : undefined,
                                  });
                                }}
                                title="移除单值覆盖"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          );
                        }
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          className="add-column-card-btn"
          onClick={handleAddColumn}
        >
          <Plus size={15} />
          <span>{t.addColumn}</span>
        </button>
      </div>
    </div>
  );
};

/**
 * 前置盘分列乘数可视化编辑器（同时支持文本盘与数字盘，整盘与单选项，加加与乘加叠加）
 */
export const SourceColumnRulesEditor: React.FC<SourceColumnRulesEditorProps> = ({
  wheel,
  allWheels,
  context,
  simulatedVars,
  onSimulateVar,
  onChange,
  focusRuleId,
}) => {
  const t = i18n.dict.editor;
  const rules = wheel.sourceColumnRules ?? [];
  const otherWheels = allWheels.filter((w) => w.id !== wheel.id);
  const stackMode: MultiplierStackMode = wheel.columnRuleStackMode ?? 'additive';

  const handleAddRule = () => {
    if (otherWheels.length === 0) return;
    const usedIds = new Set(rules.map((r) => r.sourceWheelId));
    const defaultSource =
      otherWheels.find((w) => !usedIds.has(w.id)) ?? otherWheels[0];
    const now = Date.now();
    const newRule: SourceColumnRule = {
      id: `colrule_${now}_${rules.length}`,
      sourceWheelId: defaultSource.id,
      scope: 'wheel',
      columns: makeStarterColumns(now),
    };
    onChange({
      ...wheel,
      sourceColumnRules: [...rules, newRule],
    });
  };

  const handleUpdateRule = (idx: number, nextRule: SourceColumnRule) => {
    const nextRules = rules.map((r, i) => (i === idx ? nextRule : r));
    onChange({ ...wheel, sourceColumnRules: nextRules });
  };

  const handleDeleteRule = (idx: number) => {
    const nextRules = rules.filter((_, i) => i !== idx);
    onChange({
      ...wheel,
      sourceColumnRules: nextRules.length > 0 ? nextRules : undefined,
    });
  };

  return (
    <div className="editor-subsection col-rules-section">
      <div className="subsection-head">
        <span className="subsection-title">{t.columnRulesTitle}</span>
        {otherWheels.length > 0 && (
          <button
            type="button"
            className="text-action-btn"
            onClick={handleAddRule}
          >
            <Plus size={12} />
            <span>{t.addColumnRule}</span>
          </button>
        )}
      </div>

      {/* 叠加方式切换（加加默认 / 乘加） */}
      <div className="stack-mode-bar">
        <span className="stack-mode-label">{t.stackModeLabel}</span>
        <div className="segment-tabs compact stack-mode-tabs">
          <button
            type="button"
            className={stackMode === 'additive' ? 'is-active' : ''}
            onClick={() =>
              onChange({ ...wheel, columnRuleStackMode: 'additive' })
            }
          >
            {t.stackAdditive}
          </button>
          <button
            type="button"
            className={stackMode === 'multiplicative' ? 'is-active' : ''}
            onClick={() =>
              onChange({ ...wheel, columnRuleStackMode: 'multiplicative' })
            }
          >
            {t.stackMultiplicative}
          </button>
        </div>
      </div>

      <p className="field-hint">
        {stackMode === 'multiplicative'
          ? t.stackMultiplicativeHint
          : t.stackAdditiveHint}
      </p>

      {otherWheels.length === 0 ? (
        <div className="col-rules-empty">{t.columnRulesNoSource}</div>
      ) : rules.length === 0 ? (
        <div className="col-rules-empty">{t.columnRulesEmpty}</div>
      ) : (
        <div className="col-rules-list">
          {rules.map((rule, idx) => (
            <ColumnRuleCard
              key={rule.id}
              rule={rule}
              wheel={wheel}
              otherWheels={otherWheels}
              context={context}
              simulatedVars={simulatedVars}
              isFocused={focusRuleId === rule.id}
              onSimulateVar={onSimulateVar}
              onUpdateRule={(next) => handleUpdateRule(idx, next)}
              onDeleteRule={() => handleDeleteRule(idx)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
