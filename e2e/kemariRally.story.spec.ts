import { expect, type Locator, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/kemari-rally";
const START_LIVES = 3;

const PAD_TEST_IDS = [
  "kemari-rally-pad-left",
  "kemari-rally-pad-center",
  "kemari-rally-pad-right",
] as const;

function pads(page: Page): Locator[] {
  return PAD_TEST_IDS.map((testId) => page.getByTestId(testId));
}

async function readNumber(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  const matched = text.match(/(\d+)/);
  expect(matched, `バッジから数値を読み取れる: "${text}"`).not.toBeNull();
  return Number(matched?.[1] ?? Number.NaN);
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("kemari-rally-lives").innerText();
  return [...text].filter((ch) => ch === "●").length;
}

/**
 * 判定窓は実時間で数百msしかなく、かつ蹴らなければ床に落ちるまでの周期もおよそ1秒と近い。
 * 「窓が開いているかの検出」と「クリック」を別々のPlaywright呼び出しに分けると、
 * その間のCDPラウンドトリップの間に窓が閉じて不発になることがある(検出時は光って
 * いたのに結果的にミス扱いになる)。そのため検出とクリックを1回のpage.evaluateに
 * まとめ、ブラウザ内で同期的に完結させて遅延そのものを無くす。ネイティブの
 * `element.click()` はReactのイベントデリゲーションでも拾われるため、
 * 通常のクリック操作と同じ経路(onClick→handleKickZone)を通る。
 * なお expect.poll は失敗時にポーリング間隔を(最終的に1秒前後まで)広げるため、
 * 判定窓の周期(およそ1秒)と共振して毎回同じ位相で外し続けることがある
 * (実測で30秒間コンボが一度も増えない事例を確認済み)。そのため expect.poll には
 * 頼らず、クリックが実際に効果を持った(スコア/ライフが変化した)ことを確認できるまで、
 * 窓を跨いで短い間隔で再試行し続ける。
 */
async function clickIfActive(page: Page, zoneOffset: 0 | 1): Promise<boolean> {
  return page.evaluate(
    ({ testIds, offset }) => {
      const activeIndex = testIds.findIndex(
        (id) =>
          document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-active") === "true",
      );
      if (activeIndex < 0) return false;
      const targetId = testIds[(activeIndex + offset) % testIds.length];
      const target = document.querySelector<HTMLButtonElement>(`[data-testid="${targetId}"]`);
      target?.click();
      return true;
    },
    { testIds: PAD_TEST_IDS, offset: zoneOffset },
  );
}

/** 鞠が光っているパッドに来るたびに正しいパッドを蹴り返し、実際にスコアが増えるまで再試行する。 */
async function kickCorrectly(page: Page, maxWaitMs = 6000): Promise<boolean> {
  const deadline = Date.now() + maxWaitMs;
  const scoreBefore = await readScore(page);
  while (Date.now() < deadline) {
    if (!(await clickIfActive(page, 0))) continue;
    // クリックはworldを即座に更新するが、score等のReact stateはゲームループの
    // 次のtickでしか反映されない。読み取り側が直後に古い値を読んでしまわないよう待つ。
    await waitForFrames(page, 3);
    if ((await readScore(page)) > scoreBefore) return true;
    // 窓検出とクリック処理の間に窓が閉じて不発になった可能性があるため、次の窓で再試行する。
  }
  return false;
}

/** 鞠が光っているパッドに来るたびに別のパッドを蹴ってミスを狙い、実際にライフが減るまで再試行する。 */
async function kickWrongly(page: Page, maxWaitMs = 6000): Promise<boolean> {
  const deadline = Date.now() + maxWaitMs;
  const livesBefore = await readLives(page);
  while (Date.now() < deadline) {
    if (!(await clickIfActive(page, 1))) continue;
    await waitForFrames(page, 3);
    if ((await readLives(page)) < livesBefore) return true;
  }
  return false;
}

test.describe("Kemari Rally のストーリー", () => {
  test("起動直後はライフ満タン・スコア0・コンボ0でHUDが表示される", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    await expect(page.getByTestId("kemari-rally-combo")).toBeVisible();
    await expect(page.getByTestId("kemari-rally-best-combo")).toBeVisible();
    await expect(page.getByTestId("kemari-rally-gameover")).toBeHidden();
    for (const pad of pads(page)) await expect(pad).toBeVisible();

    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readNumber(page, "kemari-rally-combo"), "開始時のコンボは0").toBe(0);
    expect(await readLives(page), "開始時はライフが満タン").toBe(START_LIVES);

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("光ったパッドを蹴ると成功し、スコアとコンボが伸びていく", async ({ page }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    for (let i = 1; i <= 3; i++) {
      expect(await kickCorrectly(page), `${i}回目の判定窓内で蹴れる`).toBe(true);
      // コンボは連続成功数なので、各回の蹴り返し直後には必ず1以上に積まれているはず。
      expect(
        await readNumber(page, "kemari-rally-combo"),
        `${i}回目の蹴り返し直後はコンボが1以上`,
      ).toBeGreaterThanOrEqual(1);
    }

    expect(await readScore(page), "3回蹴ればスコアも3以上になる").toBeGreaterThanOrEqual(3);

    expect(errors, "操作中にエラーが出ていない").toEqual([]);
  });

  test("光ったパッドと違うパッドを押すとミスになり、ライフが減ってコンボがリセットされる", async ({
    page,
  }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    // まず1回成功させてコンボを積み、ミスでリセットされることも確認できるようにする。
    expect(await kickCorrectly(page), "最初の1蹴りに成功する").toBe(true);
    expect(
      await readNumber(page, "kemari-rally-combo"),
      "成功でコンボが積まれる",
    ).toBeGreaterThanOrEqual(1);

    const livesBeforeMiss = await readLives(page);

    expect(await kickWrongly(page), "違うパッドを押すとミスになる").toBe(true);

    expect(await readLives(page), "ミスでライフが減る").toBeLessThan(livesBeforeMiss);
    expect(await readNumber(page, "kemari-rally-combo"), "ミスでコンボは0に戻る").toBe(0);

    expect(errors, "ミス操作でエラーが出ていない").toEqual([]);
  });

  test("何も操作しなければ鞠が床に落ちてミスになり、ライフが減る", async ({ page }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const livesBefore = await readLives(page);

    await expect
      .poll(() => readLives(page), {
        message: "何もしなくても鞠はいずれ床に落ちてミスになる",
        timeout: 30_000,
      })
      .toBeLessThan(livesBefore);

    expect(errors, "放置中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はパッドを押しても状態が変わらず、再開すると操作が効く", async ({ page }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const scoreWhilePaused = await readScore(page);
    const livesWhilePaused = await readLives(page);
    // 一時停止オーバーレイが上に被って通常のクリックは受け付けない(実際のユーザー操作と同じ)ため、
    // ロジック側のガード(一時停止中は無視する)を確認するにはforceでハンドラそのものを叩く。
    for (const pad of pads(page)) {
      await pad.click({ force: true });
    }
    await waitForFrames(page, 5);

    expect(await readScore(page), "一時停止中はスコアが変わらない").toBe(scoreWhilePaused);
    expect(await readLives(page), "一時停止中はライフが変わらない").toBe(livesWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    expect(await kickCorrectly(page), "再開後はパッドを押すと蹴れる").toBe(true);
    expect(await readScore(page), "再開後に蹴ればスコアが増える").toBeGreaterThan(scoreWhilePaused);

    expect(errors, "一時停止・再開の操作でエラーが出ていない").toEqual([]);
  });

  test("パッドを連打しても状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    // 連打はほぼ確実にミスを誘発してゲームオーバー画面が被るため、
    // 「状態が壊れないか」の確認自体はforceで直接ハンドラを叩いて続ける。
    for (let i = 0; i < 20; i++) {
      await pads(page)[i % 3].click({ force: true });
    }
    await waitForFrames(page, 10);

    const lives = await readLives(page);
    expect(lives, "ライフは0〜開始値の範囲に収まる").toBeGreaterThanOrEqual(0);
    expect(lives, "ライフは0〜開始値の範囲に収まる").toBeLessThanOrEqual(START_LIVES);
    expect(await readScore(page), "連打してもスコアは負にならない").toBeGreaterThanOrEqual(0);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
  });

  test("画面サイズが変わってもパッド操作と描画が壊れない", async ({ page }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 780 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "縦長でもキャンバスが生きている").toBeVisible();
    for (const pad of pads(page)) await expect(pad).toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await waitForFrames(page, 20);
    await expect(stage.locator("canvas"), "横長でもキャンバスが生きている").toBeVisible();

    const scoreBefore = await readScore(page);
    expect(await kickCorrectly(page), "リサイズ後もパッドを押すと蹴れる").toBe(true);
    expect(await readScore(page), "リサイズ後に蹴ればスコアが増える").toBeGreaterThan(scoreBefore);

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });

  test("ライフを使い切るとゲームオーバーになり、もう一度あそぶで最初から遊べる", async ({
    page,
  }) => {
    test.slow();
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();
    const gameOver = page.getByTestId("kemari-rally-gameover");

    let lives = START_LIVES;
    for (let attempt = 1; attempt <= START_LIVES + 2 && lives > 0; attempt++) {
      expect(await kickWrongly(page), `${attempt}回目はわざと外せる`).toBe(true);
      lives = await readLives(page);
    }
    expect(lives, "わざと外し続ければライフは0になる").toBe(0);

    await expect(gameOver, "ライフが尽きるとゲームオーバーになる").toBeVisible();
    const gameOverText = await gameOver.innerText();
    expect(gameOverText.length, "ゲームオーバー画面に結果が表示されている").toBeGreaterThan(0);

    await page.getByTestId("kemari-rally-restart").click();
    await expect(gameOver).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readNumber(page, "kemari-rally-combo"), "リスタートでコンボが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが満タンに戻る").toBe(START_LIVES);

    expect(errors, "ゲームオーバーまでの操作でエラーが出ていない").toEqual([]);
  });
});
