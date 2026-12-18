import { CatMotorState, Vec2 } from './types';

export interface CatRigState {
  tailNodes: Vec2[];
  tailPrev: Vec2[];
  gaitPhase: number;
  blinkTimer: number;
  isBlinking: boolean;
  squashX: number;
  squashY: number;
  spineArch: number;
  crouchBlend: number;
  wallSlideBlend: number;
  rollAngle: number;
  earPin: number;
  meowMouth: number;
}

const TAIL_SEGMENTS = 7;
const TAIL_LEN = 6.2;

export function createCatRig(x: number, y: number): CatRigState {
  const tailNodes: Vec2[] = [];
  const tailPrev: Vec2[] = [];
  for (let i = 0; i < TAIL_SEGMENTS; i++) {
    const p = { x: x - i * TAIL_LEN, y: y - 10 - i * 1.5 };
    tailNodes.push({ ...p });
    tailPrev.push({ ...p });
  }
  return {
    tailNodes,
    tailPrev,
    gaitPhase: 0,
    blinkTimer: 2.5,
    isBlinking: false,
    squashX: 1,
    squashY: 1,
    spineArch: 0,
    crouchBlend: 0,
    wallSlideBlend: 0,
    rollAngle: 0,
    earPin: 0,
    meowMouth: 0,
  };
}

export function resetCatRig(rig: CatRigState, x: number, y: number) {
  for (let i = 0; i < TAIL_SEGMENTS; i++) {
    rig.tailNodes[i].x = x - i * TAIL_LEN;
    rig.tailNodes[i].y = y - 10 - i * 1.5;
    rig.tailPrev[i].x = rig.tailNodes[i].x;
    rig.tailPrev[i].y = rig.tailNodes[i].y;
  }
  rig.squashX = 1;
  rig.squashY = 1;
  rig.spineArch = 0;
  rig.crouchBlend = 0;
  rig.wallSlideBlend = 0;
  rig.rollAngle = 0;
  rig.earPin = 0;
  rig.meowMouth = 0;
}

export interface CatUpdateParams {
  x: number;
  y: number; // bottom center of cat hitbox
  vx: number;
  vy: number;
  facing: 1 | -1;
  motor: CatMotorState;
  crouching: boolean;
  onWallDir: -1 | 0 | 1;
  threatLevel: number; // 0..1
  time: number;
}

export function updateCatRig(rig: CatRigState, dt: number, p: CatUpdateParams) {
  const speed = Math.abs(p.vx);

  // Smooth spring recovery on squash/stretch
  rig.squashX += (1 - rig.squashX) * Math.min(1, dt * 14);
  rig.squashY += (1 - rig.squashY) * Math.min(1, dt * 14);

  // Crouch & wall-slide blends
  const targetCrouch = p.crouching ? 1 : 0;
  rig.crouchBlend += (targetCrouch - rig.crouchBlend) * Math.min(1, dt * 16);

  const targetWall = p.motor === 'WALL_SLIDE' ? 1 : 0;
  rig.wallSlideBlend += (targetWall - rig.wallSlideBlend) * Math.min(1, dt * 18);

  // Spine arch (threatened hiss or start of leap)
  const targetArch = p.motor === 'HISS' ? 1 : p.threatLevel > 0.65 ? 0.55 : 0;
  rig.spineArch += (targetArch - rig.spineArch) * Math.min(1, dt * 12);

  // Ear pinning at high speed, wall-slide, or threat
  const targetEarPin =
    p.motor === 'WALL_SLIDE' || p.threatLevel > 0.5 ? 0.85 : Math.min(0.65, speed / 420);
  rig.earPin += (targetEarPin - rig.earPin) * Math.min(1, dt * 12);

  if (rig.meowMouth > 0) {
    rig.meowMouth = Math.max(0, rig.meowMouth - dt * 2.8);
  }

  // Roll spin
  if (p.motor === 'ROLL') {
    rig.rollAngle += dt * 18 * p.facing;
  } else {
    rig.rollAngle = 0;
  }

  // Gait phase advances smoothly with horizontal velocity
  if (p.motor === 'RUN' || p.motor === 'PROWL') {
    const rate = p.motor === 'PROWL' ? 7.5 : 4.2 + (speed / 360) * 10.5;
    rig.gaitPhase = (rig.gaitPhase + dt * rate) % (Math.PI * 2);
  } else {
    rig.gaitPhase = (rig.gaitPhase + dt * 1.4) % (Math.PI * 2);
  }

  // Blinking
  rig.blinkTimer -= dt;
  if (rig.blinkTimer <= 0) {
    if (!rig.isBlinking) {
      rig.isBlinking = true;
      rig.blinkTimer = 0.11;
    } else {
      rig.isBlinking = false;
      rig.blinkTimer = 2.2 + Math.random() * 3.4;
    }
  }

  // Tail base anchor in world space
  const hipOffset = -11 * p.facing;
  const hipY =
    p.y -
    (p.motor === 'WALL_SLIDE' ? 22 : 16 - rig.crouchBlend * 5 + rig.spineArch * 4);
  const anchorX = p.x + (p.motor === 'WALL_SLIDE' ? -p.onWallDir * 4 : hipOffset);
  const anchorY = hipY;

  rig.tailNodes[0].x = anchorX;
  rig.tailNodes[0].y = anchorY;
  rig.tailPrev[0].x = anchorX;
  rig.tailPrev[0].y = anchorY;

  // Verlet integration for tail segments
  const sway = Math.sin(p.time * 3.2) * 38;
  const windX = -p.facing * (28 + speed * 0.22);
  const liftY = p.motor === 'PROWL' ? 14 : p.motor === 'IDLE' ? -45 : -25;

  for (let i = 1; i < TAIL_SEGMENTS; i++) {
    const node = rig.tailNodes[i];
    const prev = rig.tailPrev[i];
    const vx = (node.x - prev.x) * 0.84;
    const vy = (node.y - prev.y) * 0.84;
    prev.x = node.x;
    prev.y = node.y;

    const wave = Math.sin(p.time * 4.5 - i * 0.75) * (p.motor === 'IDLE' ? 55 : 28);
    const fx = windX + (p.motor === 'WALL_SLIDE' ? -p.onWallDir * 55 : 0);
    const fy = liftY + sway * 0.2 + wave * 0.35;

    node.x += vx + fx * dt * dt * 16;
    node.y += vy + fy * dt * dt * 16;
  }

  // Distance constraints (4 iterations for crisp whip tension)
  for (let iter = 0; iter < 4; iter++) {
    rig.tailNodes[0].x = anchorX;
    rig.tailNodes[0].y = anchorY;
    for (let i = 0; i < TAIL_SEGMENTS - 1; i++) {
      const a = rig.tailNodes[i];
      const b = rig.tailNodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const diff = (dist - TAIL_LEN) / dist;
      if (i === 0) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else {
        a.x += dx * diff * 0.45;
        a.y += dy * diff * 0.45;
        b.x -= dx * diff * 0.55;
        b.y -= dy * diff * 0.55;
      }
    }
  }
}

/**
 * Analytical 2-bone Inverse Kinematics solver for feline legs
 */
function solveTwoBoneIK(
  rootX: number,
  rootY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  bendDir: number
): { jointX: number; jointY: number; endX: number; endY: number } {
  let dx = targetX - rootX;
  let dy = targetY - rootY;
  const maxReach = (len1 + len2) * 0.985;
  const minReach = Math.abs(len1 - len2) + 0.5;
  let dist = Math.hypot(dx, dy);

  if (dist < 0.001) {
    dx = 0;
    dy = minReach;
    dist = minReach;
  }
  if (dist > maxReach) {
    dx = (dx / dist) * maxReach;
    dy = (dy / dist) * maxReach;
    dist = maxReach;
  } else if (dist < minReach) {
    dx = (dx / dist) * minReach;
    dy = (dy / dist) * minReach;
    dist = minReach;
  }

  const cosAngle = Math.max(
    -1,
    Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist))
  );
  const baseAngle = Math.atan2(dy, dx);
  const angle = baseAngle + bendDir * Math.acos(cosAngle);

  const jointX = rootX + Math.cos(angle) * len1;
  const jointY = rootY + Math.sin(angle) * len1;

  return {
    jointX,
    jointY,
    endX: rootX + dx,
    endY: rootY + dy,
  };
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  jx: number,
  jy: number,
  ex: number,
  ey: number,
  upperW: number,
  lowerW: number,
  fill: string,
  rimColor?: string
) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (rimColor) {
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = upperW + 1.5;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(jx, jy);
    ctx.stroke();
  }

  ctx.strokeStyle = fill;
  ctx.lineWidth = upperW;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(jx, jy);
  ctx.stroke();

  ctx.lineWidth = lowerW;
  ctx.beginPath();
  ctx.moveTo(jx, jy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Delicate paw pad
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(ex, ey, lowerW * 0.85, lowerW * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCatVector(
  ctx: CanvasRenderingContext2D,
  rig: CatRigState,
  p: CatUpdateParams,
  nightVision: number,
  inShadow: boolean
) {
  const catFill = inShadow ? '#050508' : '#08080c';
  const farLegFill = '#111118';
  const rimStroke =
    nightVision > 0.2
      ? `rgba(110, 231, 183, ${0.35 + nightVision * 0.45})`
      : inShadow
        ? 'rgba(245, 158, 11, 0.22)'
        : 'rgba(229, 132, 82, 0.26)';

  // 1. Draw Verlet Tail first (behind hip)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Subtle rim on tail
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.moveTo(rig.tailNodes[0].x, rig.tailNodes[0].y);
  for (let i = 1; i < rig.tailNodes.length - 1; i++) {
    const xc = (rig.tailNodes[i].x + rig.tailNodes[i + 1].x) * 0.5;
    const yc = (rig.tailNodes[i].y + rig.tailNodes[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(rig.tailNodes[i].x, rig.tailNodes[i].y, xc, yc);
  }
  const last = rig.tailNodes[rig.tailNodes.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();

  ctx.strokeStyle = catFill;
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.restore();

  // 2. Roll silhouette mode (cushioned soft landing spin)
  if (p.motor === 'ROLL') {
    ctx.save();
    ctx.translate(p.x, p.y - 12);
    ctx.rotate(rig.rollAngle);
    ctx.fillStyle = catFill;
    ctx.strokeStyle = rimStroke;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Tucked ears silhouette
    ctx.beginPath();
    ctx.moveTo(7, -8);
    ctx.lineTo(13, -13);
    ctx.lineTo(12, -4);
    ctx.fill();
    ctx.restore();
    return;
  }

  // 3. Articulated Feline Body & 4 IK Legs in Local Cat Space
  ctx.save();
  ctx.translate(p.x, p.y);

  // Wall slide rotation
  if (rig.wallSlideBlend > 0.05) {
    const wallAngle = p.onWallDir === 1 ? -Math.PI * 0.43 : Math.PI * 0.43;
    ctx.translate(0, -16 * rig.wallSlideBlend);
    ctx.rotate(wallAngle * rig.wallSlideBlend);
    ctx.translate(0, 16 * rig.wallSlideBlend);
  } else {
    // Airborne pitch from vertical velocity
    const airPitch =
      p.motor === 'JUMP' || p.motor === 'FALL'
        ? Math.max(-0.42, Math.min(0.42, (p.vy / 850) * 0.42)) * p.facing
        : 0;
    ctx.rotate(airPitch);
  }

  ctx.scale(p.facing * rig.squashX, rig.squashY);

  const speedNorm = Math.min(1, Math.abs(p.vx) / 360);
  const crouchDrop = rig.crouchBlend * 6.5;
  const breath = Math.sin(p.time * 2.6) * 0.7;

  // Torso anchors in local space (x=0 is center, y=0 is ground paw line)
  const shoulderX = 11 + speedNorm * 2.5;
  const shoulderY = -17.5 + crouchDrop + breath * 0.4;
  const hipX = -11 - speedNorm * 2.5;
  const hipY = -16.5 + crouchDrop * 0.75 - rig.spineArch * 5 + breath * 0.25;
  const midBackX = -0.5;
  const midBackY = -18.5 + crouchDrop * 0.9 - rig.spineArch * 8;

  // Calculate IK paw targets
  const phase = rig.gaitPhase;
  let flTarget: Vec2;
  let frTarget: Vec2;
  let hlTarget: Vec2;
  let hrTarget: Vec2;

  if (p.motor === 'WALL_SLIDE') {
    flTarget = { x: 15, y: -3 };
    frTarget = { x: 17, y: -6 };
    hlTarget = { x: -13, y: -1 };
    hrTarget = { x: -16, y: -4 };
  } else if (p.motor === 'JUMP' || p.motor === 'FALL') {
    const reach = p.vy < 0 ? 1 : -1;
    flTarget = { x: 17 + reach * 3, y: p.vy < 0 ? -12 : -3 };
    frTarget = { x: 14 + reach * 3, y: p.vy < 0 ? -9 : -2 };
    hlTarget = { x: -19, y: p.vy < 0 ? -5 : -9 };
    hrTarget = { x: -16, y: p.vy < 0 ? -3 : -7 };
  } else if (p.motor === 'RUN') {
    // Rotary feline gallop
    const stride = 11 * speedNorm + 4;
    const lift = 7.5;
    flTarget = {
      x: 10 + Math.cos(phase) * stride,
      y: Math.min(0, -Math.sin(phase) * lift),
    };
    frTarget = {
      x: 10 + Math.cos(phase + 0.55) * stride,
      y: Math.min(0, -Math.sin(phase + 0.55) * lift),
    };
    hlTarget = {
      x: -11 + Math.cos(phase + Math.PI) * stride,
      y: Math.min(0, -Math.sin(phase + Math.PI) * lift),
    };
    hrTarget = {
      x: -11 + Math.cos(phase + Math.PI + 0.55) * stride,
      y: Math.min(0, -Math.sin(phase + Math.PI + 0.55) * lift),
    };
  } else if (p.motor === 'PROWL') {
    const stride = 7;
    flTarget = {
      x: 11 + Math.cos(phase) * stride,
      y: Math.min(0, -Math.sin(phase) * 3.5),
    };
    frTarget = {
      x: 11 + Math.cos(phase + Math.PI) * stride,
      y: Math.min(0, -Math.sin(phase + Math.PI) * 3.5),
    };
    hlTarget = {
      x: -11 + Math.cos(phase + Math.PI * 0.5) * stride,
      y: Math.min(0, -Math.sin(phase + Math.PI * 0.5) * 3.5),
    };
    hrTarget = {
      x: -11 + Math.cos(phase + Math.PI * 1.5) * stride,
      y: Math.min(0, -Math.sin(phase + Math.PI * 1.5) * 3.5),
    };
  } else {
    // IDLE
    flTarget = { x: 11, y: 0 };
    frTarget = { x: 8.5, y: 0 };
    hlTarget = { x: -11, y: 0 };
    hrTarget = { x: -13.5, y: 0 };
  }

  // Solve 2-bone IK (feline anatomy: front elbow bends backward (-1), hind hock bends forward/back (+1))
  const flIK = solveTwoBoneIK(shoulderX, shoulderY + 2, flTarget.x, flTarget.y, 10, 9.5, -1);
  const frIK = solveTwoBoneIK(shoulderX - 1, shoulderY + 2, frTarget.x, frTarget.y, 10, 9.5, -1);
  const hlIK = solveTwoBoneIK(hipX, hipY + 1, hlTarget.x, hlTarget.y, 10.5, 10, 1);
  const hrIK = solveTwoBoneIK(hipX - 1, hipY + 1, hrTarget.x, hrTarget.y, 10.5, 10, 1);

  // Far-side legs (drawn behind torso)
  drawLimb(ctx, hipX - 1, hipY + 1, hrIK.jointX, hrIK.jointY, hrIK.endX, hrIK.endY, 4.4, 3.0, farLegFill);
  drawLimb(ctx, shoulderX - 1, shoulderY + 2, frIK.jointX, frIK.jointY, frIK.endX, frIK.endY, 3.9, 2.8, farLegFill);

  // Sleek vector torso silhouette
  ctx.fillStyle = catFill;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.1;

  ctx.beginPath();
  ctx.moveTo(hipX - 4, hipY);
  // Top spine curve
  ctx.quadraticCurveTo(midBackX, midBackY - 5, shoulderX + 3, shoulderY - 4.5);
  // Chest curve
  ctx.quadraticCurveTo(shoulderX + 7, shoulderY + 1, shoulderX + 2, shoulderY + 5.5);
  // Belly curve (tucked waist)
  ctx.quadraticCurveTo(midBackX + 1, midBackY + 5.2, hipX + 1, hipY + 5);
  // Haunch
  ctx.quadraticCurveTo(hipX - 5, hipY + 4, hipX - 4, hipY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Near-side legs (drawn in front of torso)
  drawLimb(ctx, hipX, hipY + 1, hlIK.jointX, hlIK.jointY, hlIK.endX, hlIK.endY, 4.6, 3.1, catFill, rimStroke);
  drawLimb(ctx, shoulderX, shoulderY + 2, flIK.jointX, flIK.jointY, flIK.endX, flIK.endY, 4.1, 2.9, catFill, rimStroke);

  // Neck & Sculpted Feline Head
  const headX = shoulderX + 7 + rig.crouchBlend * 2.5;
  const headY = shoulderY - 6 + rig.crouchBlend * 3.5 + breath * 0.4;

  // Neck bridge
  ctx.fillStyle = catFill;
  ctx.beginPath();
  ctx.moveTo(shoulderX - 1, shoulderY - 4);
  ctx.lineTo(headX - 3, headY + 2);
  ctx.lineTo(headX + 2, headY + 5);
  ctx.lineTo(shoulderX + 5, shoulderY + 3);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.translate(headX, headY);
  const headTilt =
    p.motor === 'PROWL' ? 0.12 : p.motor === 'JUMP' ? -0.14 : p.motor === 'HISS' ? -0.18 : 0;
  ctx.rotate(headTilt);

  // Head cranium + muzzle
  ctx.fillStyle = catFill;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 0, 7.2, 6.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Muzzle snout
  ctx.beginPath();
  ctx.ellipse(5.8, 1.3, 3.6, 2.7, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Meow open mouth silhouette
  if (rig.meowMouth > 0.05) {
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.ellipse(6.5, 2.6, 2.1, 1.8 * rig.meowMouth, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pointed Ears (rotate back when pinned)
  const earBack = -rig.earPin * 0.55;
  ctx.fillStyle = catFill;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1;

  // Back ear
  ctx.save();
  ctx.translate(-1.5, -4.5);
  ctx.rotate(earBack - 0.15);
  ctx.beginPath();
  ctx.moveTo(-2.5, 1);
  ctx.lineTo(-1, -7.2);
  ctx.lineTo(3, 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Front ear
  ctx.save();
  ctx.translate(1.5, -4.2);
  ctx.rotate(earBack);
  ctx.beginPath();
  ctx.moveTo(-2.5, 1);
  ctx.lineTo(0.2, -7.5);
  ctx.lineTo(3.2, 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Glowing Feline Eye (slanted almond)
  if (!rig.isBlinking) {
    const eyeColor = nightVision > 0.25 ? '#6ee7b7' : '#fbbf24';
    ctx.save();
    ctx.fillStyle = eyeColor;
    ctx.shadowColor = eyeColor;
    ctx.shadowBlur = nightVision > 0.25 ? 10 : 6;
    ctx.beginPath();
    ctx.ellipse(3.6, -0.6, 2.1, 1.25, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // Vertical feline pupil slit
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#050508';
    ctx.beginPath();
    ctx.ellipse(3.8, -0.6, 0.45, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Subtle whisker strokes
  ctx.strokeStyle = 'rgba(244, 241, 234, 0.26)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(6.5, 1.1);
  ctx.lineTo(13.5, 0.2);
  ctx.moveTo(6.5, 2.0);
  ctx.lineTo(13.2, 2.7);
  ctx.stroke();

  ctx.restore(); // head
  ctx.restore(); // cat local
}
