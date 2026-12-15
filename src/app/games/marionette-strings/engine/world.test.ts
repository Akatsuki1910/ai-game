import assert from "node:assert/strict";
import { test } from "node:test";
import type { KnotEdge } from "./world.ts";
import { BASE_ROUND_SECONDS, INITIAL_NODE_COUNT, LIVES_START, MarionetteWorld } from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function assertFinite(world: MarionetteWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
  assert.ok(Number.isFinite(world.lives), `${label}: lives`);
  for (const node of world.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), `${label}: node position`);
  }
}

/** 糸(辺)を実際にほどいたのと同じ状態を作る: 交差のない基準配置へノードを戻す。 */
function resolveToReferenceLayout(world: MarionetteWorld): void {
  for (const reference of world.referenceLayout) {
    world.setNodePosition(reference.id, reference.x, reference.y);
  }
}

/** 端点を一切共有しない辺のペアを1組探す（確実に交差を作るための下準備）。 */
function findDisjointEdgePair(edges: readonly KnotEdge[]): readonly [KnotEdge, KnotEdge] {
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const edgeA = edges[i];
      const edgeB = edges[j];
      if (
        edgeA.a !== edgeB.a &&
        edgeA.a !== edgeB.b &&
        edgeA.b !== edgeB.a &&
        edgeA.b !== edgeB.b
      ) {
        return [edgeA, edgeB] as const;
      }
    }
  }
  throw new Error("端点を共有しない辺のペアが見つからない");
}

/** 2本の辺をわざとX字に重ねて、確実に crossingCount > 0 の状態を作る。 */
function forceAtLeastOneCrossing(world: MarionetteWorld): void {
  const [edgeA, edgeB] = findDisjointEdgePair(world.edges);
  world.setNodePosition(edgeA.a, 100, 100);
  world.setNodePosition(edgeA.b, 300, 300);
  world.setNodePosition(edgeB.a, 300, 100);
  world.setNodePosition(edgeB.b, 100, 300);
}

test("起動直後にノードと糸が揃っている", () => {
  const world = new MarionetteWorld(WIDTH, HEIGHT);

  assert.equal(world.nodes.length, INITIAL_NODE_COUNT);
  assert.equal(world.edges.length, 3 + 3 * (INITIAL_NODE_COUNT - 3));
  assert.equal(world.round, 1);
  assert.equal(world.lives, LIVES_START);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.timeRemaining, BASE_ROUND_SECONDS);
  assert.ok(world.crossingCount >= 0);
});

test("ノードを掴んで動かせる / 画面外にはみ出さない", () => {
  const world = new MarionetteWorld(WIDTH, HEIGHT);
  const node = world.nodes[0];

  assert.equal(world.findNodeAt(node.x, node.y)?.id, node.id);
  assert.equal(world.findNodeAt(node.x + 500, node.y + 500), undefined);

  world.setNodePosition(node.id, 400, 300);
  assert.equal(node.x, 400);
  assert.equal(node.y, 300);

  world.setNodePosition(node.id, -9999, 9999);
  assert.ok(node.x >= 0 && node.x <= WIDTH);
  assert.ok(node.y >= 0 && node.y <= HEIGHT);
});

test("交差をすべて解くとラウンドがクリアされ、スコアが増えて次のラウンドに進む", () => {
  const world = new MarionetteWorld(WIDTH, HEIGHT);
  let clearedEvents = 0;
  world.onRoundCleared = () => {
    clearedEvents += 1;
  };

  resolveToReferenceLayout(world);
  world.step(FRAME);

  assert.equal(clearedEvents, 1, "ラウンドクリアのイベントが1回発火する");
  assert.equal(world.round, 2);
  assert.ok(world.score > 0, "クリアボーナスが加算される");
  assert.equal(world.lives, LIVES_START, "クリアではライフは減らない");
  assert.equal(world.isOver, false);
  assert.equal(world.nodes.length, INITIAL_NODE_COUNT + 1, "次のラウンドはノードが1つ増える");
  assertFinite(world, "クリア後");
});

test("制限時間切れでライフが1つ減り、まだ遊び続けられる", () => {
  const world = new MarionetteWorld(WIDTH, HEIGHT);
  forceAtLeastOneCrossing(world);
  assert.ok(world.crossingCount > 0, "前準備: 強制的に交差させた状態になっている");

  let totalElapsed = 0;
  while (totalElapsed < BASE_ROUND_SECONDS + 1 && world.lives === LIVES_START) {
    world.step(0.1);
    totalElapsed += 0.1;
  }

  assert.equal(world.lives, LIVES_START - 1, "時間切れでライフが1つ減る");
  assert.equal(world.isOver, false, "ライフが残っていればゲームオーバーにならない");
  assert.ok(world.timeRemaining > 0, "新しいラウンドの制限時間が設定される");
  assertFinite(world, "ライフ消費後");
});

test("最後のライフを失うとゲームオーバーになり、時間はマイナスにならない", () => {
  const world = new MarionetteWorld(WIDTH, HEIGHT);
  world.lives = 1;
  forceAtLeastOneCrossing(world);

  let totalElapsed = 0;
  while (totalElapsed < BASE_ROUND_SECONDS + 1 && !world.isOver) {
    world.step(0.1);
    totalElapsed += 0.1;
  }

  assert.equal(world.isOver, true, "最後のライフを失うとゲームオーバーになる");
  assert.equal(world.lives, 0);
  assert.ok(world.timeRemaining >= 0, "残り時間がマイナスにならない");

  // ゲームオーバー後に進めても状態が壊れない
  world.step(FRAME);
  assertFinite(world, "ゲームオーバー後");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.round, 1);
  assert.equal(world.lives, LIVES_START);
  assert.equal(world.score, 0);
});

test("画面サイズが変わっても盤面は画面内に収まり、解けた配置は解けたままになる", () => {
  const world = new MarionetteWorld(WIDTH, HEIGHT);

  // PC横長 → スマホ縦長
  world.resize(375, 720);
  for (const node of world.nodes) {
    assert.ok(node.x >= -1 && node.x <= 376, "ノードが画面内");
    assert.ok(node.y >= -1 && node.y <= 721, "ノードが画面内");
  }

  let clearedEvents = 0;
  world.onRoundCleared = () => {
    clearedEvents += 1;
  };
  resolveToReferenceLayout(world);
  world.step(FRAME);

  assert.equal(
    clearedEvents,
    1,
    "リサイズ後も基準配置に戻せば解ける（アフィン変換で交差構造は保たれる）",
  );
});
