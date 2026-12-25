import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/flipper-bay";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readBalls(page: Page): Promise<number> {
  const text = await page.getByTestId("flipper-bay-balls").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `残りボール数の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/** プランジャーボタンを一定時間押し続けてから離し、ボールを打ち出す。 */
async function launchBall(page: Page, holdFrames = 40): Promise<void> {
  const plunger = page.getByTestId("flipper-bay-plunger");
  await plunger.dispatchEvent("pointerdown");
  await waitForFrames(page, holdFrames);
  await plunger.dispatchEvent("pointerup");
}

test.describe("Flipper Bay のストーリー", () => {
  test("遊び始めてから発射・フリッパー操作・一時停止までを通しで操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 立ち上がり: スコア・残りボール・倍率が出ている
    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readBalls(page), "開始時は3球").toBe(3);
    await expect(page.getByTestId("flipper-bay-multiplier")).toHaveText("x1.0");

    // 発射前はPLUNGERボタンが押せる状態
    const plunger = page.getByTestId("flipper-bay-plunger");
    await expect(plunger).toBeEnabled();
    await expect(plunger).toHaveText("PLUNGER");

    // ボールを打ち出す(このゲームの中心操作)
    await launchBall(page);
    await waitForFrames(page, 10);
    await expect(plunger, "発射後はPLUNGERボタンが無効になる").toBeDisabled();

    // フリッパーを操作しても壊れない(PC・スマホ両方で同じボタン操作)
    const leftFlipper = page.getByTestId("flipper-bay-left-flipper");
    const rightFlipper = page.getByTestId("flipper-bay-right-flipper");
    await leftFlipper.dispatchEvent("pointerdown");
    await waitForFrames(page, 15);
    await leftFlipper.dispatchEvent("pointerup");
    await rightFlipper.dispatchEvent("pointerdown");
    await waitForFrames(page, 15);
    await rightFlipper.dispatchEvent("pointerup");

    // 一時停止するとオーバーレイが出る
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    // 一時停止中にフリッパーを操作しても落ちない
    await leftFlipper.dispatchEvent("pointerdown");
    await leftFlipper.dispatchEvent("pointerup");

    // 再開すると操作を続けられる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("ボールを使い切るとゲームオーバーになり、もう一度あそべる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 3球とも何もせずドレインへ落として使い切る(フリッパーで止めない=必ず終了する経路)
    for (let i = 0; i < 3; i++) {
      const ballsBefore = await readBalls(page);
      await launchBall(page, 5); // 弱く打ち出してすぐ落とす
      await expect
        .poll(() => readBalls(page), { message: `${i + 1}球目がドレインへ落ちる`, timeout: 15000 })
        .toBeLessThan(ballsBefore);
    }

    await expect(page.getByTestId("flipper-bay-gameover")).toBeVisible();

    // もう一度あそぶとスコア・残りボールが初期化される
    await page.getByTestId("flipper-bay-restart").click();
    await expect(page.getByTestId("flipper-bay-gameover")).toBeHidden();
    expect(await readBalls(page), "やり直すと3球に戻る").toBe(3);
    expect(await readScore(page), "やり直すとスコアが0に戻る").toBe(0);

    expect(errors, "ゲームオーバー〜リスタート中にエラーが出ていない").toEqual([]);
  });

  test("連打しても状態がずれず、画面サイズが変わっても操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const pauseButton = page.getByTestId("game-shell-pause");
    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    const leftFlipper = page.getByTestId("flipper-bay-left-flipper");
    for (let i = 0; i < 8; i++) {
      await leftFlipper.dispatchEvent("pointerdown");
      await leftFlipper.dispatchEvent("pointerup");
    }

    // スマホ縦持ち相当 → 横向き相当へ
    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(page.getByTestId("flipper-bay-canvas").locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(page.getByTestId("flipper-bay-canvas").locator("canvas")).toBeVisible();

    // リサイズ後も発射操作を受け付ける
    await launchBall(page);
    await expect(page.getByTestId("flipper-bay-plunger")).toBeDisabled();

    expect(errors, "連打・リサイズ中にエラーが出ていない").toEqual([]);
  });
});
