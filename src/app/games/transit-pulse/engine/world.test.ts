import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_STATION_COUNT, MAX_QUEUE, STATION_SHAPE_SEQUENCE, TransitWorld } from "./world.ts";

const DT = 0.05;

/** `totalSeconds` ぶんのシミュレーションを一気に進める(実時間には依存しない)。 */
function advance(world: TransitWorld, totalSeconds: number, dt = DT): void {
  for (let elapsed = 0; elapsed < totalSeconds; elapsed += dt) world.step(dt);
}

/** `predicate` が真になるまで進める。`maxSeconds` 以内に真にならなければ失敗させる。 */
function advanceUntil(
  world: TransitWorld,
  predicate: (world: TransitWorld) => boolean,
  maxSeconds: number,
  dt = DT,
): void {
  for (let elapsed = 0; elapsed < maxSeconds; elapsed += dt) {
    if (predicate(world)) return;
    world.step(dt);
  }
  assert.ok(predicate(world), `${maxSeconds}秒以内に条件を満たさなかった`);
}

/** 乱数を固定し、常に同じ(到達可能な)行き先を返させる。 */
function withDeterministicRandom<T>(fn: () => T): T {
  const original = Math.random;
  Math.random = () => 0;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

test("初期状態: 駅はSTATION_SHAPE_SEQUENCE通りに並び、路線は空で電車は停止している", () => {
  const world = new TransitWorld();

  assert.equal(world.stations.length, INITIAL_STATION_COUNT);
  world.stations.forEach((station, index) => {
    assert.equal(station.index, index);
    assert.equal(station.shape, STATION_SHAPE_SEQUENCE[index]);
    assert.deepEqual(station.waiting, []);
  });
  assert.equal(world.line.length, 0);
  assert.equal(world.train.phase, "idle");
  assert.equal(world.score, 0);
  assert.equal(world.deliveryCount, 0);
  assert.equal(world.isOver, false);
});

test("路線が無い間は電車は動かず、乗客だけが自分の駅と違う形でランダムに増えていく", () => {
  const world = new TransitWorld();

  advance(world, 10);

  assert.equal(world.line.length, 0);
  assert.equal(world.train.phase, "idle");
  const totalWaiting = world.stations.reduce((sum, station) => sum + station.waiting.length, 0);
  assert.ok(totalWaiting > 0, "乗客が湧いている");
  for (const station of world.stations) {
    for (const destination of station.waiting) {
      assert.notEqual(destination, station.shape, "行き先は自分の駅の形にならない");
    }
  }
});

test("路線は空の状態からは任意の2駅で開始でき、以降は路線の両端からしか伸ばせない", () => {
  const world = new TransitWorld();

  assert.equal(world.extendLine(0, 0), false, "同じ駅同士はつなげない");
  assert.equal(world.extendLine(0, 1), true, "空の路線は2駅で開始できる");
  assert.deepEqual(world.line, [0, 1]);
  assert.notEqual(world.train.phase, "idle", "路線ができると電車が動き出す");

  assert.equal(world.canStartFrom(0), true, "先頭は起点になれる");
  assert.equal(world.canStartFrom(1), true, "末尾は起点になれる");

  assert.equal(world.extendLine(1, 0), false, "すでに路線に含まれる駅へは伸ばせない");

  assert.equal(world.extendLine(1, 2), true, "末尾から伸ばせる");
  assert.deepEqual(world.line, [0, 1, 2]);
  assert.equal(world.canStartFrom(1), false, "途中の駅は起点になれない");

  assert.equal(world.extendLine(0, 3), true, "先頭から伸ばせる");
  assert.deepEqual(world.line, [3, 0, 1, 2]);

  assert.equal(world.extendLine(2, 99), false, "存在しない駅へは伸ばせない");
});

test("2駅を結ぶと電車が往復し、到達可能な乗客を拾って届けるとスコアが増える", () => {
  withDeterministicRandom(() => {
    const world = new TransitWorld();
    world.extendLine(0, 1);

    const delivered: number[] = [];
    world.onDeliver = ({ count }) => delivered.push(count);

    advanceUntil(world, (w) => w.score > 0, 20);

    assert.ok(world.deliveryCount > 0);
    assert.equal(world.score, world.deliveryCount * 100);
    assert.equal(delivered.length > 0, true);
    assert.equal(world.isOver, false, "到達可能な乗客しか湧かないのであふれない");
  });
});

test("乗客を誰も運べないまま放置すると、駅があふれてゲームオーバーになる", () => {
  const world = new TransitWorld();

  advanceUntil(world, (w) => w.isOver, 120);

  assert.equal(world.isOver, true);
  assert.ok(world.overflowStationIndex !== null);
  const overflowing = world.stations[world.overflowStationIndex as number];
  assert.ok(overflowing.waiting.length >= MAX_QUEUE);

  // ゲームオーバー後に進めても状態は変化せず、例外も出ない。
  const scoreAfterOver = world.score;
  world.step(DT);
  assert.equal(world.score, scoreAfterOver);
  assert.equal(world.isOver, true);
});

test("届けるほど新しい駅が解放され、最大駅数で止まる", () => {
  withDeterministicRandom(() => {
    const world = new TransitWorld();
    world.extendLine(0, 1);
    world.extendLine(1, 2);
    world.extendLine(2, 3);

    advanceUntil(world, (w) => w.stations.length > INITIAL_STATION_COUNT, 180);

    assert.ok(world.stations.length > INITIAL_STATION_COUNT, "新しい駅が増える");
    assert.equal(world.isOver, false, "全形状をカバーした路線ならあふれない");
  });
});

test("リセットで最初の状態に戻る", () => {
  const world = new TransitWorld();
  world.extendLine(0, 1);
  advance(world, 5);

  world.reset();

  assert.equal(world.stations.length, INITIAL_STATION_COUNT);
  assert.equal(world.line.length, 0);
  assert.equal(world.train.phase, "idle");
  assert.equal(world.score, 0);
  assert.equal(world.deliveryCount, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.overflowStationIndex, null);
});
