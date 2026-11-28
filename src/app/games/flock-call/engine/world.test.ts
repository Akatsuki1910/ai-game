import assert from "node:assert/strict";
import { test } from "node:test";
import { FlockCallWorld, INITIAL_BIRD_COUNT } from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function assertFinite(world: FlockCallWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  for (const bird of world.birds) {
    assert.ok(Number.isFinite(bird.x) && Number.isFinite(bird.y), `${label}: bird position`);
    assert.ok(Number.isFinite(bird.vx) && Number.isFinite(bird.vy), `${label}: bird velocity`);
  }
  assert.ok(
    Number.isFinite(world.callPoint.x) && Number.isFinite(world.callPoint.y),
    `${label}: callPoint`,
  );
  assert.ok(Number.isFinite(world.gate.gapCenterY), `${label}: gate`);
  assert.ok(Number.isFinite(world.hawk.x) && Number.isFinite(world.hawk.y), `${label}: hawk`);
}

test("起動直後に群れ・ゲート・コールポイントが揃っている", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);

  assert.equal(world.birds.length, INITIAL_BIRD_COUNT, "初期の群れサイズ");
  assert.equal(world.score, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.gate.gapHalfHeight > 0, "ゲートの隙間が設定されている");
  assert.ok(world.gate.x > 0 && world.gate.x < WIDTH, "ゲートは画面内にある");
  assertFinite(world, "起動直後");
});

test("呼び声(コールポイント)から遠い個体は呼び声へ引き寄せられる", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);
  world.hawk.isActive = false;
  world.hawk.cooldownRemaining = 999;

  const bird = { id: 9001, x: 50, y: 50, vx: 0, vy: 0 };
  world.birds = [bird];
  world.setCallPoint(900, 500);

  const initialDistance = Math.hypot(world.callPoint.x - bird.x, world.callPoint.y - bird.y);

  for (let i = 0; i < 180; i++) world.step(FRAME);

  const finalDistance = Math.hypot(world.callPoint.x - bird.x, world.callPoint.y - bird.y);
  assert.ok(
    finalDistance < initialDistance * 0.4,
    `呼び声に近づいている (initial=${initialDistance}, final=${finalDistance})`,
  );
  assertFinite(world, "呼び声への追従後");
});

test("ゲートの隙間を通過すると得点が入り、左側へ再出現する", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);
  world.hawk.isActive = false;
  world.hawk.cooldownRemaining = 999;

  const bird = {
    id: 9002,
    x: world.gate.x - 2,
    y: world.gate.gapCenterY,
    vx: 240,
    vy: 0,
  };
  world.birds = [bird];
  world.setCallPoint(bird.x, bird.y);

  world.step(FRAME);

  assert.equal(world.score, 1, "隙間を通過して得点が入る");
  assert.equal(world.birds.length, 1, "通過した個体は失われない");
  assert.ok(world.birds[0].x < world.gate.x, "画面左側へ再出現する");
  assertFinite(world, "ゲート通過後");
});

test("ゲートの隙間を外して通過すると個体を失い、全滅するとゲームオーバーになる", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);
  world.hawk.isActive = false;
  world.hawk.cooldownRemaining = 999;

  const outsideY = world.gate.gapCenterY + world.gate.gapHalfHeight + 50;
  const bird = {
    id: 9003,
    x: world.gate.x - 2,
    y: outsideY,
    vx: 240,
    vy: 0,
  };
  world.birds = [bird];
  world.setCallPoint(bird.x, bird.y);

  world.step(FRAME);

  assert.equal(world.score, 0, "隙間を外した通過では得点が入らない");
  assert.equal(world.birds.length, 0, "壁に当たった個体は群れから失われる");
  assert.equal(world.isOver, true, "最後の個体を失うとゲームオーバーになる");

  // 終了後に進めても壊れない
  world.step(FRAME);
  assertFinite(world, "ゲームオーバー後");

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.score, 0);
  assert.equal(world.birds.length, INITIAL_BIRD_COUNT, "リセットで群れが最初から揃う");
});

test("鷹が接近すると個体は強く逃げる方向へ動く", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);

  const bird = { id: 9004, x: 300, y: 300, vx: 0, vy: 0 };
  world.birds = [bird];
  world.setCallPoint(bird.x, bird.y); // 呼び声の影響を打ち消す

  world.hawk = {
    x: bird.x + 30,
    y: bird.y,
    vx: 0,
    vy: 0,
    isActive: true,
    timeRemaining: 5,
    cooldownRemaining: 0,
  };

  const before = Math.hypot(bird.x - world.hawk.x, bird.y - world.hawk.y);
  world.step(FRAME);
  const after = Math.hypot(bird.x - world.hawk.x, bird.y - world.hawk.y);

  assert.ok(bird.x < 300, "鷹から離れる方向(左)へ動く");
  assert.ok(after > before, "鷹との距離が広がる");
  assertFinite(world, "鷹回避後");
});

test("上下の境界で跳ね返る", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);

  const bird = { id: 9005, x: WIDTH / 2, y: 25, vx: 0, vy: -500 };
  world.birds = [bird];
  world.setCallPoint(bird.x, bird.y);
  world.hawk.isActive = false;
  world.hawk.cooldownRemaining = 999;

  world.step(FRAME);

  assert.ok(bird.y >= 24, "上端でクランプされる");
  assert.ok(bird.vy > 0, "上端で跳ね返って下向きの速度になる");
  assertFinite(world, "境界反射後");
});

test("画面サイズが変わっても群れ・コールポイント・ゲートが画面内に収まる", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);

  // PC横長 → スマホ縦長
  world.resize(375, 720);

  assert.ok(world.callPoint.x >= 0 && world.callPoint.x <= 375, "コールポイントが画面内");
  assert.ok(world.callPoint.y >= 0 && world.callPoint.y <= 720, "コールポイントが画面内");
  assert.ok(world.gate.x >= 0 && world.gate.x <= 375, "ゲートが画面内");

  for (let i = 0; i < 60; i++) world.step(FRAME);

  for (const bird of world.birds) {
    assert.ok(bird.x >= -1 && bird.x <= 376, "個体が画面内に留まる(x)");
    assert.ok(bird.y >= -1 && bird.y <= 721, "個体が画面内に留まる(y)");
  }
  assertFinite(world, "リサイズ後");
});

test("長時間遊んでも座標・スコアが有限値のまま壊れない", () => {
  const world = new FlockCallWorld(WIDTH, HEIGHT);

  for (let i = 0; i < 600 && !world.isOver; i++) {
    const angle = i * 0.07;
    world.setCallPoint(
      world.width / 2 + Math.cos(angle) * world.width * 0.3,
      world.height / 2 + Math.sin(angle) * world.height * 0.3,
    );
    world.step(FRAME);
    assertFinite(world, `長時間プレイ中 (frame=${i})`);
  }
});
