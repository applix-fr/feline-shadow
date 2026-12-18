import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { LEVELS } from './game/levels';
import { loadSaveData, persistSaveData, recordLevelCompletion } from './game/storage';
import { GameScreenState, HudSnapshot, SaveData } from './game/types';

interface CompletionStats {
  levelId: number;
  elapsed: number;
  score: number;
  alertsTriggered: number;
  distractionsMade: number;
  softLandings: number;
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => {
    const loaded = loadSaveData();
    soundEngine.setMuted(loaded.muted);
    return loaded;
  });
  const [selectedLevelId, setSelectedLevelId] = useState<number>(1);
  const [screen, setScreen] = useState<GameScreenState>('TITLE_MENU');
  const [completion, setCompletion] = useState<CompletionStats | null>(null);
  const [gameOverReason, setGameOverReason] = useState<string>('Repéré sur les toits');

  const [hud, setHud] = useState<HudSnapshot>({
    levelId: 1,
    levelName: LEVELS[0].name,
    elapsed: 0,
    lives: 3,
    maxLives: 3,
    nightVision: false,
    nightVisionEnergy: 100,
    meowCooldown: 0,
    inShadow: false,
    crouching: false,
    alertsTriggered: 0,
    distractionsMade: 0,
    maxGuardAlert: 0,
    contextHint: null,
    softLandings: 0,
  });

  const handlePauseToggle = useCallback(() => {
    setScreen((prev) => {
      if (prev === 'PLAYING') {
        engineRef.current?.setScreenState('PAUSED');
        return 'PAUSED';
      }
      if (prev === 'PAUSED') {
        engineRef.current?.setScreenState('PLAYING');
        return 'PLAYING';
      }
      return prev;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const engine = new GameEngine(canvas, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onLevelComplete: (stats) => {
        setCompletion(stats);
        setScreen('LEVEL_COMPLETE');
        setSaveData((prev) =>
          recordLevelCompletion(
            prev,
            stats.levelId,
            stats.elapsed,
            stats.score,
            stats.alertsTriggered
          )
        );
      },
      onGameOver: (reason) => {
        setGameOverReason(reason);
        setScreen('GAME_OVER');
      },
      onPauseRequested: handlePauseToggle,
    });

    const syncSize = () => {
      if (!container) return;
      engine.setViewportSize(
        container.clientWidth,
        container.clientHeight,
        window.devicePixelRatio || 1
      );
    };

    syncSize();
    engineRef.current = engine;
    engine.startLoop();

    const observer = new ResizeObserver(syncSize);
    observer.observe(container);
    window.addEventListener('resize', syncSize);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncSize);
      engine.destroy();
      engineRef.current = null;
    };
  }, [handlePauseToggle]);

  const startDistrict = useCallback((levelId: number) => {
    setSelectedLevelId(levelId);
    setCompletion(null);
    setScreen('PLAYING');
    engineRef.current?.startLevel(levelId);
  }, []);

  const returnToTitle = useCallback(() => {
    setScreen('TITLE_MENU');
    engineRef.current?.setScreenState('TITLE_MENU');
  }, []);

  const toggleMute = useCallback(() => {
    setSaveData((prev) => {
      const nextMuted = !prev.muted;
      soundEngine.setMuted(nextMuted);
      const next = { ...prev, muted: nextMuted };
      persistSaveData(next);
      return next;
    });
  }, []);

  // Enter / Space shortcut to start from Title Menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screen === 'TITLE_MENU' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startDistrict(selectedLevelId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, selectedLevelId, startDistrict]);

  const stealthStatus =
    hud.maxGuardAlert >= 0.75
      ? { label: 'ALERTE', colorClass: 'text-red-400' }
      : hud.inShadow && hud.crouching
        ? { label: 'OMBRE', colorClass: 'text-emerald-400' }
        : hud.maxGuardAlert > 0.2
          ? { label: 'SUSPECT', colorClass: 'text-amber-400' }
          : { label: 'FURTIF', colorClass: 'text-[#f4f1ea]' };

  const currentLevel = LEVELS.find((l) => l.id === selectedLevelId) ?? LEVELS[0];

  return (
    <div
      ref={containerRef}
      className="relative h-screen w-screen overflow-hidden bg-[#0a0a0e] text-[#f4f1ea]"
    >
      {/* Isolated 60fps Vector Simulation Canvas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label="Aire de jeu Ombre Féline"
      />

      {/* TITLE SCREEN OVERLAY */}
      {screen === 'TITLE_MENU' && (
        <div className="absolute inset-0 flex flex-col justify-between p-6 md:p-12 pointer-events-none">
          {/* Top-right mute affordance */}
          <div className="flex justify-end pointer-events-auto">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={saveData.muted ? 'Activer le son' : 'Couper le son'}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-500/25 bg-[#0a0a0e]/75 text-[#f4f1ea] transition-colors hover:border-amber-400 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {saveData.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>

          {/* Left Hero Lockup & District Selector over calm twilight sky */}
          <div className="my-auto max-w-xl pointer-events-auto">
            {/* Bespoke SVG Title Lockup */}
            <svg
              viewBox="0 0 460 112"
              className="w-full max-w-[440px] mb-3"
              role="img"
              aria-label="Ombre Féline"
            >
              {/* Perched cat silhouette emblem integrated into title */}
              <path
                d="M28 84 C20 84 14 78 16 68 C17 61 23 56 26 48 L22 33 L31 41 L39 40 L46 31 L48 45 C54 50 56 60 52 70 C58 73 66 70 72 62 C74 59 78 62 75 67 C68 78 56 84 44 84 Z"
                fill="#09090d"
                stroke="#f59e0b"
                strokeWidth="1.5"
              />
              <ellipse cx="34" cy="49" rx="2.6" ry="1.6" fill="#fbbf24" />
              <ellipse cx="43" cy="49" rx="2.6" ry="1.6" fill="#fbbf24" />
              <text
                x="92"
                y="62"
                fill="#f4f1ea"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="58"
                letterSpacing="3"
              >
                OMBRE FÉLINE
              </text>
              <line x1="94" y1="76" x2="390" y2="76" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="1.5" />
              <text
                x="94"
                y="98"
                fill="#f59e0b"
                fontFamily="DM Sans, sans-serif"
                fontWeight="500"
                fontSize="14"
                letterSpacing="0.5"
              >
                Parkour nocturne et furtivité sur les toits
              </text>
            </svg>

            {/* District Selector */}
            <div className="mt-6 space-y-2">
              {LEVELS.map((lvl) => {
                const unlocked = lvl.id <= saveData.unlockedLevel;
                const rec = saveData.records[lvl.id];
                const isSelected = selectedLevelId === lvl.id;

                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => setSelectedLevelId(lvl.id)}
                    className={`w-full flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-all duration-150 ${
                      !unlocked
                        ? 'border-white/10 bg-[#0d0c14]/55 text-white/35 cursor-not-allowed'
                        : isSelected
                          ? 'border-amber-400 bg-[#120f1d]/90 text-[#f4f1ea]'
                          : 'border-white/15 bg-[#0d0c14]/75 text-[#f4f1ea]/80 hover:border-amber-400/50 hover:text-[#f4f1ea]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <span className="font-mono-tabular text-amber-400">0{lvl.id}.</span>
                        <span className="truncate">{lvl.name}</span>
                      </div>
                      <p className="text-xs text-[#f4f1ea]/65 truncate mt-0.5">{lvl.subtitle}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs font-mono-tabular text-[#f4f1ea]/70">
                      {!unlocked ? (
                        <span>Verrouillé</span>
                      ) : rec?.bestTime != null ? (
                        <span>
                          {formatTime(rec.bestTime)}
                          {rec.ghost ? ' · Fantôme' : ''}
                        </span>
                      ) : (
                        <span>Par {lvl.parTime}s</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Primary Start CTA */}
            <div className="mt-6 flex items-center gap-4">
              <button
                type="button"
                onClick={() => startDistrict(selectedLevelId)}
                className="inline-flex items-center gap-2.5 rounded-lg bg-amber-500 px-6 py-3 text-base font-bold text-[#0a0a0e] transition-transform duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Commencer · {currentLevel.name}</span>
              </button>
            </div>
          </div>

          {/* Single Flat Control-Hint Line */}
          <div className="text-xs text-[#f4f1ea]/75 tracking-wide">
            A / D Déplacer · Espace / W Sauter &amp; Bond mural · S / Shift Amortir &amp; Furtif · E Miauler / Pousser · V Vision nocturne · Échap Pause
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD (Low-occlusion, pointer-events-none wrapper) */}
      {screen === 'PLAYING' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 md:p-6">
          {/* Top Perimeter Clusters */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-left Status Cluster */}
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-amber-500/20 bg-[#0a0a0e]/80 px-4 py-2.5 text-sm">
              {/* Feline Lives */}
              <div className="flex items-center gap-1.5" aria-label={`Vies : ${hud.lives} sur ${hud.maxLives}`}>
                {Array.from({ length: hud.maxLives }).map((_, idx) => (
                  <svg
                    key={idx}
                    viewBox="0 0 20 20"
                    className={`h-4 w-4 transition-opacity ${
                      idx < hud.lives ? 'opacity-100' : 'opacity-25'
                    }`}
                  >
                    <path
                      d="M3 16 L4 7 L7 10 L13 10 L16 7 L17 16 C14 18 6 18 3 16 Z"
                      fill={idx < hud.lives ? '#f59e0b' : '#52525b'}
                    />
                  </svg>
                ))}
              </div>

              <span className="text-white/20" aria-hidden="true">/</span>

              {/* Timer */}
              <span className="font-mono-tabular text-sm font-medium text-[#f4f1ea]">
                {formatTime(hud.elapsed)}
              </span>

              <span className="text-white/20" aria-hidden="true">/</span>

              {/* Stealth State (text + icon, never hue-only) */}
              <div className={`flex items-center gap-1.5 text-xs font-semibold tracking-wide ${stealthStatus.colorClass}`}>
                <Eye className="h-3.5 w-3.5" />
                <span>{stealthStatus.label}</span>
              </div>

              <span className="text-white/20" aria-hidden="true">/</span>

              {/* Night Vision Energy */}
              <div className="flex items-center gap-2 text-xs">
                <span className={hud.nightVision ? 'text-emerald-300 font-semibold' : 'text-[#f4f1ea]/75'}>
                  Vision [V]
                </span>
                <div className="h-1.5 w-14 overflow-hidden rounded-sm bg-white/15">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.nightVision ? 'bg-emerald-400' : 'bg-amber-400/80'
                    }`}
                    style={{ width: `${hud.nightVisionEnergy}%` }}
                  />
                </div>
              </div>

              <span className="text-white/20 hidden sm:inline" aria-hidden="true">/</span>

              {/* Meow readiness */}
              <span
                className={`hidden sm:inline text-xs font-mono-tabular ${
                  hud.meowCooldown <= 0 ? 'text-amber-300' : 'text-white/40'
                }`}
              >
                {hud.meowCooldown <= 0 ? 'Miaou [E] Prêt' : `Miaou ${hud.meowCooldown.toFixed(1)}s`}
              </span>
            </div>

            {/* Top-right Action Buttons */}
            <div className="pointer-events-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleNightVision()}
                aria-label="Activer ou désactiver la vision nocturne"
                className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  hud.nightVision
                    ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                    : 'border-amber-500/25 bg-[#0a0a0e]/80 text-[#f4f1ea] hover:border-amber-400'
                }`}
              >
                <Eye className="h-4 w-4" />
                <span className="hidden sm:inline">Vision</span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={saveData.muted ? 'Activer le son' : 'Couper le son'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/25 bg-[#0a0a0e]/80 text-[#f4f1ea] transition-colors hover:border-amber-400"
              >
                {saveData.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={handlePauseToggle}
                aria-label="Mettre en pause"
                className="flex h-10 items-center gap-1.5 rounded-lg border border-amber-500/25 bg-[#0a0a0e]/80 px-3 text-xs font-semibold text-[#f4f1ea] transition-colors hover:border-amber-400"
              >
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </button>
            </div>
          </div>

          {/* Bottom Context Prompt & Mobile Touch Controls */}
          <div className="flex items-end justify-between gap-4">
            {/* Mobile Left D-Pad (shown on small screens) */}
            <div className="pointer-events-auto flex md:hidden items-center gap-2">
              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchControl('left', true)}
                onPointerUp={() => engineRef.current?.setTouchControl('left', false)}
                onPointerLeave={() => engineRef.current?.setTouchControl('left', false)}
                className="h-12 w-12 rounded-lg border border-amber-500/30 bg-[#0a0a0e]/80 text-base font-bold"
              >
                ←
              </button>
              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchControl('right', true)}
                onPointerUp={() => engineRef.current?.setTouchControl('right', false)}
                onPointerLeave={() => engineRef.current?.setTouchControl('right', false)}
                className="h-12 w-12 rounded-lg border border-amber-500/30 bg-[#0a0a0e]/80 text-base font-bold"
              >
                →
              </button>
              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchControl('crouch', true)}
                onPointerUp={() => engineRef.current?.setTouchControl('crouch', false)}
                onPointerLeave={() => engineRef.current?.setTouchControl('crouch', false)}
                className="h-12 px-3 rounded-lg border border-amber-500/30 bg-[#0a0a0e]/80 text-xs font-semibold"
              >
                Tapir
              </button>
            </div>

            {/* Contextual World Action Hint */}
            <div className="mx-auto">
              {hud.contextHint && (
                <div className="rounded-lg border border-amber-400/50 bg-[#0a0a0e]/85 px-4 py-1.5 text-xs font-semibold text-amber-300">
                  {hud.contextHint}
                </div>
              )}
            </div>

            {/* Mobile Right Action Pads */}
            <div className="pointer-events-auto flex md:hidden items-center gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.triggerAction()}
                className="h-12 px-3 rounded-lg border border-amber-500/30 bg-[#0a0a0e]/80 text-xs font-semibold text-amber-300"
              >
                Miaou/Pousser
              </button>
              <button
                type="button"
                onPointerDown={() => engineRef.current?.setTouchControl('jump', true)}
                onPointerUp={() => engineRef.current?.setTouchControl('jump', false)}
                onPointerLeave={() => engineRef.current?.setTouchControl('jump', false)}
                className="h-12 px-4 rounded-lg bg-amber-500 text-xs font-bold text-[#0a0a0e]"
              >
                Saut
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {screen === 'PAUSED' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-sm rounded-xl border border-amber-500/30 bg-[#0d0c14] p-6">
            <h2 className="font-display text-3xl font-bold tracking-wide text-[#f4f1ea]">
              Pause
            </h2>
            <p className="mt-1 text-sm text-[#f4f1ea]/65">
              Quartier 0{hud.levelId} · {hud.levelName}
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handlePauseToggle}
                className="flex h-11 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0a0a0e] hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Reprendre</span>
              </button>
              <button
                type="button"
                onClick={() => startDistrict(hud.levelId)}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-sm font-medium text-[#f4f1ea] hover:border-amber-400/50"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Recommencer le quartier</span>
              </button>
              <button
                type="button"
                onClick={returnToTitle}
                className="flex h-11 items-center justify-center rounded-lg border border-white/10 px-4 text-sm font-medium text-[#f4f1ea]/75 hover:text-[#f4f1ea]"
              >
                Menu principal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEVEL COMPLETE MODAL */}
      {screen === 'LEVEL_COMPLETE' && completion && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/35 bg-[#0d0c14] p-7">
            <p className="text-xs font-semibold tracking-wide text-amber-400">
              Quartier 0{completion.levelId} terminé
            </p>
            <h2 className="mt-1 font-display text-4xl font-bold tracking-wide text-[#f4f1ea]">
              {completion.alertsTriggered === 0 ? 'Ombre Parfaite' : 'Évasion Réussie'}
            </h2>

            <div className="mt-5 grid grid-cols-2 gap-3 border-y border-white/10 py-4 text-sm">
              <div>
                <div className="text-xs text-[#f4f1ea]/60">Chrono</div>
                <div className="font-mono-tabular text-lg font-bold text-[#f4f1ea]">
                  {formatTime(completion.elapsed)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#f4f1ea]/60">Score</div>
                <div className="font-mono-tabular text-lg font-bold text-amber-400">
                  {completion.score}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#f4f1ea]/60">Alertes déclenchées</div>
                <div className="font-mono-tabular text-base font-semibold">
                  {completion.alertsTriggered}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#f4f1ea]/60">Distractions · Réceptions</div>
                <div className="font-mono-tabular text-base font-semibold">
                  {completion.distractionsMade} · {completion.softLandings}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              {completion.levelId < LEVELS.length ? (
                <button
                  type="button"
                  onClick={() => startDistrict(completion.levelId + 1)}
                  className="flex h-11 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0a0a0e] hover:bg-amber-400"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Quartier suivant</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startDistrict(1)}
                  className="flex h-11 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0a0a0e] hover:bg-amber-400"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Rejouer depuis le début</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => startDistrict(completion.levelId)}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-sm font-medium text-[#f4f1ea] hover:border-amber-400/50"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Améliorer mon chrono</span>
              </button>
              <button
                type="button"
                onClick={returnToTitle}
                className="flex h-11 items-center justify-center rounded-lg border border-white/10 px-4 text-sm font-medium text-[#f4f1ea]/75 hover:text-[#f4f1ea]"
              >
                Menu principal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {screen === 'GAME_OVER' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl border border-red-500/35 bg-[#0d0c14] p-6">
            <p className="text-xs font-semibold text-red-400">Fin de course</p>
            <h2 className="mt-1 font-display text-4xl font-bold tracking-wide text-[#f4f1ea]">
              L&apos;ombre s&apos;est dissipée
            </h2>
            <p className="mt-2 text-sm text-[#f4f1ea]/70">{gameOverReason}</p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => startDistrict(hud.levelId)}
                className="flex h-11 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0a0a0e] hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Recommencer</span>
              </button>
              <button
                type="button"
                onClick={returnToTitle}
                className="flex h-11 items-center justify-center rounded-lg border border-white/10 px-4 text-sm font-medium text-[#f4f1ea]/75 hover:text-[#f4f1ea]"
              >
                Menu principal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
