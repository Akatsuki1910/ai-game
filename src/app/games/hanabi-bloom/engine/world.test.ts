import assert from "node:assert/strict";
import { test } from "node:test";
import { HanabiBloomWorld, type ShellFailedEvent, START_SHELLS } from "./world.ts";

const FRAME = 1 / 60;

// このゲームはログイン・外部通信・キャッシュを持たないクライアント単体のロジックのため、
// 権限拒否・キャッシュ陳腐化の観点は対象外(該当する状態が存在しない)。

/** チャージ→発射→ターゲット帯の中心で起爆、までを1回分まとめて行う。 */
function launchAndHitCenter(world: HanabiBloomWorld): void {
  world.startCharging();
  world.releaseCharge();
  world.height = world.bandMin + (world.bandMax - world.bandMin) / 2;
  world.attemptDetonate();
}

/** チャージ→発射→ターゲット帯の外(確実に外れる高さ)で起爆、までを1回分まとめて行う。 */
function launchAndMiss(world: HanabiBloomWorld): void {
  world.startCharging();
  world.releaseCharge();
  world.height = world.bandMax + 0.5;
  world.attemptDetonate();
}

test("起動直後は満タンの花火玉・ラウンド1・スコア0で、発射台で待機している", () => {
  const world = new HanabiBloomWorld();

  assert.equal(world.phase, "ready");
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.round, 1);
  assert.equal(world.shellsRemaining, START_SHELLS);
  assert.equal(world.isOver, false);
  assert.equal(world.height, 0);
  assert.ok(world.bandMax > world.bandMin, "ターゲット帯に幅がある");
});

test("ためている間はchargeSecondsが進み、最大時間でキャップされる", () => {
  const world = new HanabiBloomWorld();
  world.startCharging();

  world.step(FRAME);
  assert.ok(world.chargeRatio > 0, "ためが進む");

  for (let i = 0; i < 600; i++) world.step(FRAME);
  assert.equal(world.chargeRatio, 1, "chargeRatioは1を超えない");
});

test("ためてから離すと発射され、ためが長いほど威力が高い", () => {
  const minPowerWorld = new HanabiBloomWorld();
  const launched: number[] = [];
  minPowerWorld.onShellLaunched = (event) => launched.push(event.power);
  minPowerWorld.startCharging();
  minPowerWorld.releaseCharge(); // ほぼ即離し = 最小威力
  assert.equal(minPowerWorld.phase, "flying");
  assert.equal(launched.length, 1);

  const maxPowerWorld = new HanabiBloomWorld();
  maxPowerWorld.startCharging();
  for (let i = 0; i < 600; i++) maxPowerWorld.step(FRAME); // 最大までためる
  maxPowerWorld.releaseCharge();

  assert.ok(
    maxPowerWorld.launchPower > minPowerWorld.launchPower,
    "長くためるほど発射の威力が高い",
  );
});

test("待機中でないときにためを開始しても状態は変わらない", () => {
  const world = new HanabiBloomWorld();
  world.startCharging();
  world.releaseCharge();
  assert.equal(world.phase, "flying");

  world.startCharging();
  assert.equal(world.phase, "flying", "飛行中にためを開始しようとしても無視される");
});

test("ためている最中でないときに離しても発射されない", () => {
  const world = new HanabiBloomWorld();
  const launched: number[] = [];
  world.onShellLaunched = (event) => launched.push(event.power);

  world.releaseCharge();

  assert.equal(world.phase, "ready");
  assert.equal(launched.length, 0);
});

test("飛行中でないときに起爆を試みても何も起こらない", () => {
  const world = new HanabiBloomWorld();
  const successEvents: number[] = [];
  world.onBurstSuccess = (event) => successEvents.push(event.points);

  world.attemptDetonate(); // ready中
  world.startCharging();
  world.attemptDetonate(); // charging中

  assert.equal(successEvents.length, 0);
  assert.equal(world.score, 0);
});

test("ターゲット帯の中で起爆すると成功し、得点が入って次のラウンドへ進む", () => {
  const world = new HanabiBloomWorld();
  const successEvents: { points: number; precision: number; combo: number }[] = [];
  world.onBurstSuccess = (event) => successEvents.push(event);

  launchAndHitCenter(world);

  assert.equal(successEvents.length, 1);
  assert.ok(successEvents[0].points > 0, "得点が入る");
  assert.equal(world.score, successEvents[0].points);
  assert.equal(world.combo, 1);
  assert.equal(world.round, 2, "成功すると次のラウンドへ進む");
  assert.equal(world.phase, "ready", "次の花火玉を待つ状態へ戻る");
  assert.equal(world.shellsRemaining, START_SHELLS, "成功では花火玉は減らない");
});

test("ターゲット帯の中心に近いほど得点が高い", () => {
  const centerWorld = new HanabiBloomWorld();
  let centerPoints = 0;
  centerWorld.onBurstSuccess = (event) => {
    centerPoints = event.points;
  };
  launchAndHitCenter(centerWorld);
  assert.ok(centerPoints > 0);

  const edgeWorld = new HanabiBloomWorld();
  let edgePoints = 0;
  edgeWorld.onBurstSuccess = (event) => {
    edgePoints = event.points;
  };
  edgeWorld.startCharging();
  edgeWorld.releaseCharge();
  edgeWorld.height = edgeWorld.bandMin + (edgeWorld.bandMax - edgeWorld.bandMin) * 0.02;
  edgeWorld.attemptDetonate();
  assert.ok(edgePoints > 0, "端でも成功はする");

  assert.ok(centerPoints > edgePoints, "中心の方が端より高得点");
});

test("ターゲット帯を外して起爆すると失敗し、コンボが切れて花火玉が減る", () => {
  const world = new HanabiBloomWorld();
  launchAndHitCenter(world); // まずコンボを1にしておく
  assert.equal(world.combo, 1);

  const failedEvents: ShellFailedEvent[] = [];
  world.onShellFailed = (event) => failedEvents.push(event);

  launchAndMiss(world);

  assert.equal(failedEvents.length, 1);
  assert.equal(failedEvents[0].reason, "offTarget");
  assert.equal(world.combo, 0, "コンボがリセットされる");
  assert.equal(world.shellsRemaining, START_SHELLS - 1);
  assert.equal(failedEvents[0].shellsRemaining, world.shellsRemaining);
  assert.equal(world.phase, "ready");
  assert.equal(world.isOver, false);
});

test("起爆せずに落下しきると不発弾として失敗になる", () => {
  const world = new HanabiBloomWorld();
  world.startCharging();
  world.releaseCharge();
  assert.equal(world.phase, "flying");

  const failedEvents: ShellFailedEvent[] = [];
  world.onShellFailed = (event) => failedEvents.push(event);

  // 起爆せずに十分な時間だけ進め、花火玉が落下しきるのを待つ。
  for (let i = 0; i < 600 && world.phase === "flying"; i++) {
    world.step(FRAME);
  }

  assert.equal(world.phase, "ready", "不発のまま落下しきって次の花火玉の待機に戻る");
  assert.equal(failedEvents.length, 1);
  assert.equal(failedEvents[0].reason, "dud");
  assert.equal(world.shellsRemaining, START_SHELLS - 1);
});

test("花火玉が尽きるとゲームオーバーになり、以降の操作を無視する", () => {
  const world = new HanabiBloomWorld();

  for (let i = 0; i < START_SHELLS; i++) {
    launchAndMiss(world);
  }

  assert.equal(world.shellsRemaining, 0);
  assert.equal(world.isOver, true);

  const scoreBefore = world.score;
  const roundBefore = world.round;
  const phaseBefore = world.phase;
  world.startCharging();
  world.step(FRAME);
  world.releaseCharge();
  world.attemptDetonate();

  assert.equal(world.phase, phaseBefore, "ゲームオーバー後は操作しても状態が変化しない");
  assert.equal(world.score, scoreBefore);
  assert.equal(world.round, roundBefore);
  assert.equal(world.shellsRemaining, 0, "花火玉はマイナスにならない");
});

test("ゲームオーバー後にreset()すると最初から遊べる", () => {
  const world = new HanabiBloomWorld();
  for (let i = 0; i < START_SHELLS; i++) launchAndMiss(world);
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.phase, "ready");
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.round, 1);
  assert.equal(world.shellsRemaining, START_SHELLS);
});

test("成功を重ねるとラウンドが進み、ターゲット帯が狭く・落下が速くなる", () => {
  const world = new HanabiBloomWorld();
  const widthAtRound1 = world.bandMax - world.bandMin;
  const gravityAtRound1 = world.gravity;

  for (let i = 0; i < 5; i++) launchAndHitCenter(world);

  assert.equal(world.round, 6);
  assert.equal(world.combo, 5, "連続成功でコンボが積み上がる");
  assert.ok(world.score > 0);

  const widthAtRound6 = world.bandMax - world.bandMin;
  assert.ok(widthAtRound6 < widthAtRound1, "ラウンドが進むとターゲット帯が狭くなる");
  assert.ok(world.gravity > gravityAtRound1, "ラウンドが進むと重力(落下の速さ)が増す");
});
