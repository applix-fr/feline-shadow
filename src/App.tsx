import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  Infinity as InfinityIcon,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SettingsModal } from './components/SettingsModal';
import { soundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { LEVELS } from './game/levels';
import {
  DEFAULT_GAMEPAD_SETTINGS,
  DISCONNECTED_GAMEPAD_INFO,
  formatGamepadButton,
  resolveGamepadBrand,
} from './game/gamepad';
import {
  DEFAULT_SETTINGS,
  loadSaveData,
  persistSaveData,
  PRESET_AZERTY,
  recordInfiniteRun,
  recordLevelCompletion,
} from './game/storage';
import {
  GameMode,
  GamepadConnectionInfo,
  GameScreenState,
  GameSettings,
  HudSnapshot,
  InputDevice,
  SaveData,
} from './game/types';

interface CompletionStats {
  levelId: number;
  elapsed: number;
  score: number;
  alertsTriggered: number;
  distractionsMade: number;
  softLandings: number;
  collectiblesFound: number;
}

interface GameOverInfo {
  reason: string;
  mode: GameMode;
  distanceMeters: number;
  blocksCleared: number;
  collectiblesFound: number;
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function envLabel(env: 'rooftop' | 'underground' | 'mixed'): string {
  if (env === 'underground') return 'Sous-sol';
  if (env === 'mixed') return 'Toits & Caves';
  return 'Toits';
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => {
    const loaded = loadSaveData();
    soundEngine.setMuted(loaded.muted);
    soundEngine.setVolume(loaded.settings.masterVolume);
    return loaded;
  });
  const [menuTab, setMenuTab] = useState<GameMode>('CAMPAIGN');
  const [selectedLevelId, setSelectedLevelId] = useState<number>(1);
  const [screen, setScreen] = useState<GameScreenState>('TITLE_MENU');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gamepadInfo, setGamepadInfo] = useState<GamepadConnectionInfo>(
    DISCONNECTED_GAMEPAD_INFO
  );
  const [lastInputDevice, setLastInputDevice] = useState<InputDevice>('keyboard');
  const [isTouchCapable, setIsTouchCapable] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    return coarse || window.innerWidth < 768 || navigator.maxTouchPoints > 0;
  });
  const confirmRef = useRef<() => void>(() => {});
  const [completion, setCompletion] = useState<CompletionStats | null>(null);
  const [gameOverInfo, setGameOverInfo] = useState<GameOverInfo>({
    reason: 'Repéré sur les toits',
    mode: 'CAMPAIGN',
    distanceMeters: 0,
    blocksCleared: 0,
    collectiblesFound: 0,
  });

  const [hud, setHud] = useState<HudSnapshot>({
    mode: 'CAMPAIGN',
    levelId: 1,
    levelName: LEVELS[0].name,
    elapsed: 0,
    lives: 3,
    maxLives: 3,
    nightVision: false,
    nightVisionEnergy: 100,
    meowCooldown: 0,
    inShadow: false,
    inUnderground: false,
    crouching: false,
    alertsTriggered: 0,
    distractionsMade: 0,
    collectiblesFound: 0,
    maxGuardAlert: 0,
    contextHint: null,
    softLandings: 0,
    distanceMeters: 0,
    blocksCleared: 0,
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
      onGameOver: (info) => {
        setGameOverInfo(info);
        setScreen('GAME_OVER');
        if (info.mode === 'INFINITE') {
          setSaveData((prev) =>
            recordInfiniteRun(prev, info.distanceMeters, info.blocksCleared)
          );
        }
      },
      onPauseRequested: handlePauseToggle,
      onGamepadChange: (info) => setGamepadInfo(info),
      onInputDeviceChange: (device) => setLastInputDevice(device),
      onConfirmRequested: () => confirmRef.current(),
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
    engine.updateSettings(saveData.settings);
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

  // Keep engine & Web Audio synced whenever settings change
  useEffect(() => {
    soundEngine.setVolume(saveData.settings.masterVolume);
    engineRef.current?.updateSettings(saveData.settings);
  }, [saveData.settings]);

  // Track responsive viewport / coarse pointer availability for Auto touch mode
  useEffect(() => {
    const checkTouch = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      setIsTouchCapable(coarse || window.innerWidth < 768 || navigator.maxTouchPoints > 0);
    };
    checkTouch();
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', checkTouch);
    window.addEventListener('resize', checkTouch);
    return () => {
      mq?.removeEventListener?.('change', checkTouch);
      window.removeEventListener('resize', checkTouch);
    };
  }, []);

  const startDistrict = useCallback((levelId: number) => {
    setSelectedLevelId(levelId);
    setCompletion(null);
    setSettingsOpen(false);
    setScreen('PLAYING');
    engineRef.current?.startLevel(levelId);
  }, []);

  const startInfinite = useCallback(() => {
    setCompletion(null);
    setSettingsOpen(false);
    setScreen('PLAYING');
    engineRef.current?.startInfiniteMode();
  }, []);

  const returnToTitle = useCallback(() => {
    setSettingsOpen(false);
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

  const updateSettings = useCallback(
    (updater: (prev: GameSettings) => GameSettings) => {
      setSaveData((prev) => {
        const nextSettings = updater(prev.settings);
        const next = { ...prev, settings: nextSettings };
        persistSaveData(next);
        return next;
      });
    },
    []
  );

  const resetSettings = useCallback(() => {
    setSaveData((prev) => {
      const next: SaveData = {
        ...prev,
        muted: false,
        settings: {
          ...DEFAULT_SETTINGS,
          keyBindings: { ...PRESET_AZERTY },
          gamepad: {
            ...DEFAULT_GAMEPAD_SETTINGS,
            bindings: { ...DEFAULT_GAMEPAD_SETTINGS.bindings },
          },
        },
      };
      soundEngine.setMuted(false);
      soundEngine.setVolume(next.settings.masterVolume);
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleRebindingChange = useCallback((active: boolean) => {
    engineRef.current?.setRebinding(active);
  }, []);

  const handleGamepadRebindingChange = useCallback((active: boolean) => {
    engineRef.current?.setGamepadRebinding(active);
  }, []);

  const handleTestRumble = useCallback(() => {
    engineRef.current?.testGamepadRumble();
  }, []);

  const handleScanGamepad = useCallback(() => {
    if (engineRef.current) {
      setGamepadInfo(engineRef.current.scanGamepad());
    }
  }, []);

  // Keep gamepad confirm handler synchronized with latest menu state without recreating engine
  useEffect(() => {
    confirmRef.current = () => {
      if (settingsOpen || screen !== 'TITLE_MENU') return;
      if (menuTab === 'INFINITE') {
        startInfinite();
      } else {
        startDistrict(selectedLevelId);
      }
    };
  }, [settingsOpen, screen, menuTab, selectedLevelId, startInfinite, startDistrict]);

  // Enter / Space shortcut to start from Title Menu (disabled while Settings modal is open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      if (screen === 'TITLE_MENU' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        if (menuTab === 'INFINITE') {
          startInfinite();
        } else {
          startDistrict(selectedLevelId);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, settingsOpen, menuTab, selectedLevelId, startDistrict, startInfinite]);

  const stealthStatus =
    hud.maxGuardAlert >= 0.75
      ? { label: 'ALERTE', colorClass: 'text-red-400' }
      : hud.inShadow && hud.crouching
        ? { label: 'OMBRE', colorClass: 'text-emerald-400' }
        : hud.maxGuardAlert > 0.2
          ? { label: 'SUSPECT', colorClass: 'text-amber-400' }
          : hud.inUnderground
            ? { label: 'SOUS-SOL', colorClass: 'text-amber-300' }
            : { label: 'FURTIF', colorClass: 'text-[#f4f1ea]' };

  const currentLevel = LEVELS.find((l) => l.id === selectedLevelId) ?? LEVELS[0];
  const { settings } = saveData;
  const kb = settings.keyBindings;
  const gp = settings.gamepad;
  const gpBrand = resolveGamepadBrand(gp, gamepadInfo.brand);
  const usingGamepad = gp.enabled && gamepadInfo.connected;
  const showGamepadLabels = usingGamepad && lastInputDevice === 'gamepad';
  const hideTouchForGamepad = usingGamepad && gp.autoHideTouch;
  const showTouchOverlay =
    settings.touchControls === 'always' ||
    (settings.touchControls === 'auto' && isTouchCapable && !hideTouchForGamepad);

  const labelJump = showGamepadLabels ? formatGamepadButton(gp.bindings.jump, gpBrand) : kb.jump.label;
  const labelCrouch = showGamepadLabels ? formatGamepadButton(gp.bindings.crouch, gpBrand) : kb.crouch.label;
  const labelAction = showGamepadLabels ? formatGamepadButton(gp.bindings.action, gpBrand) : kb.action.label;
  const labelVision = showGamepadLabels ? formatGamepadButton(gp.bindings.nightVision, gpBrand) : kb.nightVision.label;
  const labelPause = showGamepadLabels ? formatGamepadButton(gp.bindings.pause, gpBrand) : kb.pause.label;

  const touchSquareClass =
    settings.touchSize === 'compact'
      ? 'h-12 w-12 text-base'
      : settings.touchSize === 'large'
        ? 'h-16 w-16 text-xl'
        : 'h-14 w-14 text-lg';
  const touchWideClass =
    settings.touchSize === 'compact'
      ? 'h-12 px-3 text-xs'
      : settings.touchSize === 'large'
        ? 'h-16 px-5 text-sm'
        : 'h-14 px-4 text-xs';

  const makeTouchHoldHandlers = (control: 'left' | 'right' | 'crouch' | 'jump') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      engineRef.current?.setTouchControl(control, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      engineRef.current?.setTouchControl(control, false);
    },
    onPointerCancel: () => {
      engineRef.current?.setTouchControl(control, false);
    },
    onLostPointerCapture: () => {
      engineRef.current?.setTouchControl(control, false);
    },
  });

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
        <div className="absolute inset-0 flex flex-col justify-between p-5 md:p-10 pointer-events-none">
          {/* Top-right Settings & Mute affordances */}
          <div className="flex justify-end gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Ouvrir les paramètres"
              className="flex h-11 items-center gap-2 rounded-lg border border-amber-500/25 bg-[#0a0a0e]/75 px-3.5 text-xs font-semibold text-[#f4f1ea] transition-colors hover:border-amber-400 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Paramètres</span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={saveData.muted ? 'Activer le son' : 'Couper le son'}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-500/25 bg-[#0a0a0e]/75 text-[#f4f1ea] transition-colors hover:border-amber-400 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {saveData.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>

          {/* Left Hero Lockup & District / Infinite Mode Selector */}
          <div className="my-auto max-w-xl pointer-events-auto">
            <svg
              viewBox="0 0 460 106"
              className="w-full max-w-[420px] mb-2"
              role="img"
              aria-label="Ombre Féline"
            >
              <path
                d="M28 80 C20 80 14 74 16 64 C17 57 23 52 26 44 L22 29 L31 37 L39 36 L46 27 L48 41 C54 46 56 56 52 66 C58 69 66 66 72 58 C74 55 78 58 75 63 C68 74 56 80 44 80 Z"
                fill="#09090d"
                stroke="#f59e0b"
                strokeWidth="1.5"
              />
              <ellipse cx="34" cy="45" rx="2.6" ry="1.6" fill="#fbbf24" />
              <ellipse cx="43" cy="45" rx="2.6" ry="1.6" fill="#fbbf24" />
              <text
                x="92"
                y="58"
                fill="#f4f1ea"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="56"
                letterSpacing="3"
              >
                OMBRE FÉLINE
              </text>
              <line x1="94" y1="71" x2="395" y2="71" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="1.5" />
              <text
                x="94"
                y="92"
                fill="#f59e0b"
                fontFamily="DM Sans, sans-serif"
                fontWeight="500"
                fontSize="14"
                letterSpacing="0.4"
              >
                Toits crépusculaires, souterrains et parkour infini
              </text>
            </svg>

            {/* Mode Switcher */}
            <div className="mt-4 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0d0c14]/85 p-1">
              <button
                type="button"
                onClick={() => setMenuTab('CAMPAIGN')}
                className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  menuTab === 'CAMPAIGN'
                    ? 'bg-amber-500 text-[#0a0a0e]'
                    : 'text-[#f4f1ea]/75 hover:text-[#f4f1ea]'
                }`}
              >
                10 Parcours
              </button>
              <button
                type="button"
                onClick={() => setMenuTab('INFINITE')}
                className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  menuTab === 'INFINITE'
                    ? 'bg-amber-500 text-[#0a0a0e]'
                    : 'text-[#f4f1ea]/75 hover:text-[#f4f1ea]'
                }`}
              >
                <InfinityIcon className="h-3.5 w-3.5" />
                <span>Mode Infini</span>
              </button>
            </div>

            {menuTab === 'CAMPAIGN' ? (
              <>
                {/* Scrollable 10-District Selector */}
                <div className="mt-3 max-h-[268px] overflow-y-auto pr-1 space-y-1.5">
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
                        className={`w-full flex items-center justify-between gap-4 rounded-lg border px-3.5 py-2.5 text-left transition-all duration-150 ${
                          !unlocked
                            ? 'border-white/10 bg-[#0d0c14]/55 text-white/35 cursor-not-allowed'
                            : isSelected
                              ? 'border-amber-400 bg-[#120f1d]/90 text-[#f4f1ea]'
                              : 'border-white/15 bg-[#0d0c14]/75 text-[#f4f1ea]/80 hover:border-amber-400/50 hover:text-[#f4f1ea]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <span className="font-mono-tabular text-amber-400">
                              {String(lvl.id).padStart(2, '0')}.
                            </span>
                            <span className="truncate">{lvl.name}</span>
                          </div>
                          <p className="text-xs text-[#f4f1ea]/65 truncate mt-0.5">
                            {envLabel(lvl.environment)} · {lvl.subtitle}
                          </p>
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

                <div className="mt-5 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => startDistrict(selectedLevelId)}
                    className="inline-flex items-center gap-2.5 rounded-lg bg-amber-500 px-6 py-3 text-base font-bold text-[#0a0a0e] transition-transform duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Commencer · {currentLevel.name}</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-4 rounded-xl border border-amber-500/25 bg-[#0d0c14]/85 p-5">
                <h2 className="font-display text-2xl font-bold tracking-wide text-[#f4f1ea]">
                  Course Infinie · Toits &amp; Souterrains
                </h2>
                <p className="mt-1.5 text-sm text-[#f4f1ea]/75 leading-relaxed">
                  Enchaînez des blocs générés sans fin alternant toits crépusculaires, conduits étroits en sous-sol, lasers et patrouilles à difficulté croissante.
                </p>

                <div className="mt-4 flex items-center gap-6 border-t border-white/10 pt-3 text-xs font-mono-tabular text-[#f4f1ea]/75">
                  <span>Record distance : {saveData.bestInfiniteMeters} m</span>
                  <span aria-hidden="true">·</span>
                  <span>Blocs : {saveData.bestInfiniteBlocks}</span>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={startInfinite}
                    className="inline-flex items-center gap-2.5 rounded-lg bg-amber-500 px-6 py-3 text-base font-bold text-[#0a0a0e] transition-transform duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                  >
                    <InfinityIcon className="h-4 w-4" />
                    <span>Lancer la Course Infinie</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Single Flat Control-Hint Line */}
          <div className="text-xs text-[#f4f1ea]/75 tracking-wide">
            {usingGamepad ? `Manette détectée (${gamepadInfo.name}) · ` : ''}
            {showTouchOverlay
              ? 'Tactile activé (multi-touch) · '
              : ''}
            {showGamepadLabels
              ? `Stick / D-Pad Déplacer · ${labelJump} Saut & Bond mural · ${labelCrouch} Conduits & Amorti · ${labelAction} Miauler / Pousser · ${labelVision} Vision · ${labelPause} Pause`
              : `${kb.left.label} / ${kb.right.label} Déplacer · ${kb.jump.label} Saut & Bond mural · ${kb.crouch.label} Conduits & Amorti · ${kb.action.label} Miauler / Pousser · ${kb.nightVision.label} Vision · ${kb.pause.label} Pause`}
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD (Low-occlusion, pointer-events-none wrapper) */}
      {screen === 'PLAYING' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 md:p-6">
          <div className="flex items-start justify-between gap-4">
            {/* Top-left Status Cluster */}
            <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-amber-500/20 bg-[#0a0a0e]/85 px-4 py-2.5 text-sm">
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

              {/* Timer or Distance */}
              {hud.mode === 'INFINITE' ? (
                <span className="font-mono-tabular text-sm font-semibold text-amber-300">
                  {hud.distanceMeters} m · {hud.blocksCleared} blocs
                </span>
              ) : (
                <span className="font-mono-tabular text-sm font-medium text-[#f4f1ea]">
                  {formatTime(hud.elapsed)}
                </span>
              )}

              <span className="text-white/20" aria-hidden="true">/</span>

              {/* Stealth State */}
              <div className={`flex items-center gap-1.5 text-xs font-semibold tracking-wide ${stealthStatus.colorClass}`}>
                <Eye className="h-3.5 w-3.5" />
                <span>{stealthStatus.label}</span>
              </div>

              <span className="text-white/20" aria-hidden="true">/</span>

              {/* Night Vision Energy */}
              <div className="flex items-center gap-2 text-xs">
                <span className={hud.nightVision ? 'text-emerald-300 font-semibold' : 'text-[#f4f1ea]/75'}>
                  Vision [{labelVision}]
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

              {/* Meow & Collectibles */}
              <span
                className={`hidden sm:inline text-xs font-mono-tabular ${
                  hud.meowCooldown <= 0 ? 'text-amber-300' : 'text-white/40'
                }`}
              >
                {hud.meowCooldown <= 0
                  ? `Miaou [${labelAction}] Prêt`
                  : `Miaou ${hud.meowCooldown.toFixed(1)}s`}
              </span>

              {hud.collectiblesFound > 0 && (
                <>
                  <span className="text-white/20 hidden md:inline" aria-hidden="true">/</span>
                  <span className="hidden md:inline text-xs font-mono-tabular text-amber-300">
                    Prises : {hud.collectiblesFound}
                  </span>
                </>
              )}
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
                    : 'border-amber-500/25 bg-[#0a0a0e]/85 text-[#f4f1ea] hover:border-amber-400'
                }`}
              >
                <Eye className="h-4 w-4" />
                <span className="hidden sm:inline">Vision</span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={saveData.muted ? 'Activer le son' : 'Couper le son'}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/25 bg-[#0a0a0e]/85 text-[#f4f1ea] transition-colors hover:border-amber-400"
              >
                {saveData.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={handlePauseToggle}
                aria-label="Mettre en pause"
                className="flex h-10 items-center gap-1.5 rounded-lg border border-amber-500/25 bg-[#0a0a0e]/85 px-3 text-xs font-semibold text-[#f4f1ea] transition-colors hover:border-amber-400"
              >
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </button>
            </div>
          </div>

          {/* Bottom Context Prompt & Configurable Multi-Touch Mobile Controls */}
          <div
            className={`flex items-end justify-between gap-3 ${
              settings.touchLayout === 'lefty' ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            {showTouchOverlay ? (
              <div
                className="touch-pad pointer-events-auto flex items-center gap-2"
                style={{ opacity: settings.touchOpacity }}
              >
                <button
                  type="button"
                  aria-label="Aller à gauche"
                  {...makeTouchHoldHandlers('left')}
                  className={`${touchSquareClass} flex items-center justify-center rounded-xl border border-amber-500/35 bg-[#0a0a0e]/85 font-bold text-[#f4f1ea] active:scale-95 active:border-amber-400`}
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Aller à droite"
                  {...makeTouchHoldHandlers('right')}
                  className={`${touchSquareClass} flex items-center justify-center rounded-xl border border-amber-500/35 bg-[#0a0a0e]/85 font-bold text-[#f4f1ea] active:scale-95 active:border-amber-400`}
                >
                  →
                </button>
                <button
                  type="button"
                  aria-label="Se tapir ou amortir"
                  {...makeTouchHoldHandlers('crouch')}
                  className={`${touchWideClass} flex items-center justify-center rounded-xl border font-semibold transition-colors active:scale-95 ${
                    hud.crouching
                      ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200'
                      : 'border-amber-500/35 bg-[#0a0a0e]/85 text-[#f4f1ea]'
                  }`}
                >
                  Tapir
                </button>
              </div>
            ) : (
              <div />
            )}

            <div className="mx-auto text-center">
              {hud.contextHint && (
                <div className="rounded-lg border border-amber-400/50 bg-[#0a0a0e]/85 px-4 py-1.5 text-xs font-semibold text-amber-300">
                  {hud.contextHint}
                </div>
              )}
            </div>

            {showTouchOverlay ? (
              <div
                className="touch-pad pointer-events-auto flex items-center gap-2"
                style={{ opacity: settings.touchOpacity }}
              >
                <button
                  type="button"
                  aria-label="Miauler ou pousser un objet"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    engineRef.current?.triggerAction();
                  }}
                  className={`${touchWideClass} flex items-center justify-center rounded-xl border font-semibold active:scale-95 ${
                    hud.meowCooldown <= 0
                      ? 'border-amber-500/40 bg-[#0a0a0e]/85 text-amber-300'
                      : 'border-white/15 bg-[#0a0a0e]/70 text-white/45'
                  }`}
                >
                  Miaou / Pousser
                </button>
                <button
                  type="button"
                  aria-label="Sauter ou bond mural"
                  {...makeTouchHoldHandlers('jump')}
                  className={`${touchWideClass} flex items-center justify-center rounded-xl bg-amber-500 font-bold text-[#0a0a0e] active:scale-95 active:bg-amber-400`}
                >
                  Saut
                </button>
              </div>
            ) : (
              <div />
            )}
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
              {hud.mode === 'INFINITE'
                ? `Course Infinie · ${hud.distanceMeters} m`
                : `Parcours ${String(hud.levelId).padStart(2, '0')} · ${hud.levelName}`}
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
                onClick={() => setSettingsOpen(true)}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-sm font-medium text-[#f4f1ea] hover:border-amber-400/50"
              >
                <Settings className="h-4 w-4" />
                <span>Paramètres</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  hud.mode === 'INFINITE' ? startInfinite() : startDistrict(hud.levelId)
                }
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-sm font-medium text-[#f4f1ea] hover:border-amber-400/50"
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

      {/* LEVEL COMPLETE MODAL */}
      {screen === 'LEVEL_COMPLETE' && completion && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/35 bg-[#0d0c14] p-7">
            <p className="text-xs font-semibold tracking-wide text-amber-400">
              Parcours {String(completion.levelId).padStart(2, '0')} terminé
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
                <div className="text-xs text-[#f4f1ea]/60">Alertes · Prises</div>
                <div className="font-mono-tabular text-base font-semibold">
                  {completion.alertsTriggered} · {completion.collectiblesFound}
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
                  <span>Parcours suivant</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startInfinite}
                  className="flex h-11 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-sm font-bold text-[#0a0a0e] hover:bg-amber-400"
                >
                  <InfinityIcon className="h-4 w-4" />
                  <span>Essayer le Mode Infini</span>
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
            <p className="text-xs font-semibold text-red-400">
              {gameOverInfo.mode === 'INFINITE' ? 'Fin de la course infinie' : 'Fin de course'}
            </p>
            <h2 className="mt-1 font-display text-4xl font-bold tracking-wide text-[#f4f1ea]">
              L&apos;ombre s&apos;est dissipée
            </h2>
            <p className="mt-2 text-sm text-[#f4f1ea]/70">{gameOverInfo.reason}</p>

            {gameOverInfo.mode === 'INFINITE' && (
              <div className="mt-4 grid grid-cols-3 gap-2 border-y border-white/10 py-3 text-center">
                <div>
                  <div className="text-[11px] text-[#f4f1ea]/55">Distance</div>
                  <div className="font-mono-tabular text-base font-bold text-amber-400">
                    {gameOverInfo.distanceMeters} m
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#f4f1ea]/55">Blocs</div>
                  <div className="font-mono-tabular text-base font-bold text-[#f4f1ea]">
                    {gameOverInfo.blocksCleared}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#f4f1ea]/55">Prises</div>
                  <div className="font-mono-tabular text-base font-bold text-[#f4f1ea]">
                    {gameOverInfo.collectiblesFound}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() =>
                  gameOverInfo.mode === 'INFINITE'
                    ? startInfinite()
                    : startDistrict(hud.levelId)
                }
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
      {/* SETTINGS MODAL */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        muted={saveData.muted}
        gamepadInfo={gamepadInfo}
        onUpdateSettings={updateSettings}
        onToggleMute={toggleMute}
        onResetSettings={resetSettings}
        onRebindingChange={handleRebindingChange}
        onGamepadRebindingChange={handleGamepadRebindingChange}
        onTestRumble={handleTestRumble}
        onScanGamepad={handleScanGamepad}
      />
    </div>
  );
}
