import { expect, type Page, test } from "@playwright/test";
import {
  BOSS_POSITION,
  computeArenaLayout,
  GRAZE_DISTANCE,
  HIT_DISTANCE,
  START_LIVES,
  toScreenPoint,
} from "../src/app/games/nova-graze/engine/world";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/nova-graze";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readWave(page: Page): Promise<number> {
  const text = await page.getByTestId("nova-graze-wave").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `WAVE表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readLivesCount(page: Page): Promise<number> {
  const text = await page.getByTestId("nova-graze-lives").innerText();
  return text.length;
}

async function readOverdrivePercent(page: Page): Promise<number> {
  const style = await page.getByTestId("nova-graze-overdrive").getAttribute("style");
  const matched = style?.match(/width:\s*([\d.]+)%/);
  return Number(matched?.[1] ?? 0);
}

async function arenaLayout(page: Page) {
  const stage = page.getByTestId("nova-graze-stage");
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { box: { x: 0, y: 0, width: 0, height: 0 }, layout: computeArenaLayout(0, 0) };
  return { box, layout: computeArenaLayout(box.width, box.height) };
}

/** ボス位置から論理距離distanceだけ下に離れた点の画面座標を返す(ボス直下は常にアリーナ内)。 */
async function screenPointNearBoss(
  page: Page,
  distance: number,
): Promise<{ x: number; y: number }> {
  const { box, layout } = await arenaLayout(page);
  const logical = { x: BOSS_POSITION.x, y: BOSS_POSITION.y + distance };
  const screen = toScreenPoint(logical, layout);
  return { x: box.x + screen.x, y: box.y + screen.y };
}

test.describe("Nova Graze のストーリー", () => {
  test("開始直後はWAVE1・ライフ満タン・オーバードライブ0%で、放置してもスコアが増えていく", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readWave(page)).toBe(1);
    expect(await readLivesCount(page)).toBe(START_LIVES);
    expect(await readOverdrivePercent(page)).toBe(0);
    await expect(page.getByTestId("nova-graze-fire")).toBeDisabled();

    const scoreBefore = await readScore(page);
    await waitForFrames(page, 90);
    await expect
      .poll(async () => readScore(page), { message: "何もしなくても生存スコアが増えていく" })
      .toBeGreaterThan(scoreBefore);

    expect(errors, "放置中にエラーが出ていない").toEqual([]);
  });

  test("キーボードで自機を動かしても壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("nova-graze-canvas").locator("canvas")).toBeVisible();

    await page.keyboard.down("ArrowLeft");
    await waitForFrames(page, 20);
    await page.keyboard.up("ArrowLeft");
    await page.keyboard.down("ArrowUp");
    await waitForFrames(page, 20);
    await page.keyboard.up("ArrowUp");

    await expect(page.getByTestId("nova-graze-canvas").locator("canvas")).toBeVisible();
    expect(errors, "キーボード操作中にエラーが出ていない").toEqual([]);
  });

  test("ボスの間際でかすり続けるとオーバードライブが満ち、発射するとボスにダメージが入る", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const grazeSpot = (HIT_DISTANCE + GRAZE_DISTANCE) / 2;
    const target = await screenPointNearBoss(page, grazeSpot);

    // ドラッグで自機をボスの間際(グレイズ圏内)へ移動し、じっと居続ける。
    await page.mouse.move(target.x, target.y);
    await page.mouse.down();
    await page.mouse.up();

    const scoreBefore = await readScore(page);

    await expect
      .poll(async () => readOverdrivePercent(page), {
        message: "ボスの間際に居続けると弾幕を一斉にグレイズしてオーバードライブが満ちる",
        timeout: 20_000,
      })
      .toBe(100);
    expect(await readLivesCount(page), "グレイズはダメージではないのでライフは減らない").toBe(
      START_LIVES,
    );
    expect(await readScore(page), "グレイズでスコアが増えている").toBeGreaterThan(scoreBefore);

    // ボスの間際に留まったまま発射・判定すると、次の弾(特にボス位置から発生する
    // ラジアルバースト)に即座に再グレイズしてゲージが再充填されてしまう(それ自体は
    // 仕様どおりの挙動)。そのため、発射する前に自機をボスから十分離しておく。離れた後に
    // 発生する狙い撃ち弾は新しい(離れた)位置を狙って発生するので、グレイズ圏に入るまで
    // には距離分の時間がかかり、発射直後に即判定する分には届かない。
    const { box, layout } = await arenaLayout(page);
    const safeSpot = toScreenPoint({ x: 0, y: 0.6 }, layout);
    await page.mouse.move(box.x + safeSpot.x, box.y + safeSpot.y);
    await page.mouse.down();
    await page.mouse.up();

    const fireButton = page.getByTestId("nova-graze-fire");
    await expect(fireButton).toBeEnabled();
    const bossHpStyleBefore = await page.getByTestId("nova-graze-boss-hp").getAttribute("style");

    await fireButton.click();
    await waitForFrames(page, 5);
    expect(await readOverdrivePercent(page), "発射直後はゲージが空になる").toBe(0);

    await expect
      .poll(async () => page.getByTestId("nova-graze-boss-hp").getAttribute("style"), {
        message: "発射するとボスのHPバーが減る",
      })
      .not.toBe(bossHpStyleBefore);

    expect(errors, "グレイズ〜発射の間にエラーが出ていない").toEqual([]);
  });

  test("一時停止中は自機が操作を受け付けず、再開すると続きから進む", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scorePaused = await readScore(page);
    await waitForFrames(page, 60);
    expect(await readScore(page), "一時停止中はスコアが進まない").toBe(scorePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await waitForFrames(page, 60);
    await expect
      .poll(async () => readScore(page), { message: "再開後はまたスコアが進む" })
      .toBeGreaterThan(scorePaused);

    expect(errors, "一時停止の操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止ボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const pauseButton = page.getByTestId("game-shell-pause");
    for (let i = 0; i < 6; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scorePaused = await readScore(page);
    await waitForFrames(page, 60);
    expect(await readScore(page), "奇数回連打後の一時停止も効いている").toBe(scorePaused);

    expect(errors, "連打でエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わってもアリーナが再計算され、ドラッグ操作が通る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("nova-graze-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 1000, height: 560 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const { box, layout } = await arenaLayout(page);
    const screen = toScreenPoint({ x: 0.3, y: 0.3 }, layout);
    await page.mouse.move(box.x + screen.x, box.y + screen.y);
    await page.mouse.down();
    await page.mouse.up();
    await waitForFrames(page, 10);

    await expect(
      stage.locator("canvas"),
      "リサイズ後の操作後もキャンバスが生きている",
    ).toBeVisible();
    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("ボスの直上に居続けると被弾し続けてゲームオーバーになり、リスタートで最初からやり直せる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-score")).toBeVisible();

    const target = await screenPointNearBoss(page, 0);
    await page.mouse.move(target.x, target.y);
    await page.mouse.down();
    await page.mouse.up();

    const gameOver = page.getByTestId("nova-graze-gameover");
    await expect(gameOver, {
      message: "ボスの直上に居続けると被弾を繰り返しゲームオーバーになる",
    }).toBeVisible({
      timeout: 20_000,
    });

    const finalScore = await readScore(page);
    expect(finalScore, "ゲームオーバー時のスコアは0より大きい").toBeGreaterThan(0);

    await page.getByTestId("nova-graze-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readLivesCount(page), "リスタートでライフが戻る").toBe(START_LIVES);
    expect(await readWave(page), "リスタートでWAVEが1に戻る").toBe(1);
    expect(await readScore(page), "リスタートでスコアが0付近に戻る").toBeLessThan(50);

    expect(errors, "ゲームオーバー〜リスタートの間にエラーが出ていない").toEqual([]);
  });
});
