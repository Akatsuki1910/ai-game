import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/plank-maze";

async function readLevelNumber(page: Page): Promise<number> {
  const text = await page.getByTestId("plank-maze-level").innerText();
  const matched = text.match(/面\s*(\d+)/);
  expect(matched, `面の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readLivesText(page: Page): Promise<string> {
  return page.getByTestId("plank-maze-lives").innerText();
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

test.describe("Plank Maze のストーリー", () => {
  test("起動直後はHUDが初期状態で表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("plank-maze-level")).toBeVisible();
    await expect(page.getByTestId("plank-maze-timer")).toBeVisible();
    await expect(page.getByTestId("plank-maze-lives")).toBeVisible();

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLevelNumber(page), "開始時は1面目").toBe(1);
    expect(await readLivesText(page), "開始時はライフ満タン").toBe("●●●");

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("右へ傾け続けるとゴールへ到達し、スコアが増えて次の面へ進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.keyboard.down("ArrowRight");
    await expect
      .poll(() => readLevelNumber(page), {
        message: "ゴールに到達すると面が進む",
        timeout: 15_000,
      })
      .toBeGreaterThan(1);
    await page.keyboard.up("ArrowRight");

    expect(await readScore(page), "クリア報酬でスコアが増えている").toBeGreaterThan(0);
    expect(await readLivesText(page), "ゴールではライフは減らない").toBe("●●●");

    expect(errors, "クリアまでの操作でエラーが出ていない").toEqual([]);
  });

  test("下へ傾け続けると穴に落ちてライフが減り、同じ面からやり直す", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.keyboard.down("ArrowDown");
    await expect
      .poll(() => readLivesText(page), {
        message: "穴に落ちるとライフが減る",
        timeout: 15_000,
      })
      .toBe("●●○");
    await page.keyboard.up("ArrowDown");

    expect(await readLevelNumber(page), "落ちても面は変わらない").toBe(1);

    expect(errors, "落下までの操作でエラーが出ていない").toEqual([]);
  });

  test("一時停止中は進行が完全に止まり、連打しても状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const livesWhilePaused = await readLivesText(page);
    const levelWhilePaused = await readLevelNumber(page);

    // 一時停止中にキーを押しっぱなしにしても進行しない
    await page.keyboard.down("ArrowDown");
    await waitForFrames(page, 60);
    await page.keyboard.up("ArrowDown");
    expect(await readLivesText(page), "一時停止中はライフが減らない").toBe(livesWhilePaused);
    expect(await readLevelNumber(page), "一時停止中は面が進まない").toBe(levelWhilePaused);

    // 再開して進行状態に戻す
    const pauseButton = page.getByTestId("game-shell-pause");
    await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    // 偶数回連打 → 「再開中」に戻っているはず
    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    // 奇数回連打 → 「一時停止中」で止まっているはず
    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "一時停止の連打でエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになり、リスタートで最初からやり直せる", async ({ page }) => {
    test.setTimeout(60_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.keyboard.down("ArrowDown");
    await expect(
      page.getByTestId("plank-maze-gameover"),
      "ライフが尽きると墜落表示が出る",
    ).toBeVisible({
      timeout: 45_000,
    });
    await page.keyboard.up("ArrowDown");

    expect(await readLivesText(page), "ゲームオーバー時はライフ0").toBe("○○○");

    await page.getByTestId("plank-maze-restart").click();
    await expect(
      page.getByTestId("plank-maze-gameover"),
      "リスタートでオーバーレイが消える",
    ).toBeHidden();
    expect(await readLivesText(page), "リスタートでライフが全回復する").toBe("●●●");
    expect(await readLevelNumber(page), "リスタートで1面目に戻る").toBe(1);
    expect(await readScore(page), "リスタートでスコアも0に戻る").toBe(0);

    expect(errors, "ゲームオーバーとリスタートでエラーが出ていない").toEqual([]);
  });

  test("ドラッグ(マウス/タッチ共通)でもトレイを傾けられ、画面サイズが変わっても遊べる", async ({
    page,
  }) => {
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

    // リサイズ後もドラッグでボールが動かせる(ゴール方向へ長めにドラッグし続ける)
    const scoreBeforeDrag = await readScore(page);
    const box = await stage.boundingBox();
    expect(box, "ステージの領域が取得できる").not.toBeNull();
    if (box) {
      const from = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 };
      const to = { x: box.x + box.width * 0.9, y: box.y + box.height * 0.5 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 5 });
      await waitForFrames(page, 40);
      await page.mouse.up();
    }
    await expect(stage.locator("canvas"), "ドラッグ操作後もキャンバスが生きている").toBeVisible();
    expect(await readScore(page), "ドラッグ後もスコアは減らない").toBeGreaterThanOrEqual(
      scoreBeforeDrag,
    );

    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.5 }, { xRatio: 0.6, yRatio: 0.35 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "追加のドラッグ後もキャンバスが生きている").toBeVisible();

    expect(errors, "リサイズとドラッグ操作でエラーが出ていない").toEqual([]);
  });
});
