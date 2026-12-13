export interface GhostWaypoint {
  x: number;
  y: number;
}

interface PhraseSegment {
  from: GhostWaypoint;
  to: GhostWaypoint;
  startTime: number;
  endTime: number;
}

const INITIAL_PURITY = 1;
const DECAY_RATE = 0.34;
const REGEN_RATE = 0.16;
const SCORE_RATE = 40;
const ROUND_CLEAR_BONUS = 150;
const SEGMENTS_PER_PHRASE = 6;
const MIN_WAYPOINT_DISTANCE = 0.32;
const WAYPOINT_MARGIN = 0.12;
const MAX_WAYPOINT_ATTEMPTS = 20;

const BASE_TOLERANCE = 0.22;
const MIN_TOLERANCE = 0.09;
const TOLERANCE_DECAY_PER_ROUND = 0.014;

const BASE_SEGMENT_DURATION_MIN = 1.6;
const BASE_SEGMENT_DURATION_MAX = 2.4;
const MIN_SEGMENT_DURATION_MIN = 0.85;
const MIN_SEGMENT_DURATION_MAX = 1.3;
const SEGMENT_DURATION_DECAY_PER_ROUND = 0.05;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function distanceBetween(a: GhostWaypoint, b: GhostWaypoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 「ゴースト(お手本の霊)」が描く軌跡と、プレイヤーの手(ポインタ)の位置との
 * 2次元距離だけで判定する、Reactやpixi.jsに依存しない純粋なゲームロジック。
 * x/yは常に0〜1の正規化座標で扱い、画面サイズの反映は呼び出し側(React層)の責務とする。
 */
export class GhostFrequencyWorld {
  round = 0;
  score = 0;
  purity = INITIAL_PURITY;
  comboSeconds = 0;
  isOver = false;

  playerX = 0.5;
  playerY = 0.5;
  /** ポインタを押している/移動キーを押している間だけtrue。falseの間は採点・ピュリティ変化が起きない。 */
  isPerforming = false;

  toleranceRadius = BASE_TOLERANCE;

  /** フレーズを完走してラウンドが進んだ瞬間に通知する(演出用)。 */
  onPhraseCleared: ((bonus: number, round: number) => void) | null = null;

  private segments: readonly PhraseSegment[] = [];
  private phraseElapsed = 0;
  private phraseDuration = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.round = 0;
    this.score = 0;
    this.purity = INITIAL_PURITY;
    this.comboSeconds = 0;
    this.isOver = false;
    this.playerX = 0.5;
    this.playerY = 0.5;
    this.isPerforming = false;
    this.toleranceRadius = BASE_TOLERANCE;
    this.generatePhrase({ x: 0.5, y: 0.5 });
  }

  setPlayerPosition(x: number, y: number): void {
    this.playerX = clamp01(x);
    this.playerY = clamp01(y);
  }

  /** 手(ポインタ/移動キー)が実際に演奏中かどうかを設定する。 */
  setPerforming(active: boolean): void {
    this.isPerforming = active;
  }

  get ghostPosition(): GhostWaypoint {
    const segment = this.activeSegment();
    const span = segment.endTime - segment.startTime;
    const t = span > 0 ? clamp01((this.phraseElapsed - segment.startTime) / span) : 1;
    return {
      x: segment.from.x + (segment.to.x - segment.from.x) * t,
      y: segment.from.y + (segment.to.y - segment.from.y) * t,
    };
  }

  get distanceToGhost(): number {
    return distanceBetween(this.ghostPosition, { x: this.playerX, y: this.playerY });
  }

  /** 演奏中(手を置いている)かつゴーストとの距離が許容範囲内かどうか。 */
  get isTracking(): boolean {
    return this.isPerforming && this.distanceToGhost <= this.toleranceRadius;
  }

  /** 現在のフレーズのうち、どこまで進んだか(0〜1)。進捗表示用。 */
  get phraseProgress(): number {
    return this.phraseDuration > 0 ? clamp01(this.phraseElapsed / this.phraseDuration) : 0;
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.phraseElapsed = Math.min(this.phraseElapsed + deltaSeconds, this.phraseDuration);

    if (this.isPerforming) {
      const distance = this.distanceToGhost;
      if (distance <= this.toleranceRadius) {
        const proximity = clamp01(1 - distance / this.toleranceRadius);
        this.score += SCORE_RATE * deltaSeconds * (0.4 + 0.6 * proximity);
        this.purity = Math.min(INITIAL_PURITY, this.purity + REGEN_RATE * deltaSeconds);
        this.comboSeconds += deltaSeconds;
      } else {
        this.purity = Math.max(0, this.purity - DECAY_RATE * deltaSeconds);
        this.comboSeconds = 0;
        if (this.purity <= 0) {
          this.isOver = true;
          return;
        }
      }
    }

    if (this.phraseElapsed >= this.phraseDuration) {
      const lastGhost = this.ghostPosition;
      this.score += ROUND_CLEAR_BONUS;
      this.round += 1;
      this.toleranceRadius = Math.max(
        MIN_TOLERANCE,
        BASE_TOLERANCE - this.round * TOLERANCE_DECAY_PER_ROUND,
      );
      this.onPhraseCleared?.(ROUND_CLEAR_BONUS, this.round);
      this.generatePhrase(lastGhost);
    }
  }

  private activeSegment(): PhraseSegment {
    const found = this.segments.find((segment) => this.phraseElapsed <= segment.endTime);
    return found ?? this.segments[this.segments.length - 1];
  }

  private generatePhrase(startPoint: GhostWaypoint): void {
    const durationMin = Math.max(
      MIN_SEGMENT_DURATION_MIN,
      BASE_SEGMENT_DURATION_MIN - this.round * SEGMENT_DURATION_DECAY_PER_ROUND,
    );
    const durationMax = Math.max(
      MIN_SEGMENT_DURATION_MAX,
      BASE_SEGMENT_DURATION_MAX - this.round * SEGMENT_DURATION_DECAY_PER_ROUND,
    );

    const segments: PhraseSegment[] = [];
    let cursor = startPoint;
    let time = 0;

    for (let i = 0; i < SEGMENTS_PER_PHRASE; i++) {
      const next = this.pickWaypoint(cursor);
      const duration = randRange(durationMin, durationMax);
      segments.push({ from: cursor, to: next, startTime: time, endTime: time + duration });
      time += duration;
      cursor = next;
    }

    this.segments = segments;
    this.phraseDuration = time;
    this.phraseElapsed = 0;
  }

  /** 直前の点から一定距離以上離れた次の目標点を選ぶ(近すぎる移動だと見た目上ほぼ動かず退屈なため)。 */
  private pickWaypoint(from: GhostWaypoint): GhostWaypoint {
    for (let attempt = 0; attempt < MAX_WAYPOINT_ATTEMPTS; attempt++) {
      const candidate = {
        x: randRange(WAYPOINT_MARGIN, 1 - WAYPOINT_MARGIN),
        y: randRange(WAYPOINT_MARGIN, 1 - WAYPOINT_MARGIN),
      };
      if (distanceBetween(from, candidate) >= MIN_WAYPOINT_DISTANCE) return candidate;
    }
    return { x: clamp01(1 - from.x), y: clamp01(1 - from.y) };
  }
}
