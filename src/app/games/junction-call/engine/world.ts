export const SWITCH_IDS = ["s1", "s2u", "s2l"] as const;
export type SwitchId = (typeof SWITCH_IDS)[number];

export type SwitchValue = 0 | 1;

export type Branch = "upper" | "lower";

export const PLATFORM_IDS = [0, 1, 2, 3] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export interface Train {
  readonly id: number;
  readonly destination: PlatformId;
  x: number;
  y: number;
  branch: Branch | null;
  platform: PlatformId | null;
}

export interface DeliveryEvent {
  readonly trainId: number;
  readonly correct: boolean;
  readonly platform: PlatformId;
  readonly destination: PlatformId;
}

/** 分岐点のx位置(0〜1比率)。本線→上下分岐→各2本のプラットフォームへと段々に分かれる。 */
export const S1_X = 0.35;
export const S2_X = 0.68;
export const EXIT_X = 1;

export const SPINE_Y = 0.5;
export const BRANCH_Y: Readonly<Record<Branch, number>> = { upper: 0.22, lower: 0.78 };
export const PLATFORM_Y: Readonly<Record<PlatformId, number>> = {
  0: 0.08,
  1: 0.36,
  2: 0.64,
  3: 0.92,
};

/** 上の分岐はプラットフォーム0/1へ、下の分岐は2/3へ更に分かれる。 */
export const BRANCH_PLATFORMS: Readonly<Record<Branch, readonly [PlatformId, PlatformId]>> = {
  upper: [0, 1],
  lower: [2, 3],
};

/** 各分岐の2段目の切換器がどのスイッチIDに対応するか。 */
export const BRANCH_SWITCH: Readonly<Record<Branch, SwitchId>> = { upper: "s2u", lower: "s2l" };

const LIVES_START = 3;
const Y_LERP_RATE = 7; // 1秒あたりの追従率

const SPAWN_INTERVAL_START = 2.4;
const SPAWN_INTERVAL_MIN = 0.9;
const SPAWN_INTERVAL_DECAY_PER_SEC = 0.02;

const TRAIN_SPEED_START = 0.15; // x比率/秒
const TRAIN_SPEED_MAX = 0.3;
const TRAIN_SPEED_GROWTH_PER_SEC = 0.002;

const DELIVERY_SCORE_BASE = 10;
const DELIVERY_COMBO_BONUS_STEP = 2;
const DELIVERY_COMBO_BONUS_CAP = 10;

/** 切換器の位置(本線上の分岐点そのもの)。描画と当たり判定の両方で使う。 */
export function switchRatioPosition(id: SwitchId): { xRatio: number; yRatio: number } {
  if (id === "s1") return { xRatio: S1_X, yRatio: SPINE_Y };
  if (id === "s2u") return { xRatio: S2_X, yRatio: BRANCH_Y.upper };
  return { xRatio: S2_X, yRatio: BRANCH_Y.lower };
}

export function switchScreenPosition(
  id: SwitchId,
  stageWidth: number,
  stageHeight: number,
): { x: number; y: number } {
  const ratio = switchRatioPosition(id);
  return { x: ratio.xRatio * stageWidth, y: ratio.yRatio * stageHeight };
}

/** 画面上の座標から、ヒット半径(比率)以内にある切換器を1つ選ぶ。複数が範囲に入ったら最も近いものを選ぶ。 */
export function switchAtPoint(
  x: number,
  y: number,
  stageWidth: number,
  stageHeight: number,
  hitRadius: number,
): SwitchId | null {
  let closest: SwitchId | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const id of SWITCH_IDS) {
    const pos = switchScreenPosition(id, stageWidth, stageHeight);
    const distance = Math.hypot(pos.x - x, pos.y - y);
    if (distance <= hitRadius && distance < closestDistance) {
      closest = id;
      closestDistance = distance;
    }
  }
  return closest;
}

export class JunctionWorld {
  trains: Train[] = [];
  switches: Record<SwitchId, SwitchValue> = { s1: 0, s2u: 0, s2l: 0 };
  score = 0;
  lives = LIVES_START;
  comboStreak = 0;
  deliveries = 0;
  elapsed = 0;
  isOver = false;
  /** falseにすると自動発生を止める。決定的な検証をしたい単体テスト用の切り口。 */
  autoSpawnEnabled = true;

  onDelivery: ((event: DeliveryEvent) => void) | null = null;

  private spawnTimer = SPAWN_INTERVAL_START;
  private nextId = 1;
  private isFirstAutoSpawn = true;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.trains = [];
    this.switches = { s1: 0, s2u: 0, s2l: 0 };
    this.score = 0;
    this.lives = LIVES_START;
    this.comboStreak = 0;
    this.deliveries = 0;
    this.elapsed = 0;
    this.isOver = false;
    this.spawnTimer = SPAWN_INTERVAL_START;
    this.nextId = 1;
    this.isFirstAutoSpawn = true;
  }

  toggleSwitch(id: SwitchId): void {
    if (this.isOver) return;
    this.switches[id] = this.switches[id] === 0 ? 1 : 0;
  }

  /** 新しい列車を発生させる。行き先を省略するとランダムに決まる(通常プレイ用)。テストからは明示指定できる。 */
  spawnTrain(destination?: PlatformId): Train {
    const train: Train = {
      id: this.nextId++,
      destination: destination ?? this.pickAutoDestination(),
      x: 0,
      y: SPINE_Y,
      branch: null,
      platform: null,
    };
    this.trains.push(train);
    return train;
  }

  /** 最初の自動発生列車は必ずプラットフォーム0(初期スイッチ設定のまま届く)にし、
   *  何も操作しなくても最初の1本が届く様子を見せる導入にする。以降はランダム。 */
  private pickAutoDestination(): PlatformId {
    if (this.isFirstAutoSpawn) {
      this.isFirstAutoSpawn = false;
      return PLATFORM_IDS[0];
    }
    return PLATFORM_IDS[Math.floor(Math.random() * PLATFORM_IDS.length)];
  }

  private currentSpawnInterval(): number {
    return Math.max(
      SPAWN_INTERVAL_MIN,
      SPAWN_INTERVAL_START - this.elapsed * SPAWN_INTERVAL_DECAY_PER_SEC,
    );
  }

  private currentSpeed(): number {
    return Math.min(TRAIN_SPEED_MAX, TRAIN_SPEED_START + this.elapsed * TRAIN_SPEED_GROWTH_PER_SEC);
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.elapsed += deltaSeconds;

    if (this.autoSpawnEnabled) {
      this.spawnTimer -= deltaSeconds;
      if (this.spawnTimer <= 0) {
        this.spawnTrain();
        this.spawnTimer += this.currentSpawnInterval();
      }
    }

    const speed = this.currentSpeed();
    for (let i = this.trains.length - 1; i >= 0; i--) {
      const train = this.trains[i];
      const prevX = train.x;
      train.x += speed * deltaSeconds;

      if (train.branch === null && prevX < S1_X && train.x >= S1_X) {
        train.branch = this.switches.s1 === 0 ? "upper" : "lower";
      }

      if (train.branch !== null && train.platform === null && prevX < S2_X && train.x >= S2_X) {
        const branch = train.branch;
        const [low, high] = BRANCH_PLATFORMS[branch];
        train.platform = this.switches[BRANCH_SWITCH[branch]] === 0 ? low : high;
      }

      const targetY =
        train.platform !== null
          ? PLATFORM_Y[train.platform]
          : train.branch !== null
            ? BRANCH_Y[train.branch]
            : SPINE_Y;
      train.y += (targetY - train.y) * Math.min(1, Y_LERP_RATE * deltaSeconds);

      if (train.x < EXIT_X) continue;

      const platform = train.platform;
      if (platform === null) {
        // S1_X < S2_X < EXIT_X なので幾何的には必ず確定しているはずだが、
        // 型を安全に絞り込むためにガードしておく。
        this.trains.splice(i, 1);
        continue;
      }
      this.deliverTrain(train, platform);
      this.trains.splice(i, 1);
    }
  }

  private deliverTrain(train: Train, platform: PlatformId): void {
    const correct = platform === train.destination;

    if (correct) {
      this.comboStreak += 1;
      const bonus =
        Math.min(this.comboStreak - 1, DELIVERY_COMBO_BONUS_CAP) * DELIVERY_COMBO_BONUS_STEP;
      this.score += DELIVERY_SCORE_BASE + bonus;
      this.deliveries += 1;
    } else {
      this.comboStreak = 0;
      this.lives -= 1;
      if (this.lives <= 0) {
        this.lives = 0;
        this.isOver = true;
      }
    }

    this.onDelivery?.({ trainId: train.id, correct, platform, destination: train.destination });
  }
}
