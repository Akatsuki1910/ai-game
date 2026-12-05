import { expect, type Page, test } from "@playwright/test";
import {
  computeTowerLayout,
  INITIAL_LAYER_COUNT,
  slotCenter,
  TOTAL_BLOCK_COUNT,
} from "../src/app/games/teeter-spire/engine/tower";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/teeter-spire";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readRemaining(page: Page): Promise<number> {
  const text = await page.getByTestId("teeter-spire-remaining").innerText();
  const matched = text.match(/(\d+)\//);
  expect(matched, `残数の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readStability(page: Page): Promise<number> {
  const text = await page.getByTestId("teeter-spire-stability").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `安定度の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/** スロット(layer, slot)の画面上の中心座標を、描画と同じレイアウト計算から求める。 */
async function slotScreenCenter(
  page: Page,
  pos: { layer: number; slot: 0 | 1 | 2 },
): Promise<{ x: number; y: number }> {
  const stage = page.getByTestId("teeter-spire-stage");
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { x: 0, y: 0 };

  const layout = computeTowerLayout(box.width, box.height);
  const center = slotCenter(layout, pos);
  return { x: box.x + center.x, y: box.y + center.y };
}

async function layoutBlockWidth(page: Page): Promise<number> {
  const stage = page.getByTestId("teeter-spire-stage");
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return 0;
  return computeTowerLayout(box.width, box.height).blockWidth;
}

/** キーボードでカーソルを最上段・右スロットへ移動する(初期カーソルは中段・中央)。 */
async function moveSelectionToTopRight(page: Page): Promise<void> {
  for (let i = 0; i < INITIAL_LAYER_COUNT; i++) await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowRight");
}

test.describe("Teeter Spire のストーリー", () => {
  test("キーボードでブロックを引き出すとスコアが増え、残数が減る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readRemaining(page), "開始時は全ブロックが残っている").toBe(TOTAL_BLOCK_COUNT);
    expect(await readStability(page), "開始時の安定度は満タン").toBe(100);

    await moveSelectionToTopRight(page);

    // Enter長押しで引き出し進捗が1に達するまで保持し(1.1進捗/秒×1.5秒分≒90フレーム)、離して確定する。
    // 確定(撤去)はkeyupのタイミングで起きるため、保持中ではなく離した後に残数を確認する。
    await page.keyboard.down("Enter");
    await waitForFrames(page, 90);
    await page.keyboard.up("Enter");

    expect(await readRemaining(page), "1本撤去されている").toBe(TOTAL_BLOCK_COUNT - 1);
    expect(await readScore(page), "撤去した分だけスコアが増える").toBe(10);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("進捗が足りないまま離すと撤去されず、残数もスコアも変わらない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const center = await slotScreenCenter(page, { layer: INITIAL_LAYER_COUNT - 1, slot: 2 });
    const blockWidth = await layoutBlockWidth(page);

    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    // 閾値(ブロック幅の1.1倍)に届かない半端な距離だけドラッグする。
    await page.mouse.move(center.x + blockWidth * 0.4, center.y, { steps: 5 });
    await waitForFrames(page, 10);
    await page.mouse.up();

    expect(await readRemaining(page), "撤去されていない").toBe(TOTAL_BLOCK_COUNT);
    expect(await readScore(page), "スコアも変わらない").toBe(0);

    expect(errors, "半端なドラッグ中にエラーが出ていない").toEqual([]);
  });

  test("マウス/タップでブロックを十分な距離ドラッグすると撤去できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("teeter-spire-canvas").locator("canvas")).toBeVisible();

    const center = await slotScreenCenter(page, { layer: INITIAL_LAYER_COUNT - 1, slot: 2 });
    const blockWidth = await layoutBlockWidth(page);

    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + blockWidth * 1.3, center.y, { steps: 8 });
    await page.mouse.up();

    expect(await readRemaining(page), "ドラッグで撤去できる").toBe(TOTAL_BLOCK_COUNT - 1);
    expect(await readScore(page), "スコアが増える").toBe(10);

    expect(errors, "ドラッグ操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は操作を受け付けず、再開すると続きから進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    await moveSelectionToTopRight(page);
    await page.keyboard.down("Enter");
    await waitForFrames(page, 90);
    await page.keyboard.up("Enter");
    expect(await readRemaining(page), "最初の1本を撤去する").toBeLessThan(TOTAL_BLOCK_COUNT);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedRemaining = await readRemaining(page);
    const pausedScore = await readScore(page);

    // 一時停止中に次のブロックを引こうとしても進行しない
    await page.keyboard.press("ArrowDown");
    await page.keyboard.down("Enter");
    await waitForFrames(page, 60);
    await page.keyboard.up("Enter");
    expect(await readRemaining(page), "一時停止中は残数が変わらない").toBe(pausedRemaining);
    expect(await readScore(page), "一時停止中はスコアも変わらない").toBe(pausedScore);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await page.keyboard.down("Enter");
    await waitForFrames(page, 90);
    await page.keyboard.up("Enter");
    expect(await readRemaining(page), "再開後はまた引き出せる").toBeLessThan(pausedRemaining);

    expect(errors, "一時停止の操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止ボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const pauseButton = page.getByTestId("game-shell-pause");

    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    const remainingPaused = await readRemaining(page);
    await waitForFrames(page, 60);
    expect(await readRemaining(page), "奇数回連打後の一時停止も効いている").toBe(remainingPaused);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わってもブロック位置を再計算して操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("teeter-spire-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 1000, height: 560 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    // リサイズ後の新しい座標でドラッグしても操作が通る。内部のレイアウト再計算
    // (ResizeObserver→React再描画)がこのテストの計算と同じフレームで終わっているとは
    // 限らないため、ずれていた場合は数フレーム待って座標を取り直し再試行する。
    for (let attempt = 0; attempt < 5; attempt++) {
      const center = await slotScreenCenter(page, { layer: INITIAL_LAYER_COUNT - 1, slot: 0 });
      const blockWidth = await layoutBlockWidth(page);
      await page.mouse.move(center.x, center.y);
      await page.mouse.down();
      await page.mouse.move(center.x - blockWidth * 1.3, center.y, { steps: 8 });
      await page.mouse.up();

      if ((await readRemaining(page)) === TOTAL_BLOCK_COUNT - 1) break;
      await waitForFrames(page, 20);
    }

    expect(await readRemaining(page), "リサイズ後もドラッグで撤去できる").toBe(
      TOTAL_BLOCK_COUNT - 1,
    );

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("片側ばかり引き抜くと塔が崩れてゲームオーバーになり、リスタートで最初からやり直せる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    await moveSelectionToTopRight(page);

    const gameOver = page.getByTestId("teeter-spire-gameover");

    for (let i = 0; i < INITIAL_LAYER_COUNT; i++) {
      if (await gameOver.isVisible()) break;

      // 長押し(90フレーム分)で1本撤去を試みる。保持中に塔が崩れることもあるので、
      // 離した後に「撤去できたか」「崩壊したか」のどちらかが起きていればよい。
      await page.keyboard.down("Enter");
      await waitForFrames(page, 90);
      await page.keyboard.up("Enter");
      if (await gameOver.isVisible()) break;
      await page.keyboard.press("ArrowDown");
    }

    await expect(page.getByTestId("teeter-spire-gameover"), {
      message: "片側ばかり抜くと塔が崩れる",
    }).toBeVisible({ timeout: 10_000 });

    const finalScore = await readScore(page);
    expect(finalScore, "ゲームオーバー時のスコアは0より大きい").toBeGreaterThan(0);

    await page.getByTestId("teeter-spire-restart").click();
    await expect(page.getByTestId("teeter-spire-gameover")).toBeHidden();
    expect(await readRemaining(page), "リスタートで全ブロックが戻る").toBe(TOTAL_BLOCK_COUNT);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readStability(page), "リスタートで安定度が満タンに戻る").toBe(100);

    expect(errors, "ゲームオーバー〜リスタートの間にエラーが出ていない").toEqual([]);
  });
});
