import React from 'react';
import type { ResolvedWheel } from '../../core/types';
import { formatBackendAnnotatedValue } from '../../core/valueFormat';
import { i18n } from '../../core/i18n';

export interface DistributionPreviewChartProps {
  resolved: ResolvedWheel;
}

/**
 * 实时概率分布预览小图（纯 SVG，零第三方图表依赖）
 * 拖动滑块、切换预设曲线或修改自定义公式 f(x) 时实时重绘各选项的概率高度与包络线。
 */
export const DistributionPreviewChart: React.FC<DistributionPreviewChartProps> = ({
  resolved,
}) => {
  const t = i18n.dict.editor;
  const { slices, hiddenCount } = resolved;

  const hiddenText = hiddenCount > 0 ? ` · 自动隐藏 ${hiddenCount} 项` : '';

  if (slices.length === 0) {
    return (
      <div className="dist-preview-card">
        <div className="dist-preview-head">
          <span className="dist-preview-title">{t.previewTitle}</span>
        </div>
        <div className="dist-preview-empty">{t.previewEmpty}</div>
      </div>
    );
  }

  const maxProb = Math.max(...slices.map((s) => s.probability), 0.0001);
  const viewWidth = 340;
  const viewHeight = 116;
  const padX = 10;
  const padTop = 18;
  const padBottom = 22;
  const plotW = viewWidth - padX * 2;
  const plotH = viewHeight - padTop - padBottom;

  const slotW = plotW / slices.length;
  const barW = Math.max(3, Math.min(28, slotW * 0.72));

  const polylinePoints = slices
    .map((slice, idx) => {
      const cx = padX + idx * slotW + slotW / 2;
      const barH = (slice.probability / maxProb) * plotH;
      const cy = padTop + plotH - barH;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  const maxLabels = 7;
  const labelStride = Math.max(1, Math.ceil(slices.length / maxLabels));

  return (
    <div className="dist-preview-card">
      <div className="dist-preview-head">
        <span className="dist-preview-title">{t.previewTitle}</span>
        <span className="dist-preview-meta">
          {i18n.format(t.previewSummary, {
            active: slices.length,
            hidden: hiddenText,
          })}
        </span>
      </div>

      <svg
        className="dist-preview-svg"
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="none"
      >
        <line
          x1={padX}
          y1={padTop + plotH}
          x2={viewWidth - padX}
          y2={padTop + plotH}
          stroke="#E5E7EB"
          strokeWidth="1"
        />

        {slices.map((slice, idx) => {
          const cx = padX + idx * slotW + slotW / 2;
          const barH = Math.max(2, (slice.probability / maxProb) * plotH);
          const x = cx - barW / 2;
          const y = padTop + plotH - barH;
          const pct = (slice.probability * 100).toFixed(1);
          const showLabel =
            idx % labelStride === 0 || idx === slices.length - 1;

          return (
            <g key={slice.id}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={Math.min(4, barW / 2)}
                fill={slice.color}
                opacity={0.86}
              >
                <title>{`${formatBackendAnnotatedValue(slice.label, slice.value, slice.rawValueLabel)}: ${pct}% (权重 ${slice.weight.toFixed(2)})`}</title>
              </rect>

              {slices.length <= 10 && (
                <text
                  x={cx}
                  y={Math.max(10, y - 4)}
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#6B7280"
                >
                  {pct}%
                </text>
              )}

              {showLabel && (
                <text
                  x={cx}
                  y={viewHeight - 6}
                  textAnchor="middle"
                  fontSize="9"
                  fill="#6B7280"
                >
                  {slice.label.length > 5
                    ? `${slice.label.slice(0, 4)}…`
                    : slice.label}
                </text>
              )}
            </g>
          );
        })}

        {slices.length >= 3 && (
          <polyline
            fill="none"
            stroke="#18181B"
            strokeOpacity="0.35"
            strokeWidth="1.5"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}
      </svg>
    </div>
  );
};
