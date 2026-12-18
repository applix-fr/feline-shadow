import { DEFAULT_GAMEPAD_SETTINGS } from './gamepad';
import { GameSettings, KeyBindings, SaveData } from './types';

const STORAGE_KEY = 'ombre_feline_save_v2';

export const PRESET_AZERTY: KeyBindings = {
  left: { code: 'KeyA', label: 'Q' },
  right: { code: 'KeyD', label: 'D' },
  jump: { code: 'Space', label: 'Espace' },
  crouch: { code: 'KeyS', label: 'S' },
  action: { code: 'KeyE', label: 'E' },
  nightVision: { code: 'KeyV', label: 'V' },
  pause: { code: 'Escape', label: 'Échap' },
};

export const PRESET_QWERTY: KeyBindings = {
  left: { code: 'KeyA', label: 'A' },
  right: { code: 'KeyD', label: 'D' },
  jump: { code: 'Space', label: 'Espace' },
  crouch: { code: 'KeyS', label: 'S' },
  action: { code: 'KeyE', label: 'E' },
  nightVision: { code: 'KeyV', label: 'V' },
  pause: { code: 'Escape', label: 'Échap' },
};

export const PRESET_ARROWS: KeyBindings = {
  left: { code: 'ArrowLeft', label: '←' },
  right: { code: 'ArrowRight', label: '→' },
  jump: { code: 'ArrowUp', label: '↑' },
  crouch: { code: 'ArrowDown', label: '↓' },
  action: { code: 'Space', label: 'Espace' },
  nightVision: { code: 'KeyV', label: 'V' },
  pause: { code: 'Escape', label: 'Échap' },
};

export const DEFAULT_SETTINGS: GameSettings = {
  keyBindings: { ...PRESET_AZERTY },
  allowArrowKeys: true,
  crouchMode: 'hold',
  touchControls: 'auto',
  touchLayout: 'standard',
  touchSize: 'normal',
  touchOpacity: 0.85,
  masterVolume: 0.8,
  screenShake: true,
  showHints: true,
  autoMantle: true,
  gamepad: {
    ...DEFAULT_GAMEPAD_SETTINGS,
    bindings: { ...DEFAULT_GAMEPAD_SETTINGS.bindings },
  },
};

const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  records: {},
  bestInfiniteMeters: 0,
  bestInfiniteBlocks: 0,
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

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('ombre_feline_save_v1');
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        records: {},
        settings: {
          ...DEFAULT_SETTINGS,
          keyBindings: { ...PRESET_AZERTY },
          gamepad: {
            ...DEFAULT_GAMEPAD_SETTINGS,
            bindings: { ...DEFAULT_GAMEPAD_SETTINGS.bindings },
          },
        },
      };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const rawSettings = parsed.settings ?? ({} as Partial<GameSettings>);
    const rawGamepad = rawSettings.gamepad ?? ({} as Partial<GameSettings['gamepad']>);
    return {
      unlockedLevel: Math.max(1, Math.min(10, parsed.unlockedLevel ?? 1)),
      records: parsed.records ?? {},
      bestInfiniteMeters: parsed.bestInfiniteMeters ?? 0,
      bestInfiniteBlocks: parsed.bestInfiniteBlocks ?? 0,
      muted: Boolean(parsed.muted),
      settings: {
        keyBindings: {
          ...PRESET_AZERTY,
          ...(rawSettings.keyBindings ?? {}),
        },
        allowArrowKeys: rawSettings.allowArrowKeys ?? DEFAULT_SETTINGS.allowArrowKeys,
        crouchMode: rawSettings.crouchMode ?? DEFAULT_SETTINGS.crouchMode,
        touchControls: rawSettings.touchControls ?? DEFAULT_SETTINGS.touchControls,
        touchLayout: rawSettings.touchLayout ?? DEFAULT_SETTINGS.touchLayout,
        touchSize: rawSettings.touchSize ?? DEFAULT_SETTINGS.touchSize,
        touchOpacity: Math.max(0.4, Math.min(1, rawSettings.touchOpacity ?? DEFAULT_SETTINGS.touchOpacity)),
        masterVolume: Math.max(0, Math.min(1, rawSettings.masterVolume ?? DEFAULT_SETTINGS.masterVolume)),
        screenShake: rawSettings.screenShake ?? DEFAULT_SETTINGS.screenShake,
        showHints: rawSettings.showHints ?? DEFAULT_SETTINGS.showHints,
        autoMantle: rawSettings.autoMantle ?? DEFAULT_SETTINGS.autoMantle,
        gamepad: {
          enabled: rawGamepad.enabled ?? DEFAULT_GAMEPAD_SETTINGS.enabled,
          bindings: {
            ...DEFAULT_GAMEPAD_SETTINGS.bindings,
            ...(rawGamepad.bindings ?? {}),
          },
          brand: rawGamepad.brand ?? DEFAULT_GAMEPAD_SETTINGS.brand,
          stickEnabled: rawGamepad.stickEnabled ?? DEFAULT_GAMEPAD_SETTINGS.stickEnabled,
          stickDownCrouch: rawGamepad.stickDownCrouch ?? DEFAULT_GAMEPAD_SETTINGS.stickDownCrouch,
          dpadEnabled: rawGamepad.dpadEnabled ?? DEFAULT_GAMEPAD_SETTINGS.dpadEnabled,
          deadzone: Math.max(0.1, Math.min(0.55, rawGamepad.deadzone ?? DEFAULT_GAMEPAD_SETTINGS.deadzone)),
          vibration: rawGamepad.vibration ?? DEFAULT_GAMEPAD_SETTINGS.vibration,
          autoHideTouch: rawGamepad.autoHideTouch ?? DEFAULT_GAMEPAD_SETTINGS.autoHideTouch,
        },
      },
    };
  } catch {
    return {
      ...DEFAULT_SAVE,
      records: {},
      settings: {
        ...DEFAULT_SETTINGS,
        keyBindings: { ...PRESET_AZERTY },
        gamepad: {
          ...DEFAULT_GAMEPAD_SETTINGS,
          bindings: { ...DEFAULT_GAMEPAD_SETTINGS.bindings },
        },
      },
    };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordLevelCompletion(
  current: SaveData,
  levelId: number,
  elapsed: number,
  score: number,
  alertsTriggered: number
): SaveData {
  const prev = current.records[levelId];
  const isGhost = alertsTriggered === 0;
  const next: SaveData = {
    ...current,
    unlockedLevel: Math.max(current.unlockedLevel, Math.min(10, levelId + 1)),
    records: {
      ...current.records,
      [levelId]: {
        bestTime: prev?.bestTime != null ? Math.min(prev.bestTime, elapsed) : elapsed,
        bestScore: Math.max(prev?.bestScore ?? 0, score),
        ghost: Boolean(prev?.ghost || isGhost),
      },
    },
  };
  persistSaveData(next);
  return next;
}

export function recordInfiniteRun(
  current: SaveData,
  meters: number,
  blocks: number
): SaveData {
  if (meters <= current.bestInfiniteMeters && blocks <= current.bestInfiniteBlocks) {
    return current;
  }
  const next: SaveData = {
    ...current,
    bestInfiniteMeters: Math.max(current.bestInfiniteMeters, meters),
    bestInfiniteBlocks: Math.max(current.bestInfiniteBlocks, blocks),
  };
  persistSaveData(next);
  return next;
}
