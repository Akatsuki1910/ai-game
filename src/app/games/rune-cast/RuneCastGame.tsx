"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import type { RunePoint } from "./engine/runeShapes";
import { CRYSTAL_HP_MAX, RuneCastWorld, type RuneType, type Spirit } from "./engine/world";
import styles from "./RuneCastGame.module.scss";

const COLOR_BG_OUTER = 0x05030c;
const COLOR_CRYSTAL = 0x9ad7ff;
const COLOR_CRYSTAL_DAMAGED = 0xff6b6b;
const COLOR_TRAIL = 0xf2f3f5;
const COLOR_BANISH_LABEL = 0x7cf5c4;
const COLOR_BREACH_LABEL = 0xff6b6b;

const RUNE_COLORS: Record<RuneType, number> = {
  line: 0x6ee7ff,
  zigzag: 0x7cf5c4,
  loop: 0xffb454,
};

const RUNE_KEY_MAP: Record<string, RuneType> = {
  "1": "line",
  "2": "zigzag",
  "3": "loop",
};

interface FloatingLabel {
  text: Text;
  age: number;
  lifetime: number;
}

function drawRuneIcon(g: Graphics, type: RuneType, x: number, y: number, size: number): void {
  const color = RUNE_COLORS[type];
  if (type === "line") {
    g.moveTo(x - size, y)
      .lineTo(x + size, y)
      .stroke({ width: size * 0.4, color });
    return;
  }
  if (type === "zigzag") {
    g.moveTo(x - size, y - size * 0.6)
      .lineTo(x - size * 0.33, y + size * 0.6)
      .lineTo(x + size * 0.33, y - size * 0.6)
      .lineTo(x + size, y + size * 0.6)
      .stroke({ width: size * 0.32, color });
    return;
  }
  g.circle(x, y, size * 0.75).stroke({ width: size * 0.32, color });
}

function drawSpiritAt(g: Graphics, spirit: Spirit, x: number, y: number, radius: number): void {
  const color = RUNE_COLORS[spirit.runeType];
  const urgency = 1 - Math.max(0, Math.min(1, spirit.radial));
  g.circle(x, y, radius * (1.6 + urgency * 0.4)).fill({ color, alpha: 0.08 + urgency * 0.12 });
  g.circle(x, y, radius)
    .fill({ color: 0x1b1430, alpha: 0.92 })
    .stroke({ width: 2, color, alpha: 0.9 });
  drawRuneIcon(g, spirit.runeType, x, y, radius * 0.62);
}

export function RuneCastGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef(size);

  const worldRef = useRef<RuneCastWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const [score, setScore] = useState(0);
  const [crystalHp, setCrystalHp] = useState(CRYSTAL_HP_MAX);
  const [combo, setCombo] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    sizeRef.current = size;
  }, [size]);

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

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new RuneCastWorld();
    worldRef.current = world;

    const crystalGraphics = new Graphics();
    const spiritGraphics = new Graphics();
    const trailGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingLabels: FloatingLabel[] = [];

    let activePointerId: number | null = null;
    let gesturePoints: RunePoint[] = [];
    let crystalFlash = 0;

    const spawnLabel = (text: string, color: number, x: number, y: number) => {
      const label = new Text({ text, style: { fill: color, fontSize: 18, fontWeight: "700" } });
      label.anchor.set(0.5, 1);
      label.position.set(x, y);
      popupContainer.addChild(label);
      floatingLabels.push({ text: label, age: 0, lifetime: 0.9 });
    };

    const spiritScreenPosition = (spirit: Spirit) => {
      const { width, height } = sizeRef.current;
      const centerX = width / 2;
      const centerY = height / 2;
      const maxRadius = Math.min(width, height) * 0.44;
      return {
        x: centerX + Math.cos(spirit.angle) * spirit.radial * maxRadius,
        y: centerY + Math.sin(spirit.angle) * spirit.radial * maxRadius,
      };
    };

    world.onSpiritBanished = ({ spirit, combo: comboValue, points }) => {
      const { x, y } = spiritScreenPosition(spirit);
      const label = comboValue > 1 ? `+${points} COMBO x${comboValue}` : `+${points}`;
      spawnLabel(label, COLOR_BANISH_LABEL, x, y - 20);
    };
    world.onCrystalBreach = () => {
      crystalFlash = 1;
      const { width, height } = sizeRef.current;
      spawnLabel("-!", COLOR_BREACH_LABEL, width / 2, height / 2 - 30);
    };

    const castRuneIfActive = (type: RuneType) => {
      if (loopRef.current?.isPaused || world.isOver) return;
      world.castRune(type);
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: COLOR_BG_OUTER,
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
      app.stage.addChild(crystalGraphics, spiritGraphics, trailGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);
        setScore(world.score);
        setCrystalHp(Math.round(world.crystalHp));
        setCombo(world.combo);
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        crystalFlash = Math.max(0, crystalFlash - deltaSeconds * 2.5);

        crystalGraphics.clear();
        if (width > 0 && height > 0) {
          const hpRatio = world.crystalHp / CRYSTAL_HP_MAX;
          const baseColor = hpRatio > 0.3 ? COLOR_CRYSTAL : COLOR_CRYSTAL_DAMAGED;
          const crystalRadius = Math.min(width, height) * 0.075;
          crystalGraphics
            .circle(width / 2, height / 2, crystalRadius * 2.4)
            .fill({ color: baseColor, alpha: 0.08 + crystalFlash * 0.25 });
          crystalGraphics
            .circle(width / 2, height / 2, crystalRadius)
            .fill({ color: baseColor, alpha: 0.9 - crystalFlash * 0.3 })
            .stroke({ width: 3, color: 0xffffff, alpha: 0.5 });
        }

        spiritGraphics.clear();
        if (width > 0 && height > 0) {
          const spiritRadius = Math.max(10, Math.min(width, height) * 0.032);
          for (const spirit of world.spirits) {
            const { x, y } = spiritScreenPosition(spirit);
            drawSpiritAt(spiritGraphics, spirit, x, y, spiritRadius);
          }
        }

        trailGraphics.clear();
        if (gesturePoints.length > 1) {
          trailGraphics.moveTo(gesturePoints[0].x, gesturePoints[0].y);
          for (let i = 1; i < gesturePoints.length; i++) {
            trailGraphics.lineTo(gesturePoints[i].x, gesturePoints[i].y);
          }
          trailGraphics.stroke({ width: 4, color: COLOR_TRAIL, alpha: 0.85 });
        }

        for (let i = floatingLabels.length - 1; i >= 0; i--) {
          const entry = floatingLabels[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 28;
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
          if (activePointerId !== null || loopRef.current?.isPaused) return;
          activePointerId = pointer.id;
          gesturePoints = [{ x: pointer.x, y: pointer.y }];
        },
        onPointerMove: (pointer) => {
          if (pointer.id !== activePointerId) return;
          gesturePoints.push({ x: pointer.x, y: pointer.y });
        },
        onPointerUp: (pointer) => {
          if (pointer.id !== activePointerId) return;
          activePointerId = null;
          if (!loop.isPaused && !world.isOver) {
            world.castFromGesture(gesturePoints);
          }
          gesturePoints = [];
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
          const runeType = RUNE_KEY_MAP[key];
          if (runeType) castRuneIfActive(runeType);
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
    <GameShell
      title="Rune Cast"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="rune-cast-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="rune-cast-canvas" />
        <div className={styles.hud}>
          <div className={styles.hpChip} data-testid="rune-cast-hp">
            クリスタル {crystalHp}%
            <div className={styles.hpTrack}>
              <div
                className={styles.hpFill}
                style={{ width: `${Math.max(0, Math.min(100, crystalHp))}%` }}
                data-danger={crystalHp < 30}
              />
            </div>
          </div>
          <span className={styles.chip} data-testid="rune-cast-combo">
            コンボ x{combo}
          </span>
        </div>
        <div className={styles.hint}>
          頭上のしるしに合わせてドラッグで形を描く: ━ line / W zigzag / ○ loop
          （キーボードなら1/2/3キーで直接詠唱）。クリスタルに届く前に祓え。Space: 一時停止 / R:
          リセット
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="rune-cast-gameover">
            <div className={styles.gameOverTitle}>クリスタルが崩壊した…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="rune-cast-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
