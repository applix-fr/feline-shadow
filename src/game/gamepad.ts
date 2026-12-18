import {
  ControlAction,
  GamepadBindings,
  GamepadBrand,
  GamepadConnectionInfo,
  GamepadSettings,
} from './types';

export const GAMEPAD_PRESET_CLASSIC: GamepadBindings = {
  left: 14, // D-pad Left (stick left also active when stickEnabled)
  right: 15, // D-pad Right (stick right also active when stickEnabled)
  jump: 0, // A / Cross / B
  crouch: 1, // B / Circle / A
  action: 2, // X / Square / Y
  nightVision: 3, // Y / Triangle / X
  pause: 9, // Start / Options / +
};

export const GAMEPAD_PRESET_TRIGGERS: GamepadBindings = {
  left: 14,
  right: 15,
  jump: 0, // A / Cross
  crouch: 6, // L2 / LT / ZL
  action: 7, // R2 / RT / ZR
  nightVision: 5, // R1 / RB / R
  pause: 9, // Start / Options / +
};

export const DEFAULT_GAMEPAD_SETTINGS: GamepadSettings = {
  enabled: true,
  bindings: { ...GAMEPAD_PRESET_CLASSIC },
  brand: 'auto',
  stickEnabled: true,
  stickDownCrouch: true,
  dpadEnabled: true,
  deadzone: 0.25,
  vibration: true,
  autoHideTouch: true,
};

function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export const DISCONNECTED_GAMEPAD_INFO: GamepadConnectionInfo = {
  connected: false,
  status: 'waiting',
  id: '',
  name: '',
  brand: 'generic',
  index: null,
  supportsVibration: false,
  mapping: '',
  buttonCount: 0,
  axisCount: 0,
  inIframe: false,
  secureContext: true,
  apiSupported: true,
  slotsChecked: 0,
  errorMessage: null,
};

const LABELS_XBOX: Record<number, string> = {
  0: 'A',
  1: 'B',
  2: 'X',
  3: 'Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'View',
  9: 'Menu',
  10: 'L3',
  11: 'R3',
  12: 'D-↑',
  13: 'D-↓',
  14: 'D-←',
  15: 'D-→',
  16: 'Guide',
};

const LABELS_PLAYSTATION: Record<number, string> = {
  0: '✕',
  1: '○',
  2: '□',
  3: '△',
  4: 'L1',
  5: 'R1',
  6: 'L2',
  7: 'R2',
  8: 'Share',
  9: 'Options',
  10: 'L3',
  11: 'R3',
  12: 'D-↑',
  13: 'D-↓',
  14: 'D-←',
  15: 'D-→',
  16: 'PS',
  17: 'Touch',
};

const LABELS_NINTENDO: Record<number, string> = {
  0: 'B',
  1: 'A',
  2: 'Y',
  3: 'X',
  4: 'L',
  5: 'R',
  6: 'ZL',
  7: 'ZR',
  8: '−',
  9: '+',
  10: 'L3',
  11: 'R3',
  12: 'D-↑',
  13: 'D-↓',
  14: 'D-←',
  15: 'D-→',
  16: 'Home',
};

export function detectGamepadBrand(id: string): GamepadBrand {
  const lower = id.toLowerCase();
  if (
    lower.includes('playstation') ||
    lower.includes('dualshock') ||
    lower.includes('dualsense') ||
    lower.includes('054c') ||
    lower.includes('sony') ||
    lower.includes('wireless controller')
  ) {
    return 'playstation';
  }
  if (
    lower.includes('nintendo') ||
    lower.includes('switch') ||
    lower.includes('joy-con') ||
    lower.includes('pro controller') ||
    lower.includes('057e')
  ) {
    return 'nintendo';
  }
  if (
    lower.includes('xbox') ||
    lower.includes('xinput') ||
    lower.includes('045e') ||
    lower.includes('microsoft')
  ) {
    return 'xbox';
  }
  return 'generic';
}

export function cleanGamepadName(id: string): string {
  if (!id) return 'Manette sans nom';
  const stripped = id
    .replace(/\s*\([^)]*Vendor:[^)]*\)/gi, '')
    .replace(/\s*\(STANDARD GAMEPAD\)/gi, '')
    .trim();
  return stripped || id.slice(0, 40);
}

export function resolveGamepadBrand(
  settings: GamepadSettings,
  detected: GamepadBrand
): GamepadBrand {
  if (settings.brand !== 'auto') return settings.brand;
  return detected === 'generic' ? 'xbox' : detected;
}

export function formatGamepadButton(index: number, brand: GamepadBrand): string {
  if (brand === 'playstation') {
    return LABELS_PLAYSTATION[index] ?? `B${index}`;
  }
  if (brand === 'nintendo') {
    return LABELS_NINTENDO[index] ?? `B${index}`;
  }
  return LABELS_XBOX[index] ?? `B${index}`;
}

export function gamepadBindingsMatch(a: GamepadBindings, b: GamepadBindings): boolean {
  return (Object.keys(b) as ControlAction[]).every((k) => a[k] === b[k]);
}

function checkPolicyBlocksGamepad(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return !policy.allowsFeature('gamepad');
    }
  } catch {
    // Ignore unsupported policy API
  }
  return false;
}

export interface GamepadProbeResult {
  pad: Gamepad | null;
  info: GamepadConnectionInfo;
}

export function probeGamepads(): GamepadProbeResult {
  const inIframe = isInsideIframe();
  const secureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
  const apiSupported =
    typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';

  if (!apiSupported) {
    return {
      pad: null,
      info: {
        ...DISCONNECTED_GAMEPAD_INFO,
        status: !secureContext ? 'insecure_context' : 'unsupported',
        inIframe,
        secureContext,
        apiSupported: false,
        errorMessage: !secureContext
          ? 'Contexte non sécurisé (HTTP) : ouvrez le jeu en HTTPS ou sur localhost.'
          : 'API Gamepad non prise en charge par ce navigateur.',
      },
    };
  }

  if (checkPolicyBlocksGamepad()) {
    return {
      pad: null,
      info: {
        ...DISCONNECTED_GAMEPAD_INFO,
        status: 'blocked_policy',
        inIframe,
        secureContext,
        apiSupported: true,
        errorMessage:
          'L’accès aux manettes est bloqué par la politique de sécurité de ce cadre (aperçu intégré). Ouvrez le jeu dans un nouvel onglet plein écran.',
      },
    };
  }

  let pads: (Gamepad | null)[];
  try {
    pads = Array.from(navigator.getGamepads() ?? []);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isPolicyError =
      /permission|policy|disallowed|security/i.test(message);
    return {
      pad: null,
      info: {
        ...DISCONNECTED_GAMEPAD_INFO,
        status: isPolicyError ? 'blocked_policy' : 'unsupported',
        inIframe,
        secureContext,
        apiSupported: true,
        errorMessage: isPolicyError
          ? 'L’accès aux manettes est bloqué par ce cadre (Permissions-Policy). Ouvrez l’application dans un nouvel onglet indépendant.'
          : message,
      },
    };
  }

  let activePad: Gamepad | null = null;
  for (let i = 0; i < pads.length; i++) {
    const candidate = pads[i];
    if (candidate && candidate.connected) {
      activePad = candidate;
      break;
    }
  }

  if (!activePad) {
    return {
      pad: null,
      info: {
        ...DISCONNECTED_GAMEPAD_INFO,
        status: 'waiting',
        inIframe,
        secureContext,
        apiSupported: true,
        slotsChecked: pads.length,
        errorMessage: null,
      },
    };
  }

  const actuator = (
    activePad as Gamepad & {
      vibrationActuator?: {
        playEffect?: (type: string, params: Record<string, number>) => Promise<unknown>;
      };
    }
  ).vibrationActuator;

  return {
    pad: activePad,
    info: {
      connected: true,
      status: 'connected',
      id: activePad.id,
      name: cleanGamepadName(activePad.id),
      brand: detectGamepadBrand(activePad.id),
      index: activePad.index,
      supportsVibration: Boolean(actuator && typeof actuator.playEffect === 'function'),
      mapping: activePad.mapping || 'non-standard',
      buttonCount: activePad.buttons.length,
      axisCount: activePad.axes.length,
      inIframe,
      secureContext,
      apiSupported: true,
      slotsChecked: pads.length,
      errorMessage: null,
    },
  };
}

export function getActiveGamepad(): Gamepad | null {
  return probeGamepads().pad;
}

export function getGamepadConnectionInfo(pad: Gamepad | null): GamepadConnectionInfo {
  if (!pad || !pad.connected) return probeGamepads().info;
  return probeGamepads().info;
}

export function isButtonPressed(pad: Gamepad, index: number): boolean {
  const btn = pad.buttons[index];
  if (!btn) return false;
  return btn.pressed || btn.value > 0.4;
}

export function rumbleGamepad(
  durationMs: number,
  weakMagnitude: number,
  strongMagnitude: number,
  enabled: boolean
): void {
  if (!enabled) return;
  const pad = getActiveGamepad();
  if (!pad) return;
  const actuator = (
    pad as Gamepad & {
      vibrationActuator?: {
        playEffect?: (type: string, params: Record<string, number>) => Promise<unknown>;
      };
    }
  ).vibrationActuator;
  if (!actuator || typeof actuator.playEffect !== 'function') return;
  try {
    actuator
      .playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
        strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
      })
      .catch(() => {});
  } catch {
    // Some mobile browsers throw NotSupportedError for dual-rumble
  }
}
