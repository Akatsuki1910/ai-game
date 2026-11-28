import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/flock-call";

async function readRemaining(page: Page): Promise<number> {
  const text = await page.getByTestId("flock-call-remaining").innerText();
  const matched = text.match(/(\d+)\s*\/\s*(\d+)/);
  expect(matched, `群れの残数表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

test.describe("Flock Call のストーリー", () => {
  test("呼び声で群れを誘導して遊び始め、一時停止・再開できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 立ち上がり: スコア0、群れが揃っている
    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    const initialRemaining = await readRemaining(page);
    expect(initialRemaining, "群れが揃っている").toBeGreaterThan(0);

    // 呼び声(コールポイント)をゲートの先(画面右寄り)までドラッグで動かす。中心操作。
    // 毎回ゲートの先で指を離すことで、以後は指を離していても群れがそこへ寄っていく。
    const stage = page.getByTestId("game-shell-stage");
    for (let i = 0; i < 5; i++) {
      await dragOnStage(
        page,
        stage,
        { xRatio: 0.3, yRatio: 0.3 + i * 0.08 },
        { xRatio: 0.92, yRatio: 0.5 },
      );
      await waitForFrames(page, 30);
    }

    // 群れを動かしているので、個体数か得点のいずれかが変化しているはず
    await expect
      .poll(
        async () => {
          const remaining = await readRemaining(page);
          const currentScore = await readScore(page);
          return remaining !== initialRemaining || currentScore > 0;
        },
        { message: "呼び声の操作で群れの状態が変化している", timeout: 10000 },
      )
      .toBe(true);

    // 一時停止するとオーバーレイが出て、状態が固定される
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    const pausedRemaining = await readRemaining(page);
    await waitForFrames(page, 60);
    expect(await readRemaining(page), "一時停止中は群れの数が変わらない").toBe(pausedRemaining);

    // 一時停止中に操作しても壊れない
    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.5 }, { xRatio: 0.4, yRatio: 0.3 });
    expect(await readRemaining(page), "一時停止中の操作で状態が動かない").toBe(pausedRemaining);

    // 再開できる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止ボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const pauseButton = page.getByTestId("game-shell-pause");

    // 偶数回連打 → 「再開中」に戻っているはず
    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    // 奇数回連打 → 「一時停止中」で止まっているはず
    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    const pausedRemaining = await readRemaining(page);
    await waitForFrames(page, 60);
    expect(await readRemaining(page), "連打後の一時停止も効いている").toBe(pausedRemaining);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("群れを全滅させるとゲームオーバーになり、やり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    const initialRemaining = await readRemaining(page);
    expect(initialRemaining).toBeGreaterThan(0);

    // 呼び声をゲート付近で上下に激しく振り、隙間を外させて群れを損耗させる。
    // ランダム要素があるため、全滅するまで十分な時間操作し続ける。
    const gameOver = page.getByTestId("flock-call-gameover");
    for (let i = 0; i < 40; i++) {
      if (await gameOver.isVisible()) break;
      await dragOnStage(
        page,
        stage,
        { xRatio: 0.74, yRatio: 0.05 },
        { xRatio: 0.78, yRatio: 0.08 },
      );
      await waitForFrames(page, 10);
      await dragOnStage(
        page,
        stage,
        { xRatio: 0.78, yRatio: 0.95 },
        { xRatio: 0.74, yRatio: 0.92 },
      );
      await waitForFrames(page, 10);
    }

    await expect(gameOver, "最終的に全滅してゲームオーバーになる").toBeVisible({ timeout: 15000 });
    expect(await readRemaining(page), "群れが0になっている").toBe(0);

    // やり直すと最初の状態に戻る
    await page.getByTestId("flock-call-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readRemaining(page), "リスタートで群れが元の数に戻る").toBe(initialRemaining);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // スマホ縦持ち相当 → 横向き相当へ
    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    // リサイズ後も操作を受け付ける
    const beforeRemaining = await readRemaining(page);
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.5 }, { xRatio: 0.7, yRatio: 0.4 });
    await waitForFrames(page, 30);
    await expect
      .poll(() => readRemaining(page), { message: "リサイズ後も群れの表示が有効な値のまま" })
      .toBeLessThanOrEqual(beforeRemaining);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
