export interface Point {
  x: number;
  y: number;
}

export interface GraphNode extends Point {
  readonly id: number;
}

export interface GraphEdge {
  readonly a: number;
  readonly b: number;
}

export interface PlanarGraph {
  readonly nodes: GraphNode[];
  readonly edges: GraphEdge[];
}

interface Face {
  readonly a: number;
  readonly b: number;
  readonly c: number;
}

type RandomSource = () => number;

/**
 * 既存の面（三角形）の内部だけに新しい点を追加し、その面の3頂点とだけ結んでいく構成法。
 * 新しい辺は常にその面の中に収まるため、辺が端点以外で交差することのない
 * 平面グラフ（糸がもつれていない状態）が理論上必ず得られる。
 */
export function buildPlanarGraph(
  nodeCount: number,
  width: number,
  height: number,
  random: RandomSource = Math.random,
): PlanarGraph {
  if (nodeCount < 3) {
    throw new Error("nodeCount must be at least 3");
  }

  const marginX = width * 0.12;
  const marginY = height * 0.12;
  const nodes: GraphNode[] = [
    { id: 0, x: width / 2, y: marginY },
    { id: 1, x: marginX, y: height - marginY },
    { id: 2, x: width - marginX, y: height - marginY },
  ];

  const edgeKeys = new Set<string>();
  const edges: GraphEdge[] = [];
  const addEdge = (a: number, b: number): void => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ a, b });
  };

  addEdge(0, 1);
  addEdge(1, 2);
  addEdge(2, 0);

  let faces: Face[] = [{ a: 0, b: 1, c: 2 }];
  const nodeById = new Map<number, GraphNode>(nodes.map((node) => [node.id, node]));

  for (let nextId = 3; nextId < nodeCount; nextId++) {
    const faceIndex = Math.floor(random() * faces.length);
    const face = faces[faceIndex];
    const pa = nodeById.get(face.a);
    const pb = nodeById.get(face.b);
    const pc = nodeById.get(face.c);
    if (!pa || !pb || !pc) continue;

    // 重心座標をランダムに選び、常に重心寄りへ少し引き寄せることで
    // 新しい点が辺の上（頂点や既存の辺とちょうど重なる位置）に来ることを避ける。
    let u = random();
    let v = random();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    let w = 1 - u - v;
    const pull = 0.15;
    const centroid = 1 / 3;
    u = u * (1 - pull) + centroid * pull;
    v = v * (1 - pull) + centroid * pull;
    w = w * (1 - pull) + centroid * pull;

    const newNode: GraphNode = {
      id: nextId,
      x: pa.x * w + pb.x * u + pc.x * v,
      y: pa.y * w + pb.y * u + pc.y * v,
    };
    nodes.push(newNode);
    nodeById.set(nextId, newNode);

    addEdge(nextId, face.a);
    addEdge(nextId, face.b);
    addEdge(nextId, face.c);

    faces = faces.filter((_, index) => index !== faceIndex);
    faces.push(
      { a: nextId, b: face.a, c: face.b },
      { a: nextId, b: face.b, c: face.c },
      { a: nextId, b: face.c, c: face.a },
    );
  }

  return { nodes, edges };
}

function orientation(p: Point, q: Point, r: Point): -1 | 0 | 1 {
  const value = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  if (Math.abs(value) < 1e-9) return 0;
  return value > 0 ? 1 : -1;
}

function onSegment(a: Point, point: Point, b: Point): boolean {
  const epsilon = 1e-9;
  return (
    Math.min(a.x, b.x) - epsilon <= point.x &&
    point.x <= Math.max(a.x, b.x) + epsilon &&
    Math.min(a.y, b.y) - epsilon <= point.y &&
    point.y <= Math.max(a.y, b.y) + epsilon
  );
}

/** 線分 p1-p2 と p3-p4 が交差しているか（端点が一致するだけの接触は除く）。 */
export function segmentsIntersect(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const d1 = orientation(p3, p4, p1);
  const d2 = orientation(p3, p4, p2);
  const d3 = orientation(p1, p2, p3);
  const d4 = orientation(p1, p2, p4);

  if (d1 !== d2 && d3 !== d4 && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0) {
    return true;
  }

  if (d1 === 0 && onSegment(p3, p1, p4)) return true;
  if (d2 === 0 && onSegment(p3, p2, p4)) return true;
  if (d3 === 0 && onSegment(p1, p3, p2)) return true;
  if (d4 === 0 && onSegment(p1, p4, p2)) return true;

  return false;
}

/** 端点を共有しない辺どうしの交差ペア（辺の配列インデックス）をすべて返す。 */
export function findCrossings(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): ReadonlyArray<readonly [number, number]> {
  const positionById = new Map<number, GraphNode>(nodes.map((node) => [node.id, node]));
  const crossings: Array<readonly [number, number]> = [];

  for (let i = 0; i < edges.length; i++) {
    const edgeA = edges[i];
    const pa1 = positionById.get(edgeA.a);
    const pa2 = positionById.get(edgeA.b);
    if (!pa1 || !pa2) continue;

    for (let j = i + 1; j < edges.length; j++) {
      const edgeB = edges[j];
      if (
        edgeA.a === edgeB.a ||
        edgeA.a === edgeB.b ||
        edgeA.b === edgeB.a ||
        edgeA.b === edgeB.b
      ) {
        continue;
      }
      const pb1 = positionById.get(edgeB.a);
      const pb2 = positionById.get(edgeB.b);
      if (!pb1 || !pb2) continue;

      if (segmentsIntersect(pa1, pa2, pb1, pb2)) {
        crossings.push([i, j]);
      }
    }
  }

  return crossings;
}

export function countCrossings(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): number {
  return findCrossings(nodes, edges).length;
}
