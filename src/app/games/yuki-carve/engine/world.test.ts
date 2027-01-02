import assert from "node:assert/strict";
import { test } from "node:test";
import {
  coordToIndex,
  FILL_RATIO_MAX,
  FILL_RATIO_MIN,
  indexToCoord,
  PASS_THRESHOLD,
  PITCH_LIMIT_RADIANS,
  YukiCarveWorld,
} from "./world.ts";

const FRAME = 1 / 60;

function assertFinite(world: YukiCarveWorld, label: string): void {
  assert.ok(Number.isFinite(world.yaw), `${label}: yaw`);
  assert.ok(Number.isFinite(world.pitch), `${label}: pitch`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
}

/** 何も彫らずに仕上げると必ず失敗する(最大充填率0.5 < 合格閾値0.72のため)ことを使って、
 * ランダム性に依存しない決定的な「1ラウンド失敗させる」操作を提供する。 */
function failAttempt(world: YukiCarveWorld): ReturnType<YukiCarveWorld["finishAttempt"]> {
  return world.finishAttempt();
}

test("coordToIndex と indexToCoord は互いに逆変換になっている", () => {
  const width = 5;
  const depth = 4;
  for (let y = 0; y < 3; y++) {
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const index = coordToIndex({ x, y, z }, width, depth);
        assert.deepEqual(indexToCoord(index, width, depth), { x, y, z });
      }
    }
  }
});

test("初期状態はラウンド1・ライフ3・スコア0で、全ボクセルが残っている", () => {
  const world = new YukiCarveWorld(() => 0.5);

  assert.equal(world.round, 1);
  assert.equal(world.lives, 3);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.timeRemaining > 0);
  assert.equal(world.voxels.length, world.width * world.depth * world.height);
  assert.ok(
    world.voxels.every((present) => present === true),
    "開始時は氷塊が欠けていない",
  );

  const targetCount = world.targetMask.filter(Boolean).length;
  assert.ok(targetCount >= 4, "目標の形には最低限のボクセルがある");
  assert.ok(
    targetCount <= Math.ceil(world.voxels.length * FILL_RATIO_MAX),
    "目標の形は充填率の上限を超えない",
  );
  assert.ok(
    targetCount >= Math.floor(world.voxels.length * FILL_RATIO_MIN) - 1,
    "目標の形は充填率の下限を大きく下回らない",
  );

  assertFinite(world, "初期状態");
});

test("removeVoxelAt: 存在するボクセルだけ彫り落とせる。範囲外・既に無い場合は何もしない", () => {
  const world = new YukiCarveWorld(() => 0.5);
  const total = world.voxels.length;

  world.removeVoxelAt(0);
  assert.equal(world.voxels[0], false);

  // 既に無いボクセルへの再指定は何も壊さない
  world.removeVoxelAt(0);
  assert.equal(world.voxels[0], false);

  // 範囲外は無視される
  world.removeVoxelAt(-1);
  world.removeVoxelAt(total);
  assert.equal(world.voxels.length, total);
});

test("computeMatchRatio: 目標と完全一致で1、ずれがあるぶんだけ下がる", () => {
  const world = new YukiCarveWorld(() => 0.5);
  world.targetMask = [true, false, true, false];
  world.voxels = [true, false, true, false];
  assert.equal(world.computeMatchRatio(), 1);

  world.voxels = [false, false, true, false];
  assert.equal(world.computeMatchRatio(), 0.75);

  world.voxels = [false, true, false, true];
  assert.equal(world.computeMatchRatio(), 0);
});

test("満タンのまま仕上げると、充填率の上限が合格閾値より低いため必ず失敗する", () => {
  const world = new YukiCarveWorld(Math.random);
  assert.ok(FILL_RATIO_MAX < PASS_THRESHOLD, "前提: 充填率の上限は合格閾値より低い");

  const events: Array<ReturnType<YukiCarveWorld["finishAttempt"]>> = [];
  for (let i = 0; i < 5 && !world.isOver; i++) {
    events.push(failAttempt(world));
  }

  assert.ok(
    events.every((e) => e.passed === false && e.points === 0),
    "何も彫らなければ常に不合格になる",
  );
});

test("余分なボクセルを全て彫り落として仕上げると合格し、スコアが増えて次のラウンドに進む", () => {
  const world = new YukiCarveWorld(() => 0.5);

  for (let i = 0; i < world.voxels.length; i++) {
    if (!world.targetMask[i]) world.removeVoxelAt(i);
  }
  assert.equal(world.computeMatchRatio(), 1);

  const result = world.finishAttempt();

  assert.equal(result.passed, true);
  assert.equal(result.matchRatio, 1);
  assert.ok(result.points > 0, "合格すると得点が入る");
  assert.equal(world.score, result.points);
  assert.equal(world.round, 2, "合格すると次のラウンドに進む");
  assert.equal(world.lives, 3, "合格してもライフは減らない");
  assert.ok(
    world.voxels.every((present) => present === true),
    "次のラウンドは新しい満タンの氷塊から始まる",
  );
  assertFinite(world, "合格直後");
});

test("仕上げに3回失敗するとライフが尽きてゲームオーバーになり、以後は状態が変化しない", () => {
  const world = new YukiCarveWorld(() => 0.5);
  let gameOver: { round: number; score: number } | null = null;
  world.onGameOver = (event) => {
    gameOver = event;
  };

  for (let i = 0; i < 3; i++) {
    assert.equal(world.isOver, false, `${i + 1}回目の失敗前はまだゲームオーバーでない`);
    failAttempt(world);
  }

  assert.equal(world.isOver, true);
  assert.equal(world.lives, 0);
  assert.ok(gameOver !== null, "ゲームオーバーイベントが発火する");

  const frozenScore = world.score;
  const frozenRound = world.round;
  const frozenVoxelCount = world.voxels.length;

  world.removeVoxelAt(0);
  world.rotateBy(1, 1);
  world.step(FRAME);
  world.finishAttempt();

  assert.equal(world.score, frozenScore, "終了後はスコアが変化しない");
  assert.equal(world.round, frozenRound, "終了後はラウンドが変化しない");
  assert.equal(world.voxels.length, frozenVoxelCount);
  assertFinite(world, "ゲームオーバー直後");
});

test("reset() でラウンド・ライフ・スコアが初期状態に戻る", () => {
  const world = new YukiCarveWorld(() => 0.5);
  for (let i = 0; i < 3; i++) failAttempt(world);
  assert.equal(world.isOver, true, "前提: ゲームオーバーになっている");

  world.reset();

  assert.equal(world.round, 1);
  assert.equal(world.lives, 3);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.voxels.every((present) => present === true));
});

test("ラウンドが進むほど氷塊は大きく、制限時間は短くなる(それぞれ上限・下限あり)", () => {
  const world = new YukiCarveWorld(() => 0.5);
  const firstSize = world.voxels.length;
  const firstTime = world.timeRemaining;

  for (let i = 0; i < 1 && !world.isOver; i++) {
    for (let j = 0; j < world.voxels.length; j++) {
      if (!world.targetMask[j]) world.removeVoxelAt(j);
    }
    world.finishAttempt();
  }

  assert.equal(world.round, 2);
  assert.ok(world.voxels.length >= firstSize, "氷塊は大きくなるか同じ");
  assert.ok(world.timeRemaining <= firstTime, "制限時間は短くなるか同じ");

  // 十分ラウンドを進めても値は発散せず、上限で頭打ちになる
  for (let i = 0; i < 20 && !world.isOver; i++) {
    for (let j = 0; j < world.voxels.length; j++) {
      if (!world.targetMask[j]) world.removeVoxelAt(j);
    }
    world.finishAttempt();
  }
  assert.ok(world.timeRemaining >= 16, "制限時間は下限16秒を下回らない");
  assertFinite(world, "多ラウンド経過後");
});

test("rotateBy: pitchは可動範囲でクランプされ、yawは一周しても値が発散しない", () => {
  const world = new YukiCarveWorld(() => 0.5);
  world.yaw = 0;
  world.pitch = 0;

  world.rotateBy(0, PITCH_LIMIT_RADIANS * 10);
  assert.ok(Math.abs(world.pitch - PITCH_LIMIT_RADIANS) < 1e-9);

  world.rotateBy(0, -PITCH_LIMIT_RADIANS * 10);
  assert.ok(Math.abs(world.pitch + PITCH_LIMIT_RADIANS) < 1e-9);

  world.pitch = 0;
  world.rotateBy(Math.PI * 2 + 0.3, 0);
  assert.ok(Math.abs(world.yaw - 0.3) < 1e-9, "yawは一周してもほぼ同じ角度になる");
});

test("rotateBy: ゲームオーバー後は回転しても値が変化しない", () => {
  const world = new YukiCarveWorld(() => 0.5);
  for (let i = 0; i < 3; i++) failAttempt(world);
  assert.equal(world.isOver, true);

  const frozenYaw = world.yaw;
  const frozenPitch = world.pitch;
  world.rotateBy(1, 1);
  assert.equal(world.yaw, frozenYaw);
  assert.equal(world.pitch, frozenPitch);
});

test("step: 時間経過で残り時間が減り、0になると自動で仕上げ(不合格)になる", () => {
  const world = new YukiCarveWorld(() => 0.5);
  const startTime = world.timeRemaining;
  const startRound = world.round;

  world.step(FRAME);
  assert.ok(world.timeRemaining < startTime, "1フレームで残り時間が減る");

  for (let i = 0; i < 10_000 && world.round === startRound; i++) world.step(FRAME);

  assert.equal(world.lives, 2, "何もしないまま時間切れになると1回失敗扱いでライフが減る");
  assert.equal(world.round, startRound + 1, "時間切れ後は次のラウンドに進む");
  assertFinite(world, "時間切れ直後");
});

test("ランダムな彫り込み操作を続けても値が発散しない", () => {
  const world = new YukiCarveWorld(Math.random);
  for (let i = 0; i < 2000; i++) {
    const index = Math.floor(Math.random() * Math.max(1, world.voxels.length));
    world.removeVoxelAt(index);
    world.rotateBy((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3);
    world.step(FRAME * 5);
    if (world.isOver) world.reset();
  }
  assertFinite(world, "長時間のランダム操作後");
});
