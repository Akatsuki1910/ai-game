import assert from "node:assert/strict";
import { test } from "node:test";
import { PinAlleyWorld, TOTAL_THROWS } from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function assertFinite(world: PinAlleyWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.ball.x) && Number.isFinite(world.ball.y), `${label}: ball位置`);
  for (const pin of world.pins) {
    assert.ok(Number.isFinite(pin.x) && Number.isFinite(pin.y), `${label}: ピン位置`);
  }
}

/** ピンの手前からボールを真っ直ぐ(横ブレ無し)に投げ込む。狙いの精度を数値で直接作るテスト用ヘルパー。 */
function launchStraightDown(world: PinAlleyWorld, startX: number): void {
  world.laneBreak = 0;
  world.selectedSpin = "straight";
  world.ball = { x: startX, y: world.height * 0.9, vx: 0, vy: -400 };
  world.phase = "rolling";
}

function rollUntilAiming(world: PinAlleyWorld, maxFrames = 600): void {
  for (let i = 0; i < maxFrames && world.phase === "rolling"; i++) {
    world.step(FRAME);
  }
  assert.equal(world.phase, "aiming", "投球が有限フレームで決着する");
}

test("起動直後はピンが10本立ち、構え待ち状態になっている", () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);

  assert.equal(world.pins.length, 10, "10本のピンが並ぶ");
  assert.ok(
    world.pins.every((pin) => pin.isStanding),
    "全ピンが立っている",
  );
  assert.equal(world.phase, "aiming");
  assert.equal(world.score, 0);
  assert.equal(world.throwsUsed, 0);
  assert.equal(world.isOver, false);
});

test("十分に引いて離すと投球が始まり、引きが足りないと構え直しになる", () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);

  // 引きが小さい(閾値未満)場合はキャンセルされ、構え続ける
  world.startAim(world.ball.x, world.ball.y + 5);
  world.release();
  assert.equal(world.phase, "aiming", "引きが足りないと投球されない");
  assert.equal(world.ball.vy, 0);

  // 十分に下へ引いて離すと前方(ピン側)へ速度が乗る
  world.startAim(world.ball.x, world.ball.y + 80);
  world.release();
  assert.equal(world.phase, "rolling", "十分に引けば投球される");
  assert.ok(world.ball.vy < 0, "ピン側(y減少方向)へ進む");
});

test("ピン中央のポケットを直撃すると全ピンが連鎖して倒れ、ストライクになる", () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);
  const headpin = world.pins[0];

  launchStraightDown(world, headpin.x);

  const results: Array<{ knockedCount: number; isStrike: boolean }> = [];
  world.onThrowSettled = (event) => results.push(event);

  rollUntilAiming(world);

  assert.equal(results.length, 1, "1回の投球で決着する");
  assert.equal(results[0].knockedCount, 10, "センターポケット直撃は全倒し");
  assert.equal(results[0].isStrike, true);
  assert.equal(world.score, 10 * 10 + 1 * 25, "ストライク分のボーナスが乗る");
  assert.equal(world.combo, 1);
  assert.equal(world.throwsUsed, 1);
  assert.ok(
    world.pins.every((pin) => pin.isStanding),
    "次の投球用に新しいラックが立っている",
  );
});

test("端のピンだけを弾くと一部しか倒れず、ストライクにならない", () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);
  const backRow = world.pins.filter((p) => p.y === Math.min(...world.pins.map((q) => q.y)));
  const cornerPin = backRow[0];

  launchStraightDown(world, cornerPin.x);

  const results: Array<{ knockedCount: number; isStrike: boolean }> = [];
  world.onThrowSettled = (event) => results.push(event);

  rollUntilAiming(world);

  assert.equal(results.length, 1, "投球が決着している");
  const [result] = results;
  assert.ok(result.knockedCount >= 1, "少なくとも直撃したピンは倒れる");
  assert.ok(result.knockedCount < 10, "角だけの直撃では全倒しにならない");
  assert.equal(result.isStrike, false);
  assert.equal(world.combo, 0);
});

test("レーン外(ガター)に出すとピンは1本も倒れずスコアが入らない", () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);

  world.ball = { x: world.laneLeft - 50, y: world.height * 0.6, vx: 0, vy: -400 };
  world.phase = "rolling";

  const results: Array<{ knockedCount: number; isGutter: boolean }> = [];
  world.onThrowSettled = (event) => results.push(event);

  rollUntilAiming(world);

  assert.equal(results.length, 1, "投球が決着している");
  const [result] = results;
  assert.ok(result.isGutter, "ガター判定になる");
  assert.equal(result.knockedCount, 0);
  assert.equal(world.score, 0);
  assert.ok(
    world.pins.every((pin) => pin.isStanding),
    "ガターではピンが倒れない",
  );
});

test("フック(spin)を選ぶとレーンブレイクと逆方向に補正がかかる", () => {
  const straightWorld = new PinAlleyWorld(WIDTH, HEIGHT);
  straightWorld.laneBreak = 30; // 右に流れるレーン条件を固定して再現性を持たせる
  straightWorld.selectedSpin = "straight";
  straightWorld.ball = {
    x: straightWorld.width * 0.5,
    y: straightWorld.height * 0.9,
    vx: 0,
    vy: -400,
  };
  straightWorld.phase = "rolling";
  straightWorld.step(0.5);

  const hookWorld = new PinAlleyWorld(WIDTH, HEIGHT);
  hookWorld.laneBreak = 30;
  hookWorld.selectedSpin = "hook-left";
  hookWorld.ball = { x: hookWorld.width * 0.5, y: hookWorld.height * 0.9, vx: 0, vy: -400 };
  hookWorld.phase = "rolling";
  hookWorld.step(0.5);

  assert.ok(
    hookWorld.ball.vx < straightWorld.ball.vx,
    "左フックを選ぶと右への流れが打ち消され、直進より左寄りの速度になる",
  );
});

test("プレースホルダーサイズ(1,1)から実サイズへ初期化しても、ボールが画面比率どおりの位置に来る", () => {
  // UI側は useElementSize の実測前に new PinAlleyWorld(1, 1) で仮生成し、後から resize()
  // で実サイズを反映する。ボールの開始位置は「比率」と「画面下からの固定px」の大きい方を
  // 採る式なので、単純な比例スケールでは仮サイズ時点の判定結果に固定されてしまい、
  // 実サイズでの位置とずれる(過去に実際に起きた不具合)。resize() 自体で作り直す実装になって
  // いることをここで固定する。
  const placeholder = new PinAlleyWorld(1, 1);
  placeholder.resize(WIDTH, HEIGHT);

  const direct = new PinAlleyWorld(WIDTH, HEIGHT);

  assert.equal(
    placeholder.ball.x,
    direct.ball.x,
    "ボールのx位置が最初から実サイズで作った場合と一致する",
  );
  assert.equal(
    placeholder.ball.y,
    direct.ball.y,
    "ボールのy位置が最初から実サイズで作った場合と一致する",
  );
});

test(`${TOTAL_THROWS}投終えるとゲームが終了し、リセットで最初から遊べる`, () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);

  for (let i = 0; i < TOTAL_THROWS; i++) {
    assert.equal(world.isOver, false, `投球${i + 1}回目の前はまだ終了していない`);
    world.ball = { x: world.laneLeft - 50, y: world.height * 0.6, vx: 0, vy: -400 };
    world.phase = "rolling";
    rollUntilAiming(world);
    assertFinite(world, `投球${i + 1}回目後`);
  }

  assert.equal(world.isOver, true, "規定投球数に達すると終了する");
  assert.equal(world.throwsUsed, TOTAL_THROWS);

  world.reset();
  assert.equal(world.isOver, false);
  assert.equal(world.score, 0);
  assert.equal(world.throwsUsed, 0);
  assert.ok(world.pins.every((pin) => pin.isStanding));
});

test("画面サイズが変わってもボール・ピンが有限の値を保ち、レーン内に収まる", () => {
  const world = new PinAlleyWorld(WIDTH, HEIGHT);

  world.resize(390, 780); // PC横長 → スマホ縦長
  assertFinite(world, "リサイズ直後");
  for (const pin of world.pins) {
    assert.ok(pin.x >= 0 && pin.x <= 390, "ピンが画面内に収まる");
  }

  world.startAim(world.ball.x, world.ball.y + 80);
  world.release();
  for (let i = 0; i < 30; i++) world.step(FRAME);
  assertFinite(world, "リサイズ後の投球中");
});
