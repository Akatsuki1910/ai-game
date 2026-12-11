"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import styles from "./BuzzerBeaterGame.module.scss";
import { BuzzerBeaterWorld } from "./engine/world";

interface FloatingText {
  text: Text;
  age: number;
}

const POPUP_LIFETIME = 1.1;
const MIN_LAUNCH_DRAG = 14;
const KEY_ROTATE_SPEED = 1.6; // rad/秒
const KEY_POWER_SPEED = 1.1; // /秒
const DEFAULT_AIM_ANGLE = (-55 * Math.PI) / 180;
const DEFAULT_AIM_POWER = 0.55;
const ANGLE_MIN = (-82 * Math.PI) / 180;
const ANGLE_MAX = (-20 * Math.PI) / 180;
const MIN_POWER = 0.08;

export function BuzzerBeaterGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const worldRef = useRef<BuzzerBeaterWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [shotNumber, setShotNumber] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new BuzzerBeaterWorld(1, 1);
    worldRef.current = world;

    const floorGraphics = new Graphics();
    const poleGraphics = new Graphics();
    const boardGraphics = new Graphics();
    const rimGraphics = new Graphics();
    const trailGraphics = new Graphics();
    const playerGraphics = new Graphics();
    const ballGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingTexts: FloatingText[] = [];

    // ポインター照準とキーボード照準は同じ aimAngle/aimPower を共有し、
    // 「今の狙い」を単一の状態として選手の見た目と発射の両方に使う。
    let aimAngle = DEFAULT_AIM_ANGLE;
    let aimPower = DEFAULT_AIM_POWER;
    let pointerAimId: number | null = null;
    let pointerAnchor = { x: 0, y: 0 };

    world.onShotResolved = (resolution) => {
      const label = resolution.result
        ? resolution.combo > 0
          ? `${resolution.result === "swish" ? "SWISH!" : "BANK SHOT!"} +${resolution.points} COMBO x${resolution.combo + 1}`
          : `${resolution.result === "swish" ? "SWISH!" : "BANK SHOT!"} +${resolution.points}`
        : "MISS";
      const text = new Text({
        text: label,
        style: {
          fill: resolution.result ? 0xffe066 : 0xff6b6b,
          fontSize: 18,
          fontWeight: "700",
        },
      });
      text.anchor.set(0.5, 1);
      text.position.set(resolution.at.x, resolution.at.y);
      popupContainer.addChild(text);
      floatingTexts.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x1a1410,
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
        floorGraphics,
        poleGraphics,
        boardGraphics,
        rimGraphics,
        trailGraphics,
        playerGraphics,
        ballGraphics,
        popupContainer,
      );
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const computeAimVelocity = () => {
        const speed = world.minSpeed + aimPower * (world.maxSpeed - world.minSpeed);
        return { vx: Math.cos(aimAngle) * speed, vy: Math.sin(aimAngle) * speed };
      };

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);
        setScore(Math.floor(world.score));
        setLives(world.lives);
        setCombo(world.combo);
        setShotNumber(world.round + 1);
        if (world.isOver) setIsOver(true);

        if (world.ready && pointerAimId === null) {
          if (input.isKeyDown("arrowleft") || input.isKeyDown("a")) {
            aimAngle -= KEY_ROTATE_SPEED * deltaSeconds;
          }
          if (input.isKeyDown("arrowright") || input.isKeyDown("d")) {
            aimAngle += KEY_ROTATE_SPEED * deltaSeconds;
          }
          if (input.isKeyDown("arrowup") || input.isKeyDown("w")) {
            aimPower = Math.min(1, aimPower + KEY_POWER_SPEED * deltaSeconds);
          }
          if (input.isKeyDown("arrowdown") || input.isKeyDown("s")) {
            aimPower = Math.max(MIN_POWER, aimPower - KEY_POWER_SPEED * deltaSeconds);
          }
          aimAngle = Math.min(ANGLE_MAX, Math.max(ANGLE_MIN, aimAngle));
        }

        const minDim = Math.min(world.width, world.height) || 1;

        // 床と壁(静止した背景だが他のGraphicsと同じ描画サイクルに合わせて毎フレーム描く)
        floorGraphics.clear();
        floorGraphics.rect(0, 0, world.width, world.groundY).fill({ color: 0x241a14 });
        floorGraphics
          .rect(0, world.groundY, world.width, world.height - world.groundY)
          .fill({ color: 0x8a5a33 });
        for (let i = 0; i < 6; i++) {
          const lineX = world.width * (0.05 + i * 0.17);
          floorGraphics
            .moveTo(lineX, world.groundY)
            .lineTo(lineX, world.height)
            .stroke({ width: 1, color: 0x6f4525, alpha: 0.5 });
        }

        // バックボードの支柱
        poleGraphics.clear();
        poleGraphics
          .moveTo(world.hoop.boardX + minDim * 0.015, world.hoop.rimY)
          .lineTo(world.hoop.boardX + minDim * 0.015, world.groundY)
          .stroke({ width: 6, color: 0x4a4a52 });

        // バックボード(当たると反射するバンクショット用の板)
        boardGraphics.clear();
        boardGraphics
          .rect(
            world.hoop.boardX - 3,
            world.hoop.boardTopY,
            6,
            world.hoop.rimY - world.hoop.boardTopY,
          )
          .fill({ color: 0xf2f3f5, alpha: 0.9 });

        // リング(ゴールの帯)とネット
        rimGraphics.clear();
        const rimLeft = world.hoop.x - world.hoop.rimHalfWidth;
        const rimRight = world.hoop.x + world.hoop.rimHalfWidth;
        rimGraphics
          .moveTo(rimLeft, world.hoop.rimY)
          .lineTo(rimRight, world.hoop.rimY)
          .stroke({ width: 4, color: 0xff7a33 });
        rimGraphics.circle(rimLeft, world.hoop.rimY, 3).fill({ color: 0xff7a33 });
        rimGraphics.circle(rimRight, world.hoop.rimY, 3).fill({ color: 0xff7a33 });
        const netDepth = minDim * 0.045;
        for (let i = 1; i < 5; i++) {
          const fx = rimLeft + ((rimRight - rimLeft) * i) / 5;
          rimGraphics
            .moveTo(fx, world.hoop.rimY)
            .lineTo(world.hoop.x + (fx - world.hoop.x) * 0.4, world.hoop.rimY + netDepth)
            .stroke({ width: 1, color: 0xe8e8ec, alpha: 0.6 });
        }

        // 選手(アンカー)と、狙い中のボール(ドラッグ量/キー入力ぶん後ろに引かれる)
        playerGraphics.clear();
        playerGraphics
          .circle(world.anchorX, world.anchorY - minDim * 0.035, minDim * 0.02)
          .fill({ color: 0xcfd3da });
        playerGraphics
          .moveTo(world.anchorX, world.anchorY - minDim * 0.015)
          .lineTo(world.anchorX, world.groundY)
          .stroke({ width: 4, color: 0xcfd3da });
        if (world.ready) {
          const forward = { x: Math.cos(aimAngle), y: Math.sin(aimAngle) };
          const drawLength = minDim * (0.04 + aimPower * 0.12);
          const tailX = world.anchorX - forward.x * drawLength;
          const tailY = world.anchorY - forward.y * drawLength;
          playerGraphics
            .moveTo(world.anchorX, world.anchorY)
            .lineTo(tailX, tailY)
            .stroke({ width: 2, color: 0xffd34d, alpha: 0.85 });
        }

        // 飛行中のボールと軌跡
        trailGraphics.clear();
        ballGraphics.clear();
        if (world.ball) {
          const ball = world.ball;
          const trail = ball.trail;
          for (let i = 1; i < trail.length; i++) {
            const alpha = i / trail.length;
            trailGraphics
              .moveTo(trail[i - 1].x, trail[i - 1].y)
              .lineTo(trail[i].x, trail[i].y)
              .stroke({ width: 2, color: 0xff8c3c, alpha: alpha * 0.5 });
          }
          ballGraphics.circle(ball.x, ball.y, minDim * 0.018).fill({ color: 0xff8c3c });
          ballGraphics
            .circle(ball.x, ball.y, minDim * 0.018)
            .stroke({ width: 1.5, color: 0x2b1a0c, alpha: 0.6 });
        } else {
          // 待機中のドリブルのような上下の揺れ。画面が止まった絵に見えないようにする演出。
          const dribbleY =
            world.anchorY + Math.abs(Math.sin(elapsedSeconds * 3.2)) * minDim * 0.025;
          ballGraphics.circle(world.anchorX, dribbleY, minDim * 0.018).fill({ color: 0xff8c3c });
        }

        for (let i = floatingTexts.length - 1; i >= 0; i--) {
          const entry = floatingTexts[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 26;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            popupContainer.removeChild(entry.text);
            entry.text.destroy();
            floatingTexts.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          if (loop.isPaused || !world.ready || pointerAimId !== null) return;
          pointerAimId = pointer.id;
          pointerAnchor = { x: pointer.x, y: pointer.y };
        },
        onPointerMove: (pointer) => {
          if (pointer.id !== pointerAimId) return;
          const dx = pointer.x - pointerAnchor.x;
          const dy = pointer.y - pointerAnchor.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 2) return;
          const rawAngle = Math.atan2(-dy, -dx);
          aimAngle = Math.min(ANGLE_MAX, Math.max(ANGLE_MIN, rawAngle));
          aimPower = Math.min(1, dist / world.maxDrag);
        },
        onPointerUp: (pointer) => {
          if (pointer.id !== pointerAimId) return;
          pointerAimId = null;
          if (loop.isPaused) return;
          const dist = Math.hypot(pointer.x - pointerAnchor.x, pointer.y - pointerAnchor.y);
          if (dist < MIN_LAUNCH_DRAG) return;
          const { vx, vy } = computeAimVelocity();
          world.fire(vx, vy);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "enter") {
            if (!loop.isPaused && world.ready) {
              const { vx, vy } = computeAimVelocity();
              world.fire(vx, vy);
            }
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

  const handleTogglePause = () => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  };

  const handleRestart = () => {
    worldRef.current?.reset();
    setIsOver(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  };

  return (
    <GameShell
      title="Buzzer Beater"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner}>
        <div ref={canvasHostRef} className={styles.canvasHost} />
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="buzzer-beater-lives">
            {"♥".repeat(Math.max(0, lives))}
          </span>
          <span className={styles.badge} data-testid="buzzer-beater-combo">
            COMBO x{combo}
          </span>
          <span className={styles.badge} data-testid="buzzer-beater-shot">
            {shotNumber}本目
          </span>
        </div>
        <div className={styles.hint}>
          ドラッグして引っ張り、離すと逆方向へシュート(矢印キー/WASDで角度・パワー調整 +
          Enterでも可)。バックボードに当ててから沈めるとバンクショット、ノータッチで決めるとスウィッシュ。外すとライフが減り、決めるほどリングは遠く狭くなる。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="buzzer-beater-game-over">
            <div className={styles.gameOverTitle}>タイムアップ</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="buzzer-beater-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
