import assert from "node:assert/strict";
import { test } from "node:test";
import {
  driftMagnitudeForCombo,
  FLOOR_Y,
  type GameOverEvent,
  gravityForCombo,
  KemariRallyWorld,
  kickPowerForCombo,
  kickWindowHeightForCombo,
  type MissedEvent,
  START_LIVES,
  zoneForX,
} from "./world.ts";

const FRAME = 1 / 60;

// このゲームはログイン・外部通信・キャッシュを持たないクライアント単体のロジックのため、
// 権限拒否・キャッシュ陳腐化の観点は対象外(該当する状態が存在しない)。乱数は
// attemptKick成功時の左右ブレにのみ使い、コンストラクタで注入可能なため決定的に検証できる。

function stepUntilKickable(world: KemariRallyWorld, maxSeconds = 5): void {
  for (let elapsed = 0; elapsed < maxSeconds; elapsed += FRAME) {
    if (world.canKick || world.isOver) return;
    world.step(FRAME);
  }
}

function stepSeconds(world: KemariRallyWorld, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) world.step(FRAME);
}

test("起動直後は満タンのライフ・スコア0・コンボ0で、ボールは画面中央上部から静かに落ち始める", () => {
  const world = new KemariRallyWorld();

  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.bestCombo, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.ball.x, 0.5);
  assert.ok(world.ball.y < FLOOR_Y, "ボールは床より上にいる");
  assert.ok(world.ball.vy > 0, "ボールは落下中(下向きの初速)から始まる");
});

test("zoneForXは境界値を含めて左/中央/右の3ゾーンに正しく振り分ける(境界値)", () => {
  assert.equal(zoneForX(0), 0);
  assert.equal(zoneForX(1 / 3 - 0.001), 0);
  assert.equal(zoneForX(1 / 3), 1, "1/3はちょうど中央ゾーンに入る");
  assert.equal(zoneForX(0.5), 1);
  assert.equal(zoneForX(2 / 3 - 0.001), 1);
  assert.equal(zoneForX(2 / 3), 2, "2/3はちょうど右ゾーンに入る");
  assert.equal(zoneForX(1), 2);
});

test("判定窓の外でattemptKickを呼んでもペナルティなく無視される", () => {
  const world = new KemariRallyWorld();
  assert.equal(world.canKick, false, "開始直後はまだ判定窓に入っていない");

  const result = world.attemptKick(1);

  assert.equal(result, false);
  assert.equal(world.lives, START_LIVES, "判定窓の外なのでライフは減らない");
  assert.equal(world.combo, 0);
});

test("判定窓の中で正しいゾーンを蹴ると成功し、スコア/コンボが増え、ボールが上向きに跳ね返る", () => {
  const world = new KemariRallyWorld();
  const kicks: { zone: number; combo: number; score: number }[] = [];
  world.onKickSucceeded = (event) => kicks.push(event);

  stepUntilKickable(world);
  assert.equal(world.canKick, true, "判定窓に入っている");
  const zone = world.currentZone;

  const result = world.attemptKick(zone);

  assert.equal(result, true);
  assert.equal(world.score, 1);
  assert.equal(world.combo, 1);
  assert.equal(world.bestCombo, 1);
  assert.ok(world.ball.vy < 0, "蹴った直後は上向きの速度になる");
  assert.deepEqual(kicks, [{ zone, combo: 1, score: 1 }]);
});

test("判定窓の中で違うゾーンを蹴るとミスになり、ライフが減りコンボがリセットされる", () => {
  const world = new KemariRallyWorld();
  const misses: MissedEvent[] = [];
  world.onMissed = (event) => misses.push(event);

  stepUntilKickable(world);
  const wrongZone = (world.currentZone + 1) % 3;
  world.attemptKick(wrongZone as 0 | 1 | 2);
  // 1回成功させてコンボを1にしておき、ミスでリセットされることも確認する。
  stepUntilKickable(world);
  world.attemptKick(world.currentZone);
  stepUntilKickable(world);
  const comboBeforeMiss = world.combo;
  const wrongZoneAgain = (world.currentZone + 1) % 3;

  world.attemptKick(wrongZoneAgain as 0 | 1 | 2);

  assert.ok(comboBeforeMiss > 0, "ミス前にコンボが積まれている前提");
  assert.equal(world.combo, 0, "ミスでコンボがリセットされる");
  assert.equal(world.lives, START_LIVES - 2, "1敗 + 2敗目で計2回ライフが減る");
  assert.equal(misses.length, 2);
  assert.equal(misses[0].reason, "wrong-zone");
});

test("蹴らずに放置すると床に落ちてタイミングミスになり、ライフが減ってボールが復活する", () => {
  const world = new KemariRallyWorld();
  const misses: MissedEvent[] = [];
  world.onMissed = (event) => misses.push(event);

  stepSeconds(world, 5);

  assert.ok(misses.length >= 1, "放置し続けると床に落ちてミスになる");
  assert.equal(misses[0].reason, "timing");
  assert.equal(world.lives, START_LIVES - misses.length);
  assert.ok(world.ball.y < FLOOR_Y, "ミス後はボールが復活し、床より上にいる");
});

test("同じフレーム内で連続してattemptKickを呼んでも二重に成功判定されない(再入)", () => {
  const world = new KemariRallyWorld();
  stepUntilKickable(world);
  const zone = world.currentZone;

  const first = world.attemptKick(zone);
  const second = world.attemptKick(zone);

  assert.equal(first, true);
  assert.equal(
    second,
    false,
    "1回目で上向きに切り替わるため、同フレーム内の2回目は判定窓の外になる",
  );
  assert.equal(world.score, 1, "スコアは1回しか増えない");
});

test("ライフが0になるとゲームオーバーになり、以降のstep/attemptKickを無視する", () => {
  const world = new KemariRallyWorld();
  const gameOverEvents: GameOverEvent[] = [];
  world.onGameOver = (event) => gameOverEvents.push(event);

  for (let i = 0; i < START_LIVES; i++) {
    stepUntilKickable(world);
    const wrongZone = (world.currentZone + 1) % 3;
    world.attemptKick(wrongZone as 0 | 1 | 2);
  }

  assert.equal(world.isOver, true);
  assert.equal(world.lives, 0);
  assert.equal(gameOverEvents.length, 1, "onGameOverは1回だけ呼ばれる");

  const ballBefore = { ...world.ball };
  world.step(FRAME);
  const attemptResult = world.attemptKick(0);

  assert.equal(attemptResult, false, "ゲームオーバー後はattemptKickが常にfalse");
  assert.deepEqual(world.ball, ballBefore, "ゲームオーバー後はボールが動かない");
});

test("ゲームオーバー後にreset()すると最初から遊べる", () => {
  const world = new KemariRallyWorld();
  for (let i = 0; i < START_LIVES; i++) {
    stepUntilKickable(world);
    const wrongZone = (world.currentZone + 1) % 3;
    world.attemptKick(wrongZone as 0 | 1 | 2);
  }
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.bestCombo, 0);
  assert.equal(world.ball.x, 0.5);
});

test("注入した乱数源でattemptKick成功時の左右ブレが決定的に計算される", () => {
  const world = new KemariRallyWorld({ rng: () => 1 });
  stepUntilKickable(world);
  const zone = world.currentZone;

  world.attemptKick(zone);

  const expectedDrift = driftMagnitudeForCombo(1);
  assert.equal(world.ball.vx, expectedDrift, "rng()=1なら最大側のブレになる");
});

test("gravityForCombo/kickWindowHeightForCombo/kickPowerForCombo/driftMagnitudeForComboはコンボが伸びるほど難しくなり、上限/下限でキャップされる", () => {
  assert.ok(gravityForCombo(10) > gravityForCombo(0), "コンボが伸びると重力が強くなる");
  assert.equal(gravityForCombo(1000), gravityForCombo(40), "重力は上限でキャップされる");

  assert.ok(
    kickWindowHeightForCombo(10) < kickWindowHeightForCombo(0),
    "コンボが伸びると判定窓が狭くなる",
  );
  assert.equal(
    kickWindowHeightForCombo(1000),
    kickWindowHeightForCombo(40),
    "判定窓の高さは下限でキャップされる",
  );

  assert.ok(kickPowerForCombo(10) > kickPowerForCombo(0));
  assert.equal(kickPowerForCombo(1000), kickPowerForCombo(40));

  assert.ok(driftMagnitudeForCombo(10) > driftMagnitudeForCombo(0));
  assert.equal(driftMagnitudeForCombo(1000), driftMagnitudeForCombo(40));
});

test("左右の壁にぶつかるとボールが跳ね返り、左右の範囲外には出ない(境界値)", () => {
  const world = new KemariRallyWorld();
  world.ball = { x: 0.03, y: 0.5, vx: -0.5, vy: 0.1 };

  world.step(FRAME);

  assert.ok(world.ball.x >= 0.06, "左の壁より内側に収まる");
  assert.ok(world.ball.vx > 0, "左の壁で跳ね返り右向きになる");
});
