import { SaveData } from './types';

const STORAGE_KEY = 'ombre_feline_save_v2';

const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  records: {},
  bestInfiniteMeters: 0,
  bestInfiniteBlocks: 0,
  muted: false,
};

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('ombre_feline_save_v1');
    if (!raw) return { ...DEFAULT_SAVE, records: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      unlockedLevel: Math.max(1, Math.min(10, parsed.unlockedLevel ?? 1)),
      records: parsed.records ?? {},
      bestInfiniteMeters: parsed.bestInfiniteMeters ?? 0,
      bestInfiniteBlocks: parsed.bestInfiniteBlocks ?? 0,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SAVE, records: {} };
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
