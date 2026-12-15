import { buildPlanarGraph, findCrossings, type GraphEdge, type GraphNode } from "./planarGraph.ts";

export interface KnotNode extends GraphNode {
  readonly radius: number;
}

export type KnotEdge = GraphEdge;

export interface RoundClearedEvent {
  readonly round: number;
  readonly score: number;
  readonly bonus: number;
}

export interface LifeLostEvent {
  readonly livesRemaining: number;
}

export const INITIAL_NODE_COUNT = 6;
export const MAX_NODE_COUNT = 12;
export const LIVES_START = 3;
export const BASE_ROUND_SECONDS = 26;
const MIN_ROUND_SECONDS = 12;
const SECONDS_LOST_PER_ROUND = 1.5;
const NODE_RADIUS = 18;
const SCRAMBLE_MARGIN_RATIO = 0.1;
const CLEAR_BASE_POINTS = 150;
const CLEAR_TIME_BONUS_PER_SECOND = 4;
const CLEAR_POINTS_PER_EXTRA_NODE = 20;
const MAX_RESCRAMBLE_ATTEMPTS = 12;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function nodeCountForRound(round: number): number {
  return Math.min(MAX_NODE_COUNT, INITIAL_NODE_COUNT + (round - 1));
}

function timeLimitForRound(round: number): number {
  return Math.max(MIN_ROUND_SECONDS, BASE_ROUND_SECONDS - (round - 1) * SECONDS_LOST_PER_ROUND);
}

/**
 * 操り人形の糸（平面グラフ）をドラッグでほどき、交差を0にし続けるパズルのワールド。
 * 生成直後の `referenceLayout` は交差のない配置を保っているので、
 * ノードをそこへ戻せば必ず解ける（= 平面グラフとして可解であることが保証される）。
 */
export class MarionetteWorld {
  width = 0;
  height = 0;
  nodes: KnotNode[] = [];
  edges: KnotEdge[] = [];
  referenceLayout: GraphNode[] = [];
  crossingEdgeIndexPairs: ReadonlyArray<readonly [number, number]> = [];
  round = 1;
  lives = LIVES_START;
  score = 0;
  timeRemaining = BASE_ROUND_SECONDS;
  isOver = false;

  onRoundCleared: ((event: RoundClearedEvent) => void) | null = null;
  onLifeLost: ((event: LifeLostEvent) => void) | null = null;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  get crossingCount(): number {
    return this.crossingEdgeIndexPairs.length;
  }

  reset(): void {
    this.round = 1;
    this.lives = LIVES_START;
    this.score = 0;
    this.isOver = false;
    this.startRound();
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const scaleX = this.width > 0 ? width / this.width : 1;
    const scaleY = this.height > 0 ? height / this.height : 1;
    if (this.width > 0 && this.height > 0) {
      for (const node of this.nodes) {
        node.x *= scaleX;
        node.y *= scaleY;
      }
      for (const node of this.referenceLayout) {
        node.x *= scaleX;
        node.y *= scaleY;
      }
    }
    this.width = width;
    this.height = height;
  }

  setNodePosition(id: number, x: number, y: number): void {
    const node = this.nodes.find((n) => n.id === id);
    if (!node) return;
    const margin = node.radius;
    node.x = Math.min(Math.max(x, margin), Math.max(margin, this.width - margin));
    node.y = Math.min(Math.max(y, margin), Math.max(margin, this.height - margin));
  }

  findNodeAt(x: number, y: number): KnotNode | undefined {
    return this.nodes.find((n) => Math.hypot(n.x - x, n.y - y) <= n.radius + 8);
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.timeRemaining = Math.max(0, this.timeRemaining - deltaSeconds);
    this.crossingEdgeIndexPairs = findCrossings(this.nodes, this.edges);

    if (this.crossingCount === 0) {
      const bonus =
        CLEAR_BASE_POINTS +
        Math.round(this.timeRemaining * CLEAR_TIME_BONUS_PER_SECOND) +
        (this.nodes.length - INITIAL_NODE_COUNT) * CLEAR_POINTS_PER_EXTRA_NODE;
      this.score += bonus;
      this.round += 1;
      this.onRoundCleared?.({ round: this.round, score: this.score, bonus });
      this.startRound();
      return;
    }

    if (this.timeRemaining <= 0) {
      this.lives -= 1;
      this.onLifeLost?.({ livesRemaining: this.lives });
      if (this.lives <= 0) {
        this.isOver = true;
        return;
      }
      this.startRound();
    }
  }

  private startRound(): void {
    const nodeCount = nodeCountForRound(this.round);
    this.timeRemaining = timeLimitForRound(this.round);

    const graph = buildPlanarGraph(nodeCount, this.width, this.height);
    this.edges = graph.edges;
    this.referenceLayout = graph.nodes.map((node) => ({ ...node }));

    // 画面サイズに対する割合でスクランブル範囲を決める(固定px幅だと、コンストラクタ直後の
    // 1x1プレースホルダー盤面では範囲が潰れてしまい、その後の resize() によるスケーリングで
    // 座標が異常に巨大化してしまうため)。
    const minX = this.width * SCRAMBLE_MARGIN_RATIO;
    const maxX = this.width * (1 - SCRAMBLE_MARGIN_RATIO);
    const minY = this.height * SCRAMBLE_MARGIN_RATIO;
    const maxY = this.height * (1 - SCRAMBLE_MARGIN_RATIO);

    let scrambled: KnotNode[] = graph.nodes.map((node) => ({
      id: node.id,
      radius: NODE_RADIUS,
      x: randRange(minX, maxX),
      y: randRange(minY, maxY),
    }));

    // わざと交差させたいので、運悪く最初から解けてしまった場合は取り直す。
    for (let attempt = 0; attempt < MAX_RESCRAMBLE_ATTEMPTS; attempt++) {
      if (findCrossings(scrambled, graph.edges).length > 0) break;
      scrambled = graph.nodes.map((node) => ({
        id: node.id,
        radius: NODE_RADIUS,
        x: randRange(minX, maxX),
        y: randRange(minY, maxY),
      }));
    }

    this.nodes = scrambled;
    this.crossingEdgeIndexPairs = findCrossings(this.nodes, this.edges);
  }
}
