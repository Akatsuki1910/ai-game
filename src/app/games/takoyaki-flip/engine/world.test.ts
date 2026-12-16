import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type BurnEvent,
  type FlipResult,
  GOOD_WINDOW,
  HOLE_COUNT,
  INITIAL_ACTIVE_HOLES,
  REQUIRED_FLIPS,
  START_LIFE,
  TakoyakiFlipWorld,
  UNLOCK_EVERY_COMPLETIONS,
} from "./world.ts";

const WIDTH = 640;
const HEIGHT = 480;
const GOOD_DONENESS = (GOOD_WINDOW[0] + GOOD_WINDOW[1]) / 2;

function activeHoles(world: TakoyakiFlipWorld) {
  return world.holes.filter((hole) => hole.isActive);
}

/** 窓の範囲内まで焼け具合を進めてから返す。1回分の良い返し。 */
function flipGoodOnce(world: TakoyakiFlipWorld, holeId: number): FlipResult | null {
  const hole = world.holes.find((h) => h.id === holeId);
  assert.ok(hole, "対象の穴が存在する");
  if (!hole) return null;
  hole.doneness = GOOD_DONENESS;
  return world.flipAt(hole.x, hole.y);
}

/** 1個の穴を REQUIRED_FLIPS 回ちょうどよく返して完成させる。 */
function completeOneHole(world: TakoyakiFlipWorld, holeId: number): FlipResult | null {
  let last: FlipResult | null = null;
  for (let i = 0; i < REQUIRED_FLIPS; i++) {
    last = flipGoodOnce(world, holeId);
  }
  return last;
}

function assertFinite(world: TakoyakiFlipWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.life), `${label}: life`);
  for (const hole of world.holes) {
    assert.ok(Number.isFinite(hole.x) && Number.isFinite(hole.y), `${label}: 穴の座標`);
    assert.ok(Number.isFinite(hole.doneness), `${label}: 焼け具合`);
  }
}

test("起動直後に3x3の穴が並び、一部だけが解禁されている", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);

  assert.equal(world.holes.length, HOLE_COUNT);
  assert.equal(activeHoles(world).length, INITIAL_ACTIVE_HOLES);
  assert.equal(world.score, 0);
  assert.equal(world.life, START_LIFE);
  assert.equal(world.isOver, false);
  for (const hole of world.holes) {
    assert.equal(hole.doneness, 0);
    assert.equal(hole.flips, 0);
  }
});

test("未解禁の穴は当たり判定がなく、解禁済みの穴だけ返せる", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);
  const lockedHole = world.holes.find((hole) => !hole.isActive);
  assert.ok(lockedHole, "未解禁の穴が存在する");
  if (!lockedHole) return;

  assert.equal(world.flipAt(lockedHole.x, lockedHole.y), null, "未解禁の穴には当たらない");

  const activeHole = activeHoles(world)[0];
  activeHole.doneness = GOOD_DONENESS;
  const result = world.flipAt(activeHole.x, activeHole.y);
  assert.ok(result, "解禁済みの穴は返せる");
});

test("早すぎる返しは空振りになり、状態が変わらない", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);
  const hole = activeHoles(world)[0];
  hole.doneness = GOOD_WINDOW[0] - 0.1;

  const result = world.flipAt(hole.x, hole.y);
  assert.equal(result?.outcome, "early");
  assert.equal(hole.flips, 0, "早すぎた返しはカウントされない");
  assert.equal(world.score, 0, "早すぎた返しは得点にならない");
});

test("窓の中で返すたびにflipsが増え、既定回数で完成してスコアが入る", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);
  const hole = activeHoles(world)[0];

  for (let i = 1; i < REQUIRED_FLIPS; i++) {
    const result = flipGoodOnce(world, hole.id);
    assert.equal(result?.outcome, "flipped");
    assert.equal(hole.flips, i);
    assert.equal(hole.doneness, 0, "返したあとは焼け具合がリセットされる");
  }

  const finalResult = flipGoodOnce(world, hole.id);
  assert.equal(finalResult?.outcome, "completed");
  assert.equal(hole.flips, 0, "完成すると次の球のためにリセットされる");
  assert.ok(world.score > 0, "完成すると得点が入る");
  assert.equal(world.completedCount, 1);
});

test("焼きすぎて1.0に達すると自動で焦げ、ライフが減って穴がリセットされる", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);
  const [hole, ...others] = activeHoles(world);
  flipGoodOnce(world, hole.id); // flips=1 の状態から焦がして、リセットされることも確認する
  // 他にも解禁済みの穴があると同じ step() で一緒に焦げてライフが複数減り、
  // 「1回焦げたらライフが1減る」という検証が崩れるため、対象以外は無効化しておく。
  for (const other of others) other.isActive = false;

  const burned: BurnEvent[] = [];
  world.onBurned = (event) => burned.push(event);

  world.step(100); // 焼け具合は0〜1でクランプされるので、大きなdeltaで確実に1.0へ到達させる

  assert.equal(burned.length, 1, "焦げたイベントがちょうど1回発火する");
  assert.equal(world.life, START_LIFE - 1);
  assert.equal(hole.doneness, 0, "焦げた穴はリセットされる");
  assert.equal(hole.flips, 0, "焦げた穴の返した回数もリセットされる");
  assertFinite(world, "焦げた直後");
});

test("ライフが尽きるとゲームオーバーになり、以降は進行も操作も受け付けない", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);

  for (let i = 0; i < START_LIFE && !world.isOver; i++) {
    world.step(100);
  }

  assert.equal(world.isOver, true);
  assert.equal(world.life, 0);

  const hole = activeHoles(world)[0];
  const doneBefore = hole.doneness;
  world.step(1);
  assert.equal(hole.doneness, doneBefore, "ゲームオーバー後は焼け具合が進まない");

  hole.doneness = GOOD_DONENESS;
  assert.equal(world.flipAt(hole.x, hole.y), null, "ゲームオーバー後は返せない");
});

test("reset()で最初の状態に戻る", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);
  const hole = activeHoles(world)[0];
  completeOneHole(world, hole.id);
  assert.ok(world.score > 0);

  world.reset();

  assert.equal(world.score, 0);
  assert.equal(world.life, START_LIFE);
  assert.equal(world.completedCount, 0);
  assert.equal(world.isOver, false);
  assert.equal(activeHoles(world).length, INITIAL_ACTIVE_HOLES);
  assert.ok(world.holes.every((h) => h.doneness === 0 && h.flips === 0));
});

test("完成を重ねると追加の穴が解禁される", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);
  assert.equal(activeHoles(world).length, INITIAL_ACTIVE_HOLES);

  for (let i = 0; i < UNLOCK_EVERY_COMPLETIONS; i++) {
    const hole = activeHoles(world)[0];
    completeOneHole(world, hole.id);
  }

  assert.equal(
    activeHoles(world).length,
    INITIAL_ACTIVE_HOLES + 1,
    "規定回数の完成ごとに穴が1つ解禁される",
  );
});

test("画面サイズが変わっても穴は画面内に収まる", () => {
  const world = new TakoyakiFlipWorld(WIDTH, HEIGHT);

  world.resize(375, 720);
  for (const hole of world.holes) {
    assert.ok(hole.x >= 0 && hole.x <= 375, "穴が画面内(x)");
    assert.ok(hole.y >= 0 && hole.y <= 720, "穴が画面内(y)");
  }

  for (let i = 0; i < 60; i++) world.step(1 / 60);
  assertFinite(world, "リサイズ後");
});
