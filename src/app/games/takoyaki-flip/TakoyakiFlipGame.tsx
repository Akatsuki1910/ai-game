"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  type BurnEvent,
  type FlipResult,
  GOOD_WINDOW,
  REQUIRED_FLIPS,
  START_LIFE,
  TakoyakiFlipWorld,
} from "./engine/world";
import styles from "./TakoyakiFlipGame.module.scss";

const POPUP_LIFETIME = 0.9;
const RAW_COLOR = { r: 0xf5, g: 0xe6, b: 0xc8 };
const GOLDEN_COLOR = { r: 0xd9, g: 0xa2, b: 0x4b };
const OVER_COLOR = { r: 0x5a, g: 0x33, b: 0x18 };
const NUMBER_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

interface FloatingPopup {
  text: Text;
  age: number;
}

function lerpChannel(from: number, to: number, t: number): number {
  return Math.round(from + (to - from) * t);
}

function packColor(color: { r: number; g: number; b: number }): number {
  return (color.r << 16) | (color.g << 8) | color.b;
}

function lerpColor(
  from: { r: number; g: number; b: number },
  to: { r: number; g: number; b: number },
  t: number,
): number {
  return packColor({
    r: lerpChannel(from.r, to.r, t),
    g: lerpChannel(from.g, to.g, t),
    b: lerpChannel(from.b, to.b, t),
  });
}

function holeFillColor(doneness: number): number {
  const [goodStart, goodEnd] = GOOD_WINDOW;
  if (doneness <= goodStart) {
    return lerpColor(RAW_COLOR, GOLDEN_COLOR, goodStart <= 0 ? 1 : doneness / goodStart);
  }
  if (doneness <= goodEnd) {
    return packColor(GOLDEN_COLOR);
  }
  const t = (doneness - goodEnd) / (1 - goodEnd);
  return lerpColor(GOLDEN_COLOR, OVER_COLOR, t);
}

function outcomeLabel(result: FlipResult): string {
  if (result.outcome === "completed") return `完成! +${result.pointsEarned}`;
  if (result.outcome === "flipped") return `+${result.pointsEarned}`;
  return "早い!";
}

function outcomeColor(result: FlipResult): number {
  if (result.outcome === "completed") return 0xffe066;
  if (result.outcome === "flipped") return 0x9adbff;
  return 0xff6b6b;
}

export function TakoyakiFlipGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [life, setLife] = useState(START_LIFE);
  const [combo, setCombo] = useState(0);
  const [lastOutcomeLabel, setLastOutcomeLabel] = useState("");
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<TakoyakiFlipWorld | null>(null);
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
    setScore(0);
    setLife(START_LIFE);
    setCombo(0);
    setLastOutcomeLabel("");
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
    const world = new TakoyakiFlipWorld(1, 1);
    worldRef.current = world;

    const holeGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingPopups: FloatingPopup[] = [];

    const pushPopup = (label: string, color: number, x: number, y: number) => {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 18, fontWeight: "800" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(x, y);
      popupContainer.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    world.onFlipResolved = (result: FlipResult) => {
      setLastOutcomeLabel(outcomeLabel(result));
      const hole = world.holes.find((h) => h.id === result.holeId);
      pushPopup(
        outcomeLabel(result),
        outcomeColor(result),
        hole?.x ?? world.width * 0.5,
        (hole?.y ?? world.height * 0.5) - world.getHoleRadius(),
      );
    };

    world.onBurned = (event: BurnEvent) => {
      setLastOutcomeLabel("焦げた!");
      const hole = world.holes.find((h) => h.id === event.holeId);
      pushPopup(
        "焦げた!",
        0xff6b6b,
        hole?.x ?? world.width * 0.5,
        (hole?.y ?? world.height * 0.5) - world.getHoleRadius(),
      );
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x1c130c,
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
      app.stage.addChild(holeGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);
        setScore(world.score);
        setLife(world.life);
        setCombo(world.combo);
        if (world.isOver) setIsOver(true);

        const holeRadius = world.getHoleRadius();
        holeGraphics.clear();
        for (const hole of world.holes) {
          if (!hole.isActive) {
            holeGraphics
              .circle(hole.x, hole.y, holeRadius)
              .fill({ color: 0x2a1d10, alpha: 0.6 })
              .stroke({ width: 2, color: 0x4a3420, alpha: 0.5 });
            continue;
          }

          const isReady = hole.doneness >= GOOD_WINDOW[0] && hole.doneness <= GOOD_WINDOW[1];
          holeGraphics
            .circle(hole.x, hole.y, holeRadius)
            .fill({ color: 0x120d08 })
            .circle(hole.x, hole.y, holeRadius * 0.82)
            .fill({ color: holeFillColor(hole.doneness) });

          if (isReady) {
            holeGraphics
              .circle(hole.x, hole.y, holeRadius + 5)
              .stroke({ width: 3, color: 0xffe066, alpha: 0.85 });
          } else if (hole.doneness > GOOD_WINDOW[1]) {
            holeGraphics
              .circle(hole.x, hole.y, holeRadius + 5)
              .stroke({ width: 3, color: 0xff6b6b, alpha: 0.6 });
          }

          const dotRadius = holeRadius * 0.1;
          const dotsWidth = (REQUIRED_FLIPS - 1) * dotRadius * 3;
          for (let i = 0; i < REQUIRED_FLIPS; i++) {
            const dotX = hole.x - dotsWidth / 2 + i * dotRadius * 3;
            const dotY = hole.y + holeRadius + dotRadius * 2;
            holeGraphics
              .circle(dotX, dotY, dotRadius)
              .fill({ color: i < hole.flips ? 0xffe066 : 0x4a3420, alpha: 0.9 });
          }
        }

        for (let i = floatingPopups.length - 1; i >= 0; i--) {
          const entry = floatingPopups[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 26;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            popupContainer.removeChild(entry.text);
            entry.text.destroy();
            floatingPopups.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          if (loop.isPaused) return;
          world.flipAt(pointer.x, pointer.y);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            handleRestart();
            return;
          }
          if (loop.isPaused) return;
          const index = NUMBER_KEYS.indexOf(key);
          if (index === -1) return;
          const hole = world.holes[index];
          if (hole) world.flipAt(hole.x, hole.y);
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
  }, [handleRestart]);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    worldRef.current?.resize(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Takoyaki Flip"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="takoyaki-flip-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="takoyaki-flip-canvas" />
        <div className={styles.hud}>
          <span className={styles.life} data-testid="takoyaki-flip-life">
            LIFE {life}/{START_LIFE}
          </span>
          {combo > 0 && (
            <span className={styles.combo} data-testid="takoyaki-flip-combo">
              COMBO {combo}
            </span>
          )}
        </div>
        <div className={styles.hint}>
          焼け具合が金色の窓に入ったらクリック/タップで返そう。{REQUIRED_FLIPS}
          回返し切れば1個完成。焼きすぎて焦がすとライフが減る。完成を重ねるほど穴が増え、進みも速くなる。
        </div>
        {lastOutcomeLabel && (
          <div className={styles.lastOutcome} data-testid="takoyaki-flip-last-outcome">
            {lastOutcomeLabel}
          </div>
        )}
        {isOver && (
          <div className={styles.gameOver} data-testid="takoyaki-flip-gameover">
            <div className={styles.gameOverTitle}>営業終了</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="takoyaki-flip-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
