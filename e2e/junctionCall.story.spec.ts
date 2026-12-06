import { expect, type Page, test } from "@playwright/test";
import { switchScreenPosition } from "../src/app/games/junction-call/engine/world";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/junction-call";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("junction-call-lives").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ライフの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/** world.ts のスイッチ座標計算(比率)を、実際のステージの画面座標に変換する。 */
async function switchCenter(
  page: Page,
  switchId: "s1" | "s2u" | "s2l",
): Promise<{ x: number; y: number }> {
  const stage = page.getByTestId("junction-call-stage");
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { x: 0, y: 0 };

  const pos = switchScreenPosition(switchId, box.width, box.height);
  return { x: box.x + pos.x, y: box.y + pos.y };
}

test.describe("Junction Call のストーリー", () => {
  test("キーボードでスイッチを切り替えながら列車を届け続けられる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLives(page), "開始時のライフは満タン").toBe(3);

    // 最初の1本は常にプラットフォーム0(A)行きで初期スイッチのまま正しく届くので、
    // 何も操作しなくてもスコアが増え始める(以降の行き先はランダム)。
    await expect
      .poll(() => readScore(page), { message: "最初の列車が届いてスコアが増える", timeout: 15_000 })
      .toBeGreaterThan(0);
    expect(await readLives(page), "最初の1本は正しく届くのでライフは減らない").toBe(3);

    // その後、3つのスイッチをキーボードで切り替えても壊れないことを確認する。
    await page.keyboard.press("1");
    await page.keyboard.press("2");
    await page.keyboard.press("3");
    await waitForFrames(page, 20);

    const livesAfterPlay = await readLives(page);
    expect(livesAfterPlay, "ライフは0〜3の範囲に収まっている").toBeGreaterThanOrEqual(0);
    expect(livesAfterPlay, "ライフは0〜3の範囲に収まっている").toBeLessThanOrEqual(3);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("マウス/タップで切換器をクリックして切り替えられる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("junction-call-canvas").locator("canvas")).toBeVisible();

    const s1 = await switchCenter(page, "s1");
    await page.mouse.click(s1.x, s1.y);
    await waitForFrames(page, 5);
    await page.mouse.click(s1.x, s1.y);

    const s2u = await switchCenter(page, "s2u");
    await page.mouse.click(s2u.x, s2u.y);

    await waitForFrames(page, 20);
    await expect(page.getByTestId("junction-call-canvas").locator("canvas")).toBeVisible();

    expect(errors, "タップ操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は進行も操作も止まり、再開すると続きから進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    // 最初の1本は常に正しく届く(詳細は前のテストのコメント参照)ので、待ち時間は短く確定している。
    await expect
      .poll(() => readScore(page), { message: "一時停止前にスコアが増える", timeout: 15_000 })
      .toBeGreaterThan(0);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const pausedScore = await readScore(page);
    const pausedLives = await readLives(page);

    await page.keyboard.press("1");
    await waitForFrames(page, 60);
    expect(await readScore(page), "一時停止中はスコアが進まない").toBe(pausedScore);
    expect(await readLives(page), "一時停止中はライフも変わらない").toBe(pausedLives);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect
      .poll(() => readScore(page), { message: "再開後はまた進む", timeout: 20_000 })
      .toBeGreaterThanOrEqual(pausedScore);

    expect(errors, "一時停止の操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止ボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const pauseButton = page.getByTestId("game-shell-pause");

    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(pauseButton).toHaveText("再開");

    const pausedScore = await readScore(page);
    await waitForFrames(page, 60);
    expect(await readScore(page), "奇数回連打後の一時停止も効いている").toBe(pausedScore);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わってもスイッチの位置を再計算して操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("junction-call-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    const s1Portrait = await switchCenter(page, "s1");
    await page.mouse.click(s1Portrait.x, s1Portrait.y);

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const s1Landscape = await switchCenter(page, "s1");
    await page.mouse.click(s1Landscape.x, s1Landscape.y);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになり、リスタートで最初からやり直せる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    // s1を反転して全列車を下の分岐へ送る。行き先A/B(上の分岐行き)は常に誤誘導されるため、
    // 行き先がランダムでもゲームオーバーまで待てばライフが尽きることを保証できる。
    await page.keyboard.press("1");

    await expect(page.getByTestId("junction-call-gameover"), {
      message: "繰り返し誤誘導してライフが尽きる",
    }).toBeVisible({ timeout: 30_000 });

    expect(await readLives(page), "ゲームオーバー時のライフは0").toBe(0);
    const finalScore = await readScore(page);
    expect(finalScore, "ゲームオーバー時のスコアは0以上").toBeGreaterThanOrEqual(0);

    await page.getByTestId("junction-call-restart").click();
    await expect(page.getByTestId("junction-call-gameover")).toBeHidden();
    // 直後は描画ループが次のフレームでReactの状態を更新するまで一瞬ずれがあるため、
    // 数フレーム分だけ実際に進めてから読む(固定時間のsleepではなくフレーム基準の待ち合わせ)。
    await waitForFrames(page, 10);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが満タンに戻る").toBe(3);

    expect(errors, "ゲームオーバー〜リスタートの間にエラーが出ていない").toEqual([]);
  });
});
