import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/washi-flow";

async function readTimerSeconds(page: Page): Promise<number> {
  const text = await page.getByTestId("washi-flow-timer").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `タイマーの表示から秒数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readPulpRemaining(page: Page): Promise<number> {
  const text = await page.getByTestId("washi-flow-pulp").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `パルプ残量の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readQualityPercent(page: Page): Promise<number> {
  const text = await page.getByTestId("washi-flow-quality").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `出来栄えの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readLivesCount(page: Page): Promise<number> {
  const text = await page.getByTestId("washi-flow-lives").innerText();
  return [...text].filter((char) => char === "❤").length;
}

async function readRoundNumber(page: Page): Promise<number> {
  const text = await page.getByTestId("washi-flow-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ラウンド表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

test.describe("Washi Flow のストーリー", () => {
  test("パルプを注ぐと残量が減り、一時停止・再開までを通しで操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 立ち上がり: スコア・ラウンド・ライフ・パルプ・制限時間が出ている
    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readRoundNumber(page), "開始時は第1枚").toBe(1);
    expect(await readLivesCount(page), "開始時のライフは満タン").toBe(3);
    const initialPulp = await readPulpRemaining(page);
    expect(initialPulp, "パルプ残量が表示されている").toBeGreaterThan(0);
    const startedAt = await readTimerSeconds(page);
    expect(startedAt, "制限時間が表示されている").toBeGreaterThan(0);

    // ラウンドが実際に進む
    await expect
      .poll(() => readTimerSeconds(page), { message: "残り時間が減っていく" })
      .toBeLessThan(startedAt);

    // パルプを注ぐ（このゲームの中心操作）。舟の複数箇所をなぞる。
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.1, yRatio: 0.2 }, { xRatio: 0.9, yRatio: 0.25 });
    await dragOnStage(page, stage, { xRatio: 0.9, yRatio: 0.55 }, { xRatio: 0.1, yRatio: 0.6 });

    await expect
      .poll(() => readPulpRemaining(page), { message: "注いだ分だけパルプ残量が減る" })
      .toBeLessThan(initialPulp);

    const qualityAfterPouring = await readQualityPercent(page);
    expect(
      qualityAfterPouring >= 0 && qualityAfterPouring <= 100,
      "出来栄えが0〜100の範囲で表示されている",
    ).toBe(true);

    // 一時停止するとオーバーレイが出て、時間もパルプ消費も止まる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedAt = await readTimerSeconds(page);
    const pulpWhilePaused = await readPulpRemaining(page);
    await waitForFrames(page, 60);
    expect(await readTimerSeconds(page), "一時停止中は残り時間が減らない").toBe(pausedAt);
    expect(await readPulpRemaining(page), "一時停止中はパルプも減らない").toBe(pulpWhilePaused);

    // 一時停止中に注いでも壊れない・進行しない
    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.5 }, { xRatio: 0.6, yRatio: 0.55 });
    expect(await readPulpRemaining(page), "一時停止中の操作でパルプが減らない").toBe(
      pulpWhilePaused,
    );

    // 再開すると続きから進む
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect
      .poll(() => readTimerSeconds(page), { message: "再開後は残り時間がまた減る" })
      .toBeLessThan(pausedAt);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("何も注がずに漉き上げると不合格になり、ライフが減って同じ1枚目でやり直しになる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    expect(await readLivesCount(page)).toBe(3);
    expect(await readRoundNumber(page)).toBe(1);

    await page.getByTestId("washi-flow-lift").click();
    await waitForFrames(page, 5);

    await expect(page.getByTestId("washi-flow-result")).toContainText("失敗");
    expect(await readLivesCount(page), "不合格でライフが1減る").toBe(2);
    expect(await readRoundNumber(page), "不合格ではラウンドが進まない").toBe(1);
    expect(await readScore(page), "不合格では得点が増えない").toBe(0);

    expect(errors, "漉き上げ操作中にエラーが出ていない").toEqual([]);
  });

  test("不合格を繰り返すとゲームオーバーになり、もう一度あそぶで最初からやり直せる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const liftButton = page.getByTestId("washi-flow-lift");
    for (let i = 0; i < 3; i++) {
      await liftButton.click();
      await waitForFrames(page, 5);
    }

    await expect(page.getByTestId("washi-flow-gameover")).toBeVisible();
    expect(await readLivesCount(page), "ゲームオーバー時はライフが0").toBe(0);

    // ゲームオーバーのオーバーレイがステージを覆うため、なぞっても下のキャンバスには届かず
    // 状態は変わらないはず。
    const frozenScore = await readScore(page);
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.3 }, { xRatio: 0.6, yRatio: 0.6 });
    await waitForFrames(page, 10);
    expect(await readScore(page), "ゲームオーバー後は得点が変わらない").toBe(frozenScore);

    await page.getByTestId("washi-flow-restart").click();
    await expect(page.getByTestId("washi-flow-gameover")).toBeHidden();
    expect(await readLivesCount(page), "リセットでライフが満タンに戻る").toBe(3);
    expect(await readRoundNumber(page), "リセットで第1枚に戻る").toBe(1);
    expect(await readScore(page), "リセットで得点が0に戻る").toBe(0);

    expect(errors, "ゲームオーバー〜リセットの間にエラーが出ていない").toEqual([]);
  });

  test("一時停止ボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const pauseButton = page.getByTestId("game-shell-pause");

    // 偶数回連打 → 最終的に「再開中」に戻っているはず
    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    const runningAt = await readTimerSeconds(page);
    await expect
      .poll(() => readTimerSeconds(page), { message: "連打後も進行している" })
      .toBeLessThan(runningAt);

    // 奇数回連打 → 「一時停止中」で止まっているはず
    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    const pausedAt = await readTimerSeconds(page);
    await waitForFrames(page, 60);
    expect(await readTimerSeconds(page), "連打後の一時停止も効いている").toBe(pausedAt);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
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

    // リサイズ後も注げる
    const pulpBeforePour = await readPulpRemaining(page);
    await dragOnStage(page, stage, { xRatio: 0.2, yRatio: 0.2 }, { xRatio: 0.7, yRatio: 0.6 });
    await expect
      .poll(() => readPulpRemaining(page), { message: "リサイズ後も注ぐとパルプが減る" })
      .toBeLessThan(pulpBeforePour);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
