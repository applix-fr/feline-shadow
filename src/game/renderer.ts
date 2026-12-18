import { CatRigState, drawCatVector } from './catAnimation';
import {
  CatMotorState,
  Collectible,
  Guard,
  LaserHazard,
  LevelDef,
  Particle,
  Platform,
  PushableProp,
  SoundWave,
  Spotlight,
} from './types';

export interface RenderState {
  level: LevelDef;
  time: number;
  camX: number;
  camY: number;
  shakeX: number;
  shakeY: number;
  nightVisionBlend: number;
  cat: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: 1 | -1;
    motor: CatMotorState;
    crouching: boolean;
    onWallDir: -1 | 0 | 1;
    inShadow: boolean;
    threatLevel: number;
    rig: CatRigState;
  };
  guards: Guard[];
  props: PushableProp[];
  spotlights: Spotlight[];
  lasers: LaserHazard[];
  collectibles: Collectible[];
  waves: SoundWave[];
  particles: Particle[];
  isTitleScreen: boolean;
  nearbyPropId: string | null;
  showHints: boolean;
}

interface BuildingLayer {
  x: number;
  w: number;
  h: number;
  roofType: 'flat' | 'gable' | 'spire';
  windows: { rx: number; ry: number; lit: boolean }[];
}

function generateSkyline(seed: number, count: number, span: number, minH: number, maxH: number): BuildingLayer[] {
  const out: BuildingLayer[] = [];
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  let cursor = -300;
  for (let i = 0; i < count; i++) {
    const w = 65 + rand() * 115;
    const h = minH + rand() * (maxH - minH);
    const r = rand();
    const roofType = r < 0.6 ? 'flat' : r < 0.85 ? 'gable' : 'spire';
    const windows: { rx: number; ry: number; lit: boolean }[] = [];
    const cols = Math.floor((w - 18) / 18);
    const rows = Math.floor((h - 30) / 24);
    for (let c = 0; c < cols; c++) {
      for (let rw = 0; rw < rows; rw++) {
        if (rand() < 0.24) {
          windows.push({ rx: 10 + c * 18, ry: 18 + rw * 24, lit: rand() < 0.72 });
        }
      }
    }
    out.push({ x: cursor, w, h, roofType, windows });
    cursor += w - 8 + rand() * (span / count);
  }
  return out;
}

const SKY_FAR = generateSkyline(42, 34, 2400, 120, 320);
const SKY_MID = generateSkyline(1337, 28, 2600, 90, 230);

function raycastPlatforms(
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
  platforms: Platform[]
): { x: number; y: number } {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let bestT = maxDist;

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.kind === 'beam') continue;
    // Ray vs AABB slab test
    const invX = dx !== 0 ? 1 / dx : 1e9;
    const invY = dy !== 0 ? 1 / dy : 1e9;
    const t1 = (p.x - ox) * invX;
    const t2 = (p.x + p.w - ox) * invX;
    const t3 = (p.y - oy) * invY;
    const t4 = (p.y + p.h - oy) * invY;

    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));

    if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < bestT) {
      bestT = tmin;
    }
  }

  return { x: ox + dx * bestT, y: oy + dy * bestT };
}

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: RenderState
) {
  const nv = state.nightVisionBlend;

  // 1. Twilight Sky Gradient (shifts cleanly to obsidian-emerald under Night Vision)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  if (nv < 0.5) {
    skyGrad.addColorStop(0, '#120a21');
    skyGrad.addColorStop(0.45, '#3b1837');
    skyGrad.addColorStop(0.8, '#9e3e3d');
    skyGrad.addColorStop(1, '#e17e45');
  } else {
    skyGrad.addColorStop(0, '#040a10');
    skyGrad.addColorStop(0.6, '#091b22');
    skyGrad.addColorStop(1, '#102e2e');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Crescent Moon & Dusk Stars
  const moonX = width * 0.78 - state.camX * 0.025;
  const moonY = height * 0.19 - state.camY * 0.02;
  ctx.save();
  ctx.fillStyle = nv > 0.4 ? '#a7f3d0' : '#fde68a';
  ctx.shadowColor = nv > 0.4 ? '#34d399' : '#f59e0b';
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = nv > 0.4 ? '#050d14' : '#25112c';
  ctx.beginPath();
  ctx.arc(moonX - 9, moonY - 5, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle twilight stars in upper sky
  ctx.fillStyle = nv > 0.4 ? 'rgba(167, 243, 208, 0.55)' : 'rgba(253, 230, 138, 0.45)';
  for (let i = 0; i < 28; i++) {
    const sx = ((i * 197 + 50) % (width + 100)) - ((state.camX * 0.015) % 100);
    const sy = ((i * 89 + 25) % (height * 0.42));
    const twinkle = 0.6 + 0.4 * Math.sin(state.time * 2 + i);
    ctx.globalAlpha = twinkle * 0.6;
    ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1.3, i % 3 === 0 ? 2 : 1.3);
  }
  ctx.globalAlpha = 1;

  // 3. Parallax City Skylines (Far & Mid)
  const drawSkyline = (layers: BuildingLayer[], factor: number, fill: string, windowCol: string) => {
    ctx.save();
    const offset = -state.camX * factor;
    const baseY = height + 40 - state.camY * (factor * 0.45);
    for (const b of layers) {
      const bx = b.x + offset;
      if (bx + b.w < -100 || bx > width + 100) continue;
      const by = baseY - b.h;
      ctx.fillStyle = fill;
      ctx.fillRect(bx, by, b.w, b.h + 160);
      if (b.roofType === 'gable') {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + b.w * 0.5, by - 22);
        ctx.lineTo(bx + b.w, by);
        ctx.closePath();
        ctx.fill();
      } else if (b.roofType === 'spire') {
        ctx.fillRect(bx + b.w * 0.5 - 2, by - 36, 4, 36);
      }

      if (nv < 0.5) {
        ctx.fillStyle = windowCol;
        for (const win of b.windows) {
          ctx.fillRect(bx + win.rx, by + win.ry, 6, 9);
        }
      }
    }
    ctx.restore();
  };

  drawSkyline(
    SKY_FAR,
    0.12,
    nv > 0.4 ? 'rgba(6, 20, 24, 0.85)' : 'rgba(28, 13, 38, 0.72)',
    'rgba(245, 158, 11, 0.22)'
  );
  drawSkyline(
    SKY_MID,
    0.26,
    nv > 0.4 ? '#051418' : '#140b1d',
    'rgba(251, 191, 36, 0.28)'
  );

  // 4. World Space Transform
  ctx.save();
  ctx.translate(-state.camX + state.shakeX, -state.camY + state.shakeY);

  const { level } = state;

  // Subterranean / Underground Cellar Backdrop Zones
  for (const uz of level.undergroundZones) {
    ctx.save();
    ctx.fillStyle = nv > 0.4 ? '#07171a' : '#120d1a';
    ctx.fillRect(uz.x, uz.y, uz.w, uz.h + 12);

    // Subtle subterranean masonry / pipe grid
    ctx.strokeStyle =
      nv > 0.4 ? 'rgba(52, 211, 153, 0.12)' : 'rgba(245, 158, 11, 0.07)';
    ctx.lineWidth = 1;
    for (let bx = uz.x + 24; bx < uz.x + uz.w; bx += 56) {
      ctx.beginPath();
      ctx.moveTo(bx, uz.y);
      ctx.lineTo(bx, uz.y + uz.h);
      ctx.stroke();
    }
    for (let by = uz.y + 32; by < uz.y + uz.h; by += 36) {
      ctx.beginPath();
      ctx.moveTo(uz.x, by);
      ctx.lineTo(uz.x + uz.w, by);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Background Shadow Zones (architectural rooftop alcoves/vents where cat hides)
  for (const sh of level.shadows) {
    ctx.save();
    ctx.fillStyle = nv > 0.4 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(5, 4, 9, 0.78)';
    ctx.fillRect(sh.x, sh.y, sh.w, sh.h);
    // Rooftop vent slats silhouette
    ctx.fillStyle = nv > 0.4 ? 'rgba(52, 211, 153, 0.26)' : 'rgba(15, 12, 22, 0.9)';
    for (let vy = sh.y + 12; vy < sh.y + sh.h - 12; vy += 14) {
      ctx.fillRect(sh.x + 12, vy, sh.w - 24, 5);
    }
    ctx.strokeStyle =
      nv > 0.4 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(245, 158, 11, 0.15)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sh.x, sh.y, sh.w, sh.h);
    ctx.restore();
  }

  // Sweeping Spotlights (drawn behind foreground silhouettes)
  for (const sp of state.spotlights) {
    const endL = raycastPlatforms(
      sp.pivotX,
      sp.pivotY,
      sp.currentAngle - sp.halfAngle,
      sp.length,
      level.platforms
    );
    const endC = raycastPlatforms(
      sp.pivotX,
      sp.pivotY,
      sp.currentAngle,
      sp.length,
      level.platforms
    );
    const endR = raycastPlatforms(
      sp.pivotX,
      sp.pivotY,
      sp.currentAngle + sp.halfAngle,
      sp.length,
      level.platforms
    );

    const grad = ctx.createRadialGradient(sp.pivotX, sp.pivotY, 10, sp.pivotX, sp.pivotY, sp.length);
    grad.addColorStop(0, nv > 0.4 ? 'rgba(248, 113, 113, 0.42)' : 'rgba(253, 224, 71, 0.28)');
    grad.addColorStop(1, 'rgba(253, 224, 71, 0)');

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sp.pivotX, sp.pivotY);
    ctx.lineTo(endL.x, endL.y);
    ctx.lineTo(endC.x, endC.y);
    ctx.lineTo(endR.x, endR.y);
    ctx.closePath();
    ctx.fill();

    // Lamp fixture silhouette
    ctx.fillStyle = '#09090d';
    ctx.beginPath();
    ctx.arc(sp.pivotX, sp.pivotY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Guard Raycasted Vision Cones
  for (const g of state.guards) {
    if (g.state === 'STUNNED') continue;
    const eyeX = g.x + g.facing * 8;
    const eyeY = g.y + 14;
    const baseA = g.facing === 1 ? 0 : Math.PI;
    const rays = 14;

    ctx.save();
    const coneCol =
      g.state === 'ALERT'
        ? 'rgba(239, 68, 68, 0.34)'
        : g.state === 'SUSPICIOUS'
          ? 'rgba(245, 158, 11, 0.28)'
          : nv > 0.4
            ? 'rgba(52, 211, 153, 0.24)'
            : 'rgba(245, 158, 11, 0.14)';

    ctx.fillStyle = coneCol;
    ctx.beginPath();
    ctx.moveTo(eyeX, eyeY);
    for (let r = 0; r <= rays; r++) {
      const a = baseA - g.visionAngle + (r / rays) * (g.visionAngle * 2);
      const hit = raycastPlatforms(eyeX, eyeY, a, g.visionRange, level.platforms);
      ctx.lineTo(hit.x, hit.y);
    }
    ctx.closePath();
    ctx.fill();

    if (nv > 0.3) {
      ctx.strokeStyle =
        g.state === 'ALERT'
          ? 'rgba(239, 68, 68, 0.65)'
          : 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Extraction Goal Beacon (only when goal.w > 0, hidden in Infinite Mode)
  if (level.goal.w > 0) {
    const g = level.goal;
    const pulse = 0.75 + 0.25 * Math.sin(state.time * 3.5);
    ctx.save();
    const gx = g.x + g.w * 0.5;
    const gy = g.y + g.h * 0.5;
    const glow = ctx.createRadialGradient(gx, gy, 8, gx, gy, 90);
    glow.addColorStop(0, `rgba(251, 191, 36, ${0.42 * pulse})`);
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(gx, gy, 90, 0, Math.PI * 2);
    ctx.fill();

    // Archway silhouette with warm golden interior
    ctx.fillStyle = '#09090d';
    ctx.beginPath();
    ctx.roundRect(g.x - 6, g.y - 6, g.w + 12, g.h + 12, [34, 34, 2, 2]);
    ctx.fill();

    ctx.fillStyle = nv > 0.4 ? '#34d399' : '#f59e0b';
    ctx.beginPath();
    ctx.roundRect(g.x + 4, g.y + 4, g.w - 8, g.h - 4, [26, 26, 0, 0]);
    ctx.fill();

    // Window sash lines
    ctx.strokeStyle = '#09090d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx, g.y + 4);
    ctx.lineTo(gx, g.y + g.h);
    ctx.moveTo(g.x + 4, gy);
    ctx.lineTo(g.x + g.w - 4, gy);
    ctx.stroke();
    ctx.restore();
  }

  // Platforms & Rooftop Silhouettes
  for (const plat of level.platforms) {
    ctx.save();
    ctx.fillStyle = '#08080c';
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

    // Architectural rooftop details
    if (plat.kind === 'roof') {
      // Crisp cornice lip
      ctx.fillRect(plat.x - 6, plat.y, plat.w + 12, 8);
      if (plat.detail === 'antenna') {
        const ax = plat.x + 65;
        ctx.strokeStyle = '#08080c';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ax, plat.y);
        ctx.lineTo(ax, plat.y - 78);
        ctx.moveTo(ax - 18, plat.y - 54);
        ctx.lineTo(ax + 18, plat.y - 54);
        ctx.moveTo(ax - 12, plat.y - 68);
        ctx.lineTo(ax + 12, plat.y - 68);
        ctx.stroke();
      } else if (plat.detail === 'watertower') {
        const wx = plat.x + plat.w - 110;
        ctx.strokeStyle = '#08080c';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(wx + 8, plat.y);
        ctx.lineTo(wx + 16, plat.y - 42);
        ctx.moveTo(wx + 52, plat.y);
        ctx.lineTo(wx + 44, plat.y - 42);
        ctx.stroke();
        ctx.fillRect(wx + 6, plat.y - 92, 48, 50);
        ctx.beginPath();
        ctx.moveTo(wx + 2, plat.y - 92);
        ctx.lineTo(wx + 30, plat.y - 116);
        ctx.lineTo(wx + 58, plat.y - 92);
        ctx.closePath();
        ctx.fill();
      } else if (plat.detail === 'railing') {
        ctx.strokeStyle = '#08080c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(plat.x + 12, plat.y - 24);
        ctx.lineTo(plat.x + plat.w - 12, plat.y - 24);
        for (let rx = plat.x + 16; rx < plat.x + plat.w - 12; rx += 32) {
          ctx.moveTo(rx, plat.y);
          ctx.lineTo(rx, plat.y - 24);
        }
        ctx.stroke();
      }
    } else if (plat.kind === 'chimney') {
      ctx.fillRect(plat.x - 4, plat.y, plat.w + 8, 9);
      ctx.fillRect(plat.x + 10, plat.y - 14, 12, 14);
      ctx.fillRect(plat.x + plat.w - 22, plat.y - 14, 12, 14);
    } else if (plat.kind === 'beam') {
      ctx.fillStyle = '#0a0a10';
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      // Support brackets
      ctx.fillRect(plat.x + 10, plat.y + plat.h, 8, 12);
      ctx.fillRect(plat.x + plat.w - 18, plat.y + plat.h, 8, 12);
    } else if (plat.kind === 'ceiling') {
      ctx.fillStyle = '#07060b';
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      if (plat.detail === 'bulb') {
        for (let bx = plat.x + 110; bx < plat.x + plat.w - 80; bx += 220) {
          const by = plat.y + plat.h;
          ctx.strokeStyle = '#07060b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx, by + 16);
          ctx.stroke();

          const bulbGlow = ctx.createRadialGradient(bx, by + 18, 2, bx, by + 18, 75);
          bulbGlow.addColorStop(
            0,
            nv > 0.4 ? 'rgba(110, 231, 183, 0.35)' : 'rgba(245, 158, 11, 0.32)'
          );
          bulbGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = bulbGlow;
          ctx.beginPath();
          ctx.arc(bx, by + 18, 75, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = nv > 0.4 ? '#6ee7b7' : '#fbbf24';
          ctx.beginPath();
          ctx.arc(bx, by + 18, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (plat.detail === 'pipe') {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(plat.x, plat.y + plat.h - 4);
        ctx.lineTo(plat.x + plat.w, plat.y + plat.h - 4);
        ctx.stroke();
      }
    }

    // Crisp Vector Twilight Rim Highlight along top edge
    ctx.strokeStyle =
      nv > 0.4 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(235, 134, 84, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(plat.x, plat.y + 0.5);
    ctx.lineTo(plat.x + plat.w, plat.y + 0.5);
    ctx.stroke();

    // Climbable wall claw indicators (highlighted in Night Vision)
    if (plat.climbable) {
      ctx.strokeStyle =
        nv > 0.35 ? 'rgba(251, 191, 36, 0.7)' : 'rgba(235, 134, 84, 0.16)';
      ctx.lineWidth = 1.5;
      for (let cy = plat.y + 24; cy < plat.y + plat.h - 20; cy += 34) {
        ctx.beginPath();
        ctx.moveTo(plat.x + 1, cy);
        ctx.lineTo(plat.x + 1, cy + 12);
        ctx.moveTo(plat.x + plat.w - 1, cy);
        ctx.lineTo(plat.x + plat.w - 1, cy + 12);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // World Hints (subtle editorial vector inscriptions in the dusk sky)
  if (!state.isTitleScreen && state.showHints) {
    ctx.save();
    ctx.font = '500 13px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    for (const h of level.hints) {
      ctx.fillStyle = nv > 0.4 ? 'rgba(167, 243, 208, 0.85)' : 'rgba(244, 241, 234, 0.72)';
      ctx.fillText(h.text, h.x, h.y);
    }
    ctx.restore();
  }

  // Security Lasers
  for (const ls of state.lasers) {
    ctx.save();
    // Emitter nodes
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(ls.x1, ls.y1, 4.5, 0, Math.PI * 2);
    ctx.arc(ls.x2, ls.y2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    if (ls.active) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(ls.x1, ls.y1);
      ctx.lineTo(ls.x2, ls.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ls.x1, ls.y1);
      ctx.lineTo(ls.x2, ls.y2);
      ctx.stroke();
    } else if (nv > 0.25 || ls.period > 0) {
      // Subtle telegraph dotted guide when off
      ctx.strokeStyle = nv > 0.25 ? 'rgba(248, 113, 113, 0.42)' : 'rgba(239, 68, 68, 0.16)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ls.x1, ls.y1);
      ctx.lineTo(ls.x2, ls.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Collectible Nocturnal Fish Charms
  for (const col of state.collectibles) {
    if (col.collected) continue;
    const bob = Math.sin(state.time * 3.5 + col.x * 0.02) * 3.5;
    ctx.save();
    ctx.translate(col.x, col.y + bob);
    ctx.fillStyle = nv > 0.4 ? '#6ee7b7' : '#fbbf24';
    ctx.shadowColor = nv > 0.4 ? '#34d399' : '#f59e0b';
    ctx.shadowBlur = 10;
    // Sleek vector fish charm silhouette
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(-12, -4.5);
    ctx.lineTo(-12, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Pushable Props (Flowerpots, Bottles)
  for (const prop of state.props) {
    if (prop.broken) continue;
    const isNear = state.nearbyPropId === prop.id;
    ctx.save();
    ctx.translate(prop.x, prop.y);
    if (isNear || nv > 0.35) {
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = isNear ? 12 : 6;
    }
    ctx.fillStyle = '#09090d';
    ctx.strokeStyle = isNear ? '#fbbf24' : 'rgba(245, 158, 11, 0.5)';
    ctx.lineWidth = isNear ? 1.8 : 1.1;

    if (prop.kind === 'pot') {
      ctx.beginPath();
      ctx.moveTo(2, 6);
      ctx.lineTo(prop.w - 2, 6);
      ctx.lineTo(prop.w - 5, prop.h);
      ctx.lineTo(5, prop.h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Plant leaves
      ctx.fillStyle = nv > 0.4 ? '#34d399' : '#09090d';
      ctx.beginPath();
      ctx.ellipse(prop.w * 0.5 - 3, 2, 5, 3, -0.5, 0, Math.PI * 2);
      ctx.ellipse(prop.w * 0.5 + 3, 2, 5, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Glass bottle silhouette
      ctx.beginPath();
      ctx.roundRect(4, 7, prop.w - 8, prop.h - 7, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(prop.w * 0.5 - 2.5, 0, 5, 8);
    }
    ctx.restore();
  }

  // Guards (Articulated Vector Silhouettes)
  for (const g of state.guards) {
    ctx.save();
    ctx.translate(g.x, g.y);

    if (g.state === 'STUNNED') {
      // Fallen silhouette + spinning stars
      ctx.fillStyle = '#08080c';
      ctx.beginPath();
      ctx.roundRect(-24, g.h - 16, 48, 16, 6);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      for (let s = 0; s < 3; s++) {
        const a = state.time * 4 + (s * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 14, g.h - 28 + Math.sin(a) * 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    const stride = Math.sin(g.walkPhase) * 8;
    ctx.save();
    ctx.scale(g.facing, 1);

    ctx.fillStyle = '#08080c';
    ctx.strokeStyle =
      g.state === 'ALERT'
        ? '#ef4444'
        : g.state === 'SUSPICIOUS'
          ? '#f59e0b'
          : 'rgba(235, 134, 84, 0.25)';
    ctx.lineWidth = 1.2;

    // Legs
    ctx.lineCap = 'round';
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = '#08080c';
    ctx.beginPath();
    ctx.moveTo(-2, 42);
    ctx.lineTo(-2 + stride, g.h);
    ctx.moveTo(2, 42);
    ctx.lineTo(2 - stride, g.h);
    ctx.stroke();

    // Trench coat torso
    ctx.beginPath();
    ctx.moveTo(-10, 18);
    ctx.lineTo(10, 18);
    ctx.lineTo(13, 49);
    ctx.lineTo(-13, 49);
    ctx.closePath();
    ctx.fill();

    // Head & peaked security cap
    ctx.beginPath();
    ctx.arc(0, 10, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-8, 4, 18, 3.5);

    // Flashlight arm
    ctx.strokeStyle = '#08080c';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(4, 23);
    ctx.lineTo(15, 25);
    ctx.stroke();

    // Glowing flashlight lens
    ctx.fillStyle = g.state === 'ALERT' ? '#ef4444' : '#fde68a';
    ctx.fillRect(15, 22, 4, 5);
    ctx.restore();

    // Guard Alertness Indicator (? or !)
    if (g.state === 'SUSPICIOUS' || g.state === 'ALERT' || g.alertMeter > 0.08) {
      const symbol = g.state === 'ALERT' ? '!' : '?';
      const col = g.state === 'ALERT' ? '#ef4444' : '#f59e0b';
      ctx.font = '700 20px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = col;
      ctx.fillText(symbol, 0, -8);

      // Clean tabular progress bar for suspicion fill
      if (g.state !== 'ALERT' && g.alertMeter > 0.08) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(-14, -4, 28, 3.5);
        ctx.fillStyle = col;
        ctx.fillRect(-14, -4, 28 * Math.min(1, g.alertMeter), 3.5);
      }
    }

    ctx.restore();
  }

  // Acoustic Sound Waves
  for (const w of state.waves) {
    ctx.save();
    ctx.strokeStyle = w.color;
    ctx.globalAlpha = Math.max(0, w.alpha);
    ctx.lineWidth = w.source === 'cat_meow' ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // The Black Cat Hero!
  drawCatVector(ctx, state.cat.rig, {
    x: state.cat.x,
    y: state.cat.y,
    vx: state.cat.vx,
    vy: state.cat.vy,
    facing: state.cat.facing,
    motor: state.cat.motor,
    crouching: state.cat.crouching,
    onWallDir: state.cat.onWallDir,
    threatLevel: state.cat.threatLevel,
    time: state.time,
  }, nv, state.cat.inShadow);

  // Subtle shadow-cover feedback above cat when concealed
  if (state.cat.inShadow && state.cat.crouching && !state.isTitleScreen) {
    ctx.save();
    ctx.font = '600 11px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(110, 231, 183, 0.85)';
    ctx.fillText('OMBRE', state.cat.x, state.cat.y - 42);
    ctx.restore();
  }

  // Pooled Particles
  for (const pt of state.particles) {
    if (!pt.active) continue;
    const t = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    ctx.fillStyle = pt.color;
    if (pt.kind === 'spark') {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * t, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'shard') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.life * 10);
      ctx.fillRect(-pt.size * 0.5, -pt.size * 0.5, pt.size, pt.size * 0.7);
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore(); // World Space

  // 5. Night Vision Radial Vignette Overlay
  if (nv > 0.02) {
    ctx.save();
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(16, 185, 129, 0)');
    vig.addColorStop(1, `rgba(2, 16, 14, ${0.55 * nv})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
