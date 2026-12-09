import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/outpost-siege";

async function readBadgeNumber(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `バッジから数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readSlotLevel(slot: Locator): Promise<number> {
  const level = await slot.getAttribute("data-level");
  return Number(level ?? Number.NaN);
}

/**
 * pixi.js の初期化(非同期)とゲームループの最初のtickが終わるのを待ってから遊び始める。
 * これを待たずにHUDを読むと、Reactのstate初期値(エッセンス0など)を読んでしまう。
 */
async function gotoAndWaitReady(page: Page): Promise<Locator> {
  await page.goto(GAME_PATH);
  const stage = page.getByTestId("game-shell-stage");
  await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();
  await waitForFrames(page, 3);
  return stage;
}

test.describe("Outpost Siege のストーリー", () => {
  test("起動直後はコア満タン・初期エッセンスでHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("outpost-siege-gameover")).toBeHidden();

    expect(await readBadgeNumber(page, "outpost-siege-core-hp"), "開始時はコアHPが満タン").toBe(
      100,
    );
    expect(
      await readBadgeNumber(page, "outpost-siege-essence"),
      "開始時のエッセンスが初期値付近",
    ).toBeGreaterThanOrEqual(40);

    for (let i = 0; i < 8; i++) {
      await expect(page.getByTestId(`outpost-siege-slot-${i}`)).toBeVisible();
    }

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("空きスロットをクリックすると設置され、エッセンスが減って再クリックで強化される", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);
    const slot = page.getByTestId("outpost-siege-slot-0");
    await expect(slot).toBeVisible();

    const essenceBefore = await readBadgeNumber(page, "outpost-siege-essence");
    expect(await readSlotLevel(slot), "設置前はレベル0(空き)").toBe(0);

    await slot.click();
    await waitForFrames(page, 3);

    expect(await readSlotLevel(slot), "クリックで設置されレベル1になる").toBe(1);
    const essenceAfterPlace = await readBadgeNumber(page, "outpost-siege-essence");
    expect(essenceAfterPlace, "設置でエッセンスが減る").toBeLessThan(essenceBefore);

    await slot.click();
    await waitForFrames(page, 3);

    expect(await readSlotLevel(slot), "再クリックで強化されレベル2になる").toBe(2);
    const essenceAfterUpgrade = await readBadgeNumber(page, "outpost-siege-essence");
    expect(essenceAfterUpgrade, "強化でもエッセンスが減る").toBeLessThan(essenceAfterPlace);

    expect(errors, "設置・強化の操作でエラーが出ていない").toEqual([]);
  });

  test("エッセンスが足りないスロットはクリックしても設置されない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);

    // 初期エッセンス40・設置コスト20なので、2箇所設置するとほぼ使い切る。
    await page.getByTestId("outpost-siege-slot-0").click();
    await waitForFrames(page, 3);
    await page.getByTestId("outpost-siege-slot-1").click();
    await waitForFrames(page, 3);

    const essenceAfterTwo = await readBadgeNumber(page, "outpost-siege-essence");
    expect(essenceAfterTwo, "2箇所設置後はエッセンスが設置コスト未満まで減る").toBeLessThan(20);

    const thirdSlot = page.getByTestId("outpost-siege-slot-2");
    await thirdSlot.click();
    await waitForFrames(page, 3);

    expect(await readSlotLevel(thirdSlot), "エッセンス不足のスロットは空きのままになる").toBe(0);

    expect(errors, "エッセンス不足時の操作でエラーが出ていない").toEqual([]);
  });

  test("何も操作しなくても敵が迫ってコアHPが減っていく", async ({ page }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);

    const coreHpBefore = await readBadgeNumber(page, "outpost-siege-core-hp");

    await expect
      .poll(() => readBadgeNumber(page, "outpost-siege-core-hp"), {
        message: "無防備なレーンから敵が到達し続け、いずれコアHPが減る",
        timeout: 45_000,
      })
      .toBeLessThan(coreHpBefore);

    expect(errors, "放置中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はスロット操作が効かず、再開すると操作が効く", async ({ page }) => {
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);
    const slot = page.getByTestId("outpost-siege-slot-3");

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const essenceWhilePaused = await readBadgeNumber(page, "outpost-siege-essence");
    // 一時停止オーバーレイが上に被って通常のクリックは受け付けない(実際のユーザー操作と同じ)ため、
    // ロジック側のガード(一時停止中は無視する)を確認するにはforceでハンドラそのものを叩く。
    await slot.click({ force: true });
    await waitForFrames(page, 3);

    expect(await readSlotLevel(slot), "一時停止中はクリックしても設置されない").toBe(0);
    expect(
      await readBadgeNumber(page, "outpost-siege-essence"),
      "一時停止中はエッセンスも変わらない",
    ).toBe(essenceWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await slot.click();
    await waitForFrames(page, 3);
    expect(await readSlotLevel(slot), "再開後はクリックで設置される").toBe(1);

    expect(errors, "一時停止・再開の操作でエラーが出ていない").toEqual([]);
  });

  test("同じスロットを連打しても状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);
    const slot = page.getByTestId("outpost-siege-slot-4");

    for (let i = 0; i < 20; i++) {
      await slot.click();
    }
    await waitForFrames(page, 10);

    const level = await readSlotLevel(slot);
    expect(level, "レベルは0〜最大値の範囲に収まる").toBeGreaterThanOrEqual(0);
    expect(level, "レベルは0〜最大値の範囲に収まる").toBeLessThanOrEqual(5);
    expect(
      await readBadgeNumber(page, "outpost-siege-essence"),
      "連打してもエッセンスは負にならない",
    ).toBeGreaterThanOrEqual(0);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わってもスロット操作と描画が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    const stage = await gotoAndWaitReady(page);

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const slot = page.getByTestId("outpost-siege-slot-5");
    await expect(slot).toBeVisible();
    await slot.click();
    await waitForFrames(page, 3);
    expect(await readSlotLevel(slot), "リサイズ後もクリックで設置できる").toBe(1);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("タレットを置かずに放置するといずれコアが陥落してゲームオーバーになり、リスタートできる", async ({
    page,
  }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await gotoAndWaitReady(page);
    const gameOver = page.getByTestId("outpost-siege-gameover");

    await expect(gameOver, "無防備だといずれコアが陥落してゲームオーバーになる").toBeVisible({
      timeout: 90_000,
    });

    const gameOverText = await gameOver.innerText();
    expect(gameOverText.length, "ゲームオーバー画面に結果が表示されている").toBeGreaterThan(0);
    expect(await readBadgeNumber(page, "outpost-siege-core-hp"), "コアHPは0になる").toBe(0);

    await page.getByTestId("outpost-siege-restart").click();
    await expect(gameOver).toBeHidden();
    expect(
      await readBadgeNumber(page, "outpost-siege-core-hp"),
      "リスタートでコアHPが満タンに戻る",
    ).toBe(100);
    expect(
      await readBadgeNumber(page, "outpost-siege-essence"),
      "リスタートでエッセンスが初期値付近に戻る",
    ).toBeGreaterThanOrEqual(40);

    expect(errors, "ゲームオーバーまでの操作でエラーが出ていない").toEqual([]);
  });
});
