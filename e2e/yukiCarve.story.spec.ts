import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, dragOnStage, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/yuki-carve";

async function readSeconds(page: Page): Promise<number> {
  const text = await page.getByTestId("yuki-carve-timer").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `タイマーの表示から秒数を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readMatchPercent(page: Page): Promise<number> {
  const text = await page.getByTestId("yuki-carve-match").innerText();
  const matched = text.match(/(\d+)\s*%/);
  expect(matched, `一致度の表示から%が読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("yuki-carve-round").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ラウンドの表示から数値が読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

test.describe("Yuki Carve のストーリー", () => {
  test("遊び始めて回転・仕上げ・一時停止・再開までを通しで操作できる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("yuki-carve-round")).toHaveText("ROUND 1");
    await expect(page.getByTestId("yuki-carve-lives")).toHaveText("❄❄❄");
    const startedAt = await readSeconds(page);
    expect(startedAt, "制限時間が表示されている").toBeGreaterThan(0);

    // 何もしなくてもラウンドが実際に進行する(残り時間が減っていく)
    await expect
      .poll(() => readSeconds(page), { message: "残り時間が減っていく" })
      .toBeLessThan(startedAt);

    // 氷塊をドラッグで回転させる(このゲームの中心操作)
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.4 }, { xRatio: 0.7, yRatio: 0.6 });
    await waitForFrames(page, 10);

    const matchAfterDrag = await readMatchPercent(page);
    expect(matchAfterDrag).toBeGreaterThanOrEqual(0);
    expect(matchAfterDrag).toBeLessThanOrEqual(100);

    // 何も彫らずに「仕上げる」を押すと、充填率が合格ラインに満たないため必ず不合格になる
    // (ランダム生成される目標形状の形によらず決定的に再現できる失敗経路)。
    await page.getByTestId("yuki-carve-finish").click();
    await expect(page.getByTestId("yuki-carve-last-result")).toContainText("不合格");
    await expect(page.getByTestId("yuki-carve-lives")).toHaveText("❄❄");
    await expect(page.getByTestId("yuki-carve-round")).toHaveText("ROUND 2");

    // 一時停止するとオーバーレイが出て、時間が止まり、仕上げるボタンも無効になる
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();
    await expect(page.getByTestId("yuki-carve-finish")).toBeDisabled();

    const pausedAt = await readSeconds(page);
    await waitForFrames(page, 60);
    expect(await readSeconds(page), "一時停止中は残り時間が減らない").toBe(pausedAt);

    // 再開すると続きから進む
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();
    await expect(page.getByTestId("yuki-carve-finish")).toBeEnabled();
    await expect
      .poll(() => readSeconds(page), { message: "再開後は残り時間がまた減る" })
      .toBeLessThan(pausedAt);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("キャンバスをタップ/クリックして彫る操作をしても壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const box = await stage.boundingBox();
    expect(box, "ステージの領域が取得できる").not.toBeNull();

    // 複数方向からドラッグで見え方を変えつつ、氷塊を何度もタップ(彫る操作)する。
    // 目標形状はラウンドごとにランダムなので、個々のタップが命中するかは問わない。
    // タップは locator.click ではなく生の page.mouse.click を使う: 放置が続いて
    // ゲームオーバーになった場合、オーバーレイがキャンバスを覆ってクリック可否判定が
    // 止まってしまう(actionability待ちでテストタイムアウトする)のを避けるため。
    for (let i = 0; i < 4; i++) {
      if (await page.getByTestId("yuki-carve-gameover").isVisible()) break;

      // ドラッグ(回転)は2回に1回だけにして実時間コストを抑える(ラウンドの制限時間より
      // 早くループを終えるため)。
      if (i % 2 === 0) {
        await dragOnStage(
          page,
          stage,
          { xRatio: 0.3 + (i % 3) * 0.1, yRatio: 0.4 },
          { xRatio: 0.6 - (i % 3) * 0.1, yRatio: 0.55 },
        );
      }
      if (box) {
        const x = box.x + box.width * (0.25 + (i % 4) * 0.12);
        const y = box.y + box.height * (0.35 + (i % 3) * 0.1);
        await page.mouse.click(x, y);
      }
    }
    await waitForFrames(page, 5);

    const matchValue = await readMatchPercent(page);
    expect(Number.isFinite(matchValue), "一致度が数値として読み取れる").toBe(true);
    expect(matchValue).toBeGreaterThanOrEqual(0);
    expect(matchValue).toBeLessThanOrEqual(100);

    await expect(stage.locator("canvas"), "操作後もキャンバスが生きている").toBeVisible();
    expect(errors, "彫る操作でエラーが出ていない").toEqual([]);
  });

  test("仕上げるボタンで失敗を繰り返すとライフが尽きてゲームオーバーになり、やり直せる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("yuki-carve-lives")).toHaveText("❄❄❄");

    const finishButton = page.getByTestId("yuki-carve-finish");
    // 何も彫らずに3回仕上げると、毎回不合格になりライフを使い切ってゲームオーバーになる。
    for (let i = 0; i < 3; i++) {
      await expect(page.getByTestId("yuki-carve-gameover")).toBeHidden();
      await finishButton.click();
    }

    await expect(page.getByTestId("yuki-carve-gameover")).toBeVisible();
    await expect(page.getByTestId("yuki-carve-restart")).toBeVisible();
    await expect(page.getByTestId("yuki-carve-finish")).toBeDisabled();

    // ゲームオーバー中に操作しても壊れない
    const stage = page.getByTestId("game-shell-stage");
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.3 }, { xRatio: 0.6, yRatio: 0.6 });
    await expect(page.getByTestId("yuki-carve-gameover")).toBeVisible();

    // やり直すと最初から再開する
    await page.getByTestId("yuki-carve-restart").click();
    await expect(page.getByTestId("yuki-carve-gameover")).toBeHidden();
    await expect(page.getByTestId("yuki-carve-round")).toHaveText("ROUND 1");
    await expect(page.getByTestId("yuki-carve-lives")).toHaveText("❄❄❄");
    await expect(page.getByTestId("game-shell-score")).toContainText("0");

    expect(errors, "ゲームオーバー中の操作でエラーが出ていない").toEqual([]);
  });

  test("仕上げるボタンを連打しても表示と状態がずれない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    const finishButton = page.getByTestId("yuki-carve-finish");
    const startRound = await readRound(page);
    await expect(page.getByTestId("yuki-carve-lives")).toHaveText("❄❄❄");

    // 連打しても1クリック=1回の判定として一貫して処理される。ライフは3つなので、
    // 3回連続で不合格になるとちょうどゲームオーバーになる(1回目: ラウンド+1・ライフ2、
    // 2回目: ラウンド+1・ライフ1、3回目: ライフ0でゲームオーバーとなりラウンドは進まない→合計+2)。
    for (let i = 0; i < 3; i++) {
      await finishButton.click();
    }

    await expect(page.getByTestId("yuki-carve-gameover")).toBeVisible();
    await expect(page.getByTestId("yuki-carve-lives")).toHaveText("");
    const endRound = await readRound(page);
    expect(endRound, "3回連続不合格でライフが尽きるぶんだけラウンドが進んでいる").toBe(
      startRound + 2,
    );

    expect(errors, "連打でエラーが出ていない").toEqual([]);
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

    // リサイズ後も操作を受け付ける(ドラッグで回転でき、ラウンドも進み続ける)
    await dragOnStage(page, stage, { xRatio: 0.3, yRatio: 0.5 }, { xRatio: 0.55, yRatio: 0.45 });
    const afterResizeTime = await readSeconds(page);
    await expect
      .poll(() => readSeconds(page), { message: "リサイズ後も時間が減っていく" })
      .toBeLessThan(afterResizeTime);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
