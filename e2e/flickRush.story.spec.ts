import { expect, type Page, test } from "@playwright/test";
import { findFlickPosition } from "../src/app/games/flick-rush/engine/flickTable";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/flick-rush";
const GYOU_COUNT = 10;
const FLICK_OFFSET_PX = 36;

async function readFirstNumber(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `"${testId}" の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readLevel(page: Page): Promise<number> {
  return readFirstNumber(page, "flick-rush-level");
}

async function readLives(page: Page): Promise<number> {
  return readFirstNumber(page, "flick-rush-lives");
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

/**
 * innerText() は flex item(ブロック化される)ごとに改行を挟んでしまうため、
 * 1文字ずつ<span>に分けたこの単語表示では使わず textContent() で読む。
 */
async function readCurrentWord(page: Page): Promise<string> {
  return (await page.getByTestId("flick-rush-word").textContent()) ?? "";
}

/** 先頭から何文字目まで入力済みか(=次に打つべき文字の位置)を、見える表示だけから読み取る。 */
async function readCursorIndex(page: Page): Promise<number> {
  const chars = page.locator('[data-testid^="flick-rush-char-"]');
  const count = await chars.count();
  for (let i = 0; i < count; i++) {
    if ((await chars.nth(i).getAttribute("data-typed")) !== "true") return i;
  }
  return count;
}

function gyouIndexToDigitKey(gyouIndex: number): string {
  return gyouIndex === GYOU_COUNT - 1 ? "0" : String(gyouIndex + 1);
}

function danIndexToArrowKey(danIndex: number): string | null {
  if (danIndex === 1) return "ArrowUp";
  if (danIndex === 2) return "ArrowRight";
  if (danIndex === 3) return "ArrowDown";
  if (danIndex === 4) return "ArrowLeft";
  return null;
}

/** 行ボタンの中心から、狙った段(danIndex)の方向へ実際にポインタをドラッグしてフリック入力する。 */
async function flickKey(page: Page, gyouIndex: number, danIndex: number): Promise<void> {
  const key = page.getByTestId(`flick-rush-key-${gyouIndex}`);
  const box = await key.boundingBox();
  expect(box, "キーの領域が取得できる").not.toBeNull();
  if (!box) return;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const offsets: Record<number, { dx: number; dy: number }> = {
    0: { dx: 0, dy: 0 },
    1: { dx: 0, dy: -FLICK_OFFSET_PX },
    2: { dx: FLICK_OFFSET_PX, dy: 0 },
    3: { dx: 0, dy: FLICK_OFFSET_PX },
    4: { dx: -FLICK_OFFSET_PX, dy: 0 },
  };
  const offset = offsets[danIndex];

  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  if (offset.dx !== 0 || offset.dy !== 0) {
    await page.mouse.move(center.x + offset.dx, center.y + offset.dy, { steps: 4 });
  }
  await page.mouse.up();
}

/** キーボード操作(矢印キーで方向予約 → 数字キーで確定)で1文字入力する。 */
async function flickKeyWithKeyboard(
  page: Page,
  gyouIndex: number,
  danIndex: number,
): Promise<void> {
  const arrowKey = danIndexToArrowKey(danIndex);
  if (arrowKey) await page.keyboard.press(arrowKey);
  await page.keyboard.press(gyouIndexToDigitKey(gyouIndex));
}

/** 今表示されている単語を、見えている文字情報だけを根拠に実際の画面操作で正しく入力し切る。 */
async function typeCurrentWord(
  page: Page,
  flickOne: (page: Page, gyouIndex: number, danIndex: number) => Promise<void>,
): Promise<void> {
  const word = await readCurrentWord(page);
  for (const char of word) {
    const position = findFlickPosition(char);
    expect(position, `"${char}" のフリック位置が存在する`).not.toBeNull();
    if (!position) return;
    await flickOne(page, position.gyouIndex, position.danIndex);
  }
}

/** 次の1文字の行とは必ず異なる行(dan0の文字は全行で重複しないため確実に誤答になる)を返す。 */
async function wrongGyouForNextChar(page: Page): Promise<number> {
  const word = await readCurrentWord(page);
  const cursor = await readCursorIndex(page);
  const expectedChar = word[cursor] ?? word[0];
  const expectedPosition = findFlickPosition(expectedChar);
  const baseGyou = expectedPosition?.gyouIndex ?? 0;
  return (baseGyou + 1) % GYOU_COUNT;
}

test.describe("Flick Rush のストーリー", () => {
  test("単語を正しくフリック入力すると打ち切ってレベルが進み、一時停止もできる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    expect(await readLevel(page), "開始時はレベル1").toBe(1);
    expect(await readLives(page), "開始時のライフは3").toBe(3);
    expect(await readScore(page), "開始時のスコアは0").toBe(0);

    const wordBefore = await readCurrentWord(page);
    expect(wordBefore.length, "お題の単語が2文字以上ある").toBeGreaterThanOrEqual(2);

    await typeCurrentWord(page, flickKey);

    await expect
      .poll(() => readLevel(page), { message: "打ち切るとレベルが進む" })
      .toBeGreaterThan(1);
    expect(await readScore(page), "クリアで得点が入る").toBeGreaterThan(0);
    expect(await readLives(page), "クリアではライフは減らない").toBe(3);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    const pausedScore = await readScore(page);
    await waitForFrames(page, 60);
    expect(await readScore(page), "一時停止中はスコアが変化しない(タイマーも止まる)").toBe(
      pausedScore,
    );

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("キーボード(矢印キーで方向予約→数字キーで確定)でも入力でき、わざと間違え続けるとライフが減る。連打やリサイズをしても壊れない", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 現在の1文字目を、実際の画面に表示されている情報だけを根拠にキーボードで正しく入力する
    const word = await readCurrentWord(page);
    const firstPosition = findFlickPosition(word[0]);
    expect(firstPosition, "1文字目のフリック位置が存在する").not.toBeNull();
    if (firstPosition) {
      await flickKeyWithKeyboard(page, firstPosition.gyouIndex, firstPosition.danIndex);
      await expect
        .poll(() => readCursorIndex(page), { message: "キーボード入力でカーソルが1進む" })
        .toBe(1);
    }

    const livesBefore = await readLives(page);

    // 間違いなく誤答になる行を選んで連打し、時間切れでライフを減らす(または偶然クリアし続けても壊れないことを見る)
    for (
      let guard = 0;
      guard < 200 &&
      (await readLives(page)) === livesBefore &&
      !(await page.getByTestId("flick-rush-gameover").isVisible());
      guard++
    ) {
      const wrongGyou = await wrongGyouForNextChar(page);
      await page.keyboard.press(gyouIndexToDigitKey(wrongGyou));
      await waitForFrames(page, 2);
    }

    const gameOverVisible = await page.getByTestId("flick-rush-gameover").isVisible();
    expect(
      (await readLives(page)) < livesBefore || gameOverVisible,
      "わざと間違え続けると時間切れでライフが減る(またはゲームオーバーになる)",
    ).toBe(true);

    if (!gameOverVisible) {
      // 連打しても壊れない。連打の途中で(時間切れが重なって)ゲームオーバーになっても構わない。
      for (let i = 0; i < 15; i++) {
        if (await page.getByTestId("flick-rush-gameover").isVisible()) break;
        await page
          .getByTestId("flick-rush-key-0")
          .click({ timeout: 2000 })
          .catch(() => {});
      }
      await expect(page.getByTestId("flick-rush-stage")).toBeVisible();
    }

    // スマホ縦持ち相当 → 横向き相当へ
    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(page.getByTestId("flick-rush-stage"), "縦長でも表示が生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(page.getByTestId("flick-rush-stage"), "横長でも表示が生きている").toBeVisible();

    expect(errors, "キー操作・リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("ライフを使い切るとゲームオーバーになり、もう一度あそぶで最初から再開できる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    for (let guard = 0; guard < 400; guard++) {
      if (await page.getByTestId("flick-rush-gameover").isVisible()) break;
      const wrongGyou = await wrongGyouForNextChar(page);
      await flickKey(page, wrongGyou, 0);
      await waitForFrames(page, 2);
    }

    await expect(
      page.getByTestId("flick-rush-gameover"),
      "ライフを使い切るとゲームオーバーになる",
    ).toBeVisible();

    await page.getByTestId("flick-rush-restart").click();
    await expect(page.getByTestId("flick-rush-gameover")).toBeHidden();
    expect(await readLevel(page), "再開でレベル1に戻る").toBe(1);
    expect(await readLives(page), "再開でライフが3に戻る").toBe(3);
    expect(await readScore(page), "再開でスコアが0に戻る").toBe(0);

    expect(errors, "ゲームオーバーまでの操作中にエラーが出ていない").toEqual([]);
  });
});
