import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  computeTargets,
  LIVES_START,
  PART_IDS,
  trayPosition,
} from "../src/app/games/fukuwarai-flash/engine/faceWorld";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/fukuwarai-flash";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("fukuwarai-flash-round").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLivesCount(page: Page): Promise<number> {
  const text = await page.getByTestId("fukuwarai-flash-lives").innerText();
  return [...text].filter((ch) => ch === "❤").length;
}

async function readPhaseLabel(page: Page): Promise<string> {
  return page.getByTestId("fukuwarai-flash-phase").innerText();
}

/**
 * ステージ座標系（world の x,y と同じ基準）でポインタをドラッグする。
 * エンジンの computeTargets / trayPosition が返す座標をそのまま使うため、
 * 画面サイズ（PC/スマホ）に依存せず常に正しい位置を狙える。
 */
async function dragStagePoint(
  page: Page,
  stage: Locator,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return;
  const start = { x: box.x + from.x, y: box.y + from.y };
  const end = { x: box.x + to.x, y: box.y + to.y };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 5 });
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await page.mouse.up();
}

/** blindフェーズで、現在の画面サイズにおけるラウンドのお題位置へ全パーツをドラッグする。 */
async function placeAllPartsOnTargets(page: Page, stage: Locator, round: number): Promise<void> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return;
  const targets = computeTargets(round, box.width, box.height);
  for (const [index, id] of PART_IDS.entries()) {
    const tray = trayPosition(index, box.width, box.height);
    await dragStagePoint(page, stage, tray, targets[id]);
  }
}

test.describe("Fukuwarai Flash のストーリー", () => {
  test("見た配置を正しく再現して決定すると合格し、次のラウンドへ進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readRound(page), "開始時はラウンド1").toBe(1);
    expect(await readLivesCount(page), "開始時はライフ満タン").toBe(LIVES_START);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // プレビューが終わりblindフェーズになると「決定」ボタンが現れる
    const decideButton = page.getByTestId("fukuwarai-flash-decide");
    await expect(decideButton).toBeVisible({ timeout: 10_000 });
    expect(await readPhaseLabel(page)).toContain("思い出して");

    await placeAllPartsOnTargets(page, stage, 1);
    await decideButton.click();

    await expect(page.getByTestId("fukuwarai-flash-result")).toBeVisible();
    expect(await readPhaseLabel(page)).toContain("結果発表");
    await expect(page.getByTestId("fukuwarai-flash-result")).toContainText("合格");
    expect(await readLivesCount(page), "合格してもライフは減らない").toBe(LIVES_START);
    expect(await readScore(page), "合格すると得点が入る").toBeGreaterThan(0);

    await page.getByTestId("fukuwarai-flash-advance").click();
    await expect.poll(() => readRound(page), { message: "ラウンド2に進む" }).toBe(2);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("大きく外した位置のまま決定すると不合格になりライフが減る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const decideButton = page.getByTestId("fukuwarai-flash-decide");
    await expect(decideButton).toBeVisible({ timeout: 10_000 });

    // パーツをトレイから動かさずにそのまま決定する → お題から大きく外れて不合格になる
    await decideButton.click();

    await expect(page.getByTestId("fukuwarai-flash-result")).toContainText("不合格");
    await expect
      .poll(() => readLivesCount(page), { message: "不合格でライフが減る" })
      .toBe(LIVES_START - 1);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は操作してもフェーズが進まず、連打しても状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const stage = page.getByTestId("game-shell-stage");
    const pauseButton = page.getByTestId("game-shell-pause");

    await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const phaseWhilePaused = await readPhaseLabel(page);
    await dragStagePoint(page, stage, { x: 10, y: 10 }, { x: 50, y: 50 });
    await waitForFrames(page, 20);
    expect(await readPhaseLabel(page), "一時停止中はフェーズが変わらない").toBe(phaseWhilePaused);

    // 奇数回クリックなので一時停止のまま、偶数回なら再開しているはず
    for (let i = 0; i < 3; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    expect(errors, "一時停止中にエラーが出ていない").toEqual([]);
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

    // リサイズ後もblindフェーズで正しく配置して合格できる
    const decideButton = page.getByTestId("fukuwarai-flash-decide");
    await expect(decideButton).toBeVisible({ timeout: 10_000 });
    await placeAllPartsOnTargets(page, stage, 1);
    await decideButton.click();
    await expect(
      page.getByTestId("fukuwarai-flash-result"),
      "リサイズ後も採点される",
    ).toContainText("合格");

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになり、もう一度あそぶで最初からやり直せる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const decideButton = page.getByTestId("fukuwarai-flash-decide");
    const advanceButton = page.getByTestId("fukuwarai-flash-advance");

    for (let i = 0; i < LIVES_START; i++) {
      await expect(decideButton).toBeVisible({ timeout: 10_000 });
      await decideButton.click(); // パーツを動かさず決定 → 不合格でライフが減る
      await expect(page.getByTestId("fukuwarai-flash-result")).toContainText("不合格");
      await advanceButton.click();
    }

    await expect(page.getByTestId("fukuwarai-flash-gameover")).toBeVisible();
    expect(await readLivesCount(page)).toBe(0);

    await page.getByTestId("fukuwarai-flash-restart").click();
    await expect(page.getByTestId("fukuwarai-flash-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートで得点が0に戻る").toBe(0);
    expect(await readRound(page), "リスタートでラウンド1に戻る").toBe(1);
    expect(await readLivesCount(page), "リスタートでライフが満タンに戻る").toBe(LIVES_START);

    expect(errors, "ゲームオーバー〜リスタート中にエラーが出ていない").toEqual([]);
  });
});
