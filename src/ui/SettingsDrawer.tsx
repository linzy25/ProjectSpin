import React, { useEffect, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import type { AutoPausePace, SpinSpeed } from '../core/autoPlay';
import { i18n } from '../core/i18n';
import { spinSound } from './sound';

export interface SettingsDrawerProps {
  open: boolean;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  autoAdvance: boolean;
  autoSpin: boolean;
  autoShowDirectory: boolean;
  spinSpeed: SpinSpeed;
  autoPause: AutoPausePace;
  showHistory: boolean;
  onToggleSound: () => void;
  onToggleVoice: () => void;
  onToggleAutoAdvance: () => void;
  onToggleAutoSpin: () => void;
  onToggleAutoShowDirectory: () => void;
  onChangeSpinSpeed: (speed: SpinSpeed) => void;
  onChangeAutoPause: (pace: AutoPausePace) => void;
  onToggleShowHistory: () => void;
  onClose: () => void;
}

interface SwitchRowProps {
  title: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  extraAction?: React.ReactNode;
  meta?: React.ReactNode;
  onToggle: () => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  title,
  desc,
  checked,
  disabled = false,
  extraAction,
  meta,
  onToggle,
}) => (
  <div className="settings-row">
    <div className="settings-row-info">
      <div className="settings-row-title">{title}</div>
      <div className="settings-row-desc">{desc}</div>
      {meta}
    </div>
    <div className="settings-row-actions">
      {extraAction}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        className={`ios-switch ${checked ? 'is-on' : ''}`}
        disabled={disabled}
        onClick={onToggle}
      >
        <span className="ios-switch-thumb" />
      </button>
    </div>
  </div>
);

interface SegmentRowProps<T extends string> {
  title: string;
  desc: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

function SegmentRow<T extends string>({
  title,
  desc,
  value,
  options,
  onChange,
}: SegmentRowProps<T>) {
  return (
    <div className="settings-row settings-row-stacked">
      <div className="settings-row-info">
        <div className="settings-row-title">{title}</div>
        <div className="settings-row-desc">{desc}</div>
      </div>
      <div className="settings-segment" role="radiogroup" aria-label={title}>
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={value === opt.value}
            className={`settings-segment-btn ${value === opt.value ? 'is-active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * 舞台偏好设置抽屉：集中管理音效、语音播报、全自动连抽节奏与历史结果条
 */
export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  soundEnabled,
  voiceEnabled,
  autoAdvance,
  autoSpin,
  autoShowDirectory,
  spinSpeed,
  autoPause,
  showHistory,
  onToggleSound,
  onToggleVoice,
  onToggleAutoAdvance,
  onToggleAutoSpin,
  onToggleAutoShowDirectory,
  onChangeSpinSpeed,
  onChangeAutoPause,
  onToggleShowHistory,
  onClose,
}) => {
  const speechSupported = spinSound.isSpeechSupported();
  const [matchedVoiceName, setMatchedVoiceName] = useState<string | null>(() =>
    spinSound.getMatchedVoiceName()
  );

  useEffect(() => {
    if (!open || !speechSupported) return;
    const syncVoice = () => {
      setMatchedVoiceName(spinSound.getMatchedVoiceName());
    };
    syncVoice();

    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (synth && typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', syncVoice);
      return () => synth.removeEventListener('voiceschanged', syncVoice);
    }
    return undefined;
  }, [open, speechSupported]);

  if (!open) return null;
  const t = i18n.dict.settings;

  const voiceMeta = !speechSupported ? (
    <div className="settings-row-meta is-warn">{t.voiceUnsupported}</div>
  ) : voiceEnabled && !soundEnabled ? (
    <div className="settings-row-meta is-warn">{t.voiceMutedHint}</div>
  ) : (
    <div className="settings-row-meta">
      {t.voiceMatchedPrefix}
      {matchedVoiceName ?? t.voiceFallbackName}
    </div>
  );

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2>{t.title}</h2>
            <p className="drawer-sub">{t.subtitle}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} title={t.close}>
            <X size={18} />
          </button>
        </div>

        <div className="settings-list">
          <SwitchRow
            title={t.soundLabel}
            desc={t.soundDesc}
            checked={soundEnabled}
            onToggle={onToggleSound}
          />
          <SwitchRow
            title={t.voiceLabel}
            desc={t.voiceDesc}
            checked={voiceEnabled}
            disabled={!speechSupported}
            meta={voiceMeta}
            extraAction={
              speechSupported ? (
                <button
                  type="button"
                  className="voice-preview-btn"
                  onClick={() => spinSound.previewVoice()}
                >
                  <Volume2 size={13} />
                  <span>{t.voicePreview}</span>
                </button>
              ) : null
            }
            onToggle={onToggleVoice}
          />
          <SwitchRow
            title={t.autoAdvanceLabel}
            desc={t.autoAdvanceDesc}
            checked={autoAdvance}
            onToggle={onToggleAutoAdvance}
          />
          <SwitchRow
            title={t.autoSpinLabel}
            desc={t.autoSpinDesc}
            checked={autoSpin}
            onToggle={onToggleAutoSpin}
          />
          <SwitchRow
            title={t.autoDirLabel}
            desc={t.autoDirDesc}
            checked={autoShowDirectory}
            onToggle={onToggleAutoShowDirectory}
          />
          <SegmentRow
            title={t.spinSpeedLabel}
            desc={t.spinSpeedDesc}
            value={spinSpeed}
            options={[
              { value: 'normal', label: t.speedNormal },
              { value: 'fast', label: t.speedFast },
              { value: 'turbo', label: t.speedTurbo },
            ]}
            onChange={onChangeSpinSpeed}
          />
          <SegmentRow
            title={t.autoPauseLabel}
            desc={t.autoPauseDesc}
            value={autoPause}
            options={[
              { value: 'short', label: t.pauseShort },
              { value: 'normal', label: t.pauseNormal },
              { value: 'long', label: t.pauseLong },
            ]}
            onChange={onChangeAutoPause}
          />
          <SwitchRow
            title={t.showHistoryLabel}
            desc={t.showHistoryDesc}
            checked={showHistory}
            onToggle={onToggleShowHistory}
          />
        </div>
      </div>
    </div>
  );
};
