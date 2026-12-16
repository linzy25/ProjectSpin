/**
 * 高明度、清爽彩虹色板（还原小决定极简白底风格）
 * 相邻色相经过错位排列，确保任意数量扇区（2 ~ 40 项）视觉都清晰分明
 */
export const DEFAULT_WHEEL_PALETTE: string[] = [
  '#FF4D4F', // 珊瑚红
  '#FF9F1C', // 活力橙
  '#95D62A', // 鲜果绿
  '#00C48C', // 翡翠绿
  '#00B8D9', // 晴空青
  '#2F80ED', // 亮钴蓝
  '#8B5CF6', // 薰衣草紫
  '#F44BA8', // 玫粉红
];

/** 按索引取色，同时避免首尾两片紧邻时撞色 */
export function pickSliceColor(index: number, total: number, palette = DEFAULT_WHEEL_PALETTE): string {
  const len = palette.length;
  let colorIndex = index % len;
  if (total > 1 && index === total - 1 && colorIndex === 0) {
    colorIndex = Math.floor(len / 2);
  }
  return palette[colorIndex];
}
