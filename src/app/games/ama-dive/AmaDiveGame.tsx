"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import styles from "./AmaDiveGame.module.scss";
import { AmaDiveWorld, OXYGEN_MAX } from "./engine/world";

const COLOR_DEEP_WATER = 0x041226;
const COLOR_SHALLOW_WATER = 0x0c3a52;
const COLOR_SURFACE_LINE = 0x6ee7ff;
const COLOR_DIVER = 0xf2d9b1;
const COLOR_DIVER_STUNNED = 0xff8f8f;
const COLOR_PEARL = 0xfdf6ec;
const COLOR_JELLYFISH = 0xff6b9d;

const MOVE_KEYS: Record<string, { dx: number; dy: number }> = {
  arrowup: { dx: 0, dy: -1 },
  arrowdown: { dx: 0, dy: 1 },
  arrowleft: { dx: -1, dy: 0 },
  arrowright: { dx: 1, dy: 0 },
  w: { dx: 0, dy: -1 },
  s: { dx: 0, dy: 1 },
  a: { dx: -1, dy: 0 },
  d: { dx: 1, dy: 0 },
};

interface FloatingLabel {
  text: Text;
  age: number;
  lifetime: number;
}

function drawDiverShape(g: Graphics, radius: number, isStunned: boolean): void {
  g.clear();
  const color = isStunned ? COLOR_DIVER_STUNNED : COLOR_DIVER;
  g.circle(0, 0, radius).fill({ color, alpha: 0.95 }).stroke({
    width: 2,
    color: 0xffffff,
    alpha: 0.5,
  });
  g.circle(-radius * 0.35, -radius * 0.25, radius * 0.22).fill({
    color: 0xffffff,
    alpha: 0.6,
  });
}

function drawPearlShape(g: Graphics, radius: number): void {
  g.clear();
  g.circle(0, 0, radius * 1.8).fill({ color: COLOR_PEARL, alpha: 0.14 });
  g.circle(0, 0, radius)
    .fill({ color: COLOR_PEARL, alpha: 0.95 })
    .stroke({ width: 1, color: 0xffffff, alpha: 0.6 });
}

function drawJellyfishShape(g: Graphics, radius: number): void {
  g.clear();
  g.ellipse(0, 0, radius, radius * 0.75).fill({ color: COLOR_JELLYFISH, alpha: 0.8 });
  for (let i = -1; i <= 1; i++) {
    g.moveTo(i * radius * 0.4, radius * 0.5)
      .lineTo(i * radius * 0.4 + i * 3, radius * 1.3)
      .stroke({ width: 2, color: COLOR_JELLYFISH, alpha: 0.5 });
  }
}

export function AmaDiveGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [oxygen, setOxygen] = useState(OXYGEN_MAX);
  const [carriedValue, setCarriedValue] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<AmaDiveWorld | null>(null);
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
    setOxygen(OXYGEN_MAX);
    setCarriedValue(0);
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
    const world = new AmaDiveWorld(1, 1);
    worldRef.current = world;

    const backgroundGraphics = new Graphics();
    const surfaceLineGraphics = new Graphics();
    const jellyfishGraphics = new Map<number, Graphics>();
    const pearlGraphics = new Map<number, Graphics>();
    const diverGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingLabels: FloatingLabel[] = [];
    const jellyfishLayer = new Container();
    const pearlLayer = new Container();
    let drawnWidth = -1;
    let drawnHeight = -1;
    let activePointerId: number | null = null;
    const heldKeys = new Set<string>();

    function applyMoveKeys(): void {
      let dx = 0;
      let dy = 0;
      for (const key of heldKeys) {
        const dir = MOVE_KEYS[key];
        if (!dir) continue;
        dx += dir.dx;
        dy += dir.dy;
      }
      world.setThrust(dx, dy);
    }

    function spawnLabel(x: number, y: number, label: string, color: number): void {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 16, fontWeight: "700" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(x, y);
      popupContainer.addChild(text);
      floatingLabels.push({ text, age: 0, lifetime: 1.0 });
    }

    world.onPearlCollected = ({ pearl }) => {
      spawnLabel(pearl.x, pearl.y, `+${pearl.value}`, 0xffe066);
    };
    world.onBanked = ({ value }) => {
      spawnLabel(world.diver.x, world.diver.y - world.diver.radius, `+${value} 水揚げ!`, 0x6ee7ff);
    };
    world.onStung = ({ oxygenLost }) => {
      spawnLabel(world.diver.x, world.diver.y - world.diver.radius, `-${oxygenLost}`, 0xff6b6b);
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: COLOR_DEEP_WATER,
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
        backgroundGraphics,
        surfaceLineGraphics,
        pearlLayer,
        jellyfishLayer,
        diverGraphics,
        popupContainer,
      );
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);
        setScore(Math.floor(world.score));
        setOxygen(world.oxygen);
        setCarriedValue(Math.floor(world.carriedValue));
        if (world.isOver) setIsOver(true);

        if (drawnWidth !== world.width || drawnHeight !== world.height) {
          drawnWidth = world.width;
          drawnHeight = world.height;
          backgroundGraphics
            .clear()
            .rect(0, 0, world.width, world.height)
            .fill({ color: COLOR_DEEP_WATER })
            .rect(0, 0, world.width, world.surfaceY)
            .fill({ color: COLOR_SHALLOW_WATER, alpha: 0.7 });
          surfaceLineGraphics
            .clear()
            .moveTo(0, world.surfaceY)
            .lineTo(world.width, world.surfaceY)
            .stroke({ width: 2, color: COLOR_SURFACE_LINE, alpha: 0.5 });
        }

        const livePearlIds = new Set(world.pearls.map((p) => p.id));
        for (const [id, graphic] of pearlGraphics) {
          if (!livePearlIds.has(id)) {
            pearlLayer.removeChild(graphic);
            graphic.destroy();
            pearlGraphics.delete(id);
          }
        }
        for (const pearl of world.pearls) {
          let graphic = pearlGraphics.get(pearl.id);
          if (!graphic) {
            graphic = new Graphics();
            drawPearlShape(graphic, pearl.radius);
            pearlLayer.addChild(graphic);
            pearlGraphics.set(pearl.id, graphic);
          }
          graphic.position.set(pearl.x, pearl.y);
        }

        const liveJellyfishIds = new Set(world.jellyfish.map((j) => j.id));
        for (const [id, graphic] of jellyfishGraphics) {
          if (!liveJellyfishIds.has(id)) {
            jellyfishLayer.removeChild(graphic);
            graphic.destroy();
            jellyfishGraphics.delete(id);
          }
        }
        for (const jelly of world.jellyfish) {
          let graphic = jellyfishGraphics.get(jelly.id);
          if (!graphic) {
            graphic = new Graphics();
            drawJellyfishShape(graphic, jelly.radius);
            jellyfishLayer.addChild(graphic);
            jellyfishGraphics.set(jelly.id, graphic);
          }
          graphic.position.set(jelly.x, jelly.y);
        }

        drawDiverShape(diverGraphics, world.diver.radius, world.diver.invulnerableSeconds > 0);
        diverGraphics.position.set(world.diver.x, world.diver.y);

        for (let i = floatingLabels.length - 1; i >= 0; i--) {
          const entry = floatingLabels[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 26;
          entry.text.alpha = Math.max(0, 1 - entry.age / entry.lifetime);
          if (entry.age >= entry.lifetime) {
            popupContainer.removeChild(entry.text);
            entry.text.destroy();
            floatingLabels.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          if (activePointerId !== null) return;
          activePointerId = pointer.id;
          world.setThrustTowardStagePoint(pointer.x, pointer.y);
        },
        onPointerMove: (pointer) => {
          if (pointer.id !== activePointerId) return;
          world.setThrustTowardStagePoint(pointer.x, pointer.y);
        },
        onPointerUp: (pointer) => {
          if (pointer.id !== activePointerId) return;
          activePointerId = null;
          world.setThrust(0, 0);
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
          if (key in MOVE_KEYS) {
            heldKeys.add(key);
            applyMoveKeys();
          }
        },
        onKeyUp: (key) => {
          if (key in MOVE_KEYS) {
            heldKeys.delete(key);
            applyMoveKeys();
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

  const oxygenRatio = Math.max(0, Math.min(1, oxygen / OXYGEN_MAX));
  const oxygenColor = oxygenRatio < 0.25 ? "#ff6b6b" : oxygenRatio < 0.5 ? "#ffb454" : undefined;

  return (
    <GameShell title="Ama Dive" score={score} isPaused={isPaused} onTogglePause={handleTogglePause}>
      <div ref={stageRef} className={styles.stageInner} data-testid="ama-dive-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="ama-dive-canvas" />
        <div className={styles.hud}>
          <div className={styles.oxygenRow} data-testid="ama-dive-oxygen">
            酸素 {Math.round(oxygen)}%
            <span className={styles.oxygenTrack}>
              <span
                className={styles.oxygenFill}
                style={{ transform: `scaleX(${oxygenRatio})`, backgroundColor: oxygenColor }}
              />
            </span>
          </div>
          {carriedValue > 0 && (
            <div className={styles.carried} data-testid="ama-dive-carried">
              持ち帰り中 +{carriedValue}（水面に戻ると水揚げ）
            </div>
          )}
        </div>
        <div className={styles.hint}>
          ドラッグ/長押しした方向へ泳ぐ。深く潜るほど酸素の消費が速くなる。水面(水色の線)に戻ると酸素が回復し、持ち帰った真珠が得点になる。クラゲに触れると酸素が減る。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="ama-dive-gameover">
            <div className={styles.gameOverTitle}>酸欠で意識が遠のいた…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="ama-dive-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
