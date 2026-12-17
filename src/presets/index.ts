import type { SpinProject } from '../core/types';
import { HIGH_SCHOOL_LIFE_PRESET } from './highSchoolLifePreset';
import { LIFE_PROFILE_PRESET } from './lifeProfilePreset';

export { HIGH_SCHOOL_LIFE_PRESET } from './highSchoolLifePreset';
export { LIFE_PROFILE_PRESET } from './lifeProfilePreset';

/** 全量内置预设套盘列表（目录中支持一键切换） */
export const BUILTIN_PRESETS: readonly SpinProject[] = [
  HIGH_SCHOOL_LIFE_PRESET,
  LIFE_PROFILE_PRESET,
];

/** 首次打开时的默认内置套盘 */
export const DEFAULT_PRESET: SpinProject = HIGH_SCHOOL_LIFE_PRESET;

/** 深拷贝预设套盘，避免用户在编辑或排序时污染内置常量 */
export function clonePreset(preset: SpinProject): SpinProject {
  return JSON.parse(JSON.stringify(preset)) as SpinProject;
}

/** 按预设 ID 查找内置预设 */
export function findBuiltinPreset(id: string): SpinProject | undefined {
  return BUILTIN_PRESETS.find((preset) => preset.id === id);
}
