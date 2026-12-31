"use client";

import type { ChangeEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  type AuctionResolvedEvent,
  AuctionWorld,
  BID_STEP,
  type CurrentFish,
  createEmptyFishStock,
  FISH_KIND_LIST,
  type FishKind,
  fishLabel,
  MAX_MISSED_ORDERS,
} from "./engine/world";
import styles from "./SeriCallGame.module.scss";

function defaultFish(): CurrentFish {
  return { kind: "tuna", label: fishLabel("tuna"), qualityRatio: 0, trueValue: 0 };
}

export function SeriCallGame() {
  const { ref: stageRef } = useElementSize<HTMLDivElement>();

  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [budget, setBudget] = useState(0);
  const [missedOrders, setMissedOrders] = useState(0);
  const [isOver, setIsOver] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const [currentFish, setCurrentFish] = useState<CurrentFish>(defaultFish());
  const [auctionDuration, setAuctionDuration] = useState(0);
  const [auctionTimeRemaining, setAuctionTimeRemaining] = useState(0);
  const [playerBid, setPlayerBid] = useState(0);
  const [lastResolved, setLastResolved] = useState<AuctionResolvedEvent | null>(null);

  const [order, setOrder] = useState<Record<FishKind, number>>(createEmptyFishStock());
  const [orderTimeTotal, setOrderTimeTotal] = useState(0);
  const [orderTimeRemaining, setOrderTimeRemaining] = useState(0);
  const [inventory, setInventory] = useState<Record<FishKind, number>>(createEmptyFishStock());

  const interactionRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<AuctionWorld | null>(null);
  const loopRef = useRef<GameLoop | null>(null);

  const syncFromWorld = useCallback((world: AuctionWorld) => {
    setLevel(world.level);
    setScore(world.score);
    setBudget(world.budget);
    setMissedOrders(world.missedOrders);
    setCurrentFish(world.currentFish);
    setAuctionDuration(world.auctionDuration);
    setAuctionTimeRemaining(world.auctionTimeRemaining);
    setPlayerBid(world.playerBid);
    setLastResolved(world.lastResolved);
    setOrder(world.order);
    setOrderTimeTotal(world.orderTimeTotal);
    setOrderTimeRemaining(world.orderTimeRemaining);
    setInventory(world.inventory);
  }, []);

  const adjustBid = useCallback((delta: number) => {
    const world = worldRef.current;
    if (!world || loopRef.current?.isPaused || world.isOver) return;
    world.setPlayerBid(world.playerBid + delta);
    setPlayerBid(world.playerBid);
  }, []);

  const setMaxBid = useCallback(() => {
    const world = worldRef.current;
    if (!world || loopRef.current?.isPaused || world.isOver) return;
    world.setPlayerBid(world.budget);
    setPlayerBid(world.playerBid);
  }, []);

  const handleBidSliderChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const world = worldRef.current;
    if (!world || loopRef.current?.isPaused || world.isOver) return;
    world.setPlayerBid(Number(event.target.value));
    setPlayerBid(world.playerBid);
  }, []);

  const handleLockBid = useCallback(() => {
    const world = worldRef.current;
    if (!world || loopRef.current?.isPaused || world.isOver) return;
    world.lockBid();
  }, []);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    world.reset();
    syncFromWorld(world);
    setIsOver(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, [syncFromWorld]);

  useEffect(() => {
    const stage = interactionRef.current;
    if (!stage) return;

    const world = new AuctionWorld();
    worldRef.current = world;
    syncFromWorld(world);

    const loop = new GameLoop((deltaSeconds) => {
      world.step(deltaSeconds);
      setLevel(world.level);
      setScore(world.score);
      setBudget(world.budget);
      setMissedOrders(world.missedOrders);
      setCurrentFish(world.currentFish);
      setAuctionDuration(world.auctionDuration);
      setAuctionTimeRemaining(world.auctionTimeRemaining);
      setPlayerBid(world.playerBid);
      setLastResolved(world.lastResolved);
      setOrder(world.order);
      setOrderTimeTotal(world.orderTimeTotal);
      setOrderTimeRemaining(world.orderTimeRemaining);
      setInventory(world.inventory);
      if (world.isOver) setIsOver(true);
    });

    // InputManagerはpointerdown時にstageへsetPointerCaptureするため、stage配下の
    // ボタン/スライダーのイベントが(ブラウザ仕様上)リターゲットされて操作できなくなる。
    // ポインター操作はネイティブのDOM要素(range/button)にすべて任せ、
    // キーボードのグローバルショートカットだけをwindowイベントで扱う。
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === " ") {
        setIsPaused(loop.togglePause());
        return;
      }
      if (key === "r") {
        handleRestart();
        return;
      }
      if (loop.isPaused) return;
      if (key === "arrowup" || key === "w") {
        adjustBid(BID_STEP);
        return;
      }
      if (key === "arrowdown" || key === "s") {
        adjustBid(-BID_STEP);
        return;
      }
      if (key === "enter") {
        handleLockBid();
        return;
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    loopRef.current = loop;
    loop.start();

    return () => {
      loopRef.current?.stop();
      loopRef.current = null;
      window.removeEventListener("keydown", handleKeyDown);
    };
    // adjustBid/handleLockBid/handleRestart/syncFromWorldはrefとstable setterのみに
    // 依存するため参照が変わらず、依存配列に含めてもworld/loopの構築は初回マウント時の
    // 1回だけに保たれる。
  }, [adjustBid, handleLockBid, handleRestart, syncFromWorld]);

  const auctionRatio =
    auctionDuration > 0 ? Math.max(0, auctionTimeRemaining / auctionDuration) : 0;
  const orderRatio = orderTimeTotal > 0 ? Math.max(0, orderTimeRemaining / orderTimeTotal) : 0;
  const requiredKinds = FISH_KIND_LIST.filter((kind) => order[kind] > 0);

  return (
    <GameShell
      title="Seri Call"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div
        ref={(el) => {
          stageRef.current = el;
          interactionRef.current = el;
        }}
        className={styles.stageInner}
        data-testid="seri-call-stage"
      >
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="seri-call-level">
            LEVEL {level}
          </span>
          <span className={styles.badge} data-testid="seri-call-budget">
            💰 {budget}
          </span>
          <span className={styles.badge} data-testid="seri-call-missed">
            見送り {missedOrders}/{MAX_MISSED_ORDERS}
          </span>
        </div>

        <div className={styles.orderPanel}>
          <div
            className={styles.timerTrack}
            data-testid="seri-call-order-timer"
            data-ratio={orderRatio.toFixed(2)}
          >
            <div className={styles.orderTimerFill} style={{ width: `${orderRatio * 100}%` }} />
            <span className={styles.timerLabel}>本日の注文 ⏳{Math.ceil(orderTimeRemaining)}s</span>
          </div>
          <div className={styles.orderItems} data-testid="seri-call-order">
            {requiredKinds.map((kind) => {
              const have = inventory[kind];
              const need = order[kind];
              const fulfilled = have >= need;
              return (
                <span
                  key={kind}
                  className={`${styles.orderItem} ${fulfilled ? styles.orderItemDone : ""}`}
                  data-testid={`seri-call-order-${kind}`}
                  data-kind={kind}
                  data-have={have}
                  data-need={need}
                  data-fulfilled={fulfilled}
                >
                  {fishLabel(kind)} {have}/{need}
                </span>
              );
            })}
          </div>
        </div>

        <div className={styles.auctionPanel}>
          <div
            className={styles.timerTrack}
            data-testid="seri-call-auction-timer"
            data-ratio={auctionRatio.toFixed(2)}
          >
            <div className={styles.auctionTimerFill} style={{ width: `${auctionRatio * 100}%` }} />
          </div>

          <div
            className={styles.fishCard}
            data-testid="seri-call-fish"
            data-kind={currentFish.kind}
            data-quality={Math.round(currentFish.qualityRatio * 100)}
          >
            <span className={styles.fishLabel}>{currentFish.label}</span>
            <span className={styles.fishQuality}>
              鮮度 {Math.round(currentFish.qualityRatio * 100)}%
            </span>
          </div>

          <div className={styles.bidRow}>
            <input
              type="range"
              min={0}
              max={Math.max(budget, 1)}
              step={5}
              value={playerBid}
              tabIndex={-1}
              onChange={handleBidSliderChange}
              disabled={isPaused || isOver}
              className={styles.bidSlider}
              data-testid="seri-call-bid-slider"
            />
            <span className={styles.bidValue} data-testid="seri-call-bid-value">
              {playerBid}
            </span>
          </div>

          <div className={styles.bidButtons}>
            <button
              type="button"
              onClick={() => adjustBid(-BID_STEP)}
              disabled={isPaused || isOver}
              data-testid="seri-call-bid-dec"
            >
              -{BID_STEP}
            </button>
            <button
              type="button"
              onClick={() => adjustBid(BID_STEP)}
              disabled={isPaused || isOver}
              data-testid="seri-call-bid-inc"
            >
              +{BID_STEP}
            </button>
            <button
              type="button"
              onClick={setMaxBid}
              disabled={isPaused || isOver}
              data-testid="seri-call-bid-max"
            >
              全額
            </button>
            <button
              type="button"
              onClick={handleLockBid}
              disabled={isPaused || isOver}
              className={styles.lockButton}
              data-testid="seri-call-lock-bid"
            >
              入札する
            </button>
          </div>

          {lastResolved && (
            <div
              className={styles.resultFeed}
              data-testid="seri-call-last-result"
              data-won={lastResolved.won}
              data-kind={lastResolved.kind}
            >
              {fishLabel(lastResolved.kind)}: {lastResolved.won ? "落札!" : "届かず…"} (自分
              {lastResolved.playerBid} / 相手
              {lastResolved.rivalBid})
            </div>
          )}
        </div>

        <div className={styles.hint}>
          鮮度を見て値を決め「入札する」(Enter)で即決。放っておくと時間切れでその額のまま自動確定。
          注文に必要な魚種を競り落として納品しよう。↑↓・W/S: 入札額を増減 / Space: 一時停止 / R:
          リセット
        </div>

        {isOver && (
          <div className={styles.gameOver} data-testid="seri-call-gameover">
            <div className={styles.gameOverTitle}>本日の商いは終い</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="seri-call-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
