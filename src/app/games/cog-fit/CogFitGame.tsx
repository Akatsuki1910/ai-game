"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import styles from "./CogFitGame.module.scss";
import { CogFitWorld, computeOutputSpeed, DRIVE_TEETH, START_LIVES } from "./engine/world";

const DRIVE_COLOR = 0x9aa0ac;
const INSTALLED_COLOR_OK = 0x7cf5c4;
const INSTALLED_COLOR_OFF = 0x6ee7ff;
const SOCKET_COLOR = 0xffb454;
const HOLD_RING_COLOR_OK = 0x7cf5c4;
const HOLD_RING_COLOR_OFF = 0xff6b6b;
const GLOW_COLOR = 0x6ee7ff;
const GAUGE_TRACK_COLOR = 0xffffff;
const GAUGE_BAND_COLOR = 0x7cf5c4;
const NEEDLE_COLOR_OK = 0x7cf5c4;
const NEEDLE_COLOR_OFF = 0xf2f3f5;

interface Layout {
  centerY: number;
  driveX: number;
  driveRadius: number;
  slotX: number;
  slotRadius: number;
  gaugeX: number;
  gaugeY: number;
  gaugeWidth: number;
  gaugeHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function gearRadiusForTeeth(teeth: number, driveRadius: number): number {
  const factor = teeth / DRIVE_TEETH;
  return clamp(driveRadius * factor, driveRadius * 0.45, driveRadius * 2.2);
}

function computeLayout(width: number, height: number, installedTeeth: number | null): Layout {
  const centerY = height * 0.36;
  const driveRadius = clamp(Math.min(width, height) * 0.13, 26, 60);
  const driveX = width * 0.28;
  const slotRadius =
    installedTeeth === null ? driveRadius : gearRadiusForTeeth(installedTeeth, driveRadius);
  const slotX = driveX + driveRadius + slotRadius + 2;
  const gaugeWidth = Math.min(width * 0.74, 520);

  return {
    centerY,
    driveX,
    driveRadius,
    slotX,
    slotRadius,
    gaugeX: width / 2,
    gaugeY: height * 0.64,
    gaugeWidth,
    gaugeHeight: 16,
  };
}

/** 歯車を中心(cx, cy)に、外周半径radius・歯数teeth・回転角rotationで描く。 */
function drawGear(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  teeth: number,
  rotation: number,
  color: number,
  alpha: number,
): void {
  const innerRadius = radius * 0.8;
  const segments = Math.max(6, teeth) * 2;
  const points: number[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = rotation + (i / segments) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : innerRadius;
    points.push(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  g.poly(points).fill({ color, alpha }).stroke({ width: 2, color: 0xffffff, alpha: 0.22 });
  g.circle(cx, cy, innerRadius * 0.42).fill({ color: 0x05060a, alpha: 0.92 });
  g.circle(cx, cy, innerRadius * 0.14).fill({ color, alpha: 0.6 });
}

export function CogFitGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(START_LIVES);
  const [round, setRound] = useState(1);
  const [candidates, setCandidates] = useState<number[]>([]);
  const [installedTeeth, setInstalledTeeth] = useState<number | null>(null);
  const [currentSpeedValue, setCurrentSpeedValue] = useState(0);
  const [targetMin, setTargetMin] = useState(0);
  const [targetMax, setTargetMax] = useState(0);
  const [isWithinTarget, setIsWithinTarget] = useState(false);
  const [holdPercent, setHoldPercent] = useState(0);
  const [timePercent, setTimePercent] = useState(100);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<CogFitWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleInstall = useCallback((teeth: number) => {
    worldRef.current?.install(teeth);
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
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new CogFitWorld();
    worldRef.current = world;

    const backgroundGraphics = new Graphics();
    const gearGraphics = new Graphics();
    const holdRingGraphics = new Graphics();
    const gaugeGraphics = new Graphics();

    let driveAngle = 0;
    let installedAngle = 0;

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0d0e13,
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
      app.stage.addChild(backgroundGraphics, gearGraphics, holdRingGraphics, gaugeGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setLives(world.lives);
        setRound(world.round);
        setCandidates(world.candidates);
        setInstalledTeeth(world.installedTeeth);
        setCurrentSpeedValue(world.currentSpeed);
        setTargetMin(world.targetMin);
        setTargetMax(world.targetMax);
        setIsWithinTarget(world.isWithinTarget);
        setHoldPercent(
          world.holdSecondsRequired > 0
            ? Math.round((world.holdProgress / world.holdSecondsRequired) * 100)
            : 0,
        );
        setTimePercent(
          world.roundTimeLimit > 0
            ? Math.round((world.timeRemaining / world.roundTimeLimit) * 100)
            : 0,
        );
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;
        const layout = computeLayout(width, height, world.installedTeeth);

        driveAngle += deltaSeconds * world.driveSpeed * Math.PI * 2;
        if (world.installedTeeth !== null) {
          installedAngle -= deltaSeconds * world.currentSpeed * Math.PI * 2;
        }

        const glowPulse = 0.14 + 0.06 * Math.sin(elapsedSeconds * 2.4);
        backgroundGraphics
          .clear()
          .circle(layout.driveX, layout.centerY, layout.driveRadius * 1.7)
          .fill({ color: GLOW_COLOR, alpha: glowPulse });

        gearGraphics.clear();
        drawGear(
          gearGraphics,
          layout.driveX,
          layout.centerY,
          layout.driveRadius,
          DRIVE_TEETH,
          driveAngle,
          DRIVE_COLOR,
          0.95,
        );

        if (world.installedTeeth !== null) {
          drawGear(
            gearGraphics,
            layout.slotX,
            layout.centerY,
            layout.slotRadius,
            world.installedTeeth,
            installedAngle,
            world.isWithinTarget ? INSTALLED_COLOR_OK : INSTALLED_COLOR_OFF,
            0.95,
          );
        } else {
          const socketAlpha = 0.35 + 0.25 * Math.sin(elapsedSeconds * 3);
          gearGraphics
            .circle(layout.slotX, layout.centerY, layout.slotRadius * 0.7)
            .stroke({ width: 3, color: SOCKET_COLOR, alpha: socketAlpha });
        }

        holdRingGraphics.clear();
        if (world.installedTeeth !== null && world.holdProgress > 0) {
          const ringRadius = layout.slotRadius + 10;
          const ratio = clamp(world.holdProgress / world.holdSecondsRequired, 0, 1);
          holdRingGraphics
            .arc(
              layout.slotX,
              layout.centerY,
              ringRadius,
              -Math.PI / 2,
              -Math.PI / 2 + ratio * Math.PI * 2,
            )
            .stroke({
              width: 4,
              color: world.isWithinTarget ? HOLD_RING_COLOR_OK : HOLD_RING_COLOR_OFF,
              alpha: 0.9,
            });
        }

        gaugeGraphics.clear();
        const maxCandidateSpeed =
          world.candidates.length > 0
            ? Math.max(
                ...world.candidates.map((teeth) => computeOutputSpeed(world.driveSpeed, teeth)),
              )
            : world.targetMax;
        const gaugeMax = Math.max(maxCandidateSpeed, world.targetMax, 0.01) * 1.15;
        const gaugeLeft = layout.gaugeX - layout.gaugeWidth / 2;

        gaugeGraphics
          .roundRect(gaugeLeft, layout.gaugeY, layout.gaugeWidth, layout.gaugeHeight, 8)
          .fill({ color: GAUGE_TRACK_COLOR, alpha: 0.08 });

        const bandLeft = gaugeLeft + (world.targetMin / gaugeMax) * layout.gaugeWidth;
        const bandRight = gaugeLeft + (world.targetMax / gaugeMax) * layout.gaugeWidth;
        gaugeGraphics
          .roundRect(
            bandLeft,
            layout.gaugeY,
            Math.max(2, bandRight - bandLeft),
            layout.gaugeHeight,
            8,
          )
          .fill({ color: GAUGE_BAND_COLOR, alpha: 0.45 });

        const needleRatio = clamp(world.currentSpeed / gaugeMax, 0, 1);
        const needleX = gaugeLeft + needleRatio * layout.gaugeWidth;
        gaugeGraphics
          .moveTo(needleX, layout.gaugeY - 8)
          .lineTo(needleX, layout.gaugeY + layout.gaugeHeight + 8)
          .stroke({
            width: 3,
            color: world.isWithinTarget ? NEEDLE_COLOR_OK : NEEDLE_COLOR_OFF,
            alpha: 0.95,
          });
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
            return;
          }
          const digit = Number(key);
          if (Number.isInteger(digit) && digit >= 1 && digit <= 9) {
            const teeth = world.candidates[digit - 1];
            if (teeth !== undefined) world.install(teeth);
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

  return (
    <GameShell title="Cog Fit" score={score} isPaused={isPaused} onTogglePause={handleTogglePause}>
      <div ref={stageRef} className={styles.stageInner} data-testid="cog-fit-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="cog-fit-canvas" />

        <div className={styles.hud}>
          <div className={styles.round} data-testid="cog-fit-round">
            ROUND {round}
          </div>
          <div className={styles.lives} data-testid="cog-fit-lives">
            {"♥".repeat(Math.max(0, lives))}
            {"♡".repeat(Math.max(0, START_LIVES - lives))}
          </div>
        </div>

        <div className={styles.readouts}>
          <div
            className={styles.speedReadout}
            data-testid="cog-fit-speed"
            data-value={currentSpeedValue}
            data-is-within={isWithinTarget ? "true" : "false"}
          >
            出力 {currentSpeedValue.toFixed(2)} rps
          </div>
          <div
            className={styles.targetReadout}
            data-testid="cog-fit-target"
            data-min={targetMin}
            data-max={targetMax}
          >
            目標 {targetMin.toFixed(2)}〜{targetMax.toFixed(2)} rps
          </div>
        </div>

        <div className={styles.progressRow}>
          <span className={styles.barLabel}>保持</span>
          <div
            className={styles.holdTrack}
            data-testid="cog-fit-hold"
            data-progress-percent={holdPercent}
          >
            <div
              className={`${styles.holdFill} ${isWithinTarget ? styles.holdFillActive : ""}`}
              style={{ width: `${holdPercent}%` }}
            />
          </div>
          <span className={styles.barLabel}>残り時間</span>
          <div
            className={styles.timerTrack}
            data-testid="cog-fit-timer"
            data-time-percent={timePercent}
          >
            <div
              className={`${styles.timerFill} ${timePercent < 30 ? styles.timerFillUrgent : ""}`}
              style={{ width: `${timePercent}%` }}
            />
          </div>
        </div>

        <div className={styles.tray} data-testid="cog-fit-tray">
          {candidates.map((teeth) => (
            <button
              key={teeth}
              type="button"
              className={styles.gearButton}
              data-testid={`cog-fit-gear-${teeth}`}
              data-installed={installedTeeth === teeth ? "true" : "false"}
              onClick={() => handleInstall(teeth)}
            >
              {teeth}T
            </button>
          ))}
        </div>

        <div className={styles.hint}>
          歯数が少ないほど速く、多いほど遅く回る。正しい歯車タイルを軸にはめ、ゲージの針を緑の目標帯へ収めたまま保持バーを満たそう。
          数字キー1〜9: 対応する歯車を装着 / Space: 一時停止 / R: リセット
        </div>

        {isOver && (
          <div className={styles.gameOver} data-testid="cog-fit-gameover">
            <div className={styles.gameOverTitle}>歯車が噛み合わない…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="cog-fit-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
