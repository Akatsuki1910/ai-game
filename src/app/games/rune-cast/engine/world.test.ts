import assert from "node:assert/strict";
import { test } from "node:test";
import type { RunePoint } from "./runeShapes.ts";
import { CRYSTAL_HP_MAX, RuneCastWorld, type Spirit } from "./world.ts";

const FRAME = 1 / 60;

function straightLine(length: number): RunePoint[] {
  return Array.from({ length: 11 }, (_, i) => ({ x: (length * i) / 10, y: 0 }));
}

let nextTestSpiritId = 1;

function pushSpirit(world: RuneCastWorld, overrides: Partial<Spirit>): Spirit {
  const spirit: Spirit = {
    id: nextTestSpiritId++,
    runeType: "line",
    angle: 0,
    radial: 1,
    baseSpeed: 0.085,
    ...overrides,
  };
  world.spirits.push(spirit);
  return spirit;
}

test("初期状態はクリスタル満タン・スコア0・スピリット未出現", () => {
  const world = new RuneCastWorld();
  assert.equal(world.crystalHp, CRYSTAL_HP_MAX);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.isOver, false);
  assert.deepEqual(world.spirits, []);
});

test("時間が経つとスピリットが出現する", () => {
  const world = new RuneCastWorld();
  for (let i = 0; i < 120; i++) world.step(FRAME);
  assert.ok(world.spirits.length > 0, "2秒ほどでスピリットが出現している");
  for (const spirit of world.spirits) {
    assert.ok(Number.isFinite(spirit.angle) && Number.isFinite(spirit.radial), "座標が有限");
  }
});

test("スピリットは時間経過でクリスタルへ近づく(radialが減る)", () => {
  const world = new RuneCastWorld();
  const spirit = pushSpirit(world, { radial: 1 });
  for (let i = 0; i < 60; i++) world.step(FRAME);
  assert.ok(spirit.radial < 1, "1秒経てばクリスタルに近づいている");
});

test("クリスタルに到達するとダメージを受け、コンボがリセットされ、スピリットは消える", () => {
  const world = new RuneCastWorld();
  world.combo = 3;
  const spirit = pushSpirit(world, { radial: 0.0001 });

  const breaches: Spirit[] = [];
  world.onCrystalBreach = ({ spirit: s }) => breaches.push(s);

  world.step(FRAME);

  assert.equal(breaches.length, 1, "到達イベントが1回発生する");
  assert.equal(breaches[0].id, spirit.id);
  assert.equal(world.crystalHp, CRYSTAL_HP_MAX - 14, "クリスタルがダメージを受ける");
  assert.equal(world.combo, 0, "コンボがリセットされる");
  assert.equal(world.spirits.length, 0, "到達したスピリットは消える");
});

test("castRune: 合致するスピリットがいなければミスキャストでコンボがリセットされる", () => {
  const world = new RuneCastWorld();
  world.combo = 2;
  pushSpirit(world, { runeType: "loop", radial: 0.5 });

  let miscastCount = 0;
  world.onMiscast = () => miscastCount++;

  const result = world.castRune("line");

  assert.equal(result, false);
  assert.equal(miscastCount, 1);
  assert.equal(world.combo, 0, "コンボがリセットされる");
  assert.equal(world.spirits.length, 1, "合致しないスピリットは残る");
});

test("castRune: 合致するスピリットのうち最もクリスタルに近い個体を祓い、得点とコンボが伸びる", () => {
  const world = new RuneCastWorld();
  const far = pushSpirit(world, { runeType: "zigzag", radial: 0.8 });
  const near = pushSpirit(world, { runeType: "zigzag", radial: 0.2 });

  const banished: Spirit[] = [];
  world.onSpiritBanished = ({ spirit }) => banished.push(spirit);

  const result = world.castRune("zigzag");

  assert.equal(result, true);
  assert.equal(banished.length, 1);
  assert.equal(banished[0].id, near.id, "クリスタルに近い個体が優先して祓われる");
  assert.equal(world.spirits.length, 1);
  assert.equal(world.spirits[0].id, far.id, "遠い個体は残る");
  assert.equal(world.combo, 1);
  assert.ok(world.score > 0, "スコアが増える");
});

test("連続して祓うとコンボボーナスで得点の増え方が大きくなる", () => {
  const world = new RuneCastWorld();
  pushSpirit(world, { runeType: "line", radial: 0.9 });
  pushSpirit(world, { runeType: "line", radial: 0.9 });

  world.castRune("line");
  const scoreAfterFirst = world.score;
  world.castRune("line");
  const gainedSecond = world.score - scoreAfterFirst;

  assert.ok(gainedSecond > scoreAfterFirst, "コンボが伸びるほど1回あたりの得点が増える");
});

test("castFromGesture: 十分に一致するジェスチャーなら該当ルーンを詠唱する", () => {
  const world = new RuneCastWorld();
  const spirit = pushSpirit(world, { runeType: "line", radial: 0.5 });

  const result = world.castFromGesture(straightLine(220));

  assert.equal(result, true);
  assert.equal(world.spirits.length, 0);
  assert.ok(world.score > 0);
  assert.notEqual(spirit, undefined);
});

test("castFromGesture: 短すぎる軌跡はミスキャストとして扱われる", () => {
  const world = new RuneCastWorld();
  pushSpirit(world, { runeType: "line", radial: 0.5 });
  world.combo = 4;

  let miscastCount = 0;
  world.onMiscast = () => miscastCount++;

  const result = world.castFromGesture([
    { x: 0, y: 0 },
    { x: 2, y: 0 },
  ]);

  assert.equal(result, false);
  assert.equal(miscastCount, 1);
  assert.equal(world.combo, 0);
  assert.equal(world.spirits.length, 1, "判定できなかったのでスピリットは残る");
});

test("クリスタルの耐久が尽きるとゲームオーバーになり、以後状態が進まない", () => {
  const world = new RuneCastWorld();
  world.crystalHp = 14;
  pushSpirit(world, { radial: 0.0001 });

  let defeatCount = 0;
  world.onDefeat = () => defeatCount++;

  world.step(FRAME);

  assert.equal(world.isOver, true);
  assert.equal(world.crystalHp, 0);
  assert.equal(defeatCount, 1);

  const scoreAtOver = world.score;
  pushSpirit(world, { radial: 0.0001 });
  world.step(FRAME);
  assert.equal(world.crystalHp, 0, "終了後はダメージが進まない");
  assert.equal(world.score, scoreAtOver, "終了後はスコアが進まない");
  assert.equal(world.castRune("line"), false, "終了後はキャストできない");
});

test("reset で初期状態に戻る", () => {
  const world = new RuneCastWorld();
  for (let i = 0; i < 300; i++) world.step(FRAME);
  pushSpirit(world, { radial: 0.0001 });
  world.step(FRAME);

  world.reset();

  assert.equal(world.crystalHp, CRYSTAL_HP_MAX);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.isOver, false);
  assert.deepEqual(world.spirits, []);
});
