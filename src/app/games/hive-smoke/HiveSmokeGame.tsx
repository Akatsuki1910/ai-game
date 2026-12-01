"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  AGGRESSION_SAFE_THRESHOLD,
  HARVESTABLE_MIN_FULLNESS,
  type HarvestResult,
  HiveSmokeWorld,
  START_LIFE,
} from "./engine/world";
import styles from "./HiveSmokeGame.module.scss";

const POPUP_LIFETIME = 1.0;
const KEY_TO_AXIS: Record<string, { dx: number; dy: number }> = {
  arrowleft: { dx: -1, dy: 0 },
  a: { dx: -1, dy: 0 },
  arrowright: { dx: 1, dy: 0 },
  d: { dx: 1, dy: 0 },
  arrowup: { dx: 0, dy: -1 },
  w: { dx: 0, dy: -1 },
  arrowdown: { dx: 0, dy: 1 },
  s: { dx: 0, dy: 1 },
};

interface FloatingPopup {
  text: Text;
  age: number;
}

function popupLabel(result: HarvestResult): string {
  if (result.outcome === "harvested") return `+${result.pointsEarned}`;
  if (result.outcome === "stung") return "STUNG!";
  return "empty";
}

function outcomeLabel(result: HarvestResult): string {
  if (result.outcome === "harvested") return `HARVESTED +${result.pointsEarned}`;
  if (result.outcome === "stung") return "STUNG!";
  return "EMPTY";
}

function outcomeColor(result: HarvestResult): number {
  if (result.outcome === "harvested") return 0xffe066;
  if (result.outcome === "stung") return 0xff6b6b;
  return 0x9aa0ac;
}

export function HiveSmokeGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [life, setLife] = useState(START_LIFE);
  const [combo, setCombo] = useState(0);
  const [lastOutcomeLabel, setLastOutcomeLabel] = useState("");
  const [hasWarning, setHasWarning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HiveSmokeWorld | null>(null);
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
    setHasWarning(false);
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
    const world = new HiveSmokeWorld(1, 1);
    worldRef.current = world;

    const cellGraphics = new Graphics();
    const smokerGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingPopups: FloatingPopup[] = [];
    let isHolding = false;
    let holdingPointerId: number | null = null;

    world.onHarvestResolved = (result) => {
      setLastOutcomeLabel(outcomeLabel(result));
      const text = new Text({
        text: popupLabel(result),
        style: {
          fill: outcomeColor(result),
          fontSize: result.outcome === "harvested" ? 24 : 20,
          fontWeight: "800",
        },
      });
      const cell = world.cells.find((c) => c.id === result.cellId);
      text.anchor.set(0.5, 1);
      text.position.set(cell?.x ?? world.width * 0.5, (cell?.y ?? world.height * 0.5) - 20);
      popupContainer.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x120f08,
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
      app.stage.addChild(cellGraphics, smokerGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        for (const key of Object.keys(KEY_TO_AXIS)) {
          if (!input.isKeyDown(key)) continue;
          const axis = KEY_TO_AXIS[key];
          world.moveSmokerBy(axis.dx, axis.dy, deltaSeconds);
        }

        world.step(deltaSeconds);
        setScore(world.score);
        setLife(world.life);
        setCombo(world.combo);
        setHasWarning(world.hasAggressiveCell);
        if (world.isOver) setIsOver(true);

        cellGraphics.clear();
        for (const cell of world.cells) {
          const warmth = Math.min(1, cell.aggression);
          const fillColor =
            cell.fullness < HARVESTABLE_MIN_FULLNESS
              ? 0x2a2015
              : warmth >= AGGRESSION_SAFE_THRESHOLD
                ? 0xd1495b
                : 0xffb454;
          const alpha =
            cell.fullness < HARVESTABLE_MIN_FULLNESS ? 0.35 : 0.55 + cell.fullness * 0.4;
          cellGraphics
            .circle(cell.x, cell.y, 30)
            .fill({ color: 0x3a2b17 })
            .circle(cell.x, cell.y, 30 * Math.max(0.3, cell.fullness))
            .fill({ color: fillColor, alpha })
            .circle(cell.x, cell.y, 30)
            .stroke({ width: 2, color: 0x6b4f2a });

          if (warmth > 0.05) {
            cellGraphics
              .circle(cell.x, cell.y, 36)
              .stroke({ width: 3, color: 0xff6b6b, alpha: warmth * 0.8 });
          }
        }

        smokerGraphics.clear();
        smokerGraphics
          .circle(world.smoker.x, world.smoker.y, isHolding ? 26 : 18)
          .fill({ color: 0xcfd6dd, alpha: 0.18 })
          .circle(world.smoker.x, world.smoker.y, 8)
          .fill({ color: 0xf2f3f5, alpha: 0.85 });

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
          if (loop.isPaused || holdingPointerId !== null) return;
          holdingPointerId = pointer.id;
          isHolding = true;
          world.moveSmokerTo(pointer.x, pointer.y);
        },
        onPointerMove: (pointer) => {
          if (loop.isPaused || pointer.id !== holdingPointerId) return;
          world.moveSmokerTo(pointer.x, pointer.y);
        },
        onPointerUp: (pointer) => {
          if (pointer.id !== holdingPointerId) return;
          holdingPointerId = null;
          isHolding = false;
          if (loop.isPaused) return;
          world.harvestAt(pointer.x, pointer.y);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            handleRestart();
          } else if (key === "enter") {
            if (!loop.isPaused) world.harvestAt(world.smoker.x, world.smoker.y);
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
  }, [handleRestart]);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    worldRef.current?.resize(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Hive Smoke"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="hive-smoke-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="hive-smoke-canvas" />
        <div className={styles.hud}>
          <span className={styles.life} data-testid="hive-smoke-life">
            LIFE {life}/{START_LIFE}
          </span>
          {combo > 0 && (
            <span className={styles.combo} data-testid="hive-smoke-combo">
              COMBO {combo}
            </span>
          )}
          {hasWarning && (
            <span className={styles.warning} data-testid="hive-smoke-warning">
              ハチが警戒中！
            </span>
          )}
        </div>
        <div className={styles.hint}>
          ドラッグ/長押しで煙を巣穴に当てて警戒度を下げ、落ち着いたところで離すと収穫。警戒したまま収穫を試みると刺されてライフが減る。
        </div>
        {lastOutcomeLabel && (
          <div className={styles.lastOutcome} data-testid="hive-smoke-last-outcome">
            {lastOutcomeLabel}
          </div>
        )}
        {isOver && (
          <div className={styles.gameOver} data-testid="hive-smoke-gameover">
            <div className={styles.gameOverTitle}>養蜂終了</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="hive-smoke-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
