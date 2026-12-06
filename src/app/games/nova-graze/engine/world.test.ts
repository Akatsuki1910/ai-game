import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BASE_AIMED_INTERVAL,
  BASE_RADIAL_INTERVAL,
  BOSS_POSITION,
  bossHpForWave,
  computeArenaLayout,
  GRAZE_DISTANCE,
  GRAZE_SCORE,
  HIT_DISTANCE,
  NovaWorld,
  OVERDRIVE_SCORE,
  PLAYER_BOUND_RADIUS,
  RADIAL_COUNT_BASE,
  START_LIVES,
  toLogicalPoint,
  toScreenPoint,
  WAVE_CLEAR_BONUS,
} from "./world.ts";

// 観点メモ:
// - 権限拒否・キャッシュの陳腐化: このエンジンはクライアント内の純粋なゲーム状態機械で
//   認証や外部キャッシュを持たないため対象外。
// - 非同期の競合: step()/各メソッドは同期呼び出しのみで非同期処理を持たないため対象外。
// - 操作の中断・再入: 一時停止はGameLoop側(呼び出し元)の責務でstep自体を呼ばないことで
//   実現されるため、ここでは「ゲームオーバー後の再入(reset)」を対象として検証する。

const FRAME = 1 / 60;

function assertFinite(world: NovaWorld, label: string): void {
  assert.ok(Number.isFinite(world.playerPos.x), `${label}: playerPos.x`);
  assert.ok(Number.isFinite(world.playerPos.y), `${label}: playerPos.y`);
  assert.ok(Number.isFinite(world.score), `${label}: score`);
}

test("起動直後の初期状態", () => {
  const world = new NovaWorld();
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.wave, 1);
  assert.equal(world.bossHp, bossHpForWave(1));
  assert.equal(world.isOver, false);
  assert.equal(world.overdriveCharge, 0);
  assert.equal(world.isOverdriveReady, false);
  assert.deepEqual(world.bullets, [], "開始時は弾が0件(空リスト)");
});

test("境界値: 自機の位置はPLAYER_BOUND_RADIUSを超えてクランプされる", () => {
  const world = new NovaWorld();
  world.setPlayerPosition(100, 100);
  const dist = Math.hypot(world.playerPos.x, world.playerPos.y);
  assert.ok(Math.abs(dist - PLAYER_BOUND_RADIUS) < 1e-9, "可動範囲の縁にクランプされる");
});

test("境界値: 範囲内の位置はそのまま反映される", () => {
  const world = new NovaWorld();
  world.setPlayerPosition(0.1, 0.2);
  assert.ok(Math.abs(world.playerPos.x - 0.1) < 1e-9);
  assert.ok(Math.abs(world.playerPos.y - 0.2) < 1e-9);
});

test("斜め移動も直線移動と同じ速さになる(軸ベクトルを正規化している)", () => {
  const diagonal = new NovaWorld();
  diagonal.setMoveAxis(1, 1);
  diagonal.step(FRAME);
  const diagonalDist = Math.hypot(diagonal.playerPos.x - 0, diagonal.playerPos.y - 0.5);

  const straight = new NovaWorld();
  straight.setMoveAxis(1, 0);
  straight.step(FRAME);
  const straightDist = Math.hypot(straight.playerPos.x - 0, straight.playerPos.y - 0.5);

  assert.ok(Math.abs(diagonalDist - straightDist) < 1e-9, "斜めでも移動距離が変わらない");
});

test("時限式に放射状の弾幕(ラジアルバースト)がボス位置から発生する", () => {
  const world = new NovaWorld();
  world.step(BASE_RADIAL_INTERVAL);
  assert.ok(world.bullets.length >= RADIAL_COUNT_BASE, "1バースト分の弾が発生する");
  for (const bullet of world.bullets.slice(0, RADIAL_COUNT_BASE)) {
    assert.ok(Math.abs(bullet.x - BOSS_POSITION.x) < 1e-9, "発生位置はボスのx座標");
    assert.ok(Math.abs(bullet.y - BOSS_POSITION.y) < 1e-9, "発生位置はボスのy座標");
  }
});

test("ボスの間際(HIT〜GRAZEの間)でバーストを受けると一斉にグレイズしてスコアとオーバードライブが増える", () => {
  const world = new NovaWorld();
  const grazeSpot = (HIT_DISTANCE + GRAZE_DISTANCE) / 2;
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y + grazeSpot);

  world.step(BASE_RADIAL_INTERVAL);

  assert.ok(world.bullets.length > 0, "弾が発生している");
  const grazedCount = world.bullets.filter((bullet) => bullet.grazed).length;
  assert.ok(grazedCount >= RADIAL_COUNT_BASE, "バースト全弾が同時にグレイズされる");
  assert.equal(world.overdriveCharge, 1, "十分な数をグレイズするとオーバードライブが満タンになる");
  assert.ok(world.score >= grazedCount * GRAZE_SCORE, "グレイズ件数分のスコアが加算されている");
  assert.equal(world.lives, START_LIVES, "グレイズはダメージではないのでライフは減らない");
});

test("一度グレイズした狙い撃ち弾は、その後自機の位置を直撃してもダメージにならない", () => {
  // 狙い撃ち弾は発生直後の自機の位置へまっすぐ飛んでくるため、発生時にグレイズ距離で
  // かすった弾が、移動しない自機にそのまま衝突する(=少し後にHIT距離まで接近する)ことがある。
  // 「かすって、やり過ごした」弾が結局当たるのは理不尽なため、当たらないことを保証する。
  const world = new NovaWorld();
  const grazeSpot = (HIT_DISTANCE + GRAZE_DISTANCE) / 2;
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y + grazeSpot);

  world.step(BASE_AIMED_INTERVAL); // 狙い撃ち弾が1発、自機のこの位置へ向けて発生する
  const aimedBullet = world.bullets.find((bullet) => bullet.kind === "aimed");
  assert.ok(aimedBullet, "狙い撃ち弾が発生している");
  assert.equal(aimedBullet?.grazed, true, "発生直後にグレイズ済みになっている");
  assert.equal(world.lives, START_LIVES, "グレイズした時点ではダメージはない");

  // 弾がまっすぐ自機の位置まで飛んでくるのに十分な時間だけ進める。
  for (let i = 0; i < 60 && !world.isOver; i++) world.step(FRAME);

  assert.equal(world.lives, START_LIVES, "グレイズ済みの弾は後から当たってもダメージにならない");
});

test("既にグレイズ済みの弾は同じ接近で二重にスコアを稼げない", () => {
  const world = new NovaWorld();
  const grazeSpot = (HIT_DISTANCE + GRAZE_DISTANCE) / 2;
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y + grazeSpot);
  world.step(BASE_RADIAL_INTERVAL);
  const scoreAfterFirstGraze = world.score;
  const chargeAfterFirstGraze = world.overdriveCharge;

  // 弾は動かず自機も動かないよう極小のdeltaでもう一度stepしても、
  // 既にgrazed=trueの弾からは再加算されない。
  world.step(1e-6);

  assert.ok(
    world.score - scoreAfterFirstGraze < 1,
    "既にグレイズ済みの弾からは再度スコアが入らない(わずかな生存トリクル分のみ)",
  );
  assert.equal(world.overdriveCharge, chargeAfterFirstGraze, "充填量も変わらない");
});

test("ボス位置そのものに自機がいるとダメージ(HIT)になる", () => {
  const world = new NovaWorld();
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y);

  world.step(BASE_RADIAL_INTERVAL);

  assert.equal(world.lives, START_LIVES - 1, "ボス直上はHIT判定でライフが減る");
  assert.ok(world.invulnTimer > 0, "被弾後は無敵時間が入る");
});

test("無敵時間中は同時に複数弾が当たっても1回分のダメージで済む", () => {
  const world = new NovaWorld();
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y);
  world.step(BASE_RADIAL_INTERVAL); // 1バースト(10発以上)が同時にヒット位置で発生する
  assert.equal(world.lives, START_LIVES - 1, "同時ヒットはまとめて1回分のダメージ");
});

test("オーバードライブが満ちていない状態では発射できない", () => {
  const world = new NovaWorld();
  assert.equal(world.fireOverdrive(), false);
  assert.equal(world.bossHp, bossHpForWave(1), "発射できなければボスのHPは減らない");
});

test("オーバードライブ発射で弾を一掃してボスへダメージを与え、スコアが増える", () => {
  const world = new NovaWorld();
  const grazeSpot = (HIT_DISTANCE + GRAZE_DISTANCE) / 2;
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y + grazeSpot);
  world.step(BASE_RADIAL_INTERVAL);
  assert.equal(world.isOverdriveReady, true);
  const scoreBefore = world.score;
  const bossHpBefore = world.bossHp;

  const fired = world.fireOverdrive();

  assert.equal(fired, true);
  assert.deepEqual(world.bullets, [], "発射すると弾幕が一掃される");
  assert.equal(world.overdriveCharge, 0, "発射後はゲージが空になる");
  assert.equal(world.bossHp, bossHpBefore - 1, "ボスのHPが1減る");
  assert.equal(world.score, scoreBefore + OVERDRIVE_SCORE, "発射ボーナスが加算される");
});

test("ボスのHPを0まで削るとウェーブが進み、クリアボーナスが入ってHPが回復する", () => {
  const world = new NovaWorld();
  const grazeSpot = (HIT_DISTANCE + GRAZE_DISTANCE) / 2;
  const startingWave = world.wave;
  const startingBossHpMax = bossHpForWave(startingWave);

  for (let shot = 0; shot < startingBossHpMax; shot++) {
    world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y + grazeSpot);
    // タイマーをリセットしてから再度1バースト分進め、確実にグレイズさせる。
    world.step(BASE_RADIAL_INTERVAL + BASE_AIMED_INTERVAL);
    const scoreBefore = world.score;
    assert.equal(world.fireOverdrive(), true, `${shot + 1}回目の発射`);
    if (shot < startingBossHpMax - 1) {
      assert.equal(world.wave, startingWave, "HPが残っている間はウェーブが変わらない");
    } else {
      assert.equal(world.wave, startingWave + 1, "HPが尽きるとウェーブが進む");
      assert.equal(world.bossHp, bossHpForWave(startingWave + 1), "次ウェーブ分のHPに回復する");
      assert.ok(world.score >= scoreBefore + WAVE_CLEAR_BONUS, "クリアボーナスが加算される");
    }
  }
});

test("ライフが0になるとゲームオーバーになり、以後は状態が変化しない", () => {
  const world = new NovaWorld();
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y);

  for (let i = 0; i < START_LIVES && !world.isOver; i++) {
    world.step(BASE_RADIAL_INTERVAL);
  }

  assert.equal(world.isOver, true, `${START_LIVES}回ヒットするとゲームオーバー`);
  const scoreAtOver = world.score;
  const livesAtOver = world.lives;

  world.step(FRAME);
  world.setPlayerPosition(0, 0);
  world.setMoveAxis(1, 0);
  assert.equal(world.fireOverdrive(), false, "ゲームオーバー後は発射できない");
  assert.equal(world.score, scoreAtOver, "ゲームオーバー後はスコアが動かない");
  assert.equal(world.lives, livesAtOver, "ゲームオーバー後はライフが動かない");
  assert.equal(world.playerPos.y, BOSS_POSITION.y, "ゲームオーバー後は位置操作も効かない");
});

test("再入: リセットで初期状態に戻り、再び遊び始められる", () => {
  const world = new NovaWorld();
  world.setPlayerPosition(BOSS_POSITION.x, BOSS_POSITION.y);
  for (let i = 0; i < START_LIVES && !world.isOver; i++) {
    world.step(BASE_RADIAL_INTERVAL);
  }
  assert.equal(world.isOver, true);

  world.reset();

  assert.equal(world.isOver, false);
  assert.equal(world.lives, START_LIVES);
  assert.equal(world.score, 0);
  assert.equal(world.wave, 1);
  assert.deepEqual(world.bullets, []);
  assert.equal(world.overdriveCharge, 0);
});

test("長時間、何も操作せず放置しても数値は破綻しない(NaN/Infinityにならない)", () => {
  const world = new NovaWorld();
  for (let i = 0; i < 60 * 30 && !world.isOver; i++) {
    world.step(FRAME);
    assertFinite(world, "長時間放置");
  }
});

test("レイアウトの往復変換: 論理座標→画面座標→論理座標が一致する", () => {
  const layout = computeArenaLayout(1200, 800);
  assert.ok(layout.radius > 0);
  const logical = { x: 0.3, y: -0.4 };
  const screen = toScreenPoint(logical, layout);
  const roundTripped = toLogicalPoint(screen.x, screen.y, layout);
  assert.ok(Math.abs(roundTripped.x - logical.x) < 1e-9);
  assert.ok(Math.abs(roundTripped.y - logical.y) < 1e-9);
});

test("エラー/失敗: 半径0のレイアウトでも座標変換が破綻しない", () => {
  const layout = { centerX: 10, centerY: 10, radius: 0 };
  const result = toLogicalPoint(50, 50, layout);
  assert.deepEqual(result, { x: 0, y: 0 });
});
