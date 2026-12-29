import type { WallRect } from "./physics.ts";

export interface Hole {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface GoalZone {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface MazeLevel {
  readonly name: string;
  readonly boundsWidth: number;
  readonly boundsHeight: number;
  readonly start: { readonly x: number; readonly y: number };
  readonly goal: GoalZone;
  readonly holes: readonly Hole[];
  readonly walls: readonly WallRect[];
  readonly timeLimitSeconds: number;
}

const BOUNDS = 10;

/**
 * 手作りの5面。周回するたびに `getEffectiveTimeLimit` が制限時間を縮めて難化させる
 * （盤面そのものは変えず、許容時間だけ厳しくする方式でシンプルに保つ）。
 */
export const levels: readonly MazeLevel[] = [
  {
    name: "はじめの間",
    boundsWidth: BOUNDS,
    boundsHeight: BOUNDS,
    start: { x: 1.2, y: 1.2 },
    goal: { x: 8.8, y: 1.2, radius: 0.6 },
    holes: [{ x: 1.2, y: 8.8, radius: 0.6 }],
    walls: [],
    timeLimitSeconds: 50,
  },
  {
    name: "二股",
    boundsWidth: BOUNDS,
    boundsHeight: BOUNDS,
    start: { x: 1, y: 2 },
    goal: { x: 9, y: 8, radius: 0.55 },
    holes: [
      { x: 5, y: 1, radius: 0.5 },
      { x: 5, y: 9, radius: 0.5 },
    ],
    walls: [
      { x: 5, y: 1.75, width: 0.5, height: 3.5 },
      { x: 5, y: 8.25, width: 0.5, height: 3.5 },
    ],
    timeLimitSeconds: 42,
  },
  {
    name: "格子",
    boundsWidth: BOUNDS,
    boundsHeight: BOUNDS,
    start: { x: 1, y: 5 },
    goal: { x: 9, y: 5, radius: 0.55 },
    holes: [
      { x: 3.5, y: 1.5, radius: 0.5 },
      { x: 6.5, y: 8.5, radius: 0.5 },
    ],
    walls: [
      { x: 3.5, y: 3.25, width: 0.5, height: 6.5 },
      { x: 6.5, y: 6.75, width: 0.5, height: 6.5 },
    ],
    timeLimitSeconds: 38,
  },
  {
    name: "狭間",
    boundsWidth: BOUNDS,
    boundsHeight: BOUNDS,
    start: { x: 1, y: 5 },
    goal: { x: 9, y: 5, radius: 0.5 },
    holes: [
      { x: 2.5, y: 1, radius: 0.45 },
      { x: 5, y: 9, radius: 0.45 },
      { x: 7.5, y: 1, radius: 0.45 },
    ],
    walls: [
      { x: 2.5, y: 3.5, width: 0.5, height: 7 },
      { x: 5, y: 6.5, width: 0.5, height: 7 },
      { x: 7.5, y: 3.5, width: 0.5, height: 7 },
    ],
    timeLimitSeconds: 34,
  },
  {
    name: "終の間",
    boundsWidth: BOUNDS,
    boundsHeight: BOUNDS,
    start: { x: 1, y: 5 },
    goal: { x: 9, y: 5, radius: 0.42 },
    holes: [
      { x: 2, y: 1, radius: 0.4 },
      { x: 4, y: 9, radius: 0.4 },
      { x: 6, y: 1, radius: 0.4 },
      { x: 8, y: 9, radius: 0.4 },
    ],
    walls: [
      { x: 2, y: 3.8, width: 0.5, height: 7.6 },
      { x: 4, y: 6.2, width: 0.5, height: 7.6 },
      { x: 6, y: 3.8, width: 0.5, height: 7.6 },
      { x: 8, y: 6.2, width: 0.5, height: 7.6 },
    ],
    timeLimitSeconds: 28,
  },
];

const MIN_TIME_LIMIT_SECONDS = 12;
const TIME_PENALTY_PER_LOOP = 4;

/** レベル配列を1周し終えるたびに制限時間を縮めて、周回プレイを難化させる。 */
export function getEffectiveTimeLimit(level: MazeLevel, loopCount: number): number {
  return Math.max(
    MIN_TIME_LIMIT_SECONDS,
    level.timeLimitSeconds - loopCount * TIME_PENALTY_PER_LOOP,
  );
}
