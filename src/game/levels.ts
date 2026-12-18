import { BLOCKS } from './blocks';
import { BlockBlueprint, LevelDef } from './types';

export function appendBlockToLevel(
  target: LevelDef,
  block: BlockBlueprint,
  cursorX: number,
  surfaceY: number,
  blockIndex: number
): { nextX: number; nextY: number } {
  const originY = surfaceY - block.entryDeltaY;
  const prefix = `b${blockIndex}_`;

  block.platforms.forEach((p, idx) => {
    target.platforms.push({
      ...p,
      id: `${prefix}p${idx}`,
      x: cursorX + p.x,
      y: originY + p.y,
    });
  });

  block.shadows.forEach((s, idx) => {
    target.shadows.push({
      ...s,
      id: `${prefix}s${idx}`,
      x: cursorX + s.x,
      y: originY + s.y,
    });
  });

  block.undergroundZones.forEach((u, idx) => {
    target.undergroundZones.push({
      ...u,
      id: `${prefix}u${idx}`,
      x: cursorX + u.x,
      y: originY + u.y,
    });
  });

  block.props.forEach((pr, idx) => {
    const px = cursorX + pr.x;
    const py = originY + pr.y;
    target.props.push({
      ...pr,
      id: `${prefix}pr${idx}`,
      x: px,
      y: py,
      vx: 0,
      vy: 0,
      falling: false,
      broken: false,
      respawnTimer: 0,
      originX: px,
      originY: py,
    });
  });

  block.guards.forEach((g, idx) => {
    target.guards.push({
      ...g,
      id: `${prefix}g${idx}`,
      x: cursorX + g.x,
      y: originY + g.y,
      patrolMinX: cursorX + g.patrolMinX,
      patrolMaxX: cursorX + g.patrolMaxX,
      w: 24,
      h: 68,
      state: 'PATROL',
      stateTimer: 0,
      investigateX: null,
      alertMeter: 0,
      walkPhase: Math.random() * Math.PI * 2,
    });
  });

  block.spotlights.forEach((sp, idx) => {
    target.spotlights.push({
      ...sp,
      id: `${prefix}sp${idx}`,
      pivotX: cursorX + sp.pivotX,
      pivotY: originY + sp.pivotY,
      currentAngle: sp.baseAngle,
    });
  });

  block.lasers.forEach((ls, idx) => {
    target.lasers.push({
      ...ls,
      id: `${prefix}ls${idx}`,
      x1: cursorX + ls.x1,
      y1: originY + ls.y1,
      x2: cursorX + ls.x2,
      y2: originY + ls.y2,
      active: true,
    });
  });

  block.collectibles.forEach((col, idx) => {
    target.collectibles.push({
      id: `${prefix}c${idx}`,
      x: cursorX + col.x,
      y: originY + col.y,
      collected: false,
    });
  });

  block.hints.forEach((h) => {
    target.hints.push({
      x: cursorX + h.x,
      y: originY + h.y,
      text: h.text,
    });
  });

  return {
    nextX: cursorX + block.width,
    nextY: originY + block.exitDeltaY,
  };
}

function assembleCourse(
  id: number,
  name: string,
  subtitle: string,
  environment: LevelDef['environment'],
  blockKeys: string[],
  parTime: number
): LevelDef {
  // Compute vertical bounds dynamically so highest spotlight/pillar stays >= y=240
  let simY = 0;
  let minY = 0;
  let maxY = 0;
  for (const key of blockKeys) {
    const b = BLOCKS[key];
    simY += b.exitDeltaY - b.entryDeltaY;
    minY = Math.min(minY, simY);
    maxY = Math.max(maxY, simY);
  }

  const startY = Math.max(540, 420 - minY);
  const startX = 40;

  const level: LevelDef = {
    id,
    name,
    subtitle,
    environment,
    parTime,
    worldWidth: 1000,
    worldHeight: Math.max(960, startY + maxY + 420),
    spawn: { x: startX + 85, y: startY - 40 },
    goal: { x: 0, y: 0, w: 64, h: 110 },
    platforms: [],
    shadows: [],
    undergroundZones: [],
    props: [],
    guards: [],
    spotlights: [],
    lasers: [],
    collectibles: [],
    hints: [],
  };

  let cursorX = startX;
  let cursorY = startY;
  blockKeys.forEach((key, idx) => {
    const block = BLOCKS[key];
    const res = appendBlockToLevel(level, block, cursorX, cursorY, idx);
    if (key === 'goal_extraction') {
      level.goal = {
        x: cursorX + 140,
        y: cursorY - 110,
        w: 64,
        h: 110,
      };
    }
    cursorX = res.nextX;
    cursorY = res.nextY;
  });

  level.worldWidth = cursorX + 80;
  return level;
}

export const LEVELS: LevelDef[] = [
  assembleCourse(
    1,
    'Les Toits du Crépuscule',
    'Apprenez le parkour souple, les ombres et la diversion féline',
    'rooftop',
    ['roof_intro', 'roof_chimney_step', 'roof_beam_ambush', 'goal_extraction'],
    44
  ),
  assembleCourse(
    2,
    "La Tour de l'Horloge",
    'Ascension verticale par griffes, projecteurs et leurres sonores',
    'rooftop',
    ['roof_intro', 'roof_clock_shaft', 'roof_beam_ambush', 'roof_chimney_step', 'goal_extraction'],
    56
  ),
  assembleCourse(
    3,
    'Le Penthouse Interdit',
    'Lasers, poutres hautes et patrouilles synchronisées',
    'rooftop',
    ['roof_intro', 'roof_dual_tier', 'roof_laser_prowl', 'roof_penthouse_fortress', 'goal_extraction'],
    68
  ),
  assembleCourse(
    4,
    'Les Caves du Quartier',
    'Descente en sous-sol et conduits étroits à hauteur de chat',
    'mixed',
    ['roof_intro', 'trans_descend_cellar', 'sub_crawl_conduit', 'trans_ascend_manhole', 'goal_extraction'],
    58
  ),
  assembleCourse(
    5,
    'Le Réseau Souterrain',
    'Infiltration complète dans les tunnels de service et sous-sols',
    'underground',
    [
      'roof_intro',
      'trans_descend_cellar',
      'sub_sewer_guard',
      'sub_crawl_conduit',
      'trans_ascend_manhole',
      'goal_extraction',
    ],
    72
  ),
  assembleCourse(
    6,
    'Les Jardins Suspendus',
    'Course acrobatique sous projecteurs croisés et embuscades',
    'rooftop',
    ['roof_intro', 'roof_beam_ambush', 'roof_dual_tier', 'roof_spotlight_sprint', 'goal_extraction'],
    66
  ),
  assembleCourse(
    7,
    'Les Conduits de Vapeur',
    'Alternance entre toits éclairés et passages souterrains à lasers',
    'mixed',
    [
      'roof_intro',
      'roof_laser_prowl',
      'trans_descend_cellar',
      'sub_laser_pipes',
      'trans_ascend_manhole',
      'roof_chimney_step',
      'goal_extraction',
    ],
    82
  ),
  assembleCourse(
    8,
    'Le Beffroi Nocturne',
    'Double ascension de puits verticaux jusqu’aux hauts toits',
    'rooftop',
    [
      'roof_intro',
      'roof_clock_shaft',
      'roof_spotlight_sprint',
      'roof_clock_shaft',
      'roof_penthouse_fortress',
      'goal_extraction',
    ],
    92
  ),
  assembleCourse(
    9,
    'Les Catacombes Urbaines',
    'Longue traversée souterraine sous haute surveillance',
    'underground',
    [
      'roof_intro',
      'trans_descend_cellar',
      'sub_sewer_guard',
      'sub_laser_pipes',
      'sub_crawl_conduit',
      'sub_sewer_guard',
      'trans_ascend_manhole',
      'goal_extraction',
    ],
    102
  ),
  assembleCourse(
    10,
    'La Citadelle du Crépuscule',
    'Épreuve finale mêlant toits fortifiés, lasers et sous-sols',
    'mixed',
    [
      'roof_intro',
      'roof_clock_shaft',
      'roof_penthouse_fortress',
      'trans_descend_cellar',
      'sub_sewer_guard',
      'sub_laser_pipes',
      'trans_ascend_manhole',
      'roof_dual_tier',
      'roof_spotlight_sprint',
      'goal_extraction',
    ],
    125
  ),
];

export interface InfiniteStreamState {
  cursorX: number;
  surfaceY: number;
  env: 'rooftop' | 'underground';
  envStreak: number;
  blockIndex: number;
  lastKey: string;
}

export function createInfiniteLevel(): { level: LevelDef; stream: InfiniteStreamState } {
  const startX = 40;
  const startY = 580;

  const level: LevelDef = {
    id: 0,
    name: 'Course Infinie',
    subtitle: 'Blocs générés à l’infini · Toits et Souterrains',
    environment: 'mixed',
    parTime: 999,
    worldWidth: 1000000,
    worldHeight: 1120,
    spawn: { x: startX + 85, y: startY - 40 },
    goal: { x: -9999, y: -9999, w: 0, h: 0 },
    platforms: [],
    shadows: [],
    undergroundZones: [],
    props: [],
    guards: [],
    spotlights: [],
    lasers: [],
    collectibles: [],
    hints: [],
  };

  const res = appendBlockToLevel(level, BLOCKS.roof_intro, startX, startY, 0);

  return {
    level,
    stream: {
      cursorX: res.nextX,
      surfaceY: res.nextY,
      env: 'rooftop',
      envStreak: 1,
      blockIndex: 1,
      lastKey: 'roof_intro',
    },
  };
}

export function pickNextInfiniteBlock(stream: InfiniteStreamState): BlockBlueprint {
  const maxDiff = stream.blockIndex < 3 ? 1 : stream.blockIndex < 7 ? 2 : 3;

  // Transition between rooftop and underground every 3-5 blocks cleanly
  if (stream.env === 'rooftop' && stream.envStreak >= 3 && stream.surfaceY <= 600 && Math.random() < 0.55) {
    stream.env = 'underground';
    stream.envStreak = 0;
    return BLOCKS.trans_descend_cellar;
  }

  if (stream.env === 'underground' && stream.envStreak >= 2 && (stream.envStreak >= 4 || Math.random() < 0.45)) {
    stream.env = 'rooftop';
    stream.envStreak = 0;
    return BLOCKS.trans_ascend_manhole;
  }

  const candidates = Object.values(BLOCKS).filter((b) => {
    if (b.key === 'roof_intro' || b.key === 'goal_extraction') return false;
    if (b.environment !== stream.env) return false;
    if (b.difficulty > maxDiff) return false;
    if (b.key === stream.lastKey) return false;
    const projectedY = stream.surfaceY + (b.exitDeltaY - b.entryDeltaY);
    return projectedY >= 340 && projectedY <= 780;
  });

  if (candidates.length === 0) {
    return stream.env === 'underground' ? BLOCKS.sub_crawl_conduit : BLOCKS.roof_beam_ambush;
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}
