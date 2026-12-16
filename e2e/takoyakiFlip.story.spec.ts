import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, expectStageToAnimate, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/takoyaki-flip";
const START_LIFE = 3;
// engine/world.ts の layoutPositions()/UNLOCK_ORDER と同じ式。穴の画面上の位置をテスト側で
// 再現し、実際に表示されているキャンバス座標をクリック/タップして返すために揃えている。
const GRID_MARGIN_RATIO = 0.18;

interface HolePoint {
  x: number;
  y: number;
}

/** 3x3グリッドの行優先インデックス(0〜8)から、そのステージ上の座標を求める。 */
function holePoint(
  box: { x: number; y: number; width: number; height: number },
  index: number,
): HolePoint {
  const marginX = box.width * GRID_MARGIN_RATIO;
  const marginY = box.height * GRID_MARGIN_RATIO;
  const usableWidth = box.width - marginX * 2;
  const usableHeight = box.height - marginY * 2;
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: box.x + marginX + (usableWidth * (col + 0.5)) / 3,
    y: box.y + marginY + (usableHeight * (row + 0.5)) / 3,
  };
}

async function getHolePoint(stage: Locator, index: number): Promise<HolePoint> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return { x: 0, y: 0 };
  return holePoint(box, index);
}

/** 起動直後から解禁済みの4つの穴(中央+対角2隅×2)の行優先インデックス。 */
const INITIAL_ACTIVE_HOLE_INDICES = [0, 2, 4, 6];

/** 中央の穴(index=4)をクリック/タップする。初期状態から解禁済みの穴。 */
async function clickCenterHole(page: Page, stage: Locator): Promise<void> {
  const { x, y } = await getHolePoint(stage, 4);
  await page.mouse.click(x, y);
}

/**
 * 起動直後から解禁済みの穴をすべてクリック/タップする。
 * 1つの穴だけを狙い続けると、放置された他の穴が時間経過で焦げてライフが尽きてしまう
 * (実際のプレイでも同様に複数穴を見ないといけない仕様)ため、複数回の返しを待つテストでは
 * こちらを使って「ちゃんと複数穴を見ながら遊ぶ」操作を再現する。
 */
async function tapAllInitialHoles(page: Page, stage: Locator): Promise<void> {
  for (const index of INITIAL_ACTIVE_HOLE_INDICES) {
    const { x, y } = await getHolePoint(stage, index);
    await page.mouse.click(x, y);
  }
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLife(page: Page): Promise<number> {
  const text = await page.getByTestId("takoyaki-flip-life").innerText();
  const matched = text.match(/(\d+)\s*\/\s*\d+/);
  expect(matched, `ライフ表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/**
 * 焼け具合はちょうどいい窓に入っている間だけクリックが成功する。窓を狙い撃ちする代わりに
 * 「成功するまで全ての解禁済みの穴をクリックし続ける」ことで、実時間で進む焼け具合の
 * どこかで必ず窓に入ったタイミングを拾う(固定時間のsleepで窓の到達を当てにいかない)。
 */
async function tapAllHolesUntilScoreIncreases(
  page: Page,
  stage: Locator,
  timeout = 20_000,
): Promise<void> {
  const before = await readScore(page);
  await expect
    .poll(
      async () => {
        await tapAllInitialHoles(page, stage);
        return readScore(page);
      },
      {
        message: "焼け具合が窓に入った穴をクリックすると得点が入る",
        timeout,
        // 窓を通り過ぎて焦げるまでの猶予は短いため、既定の間隔(最大1秒)より
        // 詰めて確認し、焦げて穴がリセットされる前に確実に捕まえる。
        intervals: [150, 300],
      },
    )
    .toBeGreaterThan(before);
}

/** 完成表示("完成"を含む結果)が出るまで、全ての解禁済みの穴をクリックし続ける。 */
async function tapAllHolesUntilCompleted(page: Page, stage: Locator): Promise<void> {
  await expect
    .poll(
      async () => {
        await tapAllInitialHoles(page, stage);
        return page.getByTestId("takoyaki-flip-last-outcome").innerText();
      },
      {
        message: "いずれかの穴をREQUIRED_FLIPS回返し切ると完成表示が出る",
        timeout: 40_000,
        intervals: [150, 300],
      },
    )
    .toContain("完成");
}

test.describe("Takoyaki Flip のストーリー", () => {
  test("一覧から入って穴を返し続けられ、一覧へ戻れる", async ({ page }) => {
    const errors = collectPageErrors(page);

    await page.goto("/");
    await page.getByTestId("game-card-takoyaki-flip").click();
    await expect(page).toHaveURL(/\/games\/takoyaki-flip$/);
    await expect(page.getByTestId("game-shell-title")).toHaveText("Takoyaki Flip");

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();
    await expectStageToAnimate(page, stage);

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLife(page), "開始時のライフは満タン").toBe(START_LIFE);

    // 焼け始めた直後にクリックしても「早すぎ」で空振りになる
    await clickCenterHole(page, stage);
    await waitForFrames(page, 10);
    expect(await readScore(page), "早すぎる返しは得点にならない").toBe(0);
    await expect(page.getByTestId("takoyaki-flip-last-outcome")).toHaveText("早い!");

    await tapAllHolesUntilScoreIncreases(page, stage);
    await expect(page.getByTestId("takoyaki-flip-last-outcome")).toHaveText("+20");

    await page.getByTestId("game-shell-back").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("game-card-takoyaki-flip")).toBeVisible();

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("4回返し切ると1個完成してコンボが付き、連打しても壊れない", async ({ page }) => {
    test.setTimeout(60_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const scoreBeforeCompletion = await readScore(page);
    await tapAllHolesUntilCompleted(page, stage);

    expect(await readScore(page), "完成すると基本ポイントより多く加算される").toBeGreaterThan(
      scoreBeforeCompletion + 20,
    );
    await expect(page.getByTestId("takoyaki-flip-combo")).toBeVisible();

    // 完成直後に穴を連打しても壊れない(得点が減ったり不正な値になったりしない)
    const scoreAfterCompletion = await readScore(page);
    const { x, y } = await getHolePoint(stage, 4);
    for (let i = 0; i < 5; i++) await page.mouse.click(x, y);
    await waitForFrames(page, 10);
    expect(await readScore(page), "連打しても得点が減ることはない").toBeGreaterThanOrEqual(
      scoreAfterCompletion,
    );

    expect(errors, "完成・連打の操作中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はクリックが効かず、連打しても整合性が保たれる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const { x, y } = await getHolePoint(stage, 4);
    for (let i = 0; i < 3; i++) await page.mouse.click(x, y);
    await waitForFrames(page, 20);
    expect(await readScore(page), "一時停止中のクリックでは得点が入らない").toBe(0);

    // 一時停止ボタンを連打 → 奇数回押すと「再開中」に戻る
    const pauseButton = page.getByTestId("game-shell-pause");
    for (let i = 0; i < 3; i++) await pauseButton.click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await tapAllHolesUntilScoreIncreases(page, stage);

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
    await tapAllHolesUntilScoreIncreases(page, stage);
    const scoreAfterPortrait = await readScore(page);

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();
    await tapAllHolesUntilScoreIncreases(page, stage);
    expect(await readScore(page), "横長でもさらに得点が増える").toBeGreaterThan(scoreAfterPortrait);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("放置すると焦げてライフが尽き、ゲームオーバーからリスタートできる", async ({ page }) => {
    // 焼け具合の進行は実時間ベースで、何も操作しなければ約6秒で焦げる。
    // 複数の穴がほぼ同時に焦げてライフが尽きるまで待つため、余裕を持たせる。
    test.setTimeout(60_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // 何も操作せず放置する。焼け具合が1.0に達した穴から自動的に焦げていく。
    await expect(
      page.getByTestId("takoyaki-flip-gameover"),
      "操作しないと焦げ続けてライフが尽き、終了表示になる",
    ).toBeVisible({ timeout: 30_000 });
    expect(await readLife(page), "ゲームオーバー時のライフは0").toBe(0);

    await page.getByTestId("takoyaki-flip-restart").click();
    await expect(
      page.getByTestId("takoyaki-flip-gameover"),
      "リスタートで終了表示が消える",
    ).toBeHidden();
    expect(await readLife(page), "リスタートでライフが満タンに戻る").toBe(START_LIFE);
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);

    expect(errors, "放置/ゲームオーバー/リスタート中にエラーが出ていない").toEqual([]);
  });
});
