/**
 * 零依赖机械拨片音效合成器（Web Audio API）
 *
 * 声音设计参考 iOS 极简转盘实录音频与经典提示音：
 * - 拨片声（playTick）：基于固定种子噪声 + 双二阶带通簇（4–6 kHz 主机械脆响 + 800–1500 Hz 腔体木质感）
 *   与短促模态正弦衰减合成的 24ms 离散“嗒”声，经 42ms 冷却限流与主动态压缩防止高密度扇区连响破音。
 * - 停转提示音（playWin）：温润圆融的马林巴连音（A♯5 932.33Hz → F♯5 739.99Hz，相当于 E6→C6 降 6 半音），
 *   采用柔毛毡敲击包络与 1850 Hz 暖声低通收束，可选开启中文语音播报。
 */

const MIN_TICK_INTERVAL_MS = 42;
const TICK_DURATION_SEC = 0.024;
const TICK_TAIL_FADE_SEC = 0.003;
const WIN_CHIME_DURATION_SEC = 0.9;

const MALE_VOICE_RE =
  /kangkang|yunxi|yunyang|yunjian|yunze|yunjie|yunfeng|danny|zhiwei|male|男/i;
const DEADPAN_FEMALE_RE =
  /huihui|yaoyao|ting-?ting|lili|sin-?ji|mei-?jia|google\s*普通话/i;
const GENERAL_FEMALE_RE =
  /xiaoxiao|xiaoyi|xiaohan|xiaomo|xiaoxuan|xiaorui|hanhan|yating|female|女/i;

/**
 * 优先匹配平淡、少情绪起伏的经典中文女声（类似「小决定」机械播报声线），
 * 排除已知男声，并将平淡经典女声排在富有情感的神经拟真女声之前。
 */
export function selectDeadpanFemaleVoice(
  providedVoices?: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  let list = providedVoices;
  if (!list) {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !window.speechSynthesis
    ) {
      return null;
    }
    try {
      list = window.speechSynthesis.getVoices();
    } catch {
      return null;
    }
  }

  const zhVoices = list.filter((v) => /^zh/i.test(v.lang));
  if (zhVoices.length === 0) return null;

  const nonMale = zhVoices.filter((v) => !MALE_VOICE_RE.test(v.name));
  const pool = nonMale.length > 0 ? nonMale : zhVoices;
  const isMandarin = (v: SpeechSynthesisVoice) => /^zh[-_]?cn\b/i.test(v.lang);

  const tier1 = pool.filter((v) => DEADPAN_FEMALE_RE.test(v.name));
  if (tier1.length > 0) {
    return tier1.find(isMandarin) ?? tier1[0];
  }

  const tier2 = pool.filter((v) => GENERAL_FEMALE_RE.test(v.name));
  if (tier2.length > 0) {
    return tier2.find(isMandarin) ?? tier2[0];
  }

  return pool.find(isMandarin) ?? nonMale[0] ?? zhVoices[0] ?? null;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** 2-pole Biquad 带通滤波器（等峰值归一化原型，精确匹配采样率） */
function applyBiquadBandpass(
  input: Float64Array,
  sampleRate: number,
  freq: number,
  q: number
): Float64Array {
  const safeFreq = Math.min(Math.max(20, freq), sampleRate * 0.45);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w0)) / a0;
  const a2 = (1 - alpha) / a0;

  const out = new Float64Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/** 2-pole Biquad 低通滤波器，切除高频毛刺保持干净听感 */
function applyBiquadLowpass(
  input: Float64Array,
  sampleRate: number,
  freq: number,
  q: number
): Float64Array {
  const safeFreq = Math.min(Math.max(20, freq), sampleRate * 0.45);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = (1 - cosW0) / 2 / a0;
  const b1 = (1 - cosW0) / a0;
  const b2 = b0;
  const a1 = (-2 * cosW0) / a0;
  const a2 = (1 - alpha) / a0;

  const out = new Float64Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/** 生成与参考视频频谱一致的机械棘轮拨片采样（仅在上下文初始化时合成一次） */
function createDetentTickBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const n = Math.max(64, Math.round(sr * TICK_DURATION_SEC));
  const noise = new Float64Array(n);

  // 固定种子 32-bit LCG 伪随机序列，保证每次拨片瞬态一致利落
  let seed = 133742;
  for (let i = 0; i < n; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed / 0x80000000 - 1;
  }

  const snapExcite = new Float64Array(n);
  const bodyExcite = new Float64Array(n);
  const snapModal = new Float64Array(n);
  const bodyModal = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const att = Math.min(1, t / 0.0004);
    const envSnap = att * (0.9 * Math.exp(-t / 0.00165) + 0.1 * Math.exp(-t / 0.0055));
    const envBody = att * (0.86 * Math.exp(-t / 0.002) + 0.14 * Math.exp(-t / 0.0062));

    snapExcite[i] = noise[i] * envSnap;
    bodyExcite[i] = noise[i] * envBody;

    snapModal[i] =
      att *
      (0.48 * Math.sin(2 * Math.PI * 5062 * t) * Math.exp(-t / 0.00145) +
        0.46 * Math.sin(2 * Math.PI * 5555 * t + 0.7) * Math.exp(-t / 0.0014) +
        0.24 * Math.sin(2 * Math.PI * 3910 * t + 1.3) * Math.exp(-t / 0.0015) +
        0.16 * Math.sin(2 * Math.PI * 3230 * t + 2.1) * Math.exp(-t / 0.00155));

    bodyModal[i] =
      att *
      (0.24 * Math.sin(2 * Math.PI * 1078 * t) * Math.exp(-t / 0.002) +
        0.2 * Math.sin(2 * Math.PI * 844 * t + 0.5) * Math.exp(-t / 0.0022) +
        0.14 * Math.sin(2 * Math.PI * 445 * t + 0.2) * Math.exp(-t / 0.0025) +
        0.09 * Math.sin(2 * Math.PI * 270 * t) * Math.exp(-t / 0.0028));
  }

  const bp5060 = applyBiquadBandpass(snapExcite, sr, 5060, 4.8);
  const bp5555 = applyBiquadBandpass(snapExcite, sr, 5555, 5.2);
  const bp3780 = applyBiquadBandpass(snapExcite, sr, 3780, 2.8);
  const bp6350 = applyBiquadBandpass(snapExcite, sr, 6350, 4.2);

  const bp1080 = applyBiquadBandpass(bodyExcite, sr, 1080, 2.4);
  const bp2000 = applyBiquadBandpass(bodyExcite, sr, 2000, 2.2);

  const mixed = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    mixed[i] =
      2.15 * bp5060[i] +
      2.1 * bp5555[i] +
      1.2 * bp3780[i] +
      0.42 * bp6350[i] +
      snapModal[i] +
      bodyModal[i] +
      0.58 * bp1080[i] +
      0.38 * bp2000[i];
  }

  const lp1 = applyBiquadLowpass(mixed, sr, 6200, 0.92);
  const lp2 = applyBiquadLowpass(lp1, sr, 6800, 0.707);

  // 末尾 3ms 线性淡出避免零点截断爆音
  const fadeSamples = Math.min(n, Math.max(1, Math.round(sr * TICK_TAIL_FADE_SEC)));
  const fadeStart = n - fadeSamples;
  for (let i = 0; i < fadeSamples; i++) {
    const scale = fadeSamples > 1 ? 1 - i / (fadeSamples - 1) : 0;
    lp2[fadeStart + i] *= scale;
  }

  return normalizeToAudioBuffer(ctx, lp2);
}

/** 将浮点采样数组归一化至峰值 1.0 并写入单声道 AudioBuffer */
function normalizeToAudioBuffer(ctx: AudioContext, samples: Float64Array): AudioBuffer {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  const norm = peak > 1e-9 ? 1 / peak : 1;

  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    channel[i] = samples[i] * norm;
  }
  return buffer;
}

/** 向缓冲区叠加单次柔润木琴/马林巴敲击声（半余弦柔化起振 + 抑制刺耳高次泛音） */
function addSoftMarimbaNote(
  out: Float64Array,
  sampleRate: number,
  freq: number,
  startSec: number,
  durSec: number,
  amp: number,
  attackSec: number,
  k2: number,
  k4: number,
  kSub: number
): void {
  const startSample = Math.max(0, Math.round(startSec * sampleRate));
  const n = Math.min(out.length - startSample, Math.max(1, Math.round(durSec * sampleRate)));
  if (n <= 0) return;

  const nyquistLimit = sampleRate * 0.45;
  const fadeSamples = Math.min(n, Math.max(1, Math.round(sampleRate * 0.025)));
  const fadeStart = n - fadeSamples;

  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const att =
      t < attackSec && attackSec > 0
        ? 0.5 * (1 - Math.cos((Math.PI * t) / attackSec))
        : 1;

    let sum = 0;
    if (freq < nyquistLimit) {
      sum += Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / (durSec * 0.36));
    }
    if (freq * 2 < nyquistLimit) {
      sum += k2 * Math.sin(2 * Math.PI * (freq * 2) * t) * Math.exp(-t / (durSec * 0.16));
    }
    if (freq * 4 < nyquistLimit) {
      sum += k4 * Math.sin(2 * Math.PI * (freq * 4) * t) * Math.exp(-t / 0.014);
    }
    if (freq * 0.5 < nyquistLimit) {
      sum += kSub * Math.sin(2 * Math.PI * (freq * 0.5) * t) * Math.exp(-t / (durSec * 0.28));
    }

    const fade =
      i >= fadeStart && fadeSamples > 1 ? 1 - (i - fadeStart) / (fadeSamples - 1) : 1;
    out[startSample + i] += sum * att * amp * fade;
  }
}

/** 生成柔润暖声连音马林巴提示音采样（A♯5 932.33Hz → F♯5 739.99Hz，110ms 连奏叠响） */
function createCorrectChimeBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const n = Math.max(128, Math.round(sr * WIN_CHIME_DURATION_SEC));
  const mix = new Float64Array(n);

  const f1 = 932.33;
  const f2 = 739.99;

  addSoftMarimbaNote(mix, sr, f1, 0, 0.52, 0.33, 0.0065, 0.11, 0.045, 0.075);
  addSoftMarimbaNote(mix, sr, f2, 0.11, 0.74, 0.38, 0.014, 0.1, 0.03, 0.07);

  const smoothed = applyBiquadLowpass(mix, sr, 1850, 0.65);
  return normalizeToAudioBuffer(ctx, smoothed);
}

class SpinSoundEngine {
  private ctx: AudioContext | null = null;
  private masterInput: AudioNode | null = null;
  private tickBuffer: AudioBuffer | null = null;
  private winBuffer: AudioBuffer | null = null;
  private cachedCtxForBuffer: AudioContext | null = null;
  private lastTickTimeMs = -Infinity;
  private voiceListenerBound = false;

  enabled = true;
  /** 停转后是否用平淡女声朗读抽中的结果（默认开启，可在设置中关闭） */
  speakResult = true;

  private initVoiceListener(): void {
    if (this.voiceListenerBound || typeof window === 'undefined') return;
    try {
      if (!('speechSynthesis' in window) || !window.speechSynthesis) return;
      const synth = window.speechSynthesis;
      // 触发浏览器异步加载系统语音列表
      synth.getVoices();
      if (typeof synth.addEventListener === 'function') {
        synth.addEventListener('voiceschanged', () => {
          selectDeadpanFemaleVoice();
        });
      }
      this.voiceListenerBound = true;
    } catch {
      // 静默忽略不支持事件监听的宿主环境
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.06, this.ctx.currentTime);

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.9, this.ctx.currentTime);

      compressor.connect(master);
      master.connect(this.ctx.destination);
      this.masterInput = compressor;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (this.cachedCtxForBuffer !== this.ctx) {
      this.tickBuffer = createDetentTickBuffer(this.ctx);
      this.winBuffer = createCorrectChimeBuffer(this.ctx);
      this.cachedCtxForBuffer = this.ctx;
    }

    this.initVoiceListener();
    return this.ctx;
  }

  /** 在用户手势中预热 AudioContext 与采样缓存，并打断上一次播报 */
  unlock(): void {
    this.stopSpeech();
    this.ensureContext();
  }

  /** 扇区划过指针的清脆机械拨片“嗒”声（带 42ms 冷却限流防止高频糊成蜂鸣） */
  playTick(intensity = 1): void {
    if (!this.enabled) return;
    const tMs = nowMs();
    if (tMs - this.lastTickTimeMs < MIN_TICK_INTERVAL_MS) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.tickBuffer || !this.masterInput) return;
    this.lastTickTimeMs = tMs;

    const now = ctx.currentTime;
    const clampedIntensity = Math.min(1.25, Math.max(0.25, intensity));

    const src = ctx.createBufferSource();
    src.buffer = this.tickBuffer;
    // 微幅 ±0.8% 音高扰动，使连续高速拨动更自然不呆板
    src.playbackRate.setValueAtTime(0.992 + Math.random() * 0.016, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.42 * clampedIntensity, now);

    src.connect(gain);
    gain.connect(this.masterInput);
    src.start(now);
  }

  /** 停转命中时的温润马林巴连音提示（A♯5 → F♯5 柔声收尾），可选触发语音播报 */
  playWin(label?: string): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.winBuffer || !this.masterInput) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.winBuffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);

    src.connect(gain);
    gain.connect(this.masterInput);
    src.start(now);

    if (this.speakResult && label) {
      this.speakWinner(label);
    }
  }

  /** 检测当前运行环境是否支持系统语音合成 */
  isSpeechSupported(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return (
        'speechSynthesis' in window &&
        Boolean(window.speechSynthesis) &&
        typeof SpeechSynthesisUtterance !== 'undefined'
      );
    } catch {
      return false;
    }
  }

  /** 返回当前匹配到的平淡中文女声名称（未加载或不支持时返回 null） */
  getMatchedVoiceName(): string | null {
    this.initVoiceListener();
    return selectDeadpanFemaleVoice()?.name ?? null;
  }

  /** 试听一次结束结果语音播报（忽略静音状态，便于设置页实时调试） */
  previewVoice(sampleText = '一千米以内'): void {
    this.speakWinner(sampleText, true);
  }

  /** 检测当前是否正在进行语音朗读或排队等待朗读 */
  isSpeaking(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
      return Boolean(synth && (synth.speaking || synth.pending));
    } catch {
      return false;
    }
  }

  /** 若当前正在或等待朗读，取消上一段语音 */
  stopSpeech(): void {
    if (typeof window === 'undefined') return;
    try {
      const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
      if (synth && (synth.speaking || synth.pending)) {
        synth.cancel();
      }
    } catch {
      // 忽略部分宿主环境中 speechSynthesis 被禁用导致的异常
    }
  }

  private speakWinner(label: string, ignoreMute = false): void {
    if (typeof window === 'undefined') return;
    if (!ignoreMute && (!this.enabled || !this.speakResult)) return;
    if (!this.isSpeechSupported()) return;

    try {
      this.initVoiceListener();
      this.stopSpeech();
      const voice = selectDeadpanFemaleVoice();
      const utter = new SpeechSynthesisUtterance(label);
      utter.lang = voice?.lang || 'zh-CN';
      if (voice) {
        utter.voice = voice;
      }
      // 略平微降调 + 稍干脆语速，贴合参考视频里没有起伏的机械女声播报
      utter.rate = 1.08;
      utter.pitch = 0.94;
      utter.volume = 0.92;
      window.speechSynthesis.speak(utter);
    } catch {
      // 静默忽略不支持语音合成的环境
    }
  }
}

export const spinSound = new SpinSoundEngine();
