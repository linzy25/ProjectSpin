import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  List,
  Monitor,
  PlayCircle,
  SlidersHorizontal,
  Smartphone,
  SquarePen,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ResolvedSlice,
  SpinProject,
  SpinRecord,
  WheelConfig,
} from './core/types';
import { defaultWheelEngine } from './core/WheelEngine';
import { i18n } from './core/i18n';
import {
  defaultStorage,
  exportProjectToJson,
  importProjectFromJson,
} from './store/StorageAdapter';
import { LIFE_PROFILE_PRESET } from './presets/lifeProfilePreset';
import { WheelCanvas } from './ui/WheelCanvas';
import { HistoryStrip } from './ui/HistoryStrip';
import { WheelListView } from './ui/WheelListView';
import { ProbabilityDrawer } from './ui/ProbabilityDrawer';
import { WheelEditorDrawer } from './ui/editor/WheelEditorDrawer';
import { spinSound } from './ui/sound';

type ViewMode = 'wheel' | 'list';
type StageLayout = 'portrait' | 'wide';

export const App: React.FC = () => {
  // 套盘状态（自动持久化到 LocalStorage）
  const [project, setProject] = useState<SpinProject>(
    () => defaultStorage.loadProject() ?? LIFE_PROFILE_PRESET
  );
  const [records, setRecords] = useState<SpinRecord[]>(() =>
    defaultStorage.loadHistory(
      (defaultStorage.loadProject() ?? LIFE_PROFILE_PRESET).id
    )
  );

  // 舞台与导航状态
  const [activeWheelId, setActiveWheelId] = useState<string>(
    () => project.wheels[0]?.id ?? ''
  );
  const [recommendedNextId, setRecommendedNextId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('wheel');

  // 旋转动画状态
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinTrigger, setSpinTrigger] = useState(0);
  const [targetSlice, setTargetSlice] = useState<ResolvedSlice | null>(null);
  const [winnerSliceId, setWinnerSliceId] = useState<string | null>(null);
  const [pointerSlice, setPointerSlice] = useState<ResolvedSlice | null>(null);

  // 录屏与辅助偏好
  const [stageLayout, setStageLayout] = useState<StageLayout>('portrait');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showHistory, setShowHistory] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [editorState, setEditorState] = useState<{
    mode: 'create' | 'edit';
    wheel: WheelConfig;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const advanceTimerRef = useRef<number | null>(null);

  // 同步存储
  useEffect(() => {
    defaultStorage.saveProject(project);
  }, [project]);

  useEffect(() => {
    defaultStorage.saveHistory(project.id, records);
  }, [project.id, records]);

  useEffect(() => {
    spinSound.enabled = soundEnabled;
  }, [soundEnabled]);

  // 清理自动跳转定时器
  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAdvanceTimer(), [clearAdvanceTimer]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  // 构建运行时上下文并计算当前转盘的动态扇区
  const context = useMemo(
    () => defaultWheelEngine.buildContext(records),
    [records]
  );

  const activeWheel = useMemo(
    () =>
      project.wheels.find((w) => w.id === activeWheelId) ?? project.wheels[0],
    [project.wheels, activeWheelId]
  );

  const resolvedWheel = useMemo(() => {
    if (!activeWheel) {
      return {
        wheelId: '',
        slices: [],
        totalCandidates: 0,
        hiddenCount: 0,
        referencedVars: [],
        isEmpty: true,
      };
    }
    return defaultWheelEngine.resolveWheel(activeWheel, project, context);
  }, [activeWheel, project, context]);

  // 进入指定转盘
  const handleEnterWheel = useCallback(
    (wheelId: string) => {
      clearAdvanceTimer();
      setActiveWheelId(wheelId);
      setWinnerSliceId(null);
      setTargetSlice(null);
      setIsSpinning(false);
      setViewMode('wheel');
    },
    [clearAdvanceTimer]
  );

  // 点击旋转
  const handleSpin = useCallback(() => {
    if (isSpinning || resolvedWheel.isEmpty || !activeWheel) return;
    clearAdvanceTimer();
    const picked = defaultWheelEngine.pickSlice(resolvedWheel.slices);
    if (!picked) return;

    setWinnerSliceId(null);
    setTargetSlice(picked);
    setIsSpinning(true);
    setSpinTrigger((prev) => prev + 1);
  }, [isSpinning, resolvedWheel, activeWheel, clearAdvanceTimer]);

  // “先退到目录再进入下一盘”的丝滑演出流
  const handleAdvanceViaDirectory = useCallback(
    (nextId: string | null) => {
      clearAdvanceTimer();
      setViewMode('list');
      if (nextId) {
        setRecommendedNextId(nextId);
        // 停顿 950ms 让观众看清目录和高亮的下一盘，再平滑滑入
        advanceTimerRef.current = window.setTimeout(() => {
          handleEnterWheel(nextId);
        }, 950);
      }
    },
    [clearAdvanceTimer, handleEnterWheel]
  );

  // 旋转完成回调
  const handleSpinComplete = useCallback(
    (slice: ResolvedSlice) => {
      setIsSpinning(false);
      setWinnerSliceId(slice.id);

      if (!activeWheel) return;

      const newRecord: SpinRecord = {
        wheelId: activeWheel.id,
        wheelName: activeWheel.name,
        sliceId: slice.id,
        label: slice.label,
        value: slice.value,
        color: slice.color,
        timestamp: Date.now(),
      };

      // 更新历史：如果重抽同一个转盘，就地更新它的值以保持档案栏整洁
      setRecords((prev) => {
        const idx = prev.findIndex((r) => r.wheelId === activeWheel.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = newRecord;
          return next;
        }
        return [...prev, newRecord];
      });

      const nextId = defaultWheelEngine.resolveNextWheelId(
        project,
        activeWheel,
        slice
      );
      setRecommendedNextId(nextId);

      // 若开启“自动退回目录再进入”，在停顿欣赏结果 1.2s 后自动退回目录并进入下一盘
      if (autoAdvance && nextId) {
        advanceTimerRef.current = window.setTimeout(() => {
          handleAdvanceViaDirectory(nextId);
        }, 1200);
      }
    },
    [activeWheel, project, autoAdvance, handleAdvanceViaDirectory]
  );

  // 空格键快捷演出控制：在转盘页按空格旋转，停转后再按空格直接退回目录进入下一盘
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (editorState !== null || inspectorOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(target.tagName)) {
        return;
      }
      e.preventDefault();
      if (viewMode === 'list') {
        if (recommendedNextId) {
          handleEnterWheel(recommendedNextId);
        } else {
          setViewMode('wheel');
        }
      } else if (!isSpinning) {
        if (winnerSliceId && recommendedNextId) {
          handleAdvanceViaDirectory(recommendedNextId);
        } else {
          handleSpin();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    viewMode,
    isSpinning,
    winnerSliceId,
    recommendedNextId,
    editorState,
    inspectorOpen,
    handleSpin,
    handleEnterWheel,
    handleAdvanceViaDirectory,
  ]);

  // 清空本局历史记录
  const handleClearHistory = () => {
    clearAdvanceTimer();
    setRecords([]);
    setWinnerSliceId(null);
    setRecommendedNextId(null);
    defaultStorage.clearHistory(project.id);
    if (project.wheels[0]) {
      setActiveWheelId(project.wheels[0].id);
    }
  };

  // 导出 JSON
  const handleExportJson = () => {
    const json = exportProjectToJson(project);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 导入 JSON
  const handleImportJson = (raw: string) => {
    try {
      const imported = importProjectFromJson(raw);
      setProject(imported);
      setRecords([]);
      setWinnerSliceId(null);
      setRecommendedNextId(null);
      setActiveWheelId(imported.wheels[0]?.id ?? '');
      showToast(i18n.dict.list.importSuccess);
    } catch {
      showToast(i18n.dict.list.importError);
    }
  };

  // 恢复默认内置人生档案套盘
  const handleResetPreset = () => {
    setProject(LIFE_PROFILE_PRESET);
    setRecords([]);
    setWinnerSliceId(null);
    setRecommendedNextId(null);
    setActiveWheelId(LIFE_PROFILE_PRESET.wheels[0].id);
    defaultStorage.clearHistory(LIFE_PROFILE_PRESET.id);
    showToast('已恢复默认「随机人生档案（联动版）」');
  };

  // ====== 转盘目录 CRUD ======
  const handleOpenCreateWheel = () => {
    clearAdvanceTimer();
    const newWheel: WheelConfig = {
      id: `wheel_${Date.now()}`,
      name: `转盘 ${project.wheels.length + 1}`,
      mode: 'text',
      items: [
        { id: `item_${Date.now()}_0`, label: '选项 A', weight: 1 },
        { id: `item_${Date.now()}_1`, label: '选项 B', weight: 1 },
        { id: `item_${Date.now()}_2`, label: '选项 C', weight: 1 },
      ],
    };
    setEditorState({ mode: 'create', wheel: newWheel });
  };

  const handleOpenEditWheel = (wheel: WheelConfig) => {
    clearAdvanceTimer();
    const cloned = JSON.parse(JSON.stringify(wheel)) as WheelConfig;
    setEditorState({ mode: 'edit', wheel: cloned });
  };

  const handleSaveWheel = (saved: WheelConfig) => {
    if (!editorState) return;
    if (editorState.mode === 'create') {
      setProject((prev) => ({
        ...prev,
        wheels: [...prev.wheels, saved],
      }));
      setActiveWheelId(saved.id);
      setWinnerSliceId(null);
      setTargetSlice(null);
      setViewMode('wheel');
      showToast(`已新建「${saved.name}」`);
    } else {
      setProject((prev) => ({
        ...prev,
        wheels: prev.wheels.map((w) => (w.id === saved.id ? saved : w)),
      }));
      setRecords((prev) =>
        prev.map((r) =>
          r.wheelId === saved.id ? { ...r, wheelName: saved.name } : r
        )
      );
      if (saved.id === activeWheel?.id) {
        setWinnerSliceId(null);
      }
      showToast(`已保存「${saved.name}」`);
    }
    setEditorState(null);
  };

  const handleDuplicateWheel = (wheel: WheelConfig) => {
    const cloned = JSON.parse(JSON.stringify(wheel)) as WheelConfig;
    const suffix = Date.now();
    cloned.id = `wheel_${suffix}`;
    cloned.name = `${wheel.name} (副本)`;
    if (cloned.items) {
      cloned.items = cloned.items.map((item, idx) => ({
        ...item,
        id: `item_${suffix}_${idx}`,
      }));
    }
    setProject((prev) => {
      const idx = prev.wheels.findIndex((w) => w.id === wheel.id);
      const next = [...prev.wheels];
      next.splice(idx + 1, 0, cloned);
      return { ...prev, wheels: next };
    });
    showToast(`已复制「${cloned.name}」`);
  };

  const handleDeleteWheel = (wheel: WheelConfig) => {
    if (project.wheels.length <= 1) {
      showToast(i18n.dict.list.cannotDeleteLast);
      return;
    }
    const ok = window.confirm(
      i18n.format(i18n.dict.list.deleteConfirm, { name: wheel.name })
    );
    if (!ok) return;

    const remaining = project.wheels.filter((w) => w.id !== wheel.id);
    setProject((prev) => ({ ...prev, wheels: remaining }));
    setRecords((prev) => prev.filter((r) => r.wheelId !== wheel.id));
    if (activeWheelId === wheel.id && remaining[0]) {
      setActiveWheelId(remaining[0].id);
      setWinnerSliceId(null);
    }
    if (recommendedNextId === wheel.id) {
      setRecommendedNextId(null);
    }
    showToast(`已删除「${wheel.name}」`);
  };

  const handleMoveWheel = (wheelId: string, delta: -1 | 1) => {
    setProject((prev) => {
      const idx = prev.wheels.findIndex((w) => w.id === wheelId);
      const targetIdx = idx + delta;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.wheels.length) {
        return prev;
      }
      const next = [...prev.wheels];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, wheels: next };
    });
  };

  const tStage = i18n.dict.stage;
  const hasWinner = Boolean(winnerSliceId);
  const recommendedNextWheel = recommendedNextId
    ? project.wheels.find((w) => w.id === recommendedNextId) ?? null
    : null;
  const activeVarsInHistory = resolvedWheel.referencedVars.filter(
    (v) => v in context.variables
  );

  return (
    <div className={`app-backdrop layout-${stageLayout}`}>
      <div className={`stage-shell layout-${stageLayout}`}>
        {/* ====== 主视图：单盘演出舞台 ====== */}
        <div className={`stage-page ${viewMode === 'list' ? 'is-underneath' : ''}`}>
          {/* 顶部极简工具条 */}
          <header className="stage-topbar">
            <div className="topbar-group">
              <button
                type="button"
                className={`icon-btn ${soundEnabled ? '' : 'is-muted'}`}
                onClick={() => setSoundEnabled((v) => !v)}
                title={soundEnabled ? tStage.soundOn : tStage.soundOff}
              >
                {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
              <button
                type="button"
                className={`icon-btn ${showHistory ? 'is-on' : 'is-muted'}`}
                onClick={() => setShowHistory((v) => !v)}
                title={
                  showHistory
                    ? i18n.dict.history.hideBar
                    : i18n.dict.history.showBar
                }
              >
                {showHistory ? <Eye size={18} /> : <EyeOff size={18} />}
              </button>
            </div>

            <div className="topbar-group">
              <button
                type="button"
                className={`pill-toggle ${autoAdvance ? 'is-active' : ''}`}
                onClick={() => setAutoAdvance((v) => !v)}
                title={autoAdvance ? tStage.autoAdvanceOn : tStage.autoAdvanceOff}
              >
                <PlayCircle size={14} />
                <span>{autoAdvance ? '连播:开' : '连播:关'}</span>
              </button>
              <button
                type="button"
                className="icon-btn desktop-only"
                onClick={() =>
                  setStageLayout((m) => (m === 'portrait' ? 'wide' : 'portrait'))
                }
                title={
                  stageLayout === 'portrait'
                    ? tStage.layoutWide
                    : tStage.layoutPortrait
                }
              >
                {stageLayout === 'portrait' ? (
                  <Monitor size={18} />
                ) : (
                  <Smartphone size={18} />
                )}
              </button>
            </div>
          </header>

          {/* 过去转盘结果常驻条 */}
          {showHistory && (
            <HistoryStrip
              records={records}
              activeWheelId={activeWheel?.id ?? ''}
              onSelectWheel={(id) => {
                setViewMode('list');
                window.setTimeout(() => handleEnterWheel(id), 220);
              }}
              onClearHistory={handleClearHistory}
            />
          )}

          {/* 中央舞台主区域 */}
          <main className="stage-main">
            {/* 顶部居中转盘名胶囊按钮（点击滑出目录列表，还原截图 1/2/5） */}
            <button
              type="button"
              className="wheel-selector-pill"
              onClick={() => {
                if (!isSpinning) {
                  clearAdvanceTimer();
                  setViewMode('list');
                }
              }}
              disabled={isSpinning}
            >
              <List size={16} />
              <span>{activeWheel?.name ?? ''}</span>
            </button>

            {/* 联动状态小徽章（当受到前置变量影响或有隐藏选项时低调提示） */}
            {(activeVarsInHistory.length > 0 || resolvedWheel.hiddenCount > 0) && (
              <div className="linkage-badges">
                {activeVarsInHistory.length > 0 && (
                  <span className="linkage-badge">
                    {i18n.format(tStage.linkedBadge, {
                      vars: activeVarsInHistory.map((v) => `@${v}`).join(' '),
                    })}
                  </span>
                )}
                {resolvedWheel.hiddenCount > 0 && (
                  <span className="linkage-badge is-soft">
                    {i18n.format(tStage.hiddenCountBadge, {
                      count: resolvedWheel.hiddenCount,
                    })}
                  </span>
                )}
              </div>
            )}

            {/* 指针实时指向的大标题 */}
            <div className={`live-result-title ${hasWinner ? 'is-winner' : ''}`}>
              {resolvedWheel.isEmpty
                ? tStage.emptyWheelTitle
                : pointerSlice?.label ?? activeWheel?.name ?? ''}
            </div>

            {/* 核心转盘 Canvas */}
            {resolvedWheel.isEmpty ? (
              <div className="empty-wheel-box">
                <p>{tStage.emptyWheelHint}</p>
              </div>
            ) : (
              <WheelCanvas
                slices={resolvedWheel.slices}
                spinTrigger={spinTrigger}
                targetSlice={targetSlice}
                winnerSliceId={winnerSliceId}
                onPointerChange={setPointerSlice}
                onSpinComplete={handleSpinComplete}
                onWheelClick={handleSpin}
              />
            )}

            {/* 停转后推荐下一盘的醒目推进胶囊（先退回目录再进入） */}
            {hasWinner && recommendedNextWheel && !isSpinning && (
              <button
                type="button"
                className="next-wheel-banner"
                onClick={() => handleAdvanceViaDirectory(recommendedNextWheel.id)}
              >
                <span>
                  {tStage.nextWheel}：{recommendedNextWheel.name}
                </span>
                <ArrowRight size={15} />
              </button>
            )}

            {/* 底部三键控制栏（还原截图 1 布局：概率细节 · 点击旋转 · 编辑转盘） */}
            <div className="stage-controls">
              <button
                type="button"
                className="circle-action-btn"
                onClick={() => setInspectorOpen(true)}
                title={i18n.dict.inspector.title}
                disabled={isSpinning}
              >
                <SlidersHorizontal size={19} />
              </button>

              <button
                type="button"
                className={`spin-pill-btn ${hasWinner ? 'has-winner' : ''}`}
                onClick={handleSpin}
                disabled={isSpinning || resolvedWheel.isEmpty}
              >
                {isSpinning ? tStage.spinning : tStage.spinButton}
              </button>

              <button
                type="button"
                className="circle-action-btn"
                onClick={() => activeWheel && handleOpenEditWheel(activeWheel)}
                title={tStage.editWheel}
                disabled={isSpinning || !activeWheel}
              >
                <SquarePen size={19} />
              </button>
            </div>
          </main>
        </div>

        {/* ====== 侧滑覆盖层：转盘目录列表（还原截图 3 & 4 侧滑切页） ====== */}
        <div className={`list-overlay ${viewMode === 'list' ? 'is-open' : ''}`}>
          <WheelListView
            project={project}
            context={context}
            activeWheelId={activeWheel?.id ?? ''}
            recommendedNextWheelId={recommendedNextId}
            onSelectWheel={handleEnterWheel}
            onClose={() => {
              clearAdvanceTimer();
              setViewMode('wheel');
            }}
            onAddWheel={handleOpenCreateWheel}
            onEditWheel={handleOpenEditWheel}
            onDuplicateWheel={handleDuplicateWheel}
            onDeleteWheel={handleDeleteWheel}
            onMoveWheel={handleMoveWheel}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onResetPreset={handleResetPreset}
          />
        </div>

        {/* 实时概率与联动检查抽屉 */}
        {activeWheel && (
          <ProbabilityDrawer
            open={inspectorOpen}
            wheel={activeWheel}
            resolved={resolvedWheel}
            onClose={() => setInspectorOpen(false)}
          />
        )}

        {/* 可视化转盘编辑器（文本快写/精调 + 数字预设曲线/实时预览/自定义公式） */}
        {editorState && (
          <WheelEditorDrawer
            open={Boolean(editorState)}
            mode={editorState.mode}
            initialWheel={editorState.wheel}
            project={project}
            context={context}
            onSave={handleSaveWheel}
            onCancel={() => setEditorState(null)}
          />
        )}

        {/* 轻量提示条 */}
        {toastMsg && <div className="toast-pill">{toastMsg}</div>}
      </div>
    </div>
  );
};
