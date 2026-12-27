"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { directionToDanIndex, FLICK_TABLE, type FlickDirection } from "./engine/flickTable";
import { FlickRushWorld } from "./engine/world";
import styles from "./FlickRushGame.module.scss";

const TAP_THRESHOLD_PX = 18;

function directionFromDelta(deltaX: number, deltaY: number): FlickDirection {
  if (Math.hypot(deltaX, deltaY) < TAP_THRESHOLD_PX) return "tap";
  if (Math.abs(deltaX) > Math.abs(deltaY)) return deltaX > 0 ? "right" : "left";
  return deltaY > 0 ? "down" : "up";
}

function arrowKeyToDirection(key: string): FlickDirection | null {
  if (key === "arrowup") return "up";
  if (key === "arrowright") return "right";
  if (key === "arrowdown") return "down";
  if (key === "arrowleft") return "left";
  return null;
}

function digitKeyToGyouIndex(key: string): number | null {
  if (key === "0") return FLICK_TABLE.length - 1;
  const digit = Number(key);
  if (!Number.isInteger(digit) || digit < 1 || digit > FLICK_TABLE.length - 1) return null;
  return digit - 1;
}

interface FlickKeyProps {
  readonly gyouIndex: number;
  readonly centerChar: string;
  readonly upChar: string | null;
  readonly rightChar: string | null;
  readonly downChar: string | null;
  readonly leftChar: string | null;
  readonly disabled: boolean;
  readonly onFlick: (gyouIndex: number, danIndex: number) => void;
}

/** 行(gyou)ボタン1つぶんのフリック入力UI。タップ=中央、ドラッグの向き=い/う/え/お段。 */
function FlickKey({
  gyouIndex,
  centerChar,
  upChar,
  rightChar,
  downChar,
  leftChar,
  disabled,
  onFlick,
}: FlickKeyProps) {
  const startPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (disabled) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      startPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    [disabled],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const start = startPointsRef.current.get(event.pointerId);
      startPointsRef.current.delete(event.pointerId);
      if (disabled || !start) return;
      const direction = directionFromDelta(event.clientX - start.x, event.clientY - start.y);
      onFlick(gyouIndex, directionToDanIndex(direction));
    },
    [disabled, gyouIndex, onFlick],
  );

  const handlePointerCancel = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    startPointsRef.current.delete(event.pointerId);
  }, []);

  return (
    <button
      type="button"
      className={styles.key}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      data-testid={`flick-rush-key-${gyouIndex}`}
    >
      <span className={styles.keyGrid}>
        <span className={styles.keyCell} />
        <span className={styles.keyCell}>{upChar}</span>
        <span className={styles.keyCell} />
        <span className={styles.keyCell}>{leftChar}</span>
        <span className={`${styles.keyCell} ${styles.keyCenter}`}>{centerChar}</span>
        <span className={styles.keyCell}>{rightChar}</span>
        <span className={styles.keyCell} />
        <span className={styles.keyCell}>{downChar}</span>
        <span className={styles.keyCell} />
      </span>
    </button>
  );
}

export function FlickRushGame() {
  const { ref: stageRef } = useElementSize<HTMLDivElement>();

  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [word, setWord] = useState("");
  const [cursorIndex, setCursorIndex] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [roundTimeRemaining, setRoundTimeRemaining] = useState(0);
  const [roundTimeTotal, setRoundTimeTotal] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const interactionRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<FlickRushWorld | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const lastRoundIdRef = useRef(0);
  const pendingDirectionRef = useRef<FlickDirection>("tap");

  const syncFromWorld = useCallback((world: FlickRushWorld) => {
    lastRoundIdRef.current = world.roundId;
    setLevel(world.level);
    setScore(world.score);
    setLives(world.lives);
    setWord(world.word);
    setCursorIndex(world.cursorIndex);
    setMissCount(world.missCount);
    setRoundTimeRemaining(world.roundTimeRemaining);
    setRoundTimeTotal(world.roundTimeTotal);
  }, []);

  const handleFlick = useCallback((gyouIndex: number, danIndex: number) => {
    const world = worldRef.current;
    if (!world || loopRef.current?.isPaused || world.isOver) return;
    world.inputFlick(gyouIndex, danIndex);
    lastRoundIdRef.current = world.roundId;
    setLevel(world.level);
    setScore(world.score);
    setLives(world.lives);
    setWord(world.word);
    setCursorIndex(world.cursorIndex);
    setMissCount(world.missCount);
    setRoundTimeRemaining(world.roundTimeRemaining);
    setRoundTimeTotal(world.roundTimeTotal);
    if (world.isOver) setIsOver(true);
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
    pendingDirectionRef.current = "tap";
    setIsOver(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, [syncFromWorld]);

  useEffect(() => {
    const stage = interactionRef.current;
    if (!stage) return;

    const world = new FlickRushWorld();
    worldRef.current = world;
    syncFromWorld(world);

    const loop = new GameLoop((deltaSeconds) => {
      world.step(deltaSeconds);
      setScore(world.score);
      setLives(world.lives);
      setRoundTimeRemaining(world.roundTimeRemaining);
      if (world.isOver) setIsOver(true);

      if (world.roundId !== lastRoundIdRef.current) {
        lastRoundIdRef.current = world.roundId;
        setLevel(world.level);
        setWord(world.word);
        setCursorIndex(world.cursorIndex);
        setMissCount(world.missCount);
        setRoundTimeTotal(world.roundTimeTotal);
      }
    }, 0.1);

    // このゲームはDOM上のボタン操作が主体のため、キーボードは素のwindowイベントで扱う
    // (lantern-cipher と同様。InputManagerのpointer captureはキャンバス前提のため使わない)。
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

      const direction = arrowKeyToDirection(key);
      if (direction !== null) {
        pendingDirectionRef.current = direction;
        return;
      }

      const gyouIndex = digitKeyToGyouIndex(key);
      if (gyouIndex !== null) {
        const danIndex = directionToDanIndex(pendingDirectionRef.current);
        pendingDirectionRef.current = "tap";
        handleFlick(gyouIndex, danIndex);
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
    // handleFlick/handleRestart/syncFromWorldはrefとstable setterのみに依存するため参照が
    // 変わらず、依存配列に含めてもworld/loopの構築は初回マウント時の1回だけに保たれる。
  }, [handleFlick, handleRestart, syncFromWorld]);

  const timeRatio = roundTimeTotal > 0 ? Math.max(0, roundTimeRemaining / roundTimeTotal) : 0;

  return (
    <GameShell
      title="Flick Rush"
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
        data-testid="flick-rush-stage"
      >
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="flick-rush-level">
            LEVEL {level}
          </span>
          <span className={styles.badge} data-testid="flick-rush-lives">
            ♥ {lives}
          </span>
          <span className={styles.badge} data-testid="flick-rush-misses">
            ミス {missCount}
          </span>
        </div>

        <div
          className={styles.timerTrack}
          data-testid="flick-rush-timer"
          data-ratio={timeRatio.toFixed(2)}
        >
          <div className={styles.timerFill} style={{ width: `${timeRatio * 100}%` }} />
        </div>

        <div className={styles.wordDisplay} data-testid="flick-rush-word">
          {Array.from(word).map((char, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 文字位置(index)自体が、この回では並び替え・削除が起きない固定長の単語における意味的なアイデンティティのため
              key={index}
              className={[
                styles.wordChar,
                index < cursorIndex ? styles.wordCharTyped : "",
                index === cursorIndex ? styles.wordCharCurrent : "",
              ]
                .filter(Boolean)
                .join(" ")}
              data-testid={`flick-rush-char-${index}`}
              data-typed={index < cursorIndex}
              data-current={index === cursorIndex}
            >
              {char}
            </span>
          ))}
        </div>

        <div className={styles.keypad}>
          {FLICK_TABLE.map((row, gyouIndex) => (
            <FlickKey
              key={row.label}
              gyouIndex={gyouIndex}
              centerChar={row.dan[0]}
              upChar={row.dan[1]}
              rightChar={row.dan[2]}
              downChar={row.dan[3]}
              leftChar={row.dan[4]}
              disabled={isPaused || isOver}
              onFlick={handleFlick}
            />
          ))}
        </div>

        <div className={styles.hint}>
          行ボタンをタップ(あ段)/上下左右へフリック(い/う/え/お段)してお題を打ち切ろう。打ち間違えると残り時間が減る。
          キーボード: 矢印キーで方向を予約して数字キー(1〜9,0)で確定 / Space: 一時停止 / R:
          リセット。
        </div>

        {isOver && (
          <div className={styles.gameOver} data-testid="flick-rush-gameover">
            <div className={styles.gameOverTitle}>タイムアップ…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="flick-rush-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
