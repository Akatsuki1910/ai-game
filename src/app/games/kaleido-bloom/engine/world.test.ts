import assert from "node:assert/strict";
import { test } from "node:test";
import {
  KaleidoBloomWorld,
  MAX_RING_COUNT,
  MIN_RING_COUNT,
  PALETTE_SIZE,
  RING_COUNT_UP_EVERY,
} from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function assertFinite(world: KaleidoBloomWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.roundTimeRemaining), `${label}: roundTimeRemaining`);
  assert.ok(Number.isFinite(world.rotationAngle), `${label}: rotationAngle`);
  for (const dot of world.getRingDots()) {
    assert.ok(Number.isFinite(dot.x) && Number.isFinite(dot.y), `${label}: dot position`);
  }
}

/** 現在のリング色の、ringIndex だけを targetColors と一致させる直前の状態にする。 */
function primeOneStepFromTarget(world: KaleidoBloomWorld, ringIndex: number): void {
  world.ringColors = [...world.targetColors];
  world.ringColors[ringIndex] = (world.targetColors[ringIndex] - 1 + PALETTE_SIZE) % PALETTE_SIZE;
}

test("起動直後はリング配色と目標配色が揃っている", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);

  assert.equal(world.ringCount, MIN_RING_COUNT);
  assert.equal(world.ringColors.length, MIN_RING_COUNT);
  assert.equal(world.targetColors.length, MIN_RING_COUNT);
  assert.equal(world.score, 0);
  assert.ok(world.lives > 0);
  assert.equal(world.isOver, false);
  // 開始直後の的が、最初から完成済み（やることがない）になっていない
  assert.notDeepEqual(world.ringColors, world.targetColors);
});

test("宝石をタップした位置からリング番号を特定できる", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);
  const dot = world.getRingDots()[0];

  assert.equal(world.ringIndexAt(dot.x, dot.y), dot.ring);
  assert.equal(world.ringIndexAt(-9999, -9999), null, "画面外は何にも当たらない");
});

test("リングをタップすると色が巡回し、範囲外の指定は無視される", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);
  const before = world.ringColors[0];

  world.cycleRing(0);
  assert.equal(world.ringColors[0], (before + 1) % PALETTE_SIZE);

  // PALETTE_SIZE 回タップすれば元の色に戻る
  for (let i = 0; i < PALETTE_SIZE - 1; i++) world.cycleRing(0);
  assert.equal(world.ringColors[0], before);

  const snapshot = [...world.ringColors];
  world.cycleRing(-1);
  world.cycleRing(world.ringCount);
  assert.deepEqual(world.ringColors, snapshot, "範囲外のリング指定は無視される");
});

test("目標配色と一致すると開花し、得点して次の的が出る", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);
  const blooms: number[] = [];
  world.onBloom = ({ points }) => blooms.push(points);

  const targetBefore = [...world.targetColors];
  const lastRing = world.ringCount - 1;
  primeOneStepFromTarget(world, lastRing);
  // 最後の1つ以外は既に目標通りにしておく
  for (let i = 0; i < world.ringCount; i++) {
    if (i === lastRing) continue;
    world.ringColors[i] = world.targetColors[i];
  }

  world.cycleRing(lastRing);

  assert.equal(blooms.length, 1, "開花イベントが1回発火する");
  assert.ok(blooms[0] > 0, "得点が入っている");
  assert.equal(world.score, blooms[0]);
  assert.equal(world.roundsCleared, 1);
  assert.notDeepEqual(world.targetColors, targetBefore, "新しい的は前の的と異なる");
  assert.notDeepEqual(world.targetColors, world.ringColors, "新しい的はまだ未完成");
  assertFinite(world, "開花後");
});

test("時間切れになるとライフが減り、尽きるとゲームオーバーになる", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);
  const livesLost: number[] = [];
  world.onLifeLost = () => livesLost.push(1);
  const startingLives = world.lives;

  // 誰も合わせないまま時間切れを繰り返す
  for (let i = 0; i < 2000 && !world.isOver; i++) {
    world.step(FRAME);
    assertFinite(world, "ラウンド中");
  }

  assert.equal(world.isOver, true, "ライフが尽きて終了する");
  assert.equal(world.lives, 0);
  assert.equal(livesLost.length, startingLives);

  // 終了後も進めて壊れない
  world.step(FRAME);
  assertFinite(world, "終了後");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.score, 0);
  assert.equal(world.lives, startingLives);
});

test("開花を繰り返すとリング数が増え、タイム制限が短くなっていく", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);
  const roundLimitsBefore = world.roundTimeLimit;

  for (let round = 0; round < RING_COUNT_UP_EVERY; round++) {
    const lastRing = world.ringCount - 1;
    for (let i = 0; i < world.ringCount; i++) {
      if (i === lastRing) continue;
      world.ringColors[i] = world.targetColors[i];
    }
    primeOneStepFromTarget(world, lastRing);
    for (let i = 0; i < world.ringCount; i++) {
      if (i === lastRing) continue;
      world.ringColors[i] = world.targetColors[i];
    }
    world.cycleRing(lastRing);
  }

  assert.equal(world.roundsCleared, RING_COUNT_UP_EVERY);
  assert.equal(world.ringCount, Math.min(MIN_RING_COUNT + 1, MAX_RING_COUNT));
  assert.equal(world.ringColors.length, world.ringCount);
  assert.equal(world.targetColors.length, world.ringCount);
  assert.ok(world.roundTimeLimit < roundLimitsBefore, "難易度が上がりタイム制限が短くなる");
});

test("回転角は時間とともに進み、2πで巻き戻る", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);
  const before = world.rotationAngle;

  world.step(1);
  assert.notEqual(world.rotationAngle, before, "1秒で回転している");
  assert.ok(world.rotationAngle >= 0 && world.rotationAngle < Math.PI * 2);
});

test("画面サイズが変わっても宝石は画面内に収まる", () => {
  const world = new KaleidoBloomWorld(WIDTH, HEIGHT);

  // PC横長 → スマホ縦長
  world.resize(375, 720);
  for (const dot of world.getRingDots()) {
    assert.ok(dot.x >= 0 && dot.x <= 375, "宝石が画面内(横)");
    assert.ok(dot.y >= 0 && dot.y <= 720, "宝石が画面内(縦)");
  }
  assertFinite(world, "リサイズ後");

  // 0 以下のサイズは無視される（直前の状態を保つ）
  world.resize(0, 0);
  assert.equal(world.width, 375);
  assert.equal(world.height, 720);
});
