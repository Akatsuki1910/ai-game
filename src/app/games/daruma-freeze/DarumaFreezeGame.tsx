"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import styles from "./DarumaFreezeGame.module.scss";
import { DarumaFreezeWorld, type Phase, START_LIVES } from "./engine/world";

const GROUND_COLOR = 0x343946;
const PLAYER_COLOR = 0x6ee7ff;
const PLAYER_CAUGHT_COLOR = 0xff6b6b;
const DARUMA_BODY_COLOR = 0xc1443a;
const DARUMA_FACE_COLOR = 0xf2e3c6;
const GOAL_FLAG_COLOR = 0x7cf5c4;

const LANE_Y_RATIO = 0.62;
const START_X_RATIO = 0.12;
const GOAL_X_RATIO = 0.82;
const PLAYER_RADIUS = 14;
const DARUMA_RADIUS = 30;
const CATCH_HIGHLIGHT_VELOCITY = 0.4;

const PHASE_LABEL: Record<Phase, string> = {
  green: "すすめ!",
  turning: "ふりむくぞ…",
  red: "ストップ!",
};

const POPUP_LIFETIME = 1.1;

interface FloatingPopup {
  text: Text;
  age: number;
}

export function DarumaFreezeGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(START_LIVES);
  const [round, setRound] = useState(1);
  const [progressPercent, setProgressPercent] = useState(0);
  const [phase, setPhase] = useState<Phase>("green");
  const [isHolding, setIsHolding] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<DarumaFreezeWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    setIsOver(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleRunStart = useCallback(() => {
    if (loopRef.current?.isPaused) return;
    worldRef.current?.startRunning();
  }, []);

  const handleRunStop = useCallback(() => {
    worldRef.current?.stopRunning();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new DarumaFreezeWorld();
    worldRef.current = world;

    const groundGraphics = new Graphics();
    const darumaGraphics = new Graphics();
    const playerGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingPopups: FloatingPopup[] = [];

    const addPopup = (label: string, color: number, x: number, y: number): void => {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 18, fontWeight: "800" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(x, y);
      popupContainer.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    world.onCaught = () => {
      const { width, height } = sizeRef.current;
      const startX = width * START_X_RATIO;
      const laneY = height * LANE_Y_RATIO;
      addPopup("見つかった!", PLAYER_CAUGHT_COLOR, startX, laneY - 40);
    };
    world.onRoundCleared = (event) => {
      const { width, height } = sizeRef.current;
      const goalX = width * GOAL_X_RATIO;
      const laneY = height * LANE_Y_RATIO;
      addPopup(`ラウンド${event.round - 1}クリア!`, GOAL_FLAG_COLOR, goalX, laneY - 70);
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0b0c10,
        backgroundAlpha: 1,
        antialias: true,
        preference: "webgl",
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
      });

      if (disposed) {
        app.destroy(true, { children: true });
        return;
      }

      host.appendChild(app.canvas);
      app.stage.addChild(groundGraphics, darumaGraphics, playerGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setLives(world.lives);
        setRound(world.round);
        setProgressPercent(Math.round(world.progressRatio * 100));
        setPhase(world.phase);
        setIsHolding(world.isHolding);
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          const laneY = height * LANE_Y_RATIO;
          const startX = width * START_X_RATIO;
          const goalX = width * GOAL_X_RATIO;
          const playerX = startX + world.progressRatio * (goalX - startX);
          // 信号待ちで何も動いていなくても「止まった絵」に見えないよう、常にわずかな
          // 呼吸(だるま)・足踏み(プレイヤー)のアイドルモーションを加える。
          const darumaBreath = Math.sin(elapsedSeconds * 1.3) * 1.5;
          const playerBob = Math.abs(Math.sin(elapsedSeconds * 3)) * 3;

          groundGraphics.clear();
          groundGraphics
            .moveTo(startX - 20, laneY)
            .lineTo(goalX + 40, laneY)
            .stroke({ width: 4, color: GROUND_COLOR, alpha: 0.9 });
          groundGraphics.circle(startX, laneY, 6).fill({ color: GROUND_COLOR, alpha: 0.9 });
          groundGraphics
            .moveTo(goalX, laneY)
            .lineTo(goalX, laneY - 44)
            .lineTo(goalX + 20, laneY - 34)
            .lineTo(goalX, laneY - 24)
            .fill({ color: GOAL_FLAG_COLOR, alpha: 0.9 });

          const darumaRadius = DARUMA_RADIUS + darumaBreath;
          darumaGraphics.clear();
          darumaGraphics
            .circle(goalX, laneY - DARUMA_RADIUS, darumaRadius)
            .fill({ color: DARUMA_BODY_COLOR, alpha: 0.95 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.3 });
          if (world.phase !== "green") {
            const eyeRadius = world.phase === "red" ? 4 : 2;
            const faceAlpha = world.phase === "red" ? 1 : 0.5;
            darumaGraphics
              .circle(goalX - 10, laneY - DARUMA_RADIUS - 4, eyeRadius)
              .fill({ color: DARUMA_FACE_COLOR, alpha: faceAlpha })
              .circle(goalX + 10, laneY - DARUMA_RADIUS - 4, eyeRadius)
              .fill({ color: DARUMA_FACE_COLOR, alpha: faceAlpha });
            if (world.phase === "red") {
              darumaGraphics
                .moveTo(goalX - 10, laneY - DARUMA_RADIUS + 10)
                .lineTo(goalX + 10, laneY - DARUMA_RADIUS + 10)
                .stroke({ width: 3, color: DARUMA_FACE_COLOR, alpha: 0.9 });
            }
          }

          const isCaughtLooking =
            world.phase === "red" && world.velocity > CATCH_HIGHLIGHT_VELOCITY;
          playerGraphics.clear();
          playerGraphics
            .circle(playerX, laneY - PLAYER_RADIUS - playerBob, PLAYER_RADIUS)
            .fill({ color: isCaughtLooking ? PLAYER_CAUGHT_COLOR : PLAYER_COLOR, alpha: 0.95 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.5 });

          for (let i = floatingPopups.length - 1; i >= 0; i--) {
            const entry = floatingPopups[i];
            entry.age += deltaSeconds;
            entry.text.position.y -= deltaSeconds * 26;
            entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
            if (entry.age >= POPUP_LIFETIME) {
              popupContainer.removeChild(entry.text);
              entry.text.destroy();
              floatingPopups.splice(i, 1);
            }
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: () => {
          handleRunStart();
        },
        onPointerUp: () => {
          handleRunStop();
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            world.reset();
            setIsOver(false);
            return;
          }
          if (key === "enter") {
            handleRunStart();
          }
        },
        onKeyUp: (key) => {
          if (key === "enter") {
            handleRunStop();
          }
        },
      });

      loopRef.current = loop;
      loop.start();
    })();

    return () => {
      disposed = true;
      loopRef.current?.stop();
      loopRef.current = null;
      inputRef.current?.dispose();
      inputRef.current = null;
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
    };
  }, [handleRunStart, handleRunStop]);

  useEffect(() => {
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Daruma Freeze"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="daruma-freeze-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="daruma-freeze-canvas" />
        <div className={styles.phaseBanner} data-testid="daruma-freeze-phase" data-phase={phase}>
          {PHASE_LABEL[phase]}
        </div>
        <div className={styles.hud}>
          <span className={styles.livesLabel} data-testid="daruma-freeze-lives">
            {"❤️".repeat(Math.max(0, lives))}
          </span>
          <span className={styles.round} data-testid="daruma-freeze-round">
            ROUND {round}
          </span>
          <span
            className={styles.progress}
            data-testid="daruma-freeze-progress"
            data-progress-percent={progressPercent}
          >
            {progressPercent}%
          </span>
        </div>
        <div
          className={styles.runHint}
          data-testid="daruma-freeze-run-hint"
          data-is-holding={isHolding ? "true" : "false"}
        >
          {isHolding ? "走っている!" : "長押しで走る"}
        </div>
        <div className={styles.hint}>
          だるまが背を向けている「すすめ!」の間だけ長押しで前進。振り向く前兆「ふりむくぞ…」が見えたら手を離して止まろう。正面を向く「ストップ!」の間に動いていると見つかってライフが減り振り出しに戻る。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="daruma-freeze-gameover">
            <div className={styles.gameOverTitle}>見つかってしまった…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="daruma-freeze-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
