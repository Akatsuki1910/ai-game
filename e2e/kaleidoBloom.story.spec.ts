import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/kaleido-bloom";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("kaleido-bloom-lives").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ライフの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readColorIndex(locator: Locator): Promise<number> {
  const value = await locator.getAttribute("data-color-index");
  expect(value, "data-color-index が描画されている").not.toBeNull();
  return Number(value);
}

async function countRings(page: Page): Promise<number> {
  return page.getByTestId("kaleido-bloom-rings").locator("button").count();
}

/**
 * ライフは pixi 初期化後の最初のループ更新で 0 から実際の値に切り替わる。
 * それより前に基準値を読むと「0」を正しい値として扱ってしまうため、
 * 実際の値が出るまで待ってから基準値にする。
 */
async function waitForReady(page: Page): Promise<void> {
  await expect(page.getByTestId("game-shell-score")).toBeVisible();
  await expect
    .poll(() => readLives(page), { message: "ライフの初期値が表示される" })
    .toBeGreaterThan(0);
}

/** 現在表示されている「お手本」に、各リングボタンをタップして合わせる。 */
async function matchTargetPattern(page: Page): Promise<void> {
  const ringCount = await countRings(page);
  for (let ring = 0; ring < ringCount; ring++) {
    const ringButton = page.getByTestId(`kaleido-bloom-ring-${ring}`);
    const targetSwatch = page.getByTestId(`kaleido-bloom-target-${ring}`);
    const targetColor = await readColorIndex(targetSwatch);

    // パレットは最大5色なので、4回タップすれば必ず目的の色に届く
    for (let attempt = 0; attempt < 5; attempt++) {
      const currentColor = await readColorIndex(ringButton);
      if (currentColor === targetColor) break;
      await ringButton.click();
    }
    expect(await readColorIndex(ringButton), `リング${ring}がお手本と一致`).toBe(targetColor);
  }
}

test.describe("Kaleido Bloom のストーリー", () => {
  test("お手本に配色を合わせて開花させ、一時停止・再開もできる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForReady(page);
    expect(await readScore(page), "開始時のスコアは0").toBe(0);

    // お手本に配色を合わせると開花して得点が入り、次のお手本に切り替わる
    const targetBefore = await Promise.all(
      Array.from({ length: await countRings(page) }, (_, ring) =>
        readColorIndex(page.getByTestId(`kaleido-bloom-target-${ring}`)),
      ),
    );
    await matchTargetPattern(page);
    await expect.poll(() => readScore(page), { message: "開花して得点が入る" }).toBeGreaterThan(0);

    const targetAfter = await Promise.all(
      Array.from({ length: await countRings(page) }, (_, ring) =>
        readColorIndex(page.getByTestId(`kaleido-bloom-target-${ring}`)),
      ),
    );
    expect(targetAfter, "開花後は新しいお手本が出る").not.toEqual(targetBefore);

    // 一時停止するとオーバーレイが出て、ライフが減らない
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    const livesAtPause = await readLives(page);
    await waitForFrames(page, 60);
    expect(await readLives(page), "一時停止中はライフが減らない").toBe(livesAtPause);

    // 一時停止中はオーバーレイが操作を受け止めるため、同じ座標を叩いても壊れない
    const ringBox = await page.getByTestId("kaleido-bloom-ring-0").boundingBox();
    expect(ringBox, "リングボタンの領域が取得できる").not.toBeNull();
    if (ringBox) {
      await page.mouse.click(ringBox.x + ringBox.width / 2, ringBox.y + ringBox.height / 2);
    }

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("リングボタンを連打してもパレット分で元の色に戻り、壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForReady(page);

    const ringButton = page.getByTestId("kaleido-bloom-ring-0");
    const before = await readColorIndex(ringButton);

    // パレットサイズ(5色)ぶん連打すると同じ色に戻る
    for (let i = 0; i < 5; i++) await ringButton.click();

    expect(await readColorIndex(ringButton), "5連打後は元の色に戻る").toBe(before);
    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("合わせられないまま時間切れを繰り返すとライフが減ってゲームオーバーになり、やり直せる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForReady(page);

    const startingLives = await readLives(page);

    // 何もせずに時間切れを待つ（お手本は初期配置と異なるので誤って開花しない）
    await expect
      .poll(() => readLives(page), { message: "時間切れでライフが減る", timeout: 20_000 })
      .toBeLessThan(startingLives);

    await expect
      .poll(() => page.getByTestId("kaleido-bloom-gameover").isVisible(), {
        message: "ライフが尽きてゲームオーバーになる",
        timeout: 40_000,
      })
      .toBe(true);

    await page.getByTestId("kaleido-bloom-restart").click();
    await expect(page.getByTestId("kaleido-bloom-gameover")).toBeHidden();
    expect(await readLives(page), "リスタートでライフが戻る").toBe(startingLives);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);

    expect(errors, "ゲームオーバー〜リスタート中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForReady(page);

    const stage = page.getByTestId("kaleido-bloom-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    // リサイズ後もドラッグ操作で壊れない
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.5 }, { xRatio: 0.6, yRatio: 0.5 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "操作後もキャンバスが生きている").toBeVisible();

    // リサイズ後もリングボタンで遊べる
    await matchTargetPattern(page);
    await expect
      .poll(() => readScore(page), { message: "リサイズ後も開花して得点が入る" })
      .toBeGreaterThan(0);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
