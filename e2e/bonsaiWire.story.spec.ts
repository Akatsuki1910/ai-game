import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/bonsai-wire";

/**
 * エンジン(engine/world.ts)のラウンド1固定レイアウトに合わせた、
 * 2点ぶんのドラッグ元/先の相対座標。
 * - 点0(根本寄り): y比率0.53、目標オフセットは+0.2 → x比率0.7
 * - 点1(先端): y比率0.2、目標オフセットは-0.2 → x比率0.3
 */
const POINT0_START = { xRatio: 0.5, yRatio: 0.53 };
const POINT0_TARGET = { xRatio: 0.7, yRatio: 0.53 };
const POINT1_START = { xRatio: 0.5, yRatio: 0.2 };
const POINT1_TARGET = { xRatio: 0.3, yRatio: 0.2 };

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("bonsai-wire-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ラウンドの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1]);
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("bonsai-wire-lives").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ライフの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1]);
}

async function readMatchPercent(page: Page): Promise<number> {
  const text = await page.getByTestId("bonsai-wire-match").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `一致度の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1]);
}

async function readTimerSeconds(page: Page): Promise<number> {
  const text = await page.getByTestId("bonsai-wire-timer").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `タイマーの表示から秒数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function dragBothPointsToTarget(page: Page): Promise<void> {
  const stage = page.getByTestId("game-shell-stage");
  await dragOnStage(page, stage, POINT0_START, POINT0_TARGET);
  await waitForFrames(page, 5);
  await dragOnStage(page, stage, POINT1_START, POINT1_TARGET);
  await waitForFrames(page, 5);
}

test.describe("Bonsai Wire のストーリー", () => {
  test("目標のシルエットに枝を近づけて仕上げると、ラウンドが進み得点が入る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readRound(page), "開始時はラウンド1").toBe(1);
    expect(await readMatchPercent(page), "開始時は真っ直ぐで一致度が低い").toBeLessThan(70);

    await dragBothPointsToTarget(page);

    await expect
      .poll(() => readMatchPercent(page), { message: "目標に合わせると一致度が上がる" })
      .toBeGreaterThanOrEqual(70);

    await page.getByTestId("bonsai-wire-finalize").click();

    await expect.poll(() => readRound(page), { message: "仕上げると次のラウンドに進む" }).toBe(2);
    const score = Number(
      (await page.getByTestId("game-shell-score").innerText()).replace(/\D/g, ""),
    );
    expect(score, "成功して得点が入っている").toBeGreaterThan(0);
    expect(await readLives(page), "成功してもライフは減らない").toBe(3);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("合わせずに仕上げると失敗してライフが減り、同じラウンドをやり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const livesBefore = await readLives(page);
    await page.getByTestId("bonsai-wire-finalize").click();

    await expect
      .poll(() => readLives(page), { message: "合わないまま仕上げるとライフが減る" })
      .toBe(livesBefore - 1);
    expect(await readRound(page), "失敗ではラウンドが進まない").toBe(1);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はドラッグしても仕上げても反映されない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const timeBefore = await readTimerSeconds(page);
    const matchBefore = await readMatchPercent(page);
    const livesBefore = await readLives(page);

    // 一時停止オーバーレイがステージ全体を覆うため、ドラッグも「仕上げる」ボタンのクリックも
    // 実際のポインターイベントとしてはオーバーレイに吸収される。キーボードショートカット
    // (Enter)はオーバーレイに関係なく届くので、そちらでも反映されないことを確認する。
    await dragBothPointsToTarget(page);
    await page.keyboard.press("Enter");
    await waitForFrames(page, 20);

    expect(await readTimerSeconds(page), "一時停止中は残り時間が減らない").toBe(timeBefore);
    expect(await readMatchPercent(page), "一時停止中はドラッグが反映されない").toBe(matchBefore);
    expect(await readLives(page), "一時停止中は仕上げが反映されない").toBe(livesBefore);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect
      .poll(() => readTimerSeconds(page), { message: "再開後は残り時間がまた減る" })
      .toBeLessThan(timeBefore);

    expect(errors, "一時停止の操作でエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになり、リセットでやり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const finalizeButton = page.getByTestId("bonsai-wire-finalize");

    // 真っ直ぐのまま仕上げ続けて、毎回失敗させてライフを削り切る(初期ライフは3)
    await finalizeButton.click();
    await expect.poll(() => readLives(page), { message: "1回目の失敗でライフが減る" }).toBe(2);
    await finalizeButton.click();
    await expect.poll(() => readLives(page), { message: "2回目の失敗でライフが減る" }).toBe(1);
    await finalizeButton.click();
    await expect
      .poll(() => readLives(page), { message: "3回目の失敗でゲームオーバーになる" })
      .toBe(0);

    await expect(page.getByTestId("bonsai-wire-gameover")).toBeVisible();

    await page.getByTestId("bonsai-wire-restart").click();
    await expect(page.getByTestId("bonsai-wire-gameover")).toBeHidden();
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

    await dragBothPointsToTarget(page);
    await expect
      .poll(() => readMatchPercent(page), { message: "リサイズ後も操作を受け付ける" })
      .toBeGreaterThanOrEqual(70);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
