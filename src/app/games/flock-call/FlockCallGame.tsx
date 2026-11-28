"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { FlockCallWorld, INITIAL_BIRD_COUNT } from "./engine/world";
import styles from "./FlockCallGame.module.scss";

const CALL_KEY_SPEED = 420; // px/秒。キーボードで呼び声を動かす速さ
const BIRD_SIZE = 7;
const HAWK_SIZE = 16;

function triangleHeading(vx: number, vy: number): number {
  if (vx === 0 && vy === 0) return 0;
  return Math.atan2(vy, vx);
}

function drawChevron(
  graphics: Graphics,
  x: number,
  y: number,
  heading: number,
  size: number,
  color: number,
  alpha: number,
): void {
  const noseX = x + Math.cos(heading) * size;
  const noseY = y + Math.sin(heading) * size;
  const leftX = x + Math.cos(heading + 2.5) * size * 0.65;
  const leftY = y + Math.sin(heading + 2.5) * size * 0.65;
  const rightX = x + Math.cos(heading - 2.5) * size * 0.65;
  const rightY = y + Math.sin(heading - 2.5) * size * 0.65;
  graphics
    .moveTo(noseX, noseY)
    .lineTo(leftX, leftY)
    .lineTo(rightX, rightY)
    .closePath()
    .fill({ color, alpha });
}

export function FlockCallGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [remaining, setRemaining] = useState(INITIAL_BIRD_COUNT);
  const [isHawkActive, setIsHawkActive] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<FlockCallWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);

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

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new FlockCallWorld(1, 1);
    worldRef.current = world;

    const gateGraphics = new Graphics();
    const birdGraphics = new Graphics();
    const hawkGraphics = new Graphics();
    const callGraphics = new Graphics();

    let callPointerId: number | null = null;
    let isPointerDown = false;
    let pointerX = 0;
    let pointerY = 0;

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x070a12,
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
      app.stage.addChild(gateGraphics, birdGraphics, hawkGraphics, callGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        let callDrivenByPointer = false;
        if (isPointerDown) {
          world.setCallPoint(pointerX, pointerY);
          callDrivenByPointer = true;
        }

        if (!callDrivenByPointer) {
          let kx = 0;
          let ky = 0;
          if (input.isKeyDown("arrowleft") || input.isKeyDown("a")) kx -= 1;
          if (input.isKeyDown("arrowright") || input.isKeyDown("d")) kx += 1;
          if (input.isKeyDown("arrowup") || input.isKeyDown("w")) ky -= 1;
          if (input.isKeyDown("arrowdown") || input.isKeyDown("s")) ky += 1;
          if (kx !== 0 || ky !== 0) {
            const length = Math.hypot(kx, ky) || 1;
            world.moveCallPointBy(
              (kx / length) * CALL_KEY_SPEED * deltaSeconds,
              (ky / length) * CALL_KEY_SPEED * deltaSeconds,
            );
          }
        }

        world.step(deltaSeconds);
        setScore(world.score);
        setRemaining(world.birds.length);
        setIsHawkActive(world.hawk.isActive);
        if (world.isOver) setIsOver(true);

        const { gate } = world;
        gateGraphics.clear();
        gateGraphics
          .rect(gate.x - 4, 0, 8, Math.max(0, gate.gapCenterY - gate.gapHalfHeight))
          .fill({ color: 0x6ee7ff, alpha: 0.55 });
        gateGraphics
          .rect(
            gate.x - 4,
            gate.gapCenterY + gate.gapHalfHeight,
            8,
            Math.max(0, world.height - (gate.gapCenterY + gate.gapHalfHeight)),
          )
          .fill({ color: 0x6ee7ff, alpha: 0.55 });
        gateGraphics
          .rect(gate.x - 24, gate.gapCenterY - gate.gapHalfHeight, 48, gate.gapHalfHeight * 2)
          .fill({ color: 0x7cf5c4, alpha: 0.12 });

        birdGraphics.clear();
        for (const bird of world.birds) {
          drawChevron(
            birdGraphics,
            bird.x,
            bird.y,
            triangleHeading(bird.vx, bird.vy),
            BIRD_SIZE,
            0xf5f3ff,
            0.92,
          );
        }

        hawkGraphics.clear();
        if (world.hawk.isActive) {
          drawChevron(
            hawkGraphics,
            world.hawk.x,
            world.hawk.y,
            triangleHeading(world.hawk.vx, world.hawk.vy),
            HAWK_SIZE,
            0xff6b6b,
            0.95,
          );
        }

        const pulse = 0.5 + Math.sin(performance.now() / 220) * 0.3;
        callGraphics.clear();
        callGraphics
          .circle(world.callPoint.x, world.callPoint.y, 14 + pulse * 6)
          .stroke({ width: 2, color: 0xffe066, alpha: 0.6 + pulse * 0.3 });
        callGraphics
          .circle(world.callPoint.x, world.callPoint.y, 3)
          .fill({ color: 0xffe066, alpha: 0.9 });
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          if (callPointerId !== null) return;
          callPointerId = pointer.id;
          isPointerDown = true;
          pointerX = pointer.x;
          pointerY = pointer.y;
        },
        onPointerMove: (pointer) => {
          if (pointer.id !== callPointerId) return;
          pointerX = pointer.x;
          pointerY = pointer.y;
        },
        onPointerUp: (pointer) => {
          if (pointer.id !== callPointerId) return;
          callPointerId = null;
          isPointerDown = false;
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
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
      title="Flock Call"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="flock-call-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="flock-call-canvas" />
        <div className={styles.hud}>
          <span className={styles.remaining} data-testid="flock-call-remaining">
            群れ {remaining}/{INITIAL_BIRD_COUNT}
          </span>
          {isHawkActive && (
            <span className={styles.hawkWarning} data-testid="flock-call-hawk-warning">
              ⚠ 鷹接近
            </span>
          )}
        </div>
        <div className={styles.hint}>
          ドラッグ/長押しで「呼び声」を動かし、群れをゲートの隙間へ誘導しよう。鷹が来たら離れて散らせ。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="flock-call-gameover">
            <div className={styles.gameOverTitle}>群れを見失った</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="flock-call-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
