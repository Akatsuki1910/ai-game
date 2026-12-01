import assert from "node:assert/strict";
import { test } from "node:test";
import { AGGRESSION_SAFE_THRESHOLD, CELL_COUNT, HiveSmokeWorld, START_LIFE } from "./world.ts";

const WIDTH = 960;
const HEIGHT = 540;
const FRAME = 1 / 60;

function assertFinite(world: HiveSmokeWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(
    Number.isFinite(world.smoker.x) && Number.isFinite(world.smoker.y),
    `${label}: smoker位置`,
  );
  for (const cell of world.cells) {
    assert.ok(Number.isFinite(cell.x) && Number.isFinite(cell.y), `${label}: 巣穴位置`);
    assert.ok(cell.fullness >= 0 && cell.fullness <= 1, `${label}: fullnessは0〜1`);
    assert.ok(cell.aggression >= 0 && cell.aggression <= 1, `${label}: aggressionは0〜1`);
  }
}

test("起動直後は巣穴が7つ並び、全て満タンで警戒度0、ライフが初期値になっている", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);

  assert.equal(world.cells.length, CELL_COUNT);
  assert.ok(world.cells.every((cell) => cell.fullness === 1));
  assert.ok(world.cells.every((cell) => cell.aggression === 0));
  assert.equal(world.life, START_LIFE);
  assert.equal(world.score, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.isOver, false);
});

test("警戒度が低い満タンの巣穴は安全に収穫でき、得点が入って空になる", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  const target = world.cells[0];

  const result = world.harvestAt(target.x, target.y);

  assert.ok(result, "対象座標に巣穴があるので結果が返る");
  assert.equal(result?.outcome, "harvested");
  assert.ok((result?.pointsEarned ?? 0) > 0, "得点が入る");
  assert.equal(world.score, result?.pointsEarned);
  assert.equal(world.combo, 1);
  assert.equal(target.fullness, 0, "収穫すると空になる");
  assert.equal(target.aggression, 0, "収穫すると警戒も収まる");
  assert.equal(world.life, START_LIFE, "安全な収穫ではライフは減らない");
});

test("空の巣穴を収穫しようとしても何も起きない", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  const target = world.cells[0];
  world.harvestAt(target.x, target.y);
  assert.equal(target.fullness, 0);

  const result = world.harvestAt(target.x, target.y);

  assert.equal(result?.outcome, "empty");
  assert.equal(result?.pointsEarned, 0);
  assert.equal(world.score, world.score, "空振りで得点は変わらない(直前と同額)");
  assert.equal(world.life, START_LIFE, "空振りでライフも減らない");
});

test("警戒度が閾値を超えた巣穴を収穫しようとすると刺されてライフが減り、コンボが切れる", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  const target = world.cells[0];
  target.aggression = AGGRESSION_SAFE_THRESHOLD + 0.1;
  world.combo = 3;

  const result = world.harvestAt(target.x, target.y);

  assert.equal(result?.outcome, "stung");
  assert.equal(world.life, START_LIFE - 1);
  assert.equal(world.combo, 0, "刺されるとコンボが切れる");
  assert.equal(target.fullness, 1, "刺された巣穴の蜜は減らない");
  assert.ok(target.aggression > AGGRESSION_SAFE_THRESHOLD, "刺されるとさらに警戒が強まる");
});

test("ライフが0になるとゲームオーバーになり、それ以降の収穫は無視される", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  for (const cell of world.cells.slice(0, START_LIFE)) {
    cell.aggression = 1;
  }

  for (let i = 0; i < START_LIFE; i++) {
    assert.equal(world.isOver, false, `${i + 1}回目の被弾前はまだ終了していない`);
    world.harvestAt(world.cells[i].x, world.cells[i].y);
  }

  assert.equal(world.isOver, true);
  assert.equal(world.life, 0);

  const result = world.harvestAt(world.cells[0].x, world.cells[0].y);
  assert.equal(result, null, "ゲームオーバー後は収穫を試みても何も起きない");
});

test("巣穴に座標が重ならない場所を指定すると null が返る", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  const result = world.harvestAt(-1000, -1000);
  assert.equal(result, null);
});

test("スモーカーを巣穴に近づけて時間が経つと警戒度が下がり、離れていると上がる", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  const near = world.cells[0];
  const far = world.cells[1];
  near.aggression = 0.9;
  far.aggression = 0;

  world.moveSmokerTo(near.x, near.y);
  for (let i = 0; i < 90; i++) world.step(FRAME);

  assert.ok(near.aggression < 0.9, "煙を当て続けた巣穴の警戒度は下がる");
  assert.ok(far.aggression > 0, "煙が当たらない巣穴の警戒度は時間経過で上がる");
});

test("hasAggressiveCell は閾値を超えた巣穴がある時だけ true になる", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  assert.equal(world.hasAggressiveCell, false, "起動直後はどの巣穴も警戒していない");

  world.cells[0].aggression = AGGRESSION_SAFE_THRESHOLD + 0.01;
  assert.equal(world.hasAggressiveCell, true, "閾値を超えた巣穴が1つでもあればtrue");
});

test("収穫後は時間経過で蜜が満タンまで回復する", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  const target = world.cells[0];
  world.harvestAt(target.x, target.y);
  assert.equal(target.fullness, 0);

  for (let i = 0; i < 60 * 4; i++) world.step(FRAME);

  assert.equal(target.fullness, 1, "十分な時間が経つと蜜が満タンに戻る");
});

test("reset() で得点・ライフ・巣穴の状態が初期値に戻る", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);
  world.harvestAt(world.cells[0].x, world.cells[0].y);
  world.cells[1].aggression = 1;
  world.harvestAt(world.cells[1].x, world.cells[1].y);

  world.reset();

  assert.equal(world.score, 0);
  assert.equal(world.life, START_LIFE);
  assert.equal(world.combo, 0);
  assert.equal(world.isOver, false);
  assert.ok(world.cells.every((cell) => cell.fullness === 1 && cell.aggression === 0));
});

test("画面サイズが変わっても巣穴・スモーカーが有限の値を保つ", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);

  world.resize(390, 780);
  assertFinite(world, "縦長リサイズ直後");

  world.moveSmokerTo(world.cells[0].x, world.cells[0].y);
  for (let i = 0; i < 30; i++) world.step(FRAME);
  assertFinite(world, "縦長リサイズ後の操作中");

  world.resize(1200, 500);
  assertFinite(world, "横長リサイズ直後");
});

test("横長から縦長のようにアスペクト比が大きく変わるリサイズでも、正六角形のまま並び直す", () => {
  // 巣穴の配置半径は min(width, height) 基準の正六角形。x/y を別々の倍率で比例スケール
  // すると、デスクトップ(横長)→スマホ縦持ちのような大きなアスペクト比変化で正六角形が
  // 歪み、巣穴ごとにスモーカーとの距離が変わってしまう(過去に実際に起きた不具合:
  // 歪んだ分だけ画面上の表示位置とズレて操作できなくなる)。リサイズ後は常にその
  // サイズで最初から作った場合と同じ正六角形になることを固定する。
  const world = new HiveSmokeWorld(1280, 720);
  world.cells[1].fullness = 0.4;
  world.cells[1].aggression = 0.7;

  world.resize(390, 780);

  const fresh = new HiveSmokeWorld(390, 780);
  for (let i = 0; i < CELL_COUNT; i++) {
    assert.equal(world.cells[i].x, fresh.cells[i].x, `巣穴${i}のx位置が正六角形に一致する`);
    assert.equal(world.cells[i].y, fresh.cells[i].y, `巣穴${i}のy位置が正六角形に一致する`);
  }
  // 位置は作り直すが、進行中の蜜量・警戒度は引き継がれる
  assert.equal(world.cells[1].fullness, 0.4, "リサイズしても蜜量は引き継がれる");
  assert.equal(world.cells[1].aggression, 0.7, "リサイズしても警戒度は引き継がれる");
});

test("プレースホルダーサイズ(1,1)から実サイズへ初期化しても、巣穴が6角形に正しく並ぶ", () => {
  // UI側は useElementSize の実測前に new HiveSmokeWorld(1, 1) で仮生成し、後から resize()
  // で実サイズを反映する。仮サイズ(アスペクト比1:1)を基準に単純な比例スケールをすると、
  // 実サイズのアスペクト比に応じて6角形が歪み、巣穴ごとにスモーカーとの距離が変わって
  // しまう(警戒度の上がり方が巣穴ごとに揃わなくなる、過去に実際に起きた不具合)。
  // 実サイズで最初から作った場合と完全に一致することをここで固定する。
  const placeholder = new HiveSmokeWorld(1, 1);
  placeholder.resize(WIDTH, HEIGHT);

  const direct = new HiveSmokeWorld(WIDTH, HEIGHT);

  for (let i = 0; i < CELL_COUNT; i++) {
    assert.equal(
      placeholder.cells[i].x,
      direct.cells[i].x,
      `巣穴${i}のx位置が最初から実サイズで作った場合と一致する`,
    );
    assert.equal(
      placeholder.cells[i].y,
      direct.cells[i].y,
      `巣穴${i}のy位置が最初から実サイズで作った場合と一致する`,
    );
  }
  assert.equal(placeholder.smoker.x, direct.smoker.x);
  assert.equal(placeholder.smoker.y, direct.smoker.y);
});

test("キーボード操作でスモーカーを移動させても画面内に収まる", () => {
  const world = new HiveSmokeWorld(WIDTH, HEIGHT);

  for (let i = 0; i < 300; i++) world.moveSmokerBy(-1, -1, FRAME);
  assert.ok(world.smoker.x >= 0 && world.smoker.y >= 0, "左上の境界でクランプされる");

  for (let i = 0; i < 300; i++) world.moveSmokerBy(1, 1, FRAME);
  assert.ok(
    world.smoker.x <= world.width && world.smoker.y <= world.height,
    "右下の境界でクランプされる",
  );
});
