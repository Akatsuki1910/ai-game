import assert from "node:assert/strict";
import { test } from "node:test";
import { GhostFrequencyWorld } from "./world.ts";

const DT = 1 / 60;

function stepFor(world: GhostFrequencyWorld, seconds: number): void {
  const steps = Math.ceil(seconds / DT);
  for (let i = 0; i < steps && !world.isOver; i++) world.step(DT);
}

function assertFinite(world: GhostFrequencyWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.purity), `${label}: purity`);
  assert.ok(
    Number.isFinite(world.ghostPosition.x) && Number.isFinite(world.ghostPosition.y),
    `${label}: ghost position`,
  );
}

test("起動直後はゴーストが画面中央付近にいて、ピュリティが満タンの状態で始まる", () => {
  const world = new GhostFrequencyWorld();

  assert.equal(world.round, 0);
  assert.equal(world.score, 0);
  assert.equal(world.purity, 1);
  assert.equal(world.isOver, false);
  assert.equal(world.playerX, 0.5);
  assert.equal(world.playerY, 0.5);
  assert.ok(world.ghostPosition.x === 0.5 && world.ghostPosition.y === 0.5, "開始位置は中央");
  assertFinite(world, "起動直後");
});

test("ゴーストの位置は常に0〜1の範囲に収まる", () => {
  const world = new GhostFrequencyWorld();

  for (let i = 0; i < 600; i++) {
    world.step(DT);
    const { x, y } = world.ghostPosition;
    assert.ok(x >= 0 && x <= 1, `x=${x} が範囲内`);
    assert.ok(y >= 0 && y <= 1, `y=${y} が範囲内`);
  }
});

test("演奏していない(手を置いていない)間は、ゴーストと重なっていてもスコアもピュリティも変化しない", () => {
  const world = new GhostFrequencyWorld();

  // 初期位置はゴーストと完全に重なっているが、setPerforming(true)を一度も呼んでいない
  // (=手を置いていない)ため、重なっているだけでは何も起きないはず。
  for (let i = 0; i < 300; i++) world.step(DT);

  assert.equal(world.isTracking, false, "手を置いていなければ捕捉中にはならない");
  assert.equal(world.score, 0, "演奏していない間はスコアが増えない");
  assert.equal(world.purity, 1, "演奏していない間はピュリティも変化しない");
  assertFinite(world, "未演奏のまま経過後");
});

test("ゴーストをずっと追い続けるとピュリティが満タンのままスコアが伸び続ける", () => {
  const world = new GhostFrequencyWorld();
  world.setPerforming(true);

  for (let i = 0; i < 300; i++) {
    const ghost = world.ghostPosition;
    world.setPlayerPosition(ghost.x, ghost.y);
    world.step(DT);
  }

  assert.equal(world.isTracking, true, "ぴったり重ねていれば捕捉中");
  assert.equal(world.purity, 1, "追従し続けている間はピュリティが満タンのまま");
  assert.ok(world.score > 0, "追従している間はスコアが増える");
  assert.equal(world.isOver, false);
  assertFinite(world, "追従継続中");
});

test("ゴーストから離れた位置に留まり続けるとピュリティが尽きてゲームオーバーになる", () => {
  const world = new GhostFrequencyWorld();
  world.setPerforming(true);
  world.setPlayerPosition(0, 0);

  // ゴーストの初期位置(中央)から離れた隅に固定し続ければ、常に許容半径の外になる。
  stepFor(world, 20);

  assert.equal(world.isOver, true, "外れ続けるとゲームオーバーになる");
  assert.equal(world.purity, 0, "ゲームオーバー時のピュリティは0");
  assert.equal(world.comboSeconds, 0, "外れている間はコンボがリセットされ続ける");
  assertFinite(world, "ゲームオーバー後");
});

test("演奏をやめて手を離すと、ゴーストから離れていてもピュリティの減少が止まる", () => {
  const world = new GhostFrequencyWorld();
  world.setPerforming(true);
  world.setPlayerPosition(0, 0);
  stepFor(world, 1);
  assert.ok(world.purity < 1, "演奏中に外れていればピュリティが減っている");

  const purityBeforeRelease = world.purity;
  world.setPerforming(false);
  stepFor(world, 1);

  assert.equal(world.purity, purityBeforeRelease, "手を離すとピュリティの減少が止まる");
});

test("ゲームオーバー後にstepしてもスコアやピュリティが変化しない", () => {
  const world = new GhostFrequencyWorld();
  world.setPerforming(true);
  world.setPlayerPosition(0, 0);
  stepFor(world, 20);
  assert.equal(world.isOver, true);

  const scoreAfterOver = world.score;
  const purityAfterOver = world.purity;
  world.step(DT);
  world.step(DT);

  assert.equal(world.score, scoreAfterOver, "ゲームオーバー後はスコアが変わらない");
  assert.equal(world.purity, purityAfterOver, "ゲームオーバー後はピュリティが変わらない");
});

test("フレーズを完走するとラウンドが進み、許容半径が狭くなる", () => {
  const world = new GhostFrequencyWorld();
  world.setPerforming(true);
  const toleranceAtRound0 = world.toleranceRadius;

  // 毎フレーム、その時点のゴースト位置にぴったり合わせ続けてフレーズを完走させる。
  for (let i = 0; i < 6000 && world.round === 0 && !world.isOver; i++) {
    const ghost = world.ghostPosition;
    world.setPlayerPosition(ghost.x, ghost.y);
    world.step(DT);
  }

  assert.equal(world.isOver, false);
  assert.equal(world.round, 1, "フレーズを完走すると次のラウンドに進む");
  assert.ok(
    world.toleranceRadius < toleranceAtRound0,
    "ラウンドが進むと許容半径が狭くなり難しくなる",
  );
  assertFinite(world, "ラウンドクリア後");
});

test("reset() で初期状態に戻る", () => {
  const world = new GhostFrequencyWorld();
  world.setPerforming(true);
  world.setPlayerPosition(0, 0);
  stepFor(world, 20);
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.round, 0);
  assert.equal(world.score, 0);
  assert.equal(world.purity, 1);
  assert.equal(world.isOver, false);
  assert.equal(world.playerX, 0.5);
  assert.equal(world.playerY, 0.5);
  assert.equal(world.isPerforming, false, "reset後は演奏状態もfalseに戻る");
});
