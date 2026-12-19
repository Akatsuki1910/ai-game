import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/soap-slice";

async function readPieceProgress(page: Page): Promise<{ current: number; target: number }> {
  const text = await page.getByTestId("soap-slice-pieces").innerText();
  const matched = text.match(/(\d+)\s*\/\s*(\d+)/);
  expect(matched, `カット進捗の表示から枚数を読み取れる: "${text}"`).not.toBeNull();
  return { current: Number(matched?.[1]), target: Number(matched?.[2]) };
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("soap-slice-lives").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ライフの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1]);
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("soap-slice-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ラウンドの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1]);
}

async function readTimerSeconds(page: Page): Promise<number> {
  const text = await page.getByTestId("soap-slice-timer").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `タイマーの表示から秒数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

test.describe("Soap Slice のストーリー", () => {
  test("石鹸を中央で切るとラウンドが進み、得点が入る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    const before = await readPieceProgress(page);
    expect(before, "開始時は1/2枚").toEqual({ current: 1, target: 2 });
    const roundBefore = await readRound(page);

    const stage = page.getByTestId("game-shell-stage");
    // 石鹸の中央を縦にドラッグして切る（石鹸はステージ中央付近、縦方向はおよそ0.35〜0.65の帯に描かれる）
    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.4 }, { xRatio: 0.5, yRatio: 0.6 });
    await waitForFrames(page, 10);

    await expect
      .poll(() => readRound(page), { message: "ちょうど半分に切ると成功して次のラウンドに進む" })
      .toBeGreaterThan(roundBefore);

    const score = Number(
      (await page.getByTestId("game-shell-score").innerText()).replace(/\D/g, ""),
    );
    expect(score, "成功して得点が入っている").toBeGreaterThan(0);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("薄すぎるカットは無効で、連打しても枚数が増えない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    const before = await readPieceProgress(page);

    // 石鹸の左端ギリギリをかすめる極端なドラッグ（薄すぎて無効になるはず）
    for (let i = 0; i < 3; i++) {
      await dragOnStage(
        page,
        stage,
        { xRatio: 0.2, yRatio: 0.25 },
        { xRatio: 0.205, yRatio: 0.75 },
      );
      await waitForFrames(page, 5);
    }

    const after = await readPieceProgress(page);
    expect(after.current, "薄すぎるカットは枚数を変えない").toBe(before.current);

    expect(errors, "連打してもエラーが出ていない").toEqual([]);
  });

  test("一時停止中にドラッグしてもカットが発生しない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    const before = await readPieceProgress(page);
    const timeBefore = await readTimerSeconds(page);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.4 }, { xRatio: 0.5, yRatio: 0.6 });
    await waitForFrames(page, 20);

    expect(await readTimerSeconds(page), "一時停止中は時間が減らない").toBe(timeBefore);
    const after = await readPieceProgress(page);
    expect(after.current, "一時停止中はカットも成立しない").toBe(before.current);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "一時停止の操作でエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになり、リセットでやり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 何も切らずに時間切れを繰り返してライフを削り切る（ライフ初期値は3）
    await expect
      .poll(() => readLives(page), { timeout: 60_000, message: "1回目の時間切れでライフが減る" })
      .toBeLessThan(3);
    await expect
      .poll(() => readLives(page), { timeout: 60_000, message: "2回目の時間切れでライフが減る" })
      .toBeLessThan(2);
    await expect
      .poll(() => readLives(page), {
        timeout: 60_000,
        message: "3回目の時間切れでゲームオーバーになる",
      })
      .toBe(0);

    await expect(page.getByTestId("soap-slice-gameover")).toBeVisible();

    await page.getByTestId("soap-slice-restart").click();
    await expect(page.getByTestId("soap-slice-gameover")).toBeHidden();
    expect(await readLives(page), "リセットでライフが全回復する").toBe(3);
    expect(await readRound(page), "リセットでラウンド1に戻る").toBe(1);

    expect(errors, "ゲームオーバー〜リセットの間にエラーが出ていない").toEqual([]);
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

    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.3 }, { xRatio: 0.5, yRatio: 0.7 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "リサイズ後も操作を受け付ける").toBeVisible();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
