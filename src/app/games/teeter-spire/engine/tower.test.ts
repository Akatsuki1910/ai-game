import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COLLAPSE_ANGLE,
  computePullProgress,
  computeTowerLayout,
  INITIAL_LAYER_COUNT,
  isSlotPresent,
  SLOTS_PER_LAYER,
  slotAtPoint,
  slotCenter,
  TOTAL_BLOCK_COUNT,
  TowerWorld,
} from "./tower.ts";

const FRAME = 1 / 60;

function assertFinite(world: TowerWorld, label: string): void {
  assert.ok(Number.isFinite(world.angle), `${label}: angle`);
  assert.ok(Number.isFinite(world.angularVelocity), `${label}: angularVelocity`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
}

test("起動直後は全ブロックが在席し、安定している", () => {
  const world = new TowerWorld();
  assert.equal(world.layers.length, INITIAL_LAYER_COUNT);
  assert.equal(world.remainingBlockCount, TOTAL_BLOCK_COUNT);
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.stabilityPercent, 100);
});

test("掴む→引き出し進捗を1まで進める→離すと撤去され、スコアと残数が変わる", () => {
  const world = new TowerWorld();
  const grabbed = world.grab({ layer: 3, slot: 1 });
  assert.equal(grabbed, true);
  assert.equal(world.isSlotPresent({ layer: 3, slot: 1 }), true);

  world.setPullProgress(1);
  const succeeded = world.releaseGrab();

  assert.equal(succeeded, true);
  assert.equal(world.isSlotPresent({ layer: 3, slot: 1 }), false);
  assert.equal(world.remainingBlockCount, TOTAL_BLOCK_COUNT - 1);
  assert.equal(world.score, 10);
  assert.equal(world.grabbed, null);
});

test("進捗が1未満で離すと撤去されず、進捗もリセットされる", () => {
  const world = new TowerWorld();
  world.grab({ layer: 0, slot: 0 });
  world.setPullProgress(0.5);
  const succeeded = world.releaseGrab();

  assert.equal(succeeded, false);
  assert.equal(world.isSlotPresent({ layer: 0, slot: 0 }), true);
  assert.equal(world.remainingBlockCount, TOTAL_BLOCK_COUNT);
  assert.equal(world.score, 0);
  assert.equal(world.pullProgress, 0);
});

test("既に抜かれたスロットや範囲外は掴めない", () => {
  const world = new TowerWorld();
  world.grab({ layer: 5, slot: 2 });
  world.setPullProgress(1);
  world.releaseGrab();
  assert.equal(world.isSlotPresent({ layer: 5, slot: 2 }), false);

  assert.equal(world.grab({ layer: 5, slot: 2 }), false, "空席は掴めない");
  assert.equal(world.grab({ layer: 999, slot: 0 }), false, "範囲外は掴めない");
});

test("1つを掴んでいる間はほかのスロットを掴めない", () => {
  const world = new TowerWorld();
  assert.equal(world.grab({ layer: 1, slot: 0 }), true);
  assert.equal(world.grab({ layer: 2, slot: 2 }), false, "掴み中は別のスロットを掴めない");
});

test("中央(安全なスロット)を素早く引いても塔は揺れない", () => {
  const world = new TowerWorld();
  world.grab({ layer: 0, slot: 1 });
  world.setPullProgress(1);
  assert.equal(world.angularVelocity, 0, "中央スロットは揺れを生まない");
});

test("端のスロットを急に引くと塔が揺れる", () => {
  const world = new TowerWorld();
  world.grab({ layer: 0, slot: 2 });
  world.setPullProgress(1);
  assert.notEqual(world.angularVelocity, 0, "右スロットを急に引くと揺れが生じる");
});

test("無傷の塔は何もしなくても長時間崩壊しない", () => {
  const world = new TowerWorld();
  for (let i = 0; i < 60 * 180; i++) {
    world.step(FRAME);
    assertFinite(world, "長時間放置");
  }
  assert.equal(world.isOver, false, "何も抜かなければ崩壊しない");
  assert.ok(Math.abs(world.angle) < COLLAPSE_ANGLE, "傾きは閾値未満に留まる");
});

test("同じ側(右)ばかり抜き続けると、やがて崩壊する", () => {
  const world = new TowerWorld();
  let layer = INITIAL_LAYER_COUNT - 1;
  for (let i = 0; i < 200 && !world.isOver; i++) {
    for (let f = 0; f < 60; f++) {
      world.step(FRAME);
      assertFinite(world, "右抜き連打中");
      if (world.isOver) break;
    }
    if (world.isOver) break;
    if (layer >= 0 && world.isSlotPresent({ layer, slot: 2 })) {
      world.grab({ layer, slot: 2 });
      world.setPullProgress(1);
      world.releaseGrab();
      layer -= 1;
    }
  }
  assert.equal(world.isOver, true, "片側ばかり抜くと崩壊する");
  assert.ok(world.score > 0, "崩壊までに何本か撤去できている");
});

test("ゲームオーバー後は進行も操作も止まる", () => {
  const world = new TowerWorld();
  let layer = INITIAL_LAYER_COUNT - 1;
  for (let i = 0; i < 200 && !world.isOver; i++) {
    for (let f = 0; f < 60; f++) {
      world.step(FRAME);
      if (world.isOver) break;
    }
    if (world.isOver) break;
    if (layer >= 0 && world.isSlotPresent({ layer, slot: 2 })) {
      world.grab({ layer, slot: 2 });
      world.setPullProgress(1);
      world.releaseGrab();
      layer -= 1;
    }
  }
  assert.equal(world.isOver, true);

  const angleAtOver = world.angle;
  const scoreAtOver = world.score;
  world.step(FRAME);
  assert.equal(world.angle, angleAtOver, "崩壊後は傾きが動かない");
  assert.equal(world.score, scoreAtOver, "崩壊後はスコアが動かない");
  assert.equal(world.grab({ layer: 0, slot: 1 }), false, "崩壊後は掴めない");
});

test("リセットで最初の状態に戻る", () => {
  const world = new TowerWorld();
  world.grab({ layer: 0, slot: 0 });
  world.setPullProgress(1);
  world.releaseGrab();
  for (let i = 0; i < 100; i++) world.step(FRAME);

  world.reset();
  assert.equal(world.remainingBlockCount, TOTAL_BLOCK_COUNT);
  assert.equal(world.score, 0);
  assert.equal(world.angle, 0);
  assert.equal(world.angularVelocity, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.grabbed, null);
});

test("レイアウト計算: 塔がステージの中に収まる", () => {
  const layout = computeTowerLayout(1200, 800);
  assert.ok(layout.blockWidth > 0);
  assert.ok(layout.blockWidth * SLOTS_PER_LAYER <= 1200 + 1e-6);
  assert.ok(layout.offsetY + layout.blockHeight * INITIAL_LAYER_COUNT <= layout.pivotY + 1e-6);
});

test("レイアウト計算からスロット座標を逆算できる", () => {
  const layout = computeTowerLayout(1200, 800);
  const pos = { layer: 4, slot: 2 as const };
  const center = slotCenter(layout, pos);
  assert.deepEqual(slotAtPoint(center.x, center.y, layout), pos);
  assert.equal(slotAtPoint(-10, -10, layout), null, "塔の外はnull");
  assert.equal(slotAtPoint(100000, 100000, layout), null, "塔の外はnull");
});

test("isSlotPresentは範囲外では常にfalse", () => {
  const world = new TowerWorld();
  assert.equal(isSlotPresent(world.layers, { layer: -1, slot: 0 }), false);
  assert.equal(isSlotPresent(world.layers, { layer: INITIAL_LAYER_COUNT, slot: 0 }), false);
});

test("引き出し進捗の計算: 左スロットは左方向、右スロットは右方向にだけ進む", () => {
  assert.ok(Math.abs(computePullProgress(0, -55, 100) - 0.5) < 1e-9);
  assert.equal(computePullProgress(0, 55, 100), 0, "逆方向に引いても進まない");
  assert.ok(Math.abs(computePullProgress(2, 55, 100) - 0.5) < 1e-9);
  assert.equal(computePullProgress(2, -55, 100), 0, "逆方向に引いても進まない");
});

test("引き出し進捗の計算: 中央スロットはどちら向きでも進み、1でクランプされる", () => {
  assert.ok(Math.abs(computePullProgress(1, -55, 100) - 0.5) < 1e-9);
  assert.ok(Math.abs(computePullProgress(1, 55, 100) - 0.5) < 1e-9);
  assert.equal(computePullProgress(1, 10000, 100), 1, "1を超えない");
  assert.equal(computePullProgress(1, 0, 100), 0);
});
