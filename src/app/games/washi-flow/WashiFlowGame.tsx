"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  GRID_COLS,
  GRID_ROWS,
  INITIAL_LIVES,
  INITIAL_PULP,
  POUR_RADIUS_RATIO,
  type PourPoint,
  ROUND_SECONDS,
  TARGET_THICKNESS,
  WashiFlowWorld,
} from "./engine/world";
import styles from "./WashiFlowGame.module.scss";

const WATER_COLOR = 0x12222c;
const RIPPLE_COLOR = 0x2c4a5e;
const HOLE_COLOR = 0x1c3a4a;
const IDEAL_COLOR = 0xf4ead0;
const CLUMP_COLOR = 0x8a6236;
const OUTLINE_HOLE_COLOR = 0x3d6b82;
const OUTLINE_OK_COLOR = 0x8be38f;
const OUTLINE_WARN_COLOR = 0xffb454;
const BRUSH_COLOR = 0xffe29a;

const FIBER_VISIBLE_THRESHOLD = 0.04;

function lerpColor(colorA: number, colorB: number, ratio: number): number {
  const t = Math.min(1, Math.max(0, ratio));
  const ar = (colorA >> 16) & 0xff;
  const ag = (colorA >> 8) & 0xff;
  const ab = colorA & 0xff;
  const br = (colorB >> 16) & 0xff;
  const bg = (colorB >> 8) & 0xff;
  const bb = colorB & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const b = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | b;
}

/** 常に波紋が揺れ続ける漉き舟の水面。見た目が止まった絵にならないようにする。 */
function drawVat(graphics: Graphics, world: WashiFlowWorld): void {
  graphics.clear();
  if (world.width <= 0 || world.height <= 0) return;

  graphics.rect(0, 0, world.width, world.height).fill({ color: WATER_COLOR, alpha: 1 });

  const rippleCount = 4;
  for (let i = 0; i < rippleCount; i++) {
    const phase = world.elapsedSeconds * 0.6 + i * 1.4;
    const baseY = world.height * (0.15 + i * 0.22);
    graphics.moveTo(0, baseY + Math.sin(phase) * world.height * 0.015);
    for (let x = 0; x <= world.width; x += 24) {
      const y = baseY + Math.sin(x * 0.02 + phase) * 4;
      graphics.lineTo(x, y);
    }
    graphics.stroke({ width: 1, color: RIPPLE_COLOR, alpha: 0.35 });
  }
}

function drawFiber(graphics: Graphics, world: WashiFlowWorld): void {
  graphics.clear();
  if (world.width <= 0 || world.height <= 0) return;

  const cellWidth = world.width / GRID_COLS;
  const cellHeight = world.height / GRID_ROWS;

  world.forEachCell((col, row, thickness, isWithinTolerance) => {
    const x = col * cellWidth;
    const y = row * cellHeight;
    const hasFiber = thickness > FIBER_VISIBLE_THRESHOLD;

    const fillColor =
      thickness <= TARGET_THICKNESS
        ? lerpColor(HOLE_COLOR, IDEAL_COLOR, thickness / TARGET_THICKNESS)
        : lerpColor(IDEAL_COLOR, CLUMP_COLOR, (thickness - TARGET_THICKNESS) / TARGET_THICKNESS);
    const fillAlpha = hasFiber ? Math.min(0.95, 0.35 + thickness * 0.4) : 0.12;

    graphics
      .rect(x + 1, y + 1, cellWidth - 2, cellHeight - 2)
      .fill({ color: fillColor, alpha: fillAlpha });

    const outlineColor = !hasFiber
      ? OUTLINE_HOLE_COLOR
      : isWithinTolerance
        ? OUTLINE_OK_COLOR
        : OUTLINE_WARN_COLOR;
    graphics
      .rect(x + 1, y + 1, cellWidth - 2, cellHeight - 2)
      .stroke({ width: 1, color: outlineColor, alpha: hasFiber ? 0.55 : 0.25 });
  });
}

function drawPourBrush(
  graphics: Graphics,
  world: WashiFlowWorld,
  pourPoint: PourPoint | null,
): void {
  graphics.clear();
  if (!pourPoint || world.width <= 0 || world.height <= 0) return;

  const radiusPx = POUR_RADIUS_RATIO * Math.min(world.width, world.height);
  const pulse = 0.82 + Math.sin(world.elapsedSeconds * 8) * 0.08;
  graphics
    .circle(pourPoint.x, pourPoint.y, radiusPx * pulse)
    .stroke({ width: 2, color: BRUSH_COLOR, alpha: 0.8 });
  graphics
    .circle(pourPoint.x, pourPoint.y, radiusPx * 0.28)
    .fill({ color: BRUSH_COLOR, alpha: 0.5 });
}

export function WashiFlowGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [lives, setLives] = useState(INITIAL_LIVES);
  const [pulpRemaining, setPulpRemaining] = useState(INITIAL_PULP);
  const [qualityPercent, setQualityPercent] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(ROUND_SECONDS);
  const [lastResult, setLastResult] = useState<"pass" | "fail" | null>(null);
  const [lastQualityPercent, setLastQualityPercent] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<WashiFlowWorld | null>(null);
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
    setLastResult(null);
    setLastQualityPercent(0);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleLift = useCallback(() => {
    if (loopRef.current?.isPaused) return;
    worldRef.current?.liftScreen();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new WashiFlowWorld(1, 1);
    worldRef.current = world;

    const vatGraphics = new Graphics();
    const fiberGraphics = new Graphics();
    const brushGraphics = new Graphics();

    const activePointerIds = new Set<number>();
    let pourX = 0;
    let pourY = 0;

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: WATER_COLOR,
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
      app.stage.addChild(vatGraphics, fiberGraphics, brushGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        const isPouring = activePointerIds.size > 0;
        const pourPoint: PourPoint | null = isPouring ? { x: pourX, y: pourY } : null;
        world.step(deltaSeconds, pourPoint);

        setScore(world.score);
        setRound(world.round);
        setLives(world.lives);
        setPulpRemaining(Math.max(0, Math.round(world.pulpRemaining)));
        setQualityPercent(Math.round(world.qualityPercent));
        setTimeRemaining(Math.ceil(world.timeRemaining));
        setLastResult(world.lastResult);
        setLastQualityPercent(Math.round(world.lastQualityPercent));
        if (world.isOver) setIsOver(true);

        drawVat(vatGraphics, world);
        drawFiber(fiberGraphics, world);
        drawPourBrush(brushGraphics, world, pourPoint);
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          activePointerIds.add(pointer.id);
          pourX = pointer.x;
          pourY = pointer.y;
        },
        onPointerMove: (pointer) => {
          if (!activePointerIds.has(pointer.id)) return;
          pourX = pointer.x;
          pourY = pointer.y;
        },
        onPointerUp: (pointer) => {
          activePointerIds.delete(pointer.id);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
            setLastResult(null);
            setLastQualityPercent(0);
          } else if (key === "enter") {
            if (!loop.isPaused) world.liftScreen();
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
      title="Washi Flow"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="washi-flow-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="washi-flow-canvas" />
        <div className={styles.hud}>
          <span className={styles.hudItem} data-testid="washi-flow-round">
            第{round}枚
          </span>
          <span className={styles.hudItem} data-testid="washi-flow-lives">
            {"❤".repeat(Math.max(0, lives)) || "─"}
          </span>
          <span className={styles.hudItem} data-testid="washi-flow-timer">
            ⏱ {timeRemaining}s
          </span>
          <span className={styles.hudItem} data-testid="washi-flow-pulp">
            パルプ {pulpRemaining}
          </span>
          <span className={styles.hudItem} data-testid="washi-flow-quality">
            出来栄え {qualityPercent}%
          </span>
        </div>
        <div className={styles.resultBanner} data-testid="washi-flow-result">
          {lastResult === "pass"
            ? `前回: 合格 (${lastQualityPercent}%)`
            : lastResult === "fail"
              ? `前回: 失敗 (${lastQualityPercent}%)`
              : "まだ漉き上げていません"}
        </div>
        <button
          type="button"
          className={styles.liftButton}
          onClick={handleLift}
          data-testid="washi-flow-lift"
        >
          すき上げる
        </button>
        <div className={styles.hint}>
          ドラッグ/長押しでパルプを注ぎ、グリッド全体の厚みを均一に保とう。注ぎすぎると固まり、
          足りないと穴が開く。70%以上のマスが均一に仕上がったら「すき上げる」で確定。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="washi-flow-gameover">
            <div className={styles.gameOverTitle}>紙漉き終了</div>
            <div className={styles.gameOverScore}>
              SCORE {Math.floor(score).toLocaleString("ja-JP")}
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="washi-flow-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
