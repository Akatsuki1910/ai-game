const FISH_KIND_LIST = ["tuna", "uni", "salmon", "squid"] as const;
export type FishKind = (typeof FISH_KIND_LIST)[number];
export { FISH_KIND_LIST };

interface FishDef {
  readonly label: string;
  readonly minValue: number;
  readonly maxValue: number;
}

const FISH_DEFS: Readonly<Record<FishKind, FishDef>> = {
  tuna: { label: "マグロ", minValue: 70, maxValue: 130 },
  uni: { label: "ウニ", minValue: 45, maxValue: 85 },
  salmon: { label: "サーモン", minValue: 30, maxValue: 60 },
  squid: { label: "イカ", minValue: 15, maxValue: 35 },
};

export function fishLabel(kind: FishKind): string {
  return FISH_DEFS[kind].label;
}

export function createEmptyFishStock(): Record<FishKind, number> {
  return { tuna: 0, uni: 0, salmon: 0, squid: 0 };
}

export const START_BUDGET = 250;
export const MAX_MISSED_ORDERS = 3;
export const BID_STEP = 10;

const AUCTION_DURATION_START = 7;
const AUCTION_DURATION_MIN = 3.5;
const AUCTION_DURATION_DECAY_PER_LEVEL = 0.3;

const ORDER_TIME_PER_ITEM_START = 5;
const ORDER_TIME_PER_ITEM_MIN = 2.5;
const ORDER_TIME_PER_ITEM_DECAY_PER_LEVEL = 0.15;
const ORDER_TIME_BUFFER_SECONDS = 2;

const RIVAL_AGGRESSION_START = 0.7;
const RIVAL_AGGRESSION_MAX = 1.2;
const RIVAL_AGGRESSION_GROWTH_PER_LEVEL = 0.04;
const RIVAL_JITTER_RANGE = 0.2;

const ORDER_KIND_COUNT_LEVEL_STEP = 2;
const ORDER_PER_KIND_LEVEL_STEP = 4;
const MAX_ORDER_PER_KIND = 3;

const BASE_ORDER_REWARD = 120;
const ORDER_REWARD_PER_LEVEL = 25;
const ORDER_REWARD_PER_REMAINING_SECOND = 2;

export function auctionDurationForLevel(level: number): number {
  return Math.max(
    AUCTION_DURATION_MIN,
    AUCTION_DURATION_START - AUCTION_DURATION_DECAY_PER_LEVEL * (level - 1),
  );
}

export function orderTimePerItemForLevel(level: number): number {
  return Math.max(
    ORDER_TIME_PER_ITEM_MIN,
    ORDER_TIME_PER_ITEM_START - ORDER_TIME_PER_ITEM_DECAY_PER_LEVEL * (level - 1),
  );
}

export function orderTimeSecondsForLevel(level: number, totalItems: number): number {
  return orderTimePerItemForLevel(level) * totalItems + ORDER_TIME_BUFFER_SECONDS;
}

export function rivalAggressionForLevel(level: number): number {
  return Math.min(
    RIVAL_AGGRESSION_MAX,
    RIVAL_AGGRESSION_START + RIVAL_AGGRESSION_GROWTH_PER_LEVEL * (level - 1),
  );
}

export function orderKindCountForLevel(level: number): number {
  return Math.min(FISH_KIND_LIST.length, 1 + Math.floor((level - 1) / ORDER_KIND_COUNT_LEVEL_STEP));
}

export function orderPerKindCountForLevel(level: number): number {
  return Math.min(MAX_ORDER_PER_KIND, 1 + Math.floor((level - 1) / ORDER_PER_KIND_LEVEL_STEP));
}

function shuffledKinds(): FishKind[] {
  const kinds = [...FISH_KIND_LIST];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = kinds[i];
    kinds[i] = kinds[j];
    kinds[j] = temp;
  }
  return kinds;
}

/** レベルに応じた魚種数・種別ごとの必要数で注文を組み立てる。合計は常に1個以上になる。 */
export function buildOrder(level: number): Record<FishKind, number> {
  const order = createEmptyFishStock();
  const kindCount = orderKindCountForLevel(level);
  const perKind = orderPerKindCountForLevel(level);
  const kinds = shuffledKinds();
  for (let i = 0; i < kindCount; i++) {
    order[kinds[i]] = perKind;
  }
  return order;
}

export function orderTotalItems(order: Readonly<Record<FishKind, number>>): number {
  return FISH_KIND_LIST.reduce((sum, kind) => sum + order[kind], 0);
}

export function isOrderFulfilled(
  order: Readonly<Record<FishKind, number>>,
  inventory: Readonly<Record<FishKind, number>>,
): boolean {
  return FISH_KIND_LIST.every((kind) => inventory[kind] >= order[kind]);
}

export interface CurrentFish {
  readonly kind: FishKind;
  readonly label: string;
  readonly qualityRatio: number;
  readonly trueValue: number;
}

export interface AuctionResolvedEvent {
  readonly kind: FishKind;
  readonly won: boolean;
  readonly playerBid: number;
  readonly rivalBid: number;
  readonly trueValue: number;
}

export interface OrderCompletedEvent {
  readonly level: number;
  readonly reward: number;
}

export interface OrderMissedEvent {
  readonly level: number;
  readonly missedOrders: number;
}

function randomFishKind(): FishKind {
  return FISH_KIND_LIST[Math.floor(Math.random() * FISH_KIND_LIST.length)];
}

function randomJitter(): number {
  return 1 - RIVAL_JITTER_RANGE / 2 + Math.random() * RIVAL_JITTER_RANGE;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function defaultFish(): CurrentFish {
  const kind: FishKind = "tuna";
  return { kind, label: fishLabel(kind), qualityRatio: 0, trueValue: FISH_DEFS[kind].minValue };
}

/**
 * 魚市場のせり台で仕入れて注文を仕上げるリアルタイム商い経営パズル。
 * 1匹ずつ現れる魚にsetPlayerBid()で値を付け、lockBid()で即決する
 * (放置するとauctionTimeRemainingが尽きた時点の入札額で自動的に解決される)。
 * 競り落とした魚の在庫でorderを満たすと報酬が入ってlevelが進む。
 * orderTimeRemainingが尽きるとmissedOrdersが増え、MAX_MISSED_ORDERS回見送るとisOverになる。
 */
export class AuctionWorld {
  level = 1;
  score = 0;
  budget = START_BUDGET;
  missedOrders = 0;
  isOver = false;

  roundId = 0;
  orderId = 0;

  currentFish: CurrentFish = defaultFish();
  auctionDuration = 0;
  auctionTimeRemaining = 0;
  playerBid = 0;
  rivalBid = 0;

  order: Record<FishKind, number> = createEmptyFishStock();
  orderTimeTotal = 0;
  orderTimeRemaining = 0;
  inventory: Record<FishKind, number> = createEmptyFishStock();

  lastResolved: AuctionResolvedEvent | null = null;

  onAuctionResolved: ((event: AuctionResolvedEvent) => void) | null = null;
  onOrderCompleted: ((event: OrderCompletedEvent) => void) | null = null;
  onOrderMissed: ((event: OrderMissedEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.level = 1;
    this.score = 0;
    this.budget = START_BUDGET;
    this.missedOrders = 0;
    this.isOver = false;
    this.inventory = createEmptyFishStock();
    this.lastResolved = null;
    this.generateOrder(this.level);
    this.startAuction(this.level);
  }

  setPlayerBid(amount: number): void {
    if (this.isOver) return;
    this.playerBid = clamp(Math.round(amount), 0, this.budget);
  }

  /** 現在の入札額でこの競りを即座に確定させる。 */
  lockBid(): void {
    if (this.isOver) return;
    this.resolveAuction();
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.auctionTimeRemaining = Math.max(0, this.auctionTimeRemaining - deltaSeconds);
    if (this.auctionTimeRemaining <= 0) {
      this.resolveAuction();
      if (this.isOver) return;
    }

    this.orderTimeRemaining = Math.max(0, this.orderTimeRemaining - deltaSeconds);
    if (this.orderTimeRemaining <= 0) {
      this.missOrder();
    }
  }

  private resolveAuction(): void {
    const fish = this.currentFish;
    const won = this.playerBid > this.rivalBid;
    if (won) {
      this.budget -= this.playerBid;
      this.inventory = { ...this.inventory, [fish.kind]: this.inventory[fish.kind] + 1 };
    }

    const event: AuctionResolvedEvent = {
      kind: fish.kind,
      won,
      playerBid: this.playerBid,
      rivalBid: this.rivalBid,
      trueValue: fish.trueValue,
    };
    this.lastResolved = event;
    this.onAuctionResolved?.(event);

    if (won) this.checkOrderFulfilled();
    if (!this.isOver) this.startAuction(this.level);
  }

  /** 注文が満たされていれば在庫を消費して報酬を払い、レベルを進めて次の注文を生成する。 */
  private checkOrderFulfilled(): void {
    if (!isOrderFulfilled(this.order, this.inventory)) return;

    const nextInventory = { ...this.inventory };
    for (const kind of FISH_KIND_LIST) {
      nextInventory[kind] -= this.order[kind];
    }
    this.inventory = nextInventory;

    const reward =
      BASE_ORDER_REWARD +
      ORDER_REWARD_PER_LEVEL * this.level +
      Math.floor(this.orderTimeRemaining) * ORDER_REWARD_PER_REMAINING_SECOND;
    this.score += reward;
    this.budget += reward;
    this.onOrderCompleted?.({ level: this.level, reward });

    this.level += 1;
    this.generateOrder(this.level);
  }

  private missOrder(): void {
    this.missedOrders += 1;
    this.onOrderMissed?.({ level: this.level, missedOrders: this.missedOrders });
    if (this.missedOrders >= MAX_MISSED_ORDERS) {
      this.isOver = true;
      return;
    }
    this.generateOrder(this.level);
  }

  private generateFish(): CurrentFish {
    const kind = randomFishKind();
    const def = FISH_DEFS[kind];
    const qualityRatio = Math.random();
    const trueValue = Math.round(def.minValue + qualityRatio * (def.maxValue - def.minValue));
    return { kind, label: def.label, qualityRatio, trueValue };
  }

  private startAuction(level: number): void {
    this.roundId += 1;
    this.currentFish = this.generateFish();
    this.auctionDuration = auctionDurationForLevel(level);
    this.auctionTimeRemaining = this.auctionDuration;
    this.rivalBid = Math.round(
      this.currentFish.trueValue * rivalAggressionForLevel(level) * randomJitter(),
    );
    this.playerBid = 0;
  }

  /** 新しい注文を生成する。生成直後にcheckOrderFulfilled()を呼ぶため、繰り越した在庫だけで
   * 既に満たせる注文が来た場合はその場で連続達成できる(在庫は有限なので必ず収束する)。 */
  private generateOrder(level: number): void {
    this.orderId += 1;
    this.order = buildOrder(level);
    this.orderTimeTotal = orderTimeSecondsForLevel(level, orderTotalItems(this.order));
    this.orderTimeRemaining = this.orderTimeTotal;
    this.checkOrderFulfilled();
  }
}
