import React from 'react';
import {
  formatBackendAnnotatedValue,
  formatCompactAnnotatedValue,
} from '../../core/valueFormat';
import { i18n } from '../../core/i18n';

export interface UpstreamVarItem {
  name: string;
  currentValue?: string | number;
  currentLabel?: string;
  currentRawValueLabel?: string;
}

export interface VariableChipBarProps {
  vars: UpstreamVarItem[];
  onInsertVar: (token: string) => void;
}

/** 格式化变量引用语法（含空格或特殊符号时自动包裹 @[...]） */
export function formatVarToken(name: string): string {
  return /^[\p{L}\p{N}_]+$/u.test(name) ? `@${name}` : `@[${name}]`;
}

/** 共用前置变量快捷插入条 */
export const VariableChipBar: React.FC<VariableChipBarProps> = ({
  vars,
  onInsertVar,
}) => {
  const t = i18n.dict.editor;

  return (
    <div className="var-chip-section">
      <span className="var-chip-label">{t.insertVarTitle}：</span>
      {vars.length === 0 ? (
        <span className="var-chip-empty">{t.noUpstreamVars}</span>
      ) : (
        <div className="var-chip-bar">
          {vars.map((v) => {
            const token = formatVarToken(v.name);
            const labelStr = v.currentLabel ?? String(v.currentValue ?? '');
            const compactVal =
              v.currentValue !== undefined
                ? v.currentRawValueLabel
                  ? formatCompactAnnotatedValue(
                      labelStr,
                      v.currentValue,
                      v.currentRawValueLabel
                    )
                  : String(v.currentValue)
                : undefined;
            const fullTitle =
              v.currentValue !== undefined && v.currentRawValueLabel
                ? `插入 ${token}（当前背后值：${formatBackendAnnotatedValue(
                    labelStr,
                    v.currentValue,
                    v.currentRawValueLabel
                  )}）`
                : `插入 ${token}`;

            return (
              <button
                key={v.name}
                type="button"
                className="var-chip-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsertVar(token)}
                title={fullTitle}
              >
                <span className="var-chip-name">{token}</span>
                {compactVal !== undefined && (
                  <span className="var-chip-val">={compactVal}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
