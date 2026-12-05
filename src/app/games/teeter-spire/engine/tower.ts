export const SLOTS_PER_LAYER = 3;
export type SlotIndex = 0 | 1 | 2;

export interface SlotPosition {
  layer: number;
  slot: SlotIndex;
}

/** 1層=3スロット（左・中央・右）。trueは在席、falseは既に抜かれて空いている。 */
export type TowerLayer = [boolean, boolean, boolean];

export const INITIAL_LAYER_COUNT = 12;
export const TOTAL_BLOCK_COUNT = INITIAL_LAYER_COUNT * SLOTS_PER_LAYER;

export const COLLAPSE_ANGLE = 0.32; // ラジアン。塔の傾きがこれを超えると崩壊
const BASE_STABILITY_GAIN = -0.9; // 無傷の塔は復元力が強く安定（負=バネのように傾きを戻す）
const INSTABILITY_GAIN_STEP = 0.085; // 1本抜くごとに復元力が弱まり、やがて不安定（正=傾きを増幅）側へ転じる
const ANGULAR_DAMPING = 1.6;
const BIAS_UNIT = 0.03; // 片側ばかり抜いたときに残る恒常的な偏りトルクの単位量
const SHAKE_GAIN = 0.15; // 引き出し中の急な動きが揺れに変換される度合い
const WIND_INTERVAL_START = 6;
const WIND_INTERVAL_MIN = 2;
const WIND_INTERVAL_STEP = 0.15; // 抜いた本数が増えるほど風(ランダム外乱)の間隔が短くなる
const WIND_IMPULSE = 0.05;

export const PULL_DISTANCE_FACTOR = 1.1; // ブロック幅の何倍ドラッグすれば引き出し完了か
export const PULL_RATE_KEYBOARD = 1.1; // Enter長押し時、1秒あたりに進む引き出し進捗

function createInitialLayers(): TowerLayer[] {
  const layers: TowerLayer[] = [];
  for (let i = 0; i < INITIAL_LAYER_COUNT; i++) layers.push([true, true, true]);
  return layers;
}

export function isSlotPresent(layers: readonly TowerLayer[], pos: SlotPosition): boolean {
  const layer = layers[pos.layer];
  if (!layer) return false;
  return layer[pos.slot];
}

/** 左(0)/右(2)は塔を傾ける向きを持つ。中央(1)は向きを持たない「安全」なスロット。 */
function slotBiasSign(slot: SlotIndex): -1 | 0 | 1 {
  if (slot === 0) return -1;
  if (slot === 2) return 1;
  return 0;
}

export interface TowerLayout {
  blockWidth: number;
  blockHeight: number;
  offsetX: number;
  offsetY: number;
  pivotX: number;
  pivotY: number;
}

/** ステージの実サイズから塔のブロックサイズと配置を求める。描画側とテスト側で共有する。 */
export function computeTowerLayout(stageWidth: number, stageHeight: number): TowerLayout {
  const marginRatio = 0.08;
  const maxWidth = stageWidth * (1 - marginRatio * 2);
  const maxHeight = stageHeight * (1 - marginRatio * 2);
  const blockWidth = Math.max(
    1,
    Math.min(maxWidth / SLOTS_PER_LAYER, maxHeight / (INITIAL_LAYER_COUNT * 0.42)),
  );
  const blockHeight = blockWidth * 0.42;
  const towerWidth = blockWidth * SLOTS_PER_LAYER;
  const towerHeight = blockHeight * INITIAL_LAYER_COUNT;
  const offsetX = (stageWidth - towerWidth) / 2;
  const pivotY = stageHeight * (1 - marginRatio);
  return {
    blockWidth,
    blockHeight,
    offsetX,
    offsetY: pivotY - towerHeight,
    pivotX: stageWidth / 2,
    pivotY,
  };
}

export function slotCenter(layout: TowerLayout, pos: SlotPosition): { x: number; y: number } {
  const rowFromTop = INITIAL_LAYER_COUNT - 1 - pos.layer;
  return {
    x: layout.offsetX + (pos.slot + 0.5) * layout.blockWidth,
    y: layout.offsetY + (rowFromTop + 0.5) * layout.blockHeight,
  };
}

export function slotAtPoint(x: number, y: number, layout: TowerLayout): SlotPosition | null {
  const col = Math.floor((x - layout.offsetX) / layout.blockWidth);
  const rowFromTop = Math.floor((y - layout.offsetY) / layout.blockHeight);
  if (col < 0 || col >= SLOTS_PER_LAYER || rowFromTop < 0 || rowFromTop >= INITIAL_LAYER_COUNT) {
    return null;
  }
  return { layer: INITIAL_LAYER_COUNT - 1 - rowFromTop, slot: col as SlotIndex };
}

/**
 * ドラッグ距離(dragX、px)からそのスロットの引き出し進捗(0..1)を求める。
 * 左スロットは左方向、右スロットは右方向に引いたときだけ進み、中央は両方向で進む。
 */
export function computePullProgress(slot: SlotIndex, dragX: number, blockWidth: number): number {
  if (blockWidth <= 0) return 0;
  const aligned = slot === 0 ? -dragX : slot === 2 ? dragX : Math.abs(dragX);
  return Math.min(1, Math.max(0, aligned / (blockWidth * PULL_DISTANCE_FACTOR)));
}

export class TowerWorld {
  layers: TowerLayer[] = [];
  removedCount = 0;
  score = 0;
  angle = 0;
  angularVelocity = 0;
  asymmetryBias = 0;
  grabbed: SlotPosition | null = null;
  pullProgress = 0;
  isOver = false;
  elapsed = 0;

  private windTimer = WIND_INTERVAL_START;
  private windDirection: 1 | -1 = 1;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.layers = createInitialLayers();
    this.removedCount = 0;
    this.score = 0;
    this.angle = 0;
    this.angularVelocity = 0;
    this.asymmetryBias = 0;
    this.grabbed = null;
    this.pullProgress = 0;
    this.isOver = false;
    this.elapsed = 0;
    this.windTimer = WIND_INTERVAL_START;
    this.windDirection = 1;
  }

  get remainingBlockCount(): number {
    let count = 0;
    for (const layer of this.layers) for (const present of layer) if (present) count++;
    return count;
  }

  /** 0(崩壊寸前)〜100(無傷)で傾きを正規化した安定度。HUD表示用。 */
  get stabilityPercent(): number {
    return Math.max(
      0,
      Math.min(100, Math.round((1 - Math.abs(this.angle) / COLLAPSE_ANGLE) * 100)),
    );
  }

  isSlotPresent(pos: SlotPosition): boolean {
    return isSlotPresent(this.layers, pos);
  }

  /** スロットを掴む。空席/既に何か掴んでいる/ゲームオーバー中なら何もしない。 */
  grab(pos: SlotPosition): boolean {
    if (this.isOver || this.grabbed) return false;
    if (!this.isSlotPresent(pos)) return false;
    this.grabbed = { layer: pos.layer, slot: pos.slot };
    this.pullProgress = 0;
    return true;
  }

  /**
   * 掴んでいるブロックの引き出し進捗を絶対値で更新する。
   * 進捗の変化量そのものを、そのスロットの向きに応じた揺れとして塔の角速度に加える
   * （左右のスロットを急に引く/戻すと揺れ、中央は揺れない「安全地帯」）。
   */
  setPullProgress(progress: number): void {
    if (this.isOver || !this.grabbed) return;
    const clamped = Math.min(1, Math.max(0, progress));
    const delta = clamped - this.pullProgress;
    this.pullProgress = clamped;
    this.angularVelocity += delta * SHAKE_GAIN * slotBiasSign(this.grabbed.slot);
  }

  /** 進捗が十分なら撤去を確定してスコア・不安定要素を更新する。足りなければ戻すだけ。成功したかを返す。 */
  releaseGrab(): boolean {
    if (this.isOver || !this.grabbed) return false;
    const pos = this.grabbed;
    const succeeded = this.pullProgress >= 1;
    if (succeeded) {
      this.layers[pos.layer][pos.slot] = false;
      this.removedCount += 1;
      this.score = this.removedCount * 10;
      const weight = (this.layers.length - pos.layer) / this.layers.length;
      this.asymmetryBias += slotBiasSign(pos.slot) * weight * BIAS_UNIT;
    }
    this.grabbed = null;
    this.pullProgress = 0;
    return succeeded;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.elapsed += deltaSeconds;

    this.windTimer -= deltaSeconds;
    if (this.windTimer <= 0) {
      this.angularVelocity += WIND_IMPULSE * this.windDirection;
      this.windDirection = this.windDirection === 1 ? -1 : 1;
      this.windTimer = Math.max(
        WIND_INTERVAL_MIN,
        WIND_INTERVAL_START - this.removedCount * WIND_INTERVAL_STEP,
      );
    }

    // 無傷の塔は復元力(負のgain)で安定するが、抜くほどgainが上がり、
    // やがて正(=傾きを増幅する不安定平衡)に転じて崩壊しやすくなる。
    const gain = BASE_STABILITY_GAIN + this.removedCount * INSTABILITY_GAIN_STEP;
    const torque = gain * this.angle - ANGULAR_DAMPING * this.angularVelocity + this.asymmetryBias;
    this.angularVelocity += torque * deltaSeconds;
    this.angle += this.angularVelocity * deltaSeconds;

    if (Math.abs(this.angle) >= COLLAPSE_ANGLE) {
      this.angle = (this.angle < 0 ? -1 : 1) * COLLAPSE_ANGLE;
      this.isOver = true;
    }
  }
}
