export type GameScreenState =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_COMPLETE'
  | 'GAME_OVER';

export type GameMode = 'CAMPAIGN' | 'INFINITE';

export type CatMotorState =
  | 'IDLE'
  | 'PROWL'
  | 'RUN'
  | 'JUMP'
  | 'FALL'
  | 'WALL_SLIDE'
  | 'LEDGE_VAULT'
  | 'ROLL'
  | 'HISS';

export type GuardState = 'PATROL' | 'SUSPICIOUS' | 'ALERT' | 'STUNNED';

export interface Platform {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'roof' | 'chimney' | 'ledge' | 'pillar' | 'beam' | 'ceiling' | 'wall';
  climbable?: boolean;
  detail?: 'antenna' | 'watertower' | 'ac' | 'railing' | 'skylight' | 'pipe' | 'bulb';
}

export interface ShadowZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UndergroundZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LaserHazard {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  period: number; // 0 = always on, >0 = cycle seconds
  duty: number; // 0..1 fraction active
  phase: number;
  active: boolean;
}

export interface Collectible {
  id: string;
  x: number;
  y: number;
  collected: boolean;
}

export interface PushableProp {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'pot' | 'bottle' | 'crate';
  vx: number;
  vy: number;
  falling: boolean;
  broken: boolean;
  respawnTimer: number;
  originX: number;
  originY: number;
}

export interface Guard {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  patrolMinX: number;
  patrolMaxX: number;
  speed: number;
  facing: 1 | -1;
  state: GuardState;
  stateTimer: number;
  investigateX: number | null;
  alertMeter: number; // 0..1
  visionRange: number;
  visionAngle: number; // radians half-angle
  walkPhase: number;
}

export interface Spotlight {
  id: string;
  pivotX: number;
  pivotY: number;
  length: number;
  halfAngle: number;
  baseAngle: number; // radians (Math.PI/2 = straight down)
  sweepAmp: number;
  sweepSpeed: number;
  phase: number;
  currentAngle: number;
}

export interface SoundWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  source: 'cat_meow' | 'cat_step' | 'prop_break' | 'alert';
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  kind: 'dust' | 'spark' | 'shard' | 'leaf' | 'ring';
}

export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Modular reusable gameplay block!
 * Local coordinates start at x = 0 and enter at y = entryY (usually 0 relative),
 * exiting cleanly at (width, exitY).
 */
export interface BlockBlueprint {
  key: string;
  name: string;
  environment: 'rooftop' | 'underground' | 'transition';
  difficulty: 1 | 2 | 3;
  width: number;
  entryDeltaY: number; // surface offset at x=0 relative to block baseline Y
  exitDeltaY: number; // surface offset at x=width relative to block baseline Y
  platforms: Omit<Platform, 'id'>[];
  shadows: Omit<ShadowZone, 'id'>[];
  undergroundZones: Omit<UndergroundZone, 'id'>[];
  props: Omit<PushableProp, 'id' | 'vx' | 'vy' | 'falling' | 'broken' | 'respawnTimer' | 'originX' | 'originY'>[];
  guards: Omit<Guard, 'id' | 'w' | 'h' | 'state' | 'stateTimer' | 'investigateX' | 'alertMeter' | 'walkPhase'>[];
  spotlights: Omit<Spotlight, 'id' | 'currentAngle'>[];
  lasers: Omit<LaserHazard, 'id' | 'active'>[];
  collectibles: Omit<Collectible, 'id' | 'collected'>[];
  hints: { x: number; y: number; text: string }[];
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  environment: 'rooftop' | 'underground' | 'mixed';
  parTime: number;
  worldWidth: number;
  worldHeight: number;
  spawn: Vec2;
  goal: { x: number; y: number; w: number; h: number };
  platforms: Platform[];
  shadows: ShadowZone[];
  undergroundZones: UndergroundZone[];
  props: PushableProp[];
  guards: Guard[];
  spotlights: Spotlight[];
  lasers: LaserHazard[];
  collectibles: Collectible[];
  hints: { x: number; y: number; text: string }[];
}

export interface HudSnapshot {
  mode: GameMode;
  levelId: number;
  levelName: string;
  elapsed: number;
  lives: number;
  maxLives: number;
  nightVision: boolean;
  nightVisionEnergy: number; // 0..100
  meowCooldown: number; // 0..1
  inShadow: boolean;
  inUnderground: boolean;
  crouching: boolean;
  alertsTriggered: number;
  distractionsMade: number;
  collectiblesFound: number;
  maxGuardAlert: number; // 0..1
  contextHint: string | null;
  softLandings: number;
  distanceMeters: number;
  blocksCleared: number;
}

export type ControlAction =
  | 'left'
  | 'right'
  | 'jump'
  | 'crouch'
  | 'action'
  | 'nightVision'
  | 'pause';

export interface KeyBinding {
  code: string;
  label: string;
}

export type KeyBindings = Record<ControlAction, KeyBinding>;

export type InputDevice = 'keyboard' | 'touch' | 'gamepad';

export type GamepadBrand = 'xbox' | 'playstation' | 'nintendo' | 'generic';

export type GamepadBindings = Record<ControlAction, number>;

export interface GamepadSettings {
  enabled: boolean;
  bindings: GamepadBindings;
  brand: 'auto' | GamepadBrand;
  stickEnabled: boolean;
  stickDownCrouch: boolean;
  dpadEnabled: boolean;
  deadzone: number; // 0.1 .. 0.55
  vibration: boolean;
  autoHideTouch: boolean;
}

export type GamepadStatus =
  | 'connected'
  | 'waiting'
  | 'blocked_policy'
  | 'insecure_context'
  | 'unsupported';

export interface GamepadConnectionInfo {
  connected: boolean;
  status: GamepadStatus;
  id: string;
  name: string;
  brand: GamepadBrand;
  index: number | null;
  supportsVibration: boolean;
  mapping: string;
  buttonCount: number;
  axisCount: number;
  inIframe: boolean;
  secureContext: boolean;
  apiSupported: boolean;
  slotsChecked: number;
  errorMessage: string | null;
}

export interface GameSettings {
  keyBindings: KeyBindings;
  allowArrowKeys: boolean;
  crouchMode: 'hold' | 'toggle';
  touchControls: 'auto' | 'always' | 'off';
  touchLayout: 'standard' | 'lefty';
  touchSize: 'compact' | 'normal' | 'large';
  touchOpacity: number; // 0.45 .. 1
  masterVolume: number; // 0 .. 1
  screenShake: boolean;
  showHints: boolean;
  autoMantle: boolean;
  gamepad: GamepadSettings;
}

export interface LevelRecord {
  bestTime: number | null;
  bestScore: number;
  ghost: boolean; // completed with 0 alerts
}

export interface SaveData {
  unlockedLevel: number;
  records: Record<number, LevelRecord>;
  bestInfiniteMeters: number;
  bestInfiniteBlocks: number;
  muted: boolean;
  settings: GameSettings;
}
