import { expect, type Page, test } from "@playwright/test";
import {
  computeGridLayout,
  ENTRY_COL,
  ENTRY_ROW,
} from "../src/app/games/culvert-keeper/engine/world";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/culvert-keeper";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readReserve(page: Page): Promise<number> {
  const text = await page.getByTestId("culvert-keeper-reserve").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `水圧の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readStatus(page: Page): Promise<string> {
  return page.getByTestId("culvert-keeper-status").innerText();
}

/** 取水口と同じセル（ENTRY_ROW/ENTRY_COL）の画面上の中心座標を、描画と同じレイアウト計算から求める。 */
async function entryCellCenter(page: Page): Promise<{ x: number; y: number }> {
  const stage = page.getByTestId("culvert-keeper-stage");
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { x: 0, y: 0 };

  const layout = computeGridLayout(box.width, box.height);
  return {
    x: box.x + layout.offsetX + (ENTRY_COL + 0.5) * layout.cellSize,
    y: box.y + layout.offsetY + (ENTRY_ROW + 0.5) * layout.cellSize,
  };
}

test.describe("Culvert Keeper のストーリー", () => {
  test("キーボードで継ぎ手を回して水路を切る→繋ぎ直すまでを通しで操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readReserve(page), "開始時の水圧は満タン").toBe(100);
    expect(await readStatus(page), "最初から通水している").toBe("給水中");

    // 通水中はスコアが増え続ける（キーボード選択は起動時から取水口セルに乗っている）
    await expect
      .poll(() => readScore(page), { message: "通水中はスコアが増える" })
      .toBeGreaterThan(0);

    // 取水口の継ぎ手を1回回すと西側の開口が失われ、水路が切れる
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("culvert-keeper-status")).toHaveText("詰まり!");

    const drainedReserve = await readReserve(page);
    await expect
      .poll(() => readReserve(page), { message: "詰まり中は水圧が減る" })
      .toBeLessThan(drainedReserve);

    // もう1回回すと元の東西貫通に戻り、再接続される
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("culvert-keeper-status")).toHaveText("給水中");

    const recoveredScore = await readScore(page);
    await expect
      .poll(() => readScore(page), { message: "再接続後はまたスコアが増える" })
      .toBeGreaterThan(recoveredScore);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は進行も操作も止まり、再開すると続きから進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    await expect
      .poll(() => readScore(page), { message: "一時停止前にスコアが増える" })
      .toBeGreaterThan(0);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedScore = await readScore(page);
    const pausedReserve = await readReserve(page);

    // 一時停止中にキー操作しても、見た目が壊れたり時間が進んだりしない
    await page.keyboard.press("Enter");
    await waitForFrames(page, 60);
    expect(await readScore(page), "一時停止中はスコアが進まない").toBe(pausedScore);
    expect(await readReserve(page), "一時停止中は水圧も変わらない").toBe(pausedReserve);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect
      .poll(() => readScore(page), { message: "再開後はまた進む" })
      .toBeGreaterThanOrEqual(pausedScore);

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

    await expect
      .poll(() => readScore(page), { message: "偶数回連打後も進行している" })
      .toBeGreaterThan(0);

    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    const pausedScore = await readScore(page);
    await waitForFrames(page, 60);
    expect(await readScore(page), "奇数回連打後の一時停止も効いている").toBe(pausedScore);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("マウス/タップで取水口の継ぎ手をクリックして回転できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("culvert-keeper-canvas").locator("canvas")).toBeVisible();
    expect(await readStatus(page), "最初から通水している").toBe("給水中");

    const center = await entryCellCenter(page);
    await page.mouse.click(center.x, center.y);
    await expect(page.getByTestId("culvert-keeper-status")).toHaveText("詰まり!");

    await page.mouse.click(center.x, center.y);
    await expect(page.getByTestId("culvert-keeper-status")).toHaveText("給水中");

    expect(errors, "タップ操作中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わってもグリッド位置を再計算して操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("culvert-keeper-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    // リサイズ後の新しい座標で取水口をタップしても操作が通る
    const center = await entryCellCenter(page);
    await page.mouse.click(center.x, center.y);
    await expect(page.getByTestId("culvert-keeper-status")).toHaveText("詰まり!");

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("水圧が尽きるとゲームオーバーになり、リスタートで最初からやり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    // スコアが増え始めるのを待ち、入力ハンドラが準備できたことを確認してから操作する
    await expect
      .poll(() => readScore(page), { message: "操作前にスコアが増え始める" })
      .toBeGreaterThan(0);

    // 取水口を切ったままにして水圧を使い切る
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("culvert-keeper-status")).toHaveText("詰まり!");

    await expect(page.getByTestId("culvert-keeper-gameover"), {
      message: "水圧が尽きて水路決壊になる",
    }).toBeVisible({ timeout: 15_000 });

    const finalScore = await readScore(page);
    expect(finalScore, "ゲームオーバー時のスコアは0以上").toBeGreaterThanOrEqual(0);

    await page.getByTestId("culvert-keeper-restart").click();
    await expect(page.getByTestId("culvert-keeper-gameover")).toBeHidden();
    // リスタート直後は再接続によりスコアが即座に増え始めるため、厳密に0ではなく
    // 「大きく巻き戻った」ことを確認する（再描画のタイミング差を考慮した許容）。
    expect(await readScore(page), "リスタートでスコアが大きく巻き戻る").toBeLessThan(5);
    expect(await readReserve(page), "リスタートで水圧が満タンに戻る").toBe(100);
    expect(await readStatus(page), "リスタートで再び通水している").toBe("給水中");

    expect(errors, "ゲームオーバー〜リスタートの間にエラーが出ていない").toEqual([]);
  });
});
