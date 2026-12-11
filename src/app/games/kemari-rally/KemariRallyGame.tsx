"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  FLOOR_Y,
  type GameOverEvent,
  KemariRallyWorld,
  type ZoneIndex,
  zoneForX,
} from "./engine/world";
import styles from "./KemariRallyGame.module.scss";

const BALL_RADIUS_RATIO = 0.028;
const MISS_FLASH_PEAK = 0.45;
const MISS_FLASH_DECAY_PER_SECOND = 1.4;

const BG_FLOOR_COLOR = 0x2b2f3a;
const WINDOW_BAND_COLOR = 0x7cf5c4;
const ZONE_LINE_COLOR = 0x2b2f3a;
const BALL_COLOR = 0xffd166;
const MISS_FLASH_COLOR = 0xff0000;

const ZONES: readonly { index: ZoneIndex; testId: string; label: string }[] = [
  { index: 0, testId: "kemari-rally-pad-left", label: "左" },
  { index: 1, testId: "kemari-rally-pad-center", label: "中" },
  { index: 2, testId: "kemari-rally-pad-right", label: "右" },
];

const ZONE_KEYS: Record<string, ZoneIndex> = {
  a: 0,
  arrowleft: 0,
  s: 1,
  arrowdown: 1,
  d: 2,
  arrowright: 2,
};

export function KemariRallyGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [lives, setLives] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [finalStats, setFinalStats] = useState<GameOverEvent | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<KemariRallyWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const padRefs = useRef<Array<HTMLButtonElement | null>>([null, null, null]);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    setIsOver(false);
    setFinalStats(null);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleKickZone = useCallback((zone: ZoneIndex) => {
    if (!worldRef.current || loopRef.current?.isPaused) return;
    worldRef.current.attemptKick(zone);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new KemariRallyWorld();
    worldRef.current = world;

    const floorGraphics = new Graphics();
    const ballGraphics = new Graphics();
    const flashGraphics = new Graphics();

    let missFlash = 0;
    world.onMissed = () => {
      missFlash = MISS_FLASH_PEAK;
    };
    world.onGameOver = (event) => {
      setFinalStats(event);
      setIsOver(true);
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
      app.stage.addChild(floorGraphics, ballGraphics, flashGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setCombo(world.combo);
        setBestCombo(world.bestCombo);
        setLives(world.lives);

        missFlash = Math.max(0, missFlash - deltaSeconds * MISS_FLASH_DECAY_PER_SECOND);

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          const floorPx = FLOOR_Y * height;
          const windowTopPx = world.kickWindowTop() * height;

          floorGraphics.clear();
          floorGraphics
            .rect(0, windowTopPx, width, floorPx - windowTopPx)
            .fill({ color: WINDOW_BAND_COLOR, alpha: 0.08 });
          floorGraphics
            .moveTo(0, floorPx)
            .lineTo(width, floorPx)
            .stroke({ width: 2, color: BG_FLOOR_COLOR, alpha: 0.9 });
          for (const divider of [1 / 3, 2 / 3]) {
            floorGraphics
              .moveTo(divider * width, 0)
              .lineTo(divider * width, floorPx)
              .stroke({ width: 1, color: ZONE_LINE_COLOR, alpha: 0.5 });
          }

          const ballPxX = world.ball.x * width;
          const ballPxY = world.ball.y * height;
          const ballRadius = Math.min(width, height) * BALL_RADIUS_RATIO;
          ballGraphics.clear();
          ballGraphics
            .circle(ballPxX, ballPxY, ballRadius)
            .fill({ color: BALL_COLOR, alpha: 0.95 });

          flashGraphics.clear();
          if (missFlash > 0) {
            flashGraphics
              .rect(0, 0, width, height)
              .fill({ color: MISS_FLASH_COLOR, alpha: missFlash * 0.3 });
          }

          const activeZone = world.canKick ? zoneForX(world.ball.x) : null;
          for (const zone of ZONES) {
            const pad = padRefs.current[zone.index];
            if (!pad) continue;
            pad.dataset.active = String(activeZone === zone.index);
          }
        }
      }, 0.1);

      input.addListener({
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            world.reset();
            setIsOver(false);
            setFinalStats(null);
            return;
          }
          const zone = ZONE_KEYS[key];
          if (zone !== undefined) handleKickZone(zone);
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
  }, [handleKickZone]);

  useEffect(() => {
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Kemari Rally"
      score={score}
      scoreLabel="KICKS"
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="kemari-rally-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="kemari-rally-canvas" />
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="kemari-rally-combo">
            コンボ {combo}
          </span>
          <span className={styles.badge} data-testid="kemari-rally-best-combo">
            ベスト {bestCombo}
          </span>
          <span className={styles.badge} data-testid="kemari-rally-lives">
            {"●".repeat(Math.max(0, lives))}
            {"○".repeat(Math.max(0, 3 - lives))}
          </span>
        </div>
        <div className={styles.padsLayer}>
          {ZONES.map((zone) => (
            <button
              key={zone.index}
              ref={(el) => {
                padRefs.current[zone.index] = el;
              }}
              type="button"
              className={styles.pad}
              data-testid={zone.testId}
              onClick={() => handleKickZone(zone.index)}
            >
              {zone.label}
            </button>
          ))}
        </div>
        <div className={styles.hint}>
          落ちてくる鞠(まり)が光ったパッドに来たらタップ/クリック(または
          A/S/D・矢印キー)で蹴り返せ。違うパッドを押すか蹴るのを忘れると1ミス。Space: 一時停止 / R:
          リセット。
        </div>
        {isOver && finalStats && (
          <div className={styles.gameOver} data-testid="kemari-rally-gameover">
            <div className={styles.gameOverTitle}>鞠を落としてしまった…</div>
            <div className={styles.gameOverScore}>
              KICKS {finalStats.score.toLocaleString("ja-JP")}
            </div>
            <div className={styles.gameOverSub}>ベストコンボ {finalStats.bestCombo}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="kemari-rally-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
