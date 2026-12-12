export interface RunePoint {
  readonly x: number;
  readonly y: number;
}

export const RUNE_TYPES = ["line", "zigzag", "loop"] as const;
export type RuneType = (typeof RUNE_TYPES)[number];

export interface RuneClassification {
  readonly type: RuneType;
  readonly score: number;
}

/** classifyRune のスコアがこれ以上なら「詠唱成功」とみなす閾値。 */
export const RUNE_MATCH_THRESHOLD = 0.72;

/** これより短い軌跡は「描いていない(タップ等)」とみなして判定自体を行わない。 */
const MIN_GESTURE_LENGTH_PX = 24;

/** 軌跡を等間隔(弧長基準)に何点へ再標本化するか。これにより描く速さ・点数のばらつきを吸収する。 */
const RESAMPLE_COUNT = 13;

function pathLength(points: readonly RunePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

/**
 * 点列を弧長基準で等間隔な sampleCount 点へ再標本化する。
 * 描画の速度・点の密度・全体のスケールに依存しない比較ができるようにするための前処理。
 */
function resampleByArcLength(points: readonly RunePoint[], sampleCount: number): RunePoint[] {
  if (points.length === 0) return [];
  const total = pathLength(points);
  if (points.length === 1 || total < 1e-6) {
    return Array.from({ length: sampleCount }, () => ({ x: points[0].x, y: points[0].y }));
  }

  const step = total / (sampleCount - 1);
  const resampled: RunePoint[] = [points[0]];
  let segmentIndex = 0;
  let distanceBeforeSegment = 0;

  for (let sample = 1; sample < sampleCount; sample++) {
    const targetDistance = step * sample;

    while (segmentIndex < points.length - 1) {
      const segmentLength = Math.hypot(
        points[segmentIndex + 1].x - points[segmentIndex].x,
        points[segmentIndex + 1].y - points[segmentIndex].y,
      );
      if (
        distanceBeforeSegment + segmentLength >= targetDistance ||
        segmentIndex === points.length - 2
      ) {
        break;
      }
      distanceBeforeSegment += segmentLength;
      segmentIndex++;
    }

    const segmentStart = points[segmentIndex];
    const segmentEnd = points[Math.min(segmentIndex + 1, points.length - 1)];
    const segmentLength = Math.hypot(segmentEnd.x - segmentStart.x, segmentEnd.y - segmentStart.y);
    const remaining = targetDistance - distanceBeforeSegment;
    const t = segmentLength > 1e-9 ? Math.min(1, Math.max(0, remaining / segmentLength)) : 0;

    resampled.push({
      x: segmentStart.x + (segmentEnd.x - segmentStart.x) * t,
      y: segmentStart.y + (segmentEnd.y - segmentStart.y) * t,
    });
  }

  return resampled;
}

/** 連続する点から単位方向ベクトルの列を作る。スケール・位置に依存しない形の比較に使う。 */
function toUnitDirections(points: readonly RunePoint[]): RunePoint[] {
  const directions: RunePoint[] = [];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    const length = Math.hypot(dx, dy);
    directions.push(length > 1e-9 ? { x: dx / length, y: dy / length } : { x: 0, y: 0 });
  }
  return directions;
}

function buildLoopTemplatePoints(segments: number): RunePoint[] {
  const points: RunePoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2 - Math.PI / 2;
    points.push({ x: Math.cos(angle), y: Math.sin(angle) });
  }
  return points;
}

/** 各ルーンの「お手本」形状。原点・スケールは任意(方向ベクトルのみで比較するため)。 */
const RUNE_TEMPLATE_POINTS: Readonly<Record<RuneType, readonly RunePoint[]>> = {
  line: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ],
  zigzag: [
    { x: 0, y: 1 },
    { x: 0.25, y: 0 },
    { x: 0.5, y: 1 },
    { x: 0.75, y: 0 },
    { x: 1, y: 1 },
  ],
  loop: buildLoopTemplatePoints(24),
};

function buildTemplateDirections(): Readonly<Record<RuneType, readonly RunePoint[]>> {
  const entries = RUNE_TYPES.map((type) => {
    const resampled = resampleByArcLength(RUNE_TEMPLATE_POINTS[type], RESAMPLE_COUNT);
    return [type, toUnitDirections(resampled)] as const;
  });
  return Object.fromEntries(entries) as unknown as Record<RuneType, readonly RunePoint[]>;
}

const RUNE_TEMPLATE_DIRECTIONS = buildTemplateDirections();

function directionSimilarity(a: readonly RunePoint[], b: readonly RunePoint[]): number {
  const count = Math.min(a.length, b.length);
  if (count === 0) return 0;

  let cosineSum = 0;
  for (let i = 0; i < count; i++) {
    cosineSum += a[i].x * b[i].x + a[i].y * b[i].y;
  }
  const averageCosine = cosineSum / count;
  return Math.max(0, Math.min(1, (averageCosine + 1) / 2));
}

/**
 * 描かれた軌跡(ステージ座標の点列)を line / zigzag / loop のどのルーンに最も近いか判定する。
 * 軌跡が短すぎる(タップ等)場合は null を返す。
 */
export function classifyRune(points: readonly RunePoint[]): RuneClassification | null {
  if (points.length < 2) return null;
  if (pathLength(points) < MIN_GESTURE_LENGTH_PX) return null;

  const directions = toUnitDirections(resampleByArcLength(points, RESAMPLE_COUNT));

  let best: RuneClassification | null = null;
  for (const type of RUNE_TYPES) {
    const score = directionSimilarity(directions, RUNE_TEMPLATE_DIRECTIONS[type]);
    if (!best || score > best.score) {
      best = { type, score };
    }
  }
  return best;
}
