import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Pause, Play, RotateCcw, Volume2, VolumeX} from 'lucide-react';
import {ArenaEffects} from './components/ArenaEffects';
import {TargetDisc} from './components/TargetDisc';
import {
  DIFFICULTIES,
  Difficulty,
  FloatingFeedback,
  GameState,
  HitBurst,
  ROUND_DURATION_MS,
  RoundStats,
  TargetEntity,
  getMultiplierForStreak,
  getNextMultiplierThreshold,
} from './types/game';
import {soundEngine} from './utils/sound';
import {
  BestScoresMap,
  loadBestAccuracy,
  loadBestScores,
  loadMutedPreference,
  saveBestAccuracy,
  saveBestScore,
  saveMutedPreference,
} from './utils/storage';

const INITIAL_STATS: RoundStats = {
  score: 0,
  hits: 0,
  misses: 0,
  bullseyes: 0,
  goldenHits: 0,
  bonusSecondsEarned: 0,
  expiredTargets: 0,
  maxStreak: 0,
  maxMultiplier: 1,
  totalReactionMs: 0,
  isNewBest: false,
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('standard');
  const [muted, setMuted] = useState<boolean>(() => {
    const initial = loadMutedPreference();
    soundEngine.setMuted(initial);
    return initial;
  });

  const [bestScores, setBestScores] = useState<BestScoresMap>(() =>
    loadBestScores(),
  );
  const [bestAccuracy, setBestAccuracy] = useState<number>(() =>
    loadBestAccuracy(),
  );

  // Live HUD state
  const [timeLeftMs, setTimeLeftMs] = useState<number>(ROUND_DURATION_MS);
  const [score, setScore] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [hits, setHits] = useState<number>(0);
  const [misses, setMisses] = useState<number>(0);
  const [targets, setTargets] = useState<TargetEntity[]>([]);
  const [bursts, setBursts] = useState<HitBurst[]>([]);
  const [popups, setPopups] = useState<FloatingFeedback[]>([]);
  const [summary, setSummary] = useState<RoundStats>(INITIAL_STATS);

  // Mutable refs for accurate 60fps animation loop without stale closures
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const gameStateRef = useRef<GameState>('TITLE_MENU');
  const difficultyRef = useRef<Difficulty>('standard');
  const timeLeftRef = useRef<number>(ROUND_DURATION_MS);
  const targetsRef = useRef<TargetEntity[]>([]);
  const statsRef = useRef<RoundStats>({...INITIAL_STATS});
  const streakRef = useRef<number>(0);
  const nextIdRef = useRef<number>(1);
  const spawnAccumRef = useRef<number>(0);
  const goldenCooldownRef = useRef<number>(5200);
  const lastFrameRef = useRef<number | null>(null);
  const lastTickSecondRef = useRef<number>(-1);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      saveMutedPreference(next);
      return next;
    });
  }, []);

  const addEffect = useCallback(
    (
      xPct: number,
      yPct: number,
      tone: 'hit' | 'bullseye' | 'golden' | 'miss',
      label: string,
      sublabel?: string,
    ) => {
      const id = nextIdRef.current++;
      setBursts((prev) => [...prev.slice(-14), {id, xPct, yPct, tone}]);
      setPopups((prev) => [
        ...prev.slice(-12),
        {id, xPct, yPct, tone, label, sublabel},
      ]);

      window.setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
        setPopups((prev) => prev.filter((p) => p.id !== id));
      }, 700);
    },
    [],
  );

  const spawnTarget = useCallback((kind: 'standard' | 'golden') => {
    const cfg = DIFFICULTIES[difficultyRef.current];
    const current = targetsRef.current;

    // Pick a non-overlapping position inside safe arena margins
    let chosenX = 50;
    let chosenY = 50;
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidateX = 11 + Math.random() * 78;
      const candidateY = 14 + Math.random() * 72;
      const tooClose = current.some((t) => {
        const dx = t.xPct - candidateX;
        const dy = t.yPct - candidateY;
        return Math.hypot(dx, dy) < 15;
      });
      chosenX = candidateX;
      chosenY = candidateY;
      if (!tooClose) break;
    }

    const angle = Math.random() * Math.PI * 2;
    const driftSpeed = kind === 'golden' ? 10 : 0;

    const newTarget: TargetEntity = {
      id: nextIdRef.current++,
      kind,
      xPct: chosenX,
      yPct: chosenY,
      size: kind === 'golden' ? cfg.goldenSizePx : cfg.targetSizePx,
      lifespanMs: kind === 'golden' ? cfg.goldenLifespanMs : cfg.lifespanMs,
      elapsedMs: 0,
      vxPct: Math.cos(angle) * driftSpeed,
      vyPct: Math.sin(angle) * driftSpeed,
    };

    const updated = [...current, newTarget];
    targetsRef.current = updated;
    setTargets(updated);
  }, []);

  const finishRound = useCallback(() => {
    const s = statsRef.current;
    const {scores, isNewBest} = saveBestScore(difficultyRef.current, s.score);
    setBestScores(scores);

    const totalClicks = s.hits + s.misses;
    const accuracy = totalClicks > 0 ? (s.hits / totalClicks) * 100 : 0;
    const updatedBestAcc = saveBestAccuracy(Math.round(accuracy * 10) / 10);
    setBestAccuracy(updatedBestAcc);

    setSummary({...s, isNewBest});
    targetsRef.current = [];
    setTargets([]);
    gameStateRef.current = 'ROUND_SUMMARY';
    setGameState('ROUND_SUMMARY');
    soundEngine.playRoundEnd();
  }, []);

  const startRound = useCallback(() => {
    statsRef.current = {...INITIAL_STATS};
    streakRef.current = 0;
    timeLeftRef.current = ROUND_DURATION_MS;
    targetsRef.current = [];
    spawnAccumRef.current = 0;
    goldenCooldownRef.current = 5000 + Math.random() * 2500;
    lastFrameRef.current = null;
    lastTickSecondRef.current = -1;

    setScore(0);
    setStreak(0);
    setHits(0);
    setMisses(0);
    setTimeLeftMs(ROUND_DURATION_MS);
    setTargets([]);
    setBursts([]);
    setPopups([]);

    gameStateRef.current = 'PLAYING';
    setGameState('PLAYING');

    // Immediately spawn 2 starter targets so there is zero waiting
    spawnTarget('standard');
    spawnTarget('standard');
  }, [spawnTarget]);

  const togglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'PLAYING') {
        gameStateRef.current = 'PAUSED';
        lastFrameRef.current = null;
        return 'PAUSED';
      }
      if (prev === 'PAUSED') {
        gameStateRef.current = 'PLAYING';
        lastFrameRef.current = null;
        return 'PLAYING';
      }
      return prev;
    });
  }, []);

  // Keyboard shortcuts (Space/P/Esc to pause/resume, R to restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (
          gameStateRef.current === 'PLAYING' ||
          gameStateRef.current === 'PAUSED'
        ) {
          e.preventDefault();
          togglePause();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        if (
          gameStateRef.current === 'PLAYING' ||
          gameStateRef.current === 'PAUSED' ||
          gameStateRef.current === 'ROUND_SUMMARY'
        ) {
          e.preventDefault();
          startRound();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startRound, togglePause]);

  // Core 60fps requestAnimationFrame game loop
  useEffect(() => {
    if (gameState !== 'PLAYING') {
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      if (gameStateRef.current !== 'PLAYING') return;

      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dt = Math.min(now - lastFrameRef.current, 100);
      lastFrameRef.current = now;

      // Update countdown timer
      const nextTime = Math.max(0, timeLeftRef.current - dt);
      timeLeftRef.current = nextTime;
      setTimeLeftMs(nextTime);

      // Subtle countdown tick during final 5 seconds
      const secCeil = Math.ceil(nextTime / 1000);
      if (secCeil <= 5 && secCeil >= 1 && secCeil !== lastTickSecondRef.current) {
        lastTickSecondRef.current = secCeil;
        soundEngine.playTick();
      }

      if (nextTime <= 0) {
        finishRound();
        return;
      }

      const cfg = DIFFICULTIES[difficultyRef.current];

      // Advance active targets & handle drift + expiration
      let expiredCount = 0;
      const nextTargets: TargetEntity[] = [];
      for (const t of targetsRef.current) {
        const nextElapsed = t.elapsedMs + dt;
        if (nextElapsed >= t.lifespanMs) {
          expiredCount++;
          continue;
        }
        let nextX = t.xPct + (t.vxPct * dt) / 1000;
        let nextY = t.yPct + (t.vyPct * dt) / 1000;
        let nextVx = t.vxPct;
        let nextVy = t.vyPct;

        if (nextX < 10 || nextX > 90) {
          nextVx = -nextVx;
          nextX = Math.max(10, Math.min(90, nextX));
        }
        if (nextY < 14 || nextY > 86) {
          nextVy = -nextVy;
          nextY = Math.max(14, Math.min(86, nextY));
        }

        nextTargets.push({
          ...t,
          elapsedMs: nextElapsed,
          xPct: nextX,
          yPct: nextY,
          vxPct: nextVx,
          vyPct: nextVy,
        });
      }

      if (expiredCount > 0) {
        statsRef.current.expiredTargets += expiredCount;
      }
      targetsRef.current = nextTargets;

      // Spawn standard targets
      spawnAccumRef.current += dt;
      const standardCount = targetsRef.current.filter(
        (t) => t.kind === 'standard',
      ).length;

      if (
        standardCount === 0 ||
        (spawnAccumRef.current >= cfg.spawnIntervalMs &&
          targetsRef.current.length < cfg.maxConcurrent)
      ) {
        spawnAccumRef.current = 0;
        spawnTarget('standard');
      }

      // Spawn golden bonus targets periodically
      goldenCooldownRef.current -= dt;
      const hasGolden = targetsRef.current.some((t) => t.kind === 'golden');
      if (goldenCooldownRef.current <= 0 && !hasGolden) {
        goldenCooldownRef.current = 6500 + Math.random() * 3500;
        spawnTarget('golden');
      }

      setTargets([...targetsRef.current]);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [finishRound, gameState, spawnTarget]);

  const handleTargetHit = useCallback(
    (
      target: TargetEntity,
      isBullseye: boolean,
      clientX: number,
      clientY: number,
    ) => {
      if (gameStateRef.current !== 'PLAYING') return;

      // Remove hit target immediately
      const remaining = targetsRef.current.filter((t) => t.id !== target.id);
      targetsRef.current = remaining;
      setTargets(remaining);

      // Update streak & multiplier
      const nextStreak = streakRef.current + 1;
      streakRef.current = nextStreak;
      setStreak(nextStreak);

      const mult = getMultiplierForStreak(nextStreak);
      const isGolden = target.kind === 'golden';
      const basePoints = isGolden ? 250 : isBullseye ? 150 : 100;
      const earned = basePoints * mult;

      // Update stats
      const s = statsRef.current;
      s.score += earned;
      s.hits += 1;
      s.totalReactionMs += target.elapsedMs;
      if (isBullseye && !isGolden) s.bullseyes += 1;
      if (nextStreak > s.maxStreak) s.maxStreak = nextStreak;
      if (mult > s.maxMultiplier) s.maxMultiplier = mult;

      if (isGolden) {
        const bonusSec = DIFFICULTIES[difficultyRef.current].goldenBonusSec;
        s.goldenHits += 1;
        s.bonusSecondsEarned += bonusSec;
        timeLeftRef.current = Math.min(
          ROUND_DURATION_MS + 30_000,
          timeLeftRef.current + bonusSec * 1000,
        );
        setTimeLeftMs(timeLeftRef.current);
        lastTickSecondRef.current = -1;
      }

      setScore(s.score);
      setHits(s.hits);

      // Compute feedback coordinates inside arena
      let fxPct = target.xPct;
      let fyPct = target.yPct;
      if (arenaRef.current) {
        const rect = arenaRef.current.getBoundingClientRect();
        fxPct = ((clientX - rect.left) / rect.width) * 100;
        fyPct = ((clientY - rect.top) / rect.height) * 100;
      }

      if (isGolden) {
        soundEngine.playGoldenHit();
        addEffect(
          fxPct,
          fyPct,
          'golden',
          `+${earned}`,
          `+${DIFFICULTIES[difficultyRef.current].goldenBonusSec}s TIME`,
        );
      } else if (isBullseye) {
        soundEngine.playHit(nextStreak, true);
        addEffect(fxPct, fyPct, 'bullseye', `+${earned}`, 'BULLSEYE');
      } else {
        soundEngine.playHit(nextStreak, false);
        addEffect(
          fxPct,
          fyPct,
          'hit',
          `+${earned}`,
          mult > 1 ? `${mult}x` : undefined,
        );
      }
    },
    [addEffect],
  );

  const handleArenaMiss = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gameStateRef.current !== 'PLAYING') return;

      // Reset streak on empty-space misclick
      streakRef.current = 0;
      setStreak(0);
      statsRef.current.misses += 1;
      setMisses(statsRef.current.misses);

      if (arenaRef.current) {
        const rect = arenaRef.current.getBoundingClientRect();
        const fxPct = ((e.clientX - rect.left) / rect.width) * 100;
        const fyPct = ((e.clientY - rect.top) / rect.height) * 100;
        addEffect(fxPct, fyPct, 'miss', 'MISS');
      }

      soundEngine.playMiss();
    },
    [addEffect],
  );

  // Derived HUD metrics
  const totalClicks = hits + misses;
  const liveAccuracy =
    totalClicks > 0 ? Math.round((hits / totalClicks) * 100) : 100;
  const multiplierInfo = getNextMultiplierThreshold(streak);
  const timeSeconds = (timeLeftMs / 1000).toFixed(1);
  const timeProgressPct = Math.min(100, (timeLeftMs / ROUND_DURATION_MS) * 100);
  const isTimeLow = timeLeftMs <= 10_000 && timeLeftMs > 5_000;
  const isTimeCritical = timeLeftMs <= 5_000;

  // Derived Summary metrics
  const summaryTotalClicks = summary.hits + summary.misses;
  const summaryAccuracy =
    summaryTotalClicks > 0
      ? ((summary.hits / summaryTotalClicks) * 100).toFixed(1)
      : '0.0';
  const summaryAvgReaction =
    summary.hits > 0 ? Math.round(summary.totalReactionMs / summary.hits) : 0;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0B1120] text-[#F8FAFC]">
      {/* Compact Single-Row Top Bar & Live HUD */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-4 border-b border-slate-800/90 bg-[#0F172A]/95 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => {
              targetsRef.current = [];
              setTargets([]);
              gameStateRef.current = 'TITLE_MENU';
              setGameState('TITLE_MENU');
            }}
            className="font-display cursor-pointer text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 hover:text-amber-300 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            Bullseye 60
          </button>

          {gameState !== 'TITLE_MENU' && (
            <span className="hidden text-xs font-medium text-slate-400 sm:inline whitespace-nowrap">
              {DIFFICULTIES[difficulty].label} Mode
            </span>
          )}
        </div>

        {/* Live Telemetry Readouts (Unboxed Tabular Numerals) */}
        {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
          <div className="flex items-center gap-4 sm:gap-8">
            <div className="flex flex-col items-center">
              <span className="text-[11px] font-medium text-slate-400">
                Time
              </span>
              <span
                className={`font-mono text-base font-bold tabular-nums sm:text-xl ${
                  isTimeCritical
                    ? 'text-rose-400'
                    : isTimeLow
                      ? 'text-amber-300'
                      : 'text-slate-50'
                }`}
              >
                {timeSeconds}s
              </span>
            </div>

            <div className="h-6 w-px bg-slate-800" aria-hidden="true" />

            <div className="flex flex-col items-center">
              <span className="text-[11px] font-medium text-slate-400">
                Score
              </span>
              <span className="font-mono text-base font-bold tabular-nums text-slate-50 sm:text-xl">
                {score.toLocaleString()}
              </span>
            </div>

            <div className="h-6 w-px bg-slate-800" aria-hidden="true" />

            <div className="flex flex-col items-center">
              <span className="text-[11px] font-medium text-slate-400">
                Combo
              </span>
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-mono text-base font-bold tabular-nums sm:text-xl ${
                    multiplierInfo.current >= 4
                      ? 'text-amber-300'
                      : multiplierInfo.current >= 2
                        ? 'text-emerald-400'
                        : 'text-slate-200'
                  }`}
                >
                  {multiplierInfo.current}x
                </span>
                <span className="hidden font-mono text-xs tabular-nums text-slate-400 md:inline">
                  ({streak})
                </span>
              </div>
            </div>

            <div
              className="hidden h-6 w-px bg-slate-800 sm:block"
              aria-hidden="true"
            />

            <div className="hidden flex-col items-center sm:flex">
              <span className="text-[11px] font-medium text-slate-400">
                Accuracy
              </span>
              <span className="font-mono text-base font-bold tabular-nums text-slate-200 sm:text-xl">
                {liveAccuracy}%
              </span>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
            <button
              type="button"
              onClick={togglePause}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {gameState === 'PAUSED' ? (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {muted ? 'Muted' : 'Sound On'}
            </span>
          </button>
        </div>

        {/* Slim time progress hairline bar along header bottom */}
        {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
          <div
            className="absolute inset-x-0 bottom-0 h-[2px] bg-slate-800"
            aria-hidden="true"
          >
            <div
              className={`h-full transition-colors duration-150 ${
                isTimeCritical
                  ? 'bg-rose-500'
                  : isTimeLow
                    ? 'bg-amber-400'
                    : 'bg-sky-400'
              }`}
              style={{width: `${timeProgressPct}%`}}
            />
          </div>
        )}
      </header>

      {/* Main Arena Surface */}
      <main
        ref={arenaRef}
        onPointerDown={handleArenaMiss}
        className="relative flex-1 overflow-hidden select-none bg-[#0B1120] cursor-crosshair"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.045) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      >
        {/* Subtle range center crosshair reference */}
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-20"
          aria-hidden="true"
        >
          <div className="h-24 w-px bg-slate-600" />
          <div className="absolute h-px w-24 bg-slate-600" />
          <div className="absolute h-40 w-40 rounded-full border border-slate-700/60" />
        </div>

        {/* Active Targets */}
        {gameState === 'PLAYING' &&
          targets.map((target) => (
            <TargetDisc
              key={target.id}
              target={target}
              onHit={handleTargetHit}
            />
          ))}

        {/* Hit Bursts & Floating Score Popups */}
        <ArenaEffects bursts={bursts} popups={popups} />

        {/* Subtle Bottom Combo Bar during active play */}
        {gameState === 'PLAYING' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="font-mono tabular-nums">
                Streak {streak}
              </span>
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-400 transition-[width] duration-150"
                  style={{width: `${multiplierInfo.progressPct}%`}}
                />
              </div>
              <span className="font-mono tabular-nums text-slate-300">
                {multiplierInfo.next
                  ? `Next: ${multiplierInfo.next}x`
                  : 'Max 5x'}
              </span>
            </div>
          </div>
        )}

        {/* TITLE MENU OVERLAY */}
        {gameState === 'TITLE_MENU' && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-10 flex cursor-default items-center justify-center p-4 sm:p-6"
          >
            <div className="w-full max-w-xl rounded-xl border border-slate-800 bg-[#131C31] p-6 shadow-2xl sm:p-8">
              <div className="flex items-baseline justify-between gap-4">
                <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-50 sm:text-4xl [text-wrap:balance]">
                  Bullseye 60
                </h1>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-400">
                  Best: {bestScores[difficulty].toLocaleString()}
                </span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Pop targets before they vanish across a 60-second round. Hit the
                center ring for bonus bullseye points, keep your streak alive to
                reach a 5x multiplier, and catch drifting golden targets for +3
                extra seconds.
              </p>

              {/* Quick visual legend (unboxed) */}
              <div className="mt-6 grid grid-cols-1 gap-3 border-y border-slate-800 py-4 text-xs text-slate-300 sm:grid-cols-3">
                <div className="flex items-center gap-3">
                  <svg viewBox="0 0 40 40" className="h-8 w-8 shrink-0">
                    <circle cx="20" cy="20" r="18" fill="#EF4444" />
                    <circle cx="20" cy="20" r="12" fill="#F8FAFC" />
                    <circle cx="20" cy="20" r="6" fill="#EF4444" />
                    <circle cx="20" cy="20" r="2.5" fill="#0F172A" />
                  </svg>
                  <div>
                    <div className="font-semibold text-slate-100">
                      Bullseye Target
                    </div>
                    <div className="text-slate-400">100 pts · 150 center</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <svg viewBox="0 0 40 40" className="h-8 w-8 shrink-0">
                    <circle cx="20" cy="20" r="18" fill="#F59E0B" />
                    <circle cx="20" cy="20" r="12" fill="#FEF3C7" />
                    <circle cx="20" cy="20" r="6" fill="#D97706" />
                  </svg>
                  <div>
                    <div className="font-semibold text-amber-300">
                      Golden Bonus
                    </div>
                    <div className="text-slate-400">250 pts · +3s clock</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 font-mono text-xs font-bold text-emerald-400">
                    5x
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100">
                      Combo Streak
                    </div>
                    <div className="text-slate-400">Up to 5x · Miss resets</div>
                  </div>
                </div>
              </div>

              {/* Difficulty Segmented Control */}
              <div className="mt-6">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    Difficulty
                  </span>
                  <span className="text-slate-400">
                    {DIFFICULTIES[difficulty].description}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label="Select difficulty"
                  className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-[#0B1120] p-1 border border-slate-800"
                >
                  {(['casual', 'standard', 'precision'] as Difficulty[]).map(
                    (mode) => {
                      const active = difficulty === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setDifficulty(mode)}
                          className={`cursor-pointer rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400 ${
                            active
                              ? 'bg-slate-800 text-amber-300 shadow-sm'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {DIFFICULTIES[mode].label}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              <div className="mt-7 flex items-center justify-between gap-4">
                <div className="text-xs text-slate-400 font-mono tabular-nums">
                  {bestAccuracy > 0
                    ? `Peak Accuracy: ${bestAccuracy}%`
                    : '60s · Mouse or Touch'}
                </div>

                <button
                  type="button"
                  onClick={startRound}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Start Round</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PAUSED OVERLAY */}
        {gameState === 'PAUSED' && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-10 flex cursor-default items-center justify-center bg-[#0B1120]/80 backdrop-blur-xs p-4"
          >
            <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-[#131C31] p-6 text-center shadow-2xl">
              <h2 className="font-display text-2xl font-bold text-slate-50">
                Round Paused
              </h2>
              <p className="mt-2 font-mono text-sm tabular-nums text-slate-400">
                {timeSeconds}s remaining · {score.toLocaleString()} pts
              </p>

              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={togglePause}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </button>

                <button
                  type="button"
                  onClick={startRound}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Restart Round</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    targetsRef.current = [];
                    setTargets([]);
                    gameStateRef.current = 'TITLE_MENU';
                    setGameState('TITLE_MENU');
                  }}
                  className="w-full cursor-pointer rounded-lg px-5 py-2 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200 whitespace-nowrap"
                >
                  Back to Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* END-OF-ROUND SUMMARY OVERLAY */}
        {gameState === 'ROUND_SUMMARY' && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-10 flex cursor-default items-center justify-center bg-[#0B1120]/85 backdrop-blur-xs p-4 sm:p-6"
          >
            <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-[#131C31] p-6 shadow-2xl sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-medium text-slate-400">
                    {DIFFICULTIES[difficulty].label} Mode · Round Complete
                  </span>
                  <h2 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-slate-50 sm:text-4xl">
                    {summary.score.toLocaleString()} pts
                  </h2>
                </div>

                {summary.isNewBest ? (
                  <span className="font-mono text-xs font-bold text-amber-300 whitespace-nowrap">
                    New Best Score
                  </span>
                ) : (
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-400 whitespace-nowrap">
                    Best: {bestScores[difficulty].toLocaleString()}
                  </span>
                )}
              </div>

              {/* Clean Metric Grid (No nested cards, hairline dividers only) */}
              <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-slate-800 py-5 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-slate-400">Accuracy</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-400">
                    {summaryAccuracy}%
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400">Targets Popped</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-100">
                    {summary.hits}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400">Bullseyes</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-100">
                    {summary.bullseyes}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400">Best Streak</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-100">
                    {summary.maxStreak}{' '}
                    <span className="text-sm font-normal text-slate-400">
                      ({summary.maxMultiplier}x)
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400">Golden Bonus</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-amber-300">
                    +{summary.bonusSecondsEarned}s{' '}
                    <span className="text-sm font-normal text-slate-400">
                      ({summary.goldenHits})
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400">Avg Reaction</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-100">
                    {summaryAvgReaction > 0 ? `${summaryAvgReaction}ms` : '—'}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    gameStateRef.current = 'TITLE_MENU';
                    setGameState('TITLE_MENU');
                  }}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  Change Mode
                </button>

                <button
                  type="button"
                  onClick={startRound}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Play Again</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
