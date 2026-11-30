import { expect, type Page, test } from "@playwright/test";
import {
  collectPageErrors,
  dragOnStage,
  expectStageToAnimate,
  waitForFrames,
} from "./support/gameStory";

const GAME_PATH = "/games/pin-alley";
// engine/world.ts の ballStartY() と同じ式。画面下部のフックボタン列と重ならない
// ボール開始位置を、ドラッグ操作が実際に始まる座標として再現するために揃えている。
const BALL_START_BOTTOM_MARGIN = 110;

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readThrowsUsed(page: Page): Promise<number> {
  const text = await page.getByTestId("pin-alley-throws").innerText();
  const matched = text.match(/(\d+)\s*\/\s*\d+/);
  expect(matched, `投球数の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function ballStartYRatio(page: Page): Promise<number> {
  const box = await page.getByTestId("game-shell-stage").boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return 0.9;
  return Math.max(0.55, (box.height - BALL_START_BOTTOM_MARGIN) / box.height);
}

/** ボールのすぐ下から真下へドラッグする。pullRatio が小さいほど引きが浅い(投球に満たない)。 */
async function dragFromBall(page: Page, pullRatio: number) {
  const stage = page.getByTestId("game-shell-stage");
  const startYRatio = await ballStartYRatio(page);
  await dragOnStage(
    page,
    stage,
    { xRatio: 0.5, yRatio: startYRatio },
    { xRatio: 0.5, yRatio: Math.min(0.995, startYRatio + pullRatio) },
  );
}

/** ボールのすぐ下から真下へ十分な距離ドラッグし、離して投球する(横ブレ無しの中央投球)。 */
async function throwStraight(page: Page) {
  await dragFromBall(page, 0.09);
}

test.describe("Pin Alley のストーリー", () => {
  test("一覧から入って投球でき、一覧へ戻れる", async ({ page }) => {
    const errors = collectPageErrors(page);

    await page.goto("/");
    await page.getByTestId("game-card-pin-alley").click();
    await expect(page).toHaveURL(/\/games\/pin-alley$/);
    await expect(page.getByTestId("game-shell-title")).toHaveText("Pin Alley");

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    await expectStageToAnimate(page, stage);

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readThrowsUsed(page), "開始時の投球数は0").toBe(0);

    await throwStraight(page);

    await expect
      .poll(() => readThrowsUsed(page), { message: "ドラッグ&リリースで投球数が進む" })
      .toBe(1);
    await expect(
      page.getByTestId("pin-alley-last-result"),
      "投球結果(STRIKE!/n pins/GUTTER)が表示される",
    ).toBeVisible();
    expect(await readScore(page), "スコアは0以上").toBeGreaterThanOrEqual(0);

    await page.getByTestId("game-shell-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("game-card-pin-alley")).toBeVisible();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("引きが足りないと投球されず、十分に引けば投球される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // 少しだけドラッグ(閾値未満) → キャンセルされ投球されない
    await dragFromBall(page, 0.005);
    await waitForFrames(page, 30);
    expect(await readThrowsUsed(page), "引きが足りないと投球数は増えない").toBe(0);

    // 十分にドラッグ → 投球される
    await throwStraight(page);
    await expect.poll(() => readThrowsUsed(page), { message: "十分に引けば投球数が進む" }).toBe(1);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はドラッグが効かず、連打しても整合性が保たれる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    await throwStraight(page);
    await waitForFrames(page, 30);
    expect(await readThrowsUsed(page), "一時停止中の操作で投球数が進まない").toBe(0);

    // 一時停止ボタンを連打 → 現在「一時停止中」なので、奇数回押すと「再開中」に戻る
    const pauseButton = page.getByTestId("game-shell-pause");
    for (let i = 0; i < 3; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await throwStraight(page);
    await expect
      .poll(() => readThrowsUsed(page), { message: "再開後はドラッグで投球数が進む" })
      .toBe(1);

    expect(errors, "一時停止の操作中にエラーが出ていない").toEqual([]);
  });

  test("フック(スピン)ボタンを切り替えられる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const straightButton = page.getByTestId("pin-alley-spin-straight");
    const hookLeftButton = page.getByTestId("pin-alley-spin-hook-left");
    const hookRightButton = page.getByTestId("pin-alley-spin-hook-right");

    await expect(straightButton).toHaveAttribute("aria-pressed", "true");

    await hookLeftButton.click();
    await expect(hookLeftButton).toHaveAttribute("aria-pressed", "true");
    await expect(straightButton).toHaveAttribute("aria-pressed", "false");

    await hookRightButton.click();
    await expect(hookRightButton).toHaveAttribute("aria-pressed", "true");
    await expect(hookLeftButton).toHaveAttribute("aria-pressed", "false");

    // 投球しても壊れない(選択したスピンのまま投げられる)
    await throwStraight(page);
    await expect
      .poll(() => readThrowsUsed(page), { message: "フック選択中でも投球できる" })
      .toBe(1);

    expect(errors, "スピン切替中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても操作と進行が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await throwStraight(page);
    await expect.poll(() => readThrowsUsed(page), { message: "縦長でも投球数が進む" }).toBe(1);

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    await throwStraight(page);
    await expect.poll(() => readThrowsUsed(page), { message: "横長でも投球数が進む" }).toBe(2);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("全10投を終えるとゲームオーバーになり、リスタートで最初から遊べる", async ({ page }) => {
    // 10回分のドラッグ投球を直列で行うため、既定の60秒では(特にモバイル相当の
    // エミュレーションや重いサンドボックスで)間に合わないことがある。余裕を持たせる。
    test.setTimeout(120_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    for (let i = 0; i < 10; i++) {
      await throwStraight(page);
      await expect
        .poll(() => readThrowsUsed(page), { message: `投球${i + 1}回目が進む` })
        .toBe(i + 1);
    }

    await expect(
      page.getByTestId("pin-alley-gameover"),
      "全10投を終えると終了表示になる",
    ).toBeVisible();

    await page.getByTestId("pin-alley-restart").click();

    await expect(
      page.getByTestId("pin-alley-gameover"),
      "リスタートで終了表示が消える",
    ).toBeHidden();
    expect(await readThrowsUsed(page), "リスタートで投球数が0に戻る").toBe(0);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);

    expect(errors, "ゲームオーバー/リスタート中にエラーが出ていない").toEqual([]);
  });
});
