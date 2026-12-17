import type { DistributionConfig, WheelItem } from '../../core/types';

/**
 * 批量文本快写格式与 WheelItem[] 之间的无损转换工具
 *
 * 格式约定：
 * - `苹果`                           -> weight = 1
 * - `稀有大奖 : 0.5`                 -> weight = 0.5
 * - `体校生 : @身高 >= 180 ? 5 : 0`  -> weightExpr = "@身高 >= 180 ? 5 : 0"
 *
 * 仅按第一个英文 `:` 或中文 `：` 拆分，避免破坏三元表达式中的冒号。
 */

export function serializeItemsToBatchText(items: WheelItem[]): string {
  return items
    .map((item) => {
      const head =
        typeof item.value === 'number' &&
        Number.isFinite(item.value) &&
        String(item.value) !== item.label
          ? `${item.label}=${item.value}`
          : item.label;

      if (item.weightExpr && item.weightExpr.trim()) {
        return `${head} : ${item.weightExpr.trim()}`;
      }
      if (item.weight !== undefined && item.weight !== 1) {
        return `${head} : ${item.weight}`;
      }
      return head;
    })
    .join('\n');
}

export function parseBatchTextToItems(
  text: string,
  previousItems: WheelItem[] = []
): WheelItem[] {
  const prevByLabel = new Map<string, WheelItem>();
  for (const item of previousItems) {
    if (!prevByLabel.has(item.label)) {
      prevByLabel.set(item.label, item);
    }
  }

  const lines = text.split(/\r?\n/);
  const result: WheelItem[] = [];

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;

    const colonIdx = findFirstSeparatorColon(line);
    let labelPart = line;
    let weightPart = '';

    if (colonIdx > 0) {
      labelPart = line.slice(0, colonIdx).trim();
      weightPart = line.slice(colonIdx + 1).trim();
    }

    let label = labelPart;
    let explicitNumericValue: number | undefined;
    const aliasMatch = /^(.+?)\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(labelPart);
    if (aliasMatch) {
      label = aliasMatch[1].trim();
      explicitNumericValue = Number(aliasMatch[2]);
    }
    if (!label) return;

    const existing = prevByLabel.get(label);
    const base: WheelItem = {
      id: existing?.id ?? `item_${Date.now()}_${index}`,
      label,
      value:
        explicitNumericValue !== undefined
          ? explicitNumericValue
          : existing?.value !== undefined && existing.label === label
            ? existing.value
            : label,
      color: existing?.color,
      jumpToWheelId: existing?.jumpToWheelId,
      tags: existing?.tags,
      multiplier: existing?.multiplier,
    };

    if (!weightPart) {
      base.weight = 1;
      delete base.weightExpr;
    } else if (/^-?\d+(\.\d+)?$/.test(weightPart)) {
      base.weight = Number(weightPart);
      delete base.weightExpr;
    } else {
      base.weight = 1;
      base.weightExpr = weightPart;
    }

    result.push(base);
  });

  return result;
}

/**
 * 将预设分布曲线转换为等价的 f(x) 数学表达式字符串，
 * 供“转为函数微调”按钮一键带入自定义函数编辑器。
 */
export function generateFormulaFromPreset(
  config: DistributionConfig,
  minVal: number,
  maxVal: number
): string {
  const lo = Math.min(minVal, maxVal);
  const hi = Math.max(minVal, maxVal);
  const span = Math.max(1e-6, hi - lo);

  switch (config.type) {
    case 'uniform':
      return '1';

    case 'normal': {
      const centerExpr = config.centerExpr?.trim();
      const centerStr = centerExpr
        ? `(${centerExpr})`
        : String(Number((config.center ?? (lo + hi) / 2).toFixed(4)));
      const sigma = Number(
        Math.max(1e-4, config.spread ?? span * 0.22).toFixed(4)
      );
      return `exp(-0.5 * ((x - ${centerStr}) / ${sigma}) ^ 2)`;
    }

    case 'decay': {
      const steepness = Number(Math.max(0.1, config.steepness ?? 2.5).toFixed(4));
      const factor = config.direction === 'asc' ? '1 - i / max(1, n - 1)' : 'i / max(1, n - 1)';
      return `exp(-${steepness} * (${factor}))`;
    }

    case 'u-shape': {
      const steepness = Number(Math.max(0.5, config.steepness ?? 2.5).toFixed(4));
      return `0.15 + abs((i / max(1, n - 1)) * 2 - 1) ^ ${steepness} * 3`;
    }

    case 'custom':
      return config.formula?.trim() || '1';
  }
}

function findFirstSeparatorColon(line: string): number {
  const enIdx = line.indexOf(':');
  const zhIdx = line.indexOf('：');
  if (enIdx === -1) return zhIdx;
  if (zhIdx === -1) return enIdx;
  return Math.min(enIdx, zhIdx);
}
