export interface HiveCell {
  id: number;
  x: number;
  y: number;
  /** 0〜1。収穫できる蜜の量。収穫すると0になり、時間経過で1へ戻る。 */
  fullness: number;
  /** 0〜1。閾値を超えると収穫時に刺される。煙を当てると下がり、放置すると上がる。 */
  aggression: number;
}

export type HarvestOutcome = "harvested" | "stung" | "empty";

export interface HarvestResult {
  outcome: HarvestOutcome;
  cellId: number;
  pointsEarned: number;
  combo: number;
}

export const CELL_COUNT = 7;
export const START_LIFE = 3;
export const AGGRESSION_SAFE_THRESHOLD = 0.6;
export const BASE_POINTS = 100;
/** これ未満の蜜量は「収穫するものがない」とみなす。1フレーム分の自然回復より十分大きくし、
 * 収穫直後しばらくは「空振り(empty)」判定から外れないようにする(収穫直後の連打対策)。 */
export const HARVESTABLE_MIN_FULLNESS = 0.3;

const LAYOUT_RADIUS_RATIO = 0.3;
const CELL_RADIUS_RATIO = 0.07;
const SMOKE_RADIUS_RATIO = 0.1;
const CENTER_Y_RATIO = 0.52;

const AGGRESSION_GROWTH_BASE = 0.1;
const AGGRESSION_GROWTH_PER_HARVEST = 0.012;
const AGGRESSION_GROWTH_MAX = 0.32;
const SMOKE_CALM_RATE = 0.55;
const STING_AGGRESSION_BUMP = 0.25;
const REFILL_SECONDS = 3.5;
const COMBO_BONUS_RATE = 0.15;
const KEYBOARD_SMOKER_SPEED = 260;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * ハチの巣の周りで煙と蜜収穫を操るリアルタイム養蜂パズル。
 * 煙(スモーカー)を近づけるとハチの警戒度(aggression)が下がり、警戒度が閾値未満の
 * 蜂の巣穴(cell)だけを安全に収穫できる。警戒中に収穫を試みると刺されてライフが減る。
 */
export class HiveSmokeWorld {
  width = 0;
  height = 0;
  cells: HiveCell[] = [];
  smoker = { x: 0, y: 0 };
  score = 0;
  life = START_LIFE;
  combo = 0;
  harvestsCount = 0;
  isOver = false;

  onHarvestResolved: ((result: HarvestResult) => void) | null = null;

  private cellRadius = 0;
  private smokeRadius = 0;
  private nextCellId = 1;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  /** 1つでも警戒度が閾値を超えた巣穴があるかどうか。UIで「危険」の警告表示に使う。 */
  get hasAggressiveCell(): boolean {
    return this.cells.some((cell) => cell.aggression >= AGGRESSION_SAFE_THRESHOLD);
  }

  reset(): void {
    this.score = 0;
    this.life = START_LIFE;
    this.combo = 0;
    this.harvestsCount = 0;
    this.isOver = false;
    this.cells = this.makeCells();
    this.smoker = { x: this.width * 0.5, y: this.height * 0.5 };
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    // UI側は useElementSize の実測前に new HiveSmokeWorld(1, 1) で仮の正方形サイズで
    // 生成し、後から resize() で実サイズを反映する。巣穴の配置半径は min(width, height)
    // 基準の正六角形なので、アスペクト比が変わる resize で x/y を別々の倍率で比例スケール
    // すると正六角形が歪み、巣穴ごとにスモーカーとの距離が変わってしまう
    // (過去に実際に起きた不具合)。そのため巣穴の位置は常にそのサイズ用の正六角形で
    // 作り直し、蜜量(fullness)・警戒度(aggression)だけを引き継ぐ。
    const hadSize = this.width > 1 && this.height > 1;
    const scaleX = hadSize ? width / this.width : 1;
    const scaleY = hadSize ? height / this.height : 1;

    this.width = width;
    this.height = height;
    this.cellRadius = Math.min(width, height) * CELL_RADIUS_RATIO;
    this.smokeRadius = Math.min(width, height) * SMOKE_RADIUS_RATIO;

    const positions = this.layoutPositions();
    this.cells =
      this.cells.length === positions.length
        ? this.cells.map((cell, i) => ({ ...cell, x: positions[i].x, y: positions[i].y }))
        : positions.map((pos) => ({
            id: this.nextCellId++,
            x: pos.x,
            y: pos.y,
            fullness: 1,
            aggression: 0,
          }));

    if (hadSize) {
      this.smoker.x *= scaleX;
      this.smoker.y *= scaleY;
    } else {
      this.smoker = { x: width * 0.5, y: height * 0.5 };
    }
  }

  /** ポインタで押し続けている間、スモーカーをその座標へ追従させる。 */
  moveSmokerTo(x: number, y: number): void {
    this.smoker.x = clamp(x, 0, this.width);
    this.smoker.y = clamp(y, 0, this.height);
  }

  /** キーボード操作用。1フレーム分の移動量を加える。 */
  moveSmokerBy(dx: number, dy: number, deltaSeconds: number): void {
    this.smoker.x = clamp(this.smoker.x + dx * KEYBOARD_SMOKER_SPEED * deltaSeconds, 0, this.width);
    this.smoker.y = clamp(
      this.smoker.y + dy * KEYBOARD_SMOKER_SPEED * deltaSeconds,
      0,
      this.height,
    );
  }

  /** 指定座標にある巣穴へ収穫を試みる。該当する巣穴がなければ null。 */
  harvestAt(x: number, y: number): HarvestResult | null {
    if (this.isOver) return null;
    const cell = this.cellAt(x, y);
    if (!cell) return null;

    let result: HarvestResult;
    if (cell.fullness < HARVESTABLE_MIN_FULLNESS) {
      result = { outcome: "empty", cellId: cell.id, pointsEarned: 0, combo: this.combo };
    } else if (cell.aggression >= AGGRESSION_SAFE_THRESHOLD) {
      this.combo = 0;
      this.life -= 1;
      cell.aggression = clamp01(cell.aggression + STING_AGGRESSION_BUMP);
      if (this.life <= 0) {
        this.life = 0;
        this.isOver = true;
      }
      result = { outcome: "stung", cellId: cell.id, pointsEarned: 0, combo: this.combo };
    } else {
      this.combo += 1;
      this.harvestsCount += 1;
      const pointsEarned = Math.round(
        BASE_POINTS * cell.fullness * (1 + this.combo * COMBO_BONUS_RATE),
      );
      this.score += pointsEarned;
      cell.fullness = 0;
      cell.aggression = 0;
      result = { outcome: "harvested", cellId: cell.id, pointsEarned, combo: this.combo };
    }

    this.onHarvestResolved?.(result);
    return result;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    const growthRate = this.aggressionGrowthRate();

    for (const cell of this.cells) {
      const distToSmoker = Math.hypot(cell.x - this.smoker.x, cell.y - this.smoker.y);
      if (distToSmoker <= this.smokeRadius + this.cellRadius) {
        cell.aggression = clamp01(cell.aggression - SMOKE_CALM_RATE * deltaSeconds);
      } else {
        cell.aggression = clamp01(cell.aggression + growthRate * deltaSeconds);
      }

      if (cell.fullness < 1) {
        cell.fullness = clamp01(cell.fullness + deltaSeconds / REFILL_SECONDS);
      }
    }
  }

  private aggressionGrowthRate(): number {
    return Math.min(
      AGGRESSION_GROWTH_MAX,
      AGGRESSION_GROWTH_BASE + this.harvestsCount * AGGRESSION_GROWTH_PER_HARVEST,
    );
  }

  private cellAt(x: number, y: number): HiveCell | undefined {
    return this.cells.find((cell) => Math.hypot(cell.x - x, cell.y - y) <= this.cellRadius);
  }

  private makeCells(): HiveCell[] {
    return this.layoutPositions().map((pos) => ({
      id: this.nextCellId++,
      x: pos.x,
      y: pos.y,
      fullness: 1,
      aggression: 0,
    }));
  }

  /** 現在の width/height から、正六角形(中心+周囲6つ)の座標だけを求める。 */
  private layoutPositions(): Array<{ x: number; y: number }> {
    const centerX = this.width * 0.5;
    const centerY = this.height * CENTER_Y_RATIO;
    const layoutRadius = Math.min(this.width, this.height) * LAYOUT_RADIUS_RATIO;

    const positions = [{ x: centerX, y: centerY }];
    for (let i = 0; i < CELL_COUNT - 1; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 2;
      positions.push({
        x: centerX + Math.cos(angle) * layoutRadius,
        y: centerY + Math.sin(angle) * layoutRadius,
      });
    }
    return positions;
  }
}
