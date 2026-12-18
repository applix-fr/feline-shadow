import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  RotateCcw,
  Sliders,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  PRESET_ARROWS,
  PRESET_AZERTY,
  PRESET_QWERTY,
} from '../game/storage';
import { ControlAction, GameSettings, KeyBinding, KeyBindings } from '../game/types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: GameSettings;
  muted: boolean;
  onUpdateSettings: (updater: (prev: GameSettings) => GameSettings) => void;
  onToggleMute: () => void;
  onResetSettings: () => void;
  onRebindingChange: (active: boolean) => void;
}

type SettingsTab = 'pc' | 'mobile' | 'options';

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
  onUpdateSettings,
  onToggleMute,
  onResetSettings,
  onRebindingChange,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('pc');
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);

  useEffect(() => {
    if (!open) {
      setListeningAction(null);
      onRebindingChange(false);
    }
  }, [open, onRebindingChange]);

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

  // Allow Escape to close Settings when not currently capturing a key
  useEffect(() => {
    if (!open || listeningAction !== null) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc, { capture: true });
    return () => window.removeEventListener('keydown', onEsc, { capture: true });
  }, [open, listeningAction, onClose]);

  if (!open) return null;

  const isAzerty = bindingsMatch(settings.keyBindings, PRESET_AZERTY);
  const isQwerty = bindingsMatch(settings.keyBindings, PRESET_QWERTY);
  const isArrows = bindingsMatch(settings.keyBindings, PRESET_ARROWS);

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
