import type { NumericWheelSpec } from './types';

/** 规范化数字键名，消除浮点误差，确保 `65` / `65.0` 映射一致 */
export function normalizeNumericKey(val: number): string {
  return String(Number(val.toFixed(4)));
}

/** 生成数字盘的原始数字展示文本（如 `65kg` 或 `65`） */
export function formatNumericRawLabel(val: number, unit?: string): string {
  const suffix = unit ?? '';
  return suffix ? `${val}${suffix}` : String(val);
}

/**
 * 解析数字盘单个数值的界面展示文字与背后数字展示文本
 * 优先级：精确单值标注 `valueLabels` > 区间标注 `rangeLabels`（重叠取后者） > 原始数字文本
 */
export function resolveNumericSliceDisplay(
  val: number,
  spec: NumericWheelSpec
): { label: string; rawValueLabel?: string } {
  const raw = formatNumericRawLabel(val, spec.unit);
  const key = normalizeNumericKey(val);
  let alias = (spec.valueLabels?.[key] ?? spec.valueLabels?.[String(val)])?.trim() ?? '';

  if (!alias && spec.rangeLabels && spec.rangeLabels.length > 0) {
    for (let i = spec.rangeLabels.length - 1; i >= 0; i--) {
      const range = spec.rangeLabels[i];
      if (!Number.isFinite(range.min) || !Number.isFinite(range.max)) continue;
      const lo = Math.min(range.min, range.max) - 1e-9;
      const hi = Math.max(range.min, range.max) + 1e-9;
      const trimmed = range.label.trim();
      if (trimmed && val >= lo && val <= hi) {
        alias = trimmed;
        break;
      }
    }
  }

  if (alias && alias !== raw) {
    return { label: alias, rawValueLabel: raw };
  }
  return { label: raw };
}

/** 当文本盘选项具有不同于文字标签的背后数值时，返回原始数字展示文本 */
export function resolveTextItemRawValueLabel(
  label: string,
  value: string | number | undefined
): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && String(value) !== label.trim()) {
    return String(value);
  }
  return undefined;
}

/** 提取后台展示所需的原始数字文本；仅当背后确为数字且存在不同于表面文字的标注时返回 */
export function getRawNumericDisplay(
  label: string,
  value: string | number,
  rawValueLabel?: string
): string | undefined {
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    rawValueLabel &&
    rawValueLabel !== label
  ) {
    return rawValueLabel;
  }
  return undefined;
}

/** 后台完整标注格式：`65kg（标注：中等体重）` */
export function formatBackendAnnotatedValue(
  label: string,
  value: string | number,
  rawValueLabel?: string
): string {
  const raw = getRawNumericDisplay(label, value, rawValueLabel);
  return raw ? `${raw}（标注：${label}）` : label;
}

/** 紧凑胶囊/下拉菜单标注格式：`65kg（中等体重）` */
export function formatCompactAnnotatedValue(
  label: string,
  value: string | number,
  rawValueLabel?: string
): string {
  const raw = getRawNumericDisplay(label, value, rawValueLabel);
  return raw ? `${raw}（${label}）` : label;
}
