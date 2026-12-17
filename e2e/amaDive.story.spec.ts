import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/ama-dive";
const DIVE_TIMEOUT_MS = 15_000;

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readOxygenPercent(page: Page): Promise<number> {
  const text = await page.getByTestId("ama-dive-oxygen").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `酸素の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function stageBox(stage: Locator) {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  return box;
}

/** マウスを押したまま離さず、ステージ上の比率座標へ移動する(長押しで泳ぎ続ける操作)。 */
async function holdSwimTowards(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
  ratio: { xRatio: number; yRatio: number },
): Promise<void> {
  const point = { x: box.x + box.width * ratio.xRatio, y: box.y + box.height * ratio.yRatio };
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x, point.y, { steps: 3 });
}

test.describe("Ama Dive のストーリー", () => {
  test("潜って酸素を消費し、水面に戻ると回復する", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    const startOxygen = await readOxygenPercent(page);
    expect(startOxygen, "開始時は酸素がほぼ満タン").toBeGreaterThanOrEqual(99);

    const stage = page.getByTestId("game-shell-stage");
    const box = await stageBox(stage);
    if (!box) return;

    // 深く潜ったままにする(長押しで泳ぎ続ける、まだ離さない)
    await holdSwimTowards(page, box, { xRatio: 0.5, yRatio: 0.88 });
    await expect
      .poll(() => readOxygenPercent(page), {
        message: "潜っている間は酸素が減り続ける",
        timeout: DIVE_TIMEOUT_MS,
      })
      .toBeLessThan(startOxygen - 10);

    const loweredOxygen = await readOxygenPercent(page);

    // 水面付近へ向きを変える(まだ押したまま)
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.04, { steps: 5 });
    await expect
      .poll(() => readOxygenPercent(page), {
        message: "水面に戻ると酸素が回復する",
        timeout: DIVE_TIMEOUT_MS,
      })
      .toBeGreaterThan(loweredOxygen);

    await page.mouse.up();
    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は酸素が変化せず、連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const stage = page.getByTestId("game-shell-stage");
    const box = await stageBox(stage);
    if (!box) return;

    const startOxygen = await readOxygenPercent(page);
    await holdSwimTowards(page, box, { xRatio: 0.5, yRatio: 0.7 });
    await expect
      .poll(() => readOxygenPercent(page), {
        message: "潜水を開始すると酸素が減る",
        timeout: DIVE_TIMEOUT_MS,
      })
      .toBeLessThan(startOxygen);
    await page.mouse.up();

    const pauseButton = page.getByTestId("game-shell-pause");
    await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedOxygen = await readOxygenPercent(page);
    await waitForFrames(page, 60);
    expect(await readOxygenPercent(page), "一時停止中は酸素が変化しない").toBe(pausedOxygen);

    // 一時停止中に泳ごうとしても状態は変わらない
    await holdSwimTowards(page, box, { xRatio: 0.3, yRatio: 0.9 });
    expect(await readOxygenPercent(page), "一時停止中の操作で酸素が動かない").toBe(pausedOxygen);
    await page.mouse.up();

    // 偶数回連打 → 再開中に戻る
    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    await holdSwimTowards(page, box, { xRatio: 0.5, yRatio: 0.7 });
    await expect
      .poll(() => readOxygenPercent(page), {
        message: "再開後はまた酸素が減る",
        timeout: DIVE_TIMEOUT_MS,
      })
      .toBeLessThan(pausedOxygen);
    await page.mouse.up();

    expect(errors, "連打・一時停止中の操作でエラーが出ていない").toEqual([]);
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

    const box = await stageBox(stage);
    if (!box) return;
    const oxygenBeforeDive = await readOxygenPercent(page);
    await holdSwimTowards(page, box, { xRatio: 0.5, yRatio: 0.85 });
    await expect
      .poll(() => readOxygenPercent(page), {
        message: "リサイズ後も潜水操作を受け付ける",
        timeout: DIVE_TIMEOUT_MS,
      })
      .toBeLessThan(oxygenBeforeDive);
    await page.mouse.up();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("酸欠になるとゲームオーバーになり、やり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    const box = await stageBox(stage);
    if (!box) return;

    // 最深部で泳ぎ続け、酸素を使い切らせる
    await holdSwimTowards(page, box, { xRatio: 0.5, yRatio: 0.97 });
    await expect
      .poll(async () => page.getByTestId("ama-dive-gameover").isVisible(), {
        message: "酸欠でゲームオーバー画面が出る",
        timeout: DIVE_TIMEOUT_MS,
      })
      .toBe(true);
    await page.mouse.up();

    expect(await readOxygenPercent(page), "ゲームオーバー時は酸素が0になっている").toBe(0);

    // やり直すと最初から遊べる
    await page.getByTestId("ama-dive-restart").click();
    await expect(page.getByTestId("ama-dive-gameover")).toBeHidden();
    expect(await readScore(page), "やり直すとスコアが0に戻る").toBe(0);
    expect(await readOxygenPercent(page), "やり直すと酸素が満タンに戻る").toBeGreaterThanOrEqual(
      99,
    );

    expect(errors, "ゲームオーバー・リスタート中にエラーが出ていない").toEqual([]);
  });
});
