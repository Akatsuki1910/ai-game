export type EnemyKind = "grunt" | "runner" | "brute";

export interface Turret {
  level: number;
  damagePerSecond: number;
  range: number;
  /** 直近のtickで狙っていた敵のid。描画のビーム表現にのみ使う。 */
  targetEnemyId: number | null;
}

export interface Slot {
  /** コア(0)から外周(1)までの、レーン上の正規化位置。 */
  distance: number;
  turret: Turret | null;
}

export interface Lane {
  index: number;
  slots: Slot[];
}

export interface Enemy {
  id: number;
  laneIndex: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  /** 外周(1)からコア(0)へ向かう、レーン上の正規化距離。 */
  distance: number;
  speed: number;
  breachDamage: number;
  essenceReward: number;
  scoreOnKill: number;
}

export interface EnemyKilledEvent {
  laneIndex: number;
  kind: EnemyKind;
  essenceReward: number;
  scoreOnKill: number;
}

export interface CoreBreachedEvent {
  laneIndex: number;
  kind: EnemyKind;
  damage: number;
  coreHp: number;
}

export interface TurretPlacedEvent {
  laneIndex: number;
  slotIndex: number;
}

export interface TurretUpgradedEvent {
  laneIndex: number;
  slotIndex: number;
  level: number;
}

export interface GameOverEvent {
  survivedSeconds: number;
  score: number;
  kills: number;
  breaches: number;
}

export const LANE_COUNT = 4;
export const SLOTS_PER_LANE = 2;
/** 外側(出現地点に近い)→内側(コアに近い)の順。 */
export const SLOT_DISTANCES = [0.62, 0.32] as const;

export const CORE_MAX_HP = 100;
export const START_ESSENCE = 40;
export const ESSENCE_REGEN_PER_SECOND = 3;
export const ESSENCE_CAP = 260;

export const TURRET_BASE_COST = 20;
const TURRET_BASE_DAMAGE_PER_SECOND = 10;
const TURRET_BASE_RANGE = 0.22;
const TURRET_DAMAGE_GROWTH = 1.35;
const TURRET_RANGE_GROWTH = 1.08;
export const MAX_TURRET_LEVEL = 5;

const UPGRADE_COST_BASE = 18;
const UPGRADE_COST_GROWTH = 1.5;

const SPAWN_INTERVAL_INITIAL = 1.4;
const SPAWN_INTERVAL_BASE = 2.4;
const SPAWN_INTERVAL_DECAY_PER_SECOND = 0.02;
const SPAWN_INTERVAL_MIN = 0.7;

const RUNNER_UNLOCK_SECONDS = 12;
const BRUTE_UNLOCK_SECONDS = 30;
const ENEMY_HP_GROWTH_PER_SECOND = 0.25 / 60;

const ENEMY_STATS: Record<
  EnemyKind,
  { hp: number; speed: number; breachDamage: number; essenceReward: number; scoreOnKill: number }
> = {
  grunt: { hp: 30, speed: 0.085, breachDamage: 8, essenceReward: 8, scoreOnKill: 12 },
  runner: { hp: 16, speed: 0.16, breachDamage: 5, essenceReward: 6, scoreOnKill: 10 },
  brute: { hp: 90, speed: 0.05, breachDamage: 16, essenceReward: 18, scoreOnKill: 24 },
};

export function spawnIntervalForElapsed(elapsedSeconds: number): number {
  return Math.max(
    SPAWN_INTERVAL_MIN,
    SPAWN_INTERVAL_BASE - elapsedSeconds * SPAWN_INTERVAL_DECAY_PER_SECOND,
  );
}

/** 出現順(spawnIndex)と経過時間から敵種別を決める、完全に決定的な抽選。 */
export function pickEnemyKind(elapsedSeconds: number, spawnIndex: number): EnemyKind {
  const bruteUnlocked = elapsedSeconds >= BRUTE_UNLOCK_SECONDS;
  const runnerUnlocked = elapsedSeconds >= RUNNER_UNLOCK_SECONDS;
  if (bruteUnlocked && spawnIndex % 7 === 0) return "brute";
  if (runnerUnlocked && spawnIndex % 3 === 0) return "runner";
  return "grunt";
}

export function turretStatsForLevel(level: number): { damagePerSecond: number; range: number } {
  return {
    damagePerSecond: TURRET_BASE_DAMAGE_PER_SECOND * TURRET_DAMAGE_GROWTH ** (level - 1),
    range: TURRET_BASE_RANGE * TURRET_RANGE_GROWTH ** (level - 1),
  };
}

export function upgradeCostForLevel(level: number): number {
  return Math.round(UPGRADE_COST_BASE * UPGRADE_COST_GROWTH ** (level - 1));
}

/**
 * 中央のコアを自動で戦う砲台(タレット)を置いて守り続けるリアルタイム・タワーディフェンス
 * の純粋ロジック層。React / pixi.js には依存しない。すべての距離は正規化値
 * (0=コア、1=外周の出現地点)で表し、画面サイズへの写像は描画側(Game.tsx)の責務とする。
 */
export class OutpostSiegeWorld {
  lanes: Lane[] = [];
  enemies: Enemy[] = [];
  essence = START_ESSENCE;
  core = { hp: CORE_MAX_HP, maxHp: CORE_MAX_HP };
  elapsedSeconds = 0;
  score = 0;
  kills = 0;
  breaches = 0;
  isOver = false;

  private spawnTimer = SPAWN_INTERVAL_INITIAL;
  private spawnIndex = 0;
  private nextEnemyId = 1;

  onEnemyKilled: ((event: EnemyKilledEvent) => void) | null = null;
  onCoreBreached: ((event: CoreBreachedEvent) => void) | null = null;
  onTurretPlaced: ((event: TurretPlacedEvent) => void) | null = null;
  onTurretUpgraded: ((event: TurretUpgradedEvent) => void) | null = null;
  onGameOver: ((event: GameOverEvent) => void) | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.lanes = Array.from({ length: LANE_COUNT }, (_, index) => ({
      index,
      slots: SLOT_DISTANCES.map((distance) => ({ distance, turret: null })),
    }));
    this.enemies = [];
    this.essence = START_ESSENCE;
    this.core = { hp: CORE_MAX_HP, maxHp: CORE_MAX_HP };
    this.elapsedSeconds = 0;
    this.score = 0;
    this.kills = 0;
    this.breaches = 0;
    this.isOver = false;
    this.spawnTimer = SPAWN_INTERVAL_INITIAL;
    this.spawnIndex = 0;
    this.nextEnemyId = 1;
  }

  private getSlot(laneIndex: number, slotIndex: number): Slot | null {
    return this.lanes[laneIndex]?.slots[slotIndex] ?? null;
  }

  /** 空きスロットなら設置コスト、設置済みなら次段への強化コスト。上限到達時はnull。 */
  getActionCost(laneIndex: number, slotIndex: number): number | null {
    const slot = this.getSlot(laneIndex, slotIndex);
    if (!slot) return null;
    if (!slot.turret) return TURRET_BASE_COST;
    if (slot.turret.level >= MAX_TURRET_LEVEL) return null;
    return upgradeCostForLevel(slot.turret.level);
  }

  placeTurret(laneIndex: number, slotIndex: number): boolean {
    if (this.isOver) return false;
    const slot = this.getSlot(laneIndex, slotIndex);
    if (!slot || slot.turret) return false;
    if (this.essence < TURRET_BASE_COST) return false;

    this.essence -= TURRET_BASE_COST;
    slot.turret = { level: 1, ...turretStatsForLevel(1), targetEnemyId: null };
    this.onTurretPlaced?.({ laneIndex, slotIndex });
    return true;
  }

  upgradeTurret(laneIndex: number, slotIndex: number): boolean {
    if (this.isOver) return false;
    const slot = this.getSlot(laneIndex, slotIndex);
    if (!slot?.turret) return false;
    if (slot.turret.level >= MAX_TURRET_LEVEL) return false;
    const cost = upgradeCostForLevel(slot.turret.level);
    if (this.essence < cost) return false;

    this.essence -= cost;
    const nextLevel = slot.turret.level + 1;
    const stats = turretStatsForLevel(nextLevel);
    slot.turret.level = nextLevel;
    slot.turret.damagePerSecond = stats.damagePerSecond;
    slot.turret.range = stats.range;
    this.onTurretUpgraded?.({ laneIndex, slotIndex, level: nextLevel });
    return true;
  }

  /** 空きスロットなら設置、設置済みなら強化を行う。クリック/タップ/数字キーの共通入口。 */
  activateSlot(laneIndex: number, slotIndex: number): boolean {
    const slot = this.getSlot(laneIndex, slotIndex);
    if (!slot) return false;
    return slot.turret
      ? this.upgradeTurret(laneIndex, slotIndex)
      : this.placeTurret(laneIndex, slotIndex);
  }

  step(deltaSeconds: number): void {
    if (this.isOver || deltaSeconds <= 0) return;

    this.elapsedSeconds += deltaSeconds;
    this.essence = Math.min(ESSENCE_CAP, this.essence + ESSENCE_REGEN_PER_SECOND * deltaSeconds);

    this.spawnTimer -= deltaSeconds;
    while (this.spawnTimer <= 0) {
      this.spawnEnemy();
      this.spawnTimer += spawnIntervalForElapsed(this.elapsedSeconds);
    }

    for (const enemy of this.enemies) {
      enemy.distance = Math.max(0, enemy.distance - enemy.speed * deltaSeconds);
    }

    for (const lane of this.lanes) {
      for (const slot of lane.slots) {
        const turret = slot.turret;
        if (!turret) continue;
        const target = this.findTarget(lane.index, slot, turret);
        turret.targetEnemyId = target?.id ?? null;
        if (target) target.hp -= turret.damagePerSecond * deltaSeconds;
      }
    }

    this.resolveEnemies();

    if (!this.isOver && this.core.hp <= 0) {
      this.isOver = true;
      this.onGameOver?.({
        survivedSeconds: this.elapsedSeconds,
        score: this.score,
        kills: this.kills,
        breaches: this.breaches,
      });
    }
  }

  private findTarget(laneIndex: number, slot: Slot, turret: Turret): Enemy | undefined {
    let best: Enemy | undefined;
    for (const enemy of this.enemies) {
      if (enemy.laneIndex !== laneIndex) continue;
      if (Math.abs(enemy.distance - slot.distance) > turret.range) continue;
      if (!best || enemy.distance < best.distance) best = enemy;
    }
    return best;
  }

  private resolveEnemies(): void {
    const survivors: Enemy[] = [];
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) {
        this.kills += 1;
        this.essence = Math.min(ESSENCE_CAP, this.essence + enemy.essenceReward);
        this.score += enemy.scoreOnKill;
        this.onEnemyKilled?.({
          laneIndex: enemy.laneIndex,
          kind: enemy.kind,
          essenceReward: enemy.essenceReward,
          scoreOnKill: enemy.scoreOnKill,
        });
        continue;
      }
      if (enemy.distance <= 0) {
        this.breaches += 1;
        this.core.hp = Math.max(0, this.core.hp - enemy.breachDamage);
        this.onCoreBreached?.({
          laneIndex: enemy.laneIndex,
          kind: enemy.kind,
          damage: enemy.breachDamage,
          coreHp: this.core.hp,
        });
        continue;
      }
      survivors.push(enemy);
    }
    this.enemies = survivors;
  }

  private spawnEnemy(): void {
    const kind = pickEnemyKind(this.elapsedSeconds, this.spawnIndex);
    const laneIndex = this.spawnIndex % LANE_COUNT;
    const stats = ENEMY_STATS[kind];
    const hpMultiplier = 1 + this.elapsedSeconds * ENEMY_HP_GROWTH_PER_SECOND;
    const maxHp = Math.round(stats.hp * hpMultiplier);

    this.enemies.push({
      id: this.nextEnemyId++,
      laneIndex,
      kind,
      hp: maxHp,
      maxHp,
      distance: 1,
      speed: stats.speed,
      breachDamage: stats.breachDamage,
      essenceReward: stats.essenceReward,
      scoreOnKill: stats.scoreOnKill,
    });
    this.spawnIndex += 1;
  }
}
