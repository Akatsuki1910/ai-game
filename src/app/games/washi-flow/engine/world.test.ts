import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GRID_COLS,
  GRID_ROWS,
  INITIAL_LIVES,
  INITIAL_PULP,
  INITIAL_TOLERANCE,
  MIN_PULP,
  MIN_TOLERANCE,
  POUR_RATE_PER_SECOND,
  ROUND_SECONDS,
  WashiFlowWorld,
} from "./world.ts";

const WIDTH = 1000;
const HEIGHT = 600;

function cellCenter(world: WashiFlowWorld, col: number, row: number): { x: number; y: number } {
  return {
    x: ((col + 0.5) / GRID_COLS) * world.width,
    y: ((row + 0.5) / GRID_ROWS) * world.height,
  };
}

/** 指定したセルの中心だけを狙って、ちょうど amount ぶんのパルプを注ぐ（半径が狭いので隣に漏れない）。 */
function pourExactlyAtCell(world: WashiFlowWorld, col: number, row: number, amount: number): void {
  const point = cellCenter(world, col, row);
  world.step(amount / POUR_RATE_PER_SECOND, point);
}

/** 全セルにちょうど目標の厚みぶん注ぎ、理想的に均一な紙を作る。 */
function pourEvenlyAcrossGrid(world: WashiFlowWorld, amountPerCell: number): void {
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      pourExactlyAtCell(world, col, row, amountPerCell);
    }
  }
}

function assertFinite(world: WashiFlowWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.pulpRemaining), `${label}: pulpRemaining`);
  assert.ok(Number.isFinite(world.timeRemaining), `${label}: timeRemaining`);
  assert.ok(Number.isFinite(world.qualityPercent), `${label}: qualityPercent`);
  assert.ok(
    world.qualityPercent >= 0 && world.qualityPercent <= 100,
    `${label}: qualityPercent は0〜100`,
  );
}

test("初期状態: スコア・ラウンド・ライフ・パルプ・制限時間が既定値になっている", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);

  assert.equal(world.score, 0);
  assert.equal(world.round, 1);
  assert.equal(world.lives, INITIAL_LIVES);
  assert.equal(world.isOver, false);
  assert.equal(world.tolerance, INITIAL_TOLERANCE);
  assert.equal(world.pulpCapacity, INITIAL_PULP);
  assert.equal(world.pulpRemaining, INITIAL_PULP);
  assert.equal(world.timeRemaining, ROUND_SECONDS);
  assert.equal(world.qualityPercent, 0);
  assert.equal(world.lastResult, null);

  let cellCount = 0;
  world.forEachCell((_col, _row, thickness) => {
    cellCount++;
    assert.equal(thickness, 0);
  });
  assert.equal(cellCount, GRID_COLS * GRID_ROWS);
  assertFinite(world, "初期状態");
});

test("狙った位置にパルプを注ぐと、その場所のセルだけ厚みが増えパルプ残量が減る", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);
  const targetCol = 3;
  const targetRow = 2;
  const point = cellCenter(world, targetCol, targetRow);

  world.step(1 / 60, point);

  assert.ok(world.getCellThickness(targetCol, targetRow) > 0, "狙ったセルの厚みが増える");
  assert.ok(world.pulpRemaining < INITIAL_PULP, "パルプ残量が減る");

  // 遠く離れたセルには届かない
  assert.equal(world.getCellThickness(targetCol + 5, (targetRow + 3) % GRID_ROWS), 0);

  const consumed = INITIAL_PULP - world.pulpRemaining;
  let totalThickness = 0;
  world.forEachCell((_col, _row, thickness) => {
    totalThickness += thickness;
  });
  assert.ok(
    Math.abs(totalThickness - consumed) < 1e-6,
    "注いだ量と各セルに積もった厚みの合計が一致する(保存される)",
  );
});

test("パルプが尽きると、それ以上は注いでも厚みが増えない", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);
  const point = cellCenter(world, 0, 0);

  // 制限時間(40秒)は使い切らないが、パルプ容量(110)は使い切る秒数だけ注ぎ続ける。
  world.step(10, point);
  assert.equal(world.pulpRemaining, 0, "パルプが尽きる");
  assert.equal(world.isOver, false, "パルプが尽きただけではラウンドは終わらない");
  const thicknessAfterExhaustion = world.getCellThickness(0, 0);

  world.step(1, point);
  assert.equal(world.pulpRemaining, 0, "尽きた後もマイナスにならない");
  assert.equal(
    world.getCellThickness(0, 0),
    thicknessAfterExhaustion,
    "パルプが尽きた後は厚みが増えない",
  );
  assertFinite(world, "パルプ枯渇後");
});

test("全セルを均一にちょうど目標の厚みへ注いで漉き上げると合格し、次のラウンドへ進む", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);
  pourEvenlyAcrossGrid(world, 1);

  world.forEachCell((_col, _row, _thickness, isWithinTolerance) => {
    assert.ok(isWithinTolerance, "均一に目標厚みへ注いだセルは許容範囲に収まっている");
  });

  const pulpCapacityBeforePass = world.pulpCapacity;
  const toleranceBeforePass = world.tolerance;

  world.liftScreen();

  assert.equal(world.lastResult, "pass");
  assert.equal(world.lastQualityPercent, 100);
  assert.equal(world.score, 100);
  assert.equal(world.round, 2);
  assert.equal(world.lives, INITIAL_LIVES, "合格してもライフは減らない");
  assert.ok(world.tolerance < toleranceBeforePass, "合格すると次のラウンドは許容範囲が狭くなる");
  assert.ok(world.pulpCapacity < pulpCapacityBeforePass, "合格すると次のラウンドはパルプが減る");
  assert.equal(world.pulpRemaining, world.pulpCapacity, "次のラウンドのパルプ残量がリセットされる");
  assert.equal(world.timeRemaining, ROUND_SECONDS, "次のラウンドの制限時間がリセットされる");
  world.forEachCell((_col, _row, thickness) => {
    assert.equal(thickness, 0, "次のラウンドは紙が真っ新になる");
  });
});

test("何も注がずに漉き上げると不合格になり、ライフが減って同じ難度でやり直せる", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);
  const toleranceBefore = world.tolerance;
  const pulpCapacityBefore = world.pulpCapacity;

  world.liftScreen();

  assert.equal(world.lastResult, "fail");
  assert.equal(world.lastQualityPercent, 0);
  assert.equal(world.score, 0, "不合格では得点が増えない");
  assert.equal(world.round, 1, "不合格ではラウンドは進まない");
  assert.equal(world.lives, INITIAL_LIVES - 1);
  assert.equal(world.isOver, false);
  assert.equal(world.tolerance, toleranceBefore, "不合格では難度は変わらない(同じ難度で再挑戦)");
  assert.equal(world.pulpCapacity, pulpCapacityBefore);
  assert.equal(world.pulpRemaining, world.pulpCapacity, "やり直しのパルプ残量がリセットされる");
});

test("不合格を繰り返してライフが尽きるとゲームオーバーになり、それ以上操作しても状態が変わらない", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);

  for (let i = 0; i < INITIAL_LIVES; i++) {
    world.liftScreen();
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true);

  const frozenScore = world.score;
  const frozenRound = world.round;
  const point = cellCenter(world, 0, 0);
  world.step(1 / 60, point);
  world.liftScreen();

  assert.equal(world.score, frozenScore, "ゲームオーバー後は得点が変わらない");
  assert.equal(world.round, frozenRound, "ゲームオーバー後はラウンドが変わらない");
  assert.equal(world.getCellThickness(0, 0), 0, "ゲームオーバー後は注いでも厚みが増えない");
  assertFinite(world, "ゲームオーバー後");
});

test("制限時間が尽きると、注いでいなくても自動的に漉き上げ判定される", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);

  world.step(ROUND_SECONDS + 1, null);

  assert.equal(world.lastResult, "fail", "何も注がないまま時間切れになると不合格になる");
  assert.equal(world.lives, INITIAL_LIVES - 1);
  // 不合格でもライフが残っていれば同じ難度ですぐやり直しになり、制限時間も最初から再スタートする。
  assert.equal(world.timeRemaining, ROUND_SECONDS, "やり直しの制限時間がリセットされる");
  assertFinite(world, "時間切れ直後");
});

test("合格が続くと許容範囲とパルプ容量は下限でクランプされる", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);

  for (let round = 0; round < 50 && !world.isOver; round++) {
    pourEvenlyAcrossGrid(world, 1);
    world.liftScreen();
  }

  assert.equal(world.isOver, false, "目標厚みちょうどに注ぎ続ければ合格し続けられる");
  assert.ok(world.tolerance >= MIN_TOLERANCE, "許容範囲は下限を下回らない");
  assert.ok(world.pulpCapacity >= MIN_PULP, "パルプ容量は下限を下回らない");
  assertFinite(world, "難度上限到達後");
});

test("reset() ですべての状態が初期値に戻る", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);
  pourEvenlyAcrossGrid(world, 1);
  world.liftScreen();
  world.liftScreen();

  world.reset();

  assert.equal(world.score, 0);
  assert.equal(world.round, 1);
  assert.equal(world.lives, INITIAL_LIVES);
  assert.equal(world.isOver, false);
  assert.equal(world.tolerance, INITIAL_TOLERANCE);
  assert.equal(world.pulpCapacity, INITIAL_PULP);
  assert.equal(world.pulpRemaining, INITIAL_PULP);
  assert.equal(world.timeRemaining, ROUND_SECONDS);
  assert.equal(world.lastResult, null);
  world.forEachCell((_col, _row, thickness) => {
    assert.equal(thickness, 0);
  });
});

test("画面サイズが変わっても、無効な値は無視され、漉きかけの紙はそのまま残る", () => {
  const world = new WashiFlowWorld(WIDTH, HEIGHT);
  const point = cellCenter(world, 1, 1);
  world.step(1 / 60, point);
  const thicknessBeforeResize = world.getCellThickness(1, 1);

  world.resize(0, 0);
  world.resize(-10, 300);
  assert.equal(world.width, WIDTH, "不正な値ではリサイズされない");
  assert.equal(world.height, HEIGHT, "不正な値ではリサイズされない");

  world.resize(360, 760);
  assert.equal(world.width, 360);
  assert.equal(world.height, 760);
  assert.equal(
    world.getCellThickness(1, 1),
    thicknessBeforeResize,
    "リサイズしても厚みのデータは保持される",
  );

  const newPoint = cellCenter(world, 5, 3);
  world.step(1 / 60, newPoint);
  assert.ok(world.getCellThickness(5, 3) > 0, "リサイズ後も新しいサイズ基準で注げる");
  assertFinite(world, "リサイズ後");
});
