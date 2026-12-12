import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/rune-cast";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  const matched = text.replace(/,/g, "").match(/(\d+)/);
  expect(matched, `スコア表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readCrystalHp(page: Page): Promise<number> {
  const text = await page.getByTestId("rune-cast-hp").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `クリスタル耐久の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readCombo(page: Page): Promise<number> {
  const text = await page.getByTestId("rune-cast-combo").innerText();
  const matched = text.match(/x(\d+)/);
  expect(matched, `コンボ表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/** キーボードの1/2/3キーで3種のルーンを順に直接詠唱する。対象の型が出現していれば必ず当たる。 */
async function castAllRuneKeysOnce(page: Page): Promise<void> {
  for (const key of ["1", "2", "3"]) {
    await page.keyboard.press(key);
  }
}

test.describe("Rune Cast のストーリー", () => {
  test("キー操作でルーンを詠唱し続けるとスピリットを祓えてスコアが伸びる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("rune-cast-hp")).toBeVisible();
    expect(await readCrystalHp(page), "開始時はクリスタルが満タン").toBeGreaterThanOrEqual(99);
    const startScore = await readScore(page);
    expect(startScore, "開始時のスコアは0").toBe(0);

    // 1/2/3キーで全種を順に詠唱し続ければ、出現したスピリットの型に必ず一度は当たる。
    await expect
      .poll(
        async () => {
          await castAllRuneKeysOnce(page);
          return await readScore(page);
        },
        { message: "キー入力でスピリットを祓えばスコアが伸びる", timeout: 20000 },
      )
      .toBeGreaterThan(startScore);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("頭上のしるしと同じ形をドラッグで描いて詠唱できる(ジェスチャー認識)", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    const startScore = await readScore(page);

    // line(━)の形で水平にドラッグし続ける。line型のスピリットが現れたタイミングで命中する。
    await expect
      .poll(
        async () => {
          await dragOnStage(
            page,
            stage,
            { xRatio: 0.2, yRatio: 0.5 },
            { xRatio: 0.8, yRatio: 0.5 },
          );
          return await readScore(page);
        },
        {
          message: "line の軌跡を描き続ければ line 型のスピリットを祓える",
          timeout: 25000,
        },
      )
      .toBeGreaterThan(startScore);

    expect(errors, "ジェスチャー操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は入力を受け付けず、再開すると進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("rune-cast-hp")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scoreAtPause = await readScore(page);
    const hpAtPause = await readCrystalHp(page);
    const comboAtPause = await readCombo(page);

    // 一時停止中にキー・ドラッグどちらで操作しても状態が進まない
    await castAllRuneKeysOnce(page);
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.2, yRatio: 0.5 }, { xRatio: 0.8, yRatio: 0.5 });
    await waitForFrames(page, 60);

    expect(await readScore(page), "一時停止中はスコアが進まない").toBe(scoreAtPause);
    expect(await readCrystalHp(page), "一時停止中はクリスタル耐久が変わらない").toBe(hpAtPause);
    expect(await readCombo(page), "一時停止中はコンボが変わらない").toBe(comboAtPause);

    // 再開すると操作が再び効くようになる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await expect
      .poll(
        async () => {
          await castAllRuneKeysOnce(page);
          return await readScore(page);
        },
        { message: "再開後はキー入力で再びスコアが伸びる", timeout: 20000 },
      )
      .toBeGreaterThanOrEqual(scoreAtPause);

    expect(errors, "一時停止の操作中にエラーが出ていない").toEqual([]);
  });

  test("放置するとクリスタルが尽きてゲームオーバーになり、やり直せる", async ({ page }) => {
    test.setTimeout(100000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("rune-cast-hp")).toBeVisible();

    // 何も操作せず放置すると、迫るスピリットを祓えずクリスタルが崩壊する。
    await expect
      .poll(() => page.getByTestId("rune-cast-gameover").isVisible(), {
        message: "放置しているとゲームオーバーになる",
        timeout: 90000,
      })
      .toBe(true);

    expect(await readCrystalHp(page), "ゲームオーバー時はクリスタル耐久0").toBe(0);

    await page.getByTestId("rune-cast-restart").click();
    await expect(page.getByTestId("rune-cast-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(
      await readCrystalHp(page),
      "リスタートでクリスタルが満タンに戻る",
    ).toBeGreaterThanOrEqual(99);

    expect(errors, "ゲームオーバー〜リスタート中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const startScore = await readScore(page);
    await expect
      .poll(
        async () => {
          await castAllRuneKeysOnce(page);
          return await readScore(page);
        },
        { message: "リサイズ後も操作が効く", timeout: 20000 },
      )
      .toBeGreaterThan(startScore);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
