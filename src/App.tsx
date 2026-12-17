import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  List,
  Monitor,
  PauseCircle,
  PlayCircle,
  Settings,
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
import {
  AUTO_SPEECH_MAX_EXTRA_MS,
  AUTO_SPEECH_POLL_MS,
  SPIN_SPEED_DURATION_MS,
  resolveAutoPlayStep,
  type AutoPausePace,
  type SpinSpeed,
} from './core/autoPlay';
import { i18n } from './core/i18n';
import {
  defaultStorage,
  exportProjectToJson,
  importProjectFromJson,
  resolveInitialProject,
  type InitialProjectResolution,
} from './store/StorageAdapter';
import {
  BUILTIN_PRESETS,
  DEFAULT_PRESET,
  clonePreset,
  findBuiltinPreset,
} from './presets';
import { WheelCanvas } from './ui/WheelCanvas';
import { HistoryStrip } from './ui/HistoryStrip';
import { WheelListView } from './ui/WheelListView';
import { ProbabilityDrawer } from './ui/ProbabilityDrawer';
import { SettingsDrawer } from './ui/SettingsDrawer';
import { WheelEditorDrawer } from './ui/editor/WheelEditorDrawer';
import { spinSound } from './ui/sound';

type ViewMode = 'wheel' | 'list';
type StageLayout = 'portrait' | 'wide';

const PREFS_STORAGE_KEY = 'projectspin:prefs:v1';

interface StagePrefs {
  soundEnabled: boolean;
  voiceEnabled: boolean;
  autoSpin: boolean;
  autoShowDirectory: boolean;
  spinSpeed: SpinSpeed;
  autoPause: AutoPausePace;
}

const DEFAULT_STAGE_PREFS: StagePrefs = {
  soundEnabled: true,
  voiceEnabled: true,
  autoSpin: true,
  autoShowDirectory: true,
  spinSpeed: 'normal',
  autoPause: 'normal',
};

function isSpinSpeed(v: unknown): v is SpinSpeed {
  return v === 'normal' || v === 'fast' || v === 'turbo';
}

function isAutoPausePace(v: unknown): v is AutoPausePace {
  return v === 'short' || v === 'normal' || v === 'long';
}

function loadStagePrefs(): StagePrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_STAGE_PREFS;
    const parsed = JSON.parse(raw) as Partial<StagePrefs>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_STAGE_PREFS.soundEnabled,
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_STAGE_PREFS.voiceEnabled,
      autoSpin:
        typeof parsed.autoSpin === 'boolean'
          ? parsed.autoSpin
          : DEFAULT_STAGE_PREFS.autoSpin,
      autoShowDirectory:
        typeof parsed.autoShowDirectory === 'boolean'
          ? parsed.autoShowDirectory
          : DEFAULT_STAGE_PREFS.autoShowDirectory,
      spinSpeed: isSpinSpeed(parsed.spinSpeed)
        ? parsed.spinSpeed
        : DEFAULT_STAGE_PREFS.spinSpeed,
      autoPause: isAutoPausePace(parsed.autoPause)
        ? parsed.autoPause
        : DEFAULT_STAGE_PREFS.autoPause,
    };
  } catch {
    return DEFAULT_STAGE_PREFS;
  }
}

function saveStagePrefs(prefs: StagePrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // 忽略无痕模式或存储受限错误
  }
}

export const App: React.FC = () => {
  // 解析启动套盘（若内置预设修订号已更新且用户未手工改动过，自动无感升级）
  const initResolutionRef = useRef<InitialProjectResolution | null>(null);
  if (initResolutionRef.current === null) {
    initResolutionRef.current = resolveInitialProject(
      defaultStorage.loadProject(),
      defaultStorage.isProjectCustomized(),
      findBuiltinPreset,
      DEFAULT_PRESET
    );
  }

  // 套盘状态（自动持久化到 LocalStorage）
  const [project, setProject] = useState<SpinProject>(
    () => initResolutionRef.current!.project
  );
  const [records, setRecords] = useState<SpinRecord[]>(() =>
    defaultStorage.loadHistory(project.id)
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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    () => loadStagePrefs().soundEnabled
  );
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(
    () => loadStagePrefs().voiceEnabled
  );
  const [showHistory, setShowHistory] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [autoSpin, setAutoSpin] = useState<boolean>(
    () => loadStagePrefs().autoSpin
  );
  const [autoShowDirectory, setAutoShowDirectory] = useState<boolean>(
    () => loadStagePrefs().autoShowDirectory
  );
  const [spinSpeed, setSpinSpeed] = useState<SpinSpeed>(
    () => loadStagePrefs().spinSpeed
  );
  const [autoPause, setAutoPause] = useState<AutoPausePace>(
    () => loadStagePrefs().autoPause
  );
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
    if (!soundEnabled) {
      spinSound.stopSpeech();
    }
  }, [soundEnabled]);

  useEffect(() => {
    spinSound.speakResult = voiceEnabled;
    if (!voiceEnabled) {
      spinSound.stopSpeech();
    }
  }, [voiceEnabled]);

  useEffect(() => {
    saveStagePrefs({
      soundEnabled,
      voiceEnabled,
      autoSpin,
      autoShowDirectory,
      spinSpeed,
      autoPause,
    });
  }, [
    soundEnabled,
    voiceEnabled,
    autoSpin,
    autoShowDirectory,
    spinSpeed,
    autoPause,
  ]);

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

  // 启动时若检测到旧缓存被自动升级至最新内置预设，给出轻提示
  useEffect(() => {
    const res = initResolutionRef.current;
    if (res?.status === 'auto-upgraded') {
      showToast(
        i18n.format(i18n.dict.list.presetAutoUpgradedToast, {
          name: res.project.name,
          rev: res.latestRevision,
        })
      );
    }
  }, [showToast]);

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

  // 点击旋转（纯触发，供手动旋转与全自动状态机共用）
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

  // 用户主动点击圆盘或「点击旋转」按钮时停止全自动托管，切回手动控制
  const handleManualSpin = useCallback(() => {
    if (autoAdvance) {
      setAutoAdvance(false);
    }
    handleSpin();
  }, [autoAdvance, handleSpin]);

  // 顶栏与设置共用的全自动托管切换（在用户手势中预解锁音效与语音）
  const handleToggleAutoPlay = useCallback(() => {
    if (autoAdvance) {
      clearAdvanceTimer();
      setAutoAdvance(false);
      showToast(i18n.dict.stage.autoPlayPausedToast);
      return;
    }

    spinSound.unlock();
    if (viewMode === 'wheel' && winnerSliceId && !recommendedNextId) {
      showToast(i18n.dict.stage.autoPlayAlreadyEndToast);
      return;
    }

    setAutoAdvance(true);
    showToast(i18n.dict.stage.autoPlayStartedToast);
  }, [
    autoAdvance,
    clearAdvanceTimer,
    viewMode,
    winnerSliceId,
    recommendedNextId,
    showToast,
  ]);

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
        rawValueLabel: slice.rawValueLabel,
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
    },
    [activeWheel, project]
  );

  // 全自动连抽核心调度循环：自动起转 -> 等停转与语音读完 -> 目录过渡/直切 -> 下一盘起转
  useEffect(() => {
    const action = resolveAutoPlayStep({
      enabled: autoAdvance,
      pausedByModal: editorState !== null || inspectorOpen || settingsOpen,
      viewMode,
      isSpinning,
      hasWinner: Boolean(winnerSliceId),
      isEmptyWheel: resolvedWheel.isEmpty,
      activeWheelId: activeWheel?.id ?? null,
      recommendedNextId,
      autoSpin,
      autoShowDirectory,
      pausePace: autoPause,
    });

    if (action.type === 'idle') return undefined;

    if (action.type === 'stop-empty') {
      setAutoAdvance(false);
      showToast(i18n.dict.stage.autoPlayEmptyStopToast);
      return undefined;
    }

    let timerId: number | null = null;
    let cancelled = false;
    const speechWaitStart = { current: 0 };

    const executeAction = () => {
      if (cancelled) return;
      switch (action.type) {
        case 'enter-wheel':
          handleEnterWheel(action.wheelId);
          break;
        case 'spin':
          handleSpin();
          break;
        case 'advance-to-list':
          setRecommendedNextId(recommendedNextId);
          setViewMode('list');
          break;
        case 'advance-direct':
          handleEnterWheel(action.wheelId);
          break;
        case 'complete':
          setAutoAdvance(false);
          showToast(
            i18n.format(i18n.dict.stage.autoPlayCompletedToast, {
              count: records.length,
            })
          );
          break;
      }
    };

    const needsSpeechCheck =
      (action.type === 'advance-to-list' ||
        action.type === 'advance-direct' ||
        action.type === 'complete') &&
      soundEnabled &&
      voiceEnabled;

    const scheduleExecuteOrWaitSpeech = () => {
      if (cancelled) return;
      if (
        needsSpeechCheck &&
        spinSound.isSpeaking() &&
        Date.now() - speechWaitStart.current < AUTO_SPEECH_MAX_EXTRA_MS
      ) {
        timerId = window.setTimeout(
          scheduleExecuteOrWaitSpeech,
          AUTO_SPEECH_POLL_MS
        );
        return;
      }
      executeAction();
    };

    timerId = window.setTimeout(() => {
      speechWaitStart.current = Date.now();
      scheduleExecuteOrWaitSpeech();
    }, action.delayMs);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    autoAdvance,
    editorState,
    inspectorOpen,
    settingsOpen,
    viewMode,
    isSpinning,
    winnerSliceId,
    resolvedWheel.isEmpty,
    activeWheel,
    recommendedNextId,
    autoSpin,
    autoShowDirectory,
    autoPause,
    soundEnabled,
    voiceEnabled,
    records.length,
    handleEnterWheel,
    handleSpin,
    showToast,
  ]);

  // 键盘快捷键：Escape 暂停全自动；Space 在全自动运行中用于暂停，否则控制旋转/进下一盘
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editorState !== null || inspectorOpen || settingsOpen) return;

      if (e.code === 'Escape' && autoAdvance) {
        e.preventDefault();
        clearAdvanceTimer();
        setAutoAdvance(false);
        showToast(i18n.dict.stage.autoPlayPausedToast);
        return;
      }

      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(target.tagName)) {
        return;
      }
      e.preventDefault();
      if (autoAdvance) {
        clearAdvanceTimer();
        setAutoAdvance(false);
        showToast(i18n.dict.stage.autoPlayPausedToast);
        return;
      }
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
    autoAdvance,
    viewMode,
    isSpinning,
    winnerSliceId,
    recommendedNextId,
    editorState,
    inspectorOpen,
    settingsOpen,
    clearAdvanceTimer,
    handleSpin,
    handleEnterWheel,
    handleAdvanceViaDirectory,
    showToast,
  ]);

  // 清空本局历史记录
  const handleClearHistory = () => {
    clearAdvanceTimer();
    setAutoAdvance(false);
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
      clearAdvanceTimer();
      setAutoAdvance(false);
      defaultStorage.setProjectCustomized(true);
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

  // 切换或重置内置预设套盘
  const handleSelectPreset = useCallback(
    (preset: SpinProject) => {
      clearAdvanceTimer();
      setAutoAdvance(false);
      defaultStorage.setProjectCustomized(false);
      const next = clonePreset(preset);
      setProject(next);
      setRecords([]);
      setWinnerSliceId(null);
      setTargetSlice(null);
      setRecommendedNextId(null);
      setActiveWheelId(next.wheels[0]?.id ?? '');
      defaultStorage.clearHistory(next.id);
      showToast(i18n.format(i18n.dict.list.presetSwitchedToast, { name: next.name }));
    },
    [clearAdvanceTimer, showToast]
  );

  // ====== 转盘目录 CRUD ======
  const handleOpenCreateWheel = () => {
    clearAdvanceTimer();
    setAutoAdvance(false);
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
    defaultStorage.setProjectCustomized(true);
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
    defaultStorage.setProjectCustomized(true);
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

    defaultStorage.setProjectCustomized(true);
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
    defaultStorage.setProjectCustomized(true);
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
                onClick={handleToggleAutoPlay}
                title={autoAdvance ? tStage.autoAdvanceOn : tStage.autoAdvanceOff}
              >
                {autoAdvance ? (
                  <>
                    <PauseCircle size={14} />
                    <span className="auto-pulse-dot" />
                    <span>{tStage.autoPlayRunning}</span>
                  </>
                ) : (
                  <>
                    <PlayCircle size={14} />
                    <span>{tStage.autoPlayStart}</span>
                  </>
                )}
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
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(true)}
                title={tStage.settings}
              >
                <Settings size={18} />
              </button>
            </div>
          </header>

          {/* 过去转盘结果常驻条 */}
          {showHistory && (
            <HistoryStrip
              records={records}
              activeWheelId={activeWheel?.id ?? ''}
              onSelectWheel={(id) => {
                setAutoAdvance(false);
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
                  setAutoAdvance(false);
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
                spinDurationMs={SPIN_SPEED_DURATION_MS[spinSpeed]}
                onPointerChange={setPointerSlice}
                onSpinComplete={handleSpinComplete}
                onWheelClick={handleManualSpin}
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
                onClick={handleManualSpin}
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
            presets={BUILTIN_PRESETS}
            isOpen={viewMode === 'list'}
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
            onSelectPreset={handleSelectPreset}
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

        {/* 偏好设置抽屉（含音效、平淡女声播报与全自动连抽节奏控制） */}
        <SettingsDrawer
          open={settingsOpen}
          soundEnabled={soundEnabled}
          voiceEnabled={voiceEnabled}
          autoAdvance={autoAdvance}
          autoSpin={autoSpin}
          autoShowDirectory={autoShowDirectory}
          spinSpeed={spinSpeed}
          autoPause={autoPause}
          showHistory={showHistory}
          onToggleSound={() => setSoundEnabled((v) => !v)}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onToggleAutoAdvance={handleToggleAutoPlay}
          onToggleAutoSpin={() => setAutoSpin((v) => !v)}
          onToggleAutoShowDirectory={() => setAutoShowDirectory((v) => !v)}
          onChangeSpinSpeed={setSpinSpeed}
          onChangeAutoPause={setAutoPause}
          onToggleShowHistory={() => setShowHistory((v) => !v)}
          onClose={() => setSettingsOpen(false)}
        />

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
