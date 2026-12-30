import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/transit-pulse";

// TransitPulseGame.tsx の STATION_POSITIONS と同じ比率(添字=駅index)。
const STATION_RATIOS = [
  { xRatio: 0.22, yRatio: 0.26 },
  { xRatio: 0.78, yRatio: 0.22 },
  { xRatio: 0.5, yRatio: 0.52 },
  { xRatio: 0.22, yRatio: 0.78 },
] as const;

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readDeliveries(page: Page): Promise<number> {
  const value = await page.getByTestId("transit-pulse-deliveries").getAttribute("data-count");
  expect(value, "届けた人数が属性から読み取れる").not.toBeNull();
  return Number(value);
}

async function readLineSequence(page: Page): Promise<number[]> {
  const value = await page.getByTestId("transit-pulse-line").getAttribute("data-sequence");
  if (!value) return [];
  return value
    .split(",")
    .filter((entry) => entry !== "")
    .map((entry) => Number(entry));
}

/** 駅fromIndexから駅toIndexへドラッグして路線を伸ばす。 */
async function dragStationToStation(
  page: Page,
  stage: Locator,
  fromIndex: number,
  toIndex: number,
): Promise<void> {
  await dragOnStage(page, stage, STATION_RATIOS[fromIndex], STATION_RATIOS[toIndex]);
}

/** 最初の4駅(0→1→2→3)を1本の路線でつなぎ、丸・四角・三角すべてを路線でカバーする。 */
async function connectAllInitialStations(page: Page, stage: Locator): Promise<void> {
  await dragStationToStation(page, stage, 0, 1);
  await expect
    .poll(() => readLineSequence(page), { message: "最初の2駅がつながる" })
    .toEqual([0, 1]);

  await dragStationToStation(page, stage, 1, 2);
  await expect
    .poll(() => readLineSequence(page), { message: "3駅目がつながる" })
    .toEqual([0, 1, 2]);

  await dragStationToStation(page, stage, 2, 3);
  await expect
    .poll(() => readLineSequence(page), { message: "4駅目がつながる" })
    .toEqual([0, 1, 2, 3]);
}

test.describe("Transit Pulse のストーリー", () => {
  test("起動直後はスコア0・届けた人数0・路線が未接続でHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readDeliveries(page), "開始時の届けた人数は0").toBe(0);
    expect(await readLineSequence(page), "開始時は路線が空").toEqual([]);
    await expect(page.getByTestId("transit-pulse-gameover")).toBeHidden();

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();
    await expect(page.getByTestId("transit-pulse-station-0")).toBeVisible();
    await expect(page.getByTestId("transit-pulse-station-3")).toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("駅をドラッグで繋いで路線を伸ばすと電車が走り、乗客を届けるとスコアが増える", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await connectAllInitialStations(page, stage);

    await expect
      .poll(() => readDeliveries(page), {
        message: "乗客を届けると配達数が増える",
        timeout: 45_000,
      })
      .toBeGreaterThan(0);

    const deliveries = await readDeliveries(page);
    const score = await readScore(page);
    expect(score, "スコアは届けた人数×100になる").toBe(deliveries * 100);

    for (const index of [0, 1, 2, 3]) {
      await expect(
        page.getByTestId(`transit-pulse-station-${index}`),
        `駅${index}は路線に含まれている`,
      ).toHaveAttribute("data-in-line", "true");
    }

    expect(errors, "路線構築から配達までの間にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はドラッグしても路線やスコアが変わらず、再開すると操作が戻る", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scoreWhilePaused = await readScore(page);
    const sequenceWhilePaused = await readLineSequence(page);

    await dragStationToStation(page, stage, 0, 1);
    await waitForFrames(page, 20);

    expect(await readScore(page), "一時停止中はスコアが変化しない").toBe(scoreWhilePaused);
    expect(await readLineSequence(page), "一時停止中はドラッグしても路線が伸びない").toEqual(
      sequenceWhilePaused,
    );

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await dragStationToStation(page, stage, 0, 1);
    await expect
      .poll(() => readLineSequence(page), { message: "再開後はドラッグが効いて路線が伸びる" })
      .toEqual([0, 1]);

    expect(errors, "一時停止と再開の間にエラーが出ていない").toEqual([]);
  });

  test("路線を繋がずに連打しても状態は壊れず、無効なドラッグは無視される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // 駅の無い場所(ステージの隅)から隅へのドラッグは何もつながない。
    await dragOnStage(page, stage, { xRatio: 0.02, yRatio: 0.02 }, { xRatio: 0.98, yRatio: 0.98 });
    expect(await readLineSequence(page), "駅の無い場所をドラッグしても路線は変化しない").toEqual(
      [],
    );

    for (let i = 0; i < 10; i++) {
      await dragStationToStation(page, stage, 0, 1);
    }
    await waitForFrames(page, 20);

    // 何度ドラッグしても路線は[0,1]のまま(同じ駅へは重複してつながらない)。
    expect(await readLineSequence(page), "同じ接続を繰り返しても路線は壊れない").toEqual([0, 1]);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 820, height: 420 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    await dragStationToStation(page, stage, 0, 1);
    await expect
      .poll(() => readLineSequence(page), { message: "リサイズ後もドラッグで路線が伸びる" })
      .toEqual([0, 1]);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("路線を繋がずに放置すると駅があふれてゲームオーバーになり、リスタートできる", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await expect(
      page.getByTestId("transit-pulse-gameover"),
      "誰も運ばないまま放置すると駅があふれてゲームオーバーになる",
    ).toBeVisible({ timeout: 80_000 });

    await page.getByTestId("transit-pulse-restart").click();
    await expect(page.getByTestId("transit-pulse-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readDeliveries(page), "リスタートで届けた人数が0に戻る").toBe(0);
    expect(await readLineSequence(page), "リスタートで路線が空に戻る").toEqual([]);

    expect(errors, "ゲームオーバーまでの間にエラーが出ていない").toEqual([]);
  });
});
