export type GameScreenState =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_COMPLETE'
  | 'GAME_OVER';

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
  kind: 'roof' | 'chimney' | 'ledge' | 'pillar' | 'beam';
  climbable?: boolean;
  /** Decorative rooftop antenna or cornice */
  detail?: 'antenna' | 'watertower' | 'ac' | 'railing' | 'skylight';
}

export interface ShadowZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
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

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  parTime: number;
  worldWidth: number;
  worldHeight: number;
  spawn: Vec2;
  goal: { x: number; y: number; w: number; h: number };
  platforms: Platform[];
  shadows: ShadowZone[];
  props: Omit<PushableProp, 'vx' | 'vy' | 'falling' | 'broken' | 'respawnTimer' | 'originX' | 'originY'>[];
  guards: Omit<Guard, 'w' | 'h' | 'state' | 'stateTimer' | 'investigateX' | 'alertMeter' | 'walkPhase'>[];
  spotlights: Omit<Spotlight, 'currentAngle'>[];
  hints: { x: number; y: number; text: string }[];
}

export interface HudSnapshot {
  levelId: number;
  levelName: string;
  elapsed: number;
  lives: number;
  maxLives: number;
  nightVision: boolean;
  nightVisionEnergy: number; // 0..100
  meowCooldown: number; // 0..1
  inShadow: boolean;
  crouching: boolean;
  alertsTriggered: number;
  distractionsMade: number;
  maxGuardAlert: number; // 0..1
  contextHint: string | null;
  softLandings: number;
}

export interface LevelRecord {
  bestTime: number | null;
  bestScore: number;
  ghost: boolean; // completed with 0 alerts
}

export interface SaveData {
  unlockedLevel: number;
  records: Record<number, LevelRecord>;
  muted: boolean;
}
