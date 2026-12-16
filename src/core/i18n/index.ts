import type { ILocaleDictionary, LocaleCode } from './types';
import { zhCN } from './zh-CN';

/**
 * 多语言管理服务（单例注册表模式）
 * 后续扩展英文等语言时，只需调用 `i18n.registerLocale('en-US', enUS)` 与 `i18n.setLocale('en-US')`。
 */
export class I18nService {
  private locales = new Map<LocaleCode, ILocaleDictionary>();
  private currentLocale: LocaleCode = 'zh-CN';

  constructor() {
    this.registerLocale('zh-CN', zhCN);
  }

  registerLocale(code: LocaleCode, dictionary: ILocaleDictionary): void {
    this.locales.set(code, dictionary);
  }

  setLocale(code: LocaleCode): void {
    if (!this.locales.has(code)) {
      throw new Error(`未注册的语言包: ${code}`);
    }
    this.currentLocale = code;
  }

  getLocale(): LocaleCode {
    return this.currentLocale;
  }

  get dict(): ILocaleDictionary {
    return this.locales.get(this.currentLocale) ?? zhCN;
  }

  /** 简单模板替换，例如 format('共 {count} 项', { count: 5 }) -> '共 5 项' */
  format(template: string, params: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (_, key: string) =>
      params[key] !== undefined ? String(params[key]) : `{${key}}`
    );
  }
}

export const i18n = new I18nService();
export type { ILocaleDictionary, LocaleCode };
