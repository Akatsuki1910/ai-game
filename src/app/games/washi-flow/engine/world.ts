export const GRID_COLS = 10;
export const GRID_ROWS = 6;

export const INITIAL_LIVES = 3;
export const ROUND_SECONDS = 40;

export const TARGET_THICKNESS = 1;
export const INITIAL_TOLERANCE = 0.35;
export const TOLERANCE_STEP = 0.03;
export const MIN_TOLERANCE = 0.12;

export const INITIAL_PULP = 110;
export const PULP_STEP = 4;
export const MIN_PULP = 70;

export const POUR_RATE_PER_SECOND = 14;
export const POUR_RADIUS_RATIO = 0.16;

export const PASS_QUALITY_RATIO = 0.7;

export type RoundResult = "pass" | "fail" | null;

export interface PourPoint {
  readonly x: number;
  readonly y: number;
}

interface WeightedCell {
  readonly index: number;
  readonly weight: number;
}

/**
 * 和紙の流し漉きを模した、リアルタイム・資源配分パズル。
 *
 * 厚みのグリッドは画面サイズに依存しない固定セル数（GRID_COLS x GRID_ROWS）で持つ。
 * width/height は「ポインタ座標がどのセルに当たるか」を計算するためだけに使い、
 * リサイズが起きても漉きかけの紙の状態（各セルの厚み）自体は失われない。
 */
export class WashiFlowWorld {
  width = 0;
  height = 0;

  score = 0;
  lives = INITIAL_LIVES;
  round = 1;
  isOver = false;

  pulpCapacity = INITIAL_PULP;
  tolerance = INITIAL_TOLERANCE;

  pulpRemaining = INITIAL_PULP;
  timeRemaining = ROUND_SECONDS;
  elapsedSeconds = 0;
  qualityPercent = 0;

  lastResult: RoundResult = null;
  lastQualityPercent = 0;

  private thickness = new Float64Array(GRID_COLS * GRID_ROWS);

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
  }

  reset(): void {
    this.score = 0;
    this.lives = INITIAL_LIVES;
    this.round = 1;
    this.isOver = false;
    this.pulpCapacity = INITIAL_PULP;
    this.tolerance = INITIAL_TOLERANCE;
    this.lastResult = null;
    this.lastQualityPercent = 0;
    this.startAttempt();
  }

  getCellThickness(col: number, row: number): number {
    return this.thickness[row * GRID_COLS + col] ?? 0;
  }

  isCellWithinTolerance(col: number, row: number): boolean {
    return this.isWithinTolerance(this.getCellThickness(col, row));
  }

  forEachCell(
    callback: (col: number, row: number, thickness: number, isWithinTolerance: boolean) => void,
  ): void {
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const value = this.thickness[row * GRID_COLS + col] ?? 0;
        callback(col, row, value, this.isWithinTolerance(value));
      }
    }
  }

  /** 1フレーム分進める。pourPoint があれば、そのフレーム分のパルプをその位置へ注ぐ。 */
  step(deltaSeconds: number, pourPoint: PourPoint | null): void {
    this.elapsedSeconds += deltaSeconds;
    if (this.isOver) return;

    if (pourPoint) this.pourAt(pourPoint.x, pourPoint.y, deltaSeconds);
    this.qualityPercent = this.computeQualityPercent();

    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);
    if (this.timeRemaining <= 0) {
      this.finishAttempt();
    }
  }

  /** プレイヤーが任意のタイミングで紙を漉き上げる（その場でラウンドを終える）。 */
  liftScreen(): void {
    if (this.isOver) return;
    this.finishAttempt();
  }

  private pourAt(x: number, y: number, deltaSeconds: number): void {
    if (this.width <= 0 || this.height <= 0) return;
    if (this.pulpRemaining <= 0) return;

    const amount = Math.min(POUR_RATE_PER_SECOND * deltaSeconds, this.pulpRemaining);
    if (amount <= 0) return;

    const radiusPx = POUR_RADIUS_RATIO * Math.min(this.width, this.height);
    const affectedCells = this.collectCellsInRadius(x, y, radiusPx);
    if (affectedCells.length === 0) return;

    const totalWeight = affectedCells.reduce((sum, cell) => sum + cell.weight, 0);
    if (totalWeight <= 0) return;

    for (const cell of affectedCells) {
      this.thickness[cell.index] += (amount * cell.weight) / totalWeight;
    }
    this.pulpRemaining -= amount;
  }

  private collectCellsInRadius(x: number, y: number, radiusPx: number): WeightedCell[] {
    const cells: WeightedCell[] = [];
    const colSpan = Math.ceil((radiusPx / this.width) * GRID_COLS) + 1;
    const rowSpan = Math.ceil((radiusPx / this.height) * GRID_ROWS) + 1;
    const centerCol = Math.floor((x / this.width) * GRID_COLS);
    const centerRow = Math.floor((y / this.height) * GRID_ROWS);

    for (let dr = -rowSpan; dr <= rowSpan; dr++) {
      const row = centerRow + dr;
      if (row < 0 || row >= GRID_ROWS) continue;
      for (let dc = -colSpan; dc <= colSpan; dc++) {
        const col = centerCol + dc;
        if (col < 0 || col >= GRID_COLS) continue;
        const cx = ((col + 0.5) / GRID_COLS) * this.width;
        const cy = ((row + 0.5) / GRID_ROWS) * this.height;
        const dist = Math.hypot(cx - x, cy - y);
        if (dist >= radiusPx) continue;
        cells.push({ index: row * GRID_COLS + col, weight: 1 - dist / radiusPx });
      }
    }
    return cells;
  }

  private isWithinTolerance(thickness: number): boolean {
    return Math.abs(thickness - TARGET_THICKNESS) <= this.tolerance;
  }

  private computeQualityPercent(): number {
    let withinCount = 0;
    for (let i = 0; i < this.thickness.length; i++) {
      if (this.isWithinTolerance(this.thickness[i] ?? 0)) withinCount++;
    }
    return (withinCount / this.thickness.length) * 100;
  }

  private finishAttempt(): void {
    const quality = this.computeQualityPercent();
    this.qualityPercent = quality;
    this.lastQualityPercent = quality;

    if (quality / 100 >= PASS_QUALITY_RATIO) {
      this.lastResult = "pass";
      this.score += Math.round(quality);
      this.round += 1;
      this.tolerance = Math.max(MIN_TOLERANCE, this.tolerance - TOLERANCE_STEP);
      this.pulpCapacity = Math.max(MIN_PULP, this.pulpCapacity - PULP_STEP);
      this.startAttempt();
    } else {
      this.lastResult = "fail";
      this.lives -= 1;
      if (this.lives <= 0) {
        this.isOver = true;
      } else {
        this.startAttempt();
      }
    }
  }

  private startAttempt(): void {
    this.thickness.fill(0);
    this.pulpRemaining = this.pulpCapacity;
    this.timeRemaining = ROUND_SECONDS;
    this.qualityPercent = 0;
  }
}
