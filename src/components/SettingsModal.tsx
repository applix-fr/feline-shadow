import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Gamepad2,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Sliders,
  Smartphone,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatGamepadButton,
  GAMEPAD_PRESET_CLASSIC,
  GAMEPAD_PRESET_TRIGGERS,
  gamepadBindingsMatch,
  getActiveGamepad,
  isButtonPressed,
  resolveGamepadBrand,
} from '../game/gamepad';
import {
  PRESET_ARROWS,
  PRESET_AZERTY,
  PRESET_QWERTY,
} from '../game/storage';
import {
  ControlAction,
  GamepadBindings,
  GamepadBrand,
  GamepadConnectionInfo,
  GameSettings,
  KeyBinding,
  KeyBindings,
} from '../game/types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: GameSettings;
  muted: boolean;
  gamepadInfo: GamepadConnectionInfo;
  onUpdateSettings: (updater: (prev: GameSettings) => GameSettings) => void;
  onToggleMute: () => void;
  onResetSettings: () => void;
  onRebindingChange: (active: boolean) => void;
  onGamepadRebindingChange: (active: boolean) => void;
  onTestRumble: () => void;
  onScanGamepad: () => void;
}

type SettingsTab = 'pc' | 'gamepad' | 'mobile' | 'options';

const ACTION_ROWS: { action: ControlAction; label: string; detail: string }[] = [
  { action: 'left', label: 'Aller à gauche', detail: 'Course et appui mural gauche' },
  { action: 'right', label: 'Aller à droite', detail: 'Course et appui mural droite' },
  { action: 'jump', label: 'Sauter / Bond mural', detail: 'Saut variable et rebond griffes' },
  { action: 'crouch', label: 'Se tapir / Amorti', detail: 'Conduits bas et roulade silencieuse' },
  { action: 'action', label: 'Miauler / Pousser', detail: 'Leurre sonore ou renverser un objet' },
  { action: 'nightVision', label: 'Vision nocturne', detail: 'Révèle lasers, cônes et ombres' },
  { action: 'pause', label: 'Pause', detail: 'Mettre la partie en pause' },
];

function formatKeyLabel(e: KeyboardEvent): string {
  switch (e.code) {
    case 'Space':
      return 'Espace';
    case 'Escape':
      return 'Échap';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'ControlLeft':
    case 'ControlRight':
      return 'Ctrl';
    case 'AltLeft':
    case 'AltRight':
      return 'Alt';
    case 'Enter':
    case 'NumpadEnter':
      return 'Entrée';
    case 'Tab':
      return 'Tab';
    case 'Backspace':
      return 'Retour';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    default:
      if (e.key && e.key.length === 1 && e.key !== ' ') {
        return e.key.toUpperCase();
      }
      return e.code;
  }
}

function bindingsMatch(a: KeyBindings, b: KeyBindings): boolean {
  return (Object.keys(b) as ControlAction[]).every((k) => a[k]?.code === b[k].code);
}

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleRow({ title, description, checked, onToggle }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#f4f1ea]">{title}</div>
        <div className="text-xs text-[#f4f1ea]/60">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? 'border-amber-400 bg-amber-500'
            : 'border-white/20 bg-white/10'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-[#0a0a0e] transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsModal({
  open,
  onClose,
  settings,
  muted,
  gamepadInfo,
  onUpdateSettings,
  onToggleMute,
  onResetSettings,
  onRebindingChange,
  onGamepadRebindingChange,
  onTestRumble,
  onScanGamepad,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('pc');
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);
  const [listeningGamepadAction, setListeningGamepadAction] = useState<ControlAction | null>(null);
  const [livePressedButtons, setLivePressedButtons] = useState<number[]>([]);
  const [liveAxes, setLiveAxes] = useState<[number, number]>([0, 0]);
  const [scanTick, setScanTick] = useState<number>(0);

  useEffect(() => {
    if (!open || tab !== 'gamepad') return;
    onScanGamepad();
    let raf = 0;
    let lastKey = '';
    const sample = () => {
      const pad = getActiveGamepad();
      if (pad) {
        const pressed: number[] = [];
        for (let i = 0; i < pad.buttons.length; i++) {
          if (isButtonPressed(pad, i)) pressed.push(i);
        }
        const ax = Number((pad.axes[0] ?? 0).toFixed(2));
        const ay = Number((pad.axes[1] ?? 0).toFixed(2));
        const nextKey = `${pressed.join(',')}|${ax}|${ay}`;
        if (nextKey !== lastKey) {
          lastKey = nextKey;
          setLivePressedButtons(pressed);
          setLiveAxes([ax, ay]);
        }
      } else if (lastKey !== '') {
        lastKey = '';
        setLivePressedButtons([]);
        setLiveAxes([0, 0]);
      }
      raf = requestAnimationFrame(sample);
    };
    raf = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(raf);
  }, [open, tab, onScanGamepad]);

  useEffect(() => {
    if (!open) {
      setListeningAction(null);
      setListeningGamepadAction(null);
      onRebindingChange(false);
      onGamepadRebindingChange(false);
    }
  }, [open, onRebindingChange, onGamepadRebindingChange]);

  useEffect(() => {
    onRebindingChange(open && listeningAction !== null);
    if (!open || !listeningAction) return;

    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const nextBinding: KeyBinding = {
        code: e.code,
        label: formatKeyLabel(e),
      };

      onUpdateSettings((prev) => {
        const updated: KeyBindings = { ...prev.keyBindings };
        const previousForTarget = updated[listeningAction];
        // If another action already uses this key code, swap cleanly so nothing becomes unbound
        for (const action of Object.keys(updated) as ControlAction[]) {
          if (action !== listeningAction && updated[action].code === nextBinding.code) {
            updated[action] = previousForTarget;
          }
        }
        updated[listeningAction] = nextBinding;
        return { ...prev, keyBindings: updated };
      });
      setListeningAction(null);
    };

    window.addEventListener('keydown', handleCapture, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleCapture, { capture: true });
      onRebindingChange(false);
    };
  }, [open, listeningAction, onRebindingChange, onUpdateSettings]);

  // Live gamepad button capture polling when remapping a controller button
  useEffect(() => {
    onGamepadRebindingChange(open && listeningGamepadAction !== null);
    if (!open || !listeningGamepadAction) return;

    const initialHeld = new Set<number>();
    const initialPad = getActiveGamepad();
    if (initialPad) {
      for (let i = 0; i < initialPad.buttons.length; i++) {
        if (isButtonPressed(initialPad, i)) {
          initialHeld.add(i);
        }
      }
    }

    let raf = 0;
    const pollCapture = () => {
      const pad = getActiveGamepad();
      if (pad) {
        for (let i = 0; i < pad.buttons.length; i++) {
          const pressed = isButtonPressed(pad, i);
          if (!pressed && initialHeld.has(i)) {
            initialHeld.delete(i);
            continue;
          }
          if (pressed && !initialHeld.has(i)) {
            onUpdateSettings((prev) => {
              const updated: GamepadBindings = { ...prev.gamepad.bindings };
              const previousForTarget = updated[listeningGamepadAction];
              for (const action of Object.keys(updated) as ControlAction[]) {
                if (action !== listeningGamepadAction && updated[action] === i) {
                  updated[action] = previousForTarget;
                }
              }
              updated[listeningGamepadAction] = i;
              return {
                ...prev,
                gamepad: {
                  ...prev.gamepad,
                  bindings: updated,
                },
              };
            });
            setListeningGamepadAction(null);
            return;
          }
        }
      }
      raf = requestAnimationFrame(pollCapture);
    };

    raf = requestAnimationFrame(pollCapture);
    return () => {
      cancelAnimationFrame(raf);
      onGamepadRebindingChange(false);
    };
  }, [open, listeningGamepadAction, onGamepadRebindingChange, onUpdateSettings]);

  // Allow Escape to close Settings when not currently capturing a key/button
  useEffect(() => {
    if (!open || listeningAction !== null) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (listeningGamepadAction !== null) {
          setListeningGamepadAction(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onEsc, { capture: true });
    return () => window.removeEventListener('keydown', onEsc, { capture: true });
  }, [open, listeningAction, listeningGamepadAction, onClose]);

  if (!open) return null;

  const isAzerty = bindingsMatch(settings.keyBindings, PRESET_AZERTY);
  const isQwerty = bindingsMatch(settings.keyBindings, PRESET_QWERTY);
  const isArrows = bindingsMatch(settings.keyBindings, PRESET_ARROWS);
  const resolvedBrand = resolveGamepadBrand(settings.gamepad, gamepadInfo.brand);
  const isGpClassic = gamepadBindingsMatch(settings.gamepad.bindings, GAMEPAD_PRESET_CLASSIC);
  const isGpTriggers = gamepadBindingsMatch(settings.gamepad.bindings, GAMEPAD_PRESET_TRIGGERS);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-amber-500/35 bg-[#0d0c14] text-[#f4f1ea] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2
              id="settings-title"
              className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#f4f1ea]"
            >
              Paramètres
            </h2>
            <p className="text-xs text-[#f4f1ea]/60">
              Commandes clavier PC, contrôles tactiles mobile et confort de jeu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400 hover:text-amber-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex gap-1.5 border-b border-white/10 bg-[#0a0a0e]/70 px-5 py-2.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              setListeningGamepadAction(null);
              setTab('pc');
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'pc'
                ? 'bg-amber-500 text-[#0a0a0e]'
                : 'border border-white/10 bg-white/5 text-[#f4f1ea]/80 hover:text-[#f4f1ea]'
            }`}
          >
            <Keyboard className="h-4 w-4" />
            <span>Clavier PC</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              setListeningGamepadAction(null);
              setTab('gamepad');
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'gamepad'
                ? 'bg-amber-500 text-[#0a0a0e]'
                : 'border border-white/10 bg-white/5 text-[#f4f1ea]/80 hover:text-[#f4f1ea]'
            }`}
          >
            <Gamepad2 className="h-4 w-4" />
            <span>Manette</span>
            {gamepadInfo.connected && (
              <span
                className={`h-2 w-2 rounded-full ${
                  tab === 'gamepad' ? 'bg-[#0a0a0e]' : 'bg-emerald-400'
                }`}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              setListeningGamepadAction(null);
              setTab('mobile');
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'mobile'
                ? 'bg-amber-500 text-[#0a0a0e]'
                : 'border border-white/10 bg-white/5 text-[#f4f1ea]/80 hover:text-[#f4f1ea]'
            }`}
          >
            <Smartphone className="h-4 w-4" />
            <span>Mobile &amp; Tactile</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              setListeningGamepadAction(null);
              setTab('options');
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'options'
                ? 'bg-amber-500 text-[#0a0a0e]'
                : 'border border-white/10 bg-white/5 text-[#f4f1ea]/80 hover:text-[#f4f1ea]'
            }`}
          >
            <Sliders className="h-4 w-4" />
            <span>Audio &amp; Options</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tab === 'pc' && (
            <>
              {/* Presets */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#f4f1ea]/55 mb-2">
                  Disposition rapide
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setListeningAction(null);
                      onUpdateSettings((prev) => ({
                        ...prev,
                        keyBindings: { ...PRESET_AZERTY },
                      }));
                    }}
                    className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                      isAzerty
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    AZERTY (ZQSD)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setListeningAction(null);
                      onUpdateSettings((prev) => ({
                        ...prev,
                        keyBindings: { ...PRESET_QWERTY },
                      }));
                    }}
                    className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                      isQwerty
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    QWERTY (WASD)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setListeningAction(null);
                      onUpdateSettings((prev) => ({
                        ...prev,
                        keyBindings: { ...PRESET_ARROWS },
                      }));
                    }}
                    className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                      isArrows
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    Flèches
                  </button>
                </div>
              </div>

              {/* Remappable Keybinds */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#f4f1ea]/55">
                    Touches personnalisées
                  </span>
                  {listeningAction && (
                    <span className="text-xs font-medium text-amber-300">
                      Appuyez sur une touche…
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {ACTION_ROWS.map((row) => {
                    const isListening = listeningAction === row.action;
                    const binding = settings.keyBindings[row.action];
                    return (
                      <div
                        key={row.action}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#f4f1ea]">
                            {row.label}
                          </div>
                          <div className="text-xs text-[#f4f1ea]/55 truncate">
                            {row.detail}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setListeningAction(isListening ? null : row.action)
                          }
                          className={`min-w-[104px] h-10 shrink-0 rounded-lg border px-3 font-mono-tabular text-xs font-semibold transition-colors ${
                            isListening
                              ? 'border-amber-400 bg-amber-500 text-[#0a0a0e]'
                              : 'border-white/20 bg-[#0a0a0e] text-amber-300 hover:border-amber-400'
                          }`}
                        >
                          {isListening ? 'Touche…' : binding.label}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Secondary Arrow / Crouch Mode */}
              <div className="space-y-2.5">
                <ToggleRow
                  title="Touches fléchées secondaires"
                  description="Garder les flèches et ZQSD actifs en parallèle des touches principales"
                  checked={settings.allowArrowKeys}
                  onToggle={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      allowArrowKeys: !prev.allowArrowKeys,
                    }))
                  }
                />

                <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <div>
                    <div className="text-sm font-medium text-[#f4f1ea]">
                      Posture tapie (conduits &amp; amorti)
                    </div>
                    <div className="text-xs text-[#f4f1ea]/60">
                      Maintenir la touche ou basculer à chaque appui
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-white/15 bg-[#0a0a0e] p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings((prev) => ({ ...prev, crouchMode: 'hold' }))
                      }
                      className={`h-8 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                        settings.crouchMode === 'hold'
                          ? 'bg-amber-500 text-[#0a0a0e]'
                          : 'text-[#f4f1ea]/70 hover:text-[#f4f1ea]'
                      }`}
                    >
                      Maintenir
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings((prev) => ({ ...prev, crouchMode: 'toggle' }))
                      }
                      className={`h-8 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                        settings.crouchMode === 'toggle'
                          ? 'bg-amber-500 text-[#0a0a0e]'
                          : 'text-[#f4f1ea]/70 hover:text-[#f4f1ea]'
                      }`}
                    >
                      Basculer
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'gamepad' && (
            <div className="space-y-4">
              {/* Connection Status & Diagnostic Card */}
              <div
                className={`rounded-lg border px-4 py-3 space-y-2.5 ${
                  gamepadInfo.connected
                    ? 'border-emerald-500/40 bg-emerald-950/25'
                    : gamepadInfo.status === 'blocked_policy' ||
                        gamepadInfo.status === 'insecure_context' ||
                        gamepadInfo.status === 'unsupported'
                      ? 'border-amber-500/50 bg-amber-950/30'
                      : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {gamepadInfo.status === 'blocked_policy' ||
                    gamepadInfo.status === 'insecure_context' ||
                    gamepadInfo.status === 'unsupported' ? (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                          gamepadInfo.connected ? 'bg-emerald-400' : 'bg-white/25'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#f4f1ea] break-words">
                        {gamepadInfo.connected
                          ? gamepadInfo.name
                          : gamepadInfo.status === 'blocked_policy'
                            ? 'Manettes bloquées dans l’aperçu intégré'
                            : gamepadInfo.status === 'insecure_context'
                              ? 'Connexion non sécurisée (HTTP)'
                              : gamepadInfo.status === 'unsupported'
                                ? 'Manettes non prises en charge'
                                : 'En attente d’un signal de la manette'}
                      </div>
                      <div className="text-xs text-[#f4f1ea]/70 leading-relaxed mt-0.5">
                        {gamepadInfo.connected
                          ? `Emplacement #${(gamepadInfo.index ?? 0) + 1} · ${gamepadInfo.buttonCount} boutons · ${gamepadInfo.axisCount} axes · mapping ${gamepadInfo.mapping}${gamepadInfo.supportsVibration ? ' · Vibrations OK' : ''}`
                          : gamepadInfo.errorMessage
                            ? gamepadInfo.errorMessage
                            : `Connectez votre manette Bluetooth/USB, touchez l’écran pour activer cette fenêtre, puis appuyez sur un bouton (A, ✕ ou Start).${scanTick > 0 ? ` Dernier scan : ${gamepadInfo.slotsChecked} emplacement(s) vérifié(s).` : ''}`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onScanGamepad();
                      setScanTick((n) => n + 1);
                    }}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-[#0a0a0e] px-2.5 text-xs font-semibold text-[#f4f1ea] hover:border-amber-400 hover:text-amber-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Scanner</span>
                  </button>
                </div>

                {gamepadInfo.status === 'blocked_policy' && (
                  <div className="rounded-md border border-amber-400/30 bg-[#0a0a0e]/75 px-3 py-2 text-xs text-amber-200/90 leading-relaxed">
                    Astuce : ouvrez le lien de l’application directement dans un nouvel onglet de navigateur (Chrome / Safari) pour autoriser l’accès à votre manette.
                  </div>
                )}

                {gamepadInfo.status === 'waiting' && gamepadInfo.inIframe && (
                  <div className="rounded-md border border-white/10 bg-[#0a0a0e]/60 px-3 py-2 text-xs text-[#f4f1ea]/70 leading-relaxed">
                    Vous jouez dans un aperçu intégré : si la manette ne réagit toujours pas après avoir appuyé sur un bouton, ouvrez le jeu dans un nouvel onglet plein écran (l&apos;aperçu peut bloquer les manettes).
                  </div>
                )}

                {gamepadInfo.connected && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-xs font-mono-tabular text-[#f4f1ea]/80">
                    <span>
                      Stick : X {liveAxes[0].toFixed(2)} · Y {liveAxes[1].toFixed(2)}
                    </span>
                    <span>
                      Boutons :{' '}
                      {livePressedButtons.length > 0
                        ? livePressedButtons
                            .map((idx) => `${formatGamepadButton(idx, resolvedBrand)} (#${idx})`)
                            .join(', ')
                        : 'aucun'}
                    </span>
                  </div>
                )}

                {!settings.gamepad.enabled && gamepadInfo.connected && (
                  <div className="rounded-md border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
                    La manette est détectée mais désactivée ci-dessous.
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <ToggleRow
                  title="Activer la manette"
                  description="Permet de jouer avec une manette sur PC, Android ou iOS"
                  checked={settings.gamepad.enabled}
                  onToggle={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      gamepad: { ...prev.gamepad, enabled: !prev.gamepad.enabled },
                    }))
                  }
                />
                <ToggleRow
                  title="Masquer les boutons tactiles avec une manette"
                  description="Cache automatiquement le pavé tactile sur mobile quand la manette est active (mode Auto)"
                  checked={settings.gamepad.autoHideTouch}
                  onToggle={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      gamepad: {
                        ...prev.gamepad,
                        autoHideTouch: !prev.gamepad.autoHideTouch,
                      },
                    }))
                  }
                />
              </div>

              {/* Button Symbol Style */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#f4f1ea]/55 mb-2">
                  Style des symboles
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'xbox', label: 'Xbox' },
                      { id: 'playstation', label: 'PS' },
                      { id: 'nintendo', label: 'Switch' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((prev) => ({
                          ...prev,
                          gamepad: {
                            ...prev.gamepad,
                            brand: opt.id as 'auto' | GamepadBrand,
                          },
                        }))
                      }
                      className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                        settings.gamepad.brand === opt.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Presets */}
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#f4f1ea]/55 mb-2">
                  Disposition rapide
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setListeningGamepadAction(null);
                      onUpdateSettings((prev) => ({
                        ...prev,
                        gamepad: {
                          ...prev.gamepad,
                          bindings: { ...GAMEPAD_PRESET_CLASSIC },
                        },
                      }));
                    }}
                    className={`h-10 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      isGpClassic
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    Classique ({formatGamepadButton(0, resolvedBrand)} / {formatGamepadButton(1, resolvedBrand)} / {formatGamepadButton(2, resolvedBrand)})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setListeningGamepadAction(null);
                      onUpdateSettings((prev) => ({
                        ...prev,
                        gamepad: {
                          ...prev.gamepad,
                          bindings: { ...GAMEPAD_PRESET_TRIGGERS },
                        },
                      }));
                    }}
                    className={`h-10 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      isGpTriggers
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    Gâchettes ({formatGamepadButton(6, resolvedBrand)} / {formatGamepadButton(7, resolvedBrand)} / {formatGamepadButton(5, resolvedBrand)})
                  </button>
                </div>
              </div>

              {/* Remappable Gamepad Buttons */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#f4f1ea]/55">
                    Boutons personnalisés
                  </span>
                  {listeningGamepadAction && (
                    <span className="text-xs font-medium text-amber-300">
                      Appuyez sur un bouton de la manette…
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {ACTION_ROWS.map((row) => {
                    const isListening = listeningGamepadAction === row.action;
                    const btnIndex = settings.gamepad.bindings[row.action];
                    return (
                      <div
                        key={row.action}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#f4f1ea]">
                            {row.label}
                          </div>
                          <div className="text-xs text-[#f4f1ea]/55 truncate">
                            {row.detail}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setListeningGamepadAction(isListening ? null : row.action)
                          }
                          className={`min-w-[104px] h-10 shrink-0 rounded-lg border px-3 font-mono-tabular text-xs font-semibold transition-colors ${
                            isListening
                              ? 'border-amber-400 bg-amber-500 text-[#0a0a0e]'
                              : 'border-white/20 bg-[#0a0a0e] text-amber-300 hover:border-amber-400'
                          }`}
                        >
                          {isListening
                            ? 'Bouton…'
                            : formatGamepadButton(btnIndex, resolvedBrand)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Stick & D-Pad Options */}
              <div className="space-y-2.5">
                <ToggleRow
                  title="Stick analogique gauche"
                  description="Permet de courir et s'orienter sur les murs avec le stick gauche"
                  checked={settings.gamepad.stickEnabled}
                  onToggle={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      gamepad: {
                        ...prev.gamepad,
                        stickEnabled: !prev.gamepad.stickEnabled,
                      },
                    }))
                  }
                />
                <ToggleRow
                  title="Bas du stick pour se tapir"
                  description="Incliner le stick vers le bas active aussi la posture tapie et l'amorti"
                  checked={settings.gamepad.stickDownCrouch}
                  onToggle={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      gamepad: {
                        ...prev.gamepad,
                        stickDownCrouch: !prev.gamepad.stickDownCrouch,
                      },
                    }))
                  }
                />
                <ToggleRow
                  title="Croix directionnelle (D-Pad)"
                  description="Active gauche/droite sur la croix directionnelle en parallèle du stick"
                  checked={settings.gamepad.dpadEnabled}
                  onToggle={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      gamepad: {
                        ...prev.gamepad,
                        dpadEnabled: !prev.gamepad.dpadEnabled,
                      },
                    }))
                  }
                />
              </div>

              {/* Deadzone Slider */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="text-sm font-medium text-[#f4f1ea]">
                      Zone morte du stick
                    </div>
                    <div className="text-xs text-[#f4f1ea]/60">
                      Augmentez si le personnage avance seul (stick drift)
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-amber-300">
                    {Math.round(settings.gamepad.deadzone * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={55}
                  step={5}
                  value={Math.round(settings.gamepad.deadzone * 100)}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      gamepad: {
                        ...prev.gamepad,
                        deadzone: Number(e.target.value) / 100,
                      },
                    }))
                  }
                  aria-label="Zone morte du stick analogique"
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              {/* Vibration Toggle + Test */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#f4f1ea]">
                      Vibrations de la manette
                    </div>
                    <div className="text-xs text-[#f4f1ea]/60">
                      Retours légers sur les chutes lourdes, dégâts et bris d&apos;objets
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.gamepad.vibration}
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        gamepad: {
                          ...prev.gamepad,
                          vibration: !prev.gamepad.vibration,
                        },
                      }))
                    }
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                      settings.gamepad.vibration
                        ? 'border-amber-400 bg-amber-500'
                        : 'border-white/20 bg-white/10'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-[#0a0a0e] transition-transform ${
                        settings.gamepad.vibration ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {gamepadInfo.connected && gamepadInfo.supportsVibration && (
                  <button
                    type="button"
                    onClick={onTestRumble}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
                  >
                    <Vibrate className="h-4 w-4" />
                    <span>Tester la vibration</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'mobile' && (
            <div className="space-y-3.5">
              {/* Touch Visibility */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5">
                <div className="text-sm font-medium text-[#f4f1ea]">
                  Affichage des contrôles tactiles
                </div>
                <div className="text-xs text-[#f4f1ea]/60 mb-2.5">
                  En mode Auto, les boutons apparaissent sur écran tactile ou petit écran.
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Automatique' },
                      { id: 'always', label: 'Toujours' },
                      { id: 'off', label: 'Désactivé' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((prev) => ({ ...prev, touchControls: opt.id }))
                      }
                      className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                        settings.touchControls === opt.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hand Layout */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5">
                <div className="text-sm font-medium text-[#f4f1ea]">
                  Disposition des pouces
                </div>
                <div className="text-xs text-[#f4f1ea]/60 mb-2.5">
                  Inversez gauche et droite selon votre prise en main.
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((prev) => ({ ...prev, touchLayout: 'standard' }))
                    }
                    className={`h-11 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      settings.touchLayout === 'standard'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    Standard (Mouv. à gauche)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings((prev) => ({ ...prev, touchLayout: 'lefty' }))
                    }
                    className={`h-11 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      settings.touchLayout === 'lefty'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                    }`}
                  >
                    Gaucher (Mouv. à droite)
                  </button>
                </div>
              </div>

              {/* Button Size */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5">
                <div className="text-sm font-medium text-[#f4f1ea] mb-2">
                  Taille des touches tactiles
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'compact', label: 'Compact' },
                      { id: 'normal', label: 'Normal' },
                      { id: 'large', label: 'Grand' },
                    ] as const
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings((prev) => ({ ...prev, touchSize: sz.id }))
                      }
                      className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                        settings.touchSize === sz.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : 'border-white/15 bg-white/5 text-[#f4f1ea]/80 hover:border-amber-400/45'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Opacity Slider */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-[#f4f1ea]">
                    Opacité des commandes tactiles
                  </span>
                  <span className="font-mono-tabular text-xs font-semibold text-amber-300">
                    {Math.round(settings.touchOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={100}
                  step={5}
                  value={Math.round(settings.touchOpacity * 100)}
                  onChange={(e) =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      touchOpacity: Number(e.target.value) / 100,
                    }))
                  }
                  aria-label="Opacité des contrôles tactiles"
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3.5 py-2.5 text-xs text-[#f4f1ea]/75 leading-relaxed">
                Astuce mobile : le tactile gère le multi-touch. Gardez un pouce sur <strong className="text-amber-300">← / →</strong> tout en appuyant sur <strong className="text-amber-300">Saut</strong>, et utilisez le mode <strong className="text-amber-300">Basculer</strong> pour traverser facilement les conduits bas.
              </div>
            </div>
          )}

          {tab === 'options' && (
            <div className="space-y-3">
              {/* Master Audio */}
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-[#f4f1ea]">
                      Volume des effets sonores
                    </div>
                    <div className="text-xs text-[#f4f1ea]/60">
                      Pas feutrés, miaulements, griffes et alertes
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                      muted
                        ? 'border-red-400/50 bg-red-500/15 text-red-300'
                        : 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    <span>{muted ? 'Muet' : `${Math.round(settings.masterVolume * 100)}%`}</span>
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={muted ? 0 : Math.round(settings.masterVolume * 100)}
                  onChange={(e) => {
                    const nextVol = Number(e.target.value) / 100;
                    if (muted && nextVol > 0) {
                      onToggleMute();
                    }
                    onUpdateSettings((prev) => ({
                      ...prev,
                      masterVolume: nextVol,
                    }));
                  }}
                  aria-label="Volume des effets sonores"
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>

              <ToggleRow
                title="Secousses d'impact"
                description="Vibrations légères de caméra lors des chutes lourdes ou bris d'objets"
                checked={settings.screenShake}
                onToggle={() =>
                  onUpdateSettings((prev) => ({ ...prev, screenShake: !prev.screenShake }))
                }
              />

              <ToggleRow
                title="Indices sur les toits"
                description="Afficher les repères textuels de prise en main dans le décor"
                checked={settings.showHints}
                onToggle={() =>
                  onUpdateSettings((prev) => ({ ...prev, showHints: !prev.showHints }))
                }
              />

              <ToggleRow
                title="Rétablissement auto sur rebord"
                description="Hisse automatiquement le chat lorsqu'il effleure le sommet d'un rebord"
                checked={settings.autoMantle}
                onToggle={() =>
                  onUpdateSettings((prev) => ({ ...prev, autoMantle: !prev.autoMantle }))
                }
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-[#0a0a0e]/70 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              setListeningGamepadAction(null);
              onResetSettings();
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-[#f4f1ea]/75 hover:border-amber-400/50 hover:text-[#f4f1ea]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Réinitialiser</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg bg-amber-500 px-5 text-xs font-bold text-[#0a0a0e] hover:bg-amber-400"
          >
            Terminer
          </button>
        </div>
      </div>
    </div>
  );
}
