import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CopyPlus,
  Download,
  Layers,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ResolvedWheel,
  SpinContext,
  SpinProject,
  SpinRecord,
  WheelConfig,
} from '../core/types';
import { defaultWheelEngine } from '../core/WheelEngine';
import { formatBackendAnnotatedValue } from '../core/valueFormat';
import { i18n } from '../core/i18n';

export interface WheelListViewProps {
  project: SpinProject;
  presets: readonly SpinProject[];
  isOpen: boolean;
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
  onSelectPreset: (preset: SpinProject) => void;
}

/** 统计套盘中的独立分区数量 */
function countDistinctZones(preset: SpinProject): number {
  const zones = new Set(
    preset.wheels.map((w) => w.zone?.trim()).filter((z): z is string => Boolean(z))
  );
  return Math.max(1, zones.size);
}

/**
 * 转盘目录列表视图：分区展示、快速搜索、预设套盘一键切换与排序 CRUD
 */
export const WheelListView: React.FC<WheelListViewProps> = ({
  project,
  presets,
  isOpen,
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
  onSelectPreset,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const focusCardRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [presetSheetOpen, setPresetSheetOpen] = useState(false);
  const t = i18n.dict.list;

  // 当套盘结构或已抽记录变动时缓存一次各盘解析快照，搜索输入时不重复运算
  const resolvedByWheelId = useMemo(() => {
    const map = new Map<string, ResolvedWheel>();
    for (const wheel of project.wheels) {
      map.set(wheel.id, defaultWheelEngine.resolveWheel(wheel, project, context));
    }
    return map;
  }, [project, context]);

  const recordMap = useMemo(() => {
    const map = new Map<string, SpinRecord>();
    for (const r of context.records) {
      map.set(r.wheelId, r);
    }
    return map;
  }, [context.records]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;
  const showSearch = project.wheels.length >= 10;

  // 切换到不同套盘时清空搜索词
  useEffect(() => {
    setSearchQuery('');
  }, [project.id]);

  // 滑入目录时自动将推荐盘或当前盘滚动进可视区
  const scrollTargetId = recommendedNextWheelId || activeWheelId;
  useEffect(() => {
    if (!isOpen || isSearching) return;
    const timer = window.setTimeout(() => {
      focusCardRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, isSearching, scrollTargetId]);

  const filteredEntries = useMemo(() => {
    const entries = project.wheels.map((wheel, index) => ({ wheel, index }));
    if (!trimmedQuery) return entries;
    return entries.filter(({ wheel }) => {
      const hay = `${wheel.name} ${wheel.zone ?? ''} ${wheel.description ?? ''}`.toLowerCase();
      return hay.includes(trimmedQuery);
    });
  }, [project.wheels, trimmedQuery]);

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

  let lastZone: string | undefined;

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
            onClick={() => setPresetSheetOpen(true)}
            title={t.switchPreset}
          >
            <Layers size={17} />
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

      {showSearch && (
        <div className="list-search-bar">
          <div className="list-search-input-wrap">
            <Search size={14} className="list-search-icon" />
            <input
              type="text"
              className="list-search-input"
              placeholder={t.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {isSearching && (
              <button
                type="button"
                className="list-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="清空搜索"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="list-scroll">
        {filteredEntries.length === 0 ? (
          <div className="list-search-empty">{t.searchEmpty}</div>
        ) : (
          filteredEntries.map(({ wheel, index }) => {
            const resolved = resolvedByWheelId.get(wheel.id);
            const record = recordMap.get(wheel.id);
            const isCurrent = wheel.id === activeWheelId;
            const isRecommended = wheel.id === recommendedNextWheelId;
            const isScrollFocus = wheel.id === scrollTargetId;

            const zoneTitle = wheel.zone?.trim();
            const showZoneHeader = Boolean(zoneTitle) && zoneTitle !== lastZone;
            if (zoneTitle) {
              lastZone = zoneTitle;
            }

            const activeCount = resolved?.slices.length ?? 0;
            const totalCount = resolved?.totalCandidates ?? 0;
            const hiddenCount = resolved?.hiddenCount ?? 0;

            const countLabel =
              hiddenCount > 0
                ? i18n.format(t.dynamicOptionCount, {
                    active: activeCount,
                    total: totalCount,
                  })
                : i18n.format(t.optionCount, { count: activeCount });

            return (
              <React.Fragment key={wheel.id}>
                {showZoneHeader && (
                  <div className="list-zone-header">{zoneTitle}</div>
                )}

                <div
                  ref={isScrollFocus ? focusCardRef : undefined}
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
                        <span className="card-tag card-tag-numeric">
                          {t.numericTag}
                        </span>
                      )}
                      {wheel.isBranchOnly && (
                        <span className="card-tag card-tag-branch">
                          {t.branchTag}
                        </span>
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
                        <strong>
                          {formatBackendAnnotatedValue(
                            record.label,
                            record.value,
                            record.rawValueLabel
                          )}
                        </strong>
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
                        disabled={isSearching || index === 0}
                        onClick={() => onMoveWheel(wheel.id, -1)}
                        title={t.moveUp}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="card-action-btn"
                        disabled={isSearching || index === project.wheels.length - 1}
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
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* 右下角珊瑚红圆形加号悬浮按钮 */}
      <button
        type="button"
        className="list-fab-add"
        onClick={onAddWheel}
        title={t.addWheel}
      >
        <Plus size={24} />
      </button>

      {/* 内置套盘预设一键切换抽屉 */}
      {presetSheetOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => setPresetSheetOpen(false)}
        >
          <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <h2>{t.presetDrawerTitle}</h2>
                <p className="drawer-sub">{t.presetDrawerSub}</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setPresetSheetOpen(false)}
                title={i18n.dict.settings.close}
              >
                <X size={18} />
              </button>
            </div>

            <div className="preset-list">
              {presets.map((preset) => {
                const isActive = preset.id === project.id;
                const hasUpdate =
                  isActive &&
                  (preset.presetRevision ?? 0) > (project.presetRevision ?? 0);
                return (
                  <div
                    key={preset.id}
                    className={`preset-card ${isActive ? 'is-active' : ''}`}
                  >
                    <div className="preset-card-top">
                      <div className="preset-card-title-row">
                        <span className="preset-card-title">{preset.name}</span>
                        {isActive && (
                          <span className="preset-card-badge">
                            {t.presetCurrentBadge}
                          </span>
                        )}
                        {hasUpdate && (
                          <span className="preset-card-badge is-update">
                            {i18n.format(t.presetUpdateBadge, {
                              rev: preset.presetRevision ?? 1,
                            })}
                          </span>
                        )}
                      </div>
                      <span className="preset-card-meta">
                        {i18n.format(t.presetWheelCount, {
                          count: preset.wheels.length,
                          zones: countDistinctZones(preset),
                        })}
                      </span>
                    </div>

                    {preset.description && (
                      <p className="preset-card-desc">{preset.description}</p>
                    )}

                    <div className="preset-card-actions">
                      <button
                        type="button"
                        className={`preset-apply-btn ${
                          isActive && !hasUpdate ? 'is-secondary' : ''
                        }`}
                        onClick={() => {
                          onSelectPreset(preset);
                          setPresetSheetOpen(false);
                        }}
                      >
                        {hasUpdate
                          ? i18n.format(t.presetUpdateBtn, {
                              rev: preset.presetRevision ?? 1,
                            })
                          : isActive
                            ? t.presetResetBtn
                            : t.presetApplyBtn}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
