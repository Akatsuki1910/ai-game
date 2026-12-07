import { expect, type Page, test } from "@playwright/test";
import { maxModeForRound } from "../src/app/games/resonance-plate/engine/resonancePlate";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/resonance-plate";

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("resonance-plate-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ラウンド表示から番号を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("resonance-plate-lives").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ライフ表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readTimerSeconds(page: Page): Promise<number> {
  const text = await page.getByTestId("resonance-plate-timer").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `タイマーの表示から秒数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/** 目標の帯のおおよその中心へドラッグし続け、保持ゲージを満タンにしてラウンドを進める。 */
async function holdOnTarget(page: Page): Promise<void> {
  const stage = page.getByTestId("game-shell-stage");
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return;

  const target = await page.getByTestId("resonance-plate-target").innerText();
  const matched = target.match(/m=(\d+)\s*\/\s*n=(\d+)/);
  expect(matched, `目標の表示からモード数を読み取れる: "${target}"`).not.toBeNull();
  const maxMode = maxModeForRound(await readRound(page));

  const targetNx = Number(matched?.[1] ?? 1);
  const targetNy = Number(matched?.[2] ?? 1);
  const xRatio = maxMode > 1 ? (targetNx - 1) / (maxMode - 1) : 0.5;
  const yRatio = maxMode > 1 ? (targetNy - 1) / (maxMode - 1) : 0.5;

  await page.mouse.move(box.x + box.width * xRatio, box.y + box.height * yRatio);
  await page.mouse.down();
  await waitForFrames(page, 180);
  await page.mouse.up();
}

test.describe("Resonance Plate のストーリー", () => {
  test("遊び始めてから周波数を合わせてラウンドを進め、一時停止もできる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    const startRound = await readRound(page);
    expect(startRound, "1ラウンド目から始まる").toBe(1);
    expect(await readLives(page), "ライフが残っている").toBeGreaterThan(0);

    // 一時停止すると残り時間が止まる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    const pausedAt = await readTimerSeconds(page);
    await waitForFrames(page, 60);
    expect(await readTimerSeconds(page), "一時停止中は残り時間が減らない").toBe(pausedAt);

    // 一時停止中にドラッグしても壊れない
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.3 }, { xRatio: 0.7, yRatio: 0.7 });
    expect(await readTimerSeconds(page), "一時停止中の操作で時間が動かない").toBe(pausedAt);

    // 再開すると進む
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    // 目標の帯へ合わせて保持し続けるとラウンドが進む
    await expect
      .poll(
        async () => {
          await holdOnTarget(page);
          return readRound(page);
        },
        { message: "保持を繰り返すとラウンドが進む", timeout: 30000 },
      )
      .toBeGreaterThan(startRound);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止ボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const pauseButton = page.getByTestId("game-shell-pause");

    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    const runningAt = await readTimerSeconds(page);
    await expect
      .poll(() => readTimerSeconds(page), { message: "連打後も進行している" })
      .toBeLessThan(runningAt);

    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    const pausedAt = await readTimerSeconds(page);
    await waitForFrames(page, 60);
    expect(await readTimerSeconds(page), "連打後の一時停止も効いている").toBe(pausedAt);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("合わせ続けられないと時間切れでライフが減り、尽きるとリスタートできる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const startLives = await readLives(page);

    // あえて何も操作せずニュートラルのまま放置し、タイムアウトを繰り返させる。
    await expect
      .poll(() => readLives(page), { message: "操作しないとライフが減る", timeout: 45000 })
      .toBeLessThan(startLives);

    await expect
      .poll(async () => (await page.getByTestId("resonance-plate-gameover").isVisible()) || null, {
        message: "放置し続けるとゲームオーバーになる",
        timeout: 60000,
      })
      .toBeTruthy();

    await page.getByTestId("resonance-plate-restart").click();
    await expect(page.getByTestId("resonance-plate-gameover")).toBeHidden();
    expect(await readLives(page), "リスタートでライフが戻る").toBe(startLives);
    expect(await readRound(page), "リスタートで1ラウンド目に戻る").toBe(1);

    expect(errors, "放置中にエラーが出ていない").toEqual([]);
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

    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.5 }, { xRatio: 0.55, yRatio: 0.45 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "リサイズ後も操作できる").toBeVisible();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
