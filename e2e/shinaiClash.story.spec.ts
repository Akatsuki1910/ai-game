import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/shinai-clash";
// engine/world.ts の START_LIVES と一致させる想定の初期ライフ数。
const EXPECTED_START_LIVES = 3;

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("shinai-clash-lives").innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `ライフの表示から数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

/** 構え(本物/フェイント)がアクティブになるまで待ち、そのゾーン名を返す。 */
async function waitForActiveCueZone(page: Page): Promise<string> {
  const cue = page.getByTestId("shinai-clash-cue");
  await expect
    .poll(async () => (await cue.getAttribute("data-phase")) === "cue", {
      message: "構えがアクティブになる",
    })
    .toBe(true);
  const zone = await cue.getAttribute("data-zone");
  expect(zone, "構えのゾーンが読み取れる").not.toBeNull();
  return zone ?? "";
}

async function isActiveCueFeint(page: Page): Promise<boolean> {
  const value = await page.getByTestId("shinai-clash-cue").getAttribute("data-feint");
  return value === "true";
}

test.describe("Shinai Clash のストーリー", () => {
  test("起動直後はレベル1・満タンのライフでHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("shinai-clash-level")).toBeVisible();
    await expect(page.getByTestId("shinai-clash-lives")).toBeVisible();
    await expect(page.getByTestId("shinai-clash-gameover")).toBeHidden();

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLives(page), "開始時はライフが満タン").toBe(EXPECTED_START_LIVES);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();
    await expect(page.getByTestId("shinai-clash-zone-men")).toBeVisible();
    await expect(page.getByTestId("shinai-clash-zone-kote")).toBeVisible();
    await expect(page.getByTestId("shinai-clash-zone-do")).toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("序盤は本物の構えだけが出るので、正しいゾーンを受けると得点が入ってライフは減らない", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    for (let i = 0; i < 3; i++) {
      const zone = await waitForActiveCueZone(page);
      expect(await isActiveCueFeint(page), "序盤はフェイントが出ない").toBe(false);

      const scoreBefore = await readScore(page);
      const livesBefore = await readLives(page);

      await page.getByTestId(`shinai-clash-zone-${zone}`).click();
      await waitForFrames(page, 4);

      expect(await readScore(page), `${i}回目: 正しいゾーンを受けると得点が増える`).toBeGreaterThan(
        scoreBefore,
      );
      expect(await readLives(page), `${i}回目: 成功時はライフが減らない`).toBe(livesBefore);
    }

    expect(errors, "正しく受けている間にエラーが出ていない").toEqual([]);
  });

  test("間違ったゾーンで受けるとライフが減り、連打してもゲームオーバー後は状態が変化しない", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();
    const gameOver = page.getByTestId("shinai-clash-gameover");

    const ZONES = ["men", "kote", "do"] as const;
    const MAX_ROUNDS = 40;
    for (let i = 0; i < MAX_ROUNDS && !(await gameOver.isVisible()); i++) {
      const zone = await waitForActiveCueZone(page);
      const livesBefore = await readLives(page);
      // 必ずハズレになる方向を選ぶ(フェイントなら何を押しても被弾、本物でもズラせば被弾)。
      const wrongZone = ZONES.find((z) => z !== zone) ?? "men";

      await page.getByTestId(`shinai-clash-zone-${wrongZone}`).click();
      await waitForFrames(page, 4);

      if (await gameOver.isVisible()) break;
      expect(await readLives(page), `${i}回目: 間違った方向を受けるとライフが減る`).toBeLessThan(
        livesBefore,
      );
    }

    await expect(gameOver, `${MAX_ROUNDS}回以内にゲームオーバーへ到達する`).toBeVisible();
    expect(await readLives(page), "ゲームオーバー時にライフは0").toBe(0);

    const scoreAtOver = await readScore(page);
    const livesAtOver = await readLives(page);
    // ゲームオーバーのオーバーレイがゾーンボタンを覆って操作できなくなるのは意図した
    // UIなので(モーダル中はクリックできない)、ここではオーバーレイに遮られない
    // キーボード操作で「入力が無視される」ことを確認する。
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await waitForFrames(page, 10);
    expect(await readScore(page), "ゲームオーバー後は入力してもスコアが変わらない").toBe(
      scoreAtOver,
    );
    expect(await readLives(page), "ゲームオーバー後は入力してもライフが変わらない").toBe(
      livesAtOver,
    );

    await page.getByTestId("shinai-clash-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが満タンに戻る").toBe(EXPECTED_START_LIVES);

    expect(errors, "ゲームオーバーまでの操作でエラーが出ていない").toEqual([]);
  });

  test("一時停止中はパリィしても状態が変化せず、再開すると効果が戻る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await waitForActiveCueZone(page);
    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scoreWhilePaused = await readScore(page);
    const livesWhilePaused = await readLives(page);

    // 一時停止オーバーレイがゾーンボタンを覆って操作できなくなるのは意図したUIなので
    // (モーダル中はクリックできない)、オーバーレイに遮られないキーボード操作で
    // 「一時停止中は入力が無視される」ことを確認する。
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await waitForFrames(page, 10);

    expect(await readScore(page), "一時停止中はパリィしても得点が変わらない").toBe(
      scoreWhilePaused,
    );
    expect(await readLives(page), "一時停止中はパリィしてもライフが変わらない").toBe(
      livesWhilePaused,
    );

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    // 再開後は少なくとも何らかの構えが再びアクティブになり、進行が続く。
    await waitForActiveCueZone(page);

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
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
    await expect(page.getByTestId("shinai-clash-level")).toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const zone = await waitForActiveCueZone(page);
    const scoreBefore = await readScore(page);
    const livesBefore = await readLives(page);
    await page.getByTestId(`shinai-clash-zone-${zone}`).click();
    await waitForFrames(page, 4);
    const scoreAfter = await readScore(page);
    const livesAfter = await readLives(page);
    expect(
      scoreAfter > scoreBefore || livesAfter < livesBefore,
      "リサイズ後もパリィの効果が出る",
    ).toBe(true);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
