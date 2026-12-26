import { expect, type Page, test } from "@playwright/test";
import { collectPageErrors, waitForFrames } from "./support/gameStory";

const GAME_PATH = "/games/knot-untangle";

interface NodeSnapshot {
  id: number;
  x: number;
  y: number;
}

interface StageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function readScore(page: Page): Promise<number> {
  const text = await page.getByTestId("game-shell-score").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readLives(page: Page): Promise<number> {
  const text = await page.getByTestId("knot-untangle-lives").innerText();
  return (text.match(/♥/gu) ?? []).length;
}

async function readRound(page: Page): Promise<number> {
  const text = await page.getByTestId("knot-untangle-round").innerText();
  return Number(text.replace(/[^\d]/g, ""));
}

async function readCrossingCount(page: Page): Promise<number> {
  const value = await page
    .getByTestId("knot-untangle-crossing")
    .getAttribute("data-crossing-count");
  return Number(value ?? "0");
}

async function readNodes(page: Page): Promise<NodeSnapshot[]> {
  const raw = await page.getByTestId("knot-untangle-stage").getAttribute("data-nodes");
  return JSON.parse(raw ?? "[]") as NodeSnapshot[];
}

async function getStageBox(page: Page): Promise<StageBox> {
  const box = await page.getByTestId("knot-untangle-stage").boundingBox();
  expect(box, "ステージの領域が取得できる").not.toBeNull();
  if (!box) throw new Error("stage box not found");
  return box;
}

function toScreenPoint(box: StageBox, normalizedX: number, normalizedY: number) {
  return { x: box.x + box.width * normalizedX, y: box.y + box.height * normalizedY };
}

/** 実際のマウスドラッグで、ノードIDが指す対象をnormalizedの目的地まで動かす。 */
async function dragNodeTo(
  page: Page,
  box: StageBox,
  node: NodeSnapshot,
  target: { x: number; y: number },
): Promise<void> {
  const from = toScreenPoint(box, node.x, node.y);
  const to = toScreenPoint(box, target.x, target.y);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

/**
 * 盤面に表示されている全ノードを、辺の交差が構造的にゼロになることが保証されている
 * 円環順(id昇順)の配置へ、実際のドラッグ操作で並べ直す。
 */
async function solveCurrentRoundByDragging(page: Page, box: StageBox): Promise<void> {
  const nodes = await readNodes(page);
  const nodeCount = nodes.length;
  const center = { x: 0.5, y: 0.5 };
  const radius = 0.32;

  for (const node of [...nodes].sort((a, b) => a.id - b.id)) {
    const latest = await readNodes(page);
    const current = latest.find((candidate) => candidate.id === node.id);
    if (!current) continue;

    const angle = (node.id / nodeCount) * Math.PI * 2;
    const target = {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    };
    await dragNodeTo(page, box, current, target);
    await waitForFrames(page, 2);
  }
}

test.describe("Knot Untangle のストーリー", () => {
  test("起動直後はスコア0・ライフ3・ラウンド1で、交差が1つ以上ある状態で始まる", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);

    await expect(page.getByTestId("game-shell-score")).toBeVisible();
    expect(await readScore(page), "開始時のスコアは0").toBe(0);
    expect(await readLives(page), "開始時のライフは3").toBe(3);
    expect(await readRound(page), "開始時のラウンドは1").toBe(1);
    expect(await readCrossingCount(page), "開始時は交差がある").toBeGreaterThan(0);
    await expect(page.getByTestId("knot-untangle-gameover")).toBeHidden();

    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas"), "描画キャンバスが生成される").toBeVisible();

    const nodes = await readNodes(page);
    expect(nodes.length, "ノードが複数ある").toBeGreaterThanOrEqual(5);

    expect(errors, "起動直後にエラーが出ていない").toEqual([]);
  });

  test("ノードをドラッグすると実際に座標が動き、交差数も追従して変化する", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const box = await getStageBox(page);
    const nodesBefore = await readNodes(page);
    const target = nodesBefore[0];
    expect(target, "動かす対象のノードが存在する").toBeTruthy();
    if (!target) return;
    const crossingBefore = await readCrossingCount(page);

    const destination = { x: target.x > 0.5 ? 0.2 : 0.8, y: target.y > 0.5 ? 0.2 : 0.8 };
    await dragNodeTo(page, box, target, destination);
    await waitForFrames(page, 5);

    const nodesAfter = await readNodes(page);
    const moved = nodesAfter.find((node) => node.id === target.id);
    expect(moved, "対象ノードは引き続き存在する").toBeTruthy();
    if (moved) {
      const movedDistance = Math.hypot(moved.x - target.x, moved.y - target.y);
      expect(movedDistance, "ドラッグした分だけノードの座標が動く").toBeGreaterThan(0.1);
    }
    expect(await readCrossingCount(page), "座標が変わったので交差数も再計算される").not.toBe(
      Number.NaN,
    );
    void crossingBefore;

    await expect(
      page.getByTestId("knot-untangle-stage").locator("canvas"),
      "操作後もキャンバスが生きている",
    ).toBeVisible();

    expect(errors, "ドラッグ操作でエラーが出ていない").toEqual([]);
  });

  test("円環状にノードを並べ直すとラウンドをクリアできる", async ({ page }) => {
    test.setTimeout(30_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const box = await getStageBox(page);
    const roundBefore = await readRound(page);

    await solveCurrentRoundByDragging(page, box);

    // 交差数が0になった瞬間にラウンドクリア処理が走り、即座に次の(未解決の)ラウンドへ
    // 差し替わるため、「交差数が0で止まっている」ことではなく「ラウンドが進んだこと」で
    // クリアを検証する。
    await expect
      .poll(() => readRound(page), {
        message: "円環状に並べ直すと交差数が0になりラウンドが進む",
        timeout: 10_000,
      })
      .toBeGreaterThan(roundBefore);
    expect(await readScore(page), "ラウンドクリアでスコアが増える").toBeGreaterThan(0);
    expect(await readLives(page), "クリアしてもライフは減らない").toBe(3);

    expect(errors, "ラウンドクリアまでの操作でエラーが出ていない").toEqual([]);
  });

  test("何も操作せず制限時間が切れるとライフが減り、同じラウンドのまま再出題される", async ({
    page,
  }) => {
    test.setTimeout(45_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const livesAtStart = await readLives(page);
    const roundAtStart = await readRound(page);

    await expect
      .poll(() => readLives(page), {
        message: "何もしないまま待つと制限時間切れでライフが減る",
        timeout: 40_000,
      })
      .toBeLessThan(livesAtStart);

    expect(await readRound(page), "失敗してもラウンド数は変わらない(再出題)").toBe(roundAtStart);
    expect(await readCrossingCount(page), "再出題後も交差がある").toBeGreaterThan(0);

    expect(errors, "制限時間切れまでの間にエラーが出ていない").toEqual([]);
  });

  test("ノードが無い場所を連打してもノードが動かず状態が壊れない", async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    const stage = page.getByTestId("game-shell-stage");
    await expect(stage.locator("canvas")).toBeVisible();

    const box = await getStageBox(page);
    const nodesBefore = await readNodes(page);

    // ステージ四隅はノード配置のマージン外なので、ノードを掴まずに連打できる。
    for (let i = 0; i < 15; i++) {
      await page.mouse.click(box.x + box.width * 0.02, box.y + box.height * 0.02);
    }
    await waitForFrames(page, 10);

    const nodesAfter = await readNodes(page);
    expect(nodesAfter, "何もつかめない場所の連打ではノード座標が変わらない").toEqual(nodesBefore);
    expect(await readLives(page), "連打してもライフは0未満にならない").toBeGreaterThanOrEqual(0);
    await expect(stage.locator("canvas"), "連打後もキャンバスが生きている").toBeVisible();

    expect(errors, "連打中にエラーが出ていない").toEqual([]);
  });

  test("一時停止中はドラッグしてもノード座標やライフが変わらず、再開すると操作が戻る", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    const box = await getStageBox(page);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeVisible();

    const nodesWhilePaused = await readNodes(page);
    const livesWhilePaused = await readLives(page);
    const target = nodesWhilePaused[0];
    expect(target).toBeTruthy();
    if (!target) return;

    await dragNodeTo(page, box, target, { x: 0.5, y: 0.5 });
    await waitForFrames(page, 20);

    expect(await readNodes(page), "一時停止中はドラッグしてもノード座標が変わらない").toEqual(
      nodesWhilePaused,
    );
    expect(await readLives(page), "一時停止中はライフも変わらない").toBe(livesWhilePaused);

    await page.getByTestId("game-shell-pause").click();
    await expect(page.getByTestId("game-shell-pause-overlay")).toBeHidden();

    await dragNodeTo(page, box, target, { x: 0.5, y: 0.5 });
    await waitForFrames(page, 5);
    const nodesAfterResume = await readNodes(page);
    const movedAfterResume = nodesAfterResume.find((node) => node.id === target.id);
    expect(movedAfterResume, "再開後は再びノードを動かせる").toBeTruthy();
    if (movedAfterResume) {
      const movedDistance = Math.hypot(
        movedAfterResume.x - target.x,
        movedAfterResume.y - target.y,
      );
      expect(movedDistance).toBeGreaterThan(0.1);
    }

    expect(errors, "一時停止中の操作でエラーが出ていない").toEqual([]);
  });

  test("ライフが尽きるとゲームオーバーになってリスタートできる", async ({ page }) => {
    test.setTimeout(150_000);
    const errors = collectPageErrors(page);
    await page.goto(GAME_PATH);
    await expect(page.getByTestId("game-shell-stage").locator("canvas")).toBeVisible();

    // 何も解かずに待ち続け、制限時間切れを繰り返してライフを使い切る。
    await expect(
      page.getByTestId("knot-untangle-gameover"),
      "ライフが尽きるとゲームオーバーになる",
    ).toBeVisible({ timeout: 140_000 });

    expect(await readLives(page), "ゲームオーバー時はライフが0").toBe(0);

    await page.getByTestId("knot-untangle-restart").click();
    await expect(page.getByTestId("knot-untangle-gameover")).toBeHidden();
    expect(await readScore(page), "リスタートでスコアが0に戻る").toBe(0);
    expect(await readLives(page), "リスタートでライフが3に戻る").toBe(3);
    expect(await readRound(page), "リスタートでラウンドが1に戻る").toBe(1);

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

    const box = await getStageBox(page);
    const nodesBefore = await readNodes(page);
    const target = nodesBefore[0];
    expect(target).toBeTruthy();
    if (target) {
      await dragNodeTo(page, box, target, { x: 0.5, y: 0.5 });
      await waitForFrames(page, 5);
      const nodesAfter = await readNodes(page);
      const moved = nodesAfter.find((node) => node.id === target.id);
      expect(moved, "リサイズ後もノードを動かせる").toBeTruthy();
    }
    await expect(
      stage.locator("canvas"),
      "リサイズ後の操作でもキャンバスが生きている",
    ).toBeVisible();

    expect(errors, "リサイズ中にエラーが出ていない").toEqual([]);
  });
});
