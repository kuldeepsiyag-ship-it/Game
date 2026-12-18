import {Difficulty} from '../types/game';

const BEST_SCORES_KEY = 'bullseye60_best_scores_v1';
const BEST_ACCURACY_KEY = 'bullseye60_best_accuracy_v1';
const SOUND_MUTED_KEY = 'bullseye60_muted_v1';

export type BestScoresMap = Record<Difficulty, number>;

const DEFAULT_BEST_SCORES: BestScoresMap = {
  casual: 0,
  standard: 0,
  precision: 0,
};

export function loadBestScores(): BestScoresMap {
  try {
    const raw = localStorage.getItem(BEST_SCORES_KEY);
    if (!raw) return {...DEFAULT_BEST_SCORES};
    const parsed = JSON.parse(raw) as Partial<BestScoresMap>;
    return {
      casual: typeof parsed.casual === 'number' ? parsed.casual : 0,
      standard: typeof parsed.standard === 'number' ? parsed.standard : 0,
      precision: typeof parsed.precision === 'number' ? parsed.precision : 0,
    };
  } catch {
    return {...DEFAULT_BEST_SCORES};
  }
}

export function saveBestScore(
  difficulty: Difficulty,
  score: number,
): {scores: BestScoresMap; isNewBest: boolean} {
  const current = loadBestScores();
  const isNewBest = score > 0 && score > current[difficulty];
  if (isNewBest) {
    current[difficulty] = score;
    try {
      localStorage.setItem(BEST_SCORES_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage quota errors
    }
  }
  return {scores: current, isNewBest};
}

export function loadBestAccuracy(): number {
  try {
    const raw = localStorage.getItem(BEST_ACCURACY_KEY);
    if (!raw) return 0;
    const val = Number(raw);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function saveBestAccuracy(accuracy: number): number {
  const current = loadBestAccuracy();
  if (accuracy > current) {
    try {
      localStorage.setItem(BEST_ACCURACY_KEY, String(accuracy));
    } catch {
      // Ignore storage quota errors
    }
    return accuracy;
  }
  return current;
}

export function loadMutedPreference(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveMutedPreference(muted: boolean): void {
  try {
    localStorage.setItem(SOUND_MUTED_KEY, String(muted));
  } catch {
    // Ignore storage quota errors
  }
}
