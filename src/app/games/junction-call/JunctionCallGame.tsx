"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  BRANCH_PLATFORMS,
  BRANCH_SWITCH,
  BRANCH_Y,
  EXIT_X,
  JunctionWorld,
  PLATFORM_IDS,
  PLATFORM_Y,
  type PlatformId,
  S1_X,
  S2_X,
  SPINE_Y,
  SWITCH_IDS,
  type SwitchId,
  switchAtPoint,
  switchScreenPosition,
} from "./engine/world";
import styles from "./JunctionCallGame.module.scss";

const PLATFORM_COLOR: Readonly<Record<PlatformId, number>> = {
  0: 0x6ee7ff,
  1: 0x7cf5c4,
  2: 0xffb454,
  3: 0xff6b6b,
};
const COLOR_TRACK_IDLE = 0x3a3f4b;
const COLOR_TRACK_ACTIVE = 0x6ee7ff;
const COLOR_SWITCH_HUB = 0xf2f3f5;

const TAP_MAX_DRAG_DISTANCE = 8;
const TRAIN_RADIUS_RATIO = 0.018;
const SWITCH_HIT_RADIUS_RATIO = 0.07;

const KEY_TO_SWITCH: Readonly<Record<string, SwitchId>> = { "1": "s1", "2": "s2u", "3": "s2l" };

export function JunctionCallGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [comboStreak, setComboStreak] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<JunctionWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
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
    const world = new JunctionWorld();
    worldRef.current = world;

    const trackGraphics = new Graphics();
    const switchGraphics = new Graphics();
    const platformGraphics = new Graphics();
    const trainGraphics = new Graphics();

    function drawTrack(width: number, height: number): void {
      trackGraphics.clear();

      const spineStart = { x: 0, y: SPINE_Y * height };
      const s1Point = { x: S1_X * width, y: SPINE_Y * height };
      trackGraphics
        .moveTo(spineStart.x, spineStart.y)
        .lineTo(s1Point.x, s1Point.y)
        .stroke({ width: 4, color: COLOR_TRACK_ACTIVE, alpha: 0.9, cap: "round" });

      for (const branch of ["upper", "lower"] as const) {
        const branchPoint = { x: S2_X * width, y: BRANCH_Y[branch] * height };
        const isActiveBranch =
          (branch === "upper" && world.switches.s1 === 0) ||
          (branch === "lower" && world.switches.s1 === 1);
        trackGraphics
          .moveTo(s1Point.x, s1Point.y)
          .lineTo(branchPoint.x, branchPoint.y)
          .stroke({
            width: isActiveBranch ? 4 : 2,
            color: isActiveBranch ? COLOR_TRACK_ACTIVE : COLOR_TRACK_IDLE,
            alpha: isActiveBranch ? 0.9 : 0.5,
            cap: "round",
          });

        const switchValue = world.switches[BRANCH_SWITCH[branch]];
        const [low, high] = BRANCH_PLATFORMS[branch];
        for (const platform of [low, high]) {
          const isActivePlatform =
            isActiveBranch && (platform === low ? switchValue === 0 : switchValue === 1);
          trackGraphics
            .moveTo(branchPoint.x, branchPoint.y)
            .lineTo(EXIT_X * width, PLATFORM_Y[platform] * height)
            .stroke({
              width: isActivePlatform ? 4 : 2,
              color: isActivePlatform ? COLOR_TRACK_ACTIVE : COLOR_TRACK_IDLE,
              alpha: isActivePlatform ? 0.9 : 0.4,
              cap: "round",
            });
        }
      }
    }

    function drawSwitches(width: number, height: number, pulse: number): void {
      switchGraphics.clear();
      const baseRadius = Math.min(width, height) * 0.03;
      for (const id of SWITCH_IDS) {
        const pos = switchScreenPosition(id, width, height);
        switchGraphics
          .circle(pos.x, pos.y, baseRadius)
          .fill({ color: COLOR_SWITCH_HUB, alpha: 0.95 })
          .circle(pos.x, pos.y, baseRadius)
          .stroke({ width: 2, color: 0x05060a, alpha: 0.6 })
          .circle(pos.x, pos.y, baseRadius * (1.4 + pulse * 0.5))
          .stroke({ width: 1.5, color: COLOR_TRACK_ACTIVE, alpha: 0.25 + pulse * 0.25 });
      }
    }

    function drawPlatforms(width: number, height: number): void {
      platformGraphics.clear();
      for (const platform of PLATFORM_IDS) {
        const y = PLATFORM_Y[platform] * height;
        platformGraphics
          .moveTo(width - 4, y - Math.min(width, height) * 0.03)
          .lineTo(width + 4, y)
          .lineTo(width - 4, y + Math.min(width, height) * 0.03)
          .fill({ color: PLATFORM_COLOR[platform], alpha: 0.95 });
      }
    }

    function drawTrains(width: number, height: number): void {
      trainGraphics.clear();
      const radius = Math.min(width, height) * TRAIN_RADIUS_RATIO;
      for (const train of world.trains) {
        const x = train.x * width;
        const y = train.y * height;
        trainGraphics
          .roundRect(x - radius * 1.6, y - radius, radius * 3.2, radius * 2, radius * 0.6)
          .fill({ color: PLATFORM_COLOR[train.destination], alpha: 0.95 })
          .roundRect(x - radius * 1.6, y - radius, radius * 3.2, radius * 2, radius * 0.6)
          .stroke({ width: 1.5, color: 0x05060a, alpha: 0.5 });
      }
    }

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x070810,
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
      app.stage.addChild(trackGraphics, switchGraphics, platformGraphics, trainGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);
        setScore(world.score);
        setLives(world.lives);
        setComboStreak(world.comboStreak);
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        if (width === 0 || height === 0) return;
        const pulse = (Math.sin(elapsedSeconds * 3) + 1) / 2;
        drawTrack(width, height);
        drawSwitches(width, height, pulse);
        drawPlatforms(width, height);
        drawTrains(width, height);
      }, 0.1);

      function handleTapAt(x: number, y: number): void {
        const { width, height } = sizeRef.current;
        if (width === 0 || height === 0) return;
        const hitRadius = Math.min(width, height) * SWITCH_HIT_RADIUS_RATIO;
        const switchId = switchAtPoint(x, y, width, height, hitRadius);
        if (switchId) world.toggleSwitch(switchId);
      }

      input.addListener({
        onPointerUp: (pointer) => {
          const dragDistance = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
          if (dragDistance <= TAP_MAX_DRAG_DISTANCE) handleTapAt(pointer.x, pointer.y);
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
          const switchId = KEY_TO_SWITCH[key];
          if (switchId) world.toggleSwitch(switchId);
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
    sizeRef.current = size;
  }, [size]);

  return (
    <GameShell
      title="Junction Call"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="junction-call-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="junction-call-canvas" />
        <div className={styles.hud}>
          <span className={styles.lives} data-testid="junction-call-lives" data-low={lives <= 1}>
            LIVES {lives}
          </span>
          <span className={styles.combo} data-testid="junction-call-combo">
            COMBO {comboStreak}
          </span>
        </div>
        <div className={styles.hint}>
          列車の色が行き先(A〜D)。切換器(白い点)をタップ/クリック、またはキー1/2/3で切り替えて
          本線→上下分岐→4つのホームへ正しく振り分けよう。誤誘導するとライフが減る。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="junction-call-gameover">
            <div className={styles.gameOverTitle}>信号停止</div>
            <div className={styles.gameOverScore}>
              SCORE {Math.floor(score).toLocaleString("ja-JP")}
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="junction-call-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
