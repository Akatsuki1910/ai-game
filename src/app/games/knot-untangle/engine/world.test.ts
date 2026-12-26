import assert from "node:assert/strict";
import { test } from "node:test";
import { KnotUntangleWorld, NODE_MARGIN, START_LIVES } from "./world.ts";

const FRAME = 1 / 60;

function assertFinite(world: KnotUntangleWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.lives), `${label}: lives`);
  assert.ok(Number.isFinite(world.crossingCount), `${label}: crossingCount`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
}

/** ノードをサイクル順(id昇順)の正円っぽい配置に戻し、交差ゼロの解を再現する。 */
function solveByCircleOrder(world: KnotUntangleWorld): void {
  const n = world.nodes.length;
  const radius = (1 - NODE_MARGIN * 2) / 2;
  const center = 0.5;
  for (const node of world.nodes) {
    const angle = (node.id / n) * Math.PI * 2;
    node.x = center + Math.cos(angle) * radius;
    node.y = center + Math.sin(angle) * radius;
  }
}

test("初期状態: ラウンド1・スコア0・ライフ3・交差が1つ以上ある状態で始まる", () => {
  const world = new KnotUntangleWorld();

  assert.equal(world.round, 1);
  assert.equal(world.score, 0);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.isOver, false);
  assert.ok(world.nodes.length >= 5, "ノードが複数ある");
  assert.ok(world.edges.length >= world.nodes.length, "辺がサイクル分以上ある");
  assert.ok(world.crossingCount > 0, "初期状態は交差がある(そのままでは解けていない)");
  assert.equal(world.isSolved, false);
});

test("円環順に並べ直すと必ず交差ゼロにでき、サイクル生成が平面的であることを保証する", () => {
  for (let trial = 0; trial < 20; trial++) {
    const world = new KnotUntangleWorld();
    solveByCircleOrder(world);
    assert.equal(world.crossingCount, 0, `試行${trial}: 円環順配置で交差が解消する`);
  }
});

test("pickNode: ノードの近くの座標を渡すとそのノードIDが返り、遠い座標ではnullが返る", () => {
  const world = new KnotUntangleWorld();
  const target = world.nodes[0];
  if (!target) throw new Error("ノードが存在しない");

  assert.equal(world.pickNode(target.x, target.y), target.id, "ノードちょうどの位置で拾える");
  assert.equal(world.pickNode(-10, -10), null, "画面外の座標ではどのノードも拾えない");
});

test("ドラッグ中でないノードはdragToで動かない", () => {
  const world = new KnotUntangleWorld();
  const target = world.nodes[0];
  if (!target) throw new Error("ノードが存在しない");
  const before = { x: target.x, y: target.y };

  world.dragTo(0.5, 0.5);

  assert.deepEqual({ x: target.x, y: target.y }, before, "ドラッグ開始前は座標が変化しない");
});

test("beginDrag→dragTo→endDragでノードを動かし、クランプ範囲内に収まる", () => {
  const world = new KnotUntangleWorld();
  const target = world.nodes[0];
  if (!target) throw new Error("ノードが存在しない");

  world.beginDrag(target.id);
  world.dragTo(-5, 5);
  assert.ok(target.x >= NODE_MARGIN && target.x <= 1 - NODE_MARGIN, "x座標がクランプされる");
  assert.ok(target.y >= NODE_MARGIN && target.y <= 1 - NODE_MARGIN, "y座標がクランプされる");

  world.endDrag();
  const afterEnd = { x: target.x, y: target.y };
  world.dragTo(0.5, 0.5);
  assert.deepEqual({ x: target.x, y: target.y }, afterEnd, "endDrag後はdragToを呼んでも動かない");
});

test("存在しないノードIDでbeginDragしても何も起きない", () => {
  const world = new KnotUntangleWorld();
  world.beginDrag(-999);
  assert.equal(world.draggingNodeId, null, "不正なIDはドラッグ対象にならない");
});

test("すべての交差を解消するとラウンドクリアしてスコアが増え、次のラウンドの配置に替わる", () => {
  const world = new KnotUntangleWorld();
  const cleared: { round: number; score: number }[] = [];
  world.onRoundCleared = (event) => cleared.push(event);

  solveByCircleOrder(world);
  world.step(FRAME);

  assert.equal(cleared.length, 1, "ラウンドクリアイベントが1回発火する");
  assert.equal(world.round, 2, "ラウンドが進む");
  assert.ok(world.score > 0, "スコアが増える");
  assertFinite(world, "クリア直後");
});

test("制限時間が切れるとライフが減り、同じラウンドのまま新しい配置が出る", () => {
  const world = new KnotUntangleWorld();
  const failed: { round: number; livesRemaining: number }[] = [];
  world.onRoundFailed = (event) => failed.push(event);

  const roundBefore = world.round;
  const timeLimit = world.roundTimeLimit;
  const framesNeeded = Math.ceil(timeLimit / FRAME) + 2;
  for (let i = 0; i < framesNeeded; i++) {
    world.step(FRAME);
    assertFinite(world, `未解決で待機中 ${i} フレーム目`);
    if (failed.length > 0) break;
  }

  assert.equal(failed.length, 1, "ラウンド失敗イベントが1回発火する");
  assert.equal(world.lives, START_LIVES - 1, "ライフが1減る");
  assert.equal(world.round, roundBefore, "ラウンド数は変わらない(再出題)");
  assert.equal(world.isOver, false);
});

test("ライフが尽きるとゲームオーバーになり、以後の操作で状態が変わらない", () => {
  const world = new KnotUntangleWorld();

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

  const snapshot = {
    score: world.score,
    lives: world.lives,
    round: world.round,
    nodeCount: world.nodes.length,
  };
  world.beginDrag(world.nodes[0]?.id ?? 0);
  world.dragTo(0.5, 0.5);
  world.step(FRAME);

  assert.deepEqual(
    {
      score: world.score,
      lives: world.lives,
      round: world.round,
      nodeCount: world.nodes.length,
    },
    snapshot,
    "ゲームオーバー後は状態が凍結される",
  );
});

test("reset()で初期状態に戻り、また円環順で解ける", () => {
  const world = new KnotUntangleWorld();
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

  solveByCircleOrder(world);
  assert.equal(world.crossingCount, 0, "リセット後も円環順で解ける");
});
