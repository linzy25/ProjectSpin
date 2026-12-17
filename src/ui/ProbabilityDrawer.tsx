import React from 'react';
import { X } from 'lucide-react';
import type { ResolvedWheel, WheelConfig } from '../core/types';
import { getRawNumericDisplay } from '../core/valueFormat';
import { i18n } from '../core/i18n';

export interface ProbabilityDrawerProps {
  open: boolean;
  wheel: WheelConfig;
  resolved: ResolvedWheel;
  onClose: () => void;
}

/**
 * 实时概率与联动检查面板（第 1 步先支持查看实时分布与联动结果；第 2 步扩展为完整可视化编辑器）
 */
export const ProbabilityDrawer: React.FC<ProbabilityDrawerProps> = ({
  open,
  wheel,
  resolved,
  onClose,
}) => {
  if (!open) return null;
  const t = i18n.dict.inspector;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2>
              {wheel.name} · {t.title}
            </h2>
            <p className="drawer-sub">{wheel.description ?? t.formulaHint}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title={t.close}>
            <X size={18} />
          </button>
        </div>

        {resolved.hiddenCount > 0 && (
          <div className="drawer-notice">
            {i18n.format(t.hiddenNote, { count: resolved.hiddenCount })}
          </div>
        )}

        <div className="drawer-table-wrap">
          <table className="prob-table">
            <thead>
              <tr>
                <th>{t.optionHeader}</th>
                <th>{t.probabilityHeader}</th>
                <th style={{ textAlign: 'right' }}>{t.weightHeader}</th>
              </tr>
            </thead>
            <tbody>
              {resolved.slices.map((slice) => {
                const pct = (slice.probability * 100).toFixed(1);
                const rawDisplay = getRawNumericDisplay(
                  slice.label,
                  slice.value,
                  slice.rawValueLabel
                );
                return (
                  <tr key={slice.id}>
                    <td>
                      <div className="prob-label">
                        <span
                          className="prob-dot"
                          style={{ backgroundColor: slice.color }}
                        />
                        {rawDisplay ? (
                          <span className="prob-annotated">
                            <strong>{rawDisplay}</strong>
                            <span className="prob-alias-note">
                              （标注：{slice.label}）
                            </span>
                          </span>
                        ) : (
                          <span>{slice.label}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="prob-bar-cell">
                        <div className="prob-bar-track">
                          <div
                            className="prob-bar-fill"
                            style={{
                              width: `${Math.min(100, slice.probability * 100)}%`,
                              backgroundColor: slice.color,
                            }}
                          />
                        </div>
                        <span className="prob-pct">{pct}%</span>
                      </div>
                    </td>
                    <td className="prob-weight">{slice.weight.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
