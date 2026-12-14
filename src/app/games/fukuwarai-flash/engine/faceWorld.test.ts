import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blindSeconds,
  FaceWorld,
  jitterFraction,
  LIVES_START,
  PART_IDS,
  PASS_THRESHOLD_SCORE,
  previewSeconds,
  scoreFromDistance,
  toleranceFraction,
} from "./faceWorld.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function assertFinite(world: FaceWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
  for (const part of world.parts) {
    assert.ok(Number.isFinite(part.x) && Number.isFinite(part.y), `${label}: part position`);
  }
  for (const id of PART_IDS) {
    const target = world.targets[id];
    assert.ok(Number.isFinite(target.x) && Number.isFinite(target.y), `${label}: target position`);
  }
}

/** タイムアウトでフェーズを1つだけ進める（固定時間の sleep の代わりに time を使い切る）。 */
function forceTimeout(world: FaceWorld): void {
  const phaseBefore = world.phase;
  for (let i = 0; i < 100_000 && world.phase === phaseBefore; i++) world.step(1);
}

/** 現在のパーツを全て正解位置にぴったり合わせる。 */
function placeAllPartsOnTarget(world: FaceWorld): void {
  for (const id of PART_IDS) {
    const target = world.targets[id];
    world.setPartPosition(id, target.x, target.y);
  }
}

test("起動直後はプレビューフェーズで、全パーツが正解位置に揃っている", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);

  assert.equal(world.phase, "preview");
  assert.equal(world.round, 1);
  assert.equal(world.lives, LIVES_START);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.timeRemaining, previewSeconds(1));
  assert.equal(world.parts.length, PART_IDS.length);

  for (const id of PART_IDS) {
    const part = world.parts.find((p) => p.id === id);
    const target = world.targets[id];
    assert.ok(part);
    assert.equal(part?.x, target.x);
    assert.equal(part?.y, target.y);
  }
  assertFinite(world, "起動直後");
});

test("プレビュー時間が尽きるとblindフェーズに移り、パーツはトレイへ散る", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  forceTimeout(world);

  assert.equal(world.phase, "blind");
  assert.equal(world.timeRemaining, blindSeconds(1));
  for (const id of PART_IDS) {
    const part = world.parts.find((p) => p.id === id);
    const target = world.targets[id];
    assert.ok(part);
    // トレイはお題の位置とは別の場所（画面下部）にある
    assert.notEqual(part?.y, target.y);
  }
  assertFinite(world, "blind移行直後");
});

test("プレビュー中・結果表示中はパーツを掴めず、blind中だけ掴んで動かせる", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  const part = world.parts[0];

  assert.equal(world.findPartAt(part.x, part.y, 40), undefined, "プレビュー中は掴めない");
  world.setPartPosition(part.id, 10, 10);
  assert.notEqual(part.x, 10, "プレビュー中は動かせない");

  forceTimeout(world); // -> blind
  const blindPart = world.parts.find((p) => p.id === part.id);
  assert.ok(blindPart);
  if (!blindPart) return;
  assert.equal(world.findPartAt(blindPart.x, blindPart.y, 40)?.id, blindPart.id);
  world.setPartPosition(blindPart.id, 123, 77);
  assert.equal(blindPart.x, 123);
  assert.equal(blindPart.y, 77);

  // 画面外には出ない
  world.setPartPosition(blindPart.id, -9999, 9999);
  assert.ok(blindPart.x >= 0 && blindPart.x <= WIDTH);
  assert.ok(blindPart.y >= 0 && blindPart.y <= HEIGHT);
});

test("全パーツを正解位置に合わせて決定すると合格し、コンボと得点が増える", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  forceTimeout(world); // -> blind
  placeAllPartsOnTarget(world);

  const decided = world.decide();
  assert.equal(decided, true);
  assert.equal(world.phase, "reveal");
  assert.ok(world.lastResult);
  assert.equal(world.lastResult?.passed, true);
  assert.equal(world.lastResult?.averageScore, 100);
  assert.equal(world.lives, LIVES_START, "合格してもライフは減らない");
  assert.equal(world.combo, 1);
  assert.ok(world.score > 0, "得点が加算される");
  for (const p of world.lastResult?.perPart ?? []) {
    assert.equal(p.distance, 0);
    assert.equal(p.score, 100);
  }
});

test("blindフェーズ以外ではdecide/advanceは何もせずfalseを返す", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  assert.equal(world.decide(), false, "プレビュー中はdecideできない");
  assert.equal(world.advance(), false, "プレビュー中はadvanceできない");

  forceTimeout(world); // -> blind
  assert.equal(world.advance(), false, "blind中はadvanceできない");
  placeAllPartsOnTarget(world);
  world.decide(); // -> reveal
  assert.equal(world.decide(), false, "reveal中はdecideできない");
});

test("大きく外した位置で決定すると不合格になりライフが減り、コンボが崩れる", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  forceTimeout(world); // -> blind

  for (const id of PART_IDS) world.setPartPosition(id, 2, 2);
  world.decide();

  assert.equal(world.lastResult?.passed, false);
  assert.equal(world.lives, LIVES_START - 1);
  assert.equal(world.combo, 0);
});

test("resultの決定からタイムアウトすると次のラウンドへ進み、難易度が変わる", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  forceTimeout(world); // -> blind
  placeAllPartsOnTarget(world);
  world.decide(); // -> reveal

  const targetsRound1 = { ...world.targets };
  forceTimeout(world); // reveal timeout -> next round (preview)

  assert.equal(world.phase, "preview");
  assert.equal(world.round, 2);
  assert.equal(world.timeRemaining, previewSeconds(2));
  assert.ok(previewSeconds(2) < previewSeconds(1), "ラウンドが進むとプレビューは短くなる");
  assert.ok(blindSeconds(2) < blindSeconds(1), "ラウンドが進むと猶予時間は短くなる");
  assert.ok(toleranceFraction(2) < toleranceFraction(1), "ラウンドが進むと許容範囲は狭くなる");
  assert.ok(jitterFraction(2) > jitterFraction(1), "ラウンドが進むとお題のブレは大きくなる");

  let changed = false;
  for (const id of PART_IDS) {
    if (
      Math.abs(world.targets[id].x - targetsRound1[id].x) > 0.01 ||
      Math.abs(world.targets[id].y - targetsRound1[id].y) > 0.01
    ) {
      changed = true;
    }
  }
  assert.ok(changed, "ラウンドが変わるとお題の配置も変わる");
});

test("advance()を呼ぶとreveal表示をタイムアウトを待たず早送りできる", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  forceTimeout(world);
  placeAllPartsOnTarget(world);
  world.decide();
  assert.equal(world.phase, "reveal");

  const advanced = world.advance();
  assert.equal(advanced, true);
  assert.equal(world.phase, "preview");
  assert.equal(world.round, 2);
});

test("ライフが尽きるとゲームオーバーになり、進めても壊れない", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);

  for (let i = 0; i < LIVES_START && !world.isOver; i++) {
    forceTimeout(world); // -> blind
    for (const id of PART_IDS) world.setPartPosition(id, 2, 2);
    world.decide(); // -> reveal (不合格)
    assert.equal(world.lastResult?.passed, false);
    world.advance(); // -> 次のラウンド or over
  }

  assert.equal(world.isOver, true);
  assert.equal(world.lives, 0);

  world.step(FRAME);
  assertFinite(world, "ゲームオーバー後");
  assert.equal(world.phase, "over", "ゲームオーバー後はフェーズが変わらない");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.lives, LIVES_START);
  assert.equal(world.round, 1);
  assert.equal(world.score, 0);
});

test("画面サイズが変わってもパーツ・お題は画面内に収まる", () => {
  const world = new FaceWorld(WIDTH, HEIGHT);
  forceTimeout(world); // -> blind (トレイ配置を確認するため)

  world.resize(375, 720);
  for (const part of world.parts) {
    assert.ok(part.x >= 0 && part.x <= 375, "パーツが画面内");
    assert.ok(part.y >= 0 && part.y <= 720, "パーツが画面内");
  }
  for (const id of PART_IDS) {
    const target = world.targets[id];
    assert.ok(target.x >= -1 && target.x <= 376, "お題が概ね画面内");
    assert.ok(target.y >= -1 && target.y <= 721, "お題が概ね画面内");
  }

  world.resize(780, 390);
  assertFinite(world, "リサイズ後");
});

test("scoreFromDistanceは距離0で100点、許容範囲以上で0点になる", () => {
  assert.equal(scoreFromDistance(0, 100), 100);
  assert.equal(scoreFromDistance(100, 100), 0);
  assert.equal(scoreFromDistance(200, 100), 0);
  assert.equal(scoreFromDistance(50, 100), 50);
  assert.ok(PASS_THRESHOLD_SCORE > 0 && PASS_THRESHOLD_SCORE < 100);
});
