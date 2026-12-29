import assert from "node:assert/strict";
import { test } from "node:test";
import { clampToBounds, isWithinCircle, resolveWallCollision } from "./physics.ts";

test("clampToBounds: 枠の外に出ようとすると止められ、速度が反射する", () => {
  const result = clampToBounds({ x: 9.9, y: 5, vx: 5, vy: 0 }, 0.35, 10, 10);
  assert.ok(result.x <= 10 - 0.35 + 1e-9, "右端の半径ぶん内側に収まっている");
  assert.ok(result.vx < 0, "右向きの速度が反転している");
});

test("clampToBounds: 枠の内側にいるときは何も変えない", () => {
  const ball = { x: 5, y: 5, vx: 1, vy: -2 };
  const result = clampToBounds(ball, 0.35, 10, 10);
  assert.deepEqual(result, ball);
});

test("resolveWallCollision: 壁にめり込んだ状態を外側へ押し出す", () => {
  const wall = { x: 5, y: 5, width: 1, height: 1 };
  // 壁の左側から接近していて半径ぶんめり込んでいる状態。
  const ball = { x: 4.3, y: 5, vx: 2, vy: 0 };
  const result = resolveWallCollision(ball, 0.35, wall);

  assert.ok(result.x < wall.x - wall.width / 2, "壁の外側(左)に押し出されている");
  assert.ok(result.vx < 0, "壁へ向かう速度成分が反転している");
  assert.ok(Number.isFinite(result.x) && Number.isFinite(result.vx));
});

test("resolveWallCollision: 壁から十分離れていれば何も変えない", () => {
  const wall = { x: 5, y: 5, width: 1, height: 1 };
  const ball = { x: 0, y: 0, vx: 1, vy: 1 };
  const result = resolveWallCollision(ball, 0.35, wall);
  assert.deepEqual(result, ball);
});

test("resolveWallCollision: 壁の中心に埋まっていても有限の値へ押し出せる", () => {
  const wall = { x: 5, y: 5, width: 2, height: 2 };
  const ball = { x: 5, y: 5, vx: 0, vy: 0 };
  const result = resolveWallCollision(ball, 0.35, wall);
  assert.ok(Number.isFinite(result.x) && Number.isFinite(result.y), "座標がNaN/Infinityにならない");
});

test("isWithinCircle: 半径内外を正しく判定する", () => {
  assert.equal(isWithinCircle(0, 0, { x: 0, y: 0 }, 1), true);
  assert.equal(isWithinCircle(2, 0, { x: 0, y: 0 }, 1), false);
  assert.equal(isWithinCircle(0.99, 0, { x: 0, y: 0 }, 1), true);
});
