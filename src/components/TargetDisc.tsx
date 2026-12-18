import React from 'react';
import {TargetEntity} from '../types/game';

interface TargetDiscProps {
  target: TargetEntity;
  onHit: (
    target: TargetEntity,
    isBullseye: boolean,
    clientX: number,
    clientY: number,
  ) => void;
}

export const TargetDisc: React.FC<TargetDiscProps> = React.memo(
  ({target, onHit}) => {
    const progress = Math.max(
      0,
      Math.min(1, 1 - target.elapsedMs / target.lifespanMs),
    );
    const isGolden = target.kind === 'golden';

    // Outer SVG ring math
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - progress);

    const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const dx = e.clientX - centerX;
      const dy = e.clientY - centerY;
      const distance = Math.hypot(dx, dy);
      const hitRadius = rect.width / 2;
      // Inner 36% radius counts as a dead-center bullseye
      const isBullseye = distance <= hitRadius * 0.38;
      onHit(target, isBullseye, e.clientX, e.clientY);
    };

    return (
      <button
        type="button"
        onPointerDown={handlePointerDown}
        aria-label={isGolden ? 'Golden bonus target (+3 seconds)' : 'Target'}
        style={{
          left: `${target.xPct}%`,
          top: `${target.yPct}%`,
          width: `${target.size}px`,
          height: `${target.size}px`,
        }}
        className="animate-target-in group absolute -translate-x-1/2 -translate-y-1/2 cursor-crosshair select-none rounded-full p-0 transition-transform duration-75 active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 touch-none"
      >
        <svg
          viewBox="0 0 100 100"
          className="h-full w-full overflow-visible drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
        >
          {/* Countdown lifespan ring */}
          <circle
            cx="50"
            cy="50"
            r={radius + 4}
            fill="none"
            stroke={isGolden ? 'rgba(251, 191, 36, 0.22)' : 'rgba(248, 250, 252, 0.16)'}
            strokeWidth="3"
          />
          <circle
            cx="50"
            cy="50"
            r={radius + 4}
            fill="none"
            stroke={isGolden ? '#FBBF24' : '#38BDF8'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 50 50)"
          />

          {isGolden ? (
            <>
              {/* Golden Bonus Concentric Target */}
              <circle cx="50" cy="50" r="40" fill="#F59E0B" />
              <circle cx="50" cy="50" r="30" fill="#FEF3C7" />
              <circle cx="50" cy="50" r="20" fill="#D97706" />
              <circle cx="50" cy="50" r="10" fill="#FFFBEB" />
              <text
                x="50"
                y="113"
                textAnchor="middle"
                className="fill-amber-300 font-mono text-[13px] font-bold"
              >
                +3s
              </text>
            </>
          ) : (
            <>
              {/* Standard Precision Bullseye */}
              <circle cx="50" cy="50" r="40" fill="#EF4444" />
              <circle cx="50" cy="50" r="29" fill="#F8FAFC" />
              <circle cx="50" cy="50" r="19" fill="#EF4444" />
              <circle cx="50" cy="50" r="9" fill="#F8FAFC" />
              <circle cx="50" cy="50" r="3.5" fill="#0F172A" />
            </>
          )}
        </svg>
      </button>
    );
  },
);

TargetDisc.displayName = 'TargetDisc';
