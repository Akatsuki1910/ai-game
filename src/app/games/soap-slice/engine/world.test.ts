import assert from "node:assert/strict";
import { test } from "node:test";
import { type Polygon, polygonCentroid, type Vec2 } from "./geometry.ts";
import { SoapSliceWorld, START_LIVES, targetPieceCountForRound } from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function boundingBox(polygon: Polygon) {
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** ピースのバウンディングボックスを縦に横切る直線の両端点を作る。xRatio=0.5で等分。 */
function verticalLineAt(polygon: Polygon, xRatio: number): [Vec2, Vec2] {
  const box = boundingBox(polygon);
  const x = box.minX + (box.maxX - box.minX) * xRatio;
  return [
    { x, y: box.minY - 20 },
    { x, y: box.maxY + 20 },
  ];
}

function assertFinite(world: SoapSliceWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
  for (const piece of world.pieces) {
    for (const p of piece.polygon) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${label}: ピース頂点`);
    }
  }
}

/** 現在の最初のラウンドを、制限時間切れになるまで時間だけ進める。 */
function runOutTheClock(world: SoapSliceWorld): void {
  const limit = world.timeLimit;
  let elapsed = 0;
  while (elapsed < limit + FRAME && !world.isOver) {
    world.step(FRAME);
    elapsed += FRAME;
  }
}

test("起動直後は1枚の石鹸と初期ラウンドが揃っている", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);

  assert.equal(world.pieces.length, 1);
  assert.equal(world.round, 1);
  assert.equal(world.targetPieceCount, 2);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.timeRemaining > 0);
});

test("ピースの内側だけを掴める（当たり判定）", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  const piece = world.pieces[0];
  const centroid = polygonCentroid(piece.polygon);

  assert.equal(world.findPieceAt(centroid.x, centroid.y)?.id, piece.id);
  assert.equal(world.findPieceAt(-9999, -9999), undefined);
});

test("中央を縦に切ると2枚に分かれて成功し、次のラウンドへ進む", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  const piece = world.pieces[0];
  const settled: string[] = [];
  world.onRoundSettled = (event) => settled.push(event.outcome);

  const [from, to] = verticalLineAt(piece.polygon, 0.5);
  const outcome = world.cutPiece(piece.id, from, to);

  assert.equal(outcome.accepted, true);
  assert.deepEqual(settled, ["success"]);
  assert.equal(world.round, 2, "成功すると次のラウンドに進む");
  assert.equal(world.pieces.length, 1, "次のラウンドは新しい1枚から始まる");
  assert.ok(world.score > 0, "得点が入っている");
  assertFinite(world, "成功後");
});

test("端に寄りすぎた薄すぎるカットは拒否され、盤面が変わらない", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  const piece = world.pieces[0];
  const [from, to] = verticalLineAt(piece.polygon, 0.02);

  const outcome = world.cutPiece(piece.id, from, to);

  assert.equal(outcome.accepted, false);
  assert.equal(outcome.reason, "tooSmall");
  assert.equal(world.pieces.length, 1, "拒否されたカットでは枚数が変わらない");
});

test("ピースを横切らない直線では何も起きない", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  const piece = world.pieces[0];
  const box = boundingBox(piece.polygon);
  const outsideX = box.minX - 50;

  const outcome = world.cutPiece(
    piece.id,
    { x: outsideX, y: box.minY },
    { x: outsideX, y: box.maxY },
  );

  assert.equal(outcome.accepted, false);
  assert.equal(outcome.reason, "lineDoesNotCross");
  assert.equal(world.pieces.length, 1);
});

test("存在しないピースIDを指定しても壊れない", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  const outcome = world.cutPiece(999999, { x: 0, y: 0 }, { x: 10, y: 10 });
  assert.equal(outcome.accepted, false);
  assert.equal(outcome.reason, "pieceNotFound");
});

test("制限時間内に切り終えないとタイムアップでライフが減り、同じラウンドをやり直せる", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  const settled: string[] = [];
  world.onRoundSettled = (event) => settled.push(event.outcome);
  const roundBefore = world.round;
  const livesBefore = world.lives;

  runOutTheClock(world);

  assert.deepEqual(settled, ["timeout"]);
  assert.equal(world.lives, livesBefore - 1);
  assert.equal(world.round, roundBefore, "タイムアップではラウンドは進まない");
  assert.equal(world.pieces.length, 1, "新しい1枚からやり直せる");
  assert.ok(world.timeRemaining > 0, "やり直しのラウンドの時間が再セットされる");
  assertFinite(world, "タイムアップ後");
});

test("ライフが尽きるとゲームオーバーになり、操作を受け付けなくなる", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);
  for (let i = 0; i < START_LIVES; i++) runOutTheClock(world);

  assert.equal(world.isOver, true);
  assert.equal(world.lives, 0);

  const piecesBefore = world.pieces;
  world.step(FRAME);
  assert.equal(world.pieces, piecesBefore, "ゲームオーバー後は盤面が変わらない");

  const piece = world.pieces[0];
  const [from, to] = verticalLineAt(piece.polygon, 0.5);
  const outcome = world.cutPiece(piece.id, from, to);
  assert.equal(outcome.accepted, false);
  assert.equal(outcome.reason, "gameOver");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.round, 1);
  assert.equal(world.score, 0);
  assert.equal(world.pieces.length, 1);
});

test("ラウンドが進むと目標枚数が増える", () => {
  assert.equal(targetPieceCountForRound(1), 2);
  assert.equal(targetPieceCountForRound(2), 3);
  assert.equal(targetPieceCountForRound(5), 6);
  assert.equal(targetPieceCountForRound(20), 6, "目標枚数には上限がある");
});

test("画面サイズが変わっても複数ピースが画面内に収まる", () => {
  const world = new SoapSliceWorld(WIDTH, HEIGHT);

  // ラウンド1(目標2枚)をクリアしてラウンド2(目標3枚)へ進める
  const first = world.pieces[0];
  const [f1, t1] = verticalLineAt(first.polygon, 0.5);
  world.cutPiece(first.id, f1, t1);
  assert.equal(world.round, 2);
  assert.equal(world.targetPieceCount, 3);

  // ラウンド2で1回切って、目標未満(2枚)のまま複数ピースの状態を作る
  const second = world.pieces[0];
  const [f2, t2] = verticalLineAt(second.polygon, 0.5);
  world.cutPiece(second.id, f2, t2);
  assert.equal(world.pieces.length, 2, "まだ目標枚数に届いていない");

  world.resize(375, 720);
  for (const piece of world.pieces) {
    for (const p of piece.polygon) {
      assert.ok(p.x >= -1 && p.x <= 376, "ピースが画面内(x)に収まる");
      assert.ok(p.y >= -1 && p.y <= 721, "ピースが画面内(y)に収まる");
    }
  }
  assertFinite(world, "リサイズ後");
});
