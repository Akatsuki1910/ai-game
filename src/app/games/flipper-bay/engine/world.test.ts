import assert from "node:assert/strict";
import { test } from "node:test";
import { FlipperBayWorld, MAX_MULTIPLIER, START_BALLS } from "./world.ts";

const WIDTH = 480;
const HEIGHT = 800;
const FRAME = 1 / 60;

function assertFinite(world: FlipperBayWorld, label: string): void {
  assert.ok(Number.isFinite(world.ball.x) && Number.isFinite(world.ball.y), `${label}: ball座標`);
  assert.ok(Number.isFinite(world.ball.vx) && Number.isFinite(world.ball.vy), `${label}: ball速度`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  for (const flipper of world.flippers) {
    assert.ok(Number.isFinite(flipper.angle), `${label}: flipper角度`);
  }
}

test("起動直後はボールがレーンで発射待ちになっている", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);

  assert.equal(world.isBallWaiting, true);
  assert.equal(world.ball.isInPlay, false);
  assert.equal(world.score, 0);
  assert.equal(world.ballsRemaining, START_BALLS);
  assert.equal(world.multiplier, 1);
  assert.equal(world.isOver, false);
  assert.ok(world.ball.x >= 0 && world.ball.x <= WIDTH, "発射待ちのボールは画面内");
  assert.ok(world.ball.y >= 0 && world.ball.y <= HEIGHT, "発射待ちのボールは画面内");
});

test("プランジャーをためて離すとボールが打ち出される", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);

  for (let i = 0; i < 60; i++) world.chargePlunger(FRAME);
  assert.ok(world.plungerCharge > 0.5, "長押しでチャージが溜まる");

  world.releasePlunger();
  assert.equal(world.isBallWaiting, false, "発射後は待機状態が解ける");
  assert.equal(world.ball.isInPlay, true);
  assert.ok(world.ball.vy < 0, "上向きに打ち出される");
  assert.equal(world.plungerCharge, 0, "発射するとチャージはリセットされる");
});

test("軽く触れただけでも最低限は発射される", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  world.releasePlunger();
  assert.equal(world.ball.isInPlay, true, "チャージ0でも発射自体は起きる");
  assert.ok(world.ball.vy < 0);
});

test("発射待ち中はチャージ操作以外で盤面の状態が変わらない", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  const before = { x: world.ball.x, y: world.ball.y };

  world.setFlipperActive("left", true);
  for (let i = 0; i < 30; i++) world.step(FRAME);

  assert.equal(world.ball.isInPlay, false, "発射するまでボールは盤面に出ない");
  assert.equal(world.ball.x, before.x);
  assert.equal(world.ball.y, before.y);
});

test("打ち出したボールは重力で落下していく", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  world.releasePlunger();
  const startVy = world.ball.vy;

  for (let i = 0; i < 90; i++) {
    world.step(FRAME);
    assertFinite(world, "飛行中");
  }

  assert.ok(world.ball.vy > startVy, "重力で下向きの速度成分が増えていく");
});

test("フリッパーを起こすとボールが跳ね返される(ω×rのキックが乗る)", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  const left = world.flippers.find((f) => f.side === "left");
  assert.ok(left, "左フリッパーが存在する");
  if (!left) return;

  world.setFlipperActive("left", true);
  world.step(FRAME); // 1フレーム分フリッパーを起こして angularVelocity を持たせる

  const tipX = left.pivotX + left.length * Math.cos(left.angle);
  const tipY = left.pivotY + left.length * Math.sin(left.angle);
  world.ball.x = tipX;
  world.ball.y = tipY;
  world.ball.vx = 0;
  world.ball.vy = 50;
  world.ball.isInPlay = true;

  world.step(FRAME);

  const kicked = Math.hypot(world.ball.vx, world.ball.vy - 50) > 1;
  assert.ok(kicked, "フリッパーに触れた瞬間に速度が変化する");
  assertFinite(world, "フリッパー衝突後");
});

test("バンパーに当たるとスコアが入りコンボ倍率が上がる", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  const hits: number[] = [];
  world.onBumperHit = ({ points }) => hits.push(points);

  const bumper = world.bumpers[0];
  world.ball.x = bumper.x;
  world.ball.y = bumper.y + bumper.radius + world.ball.radius - 1;
  world.ball.vx = 0;
  world.ball.vy = -10;
  world.ball.isInPlay = true;

  const scoreBefore = world.score;
  world.step(FRAME);

  assert.equal(hits.length, 1, "1回のステップで1回だけヒットする");
  assert.ok(world.score > scoreBefore, "得点が増える");
  assert.ok(world.multiplier > 1, "倍率が上がる");
  assert.ok(bumper.flashTimer > 0, "ヒットした的が光る");
});

test("コンボ倍率は上限を超えない", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  const bumper = world.bumpers[0];

  for (let i = 0; i < 40; i++) {
    world.ball.x = bumper.x;
    world.ball.y = bumper.y;
    world.ball.vx = 0;
    world.ball.vy = 1;
    world.ball.isInPlay = true;
    world.step(FRAME);
  }

  assert.ok(world.multiplier <= MAX_MULTIPLIER, "倍率は上限で頭打ちになる");
});

test("ドレインに落ちるとライフが減り、残っていれば再度発射待ちになる", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);
  world.releasePlunger();

  world.ball.isInPlay = true;
  world.ball.x = WIDTH / 2;
  world.ball.y = HEIGHT + world.ball.radius + 50;
  world.ball.vx = 0;
  world.ball.vy = 0;

  world.step(FRAME);

  assert.equal(world.ballsRemaining, START_BALLS - 1, "ボールを1つ失う");
  assert.equal(world.multiplier, 1, "ライフを失うと倍率はリセットされる");
  assert.equal(world.isOver, false);
  assert.equal(world.isBallWaiting, true, "次のボールが発射待ちになる");
  assert.equal(world.ball.isInPlay, false);
});

test("全てのボールを落とすとゲームオーバーになり、resetでやり直せる", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);

  for (let i = 0; i < START_BALLS; i++) {
    world.ball.isInPlay = true;
    world.ball.x = WIDTH / 2;
    world.ball.y = HEIGHT + world.ball.radius + 50;
    world.step(FRAME);
  }

  assert.equal(world.isOver, true, "3球失ったら終了");
  assert.equal(world.ballsRemaining, 0);

  // 終了後に進めても壊れない
  world.step(FRAME);
  assertFinite(world, "終了後");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.score, 0);
  assert.equal(world.ballsRemaining, START_BALLS);
  assert.equal(world.isBallWaiting, true);
});

test("画面サイズが変わっても要素が画面内に収まる", () => {
  const world = new FlipperBayWorld(WIDTH, HEIGHT);

  // PC横長相当 → スマホ縦長相当
  world.resize(900, 500);

  for (const bumper of world.bumpers) {
    assert.ok(bumper.x >= 0 && bumper.x <= 900, "バンパーが画面内(x)");
    assert.ok(bumper.y >= 0 && bumper.y <= 500, "バンパーが画面内(y)");
  }
  for (const flipper of world.flippers) {
    assert.ok(flipper.pivotX >= 0 && flipper.pivotX <= 900, "フリッパー軸が画面内(x)");
    assert.ok(flipper.pivotY >= 0 && flipper.pivotY <= 500, "フリッパー軸が画面内(y)");
  }
  assert.ok(world.ball.x >= 0 && world.ball.x <= 900, "発射待ちのボールが画面内(x)");
  assert.ok(world.ball.y >= 0 && world.ball.y <= 500, "発射待ちのボールが画面内(y)");

  for (let i = 0; i < 30; i++) world.step(FRAME);
  assertFinite(world, "リサイズ後");
});
