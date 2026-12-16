import React from 'react';
import { i18n } from '../../core/i18n';

export interface UpstreamVarItem {
  name: string;
  currentValue?: string | number;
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
            return (
              <button
                key={v.name}
                type="button"
                className="var-chip-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsertVar(token)}
                title={`插入 ${token}`}
              >
                <span className="var-chip-name">{token}</span>
                {v.currentValue !== undefined && (
                  <span className="var-chip-val">={String(v.currentValue)}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
