export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'ROUND_SUMMARY';

export type Difficulty = 'casual' | 'standard' | 'precision';

export type TargetKind = 'standard' | 'golden';

export interface TargetEntity {
  id: number;
  kind: TargetKind;
  /** Percentage coordinates (0-100) relative to arena safe bounds */
  xPct: number;
  yPct: number;
  /** Diameter in px */
  size: number;
  /** Total lifespan in ms */
  lifespanMs: number;
  /** Elapsed active ms (pauses cleanly when game is paused) */
  elapsedMs: number;
  /** Gentle drift velocity in pct/sec for golden targets */
  vxPct: number;
  vyPct: number;
}

export interface FloatingFeedback {
  id: number;
  xPct: number;
  yPct: number;
  label: string;
  sublabel?: string;
  tone: 'hit' | 'bullseye' | 'golden' | 'miss';
}

export interface HitBurst {
  id: number;
  xPct: number;
  yPct: number;
  tone: 'hit' | 'bullseye' | 'golden' | 'miss';
}

export interface RoundStats {
  score: number;
  hits: number;
  misses: number;
  bullseyes: number;
  goldenHits: number;
  bonusSecondsEarned: number;
  expiredTargets: number;
  maxStreak: number;
  maxMultiplier: number;
  totalReactionMs: number;
  isNewBest: boolean;
}

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  description: string;
  targetSizePx: number;
  goldenSizePx: number;
  lifespanMs: number;
  goldenLifespanMs: number;
  spawnIntervalMs: number;
  maxConcurrent: number;
  goldenBonusSec: number;
}

export const ROUND_DURATION_MS = 60_000;

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  casual: {
    id: 'casual',
    label: 'Casual',
    description: 'Large targets and a relaxed 2.8s window.',
    targetSizePx: 84,
    goldenSizePx: 72,
    lifespanMs: 2800,
    goldenLifespanMs: 2400,
    spawnIntervalMs: 780,
    maxConcurrent: 3,
    goldenBonusSec: 3,
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    description: 'Balanced 60s arcade pace with crisp targets.',
    targetSizePx: 68,
    goldenSizePx: 60,
    lifespanMs: 2150,
    goldenLifespanMs: 1950,
    spawnIntervalMs: 600,
    maxConcurrent: 3,
    goldenBonusSec: 3,
  },
  precision: {
    id: 'precision',
    label: 'Precision',
    description: 'Compact targets and rapid multi-target spawns.',
    targetSizePx: 54,
    goldenSizePx: 50,
    lifespanMs: 1700,
    goldenLifespanMs: 1600,
    spawnIntervalMs: 470,
    maxConcurrent: 4,
    goldenBonusSec: 3,
  },
};

export function getMultiplierForStreak(streak: number): number {
  if (streak >= 25) return 5;
  if (streak >= 15) return 4;
  if (streak >= 10) return 3;
  if (streak >= 5) return 2;
  return 1;
}

export function getNextMultiplierThreshold(streak: number): {
  current: number;
  next: number | null;
  progressPct: number;
} {
  if (streak >= 25) return {current: 5, next: null, progressPct: 100};
  if (streak >= 15) {
    return {
      current: 4,
      next: 5,
      progressPct: ((streak - 15) / 10) * 100,
    };
  }
  if (streak >= 10) {
    return {
      current: 3,
      next: 4,
      progressPct: ((streak - 10) / 5) * 100,
    };
  }
  if (streak >= 5) {
    return {
      current: 2,
      next: 3,
      progressPct: ((streak - 5) / 5) * 100,
    };
  }
  return {
    current: 1,
    next: 2,
    progressPct: (streak / 5) * 100,
  };
}
