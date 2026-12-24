"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { SuminagashiWorld, shortestAngleDelta } from "./engine/world";
import styles from "./SuminagashiDriftGame.module.scss";

const RING_COLORS = [0x6ee7ff, 0xd4576b, 0xd9a441, 0x7cf5c4, 0xb57edc, 0xe8955f, 0x6fcad4] as const;
const KEY_ROTATE_SPEED = 2.4; // rad/秒。矢印キー長押しでリングを回す速さ。
const POPUP_LIFETIME = 0.9;
const RAD_TO_DEG = 180 / Math.PI;

interface FloatingFeedback {
  text: Text;
  age: number;
}

interface RingDrag {
  ringIndex: number;
  lastAngle: number;
}

/** 誤差表示用に、符号付きの度数文字列(例: "+18°")へ整形する。 */
function formatSignedDegrees(radians: number): string {
  const degrees = Math.round(radians * RAD_TO_DEG);
  return degrees > 0 ? `+${degrees}°` : `${degrees}°`;
}

/** stamp ボタン / Enter キーの両方から呼ばれる、判定とUI状態の同期をまとめた処理。 */
function performStamp(
  world: SuminagashiWorld,
  setScore: (value: number) => void,
  setInk: (value: number) => void,
  setIsOver: (value: boolean) => void,
): void {
  world.attemptStamp();
  setScore(world.patternsCompleted);
  setInk(world.ink);
  if (world.isGameOver) setIsOver(true);
}

export function SuminagashiDriftGame() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [score, setScore] = useState(0);
  const [ink, setInk] = useState(100);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [ringErrorsText, setRingErrorsText] = useState("");
  const [isReady, setIsReady] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<SuminagashiWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    world.reset();
    setScore(world.patternsCompleted);
    setInk(world.ink);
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
    const world = new SuminagashiWorld();
    worldRef.current = world;

    const ringsGraphics = new Graphics();
    const centerGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingFeedbacks: FloatingFeedback[] = [];
    const draggingByPointer = new Map<number, RingDrag>();
    let selectedRingIndex = 0;
    const layout = { centerX: 0, centerY: 0, maxRadius: 0, innerRadius: 0, ringGap: 0 };

    const recomputeLayout = (width: number, height: number): void => {
      layout.centerX = width / 2;
      layout.centerY = height / 2;
      layout.maxRadius = (Math.min(width, height) / 2) * 0.82;
      layout.innerRadius = layout.maxRadius * 0.18;
      const ringCount = Math.max(1, world.rings.length);
      layout.ringGap = (layout.maxRadius - layout.innerRadius) / ringCount;
    };

    const ringRadius = (ringIndex: number): number =>
      layout.innerRadius + layout.ringGap * (ringIndex + 0.5);

    world.onPatternCompleted = () => {
      spawnFeedback("できた!", 0xffe066);
    };
    world.onStampMissed = () => {
      spawnFeedback("滲んだ…", 0xff6b6b);
    };

    function spawnFeedback(label: string, color: number): void {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 22, fontWeight: "700" },
      });
      text.anchor.set(0.5, 0.5);
      text.position.set(layout.centerX, layout.centerY);
      popupContainer.addChild(text);
      floatingFeedbacks.push({ text, age: 0 });
    }

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x05060a,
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
      app.stage.addChild(ringsGraphics, centerGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);
        setScore(world.patternsCompleted);
        setInk(world.ink);
        if (world.isGameOver) setIsOver(true);
        setRingErrorsText(
          world.rings
            .map((_ring, index) => formatSignedDegrees(world.ringSignedError(index)))
            .join(" "),
        );
        setIsReady(world.maxError <= world.tolerance);

        recomputeLayout(app.screen.width, app.screen.height);
        selectedRingIndex = Math.min(selectedRingIndex, world.rings.length - 1);

        let rotateDirection = 0;
        if (input.isKeyDown("arrowleft") || input.isKeyDown("a")) rotateDirection -= 1;
        if (input.isKeyDown("arrowright") || input.isKeyDown("d")) rotateDirection += 1;
        if (rotateDirection !== 0) {
          world.twistRing(selectedRingIndex, rotateDirection * KEY_ROTATE_SPEED * deltaSeconds);
        }

        ringsGraphics.clear();
        world.rings.forEach((ring, index) => {
          const color = RING_COLORS[index % RING_COLORS.length];
          const radius = ringRadius(index);
          const isSelected = index === selectedRingIndex;
          const bandWidth = Math.max(6, layout.ringGap * 0.5);

          // リングの軌道(帯)
          ringsGraphics
            .circle(layout.centerX, layout.centerY, radius)
            .stroke({ width: bandWidth, color, alpha: isSelected ? 0.3 : 0.18 });

          // 許容範囲(目標角度 ± tolerance)の帯
          ringsGraphics
            .arc(
              layout.centerX,
              layout.centerY,
              radius,
              ring.targetAngle - world.tolerance,
              ring.targetAngle + world.tolerance,
            )
            .stroke({ width: bandWidth * 0.75, color: 0xffffff, alpha: 0.22 });

          // 目標角度のマーカー
          const targetX = layout.centerX + Math.cos(ring.targetAngle) * radius;
          const targetY = layout.centerY + Math.sin(ring.targetAngle) * radius;
          ringsGraphics
            .circle(targetX, targetY, bandWidth * 0.28)
            .stroke({ width: 2, color: 0xffffff, alpha: 0.85 });

          // 現在角度(つまんでいるインクの先端)
          ringsGraphics
            .arc(layout.centerX, layout.centerY, radius, ring.angle - 0.06, ring.angle + 0.06)
            .stroke({ width: bandWidth, color, alpha: 1 });
          const currentX = layout.centerX + Math.cos(ring.angle) * radius;
          const currentY = layout.centerY + Math.sin(ring.angle) * radius;
          ringsGraphics.circle(currentX, currentY, bandWidth * 0.4).fill({ color, alpha: 1 });
        });

        centerGraphics.clear();
        const inkRatio = world.ink / 100;
        centerGraphics
          .circle(layout.centerX, layout.centerY, layout.innerRadius * 0.85)
          .fill({ color: 0xfff2d9, alpha: 0.12 + inkRatio * 0.5 })
          .stroke({ width: 2, color: 0xfff2d9, alpha: 0.4 });

        for (let i = floatingFeedbacks.length - 1; i >= 0; i--) {
          const entry = floatingFeedbacks[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 20;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            popupContainer.removeChild(entry.text);
            entry.text.destroy();
            floatingFeedbacks.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          const dx = pointer.x - layout.centerX;
          const dy = pointer.y - layout.centerY;
          const dist = Math.hypot(dx, dy);
          if (dist < layout.innerRadius * 0.6 || layout.maxRadius <= 0) return;
          const ringIndex = world.ringIndexForRadiusRatio(dist / layout.maxRadius);
          selectedRingIndex = ringIndex;
          draggingByPointer.set(pointer.id, { ringIndex, lastAngle: Math.atan2(dy, dx) });
        },
        onPointerMove: (pointer) => {
          const drag = draggingByPointer.get(pointer.id);
          if (!drag) return;
          const dx = pointer.x - layout.centerX;
          const dy = pointer.y - layout.centerY;
          const angle = Math.atan2(dy, dx);
          const delta = shortestAngleDelta(angle - drag.lastAngle);
          world.twistRing(drag.ringIndex, delta);
          drag.lastAngle = angle;
        },
        onPointerUp: (pointer) => {
          draggingByPointer.delete(pointer.id);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setScore(world.patternsCompleted);
            setInk(world.ink);
            setIsOver(false);
          } else if (key === "enter") {
            performStamp(world, setScore, setInk, setIsOver);
          } else if (/^[1-9]$/.test(key)) {
            const index = Number(key) - 1;
            if (index < world.rings.length) selectedRingIndex = index;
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

  const handleStamp = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    performStamp(world, setScore, setInk, setIsOver);
  }, []);

  return (
    <GameShell
      title="Suminagashi Drift"
      score={score}
      scoreLabel="柄"
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="suminagashi-drift-stage">
        <div
          ref={canvasHostRef}
          className={styles.canvasHost}
          data-testid="suminagashi-drift-canvas"
        />
        <div className={styles.hud}>
          <span className={styles.inkGauge} data-testid="suminagashi-drift-ink">
            墨 {Math.round(ink)}%
          </span>
          <div className={styles.inkBarTrack}>
            <div className={styles.inkBarFill} style={{ width: `${Math.max(0, ink)}%` }} />
          </div>
          <span className={styles.errorReadout} data-testid="suminagashi-drift-errors">
            ズレ {ringErrorsText}
          </span>
        </div>
        <div className={styles.hint}>
          リングをドラッグ(または数字キーで選択して←→)して回し、ズレを0°に近づけよう。全リングが白い帯に収まると「ぴったり!」の合図が出るので、その間に右下のボタンでスタンプ。リングは勝手に回り続け、放っておくと墨(インク)が尽きる。
        </div>
        {isReady && (
          <div className={styles.readyBadge} data-testid="suminagashi-drift-ready">
            ぴったり!
          </div>
        )}
        <button
          type="button"
          className={styles.stampButton}
          onClick={handleStamp}
          disabled={isOver}
          data-testid="suminagashi-drift-stamp"
        >
          スタンプ
        </button>
        {isOver && (
          <div className={styles.gameOver} data-testid="suminagashi-drift-gameover">
            <div className={styles.gameOverTitle}>墨が尽きました</div>
            <div className={styles.gameOverScore}>仕上げた柄 {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="suminagashi-drift-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
