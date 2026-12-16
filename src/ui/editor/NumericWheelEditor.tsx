import React, { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type {
  DistributionConfig,
  DistributionType,
  NumericWheelSpec,
  ResolvedWheel,
  SpinContext,
  WheelConfig,
} from '../../core/types';
import { defaultWheelEngine } from '../../core/WheelEngine';
import { i18n } from '../../core/i18n';
import { generateFormulaFromPreset } from './textBatchParser';
import { DistributionPreviewChart } from './DistributionPreviewChart';
import { VariableChipBar, type UpstreamVarItem } from './VariableChipBar';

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

      {/* 3. 实时分布预览小图 */}
      <DistributionPreviewChart resolved={resolvedPreview} />
    </div>
  );
};
