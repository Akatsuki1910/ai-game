import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyRune, RUNE_MATCH_THRESHOLD, type RunePoint } from "./runeShapes.ts";

function straightLine(x0: number, y0: number, x1: number, y1: number, steps: number): RunePoint[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
  });
}

function zigzagShape(originX: number, originY: number, scale: number): RunePoint[] {
  const corners: RunePoint[] = [
    { x: 0, y: 1 },
    { x: 0.25, y: 0 },
    { x: 0.5, y: 1 },
    { x: 0.75, y: 0 },
    { x: 1, y: 1 },
  ];
  const points: RunePoint[] = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const a = corners[i];
    const b = corners[i + 1];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      points.push({
        x: originX + (a.x + (b.x - a.x) * t) * scale,
        y: originY + (a.y + (b.y - a.y) * t) * scale,
      });
    }
  }
  return points;
}

function loopShape(centerX: number, centerY: number, radius: number, steps: number): RunePoint[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
    return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
  });
}

test("まっすぐな横線は line と判定され、閾値を上回る", () => {
  const result = classifyRune(straightLine(0, 0, 200, 4, 20));
  assert.ok(result, "判定結果が返る");
  assert.equal(result?.type, "line");
  assert.ok(result && result.score >= RUNE_MATCH_THRESHOLD, `score=${result?.score} は閾値以上`);
});

test("line の判定はスケール・平行移動に依存しない", () => {
  const small = classifyRune(straightLine(0, 0, 50, 0, 10));
  const large = classifyRune(straightLine(1000, 2000, 1000 + 50 * 8, 2000, 10));
  assert.ok(small && large);
  assert.equal(small?.type, "line");
  assert.equal(large?.type, "line");
  assert.ok(
    small && Math.abs(small.score - (large?.score ?? 0)) < 0.05,
    "スケールが違っても近い score",
  );
});

test("W字のジグザグは zigzag と判定され、閾値を上回る", () => {
  const result = classifyRune(zigzagShape(100, 50, 180));
  assert.ok(result, "判定結果が返る");
  assert.equal(result?.type, "zigzag");
  assert.ok(result && result.score >= RUNE_MATCH_THRESHOLD, `score=${result?.score} は閾値以上`);
});

test("円を一周描くと loop と判定され、閾値を上回る", () => {
  const result = classifyRune(loopShape(150, 150, 90, 32));
  assert.ok(result, "判定結果が返る");
  assert.equal(result?.type, "loop");
  assert.ok(result && result.score >= RUNE_MATCH_THRESHOLD, `score=${result?.score} は閾値以上`);
});

test("短すぎる軌跡(タップ相当)は判定しない", () => {
  assert.equal(classifyRune([{ x: 10, y: 10 }]), null, "1点だけでは判定しない");
  assert.equal(
    classifyRune([
      { x: 10, y: 10 },
      { x: 11, y: 10 },
      { x: 10, y: 11 },
    ]),
    null,
    "数px程度の揺れでは判定しない",
  );
});

test("空配列や全点が同一座標でも例外を投げず null を返す", () => {
  assert.equal(classifyRune([]), null);
  assert.equal(
    classifyRune([
      { x: 5, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ]),
    null,
  );
});

test("十分長いが形の崩れた軌跡でも NaN にならず有限の score を返す", () => {
  const noisy: RunePoint[] = [];
  for (let i = 0; i < 40; i++) {
    noisy.push({ x: Math.sin(i * 1.7) * 60 + i * 2, y: Math.cos(i * 2.3) * 60 });
  }
  const result = classifyRune(noisy);
  assert.ok(result, "判定結果が返る");
  assert.ok(Number.isFinite(result?.score), "score は有限の数値");
  assert.ok((result?.score ?? -1) >= 0 && (result?.score ?? 2) <= 1, "score は0..1の範囲");
});
