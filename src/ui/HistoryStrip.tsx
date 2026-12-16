import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { SpinRecord } from '../core/types';
import { i18n } from '../core/i18n';

export interface HistoryStripProps {
  records: SpinRecord[];
  activeWheelId: string;
  onSelectWheel: (wheelId: string) => void;
  onClearHistory: () => void;
}

/**
 * 前端常驻「过去转盘结果」展示条
 * 专为视频创作者设计：观众始终能一眼看到前面已抽出的所有人物属性/前置结果，
 * 无需后期手动打字幕面板；点击任一条结果可快速跳回对应转盘。
 */
export const HistoryStrip: React.FC<HistoryStripProps> = ({
  records,
  activeWheelId,
  onSelectWheel,
  onClearHistory,
}) => {
  const t = i18n.dict.history;

  return (
    <div className="history-strip">
      <div className="history-header">
        <span className="history-title">
          {t.title}
          {records.length > 0 && <span className="history-count">{records.length}</span>}
        </span>
        {records.length > 0 && (
          <button
            type="button"
            className="history-clear-btn"
            onClick={onClearHistory}
            title={t.clearAll}
          >
            <RotateCcw size={12} />
            <span>{t.clearAll}</span>
          </button>
        )}
      </div>

      {records.length === 0 ? (
        <div className="history-empty">{t.empty}</div>
      ) : (
        <div className="history-chips">
          {records.map((rec) => {
            const isCurrent = rec.wheelId === activeWheelId;
            return (
              <button
                key={rec.wheelId}
                type="button"
                className={`history-chip ${isCurrent ? 'is-current' : ''}`}
                onClick={() => onSelectWheel(rec.wheelId)}
                title={t.clickToJump}
              >
                <span className="history-dot" style={{ backgroundColor: rec.color }} />
                <span className="history-chip-key">{rec.wheelName}</span>
                <span className="history-chip-val">{rec.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
