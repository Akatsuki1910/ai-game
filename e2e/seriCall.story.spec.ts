import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/seri-call";

async function readFirstNumber(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  const matched = text.match(/-?\d+/);
  expect(matched, `"${testId}" の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[0] ?? Number.NaN);
}

async function readLevel(page: Page): Promise<number> {
  return readFirstNumber(page, "seri-call-level");
}

async function readBudget(page: Page): Promise<number> {
  return readFirstNumber(page, "seri-call-budget");
}

async function readBidValue(page: Page): Promise<number> {
  return readFirstNumber(page, "seri-call-bid-value");
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readCurrentFishKind(page: Page): Promise<string | null> {
  return page.getByTestId("seri-call-fish").getAttribute("data-kind");
}

async function isKindStillNeeded(page: Page, kind: string): Promise<boolean> {
  const locator = page.getByTestId(`seri-call-order-${kind}`);
  if ((await locator.count()) === 0) return false;
  const have = Number(await locator.getAttribute("data-have"));
  const need = Number(await locator.getAttribute("data-need"));
  return have < need;
}

/**
 * 現在の魚が当日の注文にまだ必要な魚種なら全額入札して競り落とし、
 * 不要なら入札額0のままノーコストで見送って次の競りへ進める。
 */
async function bidSmartAndLock(page: Page): Promise<void> {
  const kind = await readCurrentFishKind(page);
  if (kind && (await isKindStillNeeded(page, kind))) {
    await page.getByTestId("seri-call-bid-max").click();
  }
  await page.getByTestId("seri-call-lock-bid").click();
}

test.describe("Seri Call のストーリー", () => {
  test("必要な魚だけ競り落として注文を仕上げると、報酬でレベルが進み一時停止もできる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    expect(await readLevel(page), "開始時はレベル1").toBe(1);
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    const budgetStart = await readBudget(page);
    expect(budgetStart, "開始時の予算がある").toBeGreaterThan(0);

    let cleared = false;
    for (let attempt = 0; attempt < 30 && !cleared; attempt++) {
      const levelBefore = await readLevel(page);
      await bidSmartAndLock(page);
      await waitForFrames(page, 3);
      cleared = (await readLevel(page)) > levelBefore;
    }

    expect(cleared, "必要な魚だけ競り落として最初の注文を仕上げられる").toBe(true);
    expect(await readScore(page), "注文達成で得点が入る").toBeGreaterThan(0);

    // 一時停止すると時間も予算もスコアも止まる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    const scoreAtPause = await readScore(page);
    const budgetAtPause = await readBudget(page);
    await waitForFrames(page, 60);
    expect(await readScore(page), "一時停止中はスコアが変化しない").toBe(scoreAtPause);
    expect(await readBudget(page), "一時停止中は予算が変化しない").toBe(budgetAtPause);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("スライダー・ボタン・キーボードで入札額を操作でき、連打やリサイズをしても壊れない", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // スライダーをドラッグ相当(トラック上をクリック)すると入札額が変わる
    const slider = page.getByTestId("seri-call-bid-slider");
    const box = await slider.boundingBox();
    expect(box, "スライダーの領域が取得できる").not.toBeNull();
    const bidBeforeSlider = await readBidValue(page);
    if (box) {
      await page.mouse.click(box.x + box.width * 0.7, box.y + box.height / 2);
    }
    await expect
      .poll(() => readBidValue(page), { message: "スライダー操作で入札額が変わる" })
      .not.toBe(bidBeforeSlider);

    // +/-ボタンで増減できる
    const bidAfterSlider = await readBidValue(page);
    await page.getByTestId("seri-call-bid-inc").click();
    await expect
      .poll(() => readBidValue(page), { message: "+ボタンで入札額が増える" })
      .toBeGreaterThan(bidAfterSlider);
    const bidAfterInc = await readBidValue(page);
    await page.getByTestId("seri-call-bid-dec").click();
    await expect
      .poll(() => readBidValue(page), { message: "-ボタンで入札額が減る" })
      .toBeLessThan(bidAfterInc);

    // キーボードの↑↓でも増減できる
    const bidBeforeKeyboard = await readBidValue(page);
    await page.keyboard.press("ArrowUp");
    await expect
      .poll(() => readBidValue(page), { message: "↑キーで入札額が増える" })
      .toBeGreaterThan(bidBeforeKeyboard);
    const bidAfterArrowUp = await readBidValue(page);
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(() => readBidValue(page), { message: "↓キーで入札額が減る" })
      .toBeLessThan(bidAfterArrowUp);

    // Enterで入札すると次の競りに進み、入札額が0にリセットされる
    await page.keyboard.press("Enter");
    await expect
      .poll(() => readBidValue(page), {
        message: "Enterで入札すると次のラウンドに進み入札額がリセットされる",
      })
      .toBe(0);

    // Spaceで一時停止・再開できる
    await page.keyboard.press(" ");
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await page.keyboard.press(" ");
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    // ボタン連打をしても壊れない
    for (let i = 0; i < 15; i++) {
      await page.getByTestId("seri-call-bid-inc").click();
      await page.getByTestId("seri-call-bid-dec").click();
    }
    await expect(page.getByTestId("seri-call-stage")).toBeVisible();

    for (let i = 0; i < 10; i++) {
      await page.getByTestId("seri-call-lock-bid").click();
    }
    await expect(page.getByTestId("seri-call-stage")).toBeVisible();

    // スマホ縦持ち相当 → 横向き相当へ
    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(page.getByTestId("seri-call-stage"), "縦長でも表示が生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(page.getByTestId("seri-call-stage"), "横長でも表示が生きている").toBeVisible();

    // リサイズ後も操作を受け付ける
    await page.getByTestId("seri-call-lock-bid").click();
    await expect(page.getByTestId("seri-call-stage"), "リサイズ後も操作できる").toBeVisible();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("注文を見送り続けるとゲームオーバーになり、もう一度あそぶで最初から再開できる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    // 一度も入札せず(入札額0のまま)放置すると、競りは自動的に負け続け、
    // 注文の制限時間切れが3回重なってゲームオーバーになる。
    await expect(
      page.getByTestId("seri-call-gameover"),
      "3回見送るとゲームオーバーになる",
    ).toBeVisible({
      timeout: 40_000,
    });

    await page.getByTestId("seri-call-restart").click();
    await expect(page.getByTestId("seri-call-gameover")).toBeHidden();
    expect(await readLevel(page), "再開でレベル1に戻る").toBe(1);
    expect(await readScore(page), "再開でスコアが0に戻る").toBe(0);
    expect(await readBudget(page), "再開で予算が戻る").toBeGreaterThan(0);

    expect(errors, "ゲームオーバーまでの操作中にエラーが出ていない").toEqual([]);
  });
});
