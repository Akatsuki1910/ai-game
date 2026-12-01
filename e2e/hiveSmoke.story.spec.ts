import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, expectStageToAnimate, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/hive-smoke";
const START_LIFE = 3;
// engine/world.ts の makeCells()/resize() と同じ式。巣穴の画面上の位置をテスト側で
// 再現し、実際に表示されているキャンバス座標をタップして収穫を試みるために揃えている。
const LAYOUT_RADIUS_RATIO = 0.3;
const CENTER_Y_RATIO = 0.52;

interface CellPoint {
  x: number;
  y: number;
}

/** index 0 は中央の巣穴、1〜6 は周囲の6つ(makeCells() のループと同じ並び)。 */
function cellPoint(
  box: { x: number; y: number; width: number; height: number },
  index: number,
): CellPoint {
  const layoutRadius = Math.min(box.width, box.height) * LAYOUT_RADIUS_RATIO;
  const centerX = box.x + box.width * 0.5;
  const centerY = box.y + box.height * CENTER_Y_RATIO;
  if (index === 0) return { x: centerX, y: centerY };
  const angle = (Math.PI / 3) * (index - 1) - Math.PI / 2;
  return {
    x: centerX + Math.cos(angle) * layoutRadius,
    y: centerY + Math.sin(angle) * layoutRadius,
  };
}

async function getCellPoint(stage: Locator, index: number): Promise<CellPoint> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { x: 0, y: 0 };
  return cellPoint(box, index);
}

/** 巣穴の上で押してすぐ離す(タップ)。スモーカーがその場所へ移動し、離した瞬間に収穫を試みる。 */
async function tapCell(page: Page, stage: Locator, index: number): Promise<void> {
  const { x, y } = await getCellPoint(stage, index);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
}

/**
 * 巣穴の上でしばらく押し続けて(スモーカーで煙を当てて)警戒度を下げてから離す。
 * テスト実行が重く他操作で時間が経っていても、警戒度に関わらず安全に収穫できることを
 * 保証するために使う(警戒を意図的に試す専用テストでは使わず tapCell を使う)。
 */
async function tapCellAfterCalming(page: Page, stage: Locator, index: number): Promise<void> {
  const { x, y } = await getCellPoint(stage, index);
  await page.mouse.move(x, y);
  await page.mouse.down();
  // 警戒度は最大(1.0)でも、煙を1.2秒当て続ければ安全圏(閾値未満)まで必ず下がる
  // (SMOKE_CALM_RATE=0.55/秒の計算上、0.6秒強で十分だが余裕を持たせている)。
  await page.waitForTimeout(1200);
  await page.mouse.up();
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLife(page: Page): Promise<number> {
  const text = await page.getByTestId("hive-smoke-life").innerText();
  const matched = text.match(/(\d+)\s*\/\s*\d+/);
  expect(matched, `ライフ表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

test.describe("Hive Smoke のストーリー", () => {
  test("一覧から入って巣穴を収穫でき、一覧へ戻れる", async ({ page }) => {
    const errors = collectPageErrors(page);

    await page.goto("/");
    await page.getByTestId("game-card-hive-smoke").click();
    await expect(page).toHaveURL(/\/games\/hive-smoke$/);
    await expect(page.getByTestId("game-shell-title")).toHaveText("Hive Smoke");

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    await expectStageToAnimate(page, stage);

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLife(page), "開始時のライフは満タン").toBe(START_LIFE);

    await tapCell(page, stage, 0);

    await expect
      .poll(() => readScore(page), { message: "落ち着いた巣穴をタップすると得点が入る" })
      .toBeGreaterThan(0);
    await expect(
      page.getByTestId("hive-smoke-last-outcome"),
      "収穫結果(HARVESTED/STUNG!/EMPTY)が表示される",
    ).toBeVisible();
    expect(await readLife(page), "安全な収穫ではライフは減らない").toBe(START_LIFE);

    await page.getByTestId("game-shell-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("game-card-hive-smoke")).toBeVisible();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("収穫済みの空の巣穴を連打しても得点・ライフは変化しない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await tapCell(page, stage, 0);
    await expect.poll(() => readScore(page)).toBeGreaterThan(0);
    const scoreAfterFirstHarvest = await readScore(page);

    // 収穫直後の連打を再現するため、座標の再取得なしで素早く3回タップする。
    const { x, y } = await getCellPoint(stage, 0);
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.up();
    }
    await waitForFrames(page, 20);

    expect(await readScore(page), "空の巣穴への連打では得点が変わらない").toBe(
      scoreAfterFirstHarvest,
    );
    expect(await readLife(page), "空振りではライフも減らない").toBe(START_LIFE);
    await expect(page.getByTestId("hive-smoke-last-outcome")).toHaveText("EMPTY");

    expect(errors, "連打操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はタップが効かず、連打しても整合性が保たれる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    await tapCell(page, stage, 0);
    await waitForFrames(page, 20);
    expect(await readScore(page), "一時停止中のタップでは得点が入らない").toBe(0);

    // 一時停止ボタンを連打 → 現在「一時停止中」なので、奇数回押すと「再開中」に戻る
    const pauseButton = page.getByTestId("game-shell-pause");
    for (let i = 0; i < 3; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await tapCell(page, stage, 0);
    await expect
      .poll(() => readScore(page), { message: "再開後はタップで得点が入る" })
      .toBeGreaterThan(0);

    expect(errors, "一時停止の操作中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても操作と進行が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    // 他のテストと並列実行される分、実行環境によっては警戒度が上がりきっている
    // こともあるため、煙で落ち着かせてから収穫する安全な操作で確実に収穫する。
    await tapCellAfterCalming(page, stage, 1);
    await expect.poll(() => readScore(page), { message: "縦長でも得点が入る" }).toBeGreaterThan(0);
    const scoreAfterPortrait = await readScore(page);

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    await tapCellAfterCalming(page, stage, 2);
    await expect
      .poll(() => readScore(page), { message: "横長でも別の巣穴から得点が増える" })
      .toBeGreaterThan(scoreAfterPortrait);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("警戒を放置すると刺されてライフが減り、3回刺されるとゲームオーバーになってリスタートできる", async ({
    page,
  }) => {
    // 周囲の巣穴の警戒度が閾値を超えるまで(何も操作せず)実際に待つ必要があるため、
    // 既定の60秒では間に合わないことがある。余裕を持たせる。
    test.setTimeout(90_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // スモーカーは起動時、中央の巣穴の近くにあるだけで周囲の巣穴には煙が当たらない。
    // 何も操作せず待つと、周囲の巣穴の警戒度が時間経過で閾値を超えて上がっていく。
    // フレーム数ではなく実時間に依存する進行のため、固定フレーム数の待機ではなく
    // 「警戒中」表示が出るまでをポーリングで待つ(実行環境のfpsに左右されない)。
    await expect(
      page.getByTestId("hive-smoke-warning"),
      "何もしなければ巣穴の警戒度が上がり、警告が表示される",
    ).toBeVisible({ timeout: 30_000 });

    await tapCell(page, stage, 1);
    await expect
      .poll(() => readLife(page), { message: "警戒した巣穴を収穫しようとすると刺される" })
      .toBe(START_LIFE - 1);
    await expect(page.getByTestId("hive-smoke-last-outcome")).toHaveText("STUNG!");

    await tapCell(page, stage, 2);
    await expect.poll(() => readLife(page)).toBe(START_LIFE - 2);

    await tapCell(page, stage, 3);
    await expect.poll(() => readLife(page)).toBe(0);
    await expect(
      page.getByTestId("hive-smoke-gameover"),
      "ライフが尽きると終了表示になる",
    ).toBeVisible();

    await page.getByTestId("hive-smoke-restart").click();

    await expect(
      page.getByTestId("hive-smoke-gameover"),
      "リスタートで終了表示が消える",
    ).toBeHidden();
    expect(await readLife(page), "リスタートでライフが満タンに戻る").toBe(START_LIFE);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);

    expect(errors, "刺される/ゲームオーバー/リスタート中にエラーが出ていない").toEqual([]);
  });
});
