import assert from "node:assert/strict";
import { test } from "node:test";
import { DarumaFreezeWorld, START_LIVES } from "./world.ts";

const FRAME = 1 / 60;

function assertFinite(world: DarumaFreezeWorld, label: string): void {
  assert.ok(Number.isFinite(world.distance), `${label}: distance`);
  assert.ok(Number.isFinite(world.velocity), `${label}: velocity`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.lives), `${label}: lives`);
}

/**
 * 「green信号のときだけ押し続け、turning(前兆)に入ったら即座に離す」という
 * 見切りが完璧なプレイヤーを模してフレームを進める。
 */
function stepWithPerfectPlay(world: DarumaFreezeWorld, frames: number): void {
  for (let i = 0; i < frames; i++) {
    if (world.phase === "green") {
      world.startRunning();
    } else {
      world.stopRunning();
    }
    world.step(FRAME);
    assertFinite(world, `完璧なプレイ ${i} フレーム目`);
  }
}

test("初期状態: 距離0・スコア0・ライフ3・ラウンド1・green信号で始まる", () => {
  const world = new DarumaFreezeWorld();

  assert.equal(world.distance, 0);
  assert.equal(world.score, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.round, 1);
  assert.equal(world.phase, "green");
  assert.equal(world.isOver, false);
});

test("green信号で長押しすると前進する", () => {
  const world = new DarumaFreezeWorld();
  world.startRunning();

  for (let i = 0; i < 15; i++) world.step(FRAME);

  assert.ok(world.distance > 0, "長押しし続けると距離が伸びる");
  assert.ok(world.velocity > 0, "速度が出ている");
  assert.equal(world.phase, "green", "前提: まだgreenのまま(緑信号の最短継続時間より短い)");
});

test("離すと減速してやがて止まる", () => {
  const world = new DarumaFreezeWorld();
  world.startRunning();
  for (let i = 0; i < 15; i++) world.step(FRAME);
  assert.ok(world.velocity > 0, "前提: 速度が出ている");

  world.stopRunning();
  for (let i = 0; i < 90; i++) world.step(FRAME);

  assert.equal(world.velocity, 0, "手を離すと摩擦で止まる");
});

test("red信号中に動いていると見つかり、ライフが減って距離が振り出しに戻る", () => {
  const world = new DarumaFreezeWorld();
  world.distance = 10;
  world.bestDistanceThisRound = 10;
  world.velocity = 3;
  world.phase = "red";
  world.phaseRemaining = 1;

  const caught: { livesRemaining: number }[] = [];
  world.onCaught = (event) => caught.push(event);

  world.step(FRAME);

  assert.equal(caught.length, 1, "見つかったイベントが1回発火する");
  assert.equal(world.lives, START_LIVES - 1, "ライフが1減る");
  assert.equal(world.distance, 0, "距離が振り出しに戻る");
  assert.equal(world.phase, "green", "見つかった後はgreenからやり直せる");
  assert.ok(world.score > 0, "既に到達した距離ぶんのスコアは減らない");
  assertFinite(world, "見つかった直後");
});

test("red信号中でも静止していれば見つからない", () => {
  const world = new DarumaFreezeWorld();
  world.distance = 10;
  world.velocity = 0;
  world.isHolding = false;
  world.phase = "red";
  world.phaseRemaining = 1;

  const caught: unknown[] = [];
  world.onCaught = (event) => caught.push(event);

  world.step(FRAME);

  assert.equal(caught.length, 0, "静止していれば見つからない");
  assert.equal(world.lives, START_LIVES, "ライフは減らない");
});

test("見切りが完璧なら見つからずにゴールへ到達し、ラウンドが進んでスコアが増える", () => {
  const world = new DarumaFreezeWorld();
  const caught: unknown[] = [];
  const cleared: { round: number; score: number }[] = [];
  world.onCaught = (event) => caught.push(event);
  world.onRoundCleared = (event) => cleared.push(event);

  stepWithPerfectPlay(world, 3_000);

  assert.equal(caught.length, 0, "ラウンド1はturning開始時点で離せば見つからずに済む");
  assert.ok(cleared.length >= 1, "少なくとも1ラウンドはクリアできる");
  assert.equal(world.round, cleared.length + 1, "クリア数ぶんラウンドが進んでいる");
  assert.ok(world.score > 0, "スコアが増えている");
  assert.equal(world.lives, START_LIVES, "見つからなければライフは減らない");
});

test("ライフが尽きるとゲームオーバーになる", () => {
  const world = new DarumaFreezeWorld();

  for (let i = 0; i < START_LIVES; i++) {
    world.distance = 5;
    world.velocity = 3;
    world.phase = "red";
    world.phaseRemaining = 1;
    world.step(FRAME);
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true);
});

test("ゲームオーバー後は操作しても状態が変わらない", () => {
  const world = new DarumaFreezeWorld();
  for (let i = 0; i < START_LIVES; i++) {
    world.distance = 5;
    world.velocity = 3;
    world.phase = "red";
    world.phaseRemaining = 1;
    world.step(FRAME);
  }
  assert.equal(world.isOver, true, "前提: ゲームオーバーになっている");

  const snapshot = {
    distance: world.distance,
    velocity: world.velocity,
    score: world.score,
    lives: world.lives,
    round: world.round,
  };

  world.startRunning();
  world.step(FRAME);

  assert.deepEqual(
    {
      distance: world.distance,
      velocity: world.velocity,
      score: world.score,
      lives: world.lives,
      round: world.round,
    },
    snapshot,
    "ゲームオーバー後は状態が凍結される",
  );
});

test("reset() で初期状態に戻り、またプレイできる", () => {
  const world = new DarumaFreezeWorld();
  for (let i = 0; i < START_LIVES; i++) {
    world.distance = 5;
    world.velocity = 3;
    world.phase = "red";
    world.phaseRemaining = 1;
    world.step(FRAME);
  }
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.distance, 0);
  assert.equal(world.score, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.round, 1);
  assert.equal(world.phase, "green");

  world.startRunning();
  for (let i = 0; i < 15; i++) world.step(FRAME);
  assert.ok(world.distance > 0, "リセット後も再び前進できる");
});
