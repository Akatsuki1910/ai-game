import assert from "node:assert/strict";
import { test } from "node:test";
import { levels } from "./levels.ts";
import { PlankMazeWorld, START_LIVES } from "./world.ts";

const DT = 1 / 60;

/** `predicate` が真になるまで `dt` 刻みで `world.step` を進める。見つからなければ失敗させる。 */
function stepUntil(
  world: PlankMazeWorld,
  predicate: (world: PlankMazeWorld) => boolean,
  maxSteps: number,
  dt = DT,
): void {
  for (let i = 0; i < maxSteps; i++) {
    if (predicate(world)) return;
    world.step(dt);
  }
  assert.fail(`条件が ${maxSteps} ステップ以内に満たされなかった`);
}

function assertFinitePosition(world: PlankMazeWorld, label: string): void {
  assert.ok(Number.isFinite(world.ball.x) && Number.isFinite(world.ball.y), `${label}: 座標`);
  assert.ok(Number.isFinite(world.ball.vx) && Number.isFinite(world.ball.vy), `${label}: 速度`);
}

test("初期状態は1面目・ライフ満タン・スコア0・スタート位置", () => {
  const world = new PlankMazeWorld();
  assert.equal(world.levelIndex, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.status, "rolling");
  assert.equal(world.isOver, false);
  assert.equal(world.ball.x, levels[0].start.x);
  assert.equal(world.ball.y, levels[0].start.y);
});

test("右へ傾け続けるとゴールへ到達してクリアし、次の面へ進む", () => {
  const world = new PlankMazeWorld();
  world.setTilt(1, 0);

  stepUntil(world, (w) => w.status === "cleared", 600);
  assert.ok(world.score > 0, "クリア報酬でスコアが増えている");

  stepUntil(world, (w) => w.status === "rolling" && w.levelIndex === 1, 120);
  assert.equal(world.ball.x, levels[1].start.x, "2面目のスタート位置に戻っている");
  assert.equal(world.ball.y, levels[1].start.y);
  assert.equal(world.lives, START_LIVES, "クリアではライフは減らない");
});

test("穴の方向へ傾け続けると落ちてライフが減り、同じ面のスタートに戻る", () => {
  const world = new PlankMazeWorld();
  world.setTilt(0, 1);

  stepUntil(world, (w) => w.status === "fell", 600);
  assert.equal(world.lives, START_LIVES - 1);

  stepUntil(world, (w) => w.status === "rolling", 120);
  assert.equal(world.levelIndex, 0, "面は変わらない");
  assert.equal(world.ball.x, levels[0].start.x);
  assert.equal(world.ball.y, levels[0].start.y);
  assertFinitePosition(world, "復帰後");
});

test("ライフが尽きるとゲームオーバーになり、以降は状態が変化しない", () => {
  const world = new PlankMazeWorld();
  world.setTilt(0, 1);

  for (let fallCount = 1; fallCount <= START_LIVES; fallCount++) {
    stepUntil(world, (w) => w.status === "fell", 600);
    assert.equal(world.lives, START_LIVES - fallCount);

    if (fallCount < START_LIVES) {
      stepUntil(world, (w) => w.status === "rolling", 120);
    } else {
      stepUntil(world, (w) => w.status === "gameover", 120);
    }
  }

  assert.equal(world.isOver, true);
  assert.equal(world.lives, 0);

  const snapshotBeforeExtraStep = { ...world.ball };
  world.step(DT);
  world.step(1);
  assert.deepEqual(world.ball, snapshotBeforeExtraStep, "ゲームオーバー後はstepが何もしない");
  assert.equal(world.isOver, true);
});

test("reset()でゲームオーバーから最初の状態に戻れる", () => {
  const world = new PlankMazeWorld();
  world.setTilt(0, 1);
  for (let i = 0; i < START_LIVES; i++) {
    stepUntil(world, (w) => w.status === "fell", 600);
    stepUntil(world, (w) => w.status === "rolling" || w.status === "gameover", 120);
  }
  assert.equal(world.isOver, true);

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.levelIndex, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.ball.x, levels[0].start.x);
  assert.equal(world.ball.y, levels[0].start.y);
});

test("制限時間が尽きると穴に落ちたときと同様にライフが減る", () => {
  const world = new PlankMazeWorld();
  // 傾けないまま制限時間を使い切る。
  const dt = 0.5;
  const steps = Math.ceil(world.timeLimitSeconds / dt) + 2;
  stepUntil(world, (w) => w.status === "fell", steps, dt);
  assert.equal(world.lives, START_LIVES - 1);
});

test("傾きのベクトルは長さ1に正規化される", () => {
  const world = new PlankMazeWorld();
  world.setTilt(3, 4);
  assert.ok(Math.abs(Math.hypot(world.tiltX, world.tiltY) - 1) < 1e-9);
});

test("壁のある面でも座標が発散しない(有限であり続ける)", () => {
  const world = new PlankMazeWorld();
  // 2面目(壁あり)まで強引に進める。
  world.levelIndex = 1;
  world.ball = { x: levels[1].start.x, y: levels[1].start.y, vx: 0, vy: 0 };
  world.setTilt(1, 1);

  for (let i = 0; i < 2000; i++) {
    world.step(DT);
    assertFinitePosition(world, `ステップ${i}`);
    if (world.isOver) break;
  }
});
