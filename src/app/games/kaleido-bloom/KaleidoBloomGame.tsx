"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { type BloomEvent, KaleidoBloomWorld } from "./engine/world";
import styles from "./KaleidoBloomGame.module.scss";

// 要素数は engine/world.ts の PALETTE_SIZE と一致させること。
const PALETTE_HEX = [0xff6b6b, 0xffd166, 0x6ee7ff, 0x7cf5c4, 0xc792ea] as const;
const PALETTE_CSS = ["#ff6b6b", "#ffd166", "#6ee7ff", "#7cf5c4", "#c792ea"] as const;

const TAP_MAX_DISTANCE = 10;

export function KaleidoBloomGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(0);
  const [roundTimeRemaining, setRoundTimeRemaining] = useState(0);
  const [ringColors, setRingColors] = useState<number[]>([]);
  const [targetColors, setTargetColors] = useState<number[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const ringIndices = useMemo(
    () => Array.from({ length: ringColors.length }, (_, i) => i),
    [ringColors.length],
  );

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<KaleidoBloomWorld | null>(null);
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

  const handleCycleRing = useCallback((ringIndex: number) => {
    worldRef.current?.cycleRing(ringIndex);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new KaleidoBloomWorld(1, 1);
    worldRef.current = world;

    const guideGraphics = new Graphics();
    const dotGraphics = new Graphics();
    let lastBloomFlash = 0;

    world.onBloom = (_event: BloomEvent) => {
      lastBloomFlash = performance.now();
    };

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
      app.stage.addChild(guideGraphics, dotGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);
        setScore(world.score);
        setLives(world.lives);
        setRoundTimeRemaining(world.roundTimeRemaining);
        setRingColors([...world.ringColors]);
        setTargetColors([...world.targetColors]);
        if (world.isOver) setIsOver(true);

        const flashT = Math.max(0, 1 - (performance.now() - lastBloomFlash) / 500);

        guideGraphics.clear();
        guideGraphics
          .circle(world.centerX, world.centerY, world.outerRadius + world.dotRadius)
          .stroke({ width: 1.5, color: 0xffffff, alpha: 0.12 + flashT * 0.4 })
          .circle(world.centerX, world.centerY, world.innerRadius - world.dotRadius * 0.6)
          .stroke({ width: 1.5, color: 0xffffff, alpha: 0.1 });

        dotGraphics.clear();
        for (const dot of world.getRingDots()) {
          dotGraphics
            .moveTo(world.centerX, world.centerY)
            .lineTo(dot.x, dot.y)
            .stroke({ width: 1, color: 0xffffff, alpha: 0.08 });
        }
        for (const dot of world.getRingDots()) {
          const color = PALETTE_HEX[dot.colorIndex] ?? 0xffffff;
          dotGraphics
            .circle(dot.x, dot.y, world.dotRadius)
            .fill({ color, alpha: 0.95 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.35 + flashT * 0.5 });
        }
      }, 0.1);

      input.addListener({
        onPointerUp: (pointer) => {
          const dragDistance = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
          if (dragDistance > TAP_MAX_DISTANCE) return;
          const ringIndex = world.ringIndexAt(pointer.x, pointer.y);
          if (ringIndex !== null) world.cycleRing(ringIndex);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
          } else if (/^[1-5]$/.test(key)) {
            world.cycleRing(Number(key) - 1);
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
      title="Kaleido Bloom"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="kaleido-bloom-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="kaleido-bloom-canvas" />
        <div className={styles.hud}>
          <span className={styles.lives} data-testid="kaleido-bloom-lives">
            ♥ {lives}
          </span>
          <span className={styles.timer} data-testid="kaleido-bloom-timer">
            ⏱ {roundTimeRemaining.toFixed(1)}s
          </span>
        </div>
        <div className={styles.topPanel}>
          <div className={styles.targetPanel}>
            <span className={styles.targetLabel}>お手本</span>
            <div className={styles.targetRow} data-testid="kaleido-bloom-target">
              {ringIndices.map((ring) => (
                <span
                  key={ring}
                  className={styles.targetSwatch}
                  style={{ backgroundColor: PALETTE_CSS[targetColors[ring]] }}
                  data-testid={`kaleido-bloom-target-${ring}`}
                  data-color-index={targetColors[ring]}
                />
              ))}
            </div>
          </div>
          <div className={styles.hint}>
            キャンバスの宝石をタップ、または下のリングボタンをタップして色を巡回させ、
            「お手本」と同じ配色に揃えよう。揃うと全花びらが連動して開花する。時間切れでライフが減る。
          </div>
        </div>
        <div className={styles.ringPanel} data-testid="kaleido-bloom-rings">
          {ringIndices.map((ring) => (
            <button
              type="button"
              key={ring}
              className={styles.ringButton}
              style={{ backgroundColor: PALETTE_CSS[ringColors[ring]] }}
              onClick={() => handleCycleRing(ring)}
              data-testid={`kaleido-bloom-ring-${ring}`}
              data-color-index={ringColors[ring]}
              aria-label={`リング${ring + 1}の色を切り替える`}
            />
          ))}
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="kaleido-bloom-gameover">
            <div className={styles.gameOverTitle}>万華鏡が閉じた</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="kaleido-bloom-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
