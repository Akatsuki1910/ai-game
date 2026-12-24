import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_RING_COUNT,
  MIN_RING_COUNT,
  STARTING_INK,
  SuminagashiWorld,
  shortestAngleDelta,
} from "./world.ts";

const FRAME = 1 / 60;

function assertFinite(world: SuminagashiWorld, label: string): void {
  assert.ok(Number.isFinite(world.ink), `${label}: ink`);
  assert.ok(Number.isFinite(world.tolerance), `${label}: tolerance`);
  for (const ring of world.rings) {
    assert.ok(Number.isFinite(ring.angle), `${label}: ring.angle`);
    assert.ok(Number.isFinite(ring.targetAngle), `${label}: ring.targetAngle`);
  }
}

/** 全リングをちょうど目標角度へ合わせる(= 判定の整合性だけを検証したいテスト用)。 */
function alignAllRings(world: SuminagashiWorld): void {
  world.rings.forEach((ring, index) => {
    world.twistRing(index, ring.targetAngle - ring.angle);
  });
}

test("起動直後はインクが満タンで、リングが3〜7本の範囲で揃っている", () => {
  const world = new SuminagashiWorld();

  assert.equal(world.ink, STARTING_INK);
  assert.equal(world.isGameOver, false);
  assert.equal(world.patternsCompleted, 0);
  assert.ok(world.rings.length >= MIN_RING_COUNT && world.rings.length <= MAX_RING_COUNT);
  assertFinite(world, "起動直後");
});

test("リングは一定の角速度で自動的に回り続ける(=墨が滲んで動く)", () => {
  const world = new SuminagashiWorld();
  const before = world.rings.map((ring) => ring.angle);

  world.step(FRAME);

  const moved = world.rings.some((ring, index) => ring.angle !== before[index]);
  assert.ok(moved, "1フレームで少なくとも1つのリングが動いている");

  // 角速度どおりに厳密に動くことも確認する(決定的な物理)。
  const ring = world.rings[0];
  const expectedBefore = before[0] + ring.angularVelocity * FRAME;
  const wrapped = ((expectedBefore % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  assert.ok(Math.abs(ring.angle - wrapped) < 1e-9, "角速度どおりの決定的な回転");
});

test("リングをつまんで回せる(twistRing は 2π で正しく折り返す)", () => {
  const world = new SuminagashiWorld();
  const ring = world.rings[0];
  const startAngle = ring.angle;

  world.twistRing(0, 0.5);
  assert.ok(Math.abs(ring.angle - ((startAngle + 0.5) % (Math.PI * 2))) < 1e-9);

  world.twistRing(0, Math.PI * 4); // 2周ぶん回しても 0〜2π に収まる
  assert.ok(ring.angle >= 0 && ring.angle < Math.PI * 2);

  // 存在しないリングを指定しても例外にならない
  world.twistRing(999, 1);
  assertFinite(world, "範囲外のリング指定後");
});

test("ringIndexForRadiusRatio は中心からの距離比をリング番号に対応付ける", () => {
  const world = new SuminagashiWorld();
  const count = world.rings.length;

  assert.equal(world.ringIndexForRadiusRatio(0), 0);
  assert.equal(world.ringIndexForRadiusRatio(0.999), count - 1);
  assert.equal(world.ringIndexForRadiusRatio(-5), 0, "負の値は内側扱いにクランプ");
  assert.equal(world.ringIndexForRadiusRatio(5), count - 1, "範囲外の値は外側扱いにクランプ");

  // 中間の距離比は、対応する番号のリングを指す
  const midIndex = Math.floor(count / 2);
  const midRatio = (midIndex + 0.5) / count;
  assert.equal(world.ringIndexForRadiusRatio(midRatio), midIndex);
});

test("全リングを目標角度へ合わせて stamp すると、次の柄に進みスコアが増える", () => {
  const world = new SuminagashiWorld();
  const completed: number[] = [];
  world.onPatternCompleted = ({ level }) => completed.push(level);

  const ringCountBefore = world.rings.length;
  const toleranceBefore = world.tolerance;
  world.ink = 50;

  alignAllRings(world);
  const result = world.attemptStamp();

  assert.equal(result.success, true);
  assert.equal(world.patternsCompleted, 1);
  assert.equal(world.level, 2);
  assert.equal(completed.length, 1, "完成イベントが1回発火する");
  assert.ok(world.ink > 50, "成功するとインクが回復する");
  assert.ok(world.ink <= 100, "インクは100を超えない");
  assert.ok(world.tolerance <= toleranceBefore, "レベルが進むほど許容範囲は同じか狭くなる");
  assert.ok(world.rings.length >= ringCountBefore, "レベルが進むほどリング数は同じか増える");
  assertFinite(world, "stamp成功後");
});

test("揃っていないのに stamp すると、次の柄に進まずインクだけ減る", () => {
  const world = new SuminagashiWorld();
  const missed: number[] = [];
  world.onStampMissed = ({ level }) => missed.push(level);

  // わざと全リングを大きくずらす(180度ずらせば必ず許容範囲外になる)
  world.rings.forEach((_ring, index) => {
    world.twistRing(index, Math.PI);
  });

  const inkBefore = world.ink;
  const levelBefore = world.level;
  const result = world.attemptStamp();

  assert.equal(result.success, false);
  assert.equal(world.level, levelBefore, "失敗時はレベルが進まない");
  assert.equal(world.patternsCompleted, 0);
  assert.ok(world.ink < inkBefore, "失敗するとインクが減る");
  assert.equal(missed.length, 1, "失敗イベントが1回発火する");
});

test("周回をまたいだ角度差も正しく最短距離として判定する", () => {
  const world = new SuminagashiWorld();
  // 目標角度を0.01、現在角度を2π-0.01(=0度のすぐ手前)にそろえる。
  // 単純な差分だと誤差は約2πに見えてしまうが、実際の最短距離は約0.02のはず。
  world.rings.forEach((ring, index) => {
    ring.targetAngle = 0.01;
    world.twistRing(index, Math.PI * 2 - 0.01 - ring.angle);
  });

  assert.ok(world.maxError < 0.03, "0度をまたいだ近さが正しく小さい誤差として扱われる");
});

test("放っておく(インクが自然蒸発する)とゲームオーバーになり、以後は壊れずに止まる", () => {
  const world = new SuminagashiWorld();

  for (let i = 0; i < 2000 && !world.isGameOver; i++) {
    world.step(0.1);
    assertFinite(world, "ゲームオーバー前");
  }

  assert.equal(world.isGameOver, true, "インクが尽きるとゲームオーバーになる");
  assert.equal(world.ink, 0);

  const ringsBefore = world.rings.map((r) => r.angle);
  world.step(FRAME);
  world.twistRing(0, 1);
  const stampResult = world.attemptStamp();

  assert.equal(stampResult.success, false, "ゲームオーバー後は stamp できない");
  assert.deepEqual(
    world.rings.map((r) => r.angle),
    ringsBefore,
    "ゲームオーバー後はリングが動かない",
  );
  assertFinite(world, "ゲームオーバー後");
});

test("reset() で最初から遊べる状態に戻る", () => {
  const world = new SuminagashiWorld();
  alignAllRings(world);
  world.attemptStamp();
  assert.notEqual(world.level, 1);

  world.reset();

  assert.equal(world.level, 1);
  assert.equal(world.ink, STARTING_INK);
  assert.equal(world.patternsCompleted, 0);
  assert.equal(world.isGameOver, false);
  assert.ok(world.rings.length >= MIN_RING_COUNT);
});

test("shortestAngleDelta は (-π, π] に正規化された最短の差分を返す", () => {
  assert.ok(Math.abs(shortestAngleDelta(0.1) - 0.1) < 1e-9);
  assert.ok(Math.abs(shortestAngleDelta(-0.1) + 0.1) < 1e-9);
  // 2π - 0.1 (= ほぼ1周) は、符号を変えた -0.1 側が最短経路のはず
  assert.ok(Math.abs(shortestAngleDelta(Math.PI * 2 - 0.1) + 0.1) < 1e-9);
  // ちょうど π ずれている場合は π 側(正)に寄せる
  assert.ok(Math.abs(shortestAngleDelta(Math.PI) - Math.PI) < 1e-9);
});

test("ringSignedError はその場で足せば目標に最短で重なる符号付きの値を返す", () => {
  const world = new SuminagashiWorld();
  const ring = world.rings[0];

  ring.angle = 0.2;
  ring.targetAngle = 0.5;
  assert.ok(Math.abs(world.ringSignedError(0) - 0.3) < 1e-9, "正方向(+0.3)で一致するはず");

  ring.angle = 0.5;
  ring.targetAngle = 0.2;
  assert.ok(Math.abs(world.ringSignedError(0) + 0.3) < 1e-9, "負方向(-0.3)で一致するはず");

  // 実際に足すと目標にぴったり重なることも確認する
  ring.angle = 5.9;
  ring.targetAngle = 0.2;
  const delta = world.ringSignedError(0);
  world.twistRing(0, delta);
  assert.ok(
    Math.abs(ring.angle - 0.2) < 1e-9,
    "ringSignedError の分だけ twistRing すると目標角度に重なる",
  );

  assert.equal(world.ringSignedError(999), 0, "存在しないリングは0を返す");
});
