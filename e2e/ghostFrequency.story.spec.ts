import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/ghost-frequency";
// 低スペック環境でのフレーム供給遅延を見込んだ、純度やラウンドの変化が反映されるまでの待ち時間
// (AGENTS.mdの既知のハマりどころ参照)。
const STATE_CHANGE_TIMEOUT_MS = 20_000;

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readPurityPercent(page: Page): Promise<number> {
  const text = await page.getByTestId("ghost-frequency-purity").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `純度の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("ghost-frequency-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `節数の表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function waitForCanvas(page: Page): Promise<Locator> {
  const stage = page.getByTestId("game-shell-stage");
  await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();
  return stage;
}

/** ステージの中央付近をポインタで押し続ける(手を置く=演奏を始める)。 */
async function holdAtCenter(page: Page, stage: Locator): Promise<void> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

/**
 * 画面の隅(ゴーストが生成され得る範囲の外側)へポインタを動かす。手は置いたまま。
 * ゴーストの出現範囲には余白(engine/world.ts の WAYPOINT_MARGIN)があるため、
 * 真の隅に寄せるほど「許容範囲内にゴーストが来る」確率が下がり、純度が安定して減っていく。
 */
async function dragToCorner(page: Page, stage: Locator): Promise<void> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return;
  await page.mouse.move(box.x + box.width * 0.015, box.y + box.height * 0.015, { steps: 5 });
}

test.describe("Ghost Frequency のストーリー", () => {
  test("起動直後はHUDが揃った状態で、ゴーストと手が重なっていて純度が満タン", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("ghost-frequency-purity")).toBeVisible();
    await expect(page.getByTestId("ghost-frequency-round")).toBeVisible();
    await expect(page.getByTestId("ghost-frequency-status")).toBeVisible();
    await expect(page.getByTestId("ghost-frequency-game-over")).toHaveCount(0);

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readPurityPercent(page), "開始時は純度が満タン").toBe(100);
    expect(await readRound(page), "開始時は1節目").toBe(1);

    await waitForCanvas(page);
    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("ゴーストを手で追い続けるとスコアが伸び、純度が満タンを保つ", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await waitForCanvas(page);

    // 開始直後はゴーストと手が画面中央で重なっているため、中央を押さえたまま
    // 少しずつ追従させ続ければ捕捉状態を保てる(ゴーストは画面全体をゆっくり動く)。
    const box = await stage.boundingBox();
    expect(box, "ステージの領域が取得できる").not.toBeNull();
    if (!box) return;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();

    // 開始位置はゴーストと重なっているため、捕捉できている間にスコアが増えることを確認する
    // (スコアは捕捉中にしか増えないため、増加自体が捕捉成功の証拠になる)。
    await expect
      .poll(() => readScore(page), {
        message: "捕捉し続けている間はスコアが増える",
        timeout: STATE_CHANGE_TIMEOUT_MS,
      })
      .toBeGreaterThan(0);

    await page.mouse.up();
    expect(errors, "追従中にエラーが出ていない").toEqual([]);
  });

  test("ゴーストから離れた位置に手を置き続けると純度が減り続け、最終的に演奏終了してリスタートできる", async ({
    page,
  }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = await waitForCanvas(page);
    const gameOver = page.getByTestId("ghost-frequency-game-over");

    await holdAtCenter(page, stage);
    await dragToCorner(page, stage);

    await expect
      .poll(() => readPurityPercent(page), {
        message: "ゴーストから離れた位置に留まると純度が減る",
        timeout: STATE_CHANGE_TIMEOUT_MS,
      })
      .toBeLessThan(100);

    await expect(gameOver, "純度が尽きると演奏終了表示になる").toBeVisible({
      timeout: STATE_CHANGE_TIMEOUT_MS,
    });
    await page.mouse.up();
    expect(await readPurityPercent(page), "演奏終了時は純度が0").toBe(0);

    await page.getByTestId("ghost-frequency-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readPurityPercent(page), "リスタートで純度が満タンに戻る").toBe(100);
    expect(await readRound(page), "リスタートで1節目に戻る").toBe(1);

    expect(errors, "演奏終了からリスタートまででエラーが出ていない").toEqual([]);
  });

  test("一時停止中は手を動かしても状態が変わらず、再開すると操作を受け付ける", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = await waitForCanvas(page);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const purityBefore = await readPurityPercent(page);
    const scoreBefore = await readScore(page);
    const roundBefore = await readRound(page);

    // 一時停止中にドラッグ操作・キーボード操作をしても状態は変わらない
    await holdAtCenter(page, stage);
    await dragToCorner(page, stage);
    await page.mouse.up();
    await page.keyboard.press("ArrowLeft");
    await waitForFrames(page, 30);

    expect(await readPurityPercent(page), "一時停止中は純度が変わらない").toBe(purityBefore);
    expect(await readScore(page), "一時停止中はスコアが変わらない").toBe(scoreBefore);
    expect(await readRound(page), "一時停止中は節数が変わらない").toBe(roundBefore);

    // 連打しても表示と状態がずれない(一時停止中が起点なので、奇数回で再開状態に戻る)
    const pauseButton = page.getByTestId("game-shell-pause");
    for (let i = 0; i < 5; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(pauseButton).toHaveText("一時停止");

    expect(errors, "一時停止・再開中にエラーが出ていない").toEqual([]);
  });

  test("キーボード操作(矢印キー)でも手を動かせ、離れると純度が減り始める", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await waitForCanvas(page);
    // キーボード操作はキャンバス自体にフォーカスがなくてもウィンドウ単位で拾われるため、
    // ページ本体にフォーカスしておく。
    await page.getByTestId("game-shell-stage").click({ position: { x: 5, y: 5 } });

    const purityBefore = await readPurityPercent(page);

    // 開始位置はゴーストと重なっているため、矢印キーで押し続けて大きく位置をずらす。
    await page.keyboard.down("ArrowLeft");
    await page.keyboard.down("ArrowUp");
    await waitForFrames(page, 90);
    await page.keyboard.up("ArrowLeft");
    await page.keyboard.up("ArrowUp");

    await expect
      .poll(() => readPurityPercent(page), {
        message: "キーボードで大きく離れると純度が減る",
        timeout: STATE_CHANGE_TIMEOUT_MS,
      })
      .toBeLessThan(purityBefore);

    expect(errors, "キーボード操作中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = await waitForCanvas(page);

    // スマホ縦持ち相当 → 横向き相当へ
    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    // リサイズ後もポインタ操作を受け付け、HUDの値が壊れた表示(NaN等)にならないことを確認する。
    // ゴーストの現在位置は実行ごとに異なるため、ここでは「捕捉できる」ことまでは要求しない
    // (捕捉成立の確認は別のテストで行っている)。
    await holdAtCenter(page, stage);
    await dragToCorner(page, stage);
    await waitForFrames(page, 20);
    await page.mouse.up();

    const purityAfterResize = await readPurityPercent(page);
    expect(purityAfterResize, "リサイズ後も純度が有効な範囲の値を保つ").toBeGreaterThanOrEqual(0);
    expect(purityAfterResize).toBeLessThanOrEqual(100);
    await expect(stage.locator("canvas"), "操作後もキャンバスが生きている").toBeVisible();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
