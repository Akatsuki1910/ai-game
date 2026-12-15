import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/marionette-strings";
const KNOT_SELECTOR = '[data-testid^="marionette-strings-knot-"]';

async function readTimerSeconds(page: Page): Promise<number> {
  const text = await page.getByTestId("marionette-strings-timer").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `タイマーの表示から秒数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("marionette-strings-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `幕の表示から数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readLivesCount(page: Page): Promise<number> {
  const text = await page.getByTestId("marionette-strings-lives").innerText();
  return Array.from(text).filter((ch) => ch === "♥").length;
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function getKnotIds(page: Page): Promise<number[]> {
  const testIds = await page
    .locator(KNOT_SELECTOR)
    .evaluateAll((elements) => elements.map((el) => el.getAttribute("data-testid") ?? ""));
  return testIds
    .map((testId) => Number(testId.replace("marionette-strings-knot-", "")))
    .filter((id) => Number.isFinite(id));
}

/**
 * 結び目1つを「もつれのない基準位置」(data-target-x/y)まで、実際のマウスドラッグで動かす。
 * 基準位置は常に交差0の配置になることが保証されている(engine/planarGraph.ts, engine/world.ts 参照)ので、
 * 全ての結び目をここへ運び切れば、内部関数を呼ばずに本物の画面操作だけで必ずクリアできる。
 */
async function dragKnotToReferencePosition(
  page: Page,
  stageBox: { x: number; y: number },
  knotId: number,
): Promise<void> {
  const marker = page.getByTestId(`marionette-strings-knot-${knotId}`);
  const box = await marker.boundingBox();
  if (!box) return;

  const targetX = Number(await marker.getAttribute("data-target-x"));
  const targetY = Number(await marker.getAttribute("data-target-y"));
  if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) return;

  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const to = { x: stageBox.x + targetX, y: stageBox.y + targetY };

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

async function waitForKnots(page: Page): Promise<Locator> {
  const knots = page.locator(KNOT_SELECTOR);
  await expect(knots.first(), "最初の結び目が描画される").toBeAttached();
  return knots;
}

test.describe("Marionette Strings のストーリー", () => {
  test("遊び始めてからドラッグで結び目を動かし、一時停止・再開までを通しで操作できる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForKnots(page);

    // 立ち上がり: スコア・幕・ライフ・タイマーが出ている
    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readRound(page), "最初は第1幕から始まる").toBe(1);
    expect(await readLivesCount(page), "開始時はライフが満タン").toBeGreaterThan(0);
    const startedAt = await readTimerSeconds(page);
    expect(startedAt, "持ち時間が表示されている").toBeGreaterThan(0);

    // ラウンドが実際に進む(時間が減っていく)
    await expect
      .poll(() => readTimerSeconds(page), { message: "残り時間が減っていく" })
      .toBeLessThan(startedAt);

    // 結び目をドラッグする(このゲームの中心操作)。壊れないことを確認する。
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.3 }, { xRatio: 0.6, yRatio: 0.6 });
    await waitForFrames(page, 20);

    // 一時停止するとオーバーレイが出て、時間が止まる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedAt = await readTimerSeconds(page);
    await waitForFrames(page, 60);
    expect(await readTimerSeconds(page), "一時停止中は残り時間が減らない").toBe(pausedAt);

    // 一時停止中にドラッグしても壊れない
    await dragOnStage(page, stage, { xRatio: 0.5, yRatio: 0.5 }, { xRatio: 0.4, yRatio: 0.3 });
    expect(await readTimerSeconds(page), "一時停止中の操作で時間が動かない").toBe(pausedAt);

    // 再開すると続きから進む
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect
      .poll(() => readTimerSeconds(page), { message: "再開後は残り時間がまた減る" })
      .toBeLessThan(pausedAt);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("すべての結び目のもつれを実際の画面操作で解くと、次の幕に進んでスコアが増える", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForKnots(page);

    const stage = page.getByTestId("game-shell-stage");
    const stageBox = await stage.boundingBox();
    expect(stageBox, "ステージの領域が取得できる").not.toBeNull();
    if (!stageBox) return;

    const startingRound = await readRound(page);
    const startingLives = await readLivesCount(page);
    const knotIds = await getKnotIds(page);
    expect(knotIds.length, "結び目が存在する").toBeGreaterThan(0);

    for (const knotId of knotIds) {
      if ((await readRound(page)) > startingRound) break;
      await dragKnotToReferencePosition(page, stageBox, knotId);
    }
    await waitForFrames(page, 10);

    await expect
      .poll(() => readRound(page), { message: "もつれを解き切ると次の幕に進む" })
      .toBeGreaterThan(startingRound);
    expect(await readScore(page), "幕をクリアするとスコアが増える").toBeGreaterThan(0);
    expect(await readLivesCount(page), "クリアではライフは減らない").toBe(startingLives);

    expect(errors, "もつれを解く操作中にエラーが出ていない").toEqual([]);
  });

  test("何も操作せずに持ち時間が尽きるとライフが減る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForKnots(page);

    const startingLives = await readLivesCount(page);
    const startingRound = await readRound(page);

    // 一切ドラッグせず、持ち時間が切れるのを待つ。
    await expect
      .poll(() => readLivesCount(page), {
        message: "操作しないと持ち時間切れでライフが減る",
        timeout: 40_000,
      })
      .toBeLessThan(startingLives);

    expect(await readRound(page), "ライフを失っても幕の番号は変わらない").toBe(startingRound);
    await expect(page.getByTestId("marionette-strings-gameover")).toBeHidden();

    expect(errors, "放置中にエラーが出ていない").toEqual([]);
  });

  test("持ち時間切れを繰り返してライフが尽きるとゲームオーバーになり、リスタートで最初からやり直せる", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForKnots(page);

    const gameOver = page.getByTestId("marionette-strings-gameover");

    // 一切ドラッグせず放置し、持ち時間切れを繰り返させてライフを削り切る。
    await expect
      .poll(() => readLivesCount(page), {
        message: "操作しないと持ち時間切れを繰り返してライフが尽きる",
        timeout: 130_000,
        intervals: [3_000],
      })
      .toBe(0);

    await expect(gameOver, "ライフが尽きてゲームオーバーになる").toBeVisible();

    await page.getByTestId("marionette-strings-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readRound(page), "リスタートで幕が1に戻る").toBe(1);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLivesCount(page), "リスタートでライフが満タンに戻る").toBeGreaterThan(0);

    expect(errors, "ゲームオーバー〜リスタートの間にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForKnots(page);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // スマホ縦持ち相当 → 横向き相当へ
    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    // リサイズ後も結び目は画面内にあり、操作を受け付ける
    const stageBox = await stage.boundingBox();
    expect(stageBox, "ステージの領域が取得できる").not.toBeNull();
    if (stageBox) {
      const knotBox = await page.locator(KNOT_SELECTOR).first().boundingBox();
      expect(knotBox, "リサイズ後も結び目の位置が取得できる").not.toBeNull();
    }
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.5 }, { xRatio: 0.55, yRatio: 0.45 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "操作後もキャンバスが生きている").toBeVisible();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
