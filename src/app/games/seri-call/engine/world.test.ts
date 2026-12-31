import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AuctionWorld,
  auctionDurationForLevel,
  buildOrder,
  createEmptyFishStock,
  FISH_KIND_LIST,
  isOrderFulfilled,
  MAX_MISSED_ORDERS,
  orderKindCountForLevel,
  orderPerKindCountForLevel,
  orderTimePerItemForLevel,
  orderTimeSecondsForLevel,
  orderTotalItems,
  rivalAggressionForLevel,
  START_BUDGET,
} from "./world.ts";

// 観点のうち以下は対象外とする(理由を明記):
// - 権限拒否: このゲームはログインや権限を持たないため該当しない。
// - キャッシュの陳腐化: サーバーからのデータ取得を行わないため該当しない。
// - 非同期の競合: 非同期通信を行わず、GameLoopの単一スレッド更新のみのため該当しない。

test("初期状態はレベル1・スコア0・既定の予算から始まり、注文と魚が有効な範囲にある", () => {
  const world = new AuctionWorld();

  assert.equal(world.level, 1);
  assert.equal(world.score, 0);
  assert.equal(world.budget, START_BUDGET);
  assert.equal(world.missedOrders, 0);
  assert.equal(world.isOver, false);
  assert.equal(world.playerBid, 0);
  assert.ok(world.rivalBid > 0, "相手の入札額は常に正");
  assert.ok(FISH_KIND_LIST.includes(world.currentFish.kind), "魚種が有効な範囲にある");
  assert.ok(
    world.currentFish.qualityRatio >= 0 && world.currentFish.qualityRatio <= 1,
    "鮮度は0〜1の範囲",
  );
  assert.ok(orderTotalItems(world.order) >= 1, "注文は常に1個以上を要求する");
  assert.deepEqual(world.inventory, createEmptyFishStock());
});

test("難易度境界値: レベルが上がるほど競り時間・注文1個あたりの猶予は減り、ライバルの強気さは増す(下限/上限でクランプされる)", () => {
  for (let level = 1; level <= 50; level++) {
    const auctionDuration = auctionDurationForLevel(level);
    const perItem = orderTimePerItemForLevel(level);
    const aggression = rivalAggressionForLevel(level);
    const kindCount = orderKindCountForLevel(level);
    const perKind = orderPerKindCountForLevel(level);

    assert.ok(auctionDuration >= 3.5 && auctionDuration <= 7, `level${level}: 競り時間が範囲内`);
    assert.ok(perItem >= 2.5 && perItem <= 5, `level${level}: 注文1個あたりの猶予が範囲内`);
    assert.ok(aggression >= 0.7 && aggression <= 1.2, `level${level}: ライバルの強気さが範囲内`);
    assert.ok(
      kindCount >= 1 && kindCount <= FISH_KIND_LIST.length,
      `level${level}: 注文の魚種数が範囲内`,
    );
    assert.ok(perKind >= 1 && perKind <= 3, `level${level}: 魚種ごとの必要数が範囲内`);

    if (level > 1) {
      assert.ok(auctionDuration <= auctionDurationForLevel(level - 1), "競り時間は増えない");
      assert.ok(perItem <= orderTimePerItemForLevel(level - 1), "注文の猶予は増えない");
      assert.ok(aggression >= rivalAggressionForLevel(level - 1), "強気さは減らない");
      assert.ok(kindCount >= orderKindCountForLevel(level - 1), "魚種数は減らない");
      assert.ok(perKind >= orderPerKindCountForLevel(level - 1), "必要数は減らない");
    }
  }
});

test("buildOrder: 常に合計1個以上を要求し、要求された魚種だけが数を持つ", () => {
  for (let level = 1; level <= 30; level += 3) {
    for (let i = 0; i < 20; i++) {
      const order = buildOrder(level);
      const total = orderTotalItems(order);
      assert.ok(total >= 1, `level${level}: 合計が1以上`);
      const nonZeroKinds = FISH_KIND_LIST.filter((kind) => order[kind] > 0);
      assert.equal(
        nonZeroKinds.length,
        orderKindCountForLevel(level),
        `level${level}: 魚種数が一致`,
      );
      for (const kind of nonZeroKinds) {
        assert.equal(order[kind], orderPerKindCountForLevel(level), `level${level}: 必要数が一致`);
      }
    }
  }
});

test("orderTimeSecondsForLevel: 1個あたりの猶予×個数+バッファになる", () => {
  assert.equal(orderTimeSecondsForLevel(1, 1), orderTimePerItemForLevel(1) * 1 + 2);
  assert.equal(orderTimeSecondsForLevel(5, 4), orderTimePerItemForLevel(5) * 4 + 2);
});

test("isOrderFulfilled: 全ての要求数を満たしているかだけで判定する", () => {
  const order = { tuna: 2, uni: 0, salmon: 1, squid: 0 };
  assert.equal(isOrderFulfilled(order, { tuna: 2, uni: 5, salmon: 1, squid: 0 }), true);
  assert.equal(isOrderFulfilled(order, { tuna: 1, uni: 5, salmon: 1, squid: 0 }), false);
  assert.equal(isOrderFulfilled(order, { tuna: 2, uni: 0, salmon: 0, squid: 0 }), false);
});

test("setPlayerBid: 0〜予算の範囲にクランプされる", () => {
  const world = new AuctionWorld();
  world.setPlayerBid(-50);
  assert.equal(world.playerBid, 0);
  world.setPlayerBid(world.budget + 1000);
  assert.equal(world.playerBid, world.budget);
  world.setPlayerBid(10.6);
  assert.equal(world.playerBid, 11, "四捨五入される");
});

test("lockBid: 入札額が相手を上回れば落札し、予算が減って在庫が増える", () => {
  const world = new AuctionWorld();
  const events: unknown[] = [];
  world.onAuctionResolved = (event) => events.push(event);

  world.rivalBid = 10;
  world.setPlayerBid(50);
  const kind = world.currentFish.kind;
  const budgetBefore = world.budget;
  const roundIdBefore = world.roundId;
  // 落札直後に注文達成で在庫が消費され検証が紛れないよう、違う魚種だけを要求する注文にしておく
  const otherKind = FISH_KIND_LIST.find((k) => k !== kind) ?? kind;
  world.order = { ...createEmptyFishStock(), [otherKind]: 1 };

  world.lockBid();

  assert.equal(events.length, 1);
  assert.equal(world.lastResolved?.won, true);
  assert.equal(world.budget, budgetBefore - 50);
  assert.equal(world.inventory[kind], 1);
  assert.ok(world.roundId > roundIdBefore, "新しい競りに進む");
  assert.equal(world.playerBid, 0, "新しい競りでは入札額がリセットされる");
});

test("lockBid: 同額以下なら落札できない(同額はライバルが勝つ)", () => {
  const world = new AuctionWorld();
  world.rivalBid = 50;
  world.setPlayerBid(50);
  const kind = world.currentFish.kind;
  const budgetBefore = world.budget;

  world.lockBid();

  assert.equal(world.lastResolved?.won, false);
  assert.equal(world.budget, budgetBefore, "落札しなければ予算は減らない");
  assert.equal(world.inventory[kind], 0);
});

test("注文を満たすと報酬が入りレベルが進み、在庫は消費されて次の注文が生成される", () => {
  const world = new AuctionWorld();
  const completed: unknown[] = [];
  world.onOrderCompleted = (event) => completed.push(event);

  world.order = { tuna: 1, uni: 0, salmon: 0, squid: 0 };
  world.orderTimeTotal = 10;
  world.orderTimeRemaining = 10;
  world.currentFish = { kind: "tuna", label: "マグロ", qualityRatio: 0.5, trueValue: 100 };
  world.rivalBid = 0;
  world.setPlayerBid(5);
  const budgetBefore = world.budget;
  const orderIdBefore = world.orderId;
  const levelBefore = world.level;

  world.lockBid();

  assert.equal(completed.length, 1, "達成イベントが1回発火する");
  assert.equal(world.level, levelBefore + 1, "レベルが進む");
  assert.ok(world.score > 0, "得点が入る");
  assert.ok(world.budget > budgetBefore - 5, "報酬の分だけ予算が純増する");
  assert.equal(world.inventory.tuna, 0, "達成した注文の分は在庫から消費される");
  assert.ok(world.orderId > orderIdBefore, "新しい注文が生成される");
  assert.ok(orderTotalItems(world.order) >= 1, "新しい注文も1個以上を要求する");
});

test("注文の制限時間が尽きるとmissedOrdersが増え、新しい注文が生成される", () => {
  const world = new AuctionWorld();
  const missed: unknown[] = [];
  world.onOrderMissed = (event) => missed.push(event);

  const orderIdBefore = world.orderId;
  const levelBefore = world.level;
  world.step(world.orderTimeRemaining + 1);

  assert.equal(missed.length, 1);
  assert.equal(world.missedOrders, 1);
  assert.equal(world.level, levelBefore, "見送ってもレベルは進まない");
  assert.ok(world.orderId > orderIdBefore, "新しい注文が生成される");
  assert.equal(world.isOver, false);
});

test("missedOrdersがMAX_MISSED_ORDERSに達するとisOverになり、以降のstep/lockBid/setPlayerBidは無視される", () => {
  const world = new AuctionWorld();

  for (let i = 0; i < MAX_MISSED_ORDERS && !world.isOver; i++) {
    world.step(world.orderTimeRemaining + 1);
  }

  assert.equal(world.missedOrders, MAX_MISSED_ORDERS);
  assert.equal(world.isOver, true);

  const budgetBefore = world.budget;
  const playerBidBefore = world.playerBid;
  world.setPlayerBid(999);
  assert.equal(world.playerBid, playerBidBefore, "ゲームオーバー後はsetPlayerBidが無視される");
  world.lockBid();
  assert.equal(world.budget, budgetBefore, "ゲームオーバー後はlockBidが無視される");
  world.step(10);
  assert.equal(world.budget, budgetBefore, "ゲームオーバー後はstepが無視される");
});

test("auctionTimeRemainingが尽きると、その時点の入札額で自動的に競りが解決される", () => {
  const world = new AuctionWorld();
  world.rivalBid = 5;
  world.setPlayerBid(80);
  const kind = world.currentFish.kind;
  const budgetBefore = world.budget;
  // 落札直後に注文達成で在庫が消費され検証が紛れないよう、違う魚種だけを要求する注文にしておく
  const otherKind = FISH_KIND_LIST.find((k) => k !== kind);
  assert.ok(otherKind, "4種類あるので必ず別の魚種が見つかる");
  world.order = { ...createEmptyFishStock(), [otherKind ?? kind]: 1 };
  // 同じstep呼び出し内で注文の見送り(新しい注文の生成)が起きて検証が紛れないよう猶予を広げる
  world.orderTimeRemaining = world.auctionDuration + 1000;

  world.step(world.auctionDuration + 1);

  assert.equal(world.inventory[kind], 1, "自動解決でも落札できる");
  assert.equal(world.budget, budgetBefore - 80);
});

test("reset()で進行状況をすべて初期化できる", () => {
  const world = new AuctionWorld();
  world.rivalBid = 0;
  world.setPlayerBid(10);
  world.lockBid();
  assert.ok(world.budget !== START_BUDGET || world.score > 0);

  world.reset();

  assert.equal(world.level, 1);
  assert.equal(world.score, 0);
  assert.equal(world.budget, START_BUDGET);
  assert.equal(world.missedOrders, 0);
  assert.equal(world.isOver, false);
  assert.deepEqual(world.inventory, createEmptyFishStock());
  assert.equal(world.lastResolved, null);
});
