import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/suminagashi-drift";

async function readInk(page: Page): Promise<number> {
  const text = await page.getByTestId("suminagashi-drift-ink").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `墨ゲージの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

/**
 * ページ読み込み直後はゲームループがまだ1フレームも回っておらず、
 * 誤差表示が初期値の空文字のままのことがある。最初の描画が反映されるまで待つ。
 */
async function waitUntilLoopIsRunning(page: Page): Promise<void> {
  await expect(page.getByTestId("suminagashi-drift-errors")).not.toHaveText("ズレ");
}

/** 誤差表示 ("+18° -133° +52°" のような文字列) を、度数の配列として読み取る。 */
async function readRingErrorsDeg(page: Page): Promise<number[]> {
  const text = await page.getByTestId("suminagashi-drift-errors").innerText();
  const matches = text.match(/[+-]?\d+(?=°)/g);
  expect(matches, `誤差表示からリングごとの角度を読み取れる: "${text}"`).not.toBeNull();
  return (matches ?? []).map(Number);
}

/**
 * 選択中のリングの誤差が小さくなる方向へ矢印キーを押し続け、
 * 十分近づくか行き過ぎを検知したら離す。固定時間のsleepではなく、
 * 実際の表示(誤差)を毎フレーム読みながら条件で止める。
 */
async function rotateSelectedRingTowardTarget(
  page: Page,
  ringIndex: number,
  deadbandDeg: number,
  maxFrames: number,
): Promise<void> {
  const initialError = (await readRingErrorsDeg(page))[ringIndex];
  if (initialError === undefined || Math.abs(initialError) <= deadbandDeg) return;

  const key = initialError > 0 ? "ArrowRight" : "ArrowLeft";
  await page.keyboard.down(key);
  try {
    for (let frame = 0; frame < maxFrames; frame++) {
      await waitForFrames(page, 1);
      const current = (await readRingErrorsDeg(page))[ringIndex];
      if (current === undefined) break;
      if (Math.abs(current) <= deadbandDeg) break;
      // 符号が反転した = 行き過ぎたので、それ以上は進まない
      if (Math.sign(current) !== Math.sign(initialError)) break;
    }
  } finally {
    await page.keyboard.up(key);
  }
}

/** 全リングを一通り少しずつ目標へ寄せる1サイクル。これを繰り返して「ぴったり!」を狙う。 */
async function attemptAlignmentCycle(page: Page, ringCount: number): Promise<void> {
  for (let i = 0; i < ringCount; i++) {
    await page.keyboard.press(String(i + 1));
    await rotateSelectedRingTowardTarget(page, i, 4, 30);
  }
}

test.describe("Suminagashi Drift のストーリー", () => {
  test("遊び始めは墨が満タンで、合っていないままスタンプすると墨だけ減る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitUntilLoopIsRunning(page);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readInk(page), "開始時は墨が満タンに近い").toBeGreaterThan(90);
    await expect(
      page.getByTestId("suminagashi-drift-ready"),
      "開始直後は揃っていない",
    ).toBeHidden();

    // 何も揃えずにスタンプすると、次の柄には進まず墨だけ減る
    const inkBefore = await readInk(page);
    await page.getByTestId("suminagashi-drift-stamp").click();
    expect(await readScore(page), "揃っていないので柄は完成しない").toBe(0);
    await expect
      .poll(() => readInk(page), { message: "揃わずにスタンプすると墨が減る" })
      .toBeLessThan(inkBefore);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("リングを合わせ続けてスタンプすると、柄が完成してスコアが増える", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitUntilLoopIsRunning(page);

    const ringCount = (await readRingErrorsDeg(page)).length;
    expect(ringCount, "最初のレベルは3本前後のリングがある").toBeGreaterThanOrEqual(3);

    await expect
      .poll(
        async () => {
          await attemptAlignmentCycle(page, ringCount);
          if (await page.getByTestId("suminagashi-drift-ready").isVisible()) {
            await page.getByTestId("suminagashi-drift-stamp").click();
          }
          return readScore(page);
        },
        { message: "リングを合わせ続けると柄が完成してスコアが増える", timeout: 45_000 },
      )
      .toBeGreaterThan(0);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は墨が減らず、操作しても壊れない。再開すると進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedInk = await readInk(page);
    await waitForFrames(page, 60);
    expect(await readInk(page), "一時停止中は墨が減らない").toBe(pausedInk);

    // 一時停止中はオーバーレイがステージ全体を覆い、スタンプボタンも含めて
    // クリックを受け付けなくなる(意図通りの挙動)。ここではその上からの
    // ドラッグ操作で状態が壊れないことだけを確認する。
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.3 }, { xRatio: 0.6, yRatio: 0.6 });
    expect(await readInk(page), "一時停止中の操作で墨の自然蒸発は進まない").toBe(pausedInk);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect
      .poll(() => readInk(page), { message: "再開すると墨がまた減っていく" })
      .toBeLessThan(pausedInk);

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
  });

  test("墨を使い切るとゲームオーバーになり、リスタートで最初から遊べる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stampButton = page.getByTestId("suminagashi-drift-stamp");

    // わざと揃えずに連打し続け、墨を使い切らせる
    // (ゲームオーバーになるとボタンがdisabledになるため、すでに出ていれば再クリックしない)
    await expect
      .poll(
        async () => {
          const gameOver = page.getByTestId("suminagashi-drift-gameover");
          if (await gameOver.isVisible()) return true;
          await stampButton.click();
          return gameOver.isVisible();
        },
        { message: "墨を使い切るとゲームオーバーになる", timeout: 30_000 },
      )
      .toBe(true);

    expect(await readInk(page), "ゲームオーバー時は墨が0").toBe(0);

    await page.getByTestId("suminagashi-drift-restart").click();
    await expect(page.getByTestId("suminagashi-drift-gameover")).toBeHidden();
    expect(await readInk(page), "リスタートで墨が満タンに戻る").toBeGreaterThan(90);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);

    expect(errors, "連打・リスタート中にエラーが出ていない").toEqual([]);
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

    const inkBefore = await readInk(page);
    await dragOnStage(page, stage, { xRatio: 0.4, yRatio: 0.5 }, { xRatio: 0.6, yRatio: 0.4 });
    await expect
      .poll(() => readInk(page), { message: "リサイズ後も墨が自然に減っていく" })
      .toBeLessThan(inkBefore);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
