import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BonsaiWireWorld,
  computeMatchPercent,
  MATCH_THRESHOLD_PERCENT,
  MAX_OFFSET_FRACTION,
  pointCountForRound,
  START_LIVES,
  targetOffsetFraction,
  timeLimitForRound,
  toleranceForRound,
} from "./world.ts";

interface RoundOutcomeLog {
  outcome: string;
  round: number;
}

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function matchTargetsExactly(world: BonsaiWireWorld): void {
  for (let i = 0; i < world.pointCount; i++) {
    world.selectPoint(i);
    const target = world.targets[i];
    world.setSelectedOffsetFromPointerX(world.width * 0.5 + target * world.width);
  }
}

function assertFinite(world: BonsaiWireWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
  for (const point of world.currentPoints) {
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), `${label}: 点の座標`);
  }
}

test("起動直後は1ラウンド目・2点・初期ライフが揃っている", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);

  assert.equal(world.round, 1);
  assert.equal(world.pointCount, 2);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.timeRemaining > 0);
  assert.deepEqual(world.offsets, [0, 0], "開始時は真っ直ぐ(オフセット0)");
});

test("computeMatchPercent は完全一致で100、大きくずれると0に近づく", () => {
  const tolerance = 0.17;
  assert.equal(computeMatchPercent([0.2, -0.2], [0.2, -0.2], tolerance), 100);
  assert.equal(computeMatchPercent([0, 0], [0.2, -0.2], tolerance), 0);

  const half = computeMatchPercent([0.1, 0], [0.2, 0], tolerance);
  assert.ok(half > 0 && half < 100, "途中のずれは0〜100の間になる");
});

test("空配列では100(一致度の基準点)を返す", () => {
  assert.equal(computeMatchPercent([], [], 0.1), 100);
});

test("ラウンドが進むほど要求される点数が増え、上限は5", () => {
  assert.equal(pointCountForRound(1), 2);
  assert.equal(pointCountForRound(2), 2);
  assert.equal(pointCountForRound(3), 3);
  assert.equal(pointCountForRound(5), 4);
  assert.equal(pointCountForRound(7), 5);
  assert.equal(pointCountForRound(100), 5, "点数には上限がある");
});

test("ラウンドが進むほど許容誤差と制限時間が狭くなる(下限あり)", () => {
  assert.ok(toleranceForRound(10) < toleranceForRound(1));
  assert.ok(toleranceForRound(1000) >= 0.05);
  assert.ok(timeLimitForRound(10) < timeLimitForRound(1));
  assert.ok(timeLimitForRound(1000) >= 6);
});

test("ラウンド1の目標オフセットは固定で再現できる", () => {
  assert.equal(targetOffsetFraction(1, 0), 0.2);
  assert.equal(targetOffsetFraction(1, 1), -0.2);
  // 同じ(ラウンド, index)なら常に同じ値(Math.randomを使わない決定的な生成)
  assert.equal(targetOffsetFraction(3, 0), targetOffsetFraction(3, 0));
});

test("点を選んでドラッグ相当の操作をすると、そのオフセットだけが変わる", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.selectPoint(0);
  world.setSelectedOffsetFromPointerX(world.width * 0.5 + 0.1 * world.width);

  assert.ok(Math.abs(world.offsets[0] - 0.1) < 1e-9);
  assert.equal(world.offsets[1], 0, "選んでいない点は変わらない");
});

test("オフセットは最大幅でクランプされる", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.selectPoint(0);
  world.setSelectedOffsetFromPointerX(world.width * 10);
  assert.equal(world.offsets[0], MAX_OFFSET_FRACTION);

  world.setSelectedOffsetFromPointerX(-world.width * 10);
  assert.equal(world.offsets[0], -MAX_OFFSET_FRACTION);
});

test("selectPoint は範囲外のindexを端にクランプする", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.selectPoint(-5);
  assert.equal(world.selectedIndex, 0);
  world.selectPoint(999);
  assert.equal(world.selectedIndex, world.pointCount - 1);
});

test("nudgeSelected は選択中の点だけを相対量で動かし、範囲内に収める", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.selectPoint(1);
  world.nudgeSelected(0.05);
  assert.ok(Math.abs(world.offsets[1] - 0.05) < 1e-9);

  world.nudgeSelected(10);
  assert.equal(world.offsets[1], MAX_OFFSET_FRACTION);
});

test("selectPointAtY は枝の範囲内なら最も近い点を選び、範囲外ならfalseを返す", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  const points = world.currentPoints;

  assert.equal(world.selectPointAtY(points[0].y), true);
  assert.equal(world.selectedIndex, 0);

  assert.equal(world.selectPointAtY(points[1].y), true);
  assert.equal(world.selectedIndex, 1);

  assert.equal(world.selectPointAtY(-9999), false, "枝の範囲外では選択されない");
});

test("目標どおりに合わせて仕上げると成功し、次のラウンドに進んで得点が入る", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  const settled: RoundOutcomeLog[] = [];
  world.onRoundSettled = (event) => settled.push({ outcome: event.outcome, round: event.round });

  matchTargetsExactly(world);
  const outcome = world.finalize();

  assert.equal(outcome.accepted, true);
  assert.equal(outcome.outcome, "success");
  assert.deepEqual(settled, [{ outcome: "success", round: 1 }]);
  assert.equal(world.round, 2, "成功すると次のラウンドに進む");
  assert.equal(world.lives, START_LIVES, "成功時はライフが減らない");
  assert.ok(world.score > 0, "得点が入っている");
  assert.deepEqual(world.offsets, [0, 0], "次のラウンドは真っ直ぐからやり直し");
  assertFinite(world, "成功後");
});

test("合わせずに仕上げると失敗してライフが減り、同じラウンドをやり直せる", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  const outcome = world.finalize();

  assert.equal(outcome.outcome, "fail");
  assert.equal(world.round, 1, "失敗ではラウンドが進まない");
  assert.equal(world.lives, START_LIVES - 1);
  assertFinite(world, "失敗後");
});

test("時間切れでもライフが減り、同じラウンドの制限時間がリセットされる", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  const settled: RoundOutcomeLog[] = [];
  world.onRoundSettled = (event) => settled.push({ outcome: event.outcome, round: event.round });

  const limit = world.timeLimit;
  let elapsed = 0;
  while (elapsed < limit + FRAME && !world.isOver) {
    world.step(FRAME);
    elapsed += FRAME;
  }

  assert.deepEqual(settled, [{ outcome: "timeout", round: 1 }]);
  assert.equal(world.lives, START_LIVES - 1);
  assert.equal(world.round, 1);
  assert.ok(world.timeRemaining > 0, "やり直しのラウンドの時間が再セットされる");
  assertFinite(world, "タイムアップ後");
});

test("ライフが尽きるとゲームオーバーになり、操作を受け付けなくなる", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  for (let i = 0; i < START_LIVES; i++) {
    world.finalize();
  }

  assert.equal(world.isOver, true);
  assert.equal(world.lives, 0);

  const offsetsBefore = world.offsets;
  world.step(FRAME);
  world.nudgeSelected(0.1);
  world.setSelectedOffsetFromPointerX(world.width);
  assert.deepEqual(world.offsets, offsetsBefore, "ゲームオーバー後は盤面が変わらない");

  const outcome = world.finalize();
  assert.equal(outcome.accepted, false);

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.round, 1);
  assert.equal(world.score, 0);
  assert.deepEqual(world.offsets, [0, 0]);
});

test("画面サイズが変わっても点は常にステージ内に収まる", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.selectPoint(0);
  world.setSelectedOffsetFromPointerX(world.width * 10);

  world.resize(375, 720);
  for (const point of world.currentPoints) {
    assert.ok(point.x >= 0 && point.x <= 375, "点が画面内(x)に収まる");
    assert.ok(point.y >= 0 && point.y <= 720, "点が画面内(y)に収まる");
  }
  assertFinite(world, "リサイズ後");
});

test("resize に不正なサイズを渡しても状態は壊れない", () => {
  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.resize(0, 0);
  world.resize(-10, -10);
  assert.equal(world.width, WIDTH);
  assert.equal(world.height, HEIGHT);
});

test("一致度が閾値ちょうどなら成功、わずかに下回ると失敗になる", () => {
  const tolerance = toleranceForRound(1);
  // diff = tolerance * (1 - threshold/100) のとき similarity = threshold/100 になるはず
  const diffAtThreshold = tolerance * (1 - MATCH_THRESHOLD_PERCENT / 100);
  const atThreshold = computeMatchPercent([diffAtThreshold], [0], tolerance);
  assert.ok(
    Math.abs(atThreshold - MATCH_THRESHOLD_PERCENT) < 1e-9,
    "計算式から閾値ちょうどの一致度を再現できる",
  );

  const world = new BonsaiWireWorld(WIDTH, HEIGHT);
  world.selectPoint(0);
  // 片方は大きくずらし、もう片方はぴったり合わせて平均の一致度を閾値未満に落とす
  world.setSelectedOffsetFromPointerX(world.width * 0.5 + (world.targets[0] - 0.11) * world.width);
  world.selectPoint(1);
  world.setSelectedOffsetFromPointerX(world.width * 0.5 + world.targets[1] * world.width);

  const matchBeforeFinalize = world.matchPercent;
  const outcome = world.finalize();
  assert.ok(matchBeforeFinalize < MATCH_THRESHOLD_PERCENT, "閾値をわずかに下回っている");
  assert.equal(outcome.outcome, "fail");
});
