import React from 'react';
import {FloatingFeedback, HitBurst} from '../types/game';

interface ArenaEffectsProps {
  bursts: HitBurst[];
  popups: FloatingFeedback[];
}

const PARTICLE_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export const ArenaEffects: React.FC<ArenaEffectsProps> = React.memo(
  ({bursts, popups}) => {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {bursts.map((burst) => {
          const isMiss = burst.tone === 'miss';
          const ringColor =
            burst.tone === 'golden'
              ? 'border-amber-400'
              : burst.tone === 'bullseye'
                ? 'border-emerald-400'
                : isMiss
                  ? 'border-rose-500/70'
                  : 'border-sky-400';

          const sparkColor =
            burst.tone === 'golden'
              ? 'bg-amber-300'
              : burst.tone === 'bullseye'
                ? 'bg-emerald-300'
                : 'bg-rose-400';

          return (
            <div
              key={burst.id}
              style={{left: `${burst.xPct}%`, top: `${burst.yPct}%`}}
              className="absolute"
            >
              {/* Expanding hit/miss ring */}
              <div
                className={`animate-hit-ripple h-12 w-12 rounded-full border-2 ${ringColor}`}
              />

              {/* Radial geometric particles on hits */}
              {!isMiss &&
                PARTICLE_ANGLES.map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  const dist = burst.tone === 'golden' ? 48 : 36;
                  const tx = `${Math.round(Math.cos(rad) * dist)}px`;
                  const ty = `${Math.round(Math.sin(rad) * dist)}px`;
                  return (
                    <span
                      key={deg}
                      style={
                        {
                          '--tx': tx,
                          '--ty': ty,
                        } as React.CSSProperties
                      }
                      className={`animate-particle-burst absolute left-0 top-0 h-1.5 w-1.5 rounded-full ${sparkColor}`}
                    />
                  );
                })}
            </div>
          );
        })}

        {popups.map((popup) => {
          const textColor =
            popup.tone === 'golden'
              ? 'text-amber-300'
              : popup.tone === 'bullseye'
                ? 'text-emerald-300'
                : popup.tone === 'miss'
                  ? 'text-rose-400'
                  : 'text-slate-100';

          return (
            <div
              key={popup.id}
              style={{left: `${popup.xPct}%`, top: `${popup.yPct}%`}}
              className="animate-float-score absolute flex flex-col items-center whitespace-nowrap select-none"
            >
              <span
                className={`font-mono text-sm font-bold tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${textColor}`}
              >
                {popup.label}
              </span>
              {popup.sublabel && (
                <span className="font-mono text-[11px] font-semibold text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                  {popup.sublabel}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  },
);

ArenaEffects.displayName = 'ArenaEffects';
