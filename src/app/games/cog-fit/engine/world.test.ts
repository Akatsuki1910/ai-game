import assert from "node:assert/strict";
import { test } from "node:test";
import { CogFitWorld, computeOutputSpeed, START_LIVES } from "./world.ts";

const FRAME = 1 / 60;

function assertFinite(world: CogFitWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.lives), `${label}: lives`);
  assert.ok(Number.isFinite(world.holdProgress), `${label}: holdProgress`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
}

/** 現在のラウンドの候補から、目標帯に出力速度が収まる歯数を1つ見つける。 */
function findCorrectTeeth(world: CogFitWorld): number {
  const found = world.candidates.find((teeth) => {
    const speed = computeOutputSpeed(world.driveSpeed, teeth);
    return speed >= world.targetMin && speed <= world.targetMax;
  });
  assert.ok(found !== undefined, "候補の中に目標帯へ収まる歯数が存在する");
  return found as number;
}

/** 候補の中から、明確に目標帯から外れる歯数を1つ見つける(無ければ null)。 */
function findWrongTeeth(world: CogFitWorld): number | null {
  const found = world.candidates.find((teeth) => {
    const speed = computeOutputSpeed(world.driveSpeed, teeth);
    return speed < world.targetMin || speed > world.targetMax;
  });
  return found ?? null;
}

test("初期状態: ラウンド1・スコア0・ライフ3・未装着で始まる", () => {
  const world = new CogFitWorld();

  assert.equal(world.round, 1);
  assert.equal(world.score, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.isOver, false);
  assert.equal(world.installedTeeth, null);
  assert.equal(world.currentSpeed, 0);
  assert.ok(world.candidates.length >= 2, "候補が複数ある");
  assert.ok(world.targetMin <= world.targetMax, "目標帯の下限は上限以下");
});

test("候補に無い歯数を装着しようとしても無視される", () => {
  const world = new CogFitWorld();
  const bogusTeeth = -1;
  assert.ok(!world.candidates.includes(bogusTeeth));

  world.install(bogusTeeth);

  assert.equal(world.installedTeeth, null, "候補外の歯数は装着されない");
});

test("正しい歯車を装着すると出力速度が目標帯に収まる", () => {
  const world = new CogFitWorld();
  const correctTeeth = findCorrectTeeth(world);

  world.install(correctTeeth);
  world.step(FRAME);

  assert.equal(world.isWithinTarget, true, "目標帯に収まっている");
  assert.ok(world.holdProgress > 0, "保持時間が進み始める");
});

test("間違った歯車のままでは目標帯に収まらず保持時間が進まない", () => {
  const world = new CogFitWorld();
  const wrongTeeth = findWrongTeeth(world);
  if (wrongTeeth === null) return; // このラウンドでは全候補が正解扱いになる保険ケース

  world.install(wrongTeeth);
  world.step(FRAME);

  assert.equal(world.isWithinTarget, false, "目標帯から外れている");
  assert.equal(world.holdProgress, 0, "保持時間は進まない");
});

test("正しい歯車を保持時間ぶん維持するとラウンドクリアしてスコアが増え、ラウンドが進む", () => {
  const world = new CogFitWorld();
  const cleared: { round: number; score: number }[] = [];
  world.onRoundCleared = (event) => cleared.push(event);

  const correctTeeth = findCorrectTeeth(world);
  world.install(correctTeeth);

  const framesNeeded = Math.ceil(world.holdSecondsRequired / FRAME) + 2;
  for (let i = 0; i < framesNeeded; i++) {
    world.step(FRAME);
    assertFinite(world, `保持中 ${i} フレーム目`);
    if (world.isOver || cleared.length > 0) break;
  }

  assert.equal(cleared.length, 1, "ラウンドクリアイベントが1回発火する");
  assert.equal(world.round, 2, "ラウンドが進む");
  assert.ok(world.score > 0, "スコアが増える");
  assert.equal(world.installedTeeth, null, "次のラウンドでは未装着に戻る");
});

test("装着を切り替えると保持時間がリセットされる", () => {
  const world = new CogFitWorld();
  const correctTeeth = findCorrectTeeth(world);
  const wrongTeeth = findWrongTeeth(world);
  if (wrongTeeth === null) return;

  world.install(correctTeeth);
  for (let i = 0; i < 10; i++) world.step(FRAME);
  assert.ok(world.holdProgress > 0, "前提: 保持時間が進んでいる");

  world.install(wrongTeeth);
  world.step(FRAME);

  assert.equal(world.holdProgress, 0, "間違った歯車に替えると保持時間がリセットされる");
});

test("制限時間内に保持しきれないとライフが減り、同じラウンドのまま再出題される", () => {
  const world = new CogFitWorld();
  const failed: { round: number; livesRemaining: number }[] = [];
  world.onRoundFailed = (event) => failed.push(event);

  const roundBefore = world.round;
  const timeLimit = world.roundTimeLimit;
  const framesNeeded = Math.ceil(timeLimit / FRAME) + 2;
  for (let i = 0; i < framesNeeded; i++) {
    world.step(FRAME);
    assertFinite(world, `未装着で待機中 ${i} フレーム目`);
    if (failed.length > 0) break;
  }

  assert.equal(failed.length, 1, "ラウンド失敗イベントが1回発火する");
  assert.equal(world.lives, START_LIVES - 1, "ライフが1減る");
  assert.equal(world.round, roundBefore, "ラウンド数は変わらない(再出題)");
  assert.equal(world.isOver, false);
});

test("ライフが尽きるとゲームオーバーになり、以後の操作で状態が変わらない", () => {
  const world = new CogFitWorld();

  for (let life = START_LIVES; life > 0; life--) {
    const timeLimit = world.roundTimeLimit;
    const framesNeeded = Math.ceil(timeLimit / FRAME) + 2;
    for (let i = 0; i < framesNeeded; i++) {
      world.step(FRAME);
      if (world.isOver) break;
    }
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true);

  const snapshot = { score: world.score, lives: world.lives, round: world.round };
  world.install(world.candidates[0] ?? 12);
  world.step(FRAME);

  assert.deepEqual(
    { score: world.score, lives: world.lives, round: world.round },
    snapshot,
    "ゲームオーバー後は状態が凍結される",
  );
});

test("reset() で初期状態に戻り、またプレイできる", () => {
  const world = new CogFitWorld();
  for (let life = START_LIVES; life > 0; life--) {
    const timeLimit = world.roundTimeLimit;
    const framesNeeded = Math.ceil(timeLimit / FRAME) + 2;
    for (let i = 0; i < framesNeeded; i++) {
      world.step(FRAME);
      if (world.isOver) break;
    }
  }
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.round, 1);
  assert.equal(world.score, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.installedTeeth, null);

  const correctTeeth = findCorrectTeeth(world);
  world.install(correctTeeth);
  world.step(FRAME);
  assert.equal(world.isWithinTarget, true, "リセット後も再び目標帯に収められる");
});
