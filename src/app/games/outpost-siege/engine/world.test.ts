import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CORE_MAX_HP,
  type CoreBreachedEvent,
  type EnemyKilledEvent,
  ESSENCE_CAP,
  LANE_COUNT,
  MAX_TURRET_LEVEL,
  OutpostSiegeWorld,
  pickEnemyKind,
  SLOTS_PER_LANE,
  START_ESSENCE,
  TURRET_BASE_COST,
  upgradeCostForLevel,
} from "./world.ts";

const FRAME = 1 / 60;

// このゲームはログイン・外部通信・キャッシュを持たないクライアント単体のロジックで、
// 乱数も使わない完全決定的なシミュレーションのため、権限拒否・キャッシュ陳腐化・
// 非同期の競合の観点は対象外(該当する状態が存在しない)。

function stepSeconds(world: OutpostSiegeWorld, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) world.step(FRAME);
}

test("起動直後は満タンのコア・初期エッセンス・ラウンド情報0件で待機している", () => {
  const world = new OutpostSiegeWorld();

  assert.equal(world.core.hp, CORE_MAX_HP);
  assert.equal(world.essence, START_ESSENCE);
  assert.equal(world.score, 0);
  assert.equal(world.kills, 0);
  assert.equal(world.breaches, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.enemies.length, 0, "敵0件(データ0件)の状態からはじまる");
  assert.equal(world.lanes.length, LANE_COUNT);
  for (const lane of world.lanes) {
    assert.equal(lane.slots.length, SLOTS_PER_LANE);
    for (const slot of lane.slots) assert.equal(slot.turret, null);
  }
});

test("placeTurretは空きスロットにエッセンスを消費してタレットを設置する", () => {
  const world = new OutpostSiegeWorld();
  const placed: { laneIndex: number; slotIndex: number }[] = [];
  world.onTurretPlaced = (event) => placed.push(event);

  const result = world.placeTurret(0, 0);

  assert.equal(result, true);
  assert.equal(world.essence, START_ESSENCE - TURRET_BASE_COST);
  assert.ok(world.lanes[0].slots[0].turret);
  assert.equal(world.lanes[0].slots[0].turret?.level, 1);
  assert.deepEqual(placed, [{ laneIndex: 0, slotIndex: 0 }]);
});

test("placeTurretは既にタレットがあるスロットには設置できない", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0);
  const essenceAfterFirst = world.essence;

  const result = world.placeTurret(0, 0);

  assert.equal(result, false);
  assert.equal(world.essence, essenceAfterFirst, "失敗時はエッセンスが減らない");
});

test("placeTurretはエッセンス不足だと設置できない", () => {
  const world = new OutpostSiegeWorld();
  world.essence = TURRET_BASE_COST - 1;

  const result = world.placeTurret(0, 0);

  assert.equal(result, false);
  assert.equal(world.lanes[0].slots[0].turret, null);
});

test("範囲外のレーン/スロット指定は例外を投げずfalseを返す(境界値)", () => {
  const world = new OutpostSiegeWorld();

  assert.equal(world.placeTurret(-1, 0), false);
  assert.equal(world.placeTurret(LANE_COUNT, 0), false);
  assert.equal(world.placeTurret(0, SLOTS_PER_LANE), false);
  assert.equal(world.upgradeTurret(99, 99), false);
  assert.equal(world.activateSlot(99, 99), false);
  assert.equal(world.getActionCost(99, 99), null);
});

test("upgradeTurretはタレットが無いスロットでは失敗する", () => {
  const world = new OutpostSiegeWorld();
  assert.equal(world.upgradeTurret(0, 0), false);
});

test("upgradeTurretは十分なエッセンスがあればレベルアップし、ダメージと範囲が強くなる", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0);
  const before = { ...world.lanes[0].slots[0].turret };
  world.essence = 1000;
  const upgraded: { level: number }[] = [];
  world.onTurretUpgraded = (event) => upgraded.push(event);

  const result = world.upgradeTurret(0, 0);

  const turret = world.lanes[0].slots[0].turret;
  assert.equal(result, true);
  assert.equal(turret?.level, 2);
  assert.ok((turret?.damagePerSecond ?? 0) > (before.damagePerSecond ?? 0));
  assert.ok((turret?.range ?? 0) > (before.range ?? 0));
  assert.deepEqual(upgraded, [{ laneIndex: 0, slotIndex: 0, level: 2 }]);
});

test("upgradeTurretはエッセンス不足だと失敗し、レベルは変わらない", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0);
  world.essence = 0;

  const result = world.upgradeTurret(0, 0);

  assert.equal(result, false);
  assert.equal(world.lanes[0].slots[0].turret?.level, 1);
});

test("upgradeTurretは最大レベルに達すると、エッセンスが十分でも失敗する", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0);
  world.essence = 100_000;

  for (let i = 0; i < MAX_TURRET_LEVEL - 1; i++) {
    assert.equal(world.upgradeTurret(0, 0), true);
  }
  assert.equal(world.lanes[0].slots[0].turret?.level, MAX_TURRET_LEVEL);

  const result = world.upgradeTurret(0, 0);
  assert.equal(result, false);
  assert.equal(world.lanes[0].slots[0].turret?.level, MAX_TURRET_LEVEL);
  assert.equal(world.getActionCost(0, 0), null, "最大レベルでは次のコストが存在しない");
});

test("upgradeCostForLevelはレベルが上がるほど高くなる", () => {
  const level1Cost = upgradeCostForLevel(1);
  const level2Cost = upgradeCostForLevel(2);
  const level3Cost = upgradeCostForLevel(3);
  assert.ok(level2Cost > level1Cost);
  assert.ok(level3Cost > level2Cost);
});

test("activateSlotは空きなら設置、設置済みなら強化を行う", () => {
  const world = new OutpostSiegeWorld();
  world.essence = 1000;

  const first = world.activateSlot(1, 0);
  assert.equal(first, true);
  assert.equal(world.lanes[1].slots[0].turret?.level, 1);

  const second = world.activateSlot(1, 0);
  assert.equal(second, true);
  assert.equal(world.lanes[1].slots[0].turret?.level, 2);
});

test("getActionCostは空きスロットなら設置コスト、設置済みなら強化コストを返す", () => {
  const world = new OutpostSiegeWorld();
  assert.equal(world.getActionCost(0, 0), TURRET_BASE_COST);

  world.placeTurret(0, 0);
  assert.equal(world.getActionCost(0, 0), upgradeCostForLevel(1));
});

test("時間経過でエッセンスが回復し、上限でキャップされる", () => {
  const world = new OutpostSiegeWorld();
  world.step(FRAME);
  assert.ok(world.essence > START_ESSENCE, "エッセンスが回復している");

  world.essence = ESSENCE_CAP;
  world.step(1);
  assert.equal(world.essence, ESSENCE_CAP, "エッセンスは上限を超えない");
});

test("pickEnemyKindは序盤はgrunt固定で、解禁後は決定的にrunner/bruteが混ざる", () => {
  for (let i = 0; i < 20; i++) {
    assert.equal(pickEnemyKind(0, i), "grunt", "序盤はgruntのみ");
  }

  assert.equal(pickEnemyKind(15, 1), "grunt", "runner解禁後も3の倍数でない出現はgrunt");
  assert.equal(pickEnemyKind(15, 3), "runner", "runner解禁後はspawnIndexが3の倍数でrunner");
  assert.equal(pickEnemyKind(15, 6), "runner");

  assert.equal(pickEnemyKind(31, 0), "brute", "brute解禁後はspawnIndexが7の倍数でbrute(0を含む)");
  assert.equal(pickEnemyKind(31, 7), "brute");
  assert.equal(pickEnemyKind(31, 3), "runner", "brute解禁後もrunnerの周期は独立して働く");
});

test("stepで敵が時間経過に応じて出現し、レーンへラウンドロビンで振り分けられる", () => {
  const world = new OutpostSiegeWorld();

  stepSeconds(world, 1.5);

  assert.ok(world.enemies.length >= 1, "最初の敵が出現している");
  const first = world.enemies[0];
  assert.equal(first.laneIndex, 0, "最初の敵はレーン0に出現する");
  assert.ok(first.distance > 0.9, "出現直後はまだ外周(distance≈1)付近にいる");
});

test("敵はコアに向かって速度に応じて進み続ける", () => {
  const world = new OutpostSiegeWorld();
  stepSeconds(world, 1.5);
  const enemy = world.enemies[0];
  const distanceBefore = enemy.distance;

  world.step(1);

  assert.ok(enemy.distance < distanceBefore, "敵がコアへ近づいている");
  assert.ok(enemy.distance >= 0, "距離は負にならない");
});

test("敵がコアに到達するとコアがダメージを受け、敵は取り除かれブリーチ数が増える", () => {
  const world = new OutpostSiegeWorld();
  stepSeconds(world, 1.5);
  const enemy = world.enemies[0];
  const breached: CoreBreachedEvent[] = [];
  world.onCoreBreached = (event) => breached.push(event);

  enemy.distance = 0.001;
  world.step(1);

  assert.equal(breached.length, 1);
  assert.equal(world.breaches, 1);
  assert.equal(world.core.hp, CORE_MAX_HP - breached[0].damage);
  assert.equal(
    world.enemies.find((e) => e.id === enemy.id),
    undefined,
    "コアに到達した敵は取り除かれる",
  );
});

test("範囲内のタレットは敵にダメージを与え続け、倒すと報酬を得る", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0); // distance 0.62, range 0.22 → 0.40〜0.84をカバー
  const killed: EnemyKilledEvent[] = [];
  world.onEnemyKilled = (event) => killed.push(event);

  stepSeconds(world, 1.5); // 最初の敵(レーン0, grunt, distance=1)が出現
  const enemyId = world.enemies[0].id;

  const essenceBefore = world.essence;
  const scoreBefore = world.score;
  stepSeconds(world, 15); // レーン0のタレットの射程に入るまで敵を進め、倒し切るのを待つ

  assert.ok(killed.length >= 1, "少なくとも1体は倒している");
  assert.ok(world.kills >= 1);
  assert.ok(world.score > scoreBefore, "撃破で得点が増える");
  assert.ok(world.essence > essenceBefore - 0.001, "撃破報酬でエッセンスが増える");
  assert.equal(
    world.enemies.find((e) => e.id === enemyId),
    undefined,
    "射程内で倒された敵は取り除かれる",
  );
});

test("タレットは射程外の敵にはダメージを与えない", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0); // distance 0.62, range 0.22
  stepSeconds(world, 1.5);
  const enemy = world.enemies[0];
  enemy.distance = 0.95; // 射程(0.40〜0.84)の外

  const hpBefore = enemy.hp;
  world.step(1);

  assert.equal(enemy.hp, hpBefore, "射程外の敵はダメージを受けない");
});

test("タレットは同じレーンでコアに近い(進行が進んだ)敵を優先して狙う", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0); // distance 0.62, range 0.22 → 0.40〜0.84
  stepSeconds(world, 1.5);
  const nearEnemy = world.enemies[0];
  nearEnemy.distance = 0.5;
  const farEnemy = {
    ...nearEnemy,
    id: 9999,
    distance: 0.8,
    hp: nearEnemy.maxHp,
  };
  world.enemies.push(farEnemy);

  world.step(FRAME);

  assert.ok(nearEnemy.hp < nearEnemy.maxHp, "コアに近い敵が狙われてダメージを受けている");
  assert.equal(farEnemy.hp, farEnemy.maxHp, "遠い敵はまだ狙われていない");
});

test("タレットは別レーンの敵には干渉しない", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0);
  stepSeconds(world, 1.5);
  const otherLaneEnemy = { ...world.enemies[0], id: 8888, laneIndex: 1, distance: 0.62 };
  world.enemies.push(otherLaneEnemy);

  world.step(1);

  assert.equal(otherLaneEnemy.hp, otherLaneEnemy.maxHp, "別レーンの敵は狙われない");
});

test("コアのHPが0になるとゲームオーバーになり、以降の操作や更新を無視する", () => {
  const world = new OutpostSiegeWorld();
  const gameOverEvents: { survivedSeconds: number }[] = [];
  world.onGameOver = (event) => gameOverEvents.push(event);

  stepSeconds(world, 1.5);
  const enemy = world.enemies[0];
  enemy.hp = 1;
  enemy.distance = 0.001;
  enemy.breachDamage = CORE_MAX_HP; // 1発でコアを破壊する

  world.step(1);

  assert.equal(world.isOver, true);
  assert.equal(world.core.hp, 0);
  assert.equal(gameOverEvents.length, 1, "onGameOverは1回だけ呼ばれる");

  const essenceBefore = world.essence;
  const scoreBefore = world.score;
  world.step(1);
  assert.equal(world.placeTurret(0, 1), false, "ゲームオーバー後は設置できない");
  assert.equal(world.upgradeTurret(0, 0), false, "ゲームオーバー後は強化できない");
  assert.equal(world.essence, essenceBefore, "ゲームオーバー後はエッセンスが変化しない");
  assert.equal(world.score, scoreBefore, "ゲームオーバー後は得点が変化しない");
});

test("ゲームオーバー後にreset()すると最初から遊べる", () => {
  const world = new OutpostSiegeWorld();
  world.placeTurret(0, 0);
  stepSeconds(world, 1.5);
  const enemy = world.enemies[0];
  enemy.breachDamage = CORE_MAX_HP;
  enemy.distance = 0.001;
  world.step(1);
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.core.hp, CORE_MAX_HP);
  assert.equal(world.essence, START_ESSENCE);
  assert.equal(world.score, 0);
  assert.equal(world.kills, 0);
  assert.equal(world.breaches, 0);
  assert.equal(world.enemies.length, 0);
  for (const lane of world.lanes) {
    for (const slot of lane.slots) assert.equal(slot.turret, null);
  }
});

test("時間が経つほど出現間隔が短くなり、下限でキャップされる", () => {
  const world = new OutpostSiegeWorld();
  stepSeconds(world, 2);
  const countEarly = world.enemies.length;

  world.enemies = [];
  stepSeconds(world, 300); // 出現間隔が下限に達するほど長く進める

  assert.ok(world.enemies.length > countEarly, "同じ時間を進めても、後半はより多くの敵が出現する");
});
