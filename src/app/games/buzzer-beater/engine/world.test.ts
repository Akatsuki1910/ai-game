import assert from "node:assert/strict";
import { test } from "node:test";
import { BuzzerBeaterWorld, type ShotResolution } from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const DT = 1 / 120;

/** リングの真ん中にちょうど当たる初速(vx, vy)を、与えた飛行時間から逆算する。 */
function velocityToHitRimCenter(world: BuzzerBeaterWorld, flightSeconds: number) {
  const dx = world.hoop.x - world.anchorX;
  const dy = world.hoop.rimY - world.anchorY;
  const vx = dx / flightSeconds;
  const vy = (dy - 0.5 * world.gravity * flightSeconds ** 2) / flightSeconds;
  return { vx, vy };
}

function runUntilResolved(world: BuzzerBeaterWorld, maxSteps = 2000): void {
  for (let i = 0; i < maxSteps && world.ball; i++) {
    world.step(DT);
  }
}

function assertFinite(world: BuzzerBeaterWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(
    Number.isFinite(world.hoop.x) && Number.isFinite(world.hoop.rimY),
    `${label}: hoop position`,
  );
  assert.ok(world.hoop.rimHalfWidth > 0, `${label}: hoop rimHalfWidth`);
  if (world.ball) {
    assert.ok(
      Number.isFinite(world.ball.x) && Number.isFinite(world.ball.y),
      `${label}: ball position`,
    );
  }
}

test("起動直後にリング・ライフが揃っている", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  assert.equal(world.lives, 3);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.ready, true);
  assert.equal(world.ball, null);
  assert.ok(world.hoop.x > world.anchorX, "リングは選手より右にある");
  assert.ok(world.hoop.boardX > world.hoop.x, "バックボードはリングより奥(右)にある");
  assert.ok(world.hoop.boardTopY < world.hoop.rimY, "バックボードはリングより上に伸びている");
  assertFinite(world, "起動直後");
});

test("リングの真ん中をノータッチで直接狙うとスウィッシュで加点され、ライフは減らない", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  const resolutions: ShotResolution[] = [];
  world.onShotResolved = (resolution) => resolutions.push(resolution);

  const { vx, vy } = velocityToHitRimCenter(world, 1);
  const hoopXBefore = world.hoop.x;
  world.fire(vx, vy);
  assert.equal(world.ready, false, "発射中は準備中フラグが立たない");

  runUntilResolved(world);

  assert.equal(resolutions.length, 1, "1投で1回だけ結果が通知される");
  assert.equal(resolutions[0].result, "swish", "バックボードに触れずに直接決まっている");
  assert.ok(resolutions[0].points > 0, "得点が入っている");
  assert.equal(world.lives, 3, "決めてもライフは減らない");
  assert.equal(world.score, resolutions[0].points);
  assert.equal(world.round, 1, "決めるとラウンドが進む");
  assert.notEqual(world.hoop.x, hoopXBefore, "決めた後は新しいリングに差し替わる");
  assert.equal(world.ready, true, "次のボールを放つ準備ができている");
  assertFinite(world, "スウィッシュ後");
});

test("連続でスウィッシュを決めるとコンボボーナスが加算される", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  const points: number[] = [];
  world.onShotResolved = (resolution) => {
    if (resolution.result) points.push(resolution.points);
  };

  for (let i = 0; i < 3; i++) {
    const { vx, vy } = velocityToHitRimCenter(world, 1);
    world.fire(vx, vy);
    runUntilResolved(world);
  }

  assert.equal(points.length, 3, "3投とも決まっている");
  assert.ok(points[1] > points[0], "2本目はコンボボーナスで1本目より高得点");
  assert.ok(points[2] > points[1], "3本目はさらに高得点");
});

test("リングの高さを大きく外れて通過するとライフが減りコンボがリセットされる(wide)", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  const resolutions: ShotResolution[] = [];
  world.onShotResolved = (resolution) => resolutions.push(resolution);

  // ほぼ真上に強く放つ。リングの高さまで戻ってきた時点でもxはアンカー付近のまま。
  world.fire(world.minSpeed * 0.02, -world.maxSpeed * 0.9);
  runUntilResolved(world);

  assert.equal(resolutions.length, 1);
  assert.equal(resolutions[0].result, null, "リングの範囲外を通過してミスになる");
  assert.equal(resolutions[0].missReason, "wide");
  assert.equal(world.lives, 2, "ミスでライフが1減る");
  assert.equal(world.combo, 0, "コンボがリセットされる");
  assert.equal(world.isOver, false);
});

test("力不足でリングに届かず地面に落ちるとミスになる(ground)", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  const resolutions: ShotResolution[] = [];
  world.onShotResolved = (resolution) => resolutions.push(resolution);

  // リングの高さまで上がれない弱い初速。
  world.fire(world.minSpeed * 0.05, -world.minSpeed * 0.1);
  runUntilResolved(world);

  assert.equal(resolutions.length, 1);
  assert.equal(resolutions[0].result, null);
  assert.equal(resolutions[0].missReason, "ground", "地面に落ちてミスになる");
  assert.equal(world.lives, 2);
});

test("バックボードに当たると1回だけ反射してバンクショット判定になる", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  // ボールをバックボードの直前に手動で配置し、右向きの速度で板に当てる。
  world.ball = {
    x: world.hoop.boardX - 1,
    y: world.hoop.rimY - 2,
    vx: 200,
    vy: 0,
    age: 0,
    touchedBoard: false,
    trail: [],
  };

  world.step(1 / 60);

  assert.ok(world.ball, "反射しただけで飛行は終わらない");
  assert.equal(world.ball?.touchedBoard, true, "バックボードに触れたフラグが立つ");
  assert.ok((world.ball?.vx ?? 0) < 0, "反射して逆方向(リング側)へ向きが変わる");
  assert.ok((world.ball?.x ?? Number.POSITIVE_INFINITY) <= world.hoop.boardX, "板を貫通していない");

  // 1回反射した後は、同じ飛行中に再度バックボード判定を行わない。
  const touchedAfterFirstBounce = world.ball?.touchedBoard;
  world.step(1 / 60);
  assert.equal(world.ball?.touchedBoard, touchedAfterFirstBounce, "反射は1飛行につき1回だけ");
});

test("バックボードに当ててからリングを通すとバンクショット、ノータッチだとスウィッシュになる", () => {
  const worldBank = new BuzzerBeaterWorld(WIDTH, HEIGHT);
  const bankResolutions: ShotResolution[] = [];
  worldBank.onShotResolved = (resolution) => bankResolutions.push(resolution);
  worldBank.ball = {
    x: worldBank.hoop.x,
    y: worldBank.hoop.rimY - 1,
    vx: 0,
    vy: worldBank.maxSpeed,
    age: 0,
    touchedBoard: true,
    trail: [],
  };
  worldBank.step(1 / 60);
  assert.equal(bankResolutions.length, 1);
  assert.equal(bankResolutions[0].result, "bank");

  const worldSwish = new BuzzerBeaterWorld(WIDTH, HEIGHT);
  const swishResolutions: ShotResolution[] = [];
  worldSwish.onShotResolved = (resolution) => swishResolutions.push(resolution);
  worldSwish.ball = {
    x: worldSwish.hoop.x,
    y: worldSwish.hoop.rimY - 1,
    vx: 0,
    vy: worldSwish.maxSpeed,
    age: 0,
    touchedBoard: false,
    trail: [],
  };
  worldSwish.step(1 / 60);
  assert.equal(swishResolutions.length, 1);
  assert.equal(swishResolutions[0].result, "swish");

  assert.ok(
    bankResolutions[0].points < swishResolutions[0].points,
    "バンクショットはスウィッシュより得点が低い",
  );
});

test("準備中でなければ fire() は無視される(ボールの多重発射を防ぐ)", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  world.fire(world.minSpeed, -world.minSpeed);
  const firstBall = world.ball;
  assert.ok(firstBall);

  world.fire(world.maxSpeed, -world.maxSpeed);
  assert.equal(world.ball, firstBall, "発射中の2回目のfireは無視される");
});

test("ライフが尽きるとゲームオーバーになり、reset で最初から遊べる", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);

  for (let i = 0; i < 3 && !world.isOver; i++) {
    // リングに届かない弱いボールを放ち、確実にミスさせる。
    world.fire(world.minSpeed * 0.05, -world.minSpeed * 0.1);
    runUntilResolved(world);
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true, "ライフが尽きるとゲームオーバーになる");

  // ゲームオーバー後にstepしても壊れない
  world.step(DT);
  assertFinite(world, "ゲームオーバー後");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.lives, 3);
  assert.equal(world.score, 0);
  assert.equal(world.round, 0);
  assert.equal(world.ball, null);
  assert.equal(world.ready, true);
});

test("画面サイズが変わってもリング・ボールの位置は有限値で画面内に留まる", () => {
  const world = new BuzzerBeaterWorld(WIDTH, HEIGHT);
  world.fire(world.minSpeed, -world.minSpeed * 0.9);

  // PC横長 → スマホ縦長
  world.resize(375, 720);
  assert.ok(world.hoop.x >= 0 && world.hoop.x <= 375, "リングが画面内(x)");
  assert.ok(world.hoop.rimY >= 0 && world.hoop.rimY <= 720, "リングが画面内(y)");
  assertFinite(world, "リサイズ直後");

  for (let i = 0; i < 60 && world.ball; i++) world.step(DT);
  assertFinite(world, "リサイズ後の飛行中");
});
