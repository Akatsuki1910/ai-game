"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  type DeliverEvent,
  MAX_QUEUE,
  type OverflowEvent,
  type StationShape,
  TransitWorld,
} from "./engine/world";
import styles from "./TransitPulseGame.module.scss";

const SHAPE_HEX = {
  circle: 0x5ec8ff,
  square: 0xffb454,
  triangle: 0x6ee7b8,
} as const satisfies Record<StationShape, number>;

const SHAPE_CSS = {
  circle: "#5ec8ff",
  square: "#ffb454",
  triangle: "#6ee7b8",
} as const satisfies Record<StationShape, string>;

const SHAPE_GLYPH = {
  circle: "●",
  square: "■",
  triangle: "▲",
} as const satisfies Record<StationShape, string>;

/** 駅の配置(画面サイズに対する比率)。engineのSTATION_SHAPE_SEQUENCEと添字を揃える。 */
const STATION_POSITIONS: readonly { xRatio: number; yRatio: number }[] = [
  { xRatio: 0.22, yRatio: 0.26 },
  { xRatio: 0.78, yRatio: 0.22 },
  { xRatio: 0.5, yRatio: 0.52 },
  { xRatio: 0.22, yRatio: 0.78 },
  { xRatio: 0.78, yRatio: 0.78 },
  { xRatio: 0.5, yRatio: 0.12 },
  { xRatio: 0.92, yRatio: 0.5 },
];

const HIT_PADDING = 18;
const LINE_COLOR = 0x6ee7ff;
const TRAIN_COLOR = 0xffffff;
const WARNING_COLOR = 0xff6b6b;
const POPUP_LIFETIME = 0.9;

interface Point {
  x: number;
  y: number;
}

function stationRadius(width: number, height: number): number {
  const shortest = Math.min(width, height);
  return Math.min(26, Math.max(14, shortest * 0.038));
}

function stationPosition(index: number, width: number, height: number): Point {
  const ratio = STATION_POSITIONS[index] ?? STATION_POSITIONS[STATION_POSITIONS.length - 1];
  return { x: width * ratio.xRatio, y: height * ratio.yRatio };
}

function findStationAt(
  world: TransitWorld,
  x: number,
  y: number,
  width: number,
  height: number,
): number | null {
  const radius = stationRadius(width, height) + HIT_PADDING;
  for (const station of world.stations) {
    const pos = stationPosition(station.index, width, height);
    if (Math.hypot(pos.x - x, pos.y - y) <= radius) return station.index;
  }
  return null;
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function trainPixelPosition(world: TransitWorld, width: number, height: number): Point | null {
  const line = world.line;
  const train = world.train;
  if (line.length < 2 || train.phase === "idle") return null;
  const from = stationPosition(line[train.lineIndex], width, height);
  if (train.phase === "dwell") return from;
  const to = stationPosition(line[train.targetLineIndex], width, height);
  const progress = train.duration > 0 ? 1 - train.timer / train.duration : 1;
  return lerp(from, to, Math.min(1, Math.max(0, progress)));
}

function drawShape(graphics: Graphics, shape: StationShape, x: number, y: number, r: number): void {
  if (shape === "circle") {
    graphics.circle(x, y, r);
    return;
  }
  if (shape === "square") {
    const side = r * 1.6;
    graphics.rect(x - side / 2, y - side / 2, side, side);
    return;
  }
  const h = r * 1.7;
  graphics.poly([x, y - h * 0.62, x + h * 0.58, y + h * 0.45, x - h * 0.58, y + h * 0.45], true);
}

interface DragState {
  fromIndex: number;
  x: number;
  y: number;
}

interface StationSnapshot {
  index: number;
  shape: StationShape;
  waiting: number;
  inLine: boolean;
  canStart: boolean;
}

interface FloatingPopup {
  text: Text;
  age: number;
}

export function TransitPulseGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [deliveries, setDeliveries] = useState(0);
  const [stationSnapshots, setStationSnapshots] = useState<StationSnapshot[]>([]);
  const [lineSequence, setLineSequence] = useState<readonly number[]>([]);
  const [onboardCount, setOnboardCount] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<TransitWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    world.reset();
    setIsOver(false);
    setScore(0);
    setDeliveries(0);
    setOnboardCount(0);
    setLineSequence([]);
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
    const world = new TransitWorld();
    worldRef.current = world;

    const lineGraphics = new Graphics();
    const stationGraphics = new Graphics();
    const trainGraphics = new Graphics();
    const popupHost = new Container();
    const floatingPopups: FloatingPopup[] = [];
    const draggingByPointer = new Map<number, DragState>();
    let heldStationIndex: number | null = null;
    let snapshotSignature = "";
    let lineSignature = "";

    const spawnPopup = (label: string, color: number, x: number, y: number): void => {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 15, fontWeight: "700" },
      });
      text.anchor.set(0.5, 0.5);
      text.position.set(x, y);
      popupHost.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    world.onDeliver = ({ stationIndex, count }: DeliverEvent) => {
      const { width, height } = sizeRef.current;
      if (width === 0 || height === 0) return;
      const pos = stationPosition(stationIndex, width, height);
      spawnPopup(`+${count * 100}`, SHAPE_HEX[world.stations[stationIndex].shape], pos.x, pos.y);
    };
    world.onOverflow = ({ stationIndex }: OverflowEvent) => {
      const { width, height } = sizeRef.current;
      if (width === 0 || height === 0) return;
      const pos = stationPosition(stationIndex, width, height);
      spawnPopup("満員!", WARNING_COLOR, pos.x, pos.y - stationRadius(width, height) - 16);
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0a0b12,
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
      app.stage.addChild(lineGraphics, stationGraphics, trainGraphics, popupHost);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        if (world.isOver) setIsOver(true);

        const signature = world.stations
          .map((station) => `${station.index}:${station.shape}:${station.waiting.length}`)
          .join(",");
        if (signature !== snapshotSignature) {
          snapshotSignature = signature;
          setStationSnapshots(
            world.stations.map((station) => ({
              index: station.index,
              shape: station.shape,
              waiting: station.waiting.length,
              inLine: world.line.includes(station.index),
              canStart: world.canStartFrom(station.index),
            })),
          );
          setDeliveries(world.deliveryCount);
        }

        const lineSig = world.line.join(",");
        if (lineSig !== lineSignature) {
          lineSignature = lineSig;
          setLineSequence(world.line);
        }

        setOnboardCount(world.onboardCount);

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          const radius = stationRadius(width, height);

          lineGraphics.clear();
          if (world.line.length >= 2) {
            const points = world.line.map((index) => stationPosition(index, width, height));
            lineGraphics.moveTo(points[0].x, points[0].y);
            for (const point of points.slice(1)) lineGraphics.lineTo(point.x, point.y);
            lineGraphics.stroke({ width: 6, color: LINE_COLOR, alpha: 0.55 });
          }
          for (const drag of draggingByPointer.values()) {
            const from = stationPosition(drag.fromIndex, width, height);
            lineGraphics
              .moveTo(from.x, from.y)
              .lineTo(drag.x, drag.y)
              .stroke({ width: 4, color: LINE_COLOR, alpha: 0.85 });
          }

          stationGraphics.clear();
          const reachable = new Set(world.line.map((index) => world.stations[index].shape));
          for (const station of world.stations) {
            const pos = stationPosition(station.index, width, height);
            const inLine = world.line.includes(station.index);
            const isDraggable = world.canStartFrom(station.index);
            const isNearFull = station.waiting.length >= MAX_QUEUE - 1;

            if (isDraggable) {
              const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 2.4 + station.index);
              stationGraphics
                .circle(pos.x, pos.y, radius + 8 + pulse * 4)
                .stroke({ width: 2, color: 0xffffff, alpha: 0.2 + pulse * 0.25 });
            }
            drawShape(stationGraphics, station.shape, pos.x, pos.y, radius);
            stationGraphics
              .fill({ color: SHAPE_HEX[station.shape], alpha: inLine ? 0.95 : 0.4 })
              .stroke({
                width: 2,
                color: isNearFull ? WARNING_COLOR : 0xffffff,
                alpha: isNearFull ? 0.95 : 0.6,
              });
            if (heldStationIndex === station.index) {
              stationGraphics
                .circle(pos.x, pos.y, radius + 16)
                .stroke({ width: 3, color: 0xffffff, alpha: 0.8 });
            }

            for (let i = 0; i < station.waiting.length; i++) {
              const destination = station.waiting[i];
              const markRadius = Math.max(3, radius * 0.16);
              const spacing = markRadius * 2.4;
              const startX = pos.x - (spacing * (station.waiting.length - 1)) / 2;
              const markX = startX + i * spacing;
              const markY = pos.y - radius - markRadius - 6;
              const isReachable = reachable.has(destination);
              stationGraphics
                .circle(markX, markY, markRadius)
                .fill({ color: SHAPE_HEX[destination], alpha: isReachable ? 0.95 : 0.35 })
                .stroke({ width: 1, color: 0xffffff, alpha: isReachable ? 0.7 : 0.2 });
            }
          }

          trainGraphics.clear();
          const trainPos = trainPixelPosition(world, width, height);
          if (trainPos) {
            trainGraphics
              .circle(trainPos.x, trainPos.y, radius * 0.55)
              .fill({ color: TRAIN_COLOR, alpha: 0.95 })
              .stroke({ width: 2, color: LINE_COLOR, alpha: 0.9 });
            if (world.onboardCount > 0) {
              trainGraphics
                .circle(trainPos.x, trainPos.y, radius * 0.55 + 6)
                .stroke({ width: 2, color: LINE_COLOR, alpha: 0.5 });
            }
          }

          for (let i = floatingPopups.length - 1; i >= 0; i--) {
            const entry = floatingPopups[i];
            entry.age += deltaSeconds;
            entry.text.position.y -= deltaSeconds * 24;
            entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
            if (entry.age >= POPUP_LIFETIME) {
              popupHost.removeChild(entry.text);
              entry.text.destroy();
              floatingPopups.splice(i, 1);
            }
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          const { width, height } = sizeRef.current;
          if (width === 0 || height === 0) return;
          const index = findStationAt(world, pointer.x, pointer.y, width, height);
          if (index !== null && world.canStartFrom(index)) {
            draggingByPointer.set(pointer.id, { fromIndex: index, x: pointer.x, y: pointer.y });
            heldStationIndex = null;
          }
        },
        onPointerMove: (pointer) => {
          const drag = draggingByPointer.get(pointer.id);
          if (!drag) return;
          drag.x = pointer.x;
          drag.y = pointer.y;
        },
        onPointerUp: (pointer) => {
          const drag = draggingByPointer.get(pointer.id);
          draggingByPointer.delete(pointer.id);
          if (!drag) return;
          const { width, height } = sizeRef.current;
          if (width === 0 || height === 0) return;
          const toIndex = findStationAt(world, pointer.x, pointer.y, width, height);
          if (toIndex !== null) world.extendLine(drag.fromIndex, toIndex);
        },
        onKeyDown: (key) => {
          if (loop.isPaused && key !== " ") return;
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            world.reset();
            heldStationIndex = null;
            setIsOver(false);
            return;
          }
          if (/^[1-7]$/.test(key)) {
            const index = Number(key) - 1;
            if (!world.stations[index]) return;
            if (heldStationIndex === null) {
              if (world.canStartFrom(index)) heldStationIndex = index;
            } else if (heldStationIndex === index) {
              heldStationIndex = null;
            } else {
              world.extendLine(heldStationIndex, index);
              heldStationIndex = null;
            }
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
      title="Transit Pulse"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="transit-pulse-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="transit-pulse-canvas" />
        <div className={styles.hint}>
          駅(端)からドラッグして別の駅へ繋ぎ、路線を伸ばそう。電車は届け先の形(●■▲)の駅が
          路線に含まれる乗客だけを運べる。駅に乗客が溜まりすぎるとゲームオーバー。
        </div>
        <div className={styles.hud}>
          <span
            className={styles.stat}
            data-testid="transit-pulse-deliveries"
            data-count={deliveries}
          >
            届けた人数 {deliveries}
          </span>
          <span
            className={styles.stat}
            data-testid="transit-pulse-train"
            data-onboard={onboardCount}
            data-line-length={lineSequence.length}
          >
            電車 乗客{onboardCount}人
          </span>
        </div>
        <div
          className={styles.panel}
          data-testid="transit-pulse-line"
          data-sequence={lineSequence.join(",")}
        >
          <span className={styles.panelLabel}>路線</span>
          {lineSequence.length === 0 ? (
            <span className={styles.panelEmpty}>未接続</span>
          ) : (
            lineSequence.map((stationIndex, order) => (
              <span key={stationIndex} className={styles.panelChip}>
                {order > 0 && "→"}
                <span
                  style={{ color: SHAPE_CSS[stationSnapshots[stationIndex]?.shape ?? "circle"] }}
                >
                  {SHAPE_GLYPH[stationSnapshots[stationIndex]?.shape ?? "circle"]}
                  {stationIndex + 1}
                </span>
              </span>
            ))
          )}
        </div>
        <div className={styles.stations}>
          {stationSnapshots.map((station) => (
            <span
              key={station.index}
              className={styles.stationChip}
              data-testid={`transit-pulse-station-${station.index}`}
              data-shape={station.shape}
              data-waiting={station.waiting}
              data-in-line={station.inLine}
              data-can-start={station.canStart}
              style={{ borderColor: SHAPE_CSS[station.shape] }}
              title={`駅${station.index + 1} (${station.shape}) 待ち${station.waiting}人`}
            >
              <span style={{ color: SHAPE_CSS[station.shape] }}>{SHAPE_GLYPH[station.shape]}</span>
              {station.index + 1}: {station.waiting}
            </span>
          ))}
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="transit-pulse-gameover">
            <div className={styles.gameOverTitle}>ネットワーク崩壊</div>
            <div className={styles.gameOverScore}>届けた人数 {deliveries}</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="transit-pulse-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
