import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildPlanarGraph,
  countCrossings,
  findCrossings,
  segmentsIntersect,
} from "./planarGraph.ts";

const WIDTH = 960;
const HEIGHT = 540;

test("buildPlanarGraph は端点以外で交差しない配置を返す（平面グラフであることの保証）", () => {
  for (let nodeCount = 3; nodeCount <= 13; nodeCount++) {
    const graph = buildPlanarGraph(nodeCount, WIDTH, HEIGHT);
    assert.equal(
      countCrossings(graph.nodes, graph.edges),
      0,
      `nodeCount=${nodeCount} で生成直後の配置に交差がない`,
    );
  }
});

test("buildPlanarGraph のノード数・辺数・整合性", () => {
  for (let nodeCount = 3; nodeCount <= 13; nodeCount++) {
    const graph = buildPlanarGraph(nodeCount, WIDTH, HEIGHT);

    assert.equal(graph.nodes.length, nodeCount);
    // 最初の三角形で3辺、以後ノードを1つ足すごとに3辺ずつ増える構成法。
    assert.equal(graph.edges.length, 3 + 3 * (nodeCount - 3));

    const ids = new Set(graph.nodes.map((n) => n.id));
    for (const edge of graph.edges) {
      assert.ok(ids.has(edge.a), `辺の端点 ${edge.a} が存在するノードを指す`);
      assert.ok(ids.has(edge.b), `辺の端点 ${edge.b} が存在するノードを指す`);
      assert.notEqual(edge.a, edge.b, "自己ループがない");
    }

    const edgeKeys = new Set(
      graph.edges.map((e) => (e.a < e.b ? `${e.a}:${e.b}` : `${e.b}:${e.a}`)),
    );
    assert.equal(edgeKeys.size, graph.edges.length, "重複する辺がない");
  }
});

test("buildPlanarGraph はノード数が2以下だと例外を投げる", () => {
  assert.throws(() => buildPlanarGraph(2, WIDTH, HEIGHT));
});

test("segmentsIntersect: X字に交差する線分は交差と判定する", () => {
  const result = segmentsIntersect(
    { x: 0, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
    { x: 10, y: 0 },
  );
  assert.equal(result, true);
});

test("segmentsIntersect: 平行で重ならない線分は交差と判定しない", () => {
  const result = segmentsIntersect(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 5 },
    { x: 10, y: 5 },
  );
  assert.equal(result, false);
});

test("findCrossings: 端点を共有する辺どうしは交差として数えない", () => {
  // 0-1, 1-2 は頂点1を共有している。1を挟んで鋭角に折れていても交差扱いにしない。
  const nodes = [
    { id: 0, x: 0, y: 0 },
    { id: 1, x: 10, y: 0 },
    { id: 2, x: 0, y: 5 },
  ];
  const edges = [
    { a: 0, b: 1 },
    { a: 1, b: 2 },
  ];
  assert.equal(findCrossings(nodes, edges).length, 0);
});

test("findCrossings: 独立した2辺が交差すれば検出する", () => {
  const nodes = [
    { id: 0, x: 0, y: 0 },
    { id: 1, x: 10, y: 10 },
    { id: 2, x: 0, y: 10 },
    { id: 3, x: 10, y: 0 },
  ];
  const edges = [
    { a: 0, b: 1 },
    { a: 2, b: 3 },
  ];
  const crossings = findCrossings(nodes, edges);
  assert.equal(crossings.length, 1);
  assert.deepEqual(crossings[0], [0, 1]);
});
