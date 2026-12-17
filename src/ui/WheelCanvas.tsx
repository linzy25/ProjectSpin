import React, { useCallback, useEffect, useRef } from 'react';
import type { ResolvedSlice } from '../core/types';
import { defaultWheelEngine } from '../core/WheelEngine';
import { spinSound } from './sound';

export interface WheelCanvasProps {
  slices: ResolvedSlice[];
  /** 当前外部受控的旋转触发计数器（每次递增触发一次新旋转） */
  spinTrigger: number;
  /** 本次旋转前由引擎按加权概率抽定的目标扇区 */
  targetSlice: ResolvedSlice | null;
  /** 停转后高亮的中奖扇区 ID（非中奖扇区自动淡化，还原参考视觉） */
  winnerSliceId: string | null;
  /** 指针正下方实时扇区变化回调（用于更新上方大标题） */
  onPointerChange: (slice: ResolvedSlice | null) => void;
  /** 旋转动画完全停稳后的回调 */
  onSpinComplete: (slice: ResolvedSlice) => void;
  /** 点击圆盘本体也能触发旋转 */
  onWheelClick?: () => void;
  /** 单次旋转动画时长（毫秒，默认 3850） */
  spinDurationMs?: number;
}

const SPIN_DURATION_MS = 3850;
const EASE_OUT_POWER = 3.25;
const DIMMED_SLICE_OPACITY = 0.25;
const WHEEL_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

/**
 * 高清 Canvas 转盘渲染与物理减速组件
 * 视觉还原参考视频：纯白窄边框与柔和居中投影、无分割线纯色贴合扇区、
 * 停转淡化灰字保留聚焦、平滑小水滴 12 点指针与 3.85s 阻尼减速手感。
 */
export const WheelCanvas: React.FC<WheelCanvasProps> = ({
  slices,
  spinTrigger,
  targetSlice,
  winnerSliceId,
  onPointerChange,
  onSpinComplete,
  onWheelClick,
  spinDurationMs = SPIN_DURATION_MS,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const lastSliceIdRef = useRef<string | null>(null);
  const winnerSliceIdRef = useRef<string | null>(winnerSliceId);
  winnerSliceIdRef.current = winnerSliceId;

  const drawWheel = useCallback(
    (rotation: number, highlightId: string | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const cssSize = canvas.clientWidth || wrapRef.current?.clientWidth || 320;
      const pixelSize = Math.max(1, Math.round(cssSize * dpr));
      if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
        canvas.width = pixelSize;
        canvas.height = pixelSize;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2;
      const outerRadius = cssSize * 0.468;
      const rimWidth = Math.max(6.5, outerRadius * 0.048);
      const wheelRadius = outerRadius - rimWidth;
      const hubRadius = wheelRadius * 0.242;

      // 1. 纯白外圆底盘与柔和近似同心外投影 + 极细外轮廓线
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1.5;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius - 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.045)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // 2. 内圆盘裁剪区与纯白底衬（使淡化扇区不透出底色接缝）
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = slices.length === 0 ? '#F1F5F9' : '#FFFFFF';
      ctx.fillRect(cx - wheelRadius, cy - wheelRadius, wheelRadius * 2, wheelRadius * 2);

      // 3. 绘制紧贴无缝扇区与径向文字（先绘淡化项，最后绘中奖高亮项压顶）
      if (slices.length > 0) {
        const orderedSlices = highlightId
          ? [
              ...slices.filter((s) => s.id !== highlightId),
              ...slices.filter((s) => s.id === highlightId),
            ]
          : slices;

        const isSingleSlice = slices.length === 1;
        const outerPad = Math.max(9, wheelRadius * 0.068);
        const outerX = wheelRadius - outerPad;
        const innerX = hubRadius + Math.max(12, wheelRadius * 0.095);
        const maxTextWidth = Math.max(24, outerX - innerX);

        for (const slice of orderedSlices) {
          const start = slice.startAngle + rotation;
          const end = slice.endAngle + rotation;
          const sweep = slice.endAngle - slice.startAngle;
          const isDimmed = Boolean(highlightId && slice.id !== highlightId);

          ctx.save();
          ctx.beginPath();
          if (isSingleSlice) {
            ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
          } else {
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, wheelRadius, start, end);
            ctx.closePath();
          }

          if (isDimmed) {
            const tinted = tintTowardWhite(slice.color, DIMMED_SLICE_OPACITY);
            if (tinted) {
              ctx.fillStyle = tinted;
              ctx.fill();
              ctx.strokeStyle = tinted;
              ctx.lineWidth = 0.7;
              ctx.lineJoin = 'round';
              ctx.stroke();
            } else {
              ctx.globalAlpha = DIMMED_SLICE_OPACITY;
              ctx.fillStyle = slice.color;
              ctx.fill();
            }
          } else {
            ctx.fillStyle = slice.color;
            ctx.fill();
            if (!isSingleSlice) {
              ctx.strokeStyle = slice.color;
              ctx.lineWidth = 0.75;
              ctx.lineJoin = 'round';
              ctx.stroke();
            }
          }

          // 4. 径向文字排布（严格沿圆心向外，短词靠外对齐，长词在宽扇区内双行换行）
          if (sweep >= 0.055 && slice.label) {
            const midAngle = (start + end) / 2;
            ctx.globalAlpha = 1;
            ctx.translate(cx, cy);
            ctx.rotate(midAngle);

            const fontSize = computeFontSize(
              slices.length,
              sweep,
              wheelRadius,
              innerX,
              maxTextWidth
            );
            ctx.font = `500 ${fontSize.toFixed(2)}px ${WHEEL_FONT_FAMILY}`;
            ctx.fillStyle = isDimmed
              ? 'rgba(15, 23, 42, 0.18)'
              : 'rgba(255, 255, 255, 0.96)';
            ctx.textBaseline = 'middle';

            layoutSliceText(
              ctx,
              slice.label,
              innerX,
              outerX,
              maxTextWidth,
              fontSize,
              sweep
            );
          }

          ctx.restore();
        }
      }

      ctx.restore(); // 结束内圆盘裁剪

      // 5. 中心纯白轮毂 + C1 平滑紧致 12 点小水滴指针
      drawCenterHub(ctx, cx, cy, hubRadius);

      ctx.restore();
    },
    [slices]
  );

  // 切片列表或中奖高亮状态变化时重绘
  useEffect(() => {
    drawWheel(rotationRef.current, winnerSliceId);
    const current = defaultWheelEngine.getSliceAtPointer(slices, rotationRef.current);
    onPointerChange(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawWheel, slices, winnerSliceId]);

  // 容器与窗口尺寸变化时保持高分屏清晰重绘（不打断或重置当前角度）
  useEffect(() => {
    const redrawCurrent = () => {
      const activeHighlight =
        animFrameRef.current !== null ? null : winnerSliceIdRef.current;
      drawWheel(rotationRef.current, activeHighlight);
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && wrapRef.current) {
      observer = new ResizeObserver(redrawCurrent);
      observer.observe(wrapRef.current);
    }

    window.addEventListener('resize', redrawCurrent);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', redrawCurrent);
    };
  }, [drawWheel]);

  // 触发物理减速旋转动画
  useEffect(() => {
    if (spinTrigger === 0 || !targetSlice || slices.length === 0) return;

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
    }

    spinSound.unlock();

    const startRotation = rotationRef.current;
    lastSliceIdRef.current =
      defaultWheelEngine.getSliceAtPointer(slices, startRotation)?.id ?? null;

    // 在目标扇区内部随机选取落点（避开最边缘 14%，防止视觉压线歧义）
    const sliceSweep = targetSlice.endAngle - targetSlice.startAngle;
    const margin = sliceSweep * 0.14;
    const landingAngleInWheel =
      targetSlice.startAngle +
      margin +
      Math.random() * Math.max(0.001, sliceSweep - margin * 2);

    // 令 12 点钟指针（-π/2）准确对准 landingAngleInWheel
    const twoPi = Math.PI * 2;
    const rawTarget = -Math.PI / 2 - landingAngleInWheel;
    const currentMod = ((startRotation % twoPi) + twoPi) % twoPi;
    const targetMod = ((rawTarget % twoPi) + twoPi) % twoPi;
    let deltaToTarget = targetMod - currentMod;
    if (deltaToTarget <= 0) deltaToTarget += twoPi;

    // 按时长动态匹配旋转圈数：标准 3.85s 保持 5~6 圈悬念节奏，极速模式减圈防模糊
    const durationMs = Math.max(300, spinDurationMs ?? SPIN_DURATION_MS);
    const spinTurns =
      durationMs <= 1100
        ? 2
        : durationMs <= 2200
          ? 3 + Math.floor(Math.random() * 2)
          : 5 + Math.floor(Math.random() * 2);
    const extraSpins = spinTurns * twoPi;
    const totalDelta = extraSpins + deltaToTarget;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, EASE_OUT_POWER);
      const currentRot = startRotation + totalDelta * eased;
      rotationRef.current = currentRot;

      const underPointer = defaultWheelEngine.getSliceAtPointer(slices, currentRot);
      if (underPointer && underPointer.id !== lastSliceIdRef.current) {
        lastSliceIdRef.current = underPointer.id;
        onPointerChange(underPointer);
        if (t < 0.995) {
          spinSound.playTick();
        }
      }

      if (t < 1) {
        drawWheel(currentRot, null);
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        rotationRef.current = startRotation + totalDelta;
        drawWheel(rotationRef.current, targetSlice.id);
        onPointerChange(targetSlice);
        spinSound.playWin(targetSlice.label);
        onSpinComplete(targetSlice);
      }
    };

    animFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinTrigger]);

  const handleClick = () => {
    spinSound.unlock();
    onWheelClick?.();
  };

  return (
    <div ref={wrapRef} className="wheel-canvas-wrap" onClick={handleClick}>
      <canvas ref={canvasRef} className="wheel-canvas" />
    </div>
  );
};

/** 绘制中心纯白轮毂与 C1 平滑紧致 12 点小水滴指针 */
function drawCenterHub(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hubRadius: number
): void {
  const tipHeight = hubRadius * 0.205;
  const notchHalfAngle = 0.31;
  const thetaL = -Math.PI / 2 - notchHalfAngle;
  const thetaR = -Math.PI / 2 + notchHalfAngle;

  const lx = cx + Math.cos(thetaL) * hubRadius;
  const ly = cy + Math.sin(thetaL) * hubRadius;
  const rx = cx + Math.cos(thetaR) * hubRadius;
  const ry = cy + Math.sin(thetaR) * hubRadius;
  const tipX = cx;
  const tipY = cy - hubRadius - tipHeight;

  // 顺时针圆弧切线单位向量：(-sin θ, cos θ)
  const txL = -Math.sin(thetaL);
  const tyL = Math.cos(thetaL);
  const txR = -Math.sin(thetaR);
  const tyR = Math.cos(thetaR);
  const d1 = hubRadius * 0.14;
  const d2 = hubRadius * 0.085;

  const buildPath = () => {
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius, thetaR, thetaL + Math.PI * 2, false);
    ctx.bezierCurveTo(
      lx + txL * d1,
      ly + tyL * d1,
      tipX - d2,
      tipY,
      tipX,
      tipY
    );
    ctx.bezierCurveTo(
      tipX + d2,
      tipY,
      rx - txR * d1,
      ry - tyR * d1,
      rx,
      ry
    );
    ctx.closePath();
  };

  ctx.save();
  buildPath();
  const grad = ctx.createLinearGradient(cx, tipY, cx, cy + hubRadius);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(1, '#F8F9FA');
  ctx.fillStyle = grad;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.15)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1.5;
  ctx.fill();
  ctx.restore();

  ctx.save();
  buildPath();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.05)';
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.restore();
}

/** 将常见颜色格式按给定透明度与纯白底色混合为不透明颜色，防止半透明边缘重叠发暗 */
function tintTowardWhite(color: string, opacity: number): string | null {
  const trimmed = color.trim();
  let r: number;
  let g: number;
  let b: number;

  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    r = parseInt(trimmed[1], 16) * 17;
    g = parseInt(trimmed[2], 16) * 17;
    b = parseInt(trimmed[3], 16) * 17;
  } else if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    r = parseInt(trimmed.slice(1, 3), 16);
    g = parseInt(trimmed.slice(3, 5), 16);
    b = parseInt(trimmed.slice(5, 7), 16);
  } else {
    const rgbMatch = trimmed.match(
      /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i
    );
    if (!rgbMatch) return null;
    r = Math.min(255, Number(rgbMatch[1]));
    g = Math.min(255, Number(rgbMatch[2]));
    b = Math.min(255, Number(rgbMatch[3]));
  }

  const blend = (ch: number) => Math.round(ch * opacity + 255 * (1 - opacity));
  return `rgb(${blend(r)}, ${blend(g)}, ${blend(b)})`;
}

/** 根据总扇区数与单个扇区角宽动态计算字号，避免高密度或窄权重大字压界 */
function computeFontSize(
  count: number,
  sweepRad: number,
  wheelRadius: number,
  innerX: number,
  maxTextWidth: number
): number {
  const refRadius = Math.min(wheelRadius, innerX + maxTextWidth * 0.42);
  const chordHeight = 2 * refRadius * Math.sin(Math.min(sweepRad, Math.PI) / 2);
  const byChord = chordHeight * 0.58;
  const radiusScale = Math.max(0.75, wheelRadius / 150);
  const maxCap =
    count <= 4
      ? 15 * radiusScale
      : count <= 10
        ? 13.5 * radiusScale
        : count <= 20
          ? 11.5 * radiusScale
          : 9.8 * radiusScale;
  return Math.max(7.8, Math.min(maxCap, byChord));
}

/** 单行靠外对齐；超长文本在扇区够宽时自动折成左对齐双行 */
function layoutSliceText(
  ctx: CanvasRenderingContext2D,
  label: string,
  innerX: number,
  outerX: number,
  maxTextWidth: number,
  fontSize: number,
  sweepRad: number
): void {
  if (ctx.measureText(label).width <= maxTextWidth) {
    ctx.textAlign = 'right';
    ctx.fillText(label, outerX, 0);
    return;
  }

  const lineHeight = fontSize * 1.24;
  const innerChord = 2 * (innerX + 8) * Math.sin(Math.min(sweepRad, Math.PI) / 2);

  if (label.length > 1 && innerChord >= lineHeight * 2.15) {
    let splitIdx = 1;
    while (
      splitIdx < label.length &&
      ctx.measureText(label.slice(0, splitIdx + 1)).width <= maxTextWidth
    ) {
      splitIdx += 1;
    }
    // 避免右括号或标点符号单独落到第二行形成孤字
    const trailing = label.slice(splitIdx);
    if (
      splitIdx > 1 &&
      trailing.length === 1 &&
      /^[）)\]】」』》〉.,!?，。！？、：；]$/.test(trailing)
    ) {
      splitIdx -= 1;
    }
    const line1 = label.slice(0, splitIdx);
    const rest = label.slice(splitIdx);
    if (rest) {
      const line2 = truncateText(ctx, rest, maxTextWidth);
      ctx.textAlign = 'left';
      ctx.fillText(line1, innerX, -lineHeight / 2);
      ctx.fillText(line2, innerX, lineHeight / 2);
      return;
    }
  }

  ctx.textAlign = 'right';
  ctx.fillText(truncateText(ctx, label, maxTextWidth), outerX, 0);
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}
