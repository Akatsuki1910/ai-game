import assert from "node:assert/strict";
import { test } from "node:test";
import { type Cue, FEINT_UNLOCK_AFTER_SUCCESSES, ShinaiClashWorld, START_LIVES } from "./world.ts";

const FRAME = 1 / 60;

/** 構え(Cue)が出るまでステップを進める。recovery の待ち時間は短いのでテストでは十分な回数で届く。 */
function advanceUntilCueActive(world: ShinaiClashWorld, maxSteps = 240): Cue {
  for (let i = 0; i < maxSteps; i++) {
    if (world.phase === "cue" && world.cue) return world.cue;
    world.step(FRAME);
  }
  assert.fail("構えがアクティブにならなかった");
}

test("起動直後はレベル1・満タンのライフで、構えはまだ出ていない", () => {
  const world = new ShinaiClashWorld();

  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.level, 1);
  assert.equal(world.isOver, false);
  assert.equal(world.phase, "recovery");
  assert.equal(world.cue, null);
});

test("本物の構えを正しい方向で受けると得点が入り、次の構えへ進む", () => {
  const world = new ShinaiClashWorld();
  const cue = advanceUntilCueActive(world);
  cue.isFeint = false;

  const events: number[] = [];
  world.onParrySuccess = (event) => events.push(event.points);

  const result = world.attemptParry(cue.zone);

  assert.equal(result, "parried");
  assert.equal(events.length, 1, "成功イベントが発火する");
  assert.ok(events[0] > 0, "得点が入っている");
  assert.equal(world.score, events[0]);
  assert.equal(world.combo, 1);
  assert.equal(world.lives, START_LIVES, "成功時はライフが減らない");
  assert.equal(world.phase, "recovery", "受けた直後は一旦リカバリーに入る");
  assert.equal(world.cue, null);
});

test("本物の構えを間違った方向で受けるとライフが減り、コンボが切れる", () => {
  const world = new ShinaiClashWorld();
  const cue = advanceUntilCueActive(world);
  cue.isFeint = false;
  const wrongZone = cue.zone === "men" ? "kote" : "men";

  const hits: string[] = [];
  world.onPlayerHit = (event) => hits.push(event.reason);

  const result = world.attemptParry(wrongZone);

  assert.equal(result, "wrongZone");
  assert.equal(hits.length, 1);
  assert.equal(hits[0], "wrongZone");
  assert.equal(world.lives, START_LIVES - 1);
  assert.equal(world.combo, 0);
});

test("本物の構えを見逃す(何もせず時間切れになる)とライフが減る", () => {
  const world = new ShinaiClashWorld();
  const cue = advanceUntilCueActive(world);
  cue.isFeint = false;

  const hits: string[] = [];
  world.onPlayerHit = (event) => hits.push(event.reason);

  for (let i = 0; i < 300 && world.phase === "cue"; i++) world.step(FRAME);

  assert.equal(hits.length, 1);
  assert.equal(hits[0], "timeout");
  assert.equal(world.lives, START_LIVES - 1);
});

test("フェイントの構えに反応して手を出すと釣られてライフが減る", () => {
  const world = new ShinaiClashWorld();
  const cue = advanceUntilCueActive(world);
  cue.isFeint = true;

  const hits: string[] = [];
  world.onPlayerHit = (event) => hits.push(event.reason);

  const result = world.attemptParry(cue.zone);

  assert.equal(result, "baited");
  assert.equal(hits.length, 1);
  assert.equal(hits[0], "baited");
  assert.equal(world.lives, START_LIVES - 1);
  assert.equal(world.combo, 0);
});

test("フェイントの構えに何もせず時間切れになると見切り成功で得点が入る", () => {
  const world = new ShinaiClashWorld();
  const cue = advanceUntilCueActive(world);
  cue.isFeint = true;

  const events: number[] = [];
  world.onFeintEvaded = (event) => events.push(event.points);

  for (let i = 0; i < 300 && world.phase === "cue"; i++) world.step(FRAME);

  assert.equal(events.length, 1, "見切り成功イベントが発火する");
  assert.ok(events[0] > 0);
  assert.equal(world.score, events[0]);
  assert.equal(world.combo, 1);
  assert.equal(world.lives, START_LIVES, "見切り成功時はライフが減らない");
});

test("構えが出ていない(recovery中)にパリィしても何も起こらない", () => {
  const world = new ShinaiClashWorld();
  assert.equal(world.phase, "recovery");

  const result = world.attemptParry("men");

  assert.equal(result, "invalid");
  assert.equal(world.score, 0);
  assert.equal(world.lives, START_LIVES);
});

test("序盤(successCount が少ない間)はフェイントが出ない", () => {
  const world = new ShinaiClashWorld();

  for (let success = 0; success < FEINT_UNLOCK_AFTER_SUCCESSES; success++) {
    const cue = advanceUntilCueActive(world);
    assert.equal(cue.isFeint, false, "序盤の構えは必ず本物");
    cue.isFeint = false;
    const result = world.attemptParry(cue.zone);
    assert.equal(result, "parried");
  }
});

test("ライフが尽きるとゲームオーバーになり、以降の入力を無視する", () => {
  const world = new ShinaiClashWorld();

  for (let i = 0; i < START_LIVES; i++) {
    const cue = advanceUntilCueActive(world);
    cue.isFeint = false;
    const wrongZone = cue.zone === "men" ? "kote" : "men";
    world.attemptParry(wrongZone);
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true);
  assert.equal(world.cue, null);

  const scoreBefore = world.score;
  world.step(FRAME);
  const result = world.attemptParry("men");

  assert.equal(result, "invalid");
  assert.equal(world.score, scoreBefore);
  assert.equal(world.lives, 0, "ライフはマイナスにならない");
});

test("レベルは successCount に応じて上がる", () => {
  const world = new ShinaiClashWorld();
  assert.equal(world.level, 1);

  world.successCount = 5;
  assert.equal(world.level, 2);

  world.successCount = 12;
  assert.equal(world.level, 3);
});

test("ゲームオーバー後に reset() すると最初から遊べる", () => {
  const world = new ShinaiClashWorld();
  for (let i = 0; i < START_LIVES; i++) {
    const cue = advanceUntilCueActive(world);
    cue.isFeint = false;
    const wrongZone = cue.zone === "men" ? "kote" : "men";
    world.attemptParry(wrongZone);
  }
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.successCount, 0);
  assert.equal(world.phase, "recovery");
  assert.equal(world.cue, null);
});
