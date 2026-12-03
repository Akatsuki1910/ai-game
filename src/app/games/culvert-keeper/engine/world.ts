const PIPE_SHAPES = ["straight", "elbow"] as const;
export type PipeShape = (typeof PIPE_SHAPES)[number];

const ROTATIONS = [0, 90, 180, 270] as const;
export type Rotation = (typeof ROTATIONS)[number];

export interface PipeTile {
  shape: PipeShape;
  rotation: Rotation;
}

export interface GridCell {
  row: number;
  col: number;
}

/** 方位を1ビットずつ割り当てる。隣接セルの開口どうしが向かい合っているかを論理積で判定する。 */
const DIRECTION_BIT = { NORTH: 1, EAST: 2, SOUTH: 4, WEST: 8 } as const;

const DIRECTIONS = [
  { bit: DIRECTION_BIT.NORTH, key: "N", dr: -1, dc: 0, oppositeBit: DIRECTION_BIT.SOUTH },
  { bit: DIRECTION_BIT.EAST, key: "E", dr: 0, dc: 1, oppositeBit: DIRECTION_BIT.WEST },
  { bit: DIRECTION_BIT.SOUTH, key: "S", dr: 1, dc: 0, oppositeBit: DIRECTION_BIT.NORTH },
  { bit: DIRECTION_BIT.WEST, key: "W", dr: 0, dc: -1, oppositeBit: DIRECTION_BIT.EAST },
] as const;

export type DirectionKey = (typeof DIRECTIONS)[number]["key"];

/** 回転0度のときの開口方向。straightは南北貫通、elbowは北→東の直角。 */
const BASE_OPEN_MASK: Record<PipeShape, number> = {
  straight: DIRECTION_BIT.NORTH | DIRECTION_BIT.SOUTH,
  elbow: DIRECTION_BIT.NORTH | DIRECTION_BIT.EAST,
};

export const ROWS = 3;
export const COLS = 4;
export const ENTRY_ROW = 1;
export const ENTRY_COL = 0;
export const EXIT_ROW = 1;
export const EXIT_COL = COLS - 1;

const FLOW_SCORE_RATE = 14; // 接続中の点/秒
const RESERVE_DRAIN_RATE = 16; // 水圧(ライフ)の減少 %/秒（詰まり中）
const RESERVE_REGEN_RATE = 10; // 水圧の回復 %/秒（通水中）
const CLOG_INTERVAL_START = 3.5;
const CLOG_INTERVAL_MIN = 1.0;
const CLOG_INTERVAL_STEP = 0.15;

function randomRotation(): Rotation {
  return ROTATIONS[Math.floor(Math.random() * ROTATIONS.length)];
}

function randomShape(): PipeShape {
  return PIPE_SHAPES[Math.floor(Math.random() * PIPE_SHAPES.length)];
}

function nextRotation(rotation: Rotation): Rotation {
  const index = ROTATIONS.indexOf(rotation);
  return ROTATIONS[(index + 1) % ROTATIONS.length];
}

function rotateMask(mask: number, steps: number): number {
  let result = 0;
  for (let bitIndex = 0; bitIndex < 4; bitIndex++) {
    const bit = 1 << bitIndex;
    if (mask & bit) result |= 1 << ((bitIndex + steps) % 4);
  }
  return result;
}

/** そのタイルが現在実際に開いている方位ビット集合。回転量ぶん開口マスクを回す。 */
export function openMask(tile: PipeTile): number {
  return rotateMask(BASE_OPEN_MASK[tile.shape], tile.rotation / 90);
}

export function getOpenDirectionKeys(tile: PipeTile): DirectionKey[] {
  const mask = openMask(tile);
  return DIRECTIONS.filter((d) => (mask & d.bit) !== 0).map((d) => d.key);
}

export interface GridLayout {
  cellSize: number;
  offsetX: number;
  offsetY: number;
}

/** ステージの実サイズからグリッドのセルサイズと中央寄せのオフセットを求める。描画側とテスト側で共有する。 */
export function computeGridLayout(stageWidth: number, stageHeight: number): GridLayout {
  const cellSize = Math.max(1, Math.min(stageWidth / COLS, stageHeight / ROWS));
  return {
    cellSize,
    offsetX: (stageWidth - cellSize * COLS) / 2,
    offsetY: (stageHeight - cellSize * ROWS) / 2,
  };
}

export function cellAtPoint(x: number, y: number, layout: GridLayout): GridCell | null {
  const col = Math.floor((x - layout.offsetX) / layout.cellSize);
  const row = Math.floor((y - layout.offsetY) / layout.cellSize);
  if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
  return { row, col };
}

function createInitialGrid(): PipeTile[][] {
  const grid: PipeTile[][] = [];
  for (let row = 0; row < ROWS; row++) {
    const rowTiles: PipeTile[] = [];
    for (let col = 0; col < COLS; col++) {
      // 入口と出口を結ぶ行は、最初から東西に貫通したstraightで必ず繋がっている状態にする。
      rowTiles.push(
        row === ENTRY_ROW
          ? { shape: "straight", rotation: 90 }
          : { shape: randomShape(), rotation: randomRotation() },
      );
    }
    grid.push(rowTiles);
  }
  return grid;
}

/** 入口から到達できるセルをすべて洗い出し、出口まで届いているかを判定する。 */
function computeFlow(tiles: PipeTile[][]): { wet: boolean[][]; isConnected: boolean } {
  const wet: boolean[][] = tiles.map((row) => row.map(() => false));

  const entryMask = openMask(tiles[ENTRY_ROW][ENTRY_COL]);
  if (!(entryMask & DIRECTION_BIT.WEST)) {
    return { wet, isConnected: false };
  }

  wet[ENTRY_ROW][ENTRY_COL] = true;
  const queue: GridCell[] = [{ row: ENTRY_ROW, col: ENTRY_COL }];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const { row, col } = current;
    const mask = openMask(tiles[row][col]);

    for (const dir of DIRECTIONS) {
      if (!(mask & dir.bit)) continue;
      const nr = row + dir.dr;
      const nc = col + dir.dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      if (wet[nr][nc]) continue;
      const neighborMask = openMask(tiles[nr][nc]);
      if (!(neighborMask & dir.oppositeBit)) continue;
      wet[nr][nc] = true;
      queue.push({ row: nr, col: nc });
    }
  }

  const exitMask = openMask(tiles[EXIT_ROW][EXIT_COL]);
  const isConnected = wet[EXIT_ROW][EXIT_COL] && (exitMask & DIRECTION_BIT.EAST) !== 0;
  return { wet, isConnected };
}

export class CulvertWorld {
  tiles: PipeTile[][] = [];
  wet: boolean[][] = [];
  score = 0;
  reserve = 100;
  isConnected = false;
  isOver = false;
  elapsed = 0;
  lastCloggedCell: GridCell | null = null;

  onClog: ((event: GridCell) => void) | null = null;

  private clogTimer = CLOG_INTERVAL_START;
  private clogInterval = CLOG_INTERVAL_START;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.tiles = createInitialGrid();
    this.score = 0;
    this.reserve = 100;
    this.isOver = false;
    this.elapsed = 0;
    this.lastCloggedCell = null;
    this.clogInterval = CLOG_INTERVAL_START;
    this.clogTimer = CLOG_INTERVAL_START;
    this.refreshFlow();
  }

  rotateTileAt(row: number, col: number): void {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    if (this.isOver) return;
    const tile = this.tiles[row][col];
    tile.rotation = nextRotation(tile.rotation);
    this.refreshFlow();
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.elapsed += deltaSeconds;
    this.clogTimer -= deltaSeconds;
    if (this.clogTimer <= 0) {
      this.triggerClog();
      this.clogInterval = Math.max(CLOG_INTERVAL_MIN, this.clogInterval - CLOG_INTERVAL_STEP);
      this.clogTimer = this.clogInterval;
    }

    this.refreshFlow();

    if (this.isConnected) {
      this.score += FLOW_SCORE_RATE * deltaSeconds;
      this.reserve = Math.min(100, this.reserve + RESERVE_REGEN_RATE * deltaSeconds);
    } else {
      this.reserve = Math.max(0, this.reserve - RESERVE_DRAIN_RATE * deltaSeconds);
      if (this.reserve <= 0) this.isOver = true;
    }
  }

  private triggerClog(): void {
    const row = Math.floor(Math.random() * ROWS);
    const col = Math.floor(Math.random() * COLS);
    this.tiles[row][col].rotation = nextRotation(this.tiles[row][col].rotation);
    const event: GridCell = { row, col };
    this.lastCloggedCell = event;
    this.onClog?.(event);
  }

  private refreshFlow(): void {
    const flow = computeFlow(this.tiles);
    this.wet = flow.wet;
    this.isConnected = flow.isConnected;
  }
}
