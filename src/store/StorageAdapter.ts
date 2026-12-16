import type { SpinProject, SpinRecord } from '../core/types';

/**
 * 存储适配器接口（适配器模式 Adapter Pattern）
 * 当前使用浏览器 LocalStorage，后续若要接入 GitHub Gist / 云同步 / IndexedDB，
 * 只需新增一个实现此接口的类替换即可，上层代码零改动。
 */
export interface IStorageAdapter {
  loadProject(): SpinProject | null;
  saveProject(project: SpinProject): void;
  loadHistory(projectId: string): SpinRecord[];
  saveHistory(projectId: string, records: SpinRecord[]): void;
  clearHistory(projectId: string): void;
}

const PROJECT_STORAGE_KEY = 'projectspin:active_project:v1';
const HISTORY_PREFIX = 'projectspin:history:v1:';

export class LocalStorageAdapter implements IStorageAdapter {
  loadProject(): SpinProject | null {
    try {
      const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SpinProject;
      if (!parsed || !Array.isArray(parsed.wheels)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  saveProject(project: SpinProject): void {
    try {
      localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project));
    } catch {
      // 忽略无痕模式或配额超限错误
    }
  }

  loadHistory(projectId: string): SpinRecord[] {
    try {
      const raw = localStorage.getItem(`${HISTORY_PREFIX}${projectId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SpinRecord[]) : [];
    } catch {
      return [];
    }
  }

  saveHistory(projectId: string, records: SpinRecord[]): void {
    try {
      localStorage.setItem(`${HISTORY_PREFIX}${projectId}`, JSON.stringify(records));
    } catch {
      // 忽略存储错误
    }
  }

  clearHistory(projectId: string): void {
    try {
      localStorage.removeItem(`${HISTORY_PREFIX}${projectId}`);
    } catch {
      // 忽略存储错误
    }
  }
}

/** 导出套盘为可分享的格式化 JSON 字符串 */
export function exportProjectToJson(project: SpinProject): string {
  return JSON.stringify(project, null, 2);
}

/** 解析并校验导入的 JSON 套盘 */
export function importProjectFromJson(raw: string): SpinProject {
  const parsed = JSON.parse(raw) as Partial<SpinProject>;
  if (
    !parsed ||
    typeof parsed.name !== 'string' ||
    !Array.isArray(parsed.wheels) ||
    parsed.wheels.length === 0
  ) {
    throw new Error('套盘结构不完整：缺少 name 或 wheels');
  }
  return {
    id: parsed.id ?? `project_${Date.now()}`,
    name: parsed.name,
    description: parsed.description,
    schemaVersion: parsed.schemaVersion ?? 1,
    wheels: parsed.wheels,
    globalTagRules: parsed.globalTagRules ?? [],
  };
}

export const defaultStorage = new LocalStorageAdapter();
