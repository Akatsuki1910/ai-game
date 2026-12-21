import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_AMPLITUDE, type TrickDirection, VertPumpWorld } from "./world.ts";

const FRAME = 1 / 60;
const ALL_DIRECTIONS: readonly TrickDirection[] = ["up", "down", "left", "right"];

function assertFinite(world: VertPumpWorld, label: string): void {
  assert.ok(Number.isFinite(world.position), `${label}: position`);
  assert.ok(Number.isFinite(world.velocity), `${label}: velocity`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.lives), `${label}: lives`);
}

/** 中央を通過するたびにポンプを試みながら進め、宙に浮くまで駒を進める。 */
function advanceUntilAirborne(world: VertPumpWorld, maxFrames = 12_000): boolean {
  for (let i = 0; i < maxFrames; i++) {
    world.pump();
    world.step(FRAME);
    if (world.isAirborne) return true;
  }
  return false;
}

/** 現在空中にいる前提で、着地するまで(トリック入力はせず)駒を進める。 */
function advanceUntilLanded(world: VertPumpWorld, maxFrames = 300): boolean {
  for (let i = 0; i < maxFrames; i++) {
    world.step(FRAME);
    if (!world.isAirborne) return true;
  }
  return false;
}

test("初期状態: 振動は止まっておらずライフ・スコアが揃っている", () => {
  const world = new VertPumpWorld();

  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.lives, 3);
  assert.equal(world.isOver, false);
  assert.equal(world.isAirborne, false);
  assert.ok(world.position !== 0, "最初から緩く揺れ始めている");
});

test("中央から離れた位置ではポンプは効かない", () => {
  const world = new VertPumpWorld();
  world.position = 0.9;
  world.velocity = 0.1;
  const before = world.velocity;

  const didPump = world.pump();

  assert.equal(didPump, false, "窓の外では無効");
  assert.equal(world.velocity, before, "速度が変化しない");
});

test("中央付近でタイミングよくポンプし続けると振れ幅が育ちリップを越えて宙に浮く", () => {
  const world = new VertPumpWorld();

  const becameAirborne = advanceUntilAirborne(world);

  assert.ok(becameAirborne, "繰り返しポンプすれば宙に浮ける");
  assert.ok(world.trick, "空中ではトリックのお題が出る");
  assert.ok(
    world.trick && world.trick.sequence.length >= 1 && world.trick.sequence.length <= 3,
    "お題は1〜3手",
  );
  assert.equal(world.trick?.progress, 0);
  assert.equal(world.trick?.isFailed, false);
  assertFinite(world, "宙に浮いた直後");
});

test("空中で正しい順にトリックを入力し切ると加点してコンボが伸びる", () => {
  const world = new VertPumpWorld();
  assert.ok(advanceUntilAirborne(world), "前提: 宙に浮ける");

  const sequence = world.trick?.sequence ?? [];
  assert.ok(sequence.length > 0);

  const landed: { isCompleted: boolean; points: number; combo: number }[] = [];
  world.onLanded = (event) => landed.push(event);

  for (const direction of sequence) {
    const hit = world.trickInput(direction);
    assert.equal(hit, true, "お題通りの方向を入力すれば成功する");
  }

  assert.ok(advanceUntilLanded(world), "着地する");

  assert.equal(landed.length, 1);
  assert.equal(landed[0].isCompleted, true);
  assert.ok(landed[0].points > 0, "得点が入っている");
  assert.equal(world.score, landed[0].points);
  assert.equal(world.combo, 1);
  assert.equal(world.maxCombo, 1);
  assertFinite(world, "着地後");
});

test("空中で違う方向を入力するとトリックは失敗し、加点されずコンボが切れる", () => {
  const world = new VertPumpWorld();
  assert.ok(advanceUntilAirborne(world), "前提: 宙に浮ける");

  const expected = world.trick?.sequence[0];
  const wrongDirection = ALL_DIRECTIONS.find((direction) => direction !== expected);
  assert.ok(wrongDirection, "期待する方向以外の候補がある");

  const hit = wrongDirection && world.trickInput(wrongDirection);
  assert.equal(hit, false, "違う方向の入力は失敗する");
  assert.equal(world.trick?.isFailed, true);

  const landed: { isCompleted: boolean; points: number }[] = [];
  world.onLanded = (event) => landed.push(event);
  assert.ok(advanceUntilLanded(world), "着地する");

  assert.equal(landed.length, 1);
  assert.equal(landed[0].isCompleted, false);
  assert.equal(landed[0].points, 0);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
});

test("空中以外でトリック入力しても何も起きない", () => {
  const world = new VertPumpWorld();
  assert.equal(world.isAirborne, false);

  const hit = world.trickInput("up");

  assert.equal(hit, false);
});

test("一度も漕がないと振れ幅を維持できず、やがてベイルしてライフを失う", () => {
  const world = new VertPumpWorld();
  const bailed: { livesRemaining: number }[] = [];
  world.onBailed = (event) => bailed.push(event);

  // ポンプを一切せず、十分な時間ぶん進める。
  for (let i = 0; i < 20_000 && world.lives > 0; i++) {
    world.step(FRAME);
    assertFinite(world, "ベイル待ち中");
  }

  assert.ok(bailed.length > 0, "少なくとも1回はベイルする");
  assert.equal(world.lives, 0, "漕がなければライフは尽きる");
  assert.equal(world.isOver, true);
});

test("ゲームオーバー後は操作しても状態が変わらない", () => {
  const world = new VertPumpWorld();
  for (let i = 0; i < 20_000 && !world.isOver; i++) world.step(FRAME);
  assert.equal(world.isOver, true, "前提: ゲームオーバーになっている");

  const snapshot = {
    position: world.position,
    velocity: world.velocity,
    score: world.score,
    lives: world.lives,
  };

  const didPump = world.pump();
  const didTrick = world.trickInput("up");
  world.step(FRAME);

  assert.equal(didPump, false);
  assert.equal(didTrick, false);
  assert.deepEqual(
    { position: world.position, velocity: world.velocity, score: world.score, lives: world.lives },
    snapshot,
    "ゲームオーバー後は状態が凍結される",
  );
});

test("reset() で初期状態に戻り、またプレイできる", () => {
  const world = new VertPumpWorld();
  advanceUntilAirborne(world);
  for (let i = 0; i < 20_000 && !world.isOver; i++) world.step(FRAME);
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.lives, 3);
  assert.equal(world.isAirborne, false);
  assert.equal(world.trick, null);
  assert.ok(world.position !== 0 && Math.abs(world.position) < MAX_AMPLITUDE);

  assert.ok(advanceUntilAirborne(world), "リセット後も再び宙に浮ける");
});
