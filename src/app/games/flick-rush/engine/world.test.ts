import assert from "node:assert/strict";
import { test } from "node:test";
import { FLICK_TABLE, findFlickPosition } from "./flickTable.ts";
import { WORD_BANK } from "./wordBank.ts";
import {
  FlickRushWorld,
  perCharSecondsForLevel,
  wordLengthForLevel,
  wordsOfLength,
} from "./world.ts";

// 観点のうち以下は対象外とする(理由を明記):
// - 権限拒否: このゲームはログインや権限を持たないため該当しない。
// - キャッシュの陳腐化: サーバーからのデータ取得を行わないため該当しない。
// - 非同期の競合: 非同期通信を行わず、GameLoopの単一スレッド更新のみのため該当しない。

/** 現在表示されている単語を、実際の画面操作と同じ経路(inputFlick)で正しく打ち切る。 */
function typeWord(world: FlickRushWorld, word: string): void {
  for (const char of word) {
    const position = findFlickPosition(char);
    assert.ok(position, `"${char}" は入力可能な文字`);
    if (!position) return;
    world.inputFlick(position.gyouIndex, position.danIndex);
  }
}

test("FLICK_TABLEの文字は逆引きで元の位置に戻る(ラウンドトリップ)", () => {
  FLICK_TABLE.forEach((row, gyouIndex) => {
    row.dan.forEach((char, danIndex) => {
      if (char === null) return;
      assert.deepEqual(findFlickPosition(char), { gyouIndex, danIndex });
    });
  });
});

test("単語バンクの全ての文字がフリック表で入力可能", () => {
  for (const word of WORD_BANK) {
    for (const char of word) {
      assert.ok(findFlickPosition(char), `"${char}" (word: "${word}") は入力可能`);
    }
  }
});

test("単語バンクは長さ2〜5のそれぞれに少なくとも1語ずつ用意されている", () => {
  for (let length = 2; length <= 5; length++) {
    assert.ok(wordsOfLength(length).length > 0, `長さ${length}の単語がある`);
  }
});

test("難易度境界値: レベルが上がるほど単語は長く、1文字あたりの制限時間は短くなる(上限/下限でクランプ)", () => {
  for (let level = 1; level <= 60; level++) {
    const length = wordLengthForLevel(level);
    const perChar = perCharSecondsForLevel(level);

    assert.ok(length >= 2 && length <= 5, `level${level}: 単語の長さが範囲内`);
    assert.ok(perChar >= 1.1 && perChar <= 2.6, `level${level}: 1文字あたりの時間が範囲内`);

    if (level > 1) {
      assert.ok(length >= wordLengthForLevel(level - 1), "単語の長さは減らない");
      assert.ok(perChar <= perCharSecondsForLevel(level - 1), "1文字あたりの時間は増えない");
    }
  }
});

test("初期状態はレベル1の難易度で、ライフ3・スコア0から始まる", () => {
  const world = new FlickRushWorld();

  assert.equal(world.level, 1);
  assert.equal(world.score, 0);
  assert.equal(world.lives, 3);
  assert.equal(world.isOver, false);
  assert.equal(world.cursorIndex, 0);
  assert.equal(world.missCount, 0);
  assert.equal(world.word.length, wordLengthForLevel(1));
  assert.equal(world.roundTimeRemaining, world.roundTimeTotal);
});

test("生成される単語の長さは常にそのレベルに対応する長さと一致する", () => {
  const world = new FlickRushWorld();
  for (let i = 0; i < 20; i++) {
    assert.equal(world.word.length, wordLengthForLevel(world.level));
    typeWord(world, world.word);
  }
});

test("正しい単語を打ち切るとラウンドがクリアされ、得点が入って次のラウンドへ進む", () => {
  const world = new FlickRushWorld();
  const cleared: { level: number; points: number }[] = [];
  world.onRoundCleared = (event) => cleared.push(event);

  const wordBefore = world.word;
  typeWord(world, wordBefore);

  assert.equal(cleared.length, 1, "クリアイベントが1回発火する");
  assert.equal(cleared[0].level, 1);
  assert.ok(cleared[0].points > 0, "得点が入っている");
  assert.equal(world.score, cleared[0].points);
  assert.equal(world.level, 2, "レベルが進む");
  assert.equal(world.lives, 3, "クリアではライフは減らない");
  assert.equal(world.cursorIndex, 0, "新ラウンドではカーソルがリセットされる");
  assert.equal(world.missCount, 0, "新ラウンドではミス数がリセットされる");
  assert.equal(world.word.length, wordLengthForLevel(2));
});

test("間違ったフリックは残り時間を削り、カーソルは進まない", () => {
  const world = new FlickRushWorld();
  const expectedChar = world.word[0];
  const expectedPosition = findFlickPosition(expectedChar);
  assert.ok(expectedPosition);
  if (!expectedPosition) return;

  // 行の異なるボタンのタップ(dan0)は、全行のdan0が互いに異なる文字のため必ず誤答になる。
  const wrongGyouIndex = (expectedPosition.gyouIndex + 1) % FLICK_TABLE.length;
  const timeBefore = world.roundTimeRemaining;

  const outcome = world.inputFlick(wrongGyouIndex, 0);

  assert.equal(outcome, "wrong");
  assert.equal(world.cursorIndex, 0, "誤答ではカーソルが進まない");
  assert.equal(world.missCount, 1);
  assert.ok(world.roundTimeRemaining < timeBefore, "誤答で残り時間が減る");
});

test("連続した誤答だけでも残り時間が尽きればただちに失敗する(stepを待たない)", () => {
  const world = new FlickRushWorld();
  const failed: { level: number; reason: string; livesRemaining: number }[] = [];
  world.onRoundFailed = (event) => failed.push(event);

  const expectedPosition = findFlickPosition(world.word[0]);
  assert.ok(expectedPosition);
  if (!expectedPosition) return;
  const wrongGyouIndex = (expectedPosition.gyouIndex + 1) % FLICK_TABLE.length;

  for (let guard = 0; guard < 50 && failed.length === 0; guard++) {
    world.inputFlick(wrongGyouIndex, 0);
  }

  assert.equal(failed.length, 1, "時間切れによる失敗イベントが発火する");
  assert.equal(failed[0].reason, "timeout");
  assert.equal(world.lives, 2);
});

test("制限時間切れでライフが減り、同じレベルで新しいラウンドが始まる", () => {
  const world = new FlickRushWorld();
  const failed: { level: number; reason: string; livesRemaining: number }[] = [];
  world.onRoundFailed = (event) => failed.push(event);

  const levelBefore = world.level;
  const roundTimeBefore = world.roundTimeRemaining;

  world.step(roundTimeBefore + 1);

  assert.equal(failed.length, 1);
  assert.equal(failed[0].reason, "timeout");
  assert.equal(failed[0].livesRemaining, 2);
  assert.equal(world.lives, 2, "ライフが1減る");
  assert.equal(world.level, levelBefore, "レベルは進まない(再挑戦)");
  assert.equal(world.cursorIndex, 0, "再挑戦ラウンドではカーソルがリセットされる");
  assert.equal(world.isOver, false);
});

test("ライフが0になるとゲームオーバーになり、以降の操作は無視される", () => {
  const world = new FlickRushWorld();

  while (!world.isOver) {
    world.step(world.roundTimeRemaining + 1);
  }

  assert.equal(world.lives, 0);
  assert.equal(world.isOver, true);

  const wordBefore = world.word;
  const scoreBefore = world.score;
  const cursorBefore = world.cursorIndex;

  const outcome = world.inputFlick(0, 0);
  assert.equal(outcome, "ignored", "ゲームオーバー後はinputFlickが無視される");
  assert.equal(world.word, wordBefore);
  assert.equal(world.score, scoreBefore);
  assert.equal(world.cursorIndex, cursorBefore);

  world.step(1);
  assert.equal(world.roundTimeRemaining, 0, "ゲームオーバー後はタイマーも進まない");
});

test("roundIdはラウンドが切り替わるたび(クリア/失敗/リセット)に増える", () => {
  const world = new FlickRushWorld();
  const initialRoundId = world.roundId;

  typeWord(world, world.word);
  assert.ok(world.roundId > initialRoundId, "クリアでroundIdが増える");
  const afterClearRoundId = world.roundId;

  world.step(world.roundTimeRemaining + 1);
  assert.ok(world.roundId > afterClearRoundId, "失敗でもroundIdが増える");
  const afterFailRoundId = world.roundId;

  world.reset();
  assert.ok(world.roundId > afterFailRoundId, "resetでもroundIdが増える");
});

test("一時停止中に相当するstep(0)や、ラウンドクリア直後のstepは状態を破壊しない", () => {
  const world = new FlickRushWorld();
  world.step(0);
  assert.equal(world.roundTimeRemaining, world.roundTimeTotal);

  typeWord(world, world.word);
  const remainingAfterClear = world.roundTimeRemaining;
  world.step(0);
  assert.equal(world.roundTimeRemaining, remainingAfterClear);
});

test("reset()で進行状況をすべて初期化できる", () => {
  const world = new FlickRushWorld();
  typeWord(world, world.word);
  typeWord(world, world.word);
  assert.ok(world.level > 1);
  assert.ok(world.score > 0);

  world.reset();

  assert.equal(world.level, 1);
  assert.equal(world.score, 0);
  assert.equal(world.lives, 3);
  assert.equal(world.isOver, false);
  assert.equal(world.cursorIndex, 0);
  assert.equal(world.missCount, 0);
  assert.equal(world.word.length, wordLengthForLevel(1));
});
