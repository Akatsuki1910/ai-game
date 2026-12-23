import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/cog-fit";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("cog-fit-lives").innerText();
  return (text.match(/♥/gu) ?? []).length;
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("cog-fit-round").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readHoldPercent(page: Page): Promise<number> {
  const value = await page.getByTestId("cog-fit-hold").getAttribute("data-progress-percent");
  return Number(value ?? "0");
}

async function readIsWithinTarget(page: Page): Promise<boolean> {
  const value = await page.getByTestId("cog-fit-speed").getAttribute("data-is-within");
  return value === "true";
}

/** 候補の歯車タイルを順にクリックし、出力速度が目標帯へ収まる正解の1枚を探して装着する。 */
async function installCorrectGear(page: Page): Promise<boolean> {
  const buttons = page.locator('[data-testid^="cog-fit-gear-"]');
  const count = await buttons.count();
  for (let i = 0; i < count; i++) {
    await buttons.nth(i).click();
    await waitForFrames(page, 5);
    if (await readIsWithinTarget(page)) return true;
  }
  return false;
}

/** 候補の中から、目標帯に収まらない(明確に不正解な)歯車タイルを1枚クリックする。見つからなければ何もしない。 */
async function installWrongGearIfAny(page: Page): Promise<boolean> {
  const buttons = page.locator('[data-testid^="cog-fit-gear-"]');
  const count = await buttons.count();
  for (let i = 0; i < count; i++) {
    await buttons.nth(i).click();
    await waitForFrames(page, 5);
    if (!(await readIsWithinTarget(page))) return true;
  }
  return false;
}

/** ポーズ中オーバーレイに重なっていても操作そのものの効果を検証するため、DOM APIで直接クリックを発火させる。 */
async function dispatchClick(page: Page, testId: string): Promise<void> {
  await page.evaluate((id) => {
    const element = document.querySelector(`[data-testid="${id}"]`);
    if (element instanceof HTMLElement) element.click();
  }, testId);
}

test.describe("Cog Fit のストーリー", () => {
  test("起動直後はスコア0・ライフ3・ラウンド1・未装着でHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLives(page), "開始時のライフは3").toBe(3);
    expect(await readRound(page), "開始時のラウンドは1").toBe(1);
    expect(await readHoldPercent(page), "開始時の保持進捗は0%").toBe(0);
    expect(await readIsWithinTarget(page), "未装着なので目標帯には入っていない").toBe(false);
    await expect(page.getByTestId("cog-fit-gameover")).toBeHidden();

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    const trayButtons = page.locator('[data-testid^="cog-fit-gear-"]');
    expect(await trayButtons.count(), "候補の歯車タイルが複数ある").toBeGreaterThanOrEqual(2);

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("正しい歯車を選んで保持し続けるとラウンドクリアしてスコアが増え、ラウンドが進む", async ({
    page,
  }) => {
    test.setTimeout(30_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const foundCorrect = await installCorrectGear(page);
    expect(foundCorrect, "候補の中に正解の歯車が見つかる").toBe(true);
    expect(await readIsWithinTarget(page), "正解を装着すると目標帯に入る").toBe(true);

    await expect
      .poll(() => readRound(page), { message: "保持し続けるとラウンドが進む", timeout: 20_000 })
      .toBeGreaterThan(1);
    expect(await readScore(page), "ラウンドクリアでスコアが増える").toBeGreaterThan(0);
    expect(await readLives(page), "見失わなければライフは減らない").toBe(3);

    expect(errors, "ラウンドクリアまでの操作でエラーが出ていない").toEqual([]);
  });

  test("保持中に間違った歯車へ切り替えると保持進捗がリセットされる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const foundCorrect = await installCorrectGear(page);
    expect(foundCorrect).toBe(true);
    await waitForFrames(page, 15);
    expect(await readHoldPercent(page), "前提: 保持進捗が進んでいる").toBeGreaterThan(0);

    const switchedToWrong = await installWrongGearIfAny(page);
    if (switchedToWrong) {
      expect(await readHoldPercent(page), "間違った歯車に替えると保持進捗がリセットされる").toBe(0);
    }

    expect(errors, "歯車の切り替え操作でエラーが出ていない").toEqual([]);
  });

  test("何も装着しないまま制限時間が切れるとライフが減る", async ({ page }) => {
    test.setTimeout(30_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const livesAtStart = await readLives(page);
    const roundAtStart = await readRound(page);

    await expect
      .poll(() => readLives(page), {
        message: "未装着のまま待つと制限時間切れでライフが減る",
        timeout: 20_000,
      })
      .toBeLessThan(livesAtStart);

    expect(await readRound(page), "失敗してもラウンド数は変わらない(再出題)").toBe(roundAtStart);

    expect(errors, "制限時間切れまでの間にエラーが出ていない").toEqual([]);
  });

  test("歯車タイルを連打しても状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const buttons = page.locator('[data-testid^="cog-fit-gear-"]');
    const count = await buttons.count();
    for (let round = 0; round < 10; round++) {
      for (let i = 0; i < count; i++) {
        await buttons.nth(i).click();
      }
    }
    await waitForFrames(page, 10);

    expect(await readLives(page), "連打してもライフは0未満にならない").toBeGreaterThanOrEqual(0);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は歯車を装着しても保持進捗やライフが変わらず、再開すると操作が戻る", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const holdPercentWhilePaused = await readHoldPercent(page);
    const livesWhilePaused = await readLives(page);

    const buttons = page.locator('[data-testid^="cog-fit-gear-"]');
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      const testId = await buttons.nth(i).getAttribute("data-testid");
      if (testId) await dispatchClick(page, testId);
    }
    await waitForFrames(page, 20);

    expect(await readHoldPercent(page), "一時停止中は装着を変えても保持進捗が変わらない").toBe(
      holdPercentWhilePaused,
    );
    expect(await readLives(page), "一時停止中はライフも変わらない").toBe(livesWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    const foundCorrect = await installCorrectGear(page);
    expect(foundCorrect, "再開後は正しい歯車を選べば目標帯に入る").toBe(true);
    expect(await readIsWithinTarget(page)).toBe(true);

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになってリスタートできる", async ({ page }) => {
    test.setTimeout(90_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    // 何も装着せずに待ち続け、制限時間切れを繰り返してライフを使い切る。
    await expect(
      page.getByTestId("cog-fit-gameover"),
      "ライフが尽きるとゲームオーバーになる",
    ).toBeVisible({ timeout: 80_000 });

    expect(await readLives(page), "ゲームオーバー時はライフが0").toBe(0);

    await page.getByTestId("cog-fit-restart").click();
    await expect(page.getByTestId("cog-fit-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが3に戻る").toBe(3);
    expect(await readRound(page), "リスタートでラウンドが1に戻る").toBe(1);

    expect(errors, "ゲームオーバーまでの間にエラーが出ていない").toEqual([]);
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

    const foundCorrect = await installCorrectGear(page);
    expect(foundCorrect, "リサイズ後も正しい歯車を選べば目標帯に入る").toBe(true);
    expect(await readIsWithinTarget(page)).toBe(true);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
