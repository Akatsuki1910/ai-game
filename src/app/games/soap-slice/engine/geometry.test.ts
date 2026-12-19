import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isPointInPolygon,
  polygonArea,
  polygonCentroid,
  splitConvexPolygon,
  type Vec2,
} from "./geometry.ts";

const SQUARE: readonly Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

test("polygonArea: 矩形・三角形の面積を正しく求める", () => {
  assert.equal(polygonArea(SQUARE), 100);

  const triangle: readonly Vec2[] = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 0, y: 3 },
  ];
  assert.equal(polygonArea(triangle), 6);
});

test("polygonCentroid: 矩形の重心は中心になる", () => {
  const centroid = polygonCentroid(SQUARE);
  assert.equal(centroid.x, 5);
  assert.equal(centroid.y, 5);
});

test("splitConvexPolygon: 矩形を縦線で左右2枚に分割できる", () => {
  const result = splitConvexPolygon(SQUARE, { x: 4, y: -5 }, { x: 4, y: 15 });
  assert.ok(result, "分割できる");
  if (!result) return;
  const [left, right] = result;

  assert.equal(left.length, 4, "左側は4頂点の四角形になる");
  assert.equal(right.length, 4, "右側は4頂点の四角形になる");

  const totalArea = polygonArea(left) + polygonArea(right);
  assert.ok(Math.abs(totalArea - polygonArea(SQUARE)) < 1e-6, "面積の合計は元のまま保たれる");

  const leftArea = polygonArea(left);
  assert.ok(Math.abs(leftArea - 40) < 1e-6, "縦線x=4での左側は幅4x高さ10=40");
});

test("splitConvexPolygon: 多角形を横切らない直線では null を返す", () => {
  const result = splitConvexPolygon(SQUARE, { x: -5, y: 0 }, { x: -5, y: 10 });
  assert.equal(result, null);
});

test("splitConvexPolygon: 2点が同一の場合は方向が定まらず null を返す", () => {
  const result = splitConvexPolygon(SQUARE, { x: 3, y: 3 }, { x: 3, y: 3 });
  assert.equal(result, null);
});

test("isPointInPolygon: 内側・外側を正しく判定する", () => {
  assert.equal(isPointInPolygon({ x: 5, y: 5 }, SQUARE), true);
  assert.equal(isPointInPolygon({ x: 50, y: 50 }, SQUARE), false);
  assert.equal(isPointInPolygon({ x: -1, y: 5 }, SQUARE), false);
});
