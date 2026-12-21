import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/vert-pump";

type TrickDirection = "up" | "down" | "left" | "right";

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("vert-pump-lives").innerText();
  return (text.match(/❤/gu) ?? []).length;
}

type OnAirborneAction = "none" | "press-first-wrong";

/**
 * PUMPボタンが当たり窓(data-in-window="true")に入った瞬間に叩く。待つ/叩くを
 * ブラウザ内のrAFループで完結させ、Node側との往復で窓(短時間)を逃す不安定さを避ける。
 * 宙に浮いた(ポンプ不要になった)瞬間は、`action` に応じてその場で追加の操作を行う。
 * "press-first-wrong" はお題の1手目とは違う方向のトリックボタンを、同じティック内で即座に叩く
 * (Node側との往復を挟むと、短い空中時間のうちに着地してしまい検証できないため)。
 */
async function pumpWhenReady(page: Page, action: OnAirborneAction = "none"): Promise<void> {
  await page.evaluate((onAirborneAction: OnAirborneAction) => {
    return new Promise<void>((resolve, reject) => {
      const button = document.querySelector(
        '[data-testid="vert-pump-pump-button"]',
      ) as HTMLElement | null;
      const hint = document.querySelector(
        '[data-testid="vert-pump-trick-hint"]',
      ) as HTMLElement | null;
      if (!button || !hint) {
        reject(new Error("vert-pump-pump-button または trick-hint 要素が見つからない"));
        return;
      }
      const dispatchPointerDown = (target: Element): void => {
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
          }),
        );
      };
      const handleAirborne = (): void => {
        if (onAirborneAction === "press-first-wrong") {
          const sequence = (hint.dataset.sequence ?? "").split(",").filter(Boolean);
          const expected = sequence[0];
          const wrongDirection = ["up", "down", "left", "right"].find((d) => d !== expected);
          const wrongButton = wrongDirection
            ? document.querySelector(`[data-testid="vert-pump-trick-${wrongDirection}"]`)
            : null;
          if (wrongButton) dispatchPointerDown(wrongButton);
        }
        resolve();
      };
      let frames = 0;
      const tick = (): void => {
        if (hint.dataset.isAirborne === "true") {
          handleAirborne();
          return;
        }
        if (button.dataset.inWindow === "true") {
          dispatchPointerDown(button);
          resolve();
          return;
        }
        frames += 1;
        if (frames > 600) {
          reject(new Error("ポンプの当たり窓を検出できないままタイムアウトした"));
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, action);
  await waitForFrames(page, 4);
}

/** 宙に浮く(リップを越える)まで、タイミングよくポンプし続ける。 */
async function pumpUntilAirborne(
  page: Page,
  options: { onAirborneAction?: OnAirborneAction; maxAttempts?: number } = {},
): Promise<void> {
  const { onAirborneAction = "none", maxAttempts = 40 } = options;
  const hint = page.getByTestId("vert-pump-trick-hint");
  for (let i = 0; i < maxAttempts; i++) {
    if ((await hint.getAttribute("data-is-airborne")) === "true") return;
    await pumpWhenReady(page, onAirborneAction);
  }
  await expect(hint, "繰り返しポンプすれば宙に浮ける").toHaveAttribute("data-is-airborne", "true");
}

/** 現在出題されているトリックのお題を読み取る。空中である前提。 */
async function readTrickSequence(page: Page): Promise<TrickDirection[]> {
  const hint = page.getByTestId("vert-pump-trick-hint");
  await expect(hint, "空中でお題が読み取れる").toHaveAttribute("data-is-airborne", "true");
  const sequenceAttr = await hint.getAttribute("data-sequence");
  const directions = (sequenceAttr ?? "").split(",").filter(Boolean) as TrickDirection[];
  expect(directions.length, "トリックのお題が1手以上ある").toBeGreaterThan(0);
  return directions;
}

/**
 * ポーズ/ゲームオーバーのオーバーレイに重なっていても操作そのものの効果を検証するため、
 * Playwrightの実クリックではなくDOM APIで直接ポインタイベントを発火させる。
 */
async function dispatchPointerDown(page: Page, testId: string): Promise<void> {
  await page.evaluate((id) => {
    const button = document.querySelector(`[data-testid="${id}"]`);
    button?.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
      }),
    );
  }, testId);
}

/** 着地する(宙に浮いた状態が終わる)まで待つ。 */
async function waitForLanding(page: Page): Promise<void> {
  await expect(page.getByTestId("vert-pump-trick-hint"), "着地する").toHaveAttribute(
    "data-is-airborne",
    "false",
  );
}

test.describe("Vert Pump のストーリー", () => {
  test("起動直後はスコア0・ライフ3・トリックのお題なしでHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLives(page), "開始時のライフは3").toBe(3);
    await expect(page.getByTestId("vert-pump-combo")).toBeHidden();
    await expect(page.getByTestId("vert-pump-trick-hint")).toHaveAttribute(
      "data-is-airborne",
      "false",
    );
    await expect(page.getByTestId("vert-pump-pump-button")).toBeVisible();
    await expect(page.getByTestId("vert-pump-trick-up")).toBeVisible();
    await expect(page.getByTestId("vert-pump-gameover")).toBeHidden();

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("中央付近でタイミングよくポンプし続けると宙に浮き、お題通りにトリックを決めると加点する", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const scoreBefore = await readScore(page);

    await pumpUntilAirborne(page);
    const sequence = await readTrickSequence(page);

    for (const direction of sequence) {
      await page.getByTestId(`vert-pump-trick-${direction}`).click();
    }
    await waitForLanding(page);

    expect(await readScore(page), "お題通りにトリックを決めると加点する").toBeGreaterThan(
      scoreBefore,
    );
    await expect(page.getByTestId("vert-pump-combo"), "コンボ表示が出る").toBeVisible();

    expect(errors, "トリック成功までの操作でエラーが出ていない").toEqual([]);
  });

  test("違う方向のトリック入力をするとミスになり、加点されない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const scoreBefore = await readScore(page);

    // 宙に浮いた瞬間に(お題の1手目とは違う方向を)同じティック内で即座に入力し、
    // 短い空中時間のうちに着地してしまい検証できなくなる事態を避ける。
    await pumpUntilAirborne(page, { onAirborneAction: "press-first-wrong" });
    await waitForLanding(page);

    expect(await readScore(page), "ミスすると加点されない").toBe(scoreBefore);
    await expect(page.getByTestId("vert-pump-combo"), "ミスするとコンボ表示が出ない").toBeHidden();

    expect(errors, "ミス操作でエラーが出ていない").toEqual([]);
  });

  test("一時停止中はポンプやトリック操作をしても状態が変わらず、再開すると効果が戻る", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scoreWhilePaused = await readScore(page);
    const livesWhilePaused = await readLives(page);

    for (let i = 0; i < 10; i++) {
      await dispatchPointerDown(page, "vert-pump-pump-button");
    }
    await dispatchPointerDown(page, "vert-pump-trick-up");
    await waitForFrames(page, 20);

    expect(await readScore(page), "一時停止中はポンプしても得点が変わらない").toBe(
      scoreWhilePaused,
    );
    expect(await readLives(page), "一時停止中はライフも変わらない").toBe(livesWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    // 再開後は操作が再び効く(宙に浮ける)ことを確認する。
    await pumpUntilAirborne(page);

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
  });

  test("一度もポンプしないと振れ幅を保てずライフが減り、やがてゲームオーバーになってリスタートできる", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const livesAtStart = await readLives(page);
    await expect
      .poll(() => readLives(page), {
        message: "ポンプせずに放置するとライフが減る",
        timeout: 20_000,
      })
      .toBeLessThan(livesAtStart);

    // 続けて放置するとライフが0になり結果画面が出る。
    await expect(
      page.getByTestId("vert-pump-gameover"),
      "ライフが尽きるとゲームオーバーになる",
    ).toBeVisible({
      timeout: 40_000,
    });
    expect(await readLives(page), "ゲームオーバー時はライフが0").toBe(0);

    await page.getByTestId("vert-pump-restart").click();
    await expect(page.getByTestId("vert-pump-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが3に戻る").toBe(3);

    expect(errors, "放置からゲームオーバーまでの間にエラーが出ていない").toEqual([]);
  });

  test("ポンプ・トリックボタンを連打しても状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    for (let i = 0; i < 20; i++) {
      await page.getByTestId("vert-pump-pump-button").click();
      await page.getByTestId("vert-pump-trick-up").click();
      await page.getByTestId("vert-pump-trick-left").click();
      await page.getByTestId("vert-pump-trick-down").click();
      await page.getByTestId("vert-pump-trick-right").click();
    }
    await waitForFrames(page, 10);

    expect(await readLives(page), "連打してもライフは0未満にならない").toBeGreaterThanOrEqual(0);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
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

    // リサイズ後も操作が効く(宙に浮ける)ことを確認する。
    await pumpUntilAirborne(page);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
