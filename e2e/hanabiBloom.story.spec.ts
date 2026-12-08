import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/hanabi-bloom";
// engine/world.ts の START_SHELLS と一致させる想定の初期花火玉の数。
const EXPECTED_START_SHELLS = 6;

// engine/world.ts の物理定数(MIN_POWER=0.6, MAX_POWER=1.8, MAX_CHARGE_SECONDS=1.1,
// GRAVITY_BASE=1.4)から逆算した、「頂点の高さがおよそ0.4(ターゲット帯の取りうる範囲
// [0.25, 0.55]の中心付近)になる」ためのチャージ保持時間と、発射から頂点までの待ち時間。
// 頂点付近は速度がほぼ0になるため、タイミングのずれに強く、ランダムな帯にも高確率で収まる。
const APEX_CHARGE_HOLD_MS = 420;
const APEX_WAIT_AFTER_RELEASE_MS = 750;
// 不発(落下しきって失敗)を確実に起こすための待ち時間。最小威力の花火玉の飛行時間
// (およそ0.86秒)より十分長い。
const DUD_WAIT_MS = 1100;

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("hanabi-bloom-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ラウンドの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readShells(page: Page): Promise<number> {
  const text = await page.getByTestId("hanabi-bloom-shells").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `花火玉の残数表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function stageCenter(stage: Locator): Promise<{ x: number; y: number }> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { x: 0, y: 0 };
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * 長押しでためて離して発射し、花火玉が頂点付近に達したタイミングでタップして
 * 起爆を試みる。頂点付近は速度がほぼ0になるため、現実の実行環境のタイミングの
 * ずれに強く、ランダムに決まるターゲット帯にも高確率で収まる(狙いの一部なので
 * 固定時間の待機そのものが操作として許容される)。
 */
async function launchAndDetonateNearApex(page: Page, stage: Locator): Promise<void> {
  const { x, y } = await stageCenter(stage);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(APEX_CHARGE_HOLD_MS);
  await page.mouse.up();
  await page.waitForTimeout(APEX_WAIT_AFTER_RELEASE_MS);
  await page.mouse.click(x, y);
  await waitForFrames(page, 4);
}

/** 素早いタップ(ほぼ最小威力)で発射し、起爆せずに落下しきらせて不発にする。 */
async function launchWithoutDetonating(page: Page, stage: Locator): Promise<void> {
  const { x, y } = await stageCenter(stage);
  await page.mouse.click(x, y);
  await page.waitForTimeout(DUD_WAIT_MS);
  await waitForFrames(page, 4);
}

test.describe("Hanabi Bloom のストーリー", () => {
  test("起動直後はラウンド1・満タンの花火玉でHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("hanabi-bloom-round")).toBeVisible();
    await expect(page.getByTestId("hanabi-bloom-shells")).toBeVisible();
    await expect(page.getByTestId("hanabi-bloom-gameover")).toBeHidden();

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readRound(page), "開始時はラウンド1").toBe(1);
    expect(await readShells(page), "開始時は花火玉が満タン").toBe(EXPECTED_START_SHELLS);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("発射して起爆すると、得点増加か花火玉減少のどちらかが必ず起こる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    for (let i = 0; i < 3; i++) {
      const scoreBefore = await readScore(page);
      const shellsBefore = await readShells(page);

      await launchAndDetonateNearApex(page, stage);

      const scoreAfter = await readScore(page);
      const shellsAfter = await readShells(page);
      const isSuccess = scoreAfter > scoreBefore;
      const isFail = shellsAfter < shellsBefore;

      expect(isSuccess || isFail, `${i}回目: 得点増加か花火玉減少のどちらかが起こる`).toBe(true);
      expect(isSuccess && isFail, `${i}回目: 両方が同時には起こらない`).toBe(false);
      expect(shellsAfter, `${i}回目: 花火玉は0未満にならない`).toBeGreaterThanOrEqual(0);
    }

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("頂点付近を狙って起爆を繰り返すと、いずれ成功してラウンドと得点が進む", async ({ page }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    const gameOver = page.getByTestId("hanabi-bloom-gameover");

    await expect
      .poll(
        async () => {
          if (await gameOver.isVisible()) {
            await page.getByTestId("hanabi-bloom-restart").click();
            await expect(gameOver).toBeHidden();
          }
          await launchAndDetonateNearApex(page, stage);
          return readRound(page);
        },
        {
          message: "頂点付近で起爆を繰り返せば、いずれターゲット帯に入って成功しラウンドが進む",
          timeout: 90_000,
        },
      )
      .toBeGreaterThan(1);

    expect(await readScore(page), "成功すると得点も入る").toBeGreaterThan(0);
    expect(errors, "試行中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はためても起爆しても状態が変わらず、再開すると操作が効く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scoreWhilePaused = await readScore(page);
    const shellsWhilePaused = await readShells(page);
    const roundWhilePaused = await readRound(page);

    await launchAndDetonateNearApex(page, stage);

    expect(await readScore(page), "一時停止中は得点が変わらない").toBe(scoreWhilePaused);
    expect(await readShells(page), "一時停止中は花火玉が変わらない").toBe(shellsWhilePaused);
    expect(await readRound(page), "一時停止中はラウンドが変わらない").toBe(roundWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    const scoreBeforeResume = await readScore(page);
    const shellsBeforeResume = await readShells(page);
    await launchAndDetonateNearApex(page, stage);
    const scoreAfterResume = await readScore(page);
    const shellsAfterResume = await readShells(page);
    expect(
      scoreAfterResume > scoreBeforeResume || shellsAfterResume < shellsBeforeResume,
      "再開後は起爆で得点か花火玉のいずれかに変化が起こる",
    ).toBe(true);

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
  });

  test("起爆せずに花火玉を使い切るとゲームオーバーになり、もう一度あそぶで最初から遊べる", async ({
    page,
  }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    const gameOver = page.getByTestId("hanabi-bloom-gameover");

    for (let i = 0; i < EXPECTED_START_SHELLS && !(await gameOver.isVisible()); i++) {
      await launchWithoutDetonating(page, stage);
    }

    await expect(gameOver, "花火玉を使い切るとゲームオーバーになる").toBeVisible();
    expect(await readShells(page), "ゲームオーバー時は花火玉が0").toBe(0);
    const gameOverText = await gameOver.innerText();
    expect(gameOverText.length, "ゲームオーバー画面に結果が表示されている").toBeGreaterThan(0);

    await page.getByTestId("hanabi-bloom-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readRound(page), "リスタートでラウンドが1に戻る").toBe(1);
    expect(await readShells(page), "リスタートで花火玉が満タンに戻る").toBe(EXPECTED_START_SHELLS);

    expect(errors, "ゲームオーバーまでの操作でエラーが出ていない").toEqual([]);
  });

  test("素早く連打しても状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const { x, y } = await stageCenter(stage);
    for (let i = 0; i < 20; i++) {
      await page.mouse.click(x, y);
    }
    await waitForFrames(page, 10);

    expect(await readShells(page), "連打しても花火玉は0未満にならない").toBeGreaterThanOrEqual(0);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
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
    await expect(page.getByTestId("hanabi-bloom-round")).toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const shellsBefore = await readShells(page);
    const scoreBefore = await readScore(page);
    await launchAndDetonateNearApex(page, stage);
    const shellsAfter = await readShells(page);
    const scoreAfter = await readScore(page);
    expect(
      scoreAfter > scoreBefore || shellsAfter < shellsBefore,
      "リサイズ後も起爆の効果が出る",
    ).toBe(true);

    // リサイズ直後のドラッグ操作でも壊れないことを合わせて確認する。
    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.8 }, { xRatio: 0.5, yRatio: 0.3 });
    await waitForFrames(page, 10);
    await expect(stage.locator("canvas"), "ドラッグ操作後もキャンバスが生きている").toBeVisible();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
