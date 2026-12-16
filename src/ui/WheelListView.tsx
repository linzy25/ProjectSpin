import React, { useRef } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CopyPlus,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SpinContext, SpinProject, SpinRecord, WheelConfig } from '../core/types';
import { defaultWheelEngine } from '../core/WheelEngine';
import { i18n } from '../core/i18n';

export interface WheelListViewProps {
  project: SpinProject;
  context: SpinContext;
  activeWheelId: string;
  recommendedNextWheelId: string | null;
  onSelectWheel: (wheelId: string) => void;
  onClose: () => void;
  onAddWheel: () => void;
  onEditWheel: (wheel: WheelConfig) => void;
  onDuplicateWheel: (wheel: WheelConfig) => void;
  onDeleteWheel: (wheel: WheelConfig) => void;
  onMoveWheel: (wheelId: string, delta: -1 | 1) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => void;
  onResetPreset: () => void;
}

/**
 * 转盘目录列表视图（还原截图 3 & 4 的干净白卡、红色当前框与右下角红圆 + 按钮）
 */
export const WheelListView: React.FC<WheelListViewProps> = ({
  project,
  context,
  activeWheelId,
  recommendedNextWheelId,
  onSelectWheel,
  onClose,
  onAddWheel,
  onEditWheel,
  onDuplicateWheel,
  onDeleteWheel,
  onMoveWheel,
  onExportJson,
  onImportJson,
  onResetPreset,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const t = i18n.dict.list;

  const recordMap = new Map<string, SpinRecord>();
  for (const r of context.records) {
    recordMap.set(r.wheelId, r);
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="list-view">
      <header className="list-header">
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          title={t.backToWheel}
        >
          <ArrowLeft size={20} />
        </button>
        <div className="list-header-title">
          <h1>{t.title}</h1>
          <span className="list-project-sub">{project.name}</span>
        </div>
        <div className="list-header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => fileInputRef.current?.click()}
            title={t.importJson}
          >
            <Upload size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onExportJson}
            title={t.exportJson}
          >
            <Download size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onResetPreset}
            title={t.resetPreset}
          >
            <RotateCcw size={17} />
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
      </header>

      <div className="list-scroll">
        {project.wheels.map((wheel, index) => {
          const resolved = defaultWheelEngine.resolveWheel(wheel, project, context);
          const record = recordMap.get(wheel.id);
          const isCurrent = wheel.id === activeWheelId;
          const isRecommended = wheel.id === recommendedNextWheelId;

          const countLabel =
            resolved.hiddenCount > 0
              ? i18n.format(t.dynamicOptionCount, {
                  active: resolved.slices.length,
                  total: resolved.totalCandidates,
                })
              : i18n.format(t.optionCount, { count: resolved.slices.length });

          return (
            <div
              key={wheel.id}
              role="button"
              tabIndex={0}
              className={`wheel-card ${isCurrent ? 'is-active' : ''} ${
                isRecommended ? 'is-recommended' : ''
              }`}
              onClick={() => onSelectWheel(wheel.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectWheel(wheel.id);
              }}
            >
              <div className="wheel-card-top">
                <div className="wheel-card-title-row">
                  <span className="wheel-card-title">{wheel.name}</span>
                  {wheel.mode === 'numeric' && (
                    <span className="card-tag card-tag-numeric">{t.numericTag}</span>
                  )}
                  {wheel.isBranchOnly && (
                    <span className="card-tag card-tag-branch">{t.branchTag}</span>
                  )}
                </div>

                {isRecommended && (
                  <span className="recommended-pill">
                    <Sparkles size={12} />
                    {t.recommendedNext}
                  </span>
                )}
              </div>

              {wheel.description && (
                <p className="wheel-card-desc">{wheel.description}</p>
              )}

              {record && (
                <div className="wheel-card-result-row">
                  <span className="wheel-card-result">
                    <span
                      className="result-dot"
                      style={{ backgroundColor: record.color }}
                    />
                    {t.spunResultPrefix}
                    <strong>{record.label}</strong>
                  </span>
                </div>
              )}

              <div className="wheel-card-footer">
                <span className="wheel-card-meta">
                  {wheel.zone ? `${wheel.zone} · ` : ''}
                  {countLabel}
                </span>

                <div
                  className="wheel-card-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="card-action-btn"
                    disabled={index === 0}
                    onClick={() => onMoveWheel(wheel.id, -1)}
                    title={t.moveUp}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="card-action-btn"
                    disabled={index === project.wheels.length - 1}
                    onClick={() => onMoveWheel(wheel.id, 1)}
                    title={t.moveDown}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="card-action-btn"
                    onClick={() => onEditWheel(wheel)}
                    title={t.editWheel}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="card-action-btn"
                    onClick={() => onDuplicateWheel(wheel)}
                    title={t.duplicateWheel}
                  >
                    <CopyPlus size={14} />
                  </button>
                  <button
                    type="button"
                    className="card-action-btn is-danger"
                    onClick={() => onDeleteWheel(wheel)}
                    title={t.deleteWheel}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 还原截图 3 右下角珊瑚红圆形加号悬浮按钮 */}
      <button
        type="button"
        className="list-fab-add"
        onClick={onAddWheel}
        title={t.addWheel}
      >
        <Plus size={24} />
      </button>
    </div>
  );
};
