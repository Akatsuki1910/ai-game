import assert from "node:assert/strict";
import { test } from "node:test";
import { AmaDiveWorld, OXYGEN_MAX } from "./world.ts";

const WIDTH = 480;
const HEIGHT = 800;
const FRAME = 1 / 60;

function assertFinite(world: AmaDiveWorld, label: string): void {
  assert.ok(Number.isFinite(world.oxygen), `${label}: oxygen`);
  assert.ok(Number.isFinite(world.carriedValue), `${label}: carriedValue`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.diver.x) && Number.isFinite(world.diver.y), `${label}: diver`);
}

test("起動直後は水面付近で酸素満タン、スコア0", () => {
  const world = new AmaDiveWorld(WIDTH, HEIGHT);

  assert.equal(world.oxygen, OXYGEN_MAX);
  assert.equal(world.carriedValue, 0);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.isAtSurface(), "開始位置は水面付近");
});

test("潜ると酸素が減り、水面に戻ると回復して持ち帰り中の価値が水揚げされる", () => {
  const world = new AmaDiveWorld(WIDTH, HEIGHT);

  // 真珠を1個、潜水中の位置で拾わせる
  world.diver.y = world.surfaceY + 50; // 水面より下
  world.pearls = [{ id: 9001, x: world.diver.x, y: world.diver.y, radius: 9, value: 30 }];

  world.step(FRAME);
  assert.equal(world.carriedValue, 30, "拾った真珠の価値が持ち帰り中になる");
  assert.equal(world.score, 0, "水揚げ前はスコアに入らない");
  assert.equal(world.pearls.length, 0, "拾った真珠は消える");

  const oxygenAfterPearl = world.oxygen;
  for (let i = 0; i < 10; i++) world.step(FRAME);
  assert.ok(world.oxygen < oxygenAfterPearl, "潜っている間は酸素が減り続ける");

  // 水面へ戻す
  world.diver.y = world.surfaceY * 0.5;
  world.step(FRAME);
  assert.equal(world.carriedValue, 0, "水揚げすると持ち帰り中はゼロになる");
  assert.equal(world.score, 30, "持ち帰り中の価値がスコアに加算される");

  const oxygenAtSurface = world.oxygen;
  for (let i = 0; i < 5; i++) world.step(FRAME);
  assert.ok(world.oxygen > oxygenAtSurface, "水面にいる間は酸素が回復する");
  assertFinite(world, "水揚げ後");
});

test("酸素が尽きると終了し、持ち帰り中の価値は失われる", () => {
  const world = new AmaDiveWorld(WIDTH, HEIGHT);
  world.diver.y = world.height - world.diver.radius; // 最深部に固定
  world.jellyfish = []; // クラゲの影響を排除して酸素切れだけを検証する
  world.pearls = [{ id: 9002, x: world.diver.x, y: world.diver.y, radius: 9, value: 40 }];

  world.step(FRAME);
  assert.equal(world.carriedValue, 40, "最深部でも真珠は拾える");

  let steps = 0;
  while (!world.isOver && steps < 1000) {
    world.diver.y = world.height - world.diver.radius;
    world.step(0.1);
    assertFinite(world, "酸素消費中");
    steps++;
  }

  assert.equal(world.isOver, true, "酸素切れでゲームが終了する");
  assert.equal(world.oxygen, 0);
  assert.equal(world.carriedValue, 0, "水揚げ前の価値は失われる");
  assert.equal(world.score, 0, "水揚げしていない分はスコアにならない");

  // 終了後に進めても状態は変化しない
  const before = { oxygen: world.oxygen, score: world.score };
  world.step(FRAME);
  assert.deepEqual({ oxygen: world.oxygen, score: world.score }, before);
});

test("クラゲに触れると酸素が減り、無敵時間中は連続で減らない", () => {
  // 同じ軌道(潜降のみ、クラゲなし)との差分で「スティング1回分だけ」減っていることを確かめる。
  function runTwoFrames(withJellyfish: boolean): number {
    const world = new AmaDiveWorld(WIDTH, HEIGHT);
    world.diver.y = world.surfaceY + 100;
    const oxygenBefore = world.oxygen;
    for (let i = 0; i < 2; i++) {
      world.diver.y = world.surfaceY + 100; // 浮力によるドリフトを毎フレーム打ち消す
      world.jellyfish = withJellyfish
        ? [{ id: 9003, x: world.diver.x, y: world.diver.y, radius: 15, vx: 0, vy: 0 }]
        : [];
      world.step(FRAME);
    }
    return oxygenBefore - world.oxygen;
  }

  const lossWithSting = runTwoFrames(true);
  const lossWithoutSting = runTwoFrames(false);

  assert.ok(lossWithSting > lossWithoutSting + 10, "刺されると追加で酸素を失う");
  assert.ok(
    Math.abs(lossWithSting - lossWithoutSting - 20) < 1e-6,
    "2フレーム重なり続けてもスティングは1回分(20)しか減らない(無敵時間が効いている)",
  );

  const world = new AmaDiveWorld(WIDTH, HEIGHT);
  world.diver.y = world.surfaceY + 100;
  world.jellyfish = [{ id: 9004, x: world.diver.x, y: world.diver.y, radius: 15, vx: 0, vy: 0 }];
  world.step(FRAME);
  assert.ok(world.diver.invulnerableSeconds > 0, "被弾直後は無敵状態になる");
});

test("画面サイズが変わっても要素が画面内に収まる", () => {
  const world = new AmaDiveWorld(960, 540);
  world.pearls = [{ id: 9004, x: 900, y: 500, radius: 9, value: 20 }];
  world.jellyfish = [{ id: 9005, x: 10, y: 10, radius: 15, vx: 5, vy: 5 }];

  world.resize(375, 720);

  assert.ok(world.diver.x >= 0 && world.diver.x <= 375, "海女が画面内");
  assert.ok(world.diver.y >= 0 && world.diver.y <= 720, "海女が画面内");
  for (let i = 0; i < 30; i++) world.step(FRAME);
  assertFinite(world, "リサイズ後");
});

test("リセットで初期状態に戻る", () => {
  const world = new AmaDiveWorld(WIDTH, HEIGHT);
  world.score = 999;
  world.carriedValue = 50;
  world.oxygen = 10;
  world.isOver = true;
  world.pearls = [{ id: 9006, x: 10, y: 10, radius: 9, value: 10 }];
  world.jellyfish = [{ id: 9007, x: 10, y: 10, radius: 15, vx: 1, vy: 1 }];

  world.reset();

  assert.equal(world.score, 0);
  assert.equal(world.carriedValue, 0);
  assert.equal(world.oxygen, OXYGEN_MAX);
  assert.equal(world.isOver, false);
  assert.equal(world.pearls.length, 0);
  assert.equal(world.jellyfish.length, 0);
  assert.ok(world.isAtSurface());
});
