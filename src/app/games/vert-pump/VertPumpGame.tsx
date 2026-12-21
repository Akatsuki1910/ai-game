"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  MAX_MISSED_CYCLES,
  PUMP_WINDOW,
  type TrickAttempt,
  type TrickDirection,
  VertPumpWorld,
} from "./engine/world";
import styles from "./VertPumpGame.module.scss";

const TRICK_DIRECTIONS: readonly TrickDirection[] = ["up", "down", "left", "right"];
const TRICK_GLYPH: Record<TrickDirection, string> = {
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

const RAMP_COLOR = 0x343946;
const SKATER_COLOR = 0x6ee7ff;
const SKATER_WARNING_COLOR = 0xff6b6b;
const TRICK_PENDING_COLOR = 0xf2f3f5;
const TRICK_DONE_COLOR = 0x7cf5c4;
const TRICK_NEXT_COLOR = 0xffe066;
const TRICK_FAILED_COLOR = 0xff6b6b;

const RAMP_HALF_WIDTH_RATIO = 0.38;
const RAMP_BOTTOM_Y_RATIO = 0.62;
const RAMP_LIP_Y_RATIO = 0.26;
const SKATER_RADIUS = 14;
const JUMP_BASE_HEIGHT = 46;
const JUMP_HEIGHT_PER_OVERSHOOT = 90;

interface FloatingText {
  text: Text;
  age: number;
}

const POPUP_LIFETIME = 1;

function rampPointAt(
  normalizedPosition: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const halfWidth = width * RAMP_HALF_WIDTH_RATIO;
  const bottomY = height * RAMP_BOTTOM_Y_RATIO;
  const lipY = height * RAMP_LIP_Y_RATIO;
  const clamped = Math.min(1, Math.max(-1, normalizedPosition));
  return {
    x: width / 2 + clamped * halfWidth,
    y: bottomY - (bottomY - lipY) * clamped * clamped,
  };
}

export function VertPumpGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [missedCycleStreak, setMissedCycleStreak] = useState(0);
  const [isPumpWindowActive, setIsPumpWindowActive] = useState(false);
  const [isAirborne, setIsAirborne] = useState(false);
  const [trickSequence, setTrickSequence] = useState<readonly TrickDirection[]>([]);
  const [trickProgress, setTrickProgress] = useState(0);
  const [isTrickFailed, setIsTrickFailed] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<VertPumpWorld | null>(null);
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

  const handlePump = useCallback(() => {
    if (loopRef.current?.isPaused) return;
    worldRef.current?.pump();
  }, []);

  const handleTrick = useCallback((direction: TrickDirection) => {
    if (loopRef.current?.isPaused) return;
    worldRef.current?.trickInput(direction);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new VertPumpWorld();
    worldRef.current = world;

    const rampGraphics = new Graphics();
    const skaterGraphics = new Graphics();
    const trickContainer = new Container();
    const trickTexts: Text[] = TRICK_DIRECTIONS.map(() => {
      const text = new Text({ text: "", style: { fontSize: 20, fontWeight: "800" } });
      text.anchor.set(0.5);
      trickContainer.addChild(text);
      return text;
    });
    const popupContainer = new Container();
    const floatingTexts: FloatingText[] = [];

    const addPopup = (label: string, color: number, x: number, y: number): void => {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 18, fontWeight: "700" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(x, y);
      popupContainer.addChild(text);
      floatingTexts.push({ text, age: 0 });
    };

    world.onLanded = ({ isCompleted, points, combo: nextCombo }) => {
      const { width, height } = sizeRef.current;
      const { x, y } = rampPointAt(world.airSide, width, height);
      if (isCompleted) {
        addPopup(`+${points} COMBO x${nextCombo}`, TRICK_DONE_COLOR, x, y - 50);
      } else {
        addPopup("MISS", TRICK_FAILED_COLOR, x, y - 50);
      }
    };
    world.onBailed = () => {
      const { width, height } = sizeRef.current;
      addPopup("BAIL!", SKATER_WARNING_COLOR, width / 2, height * 0.45);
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
      app.stage.addChild(rampGraphics, skaterGraphics, trickContainer, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setLives(world.lives);
        setCombo(world.combo);
        setMissedCycleStreak(world.missedCycleStreak);
        setIsPumpWindowActive(
          !world.isAirborne && !world.isOver && Math.abs(world.position) <= PUMP_WINDOW,
        );
        setIsAirborne(world.isAirborne);
        setTrickSequence(world.trick?.sequence ?? []);
        setTrickProgress(world.trick?.progress ?? 0);
        setIsTrickFailed(world.trick?.isFailed ?? false);
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          rampGraphics.clear();
          const halfWidth = width * RAMP_HALF_WIDTH_RATIO;
          const steps = 40;
          rampGraphics.moveTo(width / 2 - halfWidth, rampPointAt(-1, width, height).y);
          for (let i = 1; i <= steps; i++) {
            const p = -1 + (2 * i) / steps;
            const point = rampPointAt(p, width, height);
            rampGraphics.lineTo(point.x, point.y);
          }
          rampGraphics.stroke({ width: 4, color: RAMP_COLOR, alpha: 0.9 });
          const lipY = rampPointAt(-1, width, height).y;
          rampGraphics
            .moveTo(width / 2 - halfWidth, lipY)
            .lineTo(width / 2 - halfWidth, lipY - 18)
            .stroke({ width: 4, color: RAMP_COLOR, alpha: 0.6 });
          rampGraphics
            .moveTo(width / 2 + halfWidth, lipY)
            .lineTo(width / 2 + halfWidth, lipY - 18)
            .stroke({ width: 4, color: RAMP_COLOR, alpha: 0.6 });

          let skaterX: number;
          let skaterY: number;
          if (world.isAirborne) {
            const base = rampPointAt(world.airSide, width, height);
            const progress =
              world.airTimeTotal > 0 ? 1 - world.airTimeRemaining / world.airTimeTotal : 0;
            const jumpHeight = JUMP_BASE_HEIGHT + world.airOvershoot * JUMP_HEIGHT_PER_OVERSHOOT;
            skaterX = base.x;
            skaterY = base.y - Math.sin(Math.PI * Math.min(1, Math.max(0, progress))) * jumpHeight;
          } else {
            const point = rampPointAt(world.position, width, height);
            skaterX = point.x;
            skaterY = point.y;
          }

          skaterGraphics.clear();
          const skaterColor = world.missedCycleStreak > 0 ? SKATER_WARNING_COLOR : SKATER_COLOR;
          skaterGraphics
            .circle(skaterX, skaterY - SKATER_RADIUS, SKATER_RADIUS)
            .fill({ color: skaterColor, alpha: 0.95 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.5 });

          const trick: TrickAttempt | null = world.trick;
          trickContainer.visible = world.isAirborne && !!trick;
          if (trick) {
            trickContainer.position.set(skaterX, skaterY - SKATER_RADIUS - 36);
            const totalWidth = (trick.sequence.length - 1) * 26;
            trick.sequence.forEach((direction, index) => {
              const glyphText = trickTexts[index];
              glyphText.visible = true;
              glyphText.text = TRICK_GLYPH[direction];
              glyphText.position.x = index * 26 - totalWidth / 2;
              const color = trick.isFailed
                ? TRICK_FAILED_COLOR
                : index < trick.progress
                  ? TRICK_DONE_COLOR
                  : index === trick.progress
                    ? TRICK_NEXT_COLOR
                    : TRICK_PENDING_COLOR;
              glyphText.style.fill = color;
            });
            for (let i = trick.sequence.length; i < trickTexts.length; i++) {
              trickTexts[i].visible = false;
            }
          }

          for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const entry = floatingTexts[i];
            entry.age += deltaSeconds;
            entry.text.position.y -= deltaSeconds * 30;
            entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
            if (entry.age >= POPUP_LIFETIME) {
              popupContainer.removeChild(entry.text);
              entry.text.destroy();
              floatingTexts.splice(i, 1);
            }
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: () => {
          if (loop.isPaused) return;
          world.pump();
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
          if (loop.isPaused) return;
          if (key === "enter") {
            world.pump();
          } else if (key === "arrowup" || key === "w") {
            world.trickInput("up");
          } else if (key === "arrowdown" || key === "s") {
            world.trickInput("down");
          } else if (key === "arrowleft" || key === "a") {
            world.trickInput("left");
          } else if (key === "arrowright" || key === "d") {
            world.trickInput("right");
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
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Vert Pump"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="vert-pump-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="vert-pump-canvas" />
        <div className={styles.hud}>
          <span className={styles.livesLabel} data-testid="vert-pump-lives">
            {"❤️".repeat(Math.max(0, lives))}
          </span>
          {combo >= 1 && (
            <span className={styles.combo} data-testid="vert-pump-combo">
              COMBO x{combo}
            </span>
          )}
        </div>
        <div
          className={styles.warning}
          data-testid="vert-pump-warning"
          data-active={missedCycleStreak > 0 ? "true" : "false"}
        >
          {missedCycleStreak > 0 ? `⚠ あと${MAX_MISSED_CYCLES - missedCycleStreak}回で落下` : ""}
        </div>
        <div
          className={styles.trickHint}
          data-testid="vert-pump-trick-hint"
          data-is-airborne={isAirborne ? "true" : "false"}
          data-sequence={trickSequence.join(",")}
          data-progress={trickProgress}
          data-is-failed={isTrickFailed ? "true" : "false"}
        >
          {isAirborne && trickSequence.length > 0
            ? `トリック: ${trickSequence.map((direction) => TRICK_GLYPH[direction]).join(" ")}`
            : ""}
        </div>
        <div className={styles.hint}>
          キャンバスタップ/クリックまたはPUMPで、中央付近を通るタイミングでポンプして勢いをつけよう。
          リップを越えると宙に浮き、出題された矢印の順に方向ボタンを押してトリックを決めろ。振れ幅を保てないと落下してライフが減る。
        </div>
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.pumpButton}
            data-testid="vert-pump-pump-button"
            data-in-window={isPumpWindowActive ? "true" : "false"}
            onPointerDown={handlePump}
          >
            PUMP
          </button>
          <div className={styles.trickPad}>
            <button
              type="button"
              className={`${styles.trickButton} ${styles.trickButtonUp}`}
              data-testid="vert-pump-trick-up"
              onPointerDown={() => handleTrick("up")}
            >
              ↑
            </button>
            <button
              type="button"
              className={`${styles.trickButton} ${styles.trickButtonLeft}`}
              data-testid="vert-pump-trick-left"
              onPointerDown={() => handleTrick("left")}
            >
              ←
            </button>
            <button
              type="button"
              className={`${styles.trickButton} ${styles.trickButtonDown}`}
              data-testid="vert-pump-trick-down"
              onPointerDown={() => handleTrick("down")}
            >
              ↓
            </button>
            <button
              type="button"
              className={`${styles.trickButton} ${styles.trickButtonRight}`}
              data-testid="vert-pump-trick-right"
              onPointerDown={() => handleTrick("right")}
            >
              →
            </button>
          </div>
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="vert-pump-gameover">
            <div className={styles.gameOverTitle}>滑落...</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="vert-pump-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
