import React, { useEffect, useRef, useState } from 'react';
import { Columns3, Plus, Trash2 } from 'lucide-react';
import type {
  ResolvedWheel,
  WheelConfig,
  WheelItem,
} from '../../core/types';
import { DEFAULT_WHEEL_PALETTE, pickSliceColor } from '../../core/palette';
import {
  formatBackendAnnotatedValue,
  resolveTextItemRawValueLabel,
} from '../../core/valueFormat';
import { i18n } from '../../core/i18n';
import {
  parseBatchTextToItems,
  serializeItemsToBatchText,
} from './textBatchParser';
import { VariableChipBar, type UpstreamVarItem } from './VariableChipBar';

/** 可选背后数值输入框（留空恢复文字值；支持输入小数与负数） */
const OptionalNumericInput: React.FC<{
  value: number | undefined;
  placeholder?: string;
  className?: string;
  onFocus?: () => void;
  onCommit: (next: number | undefined) => void;
}> = ({ value, placeholder, className, onFocus, onCommit }) => {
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
      onCommit(undefined);
      return;
    }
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
    if (trimmed === '') {
      onCommit(undefined);
      setText('');
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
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
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
    />
  );
};

export interface TextWheelEditorProps {
  wheel: WheelConfig;
  allWheels: WheelConfig[];
  availableVars: UpstreamVarItem[];
  resolvedPreview: ResolvedWheel;
  onAddItemColumnRule?: (itemId: string) => void;
  onChange: (next: WheelConfig) => void;
}

type TextEditMode = 'batch' | 'detail';

/**
 * 文本选项盘双模式编辑器：
 * - 批量快写：每行一项，「名称 : 权重或公式」极简编辑，不比普通转盘多花时间
 * - 逐项精调：色点切换、权重/公式、抽中跳转目标转盘、自动隐藏状态标签
 */
export const TextWheelEditor: React.FC<TextWheelEditorProps> = ({
  wheel,
  allWheels,
  availableVars,
  resolvedPreview,
  onAddItemColumnRule,
  onChange,
}) => {
  const t = i18n.dict.editor;
  const items = wheel.items ?? [];

  const [editMode, setEditMode] = useState<TextEditMode>('detail');
  const [batchText, setBatchText] = useState(() =>
    serializeItemsToBatchText(items)
  );
  const [activeRowIndex, setActiveRowIndex] = useState<number>(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const otherWheels = allWheels.filter((w) => w.id !== wheel.id);
  const visibleSliceIds = new Set(resolvedPreview.slices.map((s) => s.id));

  const switchMode = (nextMode: TextEditMode) => {
    if (nextMode === editMode) return;
    if (nextMode === 'batch') {
      setBatchText(serializeItemsToBatchText(items));
    }
    setEditMode(nextMode);
  };

  const handleBatchChange = (nextText: string) => {
    setBatchText(nextText);
    const parsed = parseBatchTextToItems(nextText, items);
    onChange({ ...wheel, items: parsed });
  };

  const updateItem = (idx: number, patch: Partial<WheelItem>) => {
    const next = items.map((item, i) =>
      i === idx ? { ...item, ...patch } : item
    );
    onChange({ ...wheel, items: next });
  };

  const handleCycleColor = (idx: number) => {
    const item = items[idx];
    const current = item.color ?? pickSliceColor(idx, items.length);
    const curPos = DEFAULT_WHEEL_PALETTE.indexOf(current);
    const nextColor =
      DEFAULT_WHEEL_PALETTE[(curPos + 1) % DEFAULT_WHEEL_PALETTE.length];
    updateItem(idx, { color: nextColor });
  };

  const handleWeightInputChange = (idx: number, raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      updateItem(idx, { weight: 1, weightExpr: undefined });
    } else if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      updateItem(idx, { weight: Number(trimmed), weightExpr: undefined });
    } else {
      updateItem(idx, { weight: 1, weightExpr: raw });
    }
  };

  const handleAddItem = () => {
    const nextIdx = items.length;
    const newItem: WheelItem = {
      id: `item_${Date.now()}_${nextIdx}`,
      label: `选项 ${nextIdx + 1}`,
      weight: 1,
    };
    onChange({ ...wheel, items: [...items, newItem] });
    setActiveRowIndex(nextIdx);
  };

  const handleDeleteItem = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    onChange({ ...wheel, items: next });
    setActiveRowIndex((prev) => Math.max(0, Math.min(prev, next.length - 1)));
  };

  const handleInsertVar = (token: string) => {
    if (editMode === 'batch') {
      const el = textareaRef.current;
      if (!el) {
        handleBatchChange(`${batchText}${token}`);
        return;
      }
      const start = el.selectionStart ?? batchText.length;
      const end = el.selectionEnd ?? batchText.length;
      const nextText =
        batchText.slice(0, start) + token + batchText.slice(end);
      handleBatchChange(nextText);
      window.requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
      return;
    }

    if (items.length === 0) return;
    const targetIdx = Math.min(activeRowIndex, items.length - 1);
    const target = items[targetIdx];
    const currentExpr =
      target.weightExpr ?? (target.weight !== undefined ? String(target.weight) : '');
    const nextVal = currentExpr === '1' ? token : `${currentExpr}${token}`;
    updateItem(targetIdx, { weightExpr: nextVal, weight: 1 });
  };

  return (
    <div className="editor-section-stack">
      <div className="segment-tabs compact">
        <button
          type="button"
          className={editMode === 'detail' ? 'is-active' : ''}
          onClick={() => switchMode('detail')}
        >
          {t.detailMode}
        </button>
        <button
          type="button"
          className={editMode === 'batch' ? 'is-active' : ''}
          onClick={() => switchMode('batch')}
        >
          {t.batchMode}
        </button>
      </div>

      <VariableChipBar vars={availableVars} onInsertVar={handleInsertVar} />

      {editMode === 'batch' ? (
        <div className="batch-box">
          <textarea
            ref={textareaRef}
            className="batch-textarea mono-input"
            rows={8}
            placeholder={t.batchPlaceholder}
            value={batchText}
            onChange={(e) => handleBatchChange(e.target.value)}
          />
          <p className="field-hint">{t.batchHint}</p>
        </div>
      ) : (
        <div className="text-items-list">
          {items.map((item, idx) => {
            const dotColor = item.color ?? pickSliceColor(idx, items.length);
            const weightText =
              item.weightExpr !== undefined
                ? item.weightExpr
                : String(item.weight ?? 1);

            // 检查当前是否在上下文中因权重 <= 0（含分列乘数 ×0）被自动隐藏
            const isHidden = !visibleSliceIds.has(item.id);
            const itemColRuleCount = (wheel.sourceColumnRules ?? []).filter(
              (r) => r.scope === 'item' && r.targetItemId === item.id
            ).length;

            const rawNumLabel = resolveTextItemRawValueLabel(item.label, item.value);
            const numericBadgeText =
              typeof item.value === 'number' && rawNumLabel
                ? formatBackendAnnotatedValue(item.label, item.value, rawNumLabel)
                : null;

            return (
              <div
                key={item.id}
                className={`text-item-card ${isHidden ? 'is-hidden-item' : ''}`}
              >
                <div className="text-item-main">
                  <button
                    type="button"
                    className="item-color-btn"
                    style={{ backgroundColor: dotColor }}
                    onClick={() => handleCycleColor(idx)}
                    title="点击切换扇区颜色"
                  />

                  <input
                    type="text"
                    className="item-label-input"
                    placeholder={t.itemLabelPlaceholder}
                    value={item.label}
                    onFocus={() => setActiveRowIndex(idx)}
                    onChange={(e) => {
                      const nextLabel = e.target.value;
                      updateItem(
                        idx,
                        typeof item.value === 'number'
                          ? { label: nextLabel }
                          : { label: nextLabel, value: nextLabel }
                      );
                    }}
                  />

                  <input
                    type="text"
                    className="item-weight-input mono-input"
                    placeholder={t.itemWeightPlaceholder}
                    value={weightText}
                    onFocus={() => setActiveRowIndex(idx)}
                    onChange={(e) => handleWeightInputChange(idx, e.target.value)}
                  />

                  <button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => handleDeleteItem(idx)}
                    title="删除选项"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="text-item-sub">
                  <label className="numeric-val-wrap">
                    <span>{t.backingNumberPrefix}</span>
                    <OptionalNumericInput
                      className="item-numval-input mono-input"
                      placeholder={t.backingNumberPlaceholder}
                      value={typeof item.value === 'number' ? item.value : undefined}
                      onFocus={() => setActiveRowIndex(idx)}
                      onCommit={(nextNum) =>
                        updateItem(idx, {
                          value: nextNum !== undefined ? nextNum : item.label,
                        })
                      }
                    />
                  </label>

                  {numericBadgeText && (
                    <span className="numeric-alias-badge" title={numericBadgeText}>
                      {numericBadgeText}
                    </span>
                  )}
                </div>

                <div className="text-item-sub">
                  <label className="jump-select-wrap">
                    <span>{t.jumpPrefix}</span>
                    <select
                      value={item.jumpToWheelId ?? ''}
                      onChange={(e) =>
                        updateItem(idx, {
                          jumpToWheelId: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">{t.jumpNone}</option>
                      {otherWheels.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {onAddItemColumnRule && otherWheels.length > 0 && (
                    <button
                      type="button"
                      className={`item-col-rule-btn ${itemColRuleCount > 0 ? 'has-rules' : ''}`}
                      onClick={() => onAddItemColumnRule(item.id)}
                      title="为该选项配置前置盘分列乘数"
                    >
                      <Columns3 size={11} />
                      <span>
                        {t.itemColumnBtn}
                        {itemColRuleCount > 0 ? ` (${itemColRuleCount})` : ''}
                      </span>
                    </button>
                  )}

                  {isHidden && (
                    <span className="hidden-status-tag">{t.hiddenBadge}</span>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            className="add-item-btn"
            onClick={handleAddItem}
          >
            <Plus size={15} />
            <span>{t.addItem}</span>
          </button>
        </div>
      )}
    </div>
  );
};
