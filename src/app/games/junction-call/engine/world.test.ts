import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BRANCH_Y,
  EXIT_X,
  JunctionWorld,
  PLATFORM_Y,
  S1_X,
  S2_X,
  SPINE_Y,
  switchAtPoint,
  switchScreenPosition,
} from "./world.ts";

function assertFinite(world: JunctionWorld, label: string): void {
  assert.ok(Number.isFinite(world.score), `${label}: score`);
  assert.ok(Number.isFinite(world.elapsed), `${label}: elapsed`);
  assert.ok(Number.isFinite(world.lives), `${label}: lives`);
}

test("初期状態: スイッチは全て0、列車はまだいない、ライフは満タン", () => {
  const world = new JunctionWorld();
  assert.deepEqual(world.switches, { s1: 0, s2u: 0, s2l: 0 });
  assert.equal(world.trains.length, 0);
  assert.equal(world.score, 0);
  assert.equal(world.lives, 3);
  assert.equal(world.isOver, false);
});

test("toggleSwitchで0と1が交互に切り替わる", () => {
  const world = new JunctionWorld();
  world.toggleSwitch("s1");
  assert.equal(world.switches.s1, 1);
  world.toggleSwitch("s1");
  assert.equal(world.switches.s1, 0);
});

test("スイッチを正しく設定すれば、どの行き先にも届けられる(0〜3の全プラットフォーム)", () => {
  for (const destination of [0, 1, 2, 3] as const) {
    const world = new JunctionWorld();
    world.autoSpawnEnabled = false;
    // 行き先に応じて s1 / 分岐先のスイッチを事前に設定しておく
    world.switches.s1 = destination === 0 || destination === 1 ? 0 : 1;
    world.switches.s2u = destination === 1 ? 1 : 0;
    world.switches.s2l = destination === 3 ? 1 : 0;

    const train = world.spawnTrain(destination);
    const events: Array<{ correct: boolean }> = [];
    world.onDelivery = (event) => {
      if (event.trainId === train.id) events.push(event);
    };

    // 1本の巨大なステップで出口まで一気に進める(スイッチが先に正しく設定されていれば結果は変わらない)。
    world.step(10);

    assert.equal(events.length, 1, `destination=${destination}: 1件配達される`);
    assert.equal(events[0].correct, true, `destination=${destination}: 正しく届く`);
    assert.equal(world.score > 0, true, `destination=${destination}: 得点が入る`);
    assert.equal(world.lives, 3, `destination=${destination}: ライフは減らない`);
    assertFinite(world, `destination=${destination}`);
  }
});

test("スイッチを誤って設定すると違うプラットフォームへ届き、ライフが減る", () => {
  const world = new JunctionWorld();
  world.autoSpawnEnabled = false;
  // destination=0(上の分岐→低い方)を期待しつつ、s1を下に設定して誤誘導する
  world.switches.s1 = 1;
  world.switches.s2l = 0;
  const train = world.spawnTrain(0);

  const events: Array<{ correct: boolean; platform: number }> = [];
  world.onDelivery = (event) => {
    if (event.trainId === train.id) events.push(event);
  };

  world.step(10);

  assert.equal(events.length, 1);
  assert.equal(events[0].correct, false, "誤った行き先に届く");
  assert.equal(events[0].platform, 2, "下の分岐の低い方(platform2)に誤誘導される");
  assert.equal(world.lives, 2, "ライフが1減る");
  assert.equal(world.comboStreak, 0);
});

test("ライフが0になるとゲームオーバーになり、それ以上は進行しない", () => {
  const world = new JunctionWorld();
  world.switches.s1 = 1; // 常に誤誘導させる

  for (let round = 0; round < 3; round++) {
    world.spawnTrain(0);
    world.step(10);
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true);

  const scoreAtOver = world.score;
  const trainCountAtOver = world.trains.length;
  world.step(1 / 60);
  assert.equal(world.score, scoreAtOver, "ゲームオーバー後はスコアが動かない");
  assert.equal(world.trains.length, trainCountAtOver, "ゲームオーバー後は列車も増えない");
});

test("連続成功でコンボボーナスが積み重なり、1本あたりの得点が増えていく", () => {
  const world = new JunctionWorld();
  world.autoSpawnEnabled = false;
  // destination=0 を常に正しく届けられるように固定
  world.switches.s1 = 0;
  world.switches.s2u = 0;

  const earned: number[] = [];
  let lastScore = 0;
  world.onDelivery = () => {
    earned.push(world.score - lastScore);
    lastScore = world.score;
  };

  for (let i = 0; i < 4; i++) {
    world.spawnTrain(0);
    world.step(10);
  }

  assert.equal(earned.length, 4);
  for (let i = 1; i < earned.length; i++) {
    assert.ok(earned[i] >= earned[i - 1], "コンボが伸びるほど1本あたりの得点が増えるか同額");
  }
  assert.ok(earned[3] > earned[0], "4本目は1本目より高得点");
});

test("列車はS1を越えると分岐のYへ、S2を越えるとプラットフォームのYへ近づいていく", () => {
  const world = new JunctionWorld();
  world.autoSpawnEnabled = false;
  world.switches.s1 = 0; // upper
  world.switches.s2u = 1; // platform1

  const train = world.spawnTrain(1);
  assert.equal(train.y, SPINE_Y);

  // S1を越えるまで少しずつ進める
  while (train.x < S1_X) world.step(0.05);
  assert.equal(train.branch, "upper");
  // Yが分岐のYへ近づいている途中であること(まだ到達していなくても、本線Yから動いている)
  assert.notEqual(train.y, SPINE_Y);

  while (train.x < S2_X) world.step(0.05);
  assert.equal(train.platform, 1);

  while (train.x < EXIT_X && world.trains.includes(train)) world.step(0.05);
  assert.equal(world.trains.includes(train), false, "出口に到達すると列車リストから消える");
});

test("最初の自動発生列車は必ずプラットフォーム0行きで、初期スイッチのまま正しく届く", () => {
  const world = new JunctionWorld();
  let steps = 0;
  while (world.trains.length === 0 && steps < 10_000) {
    world.step(1 / 60);
    steps++;
  }
  assert.equal(world.trains.length, 1);
  const firstTrain = world.trains[0];
  assert.equal(firstTrain.destination, 0, "何も操作しなくても最初は必ずA行き");

  world.autoSpawnEnabled = false; // 以降に別の列車が発生して結果が混ざらないようにする
  const events: Array<{ correct: boolean }> = [];
  world.onDelivery = (event) => events.push(event);
  while (world.trains.includes(firstTrain) && steps < 10_000) {
    world.step(1 / 60);
    steps++;
  }
  assert.equal(events.length, 1);
  assert.equal(events[0].correct, true, "初期スイッチのままで最初の1本は必ず正しく届く");
});

test("放置しても一定時間ごとに自動で列車が発生する", () => {
  const world = new JunctionWorld();
  let steps = 0;
  while (world.trains.length === 0 && steps < 10_000) {
    world.step(1 / 60);
    steps++;
  }
  assert.ok(world.trains.length > 0, "自動発生する");
  assert.ok(steps < 10_000, "妥当な時間内に発生する");
});

test("時間が経つほど列車の速度が増し、出口までの到達が速くなる", () => {
  const early = new JunctionWorld();
  early.autoSpawnEnabled = false;
  early.switches.s1 = 0;
  early.switches.s2u = 0;
  const earlyTrain = early.spawnTrain(0);
  let earlySteps = 0;
  while (earlyTrain.x < EXIT_X) {
    early.step(1 / 60);
    earlySteps++;
  }

  const late = new JunctionWorld();
  late.autoSpawnEnabled = false;
  late.elapsed = 120; // 十分に時間が経過した状態を模す
  late.switches.s1 = 0;
  late.switches.s2u = 0;
  const lateTrain = late.spawnTrain(0);
  let lateSteps = 0;
  while (lateTrain.x < EXIT_X) {
    late.step(1 / 60);
    lateSteps++;
  }

  assert.ok(lateSteps < earlySteps, "時間が経つほど出口までの到達が速くなる");
});

test("リセットで最初の状態に戻る", () => {
  const world = new JunctionWorld();
  world.toggleSwitch("s1");
  world.switches.s1 = 1;
  world.spawnTrain(0);
  world.step(10);

  world.reset();
  assert.deepEqual(world.switches, { s1: 0, s2u: 0, s2l: 0 });
  assert.equal(world.trains.length, 0);
  assert.equal(world.score, 0);
  assert.equal(world.lives, 3);
  assert.equal(world.comboStreak, 0);
  assert.equal(world.isOver, false);
});

test("switchScreenPositionは比率をステージサイズへ正しく変換する", () => {
  const pos = switchScreenPosition("s1", 1000, 500);
  assert.equal(pos.x, S1_X * 1000);
  assert.equal(pos.y, SPINE_Y * 500);

  const posU = switchScreenPosition("s2u", 1000, 500);
  assert.equal(posU.x, S2_X * 1000);
  assert.equal(posU.y, BRANCH_Y.upper * 500);
});

test("switchAtPointはヒット半径内の最も近いスイッチだけを返す", () => {
  const width = 1000;
  const height = 500;
  const s1Pos = switchScreenPosition("s1", width, height);

  assert.equal(switchAtPoint(s1Pos.x, s1Pos.y, width, height, 20), "s1");
  assert.equal(switchAtPoint(s1Pos.x + 5, s1Pos.y, width, height, 20), "s1");
  assert.equal(switchAtPoint(0, 0, width, height, 20), null, "範囲外ではnull");
});

test("PLATFORM_Yは4つとも異なる値で、上から下へ昇順に並んでいる", () => {
  const values = [PLATFORM_Y[0], PLATFORM_Y[1], PLATFORM_Y[2], PLATFORM_Y[3]];
  for (let i = 1; i < values.length; i++) {
    assert.ok(values[i] > values[i - 1], "昇順である");
  }
});
