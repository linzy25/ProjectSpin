import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import type {
  DistributionConfig,
  DistributionType,
  NumericRangeLabel,
  NumericWheelSpec,
  ResolvedWheel,
  SpinContext,
  WheelConfig,
} from '../../core/types';
import { defaultWheelEngine } from '../../core/WheelEngine';
import { formatNumericRawLabel, normalizeNumericKey } from '../../core/valueFormat';
import { i18n } from '../../core/i18n';
import { generateFormulaFromPreset } from './textBatchParser';
import { VariableChipBar, type UpstreamVarItem } from './VariableChipBar';

/** 单值标注行内的数值键名输入框，失焦或确认后同步规范化数字键名，避免输入过程丢失焦点 */
const AliasKeyInput: React.FC<{
  valueKey: string;
  onCommitKey: (nextKey: string) => void;
}> = ({ valueKey, onCommitKey }) => {
  const [text, setText] = useState(valueKey);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(valueKey);
    }
  }, [valueKey, focused]);

  const commit = () => {
    setFocused(false);
    const trimmed = text.trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed)) {
      const normalized = normalizeNumericKey(parsed);
      setText(normalized);
      if (normalized !== valueKey) {
        onCommitKey(normalized);
      }
    } else {
      setText(valueKey);
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className="alias-num-input mono-input"
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
};

/** 区间边界数值输入框，允许清空、输入负号与小数后再提交，避免受控归零 */
const AliasBoundInput: React.FC<{
  value: number;
  className?: string;
  onCommit: (next: number) => void;
}> = ({ value, className, onCommit }) => {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const handleChange = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        onCommit(parsed);
      }
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = text.trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed)) {
      onCommit(parsed);
      setText(String(parsed));
    } else {
      setText(String(value));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className={className}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
    />
  );
};

export interface NumericWheelEditorProps {
  wheel: WheelConfig;
  context: SpinContext;
  availableVars: UpstreamVarItem[];
  resolvedPreview: ResolvedWheel;
  onChange: (next: WheelConfig) => void;
}

const FORMULA_TEMPLATES: Array<{ label: string; formula: string }> = [
  { label: '反比 1/x', formula: '1 / max(0.1, x)' },
  { label: '平方 x^2', formula: 'x ^ 2' },
  { label: '指数衰减', formula: 'exp(-0.3 * x)' },
  { label: '阈值截断', formula: 'max(0, x - 5)' },
  { label: '对称V型', formula: 'abs(x - 5) + 1' },
];

/**
 * 数字区间盘编辑器：
 * - 起止步长 + 单位 + 可折叠 @变量动态上下限
 * - 5 种分布模式一键切换（均匀 / 正态 / 递增递减 / U型 / 自定义函数 f(x)）
 * - 支持将当前预设曲线一键转换为等价公式进入自定义微调
 * - 底部实时展示分布预览小图
 */
export const NumericWheelEditor: React.FC<NumericWheelEditorProps> = ({
  wheel,
  context,
  availableVars,
  resolvedPreview,
  onChange,
}) => {
  const t = i18n.dict.editor;
  const spec: NumericWheelSpec = wheel.numeric ?? {
    start: 1,
    end: 10,
    step: 1,
  };
  const dist: DistributionConfig = wheel.distribution ?? { type: 'uniform' };

  const [showDynamicBounds, setShowDynamicBounds] = useState(() =>
    Boolean(spec.startExpr?.trim() || spec.endExpr?.trim())
  );
  const [focusedField, setFocusedField] = useState<
    'startExpr' | 'endExpr' | 'centerExpr' | 'formula'
  >('formula');
  const [pickKey, setPickKey] = useState<string>('');
  const [customAliasNum, setCustomAliasNum] = useState<string>('');
  const [newAliasText, setNewAliasText] = useState<string>('');

  const generatedValues = useMemo(
    () =>
      defaultWheelEngine
        .getWheelOptionCatalog(wheel, context)
        .map((opt) => opt.value)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
    [wheel, context]
  );

  const valueLabels = spec.valueLabels ?? {};
  const rangeLabels = spec.rangeLabels ?? [];
  const valueEntries = useMemo(
    () =>
      Object.entries(valueLabels).sort((a, b) => Number(a[0]) - Number(b[0])),
    [valueLabels]
  );

  const effectivePickKey = useMemo(() => {
    if (pickKey === '__custom__') return '__custom__';
    if (
      pickKey &&
      generatedValues.some((v) => normalizeNumericKey(v) === pickKey)
    ) {
      return pickKey;
    }
    if (generatedValues.length > 0) {
      const nextUnlabeled = generatedValues.find(
        (v) => !(normalizeNumericKey(v) in valueLabels)
      );
      return normalizeNumericKey(nextUnlabeled ?? generatedValues[0]);
    }
    return '__custom__';
  }, [pickKey, generatedValues, valueLabels]);

  const commitValueLabels = (nextMap: Record<string, string>) => {
    updateSpec({
      valueLabels: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    });
  };

  const commitRangeLabels = (nextList: NumericRangeLabel[]) => {
    updateSpec({
      rangeLabels: nextList.length > 0 ? nextList : undefined,
    });
  };

  const handleAddSingleAlias = () => {
    const numVal =
      effectivePickKey === '__custom__'
        ? Number(customAliasNum.trim())
        : Number(effectivePickKey);
    const trimmed = newAliasText.trim();
    if (!Number.isFinite(numVal) || !trimmed) return;
    const key = normalizeNumericKey(numVal);
    commitValueLabels({ ...valueLabels, [key]: trimmed });
    setNewAliasText('');
    if (effectivePickKey === '__custom__') {
      setCustomAliasNum('');
    } else {
      setPickKey('');
    }
  };

  const canSubmitSingleAlias =
    newAliasText.trim().length > 0 &&
    (effectivePickKey !== '__custom__' ||
      (customAliasNum.trim() !== '' && Number.isFinite(Number(customAliasNum))));

  const updateSpec = (patch: Partial<NumericWheelSpec>) => {
    onChange({
      ...wheel,
      numeric: { ...spec, ...patch },
    });
  };

  const updateDist = (patch: Partial<DistributionConfig>) => {
    onChange({
      ...wheel,
      distribution: { ...dist, ...patch },
    });
  };

  const minVal = Math.min(spec.start, spec.end);
  const maxVal = Math.max(spec.start, spec.end);
  const span = Math.max(1, maxVal - minVal);

  // 自定义公式语法校验
  const formulaValidation = useMemo(() => {
    if (dist.type !== 'custom') return { ok: true, error: '' };
    const expr = dist.formula?.trim() ?? '';
    if (!expr) return { ok: true, error: '' };
    try {
      defaultWheelEngine.evaluator.evaluate(expr, {
        variables: context.variables,
        locals: { x: spec.start, i: 0, n: Math.max(1, resolvedPreview.totalCandidates) },
      });
      return { ok: true, error: '' };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : '公式语法有误',
      };
    }
  }, [dist.type, dist.formula, context.variables, spec.start, resolvedPreview.totalCandidates]);

  // 点击变量胶囊时，自动插入当前正在编辑的公式字段
  const handleInsertVar = (token: string) => {
    if (focusedField === 'startExpr') {
      updateSpec({ startExpr: `${spec.startExpr ?? ''}${token}` });
    } else if (focusedField === 'endExpr') {
      updateSpec({ endExpr: `${spec.endExpr ?? ''}${token}` });
    } else if (focusedField === 'centerExpr' || dist.type === 'normal') {
      updateDist({ centerExpr: `${dist.centerExpr ?? ''}${token}` });
    } else {
      updateDist({ formula: `${dist.formula ?? ''}${token}` });
    }
  };

  const handleConvertToFormula = () => {
    const generated = generateFormulaFromPreset(dist, spec.start, spec.end);
    updateDist({ type: 'custom', formula: generated });
    setFocusedField('formula');
  };

  const curveOptions: Array<{ type: DistributionType; label: string }> = [
    { type: 'uniform', label: t.curveUniform },
    { type: 'normal', label: t.curveNormal },
    { type: 'decay', label: t.curveDecay },
    { type: 'u-shape', label: t.curveUShape },
    { type: 'custom', label: t.curveCustom },
  ];

  return (
    <div className="editor-section-stack">
      {/* 1. 数字区间参数 */}
      <div className="numeric-grid-4">
        <label className="field-col">
          <span>{t.numericStart}</span>
          <input
            type="number"
            value={spec.start}
            onChange={(e) => updateSpec({ start: Number(e.target.value) || 0 })}
          />
        </label>
        <label className="field-col">
          <span>{t.numericEnd}</span>
          <input
            type="number"
            value={spec.end}
            onChange={(e) => updateSpec({ end: Number(e.target.value) || 0 })}
          />
        </label>
        <label className="field-col">
          <span>{t.numericStep}</span>
          <input
            type="number"
            min="0.01"
            step="any"
            value={spec.step}
            onChange={(e) => {
              const raw = Number(e.target.value);
              updateSpec({ step: raw > 0 ? raw : 1 });
            }}
          />
        </label>
        <label className="field-col">
          <span>{t.numericUnit}</span>
          <input
            type="text"
            placeholder="cm / kg"
            value={spec.unit ?? ''}
            onChange={(e) => updateSpec({ unit: e.target.value })}
          />
        </label>
      </div>

      {/* 可折叠动态上下限 */}
      <label className="inline-check">
        <input
          type="checkbox"
          checked={showDynamicBounds}
          onChange={(e) => {
            const next = e.target.checked;
            setShowDynamicBounds(next);
            if (!next) {
              updateSpec({ startExpr: undefined, endExpr: undefined });
            }
          }}
        />
        <span>{t.dynamicBoundsToggle}</span>
      </label>

      {showDynamicBounds && (
        <div className="numeric-grid-2">
          <label className="field-col">
            <span>{t.startExprLabel}</span>
            <input
              type="text"
              className="mono-input"
              placeholder="如 @基础值 - 10"
              value={spec.startExpr ?? ''}
              onFocus={() => setFocusedField('startExpr')}
              onChange={(e) => updateSpec({ startExpr: e.target.value })}
            />
          </label>
          <label className="field-col">
            <span>{t.endExprLabel}</span>
            <input
              type="text"
              className="mono-input"
              placeholder="如 @上限"
              value={spec.endExpr ?? ''}
              onFocus={() => setFocusedField('endExpr')}
              onChange={(e) => updateSpec({ endExpr: e.target.value })}
            />
          </label>
        </div>
      )}

      {/* 2. 预设曲线选择 */}
      <div className="editor-subsection">
        <div className="subsection-head">
          <span className="subsection-title">{t.curveTitle}</span>
          {dist.type !== 'custom' && (
            <button
              type="button"
              className="text-action-btn"
              onClick={handleConvertToFormula}
            >
              <Sparkles size={12} />
              <span>{t.convertToFormula}</span>
            </button>
          )}
        </div>

        <div className="curve-grid">
          {curveOptions.map((opt) => (
            <button
              key={opt.type}
              type="button"
              className={`curve-pill ${dist.type === opt.type ? 'is-active' : ''}`}
              onClick={() => updateDist({ type: opt.type })}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* 正态曲线参数 */}
        {dist.type === 'normal' && (
          <div className="curve-params-box">
            <div className="slider-row">
              <div className="slider-label-row">
                <span>{t.centerStatic}</span>
                <strong>{dist.center ?? (minVal + maxVal) / 2}</strong>
              </div>
              <input
                type="range"
                min={minVal}
                max={maxVal}
                step={Math.max(0.1, spec.step / 2)}
                value={dist.center ?? (minVal + maxVal) / 2}
                onChange={(e) => updateDist({ center: Number(e.target.value) })}
              />
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>{t.spreadLabel}</span>
                <strong>{Number((dist.spread ?? span * 0.22).toFixed(1))}</strong>
              </div>
              <input
                type="range"
                min={Math.max(0.5, span * 0.05)}
                max={Math.max(2, span * 0.8)}
                step={Math.max(0.1, span * 0.02)}
                value={dist.spread ?? span * 0.22}
                onChange={(e) => updateDist({ spread: Number(e.target.value) })}
              />
            </div>

            <label className="field-col">
              <span>{t.centerExpr}</span>
              <input
                type="text"
                className="mono-input"
                placeholder='如 @性别 == "女" ? 163 : 175'
                value={dist.centerExpr ?? ''}
                onFocus={() => setFocusedField('centerExpr')}
                onChange={(e) => updateDist({ centerExpr: e.target.value })}
              />
            </label>
          </div>
        )}

        {/* 衰减曲线参数 */}
        {dist.type === 'decay' && (
          <div className="curve-params-box">
            <div className="segment-tabs compact">
              <button
                type="button"
                className={dist.direction !== 'asc' ? 'is-active' : ''}
                onClick={() => updateDist({ direction: 'desc' })}
              >
                {t.decayDesc}
              </button>
              <button
                type="button"
                className={dist.direction === 'asc' ? 'is-active' : ''}
                onClick={() => updateDist({ direction: 'asc' })}
              >
                {t.decayAsc}
              </button>
            </div>

            <div className="slider-row">
              <div className="slider-label-row">
                <span>{t.steepnessLabel}</span>
                <strong>{Number((dist.steepness ?? 2.5).toFixed(1))}</strong>
              </div>
              <input
                type="range"
                min="0.2"
                max="6"
                step="0.1"
                value={dist.steepness ?? 2.5}
                onChange={(e) => updateDist({ steepness: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {/* U 型曲线参数 */}
        {dist.type === 'u-shape' && (
          <div className="curve-params-box">
            <div className="slider-row">
              <div className="slider-label-row">
                <span>{t.steepnessLabel}</span>
                <strong>{Number((dist.steepness ?? 2.5).toFixed(1))}</strong>
              </div>
              <input
                type="range"
                min="0.5"
                max="6"
                step="0.1"
                value={dist.steepness ?? 2.5}
                onChange={(e) => updateDist({ steepness: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {/* 自定义公式 f(x) */}
        {dist.type === 'custom' && (
          <div className="curve-params-box">
            <label className="field-col">
              <span>{t.formulaLabel}</span>
              <input
                type="text"
                className={`mono-input ${!formulaValidation.ok ? 'is-invalid' : ''}`}
                placeholder={t.formulaPlaceholder}
                value={dist.formula ?? ''}
                onFocus={() => setFocusedField('formula')}
                onChange={(e) => updateDist({ formula: e.target.value })}
              />
            </label>
            {!formulaValidation.ok && (
              <div className="field-error">{formulaValidation.error}</div>
            )}

            <div className="template-chip-row">
              {FORMULA_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  className="template-chip-btn"
                  onClick={() => updateDist({ formula: tpl.formula })}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {(dist.type === 'normal' || dist.type === 'custom' || showDynamicBounds) && (
          <VariableChipBar vars={availableVars} onInsertVar={handleInsertVar} />
        )}
      </div>

      {/* 3. 数值文字标注（表面显示文字，背后真实数值参与计算） */}
      <div className="editor-subsection">
        <div className="subsection-head">
          <span className="subsection-title">{t.valueAliasesTitle}</span>
        </div>
        <p className="field-hint">{t.valueAliasesHint}</p>

        {/* 单值文字标注 */}
        <div className="numeric-subhead">
          <span>{t.singleValueAliasLabel}</span>
        </div>

        <div className="alias-add-row">
          {generatedValues.length > 0 && (
            <select
              className="alias-value-select"
              value={effectivePickKey}
              onChange={(e) => setPickKey(e.target.value)}
            >
              {generatedValues.map((val) => {
                const key = normalizeNumericKey(val);
                const raw = formatNumericRawLabel(val, spec.unit);
                const existing = valueLabels[key]?.trim();
                return (
                  <option key={key} value={key}>
                    {existing ? `${raw}（${existing}）` : raw}
                  </option>
                );
              })}
              <option value="__custom__">自定义数值…</option>
            </select>
          )}

          {effectivePickKey === '__custom__' && (
            <input
              type="number"
              step="any"
              className="alias-num-input mono-input"
              placeholder="如 65"
              value={customAliasNum}
              onChange={(e) => setCustomAliasNum(e.target.value)}
            />
          )}

          <input
            type="text"
            className="alias-text-input"
            placeholder={t.aliasTextPlaceholder}
            value={newAliasText}
            onChange={(e) => setNewAliasText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddSingleAlias();
              }
            }}
          />

          <button
            type="button"
            className="text-action-btn"
            disabled={!canSubmitSingleAlias}
            onClick={handleAddSingleAlias}
          >
            <Plus size={12} />
            <span>{t.addSingleAliasBtn}</span>
          </button>
        </div>

        {valueEntries.length > 0 && (
          <div className="alias-list">
            {valueEntries.map(([key, alias]) => {
              const numVal = Number(key);
              const rawLabel = Number.isFinite(numVal)
                ? formatNumericRawLabel(numVal, spec.unit)
                : key;
              return (
                <div key={key} className="alias-row">
                  <AliasKeyInput
                    valueKey={key}
                    onCommitKey={(nextKey) => {
                      const nextMap = { ...valueLabels };
                      const prevAlias = nextMap[key] ?? '';
                      delete nextMap[key];
                      nextMap[nextKey] = prevAlias;
                      commitValueLabels(nextMap);
                    }}
                  />
                  {spec.unit && <span className="alias-unit">{spec.unit}</span>}
                  <span className="alias-arrow">→</span>
                  <input
                    type="text"
                    className="alias-text-input"
                    placeholder={t.aliasTextPlaceholder}
                    value={alias}
                    onChange={(e) =>
                      commitValueLabels({
                        ...valueLabels,
                        [key]: e.target.value,
                      })
                    }
                  />
                  {alias.trim() && (
                    <span className="alias-preview-tag">
                      {rawLabel}（标注：{alias.trim()}）
                    </span>
                  )}
                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => {
                      const nextMap = { ...valueLabels };
                      delete nextMap[key];
                      commitValueLabels(nextMap);
                    }}
                    title="删除单值标注"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* 区间文字标注 */}
        <div className="numeric-subhead">
          <span>{t.rangeAliasLabel}</span>
          <button
            type="button"
            className="text-action-btn"
            onClick={() => {
              const newRange: NumericRangeLabel = {
                id: `rlbl_${Date.now()}_${rangeLabels.length}`,
                min: minVal,
                max: maxVal,
                label: '',
              };
              commitRangeLabels([...rangeLabels, newRange]);
            }}
          >
            <Plus size={11} />
            <span>{t.addRangeAliasBtn}</span>
          </button>
        </div>

        {rangeLabels.length > 0 ? (
          <div className="alias-list">
            {rangeLabels.map((rng) => (
              <div key={rng.id} className="range-alias-row">
                <AliasBoundInput
                  className="range-num-input mono-input"
                  value={rng.min}
                  onCommit={(nextMin) =>
                    commitRangeLabels(
                      rangeLabels.map((r) =>
                        r.id === rng.id ? { ...r, min: nextMin } : r
                      )
                    )
                  }
                />
                <span>~</span>
                <AliasBoundInput
                  className="range-num-input mono-input"
                  value={rng.max}
                  onCommit={(nextMax) =>
                    commitRangeLabels(
                      rangeLabels.map((r) =>
                        r.id === rng.id ? { ...r, max: nextMax } : r
                      )
                    )
                  }
                />
                {spec.unit && <span className="alias-unit">{spec.unit}</span>}
                <span className="alias-arrow">→</span>
                <input
                  type="text"
                  className="alias-text-input"
                  placeholder={t.aliasTextPlaceholder}
                  value={rng.label}
                  onChange={(e) =>
                    commitRangeLabels(
                      rangeLabels.map((r) =>
                        r.id === rng.id ? { ...r, label: e.target.value } : r
                      )
                    )
                  }
                />
                <button
                  type="button"
                  className="icon-btn-sm"
                  onClick={() =>
                    commitRangeLabels(rangeLabels.filter((r) => r.id !== rng.id))
                  }
                  title="删除区间标注"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          valueEntries.length === 0 && (
            <div className="alias-empty-hint">{t.noAliasesHint}</div>
          )
        )}
      </div>
    </div>
  );
};
