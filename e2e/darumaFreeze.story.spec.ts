import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/daruma-freeze";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("daruma-freeze-lives").innerText();
  return (text.match(/❤/gu) ?? []).length;
}

async function readProgressPercent(page: Page): Promise<number> {
  const value = await page
    .getByTestId("daruma-freeze-progress")
    .getAttribute("data-progress-percent");
  return Number(value ?? "0");
}

/** ステージの中央を実際のマウスで押し続ける(タッチ操作も同じPointerEvent経路を通る)。 */
async function pressStage(page: Page, stage: Locator): Promise<void> {
  const box = await stage.boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.6);
  await page.mouse.down();
}

async function releaseStage(page: Page): Promise<void> {
  await page.mouse.up();
}

/**
 * ポーズ中オーバーレイに重なっていても操作そのものの効果を検証するため、
 * Playwrightの実クリックではなくDOM APIで直接ポインタイベントを発火させる。
 */
async function dispatchPointerEvent(
  page: Page,
  testId: string,
  type: "pointerdown" | "pointerup",
): Promise<void> {
  await page.evaluate(
    ({ id, eventType }) => {
      const element = document.querySelector(`[data-testid="${id}"]`);
      element?.dispatchEvent(
        new PointerEvent(eventType, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
        }),
      );
    },
    { id: testId, eventType: type },
  );
}

test.describe("Daruma Freeze のストーリー", () => {
  test("起動直後はスコア0・ライフ3・ラウンド1・すすめ信号でHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLives(page), "開始時のライフは3").toBe(3);
    await expect(page.getByTestId("daruma-freeze-round")).toHaveText("ROUND 1");
    expect(await readProgressPercent(page), "開始時の進捗は0%").toBe(0);
    await expect(page.getByTestId("daruma-freeze-gameover")).toBeHidden();

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("長押しすると前進し、離すと進まなくなる", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await pressStage(page, stage);
    await expect(page.getByTestId("daruma-freeze-run-hint")).toHaveAttribute(
      "data-is-holding",
      "true",
    );

    await expect
      .poll(() => readProgressPercent(page), { message: "長押しで進捗が進む" })
      .toBeGreaterThan(0);

    await releaseStage(page);
    await expect(page.getByTestId("daruma-freeze-run-hint")).toHaveAttribute(
      "data-is-holding",
      "false",
    );

    // 離した直後は摩擦による減速中で惰性により少し進み続けることがあるため、
    // 完全に減速し切る(速度が0になる)のに十分な時間待ってから比較する。
    await waitForFrames(page, 90);
    const percentAfterSettle = await readProgressPercent(page);
    await waitForFrames(page, 30);
    const percentLater = await readProgressPercent(page);
    // 減速し切った後に進捗が増えることはない(見つかって0に戻ることはあり得るので<=で比較する)。
    expect(percentLater, "十分減速した後は進捗が増えない").toBeLessThanOrEqual(percentAfterSettle);

    expect(errors, "長押し/解放の操作でエラーが出ていない").toEqual([]);
  });

  test("ストップ信号を無視して動き続けると見つかってライフが減る", async ({ page }) => {
    test.setTimeout(30_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const livesAtStart = await readLives(page);

    // 信号を一切見ずに押し続けると、ストップ信号に切り替わった瞬間に見つかる。
    await pressStage(page, stage);
    await expect
      .poll(() => readLives(page), {
        message: "ストップ信号中も動いていると見つかってライフが減る",
        timeout: 15_000,
      })
      .toBeLessThan(livesAtStart);

    await releaseStage(page);
    expect(errors, "見つかるまでの操作でエラーが出ていない").toEqual([]);
  });

  test("一時停止中は長押ししても進捗やライフが変わらず、再開すると操作が戻る", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const percentWhilePaused = await readProgressPercent(page);
    const livesWhilePaused = await readLives(page);

    for (let i = 0; i < 10; i++) {
      await dispatchPointerEvent(page, "daruma-freeze-canvas", "pointerdown");
    }
    await waitForFrames(page, 20);
    await dispatchPointerEvent(page, "daruma-freeze-canvas", "pointerup");

    expect(await readProgressPercent(page), "一時停止中は長押ししても進捗が変わらない").toBe(
      percentWhilePaused,
    );
    expect(await readLives(page), "一時停止中はライフも変わらない").toBe(livesWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await pressStage(page, stage);
    await expect
      .poll(() => readProgressPercent(page), { message: "再開後は長押しが効いて進む" })
      .toBeGreaterThan(percentWhilePaused);
    await releaseStage(page);

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
  });

  test("長押しと解放を連打しても状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    for (let i = 0; i < 15; i++) {
      await dispatchPointerEvent(page, "daruma-freeze-canvas", "pointerdown");
      await dispatchPointerEvent(page, "daruma-freeze-canvas", "pointerup");
    }
    await waitForFrames(page, 10);

    expect(await readLives(page), "連打してもライフは0未満にならない").toBeGreaterThanOrEqual(0);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになってリスタートできる", async ({ page }) => {
    test.setTimeout(60_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // 押しっぱなしにして信号を無視し続け、何度も見つかってライフを使い切る。
    await pressStage(page, stage);
    await expect(
      page.getByTestId("daruma-freeze-gameover"),
      "ライフが尽きるとゲームオーバーになる",
    ).toBeVisible({
      timeout: 45_000,
    });
    await releaseStage(page);

    expect(await readLives(page), "ゲームオーバー時はライフが0").toBe(0);

    await page.getByTestId("daruma-freeze-restart").click();
    await expect(page.getByTestId("daruma-freeze-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが3に戻る").toBe(3);

    expect(errors, "ゲームオーバーまでの間にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わっても遊べる状態が続く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    await pressStage(page, stage);
    await expect
      .poll(() => readProgressPercent(page), { message: "リサイズ後も長押しが効いて進む" })
      .toBeGreaterThan(0);
    await releaseStage(page);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
