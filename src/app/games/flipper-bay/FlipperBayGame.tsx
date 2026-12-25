"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { FlipperBayWorld, START_BALLS } from "./engine/world";
import styles from "./FlipperBayGame.module.scss";

interface FloatingScore {
  text: Text;
  age: number;
}

const POPUP_LIFETIME = 0.8;
const BALL_COLOR = 0xffffff;
const FLIPPER_COLOR = 0x6ee7ff;
const BUMPER_COLOR = 0x7cf5c4;
const BUMPER_HIT_COLOR = 0xffd76b;
const DIVIDER_COLOR = 0x3a3148;

export function FlipperBayGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [ballsRemaining, setBallsRemaining] = useState(START_BALLS);
  const [multiplier, setMultiplier] = useState(1);
  const [plungerCharge, setPlungerCharge] = useState(0);
  const [isBallWaiting, setIsBallWaiting] = useState(true);
  const [isLeftActive, setIsLeftActive] = useState(false);
  const [isRightActive, setIsRightActive] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<FlipperBayWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const isChargingPlungerRef = useRef(false);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    isChargingPlungerRef.current = false;
    setIsOver(false);
    setIsLeftActive(false);
    setIsRightActive(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleLeftFlipperDown = useCallback(() => {
    worldRef.current?.setFlipperActive("left", true);
    setIsLeftActive(true);
  }, []);
  const handleLeftFlipperUp = useCallback(() => {
    worldRef.current?.setFlipperActive("left", false);
    setIsLeftActive(false);
  }, []);
  const handleRightFlipperDown = useCallback(() => {
    worldRef.current?.setFlipperActive("right", true);
    setIsRightActive(true);
  }, []);
  const handleRightFlipperUp = useCallback(() => {
    worldRef.current?.setFlipperActive("right", false);
    setIsRightActive(false);
  }, []);
  const handlePlungerDown = useCallback(() => {
    isChargingPlungerRef.current = true;
  }, []);
  const handlePlungerUp = useCallback(() => {
    isChargingPlungerRef.current = false;
    worldRef.current?.releasePlunger();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new FlipperBayWorld(1, 1);
    worldRef.current = world;

    const tableGraphics = new Graphics();
    const flipperGraphics = new Graphics();
    const bumperGraphics = new Graphics();
    const ballGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingScores: FloatingScore[] = [];

    world.onBumperHit = ({ points, bumper }) => {
      const text = new Text({
        text: `+${points}`,
        style: { fill: BUMPER_HIT_COLOR, fontSize: 18, fontWeight: "700" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(bumper.x, bumper.y - bumper.radius);
      popupContainer.addChild(text);
      floatingScores.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0a0612,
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
      app.stage.addChild(
        tableGraphics,
        bumperGraphics,
        flipperGraphics,
        ballGraphics,
        popupContainer,
      );
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        if (isChargingPlungerRef.current) world.chargePlunger(deltaSeconds);
        world.step(deltaSeconds);

        setScore(world.score);
        setBallsRemaining(world.ballsRemaining);
        setMultiplier(world.multiplier);
        setPlungerCharge(world.plungerCharge);
        setIsBallWaiting(world.isBallWaiting);
        if (world.isOver) setIsOver(true);

        tableGraphics.clear();
        tableGraphics.rect(0, 0, world.width, world.height).fill({ color: 0x120a1d });
        const laneX = world.width * 0.86;
        tableGraphics
          .moveTo(laneX, world.height * 0.12)
          .lineTo(laneX, world.height * 0.84)
          .stroke({ width: 3, color: DIVIDER_COLOR });

        bumperGraphics.clear();
        for (const bumper of world.bumpers) {
          const isHot = bumper.flashTimer > 0;
          bumperGraphics
            .circle(bumper.x, bumper.y, bumper.radius)
            .fill({ color: isHot ? BUMPER_HIT_COLOR : BUMPER_COLOR, alpha: isHot ? 1 : 0.85 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
        }

        flipperGraphics.clear();
        for (const flipper of world.flippers) {
          const tipX = flipper.pivotX + flipper.length * Math.cos(flipper.angle);
          const tipY = flipper.pivotY + flipper.length * Math.sin(flipper.angle);
          flipperGraphics
            .moveTo(flipper.pivotX, flipper.pivotY)
            .lineTo(tipX, tipY)
            .stroke({ width: 10, color: FLIPPER_COLOR, cap: "round" });
        }

        // 発射待ちでボールが静止している間も画面が動いて見えるよう、常時わずかに明滅させる。
        const idlePulse = 1 + Math.sin(elapsedSeconds * 6) * 0.12;
        ballGraphics.clear();
        ballGraphics
          .circle(world.ball.x, world.ball.y, world.ball.radius * idlePulse)
          .fill({ color: BALL_COLOR });

        for (let i = floatingScores.length - 1; i >= 0; i--) {
          const entry = floatingScores[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 26;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            popupContainer.removeChild(entry.text);
            entry.text.destroy();
            floatingScores.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onKeyDown: (key) => {
          if (key === "arrowleft" || key === "a") {
            world.setFlipperActive("left", true);
            setIsLeftActive(true);
          } else if (key === "arrowright" || key === "d") {
            world.setFlipperActive("right", true);
            setIsRightActive(true);
          } else if (key === "arrowup" || key === "w") {
            isChargingPlungerRef.current = true;
          } else if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            isChargingPlungerRef.current = false;
            setIsOver(false);
            setIsLeftActive(false);
            setIsRightActive(false);
            if (loop.isPaused) {
              loop.resume();
              setIsPaused(false);
            }
          }
        },
        onKeyUp: (key) => {
          if (key === "arrowleft" || key === "a") {
            world.setFlipperActive("left", false);
            setIsLeftActive(false);
          } else if (key === "arrowright" || key === "d") {
            world.setFlipperActive("right", false);
            setIsRightActive(false);
          } else if (key === "arrowup" || key === "w") {
            isChargingPlungerRef.current = false;
            world.releasePlunger();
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
  }, []);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    worldRef.current?.resize(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Flipper Bay"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="flipper-bay-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="flipper-bay-canvas" />
        <div className={styles.hud}>
          <span className={styles.hudRow} data-testid="flipper-bay-balls">
            🔴 {ballsRemaining}
          </span>
          <span
            className={`${styles.hudRow} ${multiplier > 1 ? styles.multiplierHot : ""}`}
            data-testid="flipper-bay-multiplier"
          >
            x{multiplier.toFixed(1)}
          </span>
        </div>
        <div className={styles.hint}>
          L/Rボタン長押しでフリッパー操作。PLUNGERボタンを長押しでため、離すと発射。バンパーに当て続けて倍率を伸ばそう。ドレインに落とすとボールを失う。
        </div>
        <div className={styles.controls}>
          <button
            type="button"
            className={`${styles.flipperButton} ${styles.flipperLeft}`}
            data-testid="flipper-bay-left-flipper"
            data-active={isLeftActive}
            onPointerDown={handleLeftFlipperDown}
            onPointerUp={handleLeftFlipperUp}
            onPointerLeave={handleLeftFlipperUp}
            onPointerCancel={handleLeftFlipperUp}
          >
            L
          </button>
          <button
            type="button"
            className={styles.plungerButton}
            data-testid="flipper-bay-plunger"
            disabled={!isBallWaiting}
            onPointerDown={handlePlungerDown}
            onPointerUp={handlePlungerUp}
            onPointerLeave={handlePlungerUp}
            onPointerCancel={handlePlungerUp}
          >
            <span
              className={styles.plungerFill}
              style={{ transform: `scaleY(${plungerCharge})` }}
            />
            <span className={styles.plungerLabel}>{isBallWaiting ? "PLUNGER" : "飛行中"}</span>
          </button>
          <button
            type="button"
            className={`${styles.flipperButton} ${styles.flipperRight}`}
            data-testid="flipper-bay-right-flipper"
            data-active={isRightActive}
            onPointerDown={handleRightFlipperDown}
            onPointerUp={handleRightFlipperUp}
            onPointerLeave={handleRightFlipperUp}
            onPointerCancel={handleRightFlipperUp}
          >
            R
          </button>
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="flipper-bay-gameover">
            <div className={styles.gameOverTitle}>GAME OVER</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="flipper-bay-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
