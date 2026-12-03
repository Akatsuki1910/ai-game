import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COLS,
  CulvertWorld,
  cellAtPoint,
  computeGridLayout,
  ENTRY_COL,
  ENTRY_ROW,
  EXIT_COL,
  EXIT_ROW,
  getOpenDirectionKeys,
  openMask,
  ROWS,
} from "./world.ts";

const FRAME = 1 / 60;

function assertFinite(world: CulvertWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.reserve), `${label}: reserve`);
  assert.ok(Number.isFinite(world.elapsed), `${label}: elapsed`);
}

test("起動直後は入口から出口まで繋がっている", () => {
  const world = new CulvertWorld();
  assert.equal(world.isConnected, true, "最初は通水している");
  assert.equal(world.score, 0);
  assert.equal(world.reserve, 100);
  assert.equal(world.isOver, false);
  assert.equal(world.tiles.length, ROWS);
  assert.equal(world.tiles[0].length, COLS);
});

test("タップで継ぎ手が90度ずつ回転する", () => {
  const world = new CulvertWorld();
  const before = world.tiles[0][0].rotation;
  world.rotateTileAt(0, 0);
  assert.notEqual(world.tiles[0][0].rotation, before, "回転が変わる");
  world.rotateTileAt(0, 0);
  world.rotateTileAt(0, 0);
  world.rotateTileAt(0, 0);
  assert.equal(world.tiles[0][0].rotation, before, "4回回すと元に戻る");
});

test("範囲外を指定しても何も起きない", () => {
  const world = new CulvertWorld();
  const snapshot = JSON.stringify(world.tiles);
  world.rotateTileAt(-1, 0);
  world.rotateTileAt(0, COLS);
  world.rotateTileAt(ROWS, 0);
  assert.equal(JSON.stringify(world.tiles), snapshot, "盤面が変化しない");
});

test("入口の継ぎ手を回すと水路が切れ、水圧が減り始める", () => {
  const world = new CulvertWorld();
  world.rotateTileAt(ENTRY_ROW, ENTRY_COL);
  assert.equal(world.isConnected, false, "入口が西に開いていないと繋がらない");

  world.step(FRAME);
  assert.ok(world.reserve < 100, "詰まり中は水圧が減る");
  assertFinite(world, "詰まり中");
});

test("繋ぎ直すと水圧が回復し、スコアが増え続ける", () => {
  const world = new CulvertWorld();
  world.rotateTileAt(ENTRY_ROW, ENTRY_COL); // 切る
  for (let i = 0; i < 30; i++) world.step(FRAME);
  const drained = world.reserve;
  assert.ok(drained < 100);

  world.rotateTileAt(ENTRY_ROW, ENTRY_COL); // 元の90度に戻し、再接続
  assert.equal(world.isConnected, true, "もう一度回すと元の東西貫通に戻って繋がる");

  const scoreBefore = world.score;
  for (let i = 0; i < 60; i++) world.step(FRAME);
  assert.ok(world.score > scoreBefore, "通水中はスコアが増える");
  assert.ok(world.reserve > drained, "通水中は水圧が回復する");
  assertFinite(world, "再接続後");
});

test("水圧が尽きるとゲームオーバーになり、それ以上は進行しない", () => {
  const world = new CulvertWorld();
  world.rotateTileAt(ENTRY_ROW, ENTRY_COL); // 切ったままにする

  for (let i = 0; i < 1000 && !world.isOver; i++) {
    world.step(0.1);
    assertFinite(world, "ゲームオーバーまで");
  }

  assert.equal(world.isOver, true, "水圧0でゲームオーバー");
  assert.equal(world.reserve, 0);

  const scoreAtOver = world.score;
  world.step(FRAME);
  assert.equal(world.score, scoreAtOver, "ゲームオーバー後はスコアが動かない");
});

test("詰まりイベントが発生するとonClogが呼ばれ、盤面のどこかが回転する", () => {
  const world = new CulvertWorld();
  const clogged: Array<{ row: number; col: number }> = [];
  world.onClog = (cell) => clogged.push(cell);

  // 最初の詰まりインターバル(3.5秒)を確実に越える
  for (let i = 0; i < 300; i++) world.step(0.02);

  assert.ok(clogged.length > 0, "詰まりが発生する");
  for (const cell of clogged) {
    assert.ok(cell.row >= 0 && cell.row < ROWS);
    assert.ok(cell.col >= 0 && cell.col < COLS);
  }
});

test("リセットで最初の状態に戻る", () => {
  const world = new CulvertWorld();
  world.rotateTileAt(ENTRY_ROW, ENTRY_COL);
  for (let i = 0; i < 400; i++) world.step(0.1);

  world.reset();
  assert.equal(world.score, 0);
  assert.equal(world.reserve, 100);
  assert.equal(world.isOver, false);
  assert.equal(world.isConnected, true);
  assert.equal(world.lastCloggedCell, null);
});

test("開口方向の計算: straightは回転で南北⇔東西が切り替わる", () => {
  assert.deepEqual(getOpenDirectionKeys({ shape: "straight", rotation: 0 }).sort(), ["N", "S"]);
  assert.deepEqual(getOpenDirectionKeys({ shape: "straight", rotation: 90 }).sort(), ["E", "W"]);
  assert.deepEqual(getOpenDirectionKeys({ shape: "straight", rotation: 180 }).sort(), ["N", "S"]);
});

test("開口方向の計算: elbowは90度ごとに1方向ずつ進む", () => {
  assert.deepEqual(getOpenDirectionKeys({ shape: "elbow", rotation: 0 }).sort(), ["E", "N"]);
  assert.deepEqual(getOpenDirectionKeys({ shape: "elbow", rotation: 90 }).sort(), ["E", "S"]);
  assert.deepEqual(getOpenDirectionKeys({ shape: "elbow", rotation: 180 }).sort(), ["S", "W"]);
  assert.deepEqual(getOpenDirectionKeys({ shape: "elbow", rotation: 270 }).sort(), ["N", "W"]);
});

test("openMaskはビットマスクとして一貫している", () => {
  const straightNS = openMask({ shape: "straight", rotation: 0 });
  const straightEW = openMask({ shape: "straight", rotation: 90 });
  assert.notEqual(straightNS, straightEW);
  assert.equal(
    openMask({ shape: "straight", rotation: 0 }),
    openMask({ shape: "straight", rotation: 180 }),
  );
});

test("入口セルは出口セルより西側にある", () => {
  assert.ok(ENTRY_COL < EXIT_COL);
  assert.equal(ENTRY_ROW, EXIT_ROW);
});

test("レイアウト計算: 正方形セルが中央寄せで収まる", () => {
  const layout = computeGridLayout(1200, 600);
  assert.ok(layout.cellSize > 0);
  assert.ok(layout.cellSize * COLS <= 1200 + 1e-6);
  assert.ok(layout.cellSize * ROWS <= 600 + 1e-6);
  assert.ok(layout.offsetX >= 0);
  assert.ok(layout.offsetY >= 0);
});

test("レイアウト計算からセル座標を逆算できる", () => {
  const layout = computeGridLayout(1200, 600);
  const centerOfEntry = {
    x: layout.offsetX + (ENTRY_COL + 0.5) * layout.cellSize,
    y: layout.offsetY + (ENTRY_ROW + 0.5) * layout.cellSize,
  };
  assert.deepEqual(cellAtPoint(centerOfEntry.x, centerOfEntry.y, layout), {
    row: ENTRY_ROW,
    col: ENTRY_COL,
  });
  assert.equal(cellAtPoint(-10, -10, layout), null, "グリッド外はnull");
  assert.equal(cellAtPoint(100000, 100000, layout), null, "グリッド外はnull");
});
