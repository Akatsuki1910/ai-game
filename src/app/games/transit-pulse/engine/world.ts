export const STATION_SHAPES = ["circle", "square", "triangle"] as const;
export type StationShape = (typeof STATION_SHAPES)[number];

/** 駅が解放される順番とその形。固定順なので毎回同じ構成になる。 */
export const STATION_SHAPE_SEQUENCE: readonly StationShape[] = [
  "circle",
  "square",
  "triangle",
  "square",
  "circle",
  "triangle",
  "square",
];

export const INITIAL_STATION_COUNT = 4;
export const MAX_STATION_COUNT = STATION_SHAPE_SEQUENCE.length;
export const MAX_QUEUE = 6;
export const TRAIN_CAPACITY = 5;

const INITIAL_SPAWN_SECONDS = 1.6;
const MIN_SPAWN_SECONDS = 0.8;
const SPAWN_DECAY_PER_DELIVERY = 0.03;

const DWELL_SECONDS = 0.35;
const TRAVEL_SECONDS = 0.75;

const STATION_UNLOCK_EVERY_DELIVERIES = 5;
const SCORE_PER_DELIVERY = 100;

export interface Station {
  readonly index: number;
  readonly shape: StationShape;
  waiting: StationShape[];
}

export type TrainPhase = "idle" | "dwell" | "travel";

export interface TrainState {
  /** `line` 上での現在位置(インデックス)。travel 中は出発した駅の位置。 */
  lineIndex: number;
  /** travel 中の目的地（`line` 上のインデックス）。dwell/idle 中は lineIndex と同じ。 */
  targetLineIndex: number;
  dir: 1 | -1;
  phase: TrainPhase;
  /** 現在フェーズの残り秒数(0に向かって減る)。 */
  timer: number;
  /** 現在フェーズの合計秒数。進捗率の算出に使う。 */
  duration: number;
}

export interface DeliverEvent {
  stationIndex: number;
  count: number;
}

export interface OverflowEvent {
  stationIndex: number;
}

function randomOtherShape(shape: StationShape): StationShape {
  const options = STATION_SHAPES.filter((candidate) => candidate !== shape);
  return options[Math.floor(Math.random() * options.length)];
}

/**
 * ミニ地下鉄ネットワーク構築のリアルタイムパズル。
 * 駅どうしをドラッグで結んで一本の路線を伸ばすと、電車が往復して乗客を運び始める。
 * 乗客は行き先の形(丸/四角/三角)を持ち、その形の駅が路線に含まれていなければ
 * 電車に拾ってもらえず駅に溜まり続ける。溜まりすぎた駅が出ると即座にゲームオーバー。
 */
export class TransitWorld {
  private _stations: Station[] = [];
  private _line: number[] = [];
  private spawnTimer = 0;
  private _train: TrainState = {
    lineIndex: 0,
    targetLineIndex: 0,
    dir: 1,
    phase: "idle",
    timer: 0,
    duration: 0,
  };
  private onboard: StationShape[] = [];
  private deliveries = 0;
  private unlockedLevel = 0;

  score = 0;
  isOver = false;
  overflowStationIndex: number | null = null;

  onDeliver: ((event: DeliverEvent) => void) | null = null;
  onOverflow: ((event: OverflowEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  get stations(): readonly Station[] {
    return this._stations;
  }

  get line(): readonly number[] {
    return this._line;
  }

  get train(): Readonly<TrainState> {
    return this._train;
  }

  get onboardCount(): number {
    return this.onboard.length;
  }

  get deliveryCount(): number {
    return this.deliveries;
  }

  get spawnInterval(): number {
    return Math.max(
      MIN_SPAWN_SECONDS,
      INITIAL_SPAWN_SECONDS - this.deliveries * SPAWN_DECAY_PER_DELIVERY,
    );
  }

  reset(): void {
    this._stations = STATION_SHAPE_SEQUENCE.slice(0, INITIAL_STATION_COUNT).map((shape, index) => ({
      index,
      shape,
      waiting: [],
    }));
    this.spawnTimer = INITIAL_SPAWN_SECONDS;
    this._line = [];
    this.onboard = [];
    this._train = {
      lineIndex: 0,
      targetLineIndex: 0,
      dir: 1,
      phase: "idle",
      timer: 0,
      duration: 0,
    };
    this.deliveries = 0;
    this.unlockedLevel = 0;
    this.score = 0;
    this.isOver = false;
    this.overflowStationIndex = null;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.advanceSpawns(deltaSeconds);
    if (this.isOver) return;
    this.advanceTrain(deltaSeconds);
  }

  /**
   * 駅 fromIndex から駅 toIndex へ路線を伸ばす。
   * 路線が空なら任意の2駅で開始でき、以降は路線の両端からしか伸ばせない。
   */
  extendLine(fromIndex: number, toIndex: number): boolean {
    if (this.isOver) return false;
    if (fromIndex === toIndex) return false;
    if (!this._stations[fromIndex] || !this._stations[toIndex]) return false;
    if (this._line.includes(toIndex)) return false;

    if (this._line.length === 0) {
      this._line = [fromIndex, toIndex];
      this.startTrain();
      return true;
    }

    if (fromIndex === this._line[this._line.length - 1]) {
      this._line = [...this._line, toIndex];
      return true;
    }
    if (fromIndex === this._line[0]) {
      this._line = [toIndex, ...this._line];
      this._train.lineIndex += 1;
      this._train.targetLineIndex += 1;
      return true;
    }
    return false;
  }

  /** 駅 stationIndex が今ドラッグの起点として有効か(路線が空、または路線の端)。 */
  canStartFrom(stationIndex: number): boolean {
    if (!this._stations[stationIndex]) return false;
    return (
      this._line.length === 0 ||
      stationIndex === this._line[0] ||
      stationIndex === this._line[this._line.length - 1]
    );
  }

  private startTrain(): void {
    this._train = {
      lineIndex: 0,
      targetLineIndex: 0,
      dir: 1,
      phase: "dwell",
      timer: DWELL_SECONDS,
      duration: DWELL_SECONDS,
    };
    this.visitStation(this._line[0]);
  }

  /**
   * 乗客は駅ごとに個別の間隔ではなく、全体で1つのタイマーからランダムな駅へ湧く。
   * 駅数が増えても湧く総量が増えすぎないようにして、路線を伸ばすほど運びやすくなるようにする。
   */
  private advanceSpawns(deltaSeconds: number): void {
    this.spawnTimer -= deltaSeconds;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = this.spawnInterval;

    const stationIndex = Math.floor(Math.random() * this._stations.length);
    const station = this._stations[stationIndex];
    if (station.waiting.length >= MAX_QUEUE) {
      this.isOver = true;
      this.overflowStationIndex = stationIndex;
      this.onOverflow?.({ stationIndex });
      return;
    }
    station.waiting.push(randomOtherShape(station.shape));
  }

  private advanceTrain(deltaSeconds: number): void {
    if (this._line.length < 2 || this._train.phase === "idle") return;
    this._train.timer -= deltaSeconds;
    if (this._train.timer > 0) return;

    if (this._train.phase === "dwell") {
      this._train.phase = "travel";
      this._train.timer = TRAVEL_SECONDS;
      this._train.duration = TRAVEL_SECONDS;
      this._train.targetLineIndex = this._train.lineIndex + this._train.dir;
      return;
    }

    this._train.lineIndex = this._train.targetLineIndex;
    if (this._train.lineIndex <= 0) {
      this._train.lineIndex = 0;
      this._train.dir = 1;
    } else if (this._train.lineIndex >= this._line.length - 1) {
      this._train.lineIndex = this._line.length - 1;
      this._train.dir = -1;
    }
    this._train.targetLineIndex = this._train.lineIndex;
    this.visitStation(this._line[this._train.lineIndex]);
    this._train.phase = "dwell";
    this._train.timer = DWELL_SECONDS;
    this._train.duration = DWELL_SECONDS;
  }

  private visitStation(stationIndex: number): void {
    const station = this._stations[stationIndex];
    const beforeCount = this.onboard.length;
    this.onboard = this.onboard.filter((destination) => destination !== station.shape);
    const delivered = beforeCount - this.onboard.length;
    if (delivered > 0) {
      this.deliveries += delivered;
      this.score += delivered * SCORE_PER_DELIVERY;
      this.onDeliver?.({ stationIndex, count: delivered });
      this.maybeUnlockStations();
    }

    const reachable = new Set(this._line.map((index) => this._stations[index].shape));
    const stillWaiting: StationShape[] = [];
    for (const destination of station.waiting) {
      if (this.onboard.length < TRAIN_CAPACITY && reachable.has(destination)) {
        this.onboard.push(destination);
      } else {
        stillWaiting.push(destination);
      }
    }
    station.waiting = stillWaiting;
  }

  private maybeUnlockStations(): void {
    const targetLevel = Math.floor(this.deliveries / STATION_UNLOCK_EVERY_DELIVERIES);
    while (this.unlockedLevel < targetLevel && this._stations.length < MAX_STATION_COUNT) {
      this.unlockedLevel += 1;
      const index = this._stations.length;
      const shape = STATION_SHAPE_SEQUENCE[index];
      this._stations.push({ index, shape, waiting: [] });
    }
  }
}
