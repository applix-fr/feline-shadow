import { soundEngine } from './audio';
import { CatRigState, createCatRig, resetCatRig, updateCatRig } from './catAnimation';
import {
  appendBlockToLevel,
  createInfiniteLevel,
  InfiniteStreamState,
  LEVELS,
  pickNextInfiniteBlock,
} from './levels';
import {
  DISCONNECTED_GAMEPAD_INFO,
  formatGamepadButton,
  isButtonPressed,
  probeGamepads,
  resolveGamepadBrand,
  rumbleGamepad,
} from './gamepad';
import { renderGameFrame } from './renderer';
import { DEFAULT_SETTINGS } from './storage';
import {
  CatMotorState,
  Collectible,
  ControlAction,
  GameMode,
  GamepadConnectionInfo,
  GameScreenState,
  GameSettings,
  Guard,
  HudSnapshot,
  InputDevice,
  LaserHazard,
  LevelDef,
  Particle,
  PushableProp,
  SoundWave,
  Spotlight,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelComplete: (stats: {
    levelId: number;
    elapsed: number;
    score: number;
    alertsTriggered: number;
    distractionsMade: number;
    softLandings: number;
    collectiblesFound: number;
  }) => void;
  onGameOver: (info: {
    reason: string;
    mode: GameMode;
    distanceMeters: number;
    blocksCleared: number;
    collectiblesFound: number;
  }) => void;
  onPauseRequested: () => void;
  onGamepadChange?: (info: GamepadConnectionInfo) => void;
  onInputDeviceChange?: (device: InputDevice) => void;
  onConfirmRequested?: () => void;
}

const GRAVITY = 1850;
const MAX_FALL = 920;
const RUN_SPEED = 360;
const PROWL_SPEED = 158;
const JUMP_VEL = -685;
const WALL_SLIDE_MAX = 132;
const WALL_JUMP_VX = 355;
const WALL_JUMP_VY = -635;
const CAT_W = 26;
const CAT_H_STAND = 30;
const CAT_H_CROUCH = 20;
const PARTICLE_POOL_SIZE = 120;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTs = 0;
  private time = 0;
  private hitstopTimer = 0;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

  private screenState: GameScreenState = 'TITLE_MENU';
  private mode: GameMode = 'CAMPAIGN';
  private infiniteStream: InfiniteStreamState | null = null;
  private level: LevelDef = LEVELS[0];

  // Cat physics & abilities
  private catX = 110;
  private catY = 540;
  private catVx = 0;
  private catVy = 0;
  private catFacing: 1 | -1 = 1;
  private grounded = false;
  private crouching = false;
  private inShadow = false;
  private inUnderground = false;
  private motor: CatMotorState = 'IDLE';
  private onWallDir: -1 | 0 | 1 = 0;
  private wallJumpLock = 0;
  private wallRegrabCooldown = 0;
  private coyoteTimer = 0;
  private jumpBuffer = 0;
  private rollTimer = 0;
  private hissTimer = 0;
  private invulnTimer = 0;
  private stepSoundTimer = 0;
  private lastSafeX = 110;
  private lastSafeY = 540;

  private lives = 3;
  private maxLives = 3;
  private elapsed = 0;
  private nightVision = false;
  private nightVisionBlend = 0;
  private nightVisionEnergy = 100;
  private meowCooldown = 0;
  private alertsTriggered = 0;
  private distractionsMade = 0;
  private softLandings = 0;
  private collectiblesFound = 0;
  private maxDistanceX = 0;

  private rig: CatRigState;
  private guards: Guard[] = [];
  private props: PushableProp[] = [];
  private spotlights: Spotlight[] = [];
  private lasers: LaserHazard[] = [];
  private collectibles: Collectible[] = [];
  private waves: SoundWave[] = [];
  private particles: Particle[] = [];

  private camX = 0;
  private camY = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private hudSyncTimer = 0;

  // Input & settings state
  private settings: GameSettings = {
    ...DEFAULT_SETTINGS,
    keyBindings: { ...DEFAULT_SETTINGS.keyBindings },
    gamepad: {
      ...DEFAULT_SETTINGS.gamepad,
      bindings: { ...DEFAULT_SETTINGS.gamepad.bindings },
    },
  };
  private keysHeld = new Set<string>();
  private touchHeld = { left: false, right: false, crouch: false, jump: false };
  private gamepadHeld = { left: false, right: false, crouch: false, jump: false };
  private gamepadPrev: Record<ControlAction, boolean> = {
    left: false,
    right: false,
    jump: false,
    crouch: false,
    action: false,
    nightVision: false,
    pause: false,
  };
  private gamepadInfo: GamepadConnectionInfo = DISCONNECTED_GAMEPAD_INFO;
  private gamepadRebinding = false;
  private lastInputDevice: InputDevice = 'keyboard';
  private crouchToggled = false;
  private isRebinding = false;
  private jumpJustPressed = false;
  private actionJustPressed = false;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.rig = createCatRig(this.catX, this.catY);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        life: 0,
        maxLife: 1,
        color: '#f59e0b',
        gravity: 0,
        kind: 'dust',
      });
    }

    this.loadLevel(1, true);
    this.bindEvents();
  }

  private static readonly SECONDARY_KEYS: Record<ControlAction, string[]> = {
    left: ['ArrowLeft', 'KeyA', 'KeyQ'],
    right: ['ArrowRight', 'KeyD'],
    jump: ['ArrowUp', 'Space', 'KeyW'],
    crouch: ['ArrowDown', 'KeyS', 'ShiftLeft', 'ShiftRight'],
    action: [],
    nightVision: [],
    pause: ['Escape', 'KeyP'],
  };

  private isCodeExplicitlyBound(code: string): boolean {
    const bindings = this.settings.keyBindings;
    for (const key of Object.keys(bindings) as ControlAction[]) {
      if (bindings[key].code === code) return true;
    }
    return false;
  }

  private matchesAction(code: string, action: ControlAction): boolean {
    if (this.settings.keyBindings[action].code === code) return true;
    if (!this.settings.allowArrowKeys) return false;
    if (this.isCodeExplicitlyBound(code)) return false;
    return GameEngine.SECONDARY_KEYS[action].includes(code);
  }

  private isActionHeld(action: ControlAction): boolean {
    for (const code of this.keysHeld) {
      if (this.matchesAction(code, action)) return true;
    }
    return false;
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.isRebinding) return;

    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)
    ) {
      e.preventDefault();
    }
    if (e.repeat) return;

    soundEngine.unlock();
    this.setInputDevice('keyboard');
    this.keysHeld.add(e.code);

    if (this.matchesAction(e.code, 'pause')) {
      if (this.screenState === 'PLAYING' || this.screenState === 'PAUSED') {
        this.callbacks.onPauseRequested();
      }
      return;
    }

    if (this.screenState !== 'PLAYING') return;

    if (this.matchesAction(e.code, 'jump')) {
      this.jumpJustPressed = true;
      this.jumpBuffer = 0.125;
    }

    if (this.matchesAction(e.code, 'crouch') && this.settings.crouchMode === 'toggle') {
      this.crouchToggled = !this.crouchToggled;
    }

    if (this.matchesAction(e.code, 'action')) {
      this.actionJustPressed = true;
    }

    if (this.matchesAction(e.code, 'nightVision')) {
      this.toggleNightVision();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
    if (this.isRebinding) return;
    // Variable jump height cut
    if (
      this.matchesAction(e.code, 'jump') &&
      this.catVy < -180 &&
      this.screenState === 'PLAYING'
    ) {
      this.catVy *= 0.54;
    }
  };

  private handleBlur = () => {
    this.keysHeld.clear();
    this.touchHeld = { left: false, right: false, crouch: false, jump: false };
  };

  private setInputDevice(device: InputDevice) {
    if (this.lastInputDevice !== device) {
      this.lastInputDevice = device;
      this.callbacks.onInputDeviceChange?.(device);
    }
  }

  private handleGamepadEvent = () => {
    this.syncGamepadConnection();
  };

  private hasGamepadInfoChanged(next: GamepadConnectionInfo): boolean {
    const prev = this.gamepadInfo;
    return (
      next.connected !== prev.connected ||
      next.status !== prev.status ||
      next.id !== prev.id ||
      next.index !== prev.index ||
      next.errorMessage !== prev.errorMessage ||
      next.slotsChecked !== prev.slotsChecked
    );
  }

  private syncGamepadConnection(): GamepadConnectionInfo {
    const { info: next } = probeGamepads();
    if (this.hasGamepadInfoChanged(next)) {
      this.gamepadInfo = next;
      this.callbacks.onGamepadChange?.(next);
      if (!next.connected) {
        this.resetGamepadHeld();
      }
    }
    return this.gamepadInfo;
  }

  public scanGamepad(): GamepadConnectionInfo {
    const { info } = probeGamepads();
    this.gamepadInfo = info;
    this.callbacks.onGamepadChange?.(info);
    return info;
  }

  private resetGamepadHeld() {
    this.gamepadHeld = { left: false, right: false, crouch: false, jump: false };
    this.gamepadPrev = {
      left: false,
      right: false,
      jump: false,
      crouch: false,
      action: false,
      nightVision: false,
      pause: false,
    };
  }

  private pollGamepad() {
    const { pad, info: nextInfo } = probeGamepads();
    if (this.hasGamepadInfoChanged(nextInfo)) {
      this.gamepadInfo = nextInfo;
      this.callbacks.onGamepadChange?.(nextInfo);
    }

    if (!pad || !this.settings.gamepad.enabled) {
      this.resetGamepadHeld();
      return;
    }

    if (this.gamepadRebinding) {
      this.resetGamepadHeld();
      return;
    }

    const gp = this.settings.gamepad;
    const b = gp.bindings;
    const dz = gp.deadzone;

    const axisX = pad.axes[0] ?? 0;
    const axisY = pad.axes[1] ?? 0;

    const stickLeft = gp.stickEnabled && axisX < -dz;
    const stickRight = gp.stickEnabled && axisX > dz;
    const stickDown = gp.stickEnabled && gp.stickDownCrouch && axisY > Math.max(dz, 0.35);

    const dpadLeft = gp.dpadEnabled && isButtonPressed(pad, 14);
    const dpadRight = gp.dpadEnabled && isButtonPressed(pad, 15);
    const dpadDown = gp.dpadEnabled && isButtonPressed(pad, 13);

    const leftNow = isButtonPressed(pad, b.left) || dpadLeft || stickLeft;
    const rightNow = isButtonPressed(pad, b.right) || dpadRight || stickRight;
    const jumpNow = isButtonPressed(pad, b.jump);
    const crouchNow = isButtonPressed(pad, b.crouch) || stickDown || (b.crouch === 13 && dpadDown);
    const actionNow = isButtonPressed(pad, b.action);
    const nvNow = isButtonPressed(pad, b.nightVision);
    const pauseNow = isButtonPressed(pad, b.pause);

    const anyPressed =
      leftNow || rightNow || jumpNow || crouchNow || actionNow || nvNow || pauseNow;
    if (anyPressed) {
      soundEngine.unlock();
      this.setInputDevice('gamepad');
    }

    // Pause / Resume works in PLAYING & PAUSED
    if (pauseNow && !this.gamepadPrev.pause) {
      if (this.screenState === 'PLAYING' || this.screenState === 'PAUSED') {
        this.callbacks.onPauseRequested();
      } else if (this.screenState === 'TITLE_MENU') {
        this.callbacks.onConfirmRequested?.();
      }
    }

    // Confirm start from Title screen with Jump button (A / Cross)
    if (this.screenState === 'TITLE_MENU' && jumpNow && !this.gamepadPrev.jump) {
      this.callbacks.onConfirmRequested?.();
    }

    if (this.screenState === 'PLAYING') {
      if (jumpNow && !this.gamepadPrev.jump) {
        this.jumpJustPressed = true;
        this.jumpBuffer = 0.125;
      } else if (!jumpNow && this.gamepadPrev.jump && this.catVy < -180) {
        this.catVy *= 0.54;
      }

      if (crouchNow && !this.gamepadPrev.crouch && this.settings.crouchMode === 'toggle') {
        this.crouchToggled = !this.crouchToggled;
      }

      if (actionNow && !this.gamepadPrev.action) {
        this.actionJustPressed = true;
      }

      if (nvNow && !this.gamepadPrev.nightVision) {
        this.toggleNightVision();
      }
    }

    this.gamepadHeld = {
      left: leftNow,
      right: rightNow,
      crouch: crouchNow,
      jump: jumpNow,
    };
    this.gamepadPrev = {
      left: leftNow,
      right: rightNow,
      jump: jumpNow,
      crouch: crouchNow,
      action: actionNow,
      nightVision: nvNow,
      pause: pauseNow,
    };
  }

  private bindEvents() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadEvent);
    window.addEventListener('gamepaddisconnected', this.handleGamepadEvent);
  }

  public destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadEvent);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadEvent);
  }

  public startLoop() {
    if (this.rafId !== null) return;
    this.syncGamepadConnection();
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTs) / 1000;
      this.lastTs = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this.pollGamepad();
      this.step(dt);
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public setViewportSize(width: number, height: number, dpr: number) {
    this.viewW = Math.max(320, width);
    this.viewH = Math.max(320, height);
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
  }

  public setScreenState(state: GameScreenState) {
    this.screenState = state;
    if (state === 'TITLE_MENU') {
      this.loadLevel(1, true);
    }
  }

  public startLevel(levelId: number) {
    soundEngine.unlock();
    this.mode = 'CAMPAIGN';
    this.infiniteStream = null;
    this.loadLevel(levelId, false);
    this.screenState = 'PLAYING';
    this.emitHud();
  }

  public startInfiniteMode() {
    soundEngine.unlock();
    this.mode = 'INFINITE';
    const { level, stream } = createInfiniteLevel();
    this.infiniteStream = stream;
    this.applyLevelInstance(level, false);
    this.streamInfiniteBlocks();
    this.screenState = 'PLAYING';
    this.emitHud();
  }

  public updateSettings(next: GameSettings) {
    this.settings = {
      ...next,
      keyBindings: { ...next.keyBindings },
      gamepad: {
        ...next.gamepad,
        bindings: { ...next.gamepad.bindings },
      },
    };
    soundEngine.setVolume(next.masterVolume);
    if (next.crouchMode === 'hold') {
      this.crouchToggled = false;
    }
    if (this.screenState === 'PLAYING') {
      this.emitHud();
    }
  }

  public setRebinding(active: boolean) {
    this.isRebinding = active;
    if (active) {
      this.keysHeld.clear();
    }
  }

  public setGamepadRebinding(active: boolean) {
    this.gamepadRebinding = active;
    if (active) {
      this.resetGamepadHeld();
    }
  }

  public testGamepadRumble() {
    rumbleGamepad(220, 0.55, 0.8, true);
  }

  public getGamepadInfo(): GamepadConnectionInfo {
    return this.gamepadInfo;
  }

  public setTouchControl(control: 'left' | 'right' | 'crouch' | 'jump', pressed: boolean) {
    soundEngine.unlock();
    if (pressed) {
      this.setInputDevice('touch');
    }
    const prev = this.touchHeld[control];
    this.touchHeld[control] = pressed;
    if (control === 'jump' && pressed && !prev) {
      this.jumpJustPressed = true;
      this.jumpBuffer = 0.125;
    } else if (control === 'jump' && !pressed && prev && this.catVy < -180) {
      this.catVy *= 0.54;
    } else if (control === 'crouch' && pressed && !prev && this.settings.crouchMode === 'toggle') {
      this.crouchToggled = !this.crouchToggled;
    }
  }

  public triggerAction() {
    soundEngine.unlock();
    if (this.screenState === 'PLAYING') {
      this.actionJustPressed = true;
    }
  }

  public toggleNightVision() {
    if (this.screenState !== 'PLAYING') return;
    if (!this.nightVision && this.nightVisionEnergy < 12) return;
    this.nightVision = !this.nightVision;
    soundEngine.playNightVision(this.nightVision);
    this.emitHud();
  }

  private loadLevel(levelId: number, titleMode: boolean) {
    const found = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
    const cloned: LevelDef = {
      ...found,
      platforms: found.platforms.map((p) => ({ ...p })),
      shadows: found.shadows.map((s) => ({ ...s })),
      undergroundZones: found.undergroundZones.map((u) => ({ ...u })),
      props: found.props.map((pr) => ({ ...pr })),
      guards: found.guards.map((g) => ({ ...g })),
      spotlights: found.spotlights.map((sp) => ({ ...sp })),
      lasers: found.lasers.map((ls) => ({ ...ls })),
      collectibles: found.collectibles.map((c) => ({ ...c })),
      hints: found.hints.map((h) => ({ ...h })),
    };
    this.applyLevelInstance(cloned, titleMode);
  }

  private applyLevelInstance(levelInstance: LevelDef, titleMode: boolean) {
    this.level = levelInstance;

    const titleChimney = levelInstance.platforms.find((p) => p.kind === 'chimney');
    this.catX = titleMode && titleChimney ? titleChimney.x + titleChimney.w * 0.5 : levelInstance.spawn.x;
    this.catY = titleMode && titleChimney ? titleChimney.y : levelInstance.spawn.y;
    this.lastSafeX = this.catX;
    this.lastSafeY = this.catY;
    this.maxDistanceX = this.catX;
    this.catVx = 0;
    this.catVy = 0;
    this.catFacing = 1;
    this.grounded = true;
    this.crouching = false;
    this.crouchToggled = false;
    this.inShadow = false;
    this.inUnderground = false;
    this.motor = 'IDLE';
    this.onWallDir = 0;
    this.wallJumpLock = 0;
    this.wallRegrabCooldown = 0;
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;
    this.rollTimer = 0;
    this.hissTimer = 0;
    this.invulnTimer = 0;
    this.lives = this.maxLives;
    this.elapsed = 0;
    this.nightVision = false;
    this.nightVisionBlend = 0;
    this.nightVisionEnergy = 100;
    this.meowCooldown = 0;
    this.alertsTriggered = 0;
    this.distractionsMade = 0;
    this.softLandings = 0;
    this.collectiblesFound = 0;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.waves = [];
    for (const pt of this.particles) pt.active = false;

    this.guards = this.level.guards;
    this.props = this.level.props;
    this.spotlights = this.level.spotlights;
    this.lasers = this.level.lasers;
    this.collectibles = this.level.collectibles;

    resetCatRig(this.rig, this.catX, this.catY);
    this.snapCamera();
  }

  private streamInfiniteBlocks() {
    if (this.mode !== 'INFINITE' || !this.infiniteStream) return;
    while (this.infiniteStream.cursorX < this.camX + this.viewW + 1050) {
      const nextBlock = pickNextInfiniteBlock(this.infiniteStream);
      const res = appendBlockToLevel(
        this.level,
        nextBlock,
        this.infiniteStream.cursorX,
        this.infiniteStream.surfaceY,
        this.infiniteStream.blockIndex
      );
      this.infiniteStream.cursorX = res.nextX;
      this.infiniteStream.surfaceY = res.nextY;
      this.infiniteStream.blockIndex++;
      this.infiniteStream.envStreak++;
      this.infiniteStream.lastKey = nextBlock.key;
    }

    // Prune blocks far behind camera so performance remains flat forever
    const cutoffX = this.camX - 1100;
    if (cutoffX > 400) {
      this.level.platforms = this.level.platforms.filter((p) => p.x + p.w > cutoffX);
      this.level.shadows = this.level.shadows.filter((s) => s.x + s.w > cutoffX);
      this.level.undergroundZones = this.level.undergroundZones.filter((u) => u.x + u.w > cutoffX);
      this.level.props = this.level.props.filter((pr) => pr.originX > cutoffX);
      this.level.guards = this.level.guards.filter((g) => g.patrolMaxX > cutoffX);
      this.level.spotlights = this.level.spotlights.filter((sp) => sp.pivotX > cutoffX - 400);
      this.level.lasers = this.level.lasers.filter((ls) => Math.max(ls.x1, ls.x2) > cutoffX);
      this.level.collectibles = this.level.collectibles.filter((c) => !c.collected && c.x > cutoffX);
      this.level.hints = this.level.hints.filter((h) => h.x > cutoffX);
      this.guards = this.level.guards;
      this.props = this.level.props;
      this.spotlights = this.level.spotlights;
      this.lasers = this.level.lasers;
      this.collectibles = this.level.collectibles;
    }
  }

  private snapCamera() {
    const viewW = this.viewW;
    const viewH = this.viewH;
    this.camX = Math.max(
      0,
      Math.min(this.level.worldWidth - viewW, this.catX - viewW * 0.36)
    );
    this.camY = Math.max(
      0,
      Math.min(this.level.worldHeight - viewH, this.catY - viewH * 0.56)
    );
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    life: number,
    color: string,
    gravity: number,
    kind: Particle['kind']
  ) {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        pt.active = true;
        pt.x = x;
        pt.y = y;
        pt.vx = vx;
        pt.vy = vy;
        pt.size = size;
        pt.life = life;
        pt.maxLife = life;
        pt.color = color;
        pt.gravity = gravity;
        pt.kind = kind;
        return;
      }
    }
  }

  private emitSoundWave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    source: SoundWave['source']
  ) {
    this.waves.push({
      x,
      y,
      radius: 10,
      maxRadius,
      alpha: 0.9,
      color,
      source,
    });

    // Alert/lure guards within radius
    if (source === 'cat_meow' || source === 'prop_break' || source === 'cat_step') {
      for (const g of this.guards) {
        if (g.state === 'STUNNED' || g.state === 'ALERT') continue;
        const gx = g.x;
        const gy = g.y + g.h * 0.5;
        const dist = Math.hypot(gx - x, gy - y);
        if (dist <= maxRadius) {
          g.state = 'SUSPICIOUS';
          g.stateTimer = source === 'cat_meow' ? 3.8 : 4.2;
          g.investigateX = Math.max(g.patrolMinX, Math.min(g.patrolMaxX, x));
          g.alertMeter = Math.max(g.alertMeter, source === 'cat_step' ? 0.45 : 0.25);
          soundEngine.playAlert('suspicious');
          if (source === 'cat_meow' || source === 'prop_break') {
            this.distractionsMade++;
          }
        }
      }
    }
  }

  private triggerShake(intensity: number, duration: number) {
    if (!this.settings.screenShake) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private isHeldLeft() {
    return this.isActionHeld('left') || this.touchHeld.left || this.gamepadHeld.left;
  }

  private isHeldRight() {
    return this.isActionHeld('right') || this.touchHeld.right || this.gamepadHeld.right;
  }

  private isHeldCrouch() {
    if (this.settings.crouchMode === 'toggle') {
      return this.crouchToggled;
    }
    return this.isActionHeld('crouch') || this.touchHeld.crouch || this.gamepadHeld.crouch;
  }

  private step(dt: number) {
    this.time += dt;

    // Ambient twilight motes
    if (Math.random() < 0.22) {
      const viewW = this.viewW;
      const viewH = this.viewH;
      this.spawnParticle(
        this.camX + Math.random() * viewW,
        this.camY + Math.random() * viewH * 0.7,
        -18 - Math.random() * 24,
        8 + Math.random() * 14,
        1.4 + Math.random() * 1.4,
        2.5,
        this.nightVisionBlend > 0.4
          ? 'rgba(110, 231, 183, 0.35)'
          : 'rgba(251, 191, 36, 0.32)',
        0,
        'leaf'
      );
    }

    // Update particles & waves even during hitstop/title
    this.updateParticlesAndWaves(dt);

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    if (this.screenState === 'TITLE_MENU') {
      // Live atmospheric breathing camera & perched silhouette cat
      updateCatRig(this.rig, dt, {
        x: this.catX,
        y: this.catY,
        vx: 0,
        vy: 0,
        facing: 1,
        motor: 'IDLE',
        crouching: false,
        onWallDir: 0,
        threatLevel: 0,
        time: this.time,
      });
      const viewW = this.viewW;
      const viewH = this.viewH;
      const targetCamX = this.catX - viewW * 0.65 + Math.sin(this.time * 0.25) * 45;
      const targetCamY = this.catY - viewH * 0.62 + Math.cos(this.time * 0.2) * 14;
      this.camX += (Math.max(0, targetCamX) - this.camX) * Math.min(1, dt * 2.5);
      this.camY += (Math.max(0, targetCamY) - this.camY) * Math.min(1, dt * 2.5);
      return;
    }

    if (this.screenState !== 'PLAYING') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.elapsed += dt;

    // Night Vision resource & smooth blend
    if (this.nightVision) {
      this.nightVisionEnergy = Math.max(0, this.nightVisionEnergy - dt * 18);
      if (this.nightVisionEnergy <= 0) {
        this.nightVision = false;
        soundEngine.playNightVision(false);
      }
    } else {
      this.nightVisionEnergy = Math.min(100, this.nightVisionEnergy + dt * 14);
    }
    const nvTarget = this.nightVision ? 1 : 0;
    this.nightVisionBlend += (nvTarget - this.nightVisionBlend) * Math.min(1, dt * 10);

    if (this.meowCooldown > 0) this.meowCooldown = Math.max(0, this.meowCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hissTimer > 0) this.hissTimer = Math.max(0, this.hissTimer - dt);

    // 1. Update Cat Physics & Infinite Streaming
    this.updateCat(dt);
    this.maxDistanceX = Math.max(this.maxDistanceX, this.catX);
    if (this.mode === 'INFINITE') {
      this.streamInfiniteBlocks();
    }

    // 2. Update Props (flowerpots/bottles) & Collectibles
    this.updateProps(dt);
    this.updateCollectibles();

    // 3. Update Spotlights, Lasers & Guards
    this.updateSpotlights(dt);
    this.updateLasers();
    this.updateGuards(dt);

    // 4. Handle E key (Push nearby prop OR Meow lure)
    if (this.actionJustPressed) {
      this.actionJustPressed = false;
      this.performCatAction();
    }
    this.jumpJustPressed = false;

    // 5. Check Extraction Goal (Campaign mode)
    const g = this.level.goal;
    if (
      g.w > 0 &&
      this.catX > g.x - 10 &&
      this.catX < g.x + g.w + 10 &&
      this.catY > g.y &&
      this.catY < g.y + g.h + 16
    ) {
      soundEngine.playVictory();
      rumbleGamepad(180, 0.35, 0.5, this.settings.gamepad.vibration);
      this.screenState = 'LEVEL_COMPLETE';
      const timeBonus = Math.max(0, Math.round((this.level.parTime - this.elapsed) * 25));
      const ghostBonus = this.alertsTriggered === 0 ? 500 : 0;
      const score =
        1000 +
        timeBonus +
        ghostBonus +
        this.distractionsMade * 120 +
        this.softLandings * 50 +
        this.collectiblesFound * 150;
      this.callbacks.onLevelComplete({
        levelId: this.level.id,
        elapsed: this.elapsed,
        score,
        alertsTriggered: this.alertsTriggered,
        distractionsMade: this.distractionsMade,
        softLandings: this.softLandings,
        collectiblesFound: this.collectiblesFound,
      });
      return;
    }

    // 6. Update Cat Skeletal Rig
    let maxGuardAlert = 0;
    for (const guard of this.guards) {
      maxGuardAlert = Math.max(maxGuardAlert, guard.alertMeter);
    }
    updateCatRig(this.rig, dt, {
      x: this.catX,
      y: this.catY,
      vx: this.catVx,
      vy: this.catVy,
      facing: this.catFacing,
      motor: this.motor,
      crouching: this.crouching,
      onWallDir: this.onWallDir,
      threatLevel: maxGuardAlert,
      time: this.time,
    });

    // 7. Smooth Look-Ahead Camera
    const viewW = this.viewW;
    const viewH = this.viewH;
    const lookAheadX = this.catFacing * 90 + this.catVx * 0.16;
    const targetCamX = Math.max(
      0,
      Math.min(this.level.worldWidth - viewW, this.catX + lookAheadX - viewW * 0.42)
    );
    const targetCamY = Math.max(
      0,
      Math.min(this.level.worldHeight - viewH, this.catY - viewH * 0.56)
    );
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6.5);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 5.5);

    // 8. Throttled HUD Sync (~15Hz)
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.065) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private canStandUp(): boolean {
    const halfW = CAT_W * 0.5 - 2;
    for (const p of this.level.platforms) {
      if (p.kind === 'beam') continue;
      if (this.catX + halfW > p.x && this.catX - halfW < p.x + p.w) {
        if (p.y + p.h > this.catY - CAT_H_STAND && p.y < this.catY - CAT_H_CROUCH + 2) {
          return false;
        }
      }
    }
    return true;
  }

  private updateCat(dt: number) {
    const left = this.isHeldLeft();
    const right = this.isHeldRight();
    const moveDir = (right ? 1 : 0) - (left ? 1 : 0);
    const wantsCrouch = this.isHeldCrouch();
    if (!wantsCrouch && this.crouching && !this.canStandUp()) {
      this.crouching = true;
    } else {
      this.crouching = wantsCrouch;
    }

    if (this.wallJumpLock > 0) this.wallJumpLock = Math.max(0, this.wallJumpLock - dt);
    if (this.wallRegrabCooldown > 0) {
      this.wallRegrabCooldown = Math.max(0, this.wallRegrabCooldown - dt);
    }
    if (this.coyoteTimer > 0) this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBuffer > 0) this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.rollTimer > 0) this.rollTimer = Math.max(0, this.rollTimer - dt);

    if (moveDir !== 0 && this.wallJumpLock <= 0) {
      this.catFacing = moveDir as 1 | -1;
    }

    // Horizontal acceleration
    if (this.rollTimer > 0) {
      // Maintain smooth cushioned roll burst
      this.catVx = this.catFacing * 410;
    } else if (this.wallJumpLock <= 0) {
      const targetSpeed =
        moveDir * (this.crouching && this.grounded ? PROWL_SPEED : RUN_SPEED);
      const accel = this.grounded ? 2600 : 2200;
      if (this.catVx < targetSpeed) {
        this.catVx = Math.min(targetSpeed, this.catVx + accel * dt);
      } else if (this.catVx > targetSpeed) {
        this.catVx = Math.max(targetSpeed, this.catVx - accel * dt);
      }
    }

    // Gravity & Wall Slide Clamping
    this.catVy = Math.min(MAX_FALL, this.catVy + GRAVITY * dt);
    if (this.onWallDir !== 0 && !this.grounded && this.catVy > WALL_SLIDE_MAX) {
      this.catVy = WALL_SLIDE_MAX;
      if (Math.random() < 0.35) {
        this.spawnParticle(
          this.catX + this.onWallDir * (CAT_W * 0.5),
          this.catY - 18,
          -this.onWallDir * (25 + Math.random() * 40),
          -20 - Math.random() * 30,
          1.7,
          0.25,
          '#fbbf24',
          180,
          'spark'
        );
      }
    }

    // Jump Execution (Ground/Coyote OR Wall-Jump)
    if (this.jumpBuffer > 0) {
      if (this.grounded || this.coyoteTimer > 0) {
        this.catVy = JUMP_VEL;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        this.rollTimer = 0;
        this.rig.squashX = 0.78;
        this.rig.squashY = 1.26;
        soundEngine.playJump(false);
        for (let i = 0; i < 5; i++) {
          this.spawnParticle(
            this.catX + (Math.random() - 0.5) * 14,
            this.catY,
            (Math.random() - 0.5) * 70,
            -20 - Math.random() * 40,
            2.2,
            0.28,
            'rgba(244, 241, 234, 0.45)',
            80,
            'dust'
          );
        }
      } else if (this.onWallDir !== 0) {
        // Wall-Jump! If still holding toward the wall, do an upward claw-scramble hop over the lip;
        // if holding away or neutral, kick across toward the opposite wall.
        const holdingTowardWall =
          (this.onWallDir === 1 && right) || (this.onWallDir === -1 && left);
        if (holdingTowardWall) {
          this.catVx = -this.onWallDir * 175;
          this.catVy = -645;
          this.wallJumpLock = 0.08;
          this.wallRegrabCooldown = 0.18;
        } else {
          this.catVx = -this.onWallDir * WALL_JUMP_VX;
          this.catVy = WALL_JUMP_VY;
          this.catFacing = -this.onWallDir as 1 | -1;
          this.wallJumpLock = 0.13;
          this.wallRegrabCooldown = 0.12;
        }
        this.onWallDir = 0;
        this.jumpBuffer = 0;
        this.rig.squashX = 0.76;
        this.rig.squashY = 1.28;
        soundEngine.playJump(true);
        for (let i = 0; i < 7; i++) {
          this.spawnParticle(
            this.catX,
            this.catY - 14,
            this.catFacing * (40 + Math.random() * 90),
            (Math.random() - 0.5) * 80,
            2.0,
            0.3,
            '#fbbf24',
            220,
            'spark'
          );
        }
      }
    }

    const catH = this.crouching ? CAT_H_CROUCH : CAT_H_STAND;
    const halfW = CAT_W * 0.5;
    const prevY = this.catY;
    const prevVy = this.catVy;
    const wasGrounded = this.grounded;

    // Move Horizontal + Collide
    this.catX += this.catVx * dt;
    this.catX = Math.max(halfW + 10, Math.min(this.level.worldWidth - halfW - 10, this.catX));

    this.onWallDir = 0;
    for (const p of this.level.platforms) {
      if (p.kind === 'beam') continue; // pass-through from side/bottom
      if (
        this.catX + halfW > p.x &&
        this.catX - halfW < p.x + p.w &&
        this.catY > p.y + 4 &&
        this.catY - catH < p.y + p.h
      ) {
        // Check Ledge Vault / Mantle when near top corner of platform!
        if (this.settings.autoMantle && !this.grounded && this.catY - p.y <= 30 && this.catVy > -260) {
          this.catY = p.y;
          this.catVy = 0;
          this.grounded = true;
          this.catX += this.catVx > 0 ? 7 : -7;
          this.rig.squashX = 1.18;
          this.rig.squashY = 0.82;
          soundEngine.playFootstep(true);
          continue;
        }

        if (this.catVx > 0) {
          this.catX = p.x - halfW;
          this.catVx = 0;
          if (
            !this.grounded &&
            this.wallRegrabCooldown <= 0 &&
            this.catVy > -220 &&
            p.h >= 60 &&
            right
          ) {
            this.onWallDir = 1;
          }
        } else if (this.catVx < 0) {
          this.catX = p.x + p.w + halfW;
          this.catVx = 0;
          if (
            !this.grounded &&
            this.wallRegrabCooldown <= 0 &&
            this.catVy > -220 &&
            p.h >= 60 &&
            left
          ) {
            this.onWallDir = -1;
          }
        }
      }
    }

    // Also allow wall-grab if pressing into wall right next to it while airborne
    if (
      !this.grounded &&
      this.onWallDir === 0 &&
      this.wallRegrabCooldown <= 0 &&
      this.catVy > -220
    ) {
      for (const p of this.level.platforms) {
        if (p.kind === 'beam' || p.h < 60) continue;
        if (this.catY > p.y + 10 && this.catY - catH < p.y + p.h - 4) {
          if (right && Math.abs(this.catX + halfW - p.x) <= 3) {
            this.onWallDir = 1;
          } else if (left && Math.abs(this.catX - halfW - (p.x + p.w)) <= 3) {
            this.onWallDir = -1;
          }
        }
      }
    }

    // Move Vertical + Collide
    this.catY += this.catVy * dt;
    this.grounded = false;

    for (const p of this.level.platforms) {
      if (this.catX + halfW - 3 <= p.x || this.catX - halfW + 3 >= p.x + p.w) continue;

      if (p.kind === 'beam') {
        // One-way platform from above
        if (this.catVy >= 0 && prevY <= p.y + 12 && this.catY >= p.y) {
          this.catY = p.y;
          this.catVy = 0;
          this.grounded = true;
        }
        continue;
      }

      // Top landing
      if (this.catVy >= 0 && prevY <= p.y + 10 && this.catY >= p.y) {
        this.catY = p.y;
        this.catVy = 0;
        this.grounded = true;
      } else if (
        this.catVy < 0 &&
        prevY - catH >= p.y + p.h - 10 &&
        this.catY - catH <= p.y + p.h
      ) {
        this.catY = p.y + p.h + catH;
        this.catVy = 0;
      }
    }

    // Landing Impact & Soft Landing (Réception souple)
    if (this.grounded && !wasGrounded) {
      this.coyoteTimer = 0.11;
      const impactVy = prevVy;
      if (impactVy > 220) {
        if (this.crouching) {
          // Silent cushioned cat roll/landing!
          this.softLandings++;
          if (Math.abs(this.catVx) > 85) {
            this.rollTimer = 0.23;
          }
          this.rig.squashX = 1.28;
          this.rig.squashY = 0.72;
          soundEngine.playLanding(true);
        } else {
          this.rig.squashX = 1.32;
          this.rig.squashY = 0.68;
          soundEngine.playLanding(impactVy < 480);
          if (impactVy > 510) {
            // Hard landing emits noise ring!
            this.triggerShake(4.5, 0.14);
            rumbleGamepad(90, 0.28, 0.42, this.settings.gamepad.vibration);
            this.emitSoundWave(this.catX, this.catY, 195, '#f59e0b', 'cat_step');
            for (let i = 0; i < 8; i++) {
              this.spawnParticle(
                this.catX + (Math.random() - 0.5) * 20,
                this.catY,
                (Math.random() - 0.5) * 120,
                -30 - Math.random() * 50,
                2.5,
                0.35,
                'rgba(244, 241, 234, 0.55)',
                150,
                'dust'
              );
            }
          }
        }
      }
    }

    if (this.grounded) {
      this.coyoteTimer = 0.11;
      // Record safe rooftop checkpoint (only on solid roofs, away from edges)
      for (const p of this.level.platforms) {
        if (
          p.kind === 'roof' &&
          Math.abs(this.catY - p.y) < 2 &&
          this.catX > p.x + 28 &&
          this.catX < p.x + p.w - 28
        ) {
          this.lastSafeX = this.catX;
          this.lastSafeY = p.y;
          break;
        }
      }
    }

    // Check Shadow Cover
    this.inShadow = false;
    for (const sh of this.level.shadows) {
      if (
        this.catX > sh.x &&
        this.catX < sh.x + sh.w &&
        this.catY > sh.y + 10 &&
        this.catY <= sh.y + sh.h + 4
      ) {
        this.inShadow = true;
        break;
      }
    }

    // Footstep sound cadence
    if (this.grounded && Math.abs(this.catVx) > 60 && this.rollTimer <= 0) {
      this.stepSoundTimer -= dt;
      if (this.stepSoundTimer <= 0) {
        soundEngine.playFootstep(this.crouching);
        this.stepSoundTimer = this.crouching ? 0.34 : 0.19;
      }
    }

    // Motor State Classification
    if (this.hissTimer > 0) {
      this.motor = 'HISS';
    } else if (this.rollTimer > 0) {
      this.motor = 'ROLL';
    } else if (!this.grounded) {
      if (this.onWallDir !== 0) {
        this.motor = 'WALL_SLIDE';
      } else {
        this.motor = this.catVy < 0 ? 'JUMP' : 'FALL';
      }
    } else if (Math.abs(this.catVx) > 25) {
      this.motor = this.crouching ? 'PROWL' : 'RUN';
    } else {
      this.motor = 'IDLE';
    }

    // Fall into abyss check
    if (this.catY > this.level.worldHeight + 80) {
      this.damageCat('Chute dans le vide', true);
    }
  }

  private getNearbyProp(): PushableProp | null {
    for (const prop of this.props) {
      if (prop.broken || prop.falling) continue;
      const px = prop.x + prop.w * 0.5;
      const py = prop.y + prop.h;
      if (Math.abs(px - this.catX) < 38 && Math.abs(py - this.catY) < 30) {
        return prop;
      }
    }
    return null;
  }

  private performCatAction() {
    const prop = this.getNearbyProp();
    if (prop) {
      // Swipe prop off edge!
      prop.falling = true;
      prop.vx = this.catFacing * 190;
      prop.vy = -125;
      this.rig.squashX = 1.2;
      this.rig.squashY = 0.85;
      soundEngine.playFootstep(false);
      return;
    }

    // Otherwise: Meow Lure!
    if (this.meowCooldown <= 0) {
      this.meowCooldown = 1.8;
      this.rig.meowMouth = 1;
      soundEngine.playMeow();
      this.emitSoundWave(this.catX, this.catY - 18, 295, '#fbbf24', 'cat_meow');
    }
  }

  private updateProps(dt: number) {
    for (const prop of this.props) {
      if (prop.broken) {
        prop.respawnTimer -= dt;
        if (prop.respawnTimer <= 0) {
          prop.broken = false;
          prop.falling = false;
          prop.x = prop.originX;
          prop.y = prop.originY;
          prop.vx = 0;
          prop.vy = 0;
        }
        continue;
      }
      if (!prop.falling) continue;

      prop.vy += GRAVITY * dt;
      prop.x += prop.vx * dt;
      prop.y += prop.vy * dt;

      // Check direct hit on a guard!
      for (const g of this.guards) {
        if (g.state === 'STUNNED') continue;
        if (
          prop.x + prop.w > g.x - 16 &&
          prop.x < g.x + 16 &&
          prop.y + prop.h > g.y &&
          prop.y < g.y + g.h
        ) {
          g.state = 'STUNNED';
          g.stateTimer = 5.0;
          g.alertMeter = 0;
          this.shatterProp(prop, true);
          break;
        }
      }

      if (prop.broken) continue;

      // Check landing on any solid roof below
      for (const plat of this.level.platforms) {
        if (plat.kind === 'beam') continue;
        if (
          prop.x + prop.w > plat.x &&
          prop.x < plat.x + plat.w &&
          prop.y + prop.h >= plat.y &&
          prop.y <= plat.y + 30
        ) {
          this.shatterProp(prop, false);
          break;
        }
      }

      if (prop.y > this.level.worldHeight + 50) {
        prop.broken = true;
        prop.respawnTimer = 10;
      }
    }
  }

  private shatterProp(prop: PushableProp, hitGuard: boolean) {
    prop.broken = true;
    prop.falling = false;
    prop.respawnTimer = 12;
    soundEngine.playShatter();
    this.hitstopTimer = 0.045;
    this.triggerShake(hitGuard ? 7.5 : 4.5, 0.18);
    rumbleGamepad(hitGuard ? 160 : 95, hitGuard ? 0.5 : 0.25, hitGuard ? 0.7 : 0.35, this.settings.gamepad.vibration);

    const cx = prop.x + prop.w * 0.5;
    const cy = prop.y + prop.h * 0.5;
    const col = prop.kind === 'pot' ? '#e07a5f' : '#93c5fd';
    for (let i = 0; i < 14; i++) {
      this.spawnParticle(
        cx,
        cy,
        (Math.random() - 0.5) * 240,
        -60 - Math.random() * 190,
        3 + Math.random() * 3,
        0.55,
        col,
        720,
        'shard'
      );
    }

    this.emitSoundWave(cx, cy, 290, '#f59e0b', 'prop_break');
  }

  private updateSpotlights(dt: number) {
    for (const sp of this.spotlights) {
      sp.currentAngle =
        sp.baseAngle + Math.sin(this.time * sp.sweepSpeed + sp.phase) * sp.sweepAmp;

      // Check spotlight detection on cat
      if (this.invulnTimer > 0) continue;
      if (this.inShadow && this.crouching) continue;

      const targetX = this.catX;
      const targetY = this.catY - 12;
      const dx = targetX - sp.pivotX;
      const dy = targetY - sp.pivotY;
      const dist = Math.hypot(dx, dy);
      if (dist <= sp.length) {
        const angle = Math.atan2(dy, dx);
        const diff = Math.abs(Math.atan2(Math.sin(angle - sp.currentAngle), Math.cos(angle - sp.currentAngle)));
        if (diff <= sp.halfAngle && this.hasLineOfSight(sp.pivotX, sp.pivotY, targetX, targetY)) {
          // Being caught in a spotlight alerts nearby guards!
          for (const g of this.guards) {
            if (g.state === 'STUNNED') continue;
            if (Math.hypot(g.x - targetX, g.y - targetY) < 420) {
              g.alertMeter = Math.min(1, g.alertMeter + dt * 1.85);
              g.investigateX = Math.max(g.patrolMinX, Math.min(g.patrolMaxX, targetX));
              if (g.state === 'PATROL') {
                g.state = 'SUSPICIOUS';
                g.stateTimer = 3.0;
              }
            }
          }
        }
      }
    }
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const steps = 10;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      for (const plat of this.level.platforms) {
        if (plat.kind === 'beam') continue;
        if (px >= plat.x && px <= plat.x + plat.w && py >= plat.y && py <= plat.y + plat.h) {
          return false;
        }
      }
    }
    return true;
  }

  private updateGuards(dt: number) {
    const catTargetX = this.catX;
    const catTargetY = this.catY - (this.crouching ? 10 : 16);

    for (const g of this.guards) {
      if (g.state === 'STUNNED') {
        g.stateTimer -= dt;
        if (g.stateTimer <= 0) {
          g.state = 'PATROL';
          g.alertMeter = 0;
        }
        continue;
      }

      // Check sight to cat
      const eyeX = g.x + g.facing * 8;
      const eyeY = g.y + 14;
      const dx = catTargetX - eyeX;
      const dy = catTargetY - eyeY;
      const dist = Math.hypot(dx, dy);

      let seesCat = false;
      const hiddenInShadow = this.inShadow && this.crouching && dist > 30;
      if (!hiddenInShadow && this.invulnTimer <= 0 && dist <= g.visionRange) {
        const angleToCat = Math.atan2(dy, dx);
        const faceAngle = g.facing === 1 ? 0 : Math.PI;
        const diff = Math.abs(
          Math.atan2(Math.sin(angleToCat - faceAngle), Math.cos(angleToCat - faceAngle))
        );
        if (diff <= g.visionAngle && this.hasLineOfSight(eyeX, eyeY, catTargetX, catTargetY)) {
          seesCat = true;
        }
      }

      if (seesCat) {
        const fillRate = dist < 110 ? 2.8 : 1.45;
        g.alertMeter = Math.min(1, g.alertMeter + dt * fillRate);
        g.investigateX = Math.max(g.patrolMinX, Math.min(g.patrolMaxX, catTargetX));
        if (g.alertMeter >= 1 && g.state !== 'ALERT') {
          g.state = 'ALERT';
          g.stateTimer = 2.4;
          this.alertsTriggered++;
          soundEngine.playAlert('spotted');
          this.damageCat('Repéré par un garde', false);
        } else if (g.state === 'PATROL' && g.alertMeter > 0.15) {
          g.state = 'SUSPICIOUS';
          g.stateTimer = 2.8;
          soundEngine.playAlert('suspicious');
        }
      } else {
        g.alertMeter = Math.max(0, g.alertMeter - dt * 0.55);
      }

      // Guard movement AI
      if (g.state === 'ALERT') {
        g.stateTimer -= dt;
        if (g.stateTimer <= 0) {
          g.state = 'SUSPICIOUS';
          g.stateTimer = 2.5;
        }
      } else if (g.state === 'SUSPICIOUS') {
        g.stateTimer -= dt;
        if (g.investigateX !== null) {
          const diffX = g.investigateX - g.x;
          if (Math.abs(diffX) > 10) {
            g.facing = diffX > 0 ? 1 : -1;
            g.x += g.facing * g.speed * 0.9 * dt;
            g.walkPhase += dt * 7.5;
          }
        }
        if (g.stateTimer <= 0 && !seesCat) {
          g.state = 'PATROL';
          g.investigateX = null;
        }
      } else {
        // PATROL
        g.x += g.facing * g.speed * dt;
        g.walkPhase += dt * 6.5;
        if (g.x >= g.patrolMaxX) {
          g.x = g.patrolMaxX;
          g.facing = -1;
        } else if (g.x <= g.patrolMinX) {
          g.x = g.patrolMinX;
          g.facing = 1;
        }
      }
    }
  }

  private damageCat(reason: string, fellOff: boolean) {
    if (this.invulnTimer > 0 && !fellOff) return;
    this.lives = Math.max(0, this.lives - 1);
    this.invulnTimer = 1.6;
    this.hissTimer = 0.45;
    this.hitstopTimer = 0.05;
    this.triggerShake(9, 0.28);
    rumbleGamepad(260, 0.65, 0.9, this.settings.gamepad.vibration);
    soundEngine.playHit();

      if (this.lives <= 0) {
      this.screenState = 'GAME_OVER';
      this.emitHud();
      const distanceMeters = Math.max(0, Math.round((this.maxDistanceX - this.level.spawn.x) / 28));
      const blocksCleared = this.infiniteStream
        ? Math.max(0, Math.floor((this.maxDistanceX - 40) / 620))
        : 0;
      this.callbacks.onGameOver({
        reason,
        mode: this.mode,
        distanceMeters,
        blocksCleared,
        collectiblesFound: this.collectiblesFound,
      });
      return;
    }

    if (fellOff) {
      this.catX = this.lastSafeX;
      this.catY = this.lastSafeY;
      this.catVx = 0;
      this.catVy = 0;
      this.crouchToggled = false;
      resetCatRig(this.rig, this.catX, this.catY);
    } else {
      // Agile feline recoil leap away from threat
      this.catVy = -380;
      this.catVx = -this.catFacing * 240;
    }
    this.emitHud();
  }

  private updateCollectibles() {
    const catMidY = this.catY - (this.crouching ? 10 : 14);
    for (const col of this.collectibles) {
      if (col.collected) continue;
      if (Math.hypot(col.x - this.catX, col.y - catMidY) < 24) {
        col.collected = true;
        this.collectiblesFound++;
        this.nightVisionEnergy = Math.min(100, this.nightVisionEnergy + 25);
        soundEngine.playCollectible();
        for (let i = 0; i < 8; i++) {
          this.spawnParticle(
            col.x,
            col.y,
            (Math.random() - 0.5) * 140,
            -40 - Math.random() * 90,
            2.4,
            0.38,
            '#fbbf24',
            180,
            'spark'
          );
        }
      }
    }
  }

  private updateLasers() {
    const catH = this.crouching ? CAT_H_CROUCH : CAT_H_STAND;
    const catLeft = this.catX - CAT_W * 0.5 + 4;
    const catRight = this.catX + CAT_W * 0.5 - 4;
    const catTop = this.catY - catH + 2;
    const catBottom = this.catY - 2;

    for (const ls of this.lasers) {
      if (ls.period > 0) {
        const phasePos = ((this.time + ls.phase) % ls.period) / ls.period;
        ls.active = phasePos < ls.duty;
      } else {
        ls.active = true;
      }

      if (!ls.active || this.invulnTimer > 0) continue;

      const minX = Math.min(ls.x1, ls.x2);
      const maxX = Math.max(ls.x1, ls.x2);
      const minY = Math.min(ls.y1, ls.y2);
      const maxY = Math.max(ls.y1, ls.y2);

      if (catRight >= minX && catLeft <= maxX && catBottom >= minY && catTop <= maxY) {
        this.damageCat('Touché par un laser de sécurité', false);
        break;
      }
    }
  }

  private updateParticlesAndWaves(dt: number) {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.radius += 340 * dt;
      w.alpha = 1 - w.radius / w.maxRadius;
      if (w.radius >= w.maxRadius) {
        this.waves.splice(i, 1);
      }
    }
  }

  private emitHud() {
    let maxAlert = 0;
    for (const g of this.guards) {
      maxAlert = Math.max(maxAlert, g.alertMeter);
    }
    const nearProp = this.getNearbyProp();
    let contextHint: string | null = null;
    if (nearProp) {
      const brand = resolveGamepadBrand(this.settings.gamepad, this.gamepadInfo.brand);
      const actLabel =
        this.lastInputDevice === 'gamepad'
          ? formatGamepadButton(this.settings.gamepad.bindings.action, brand)
          : this.settings.keyBindings.action.label;
      contextHint =
        nearProp.kind === 'pot'
          ? `${actLabel} : Pousser le pot`
          : `${actLabel} : Renverser la bouteille`;
    } else if (this.onWallDir !== 0 && !this.grounded) {
      const brand = resolveGamepadBrand(this.settings.gamepad, this.gamepadInfo.brand);
      const jumpLabel =
        this.lastInputDevice === 'gamepad'
          ? formatGamepadButton(this.settings.gamepad.bindings.jump, brand)
          : this.settings.keyBindings.jump.label;
      contextHint = `${jumpLabel} : Bond mural`;
    }

    this.inUnderground = this.level.undergroundZones.some(
      (u) =>
        this.catX >= u.x &&
        this.catX <= u.x + u.w &&
        this.catY >= u.y &&
        this.catY <= u.y + u.h + 24
    );

    const distanceMeters = Math.max(0, Math.round((this.maxDistanceX - this.level.spawn.x) / 28));
    const blocksCleared = this.infiniteStream
      ? Math.max(0, Math.floor((this.maxDistanceX - 40) / 620))
      : 0;

    this.callbacks.onHudUpdate({
      mode: this.mode,
      levelId: this.level.id,
      levelName: this.level.name,
      elapsed: this.elapsed,
      lives: this.lives,
      maxLives: this.maxLives,
      nightVision: this.nightVision,
      nightVisionEnergy: Math.round(this.nightVisionEnergy),
      meowCooldown: this.meowCooldown,
      inShadow: this.inShadow,
      inUnderground: this.inUnderground,
      crouching: this.crouching,
      alertsTriggered: this.alertsTriggered,
      distractionsMade: this.distractionsMade,
      collectiblesFound: this.collectiblesFound,
      maxGuardAlert: maxAlert,
      contextHint,
      softLandings: this.softLandings,
      distanceMeters,
      blocksCleared,
    });
  }

  private draw() {
    const width = this.viewW;
    const height = this.viewH;
    if (width === 0 || height === 0) return;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const shakeX =
      this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
    const shakeY =
      this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

    let maxAlert = 0;
    for (const g of this.guards) {
      maxAlert = Math.max(maxAlert, g.alertMeter);
    }
    const nearProp = this.getNearbyProp();

    renderGameFrame(this.ctx, width, height, {
      level: this.level,
      time: this.time,
      camX: this.camX,
      camY: this.camY,
      shakeX,
      shakeY,
      nightVisionBlend: this.nightVisionBlend,
      cat: {
        x: this.catX,
        y: this.catY,
        vx: this.catVx,
        vy: this.catVy,
        facing: this.catFacing,
        motor: this.motor,
        crouching: this.crouching,
        onWallDir: this.onWallDir,
        inShadow: this.inShadow,
        threatLevel: maxAlert,
        rig: this.rig,
      },
      guards: this.guards,
      props: this.props,
      spotlights: this.spotlights,
      lasers: this.lasers,
      collectibles: this.collectibles,
      waves: this.waves,
      particles: this.particles,
      isTitleScreen: this.screenState === 'TITLE_MENU',
      nearbyPropId: nearProp?.id ?? null,
      showHints: this.settings.showHints,
    });
  }
}
