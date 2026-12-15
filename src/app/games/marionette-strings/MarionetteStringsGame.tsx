"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { type KnotNode, LIVES_START, MarionetteWorld } from "./engine/world.ts";
import styles from "./MarionetteStringsGame.module.scss";

const KNOT_COLOR = 0x6ee7ff;
const KNOT_SELECTED_COLOR = 0xffe066;
const STRING_COLOR = 0xf2f3f5;
const STRING_CROSSING_COLOR = 0xff6b6b;
const SELECT_MOVE_SPEED = 260;
const POPUP_LIFETIME = 1;

interface FloatingPopup {
  readonly text: Text;
  age: number;
}

/**
 * 結び目1つぶんの、テスト可能にするための透明なDOMマーカー。
 * pointer-events を持たせず見た目にも影響しないが、現在位置(x,y)と
 * 「ほどけた状態」の基準位置(targetX,targetY)を data 属性で公開することで、
 * canvas描画だけでは掴めない「実際の画面操作でパズルを解き切る」ストーリーテストを可能にする。
 */
interface KnotMarkerView {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly targetX: number;
  readonly targetY: number;
}

export function MarionetteStringsGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [lives, setLives] = useState(LIVES_START);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [crossingCount, setCrossingCount] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [nodeMarkers, setNodeMarkers] = useState<readonly KnotMarkerView[]>([]);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<MarionetteWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const syncNodeMarkersRef = useRef<() => void>(() => {});

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    world.reset();
    setIsOver(false);
    setScore(world.score);
    setRound(world.round);
    setLives(world.lives);
    setTimeRemaining(Math.ceil(world.timeRemaining));
    setCrossingCount(world.crossingCount);
    syncNodeMarkersRef.current();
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
    const world = new MarionetteWorld(1, 1);
    worldRef.current = world;

    const stringsGraphics = new Graphics();
    const knotsGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingPopups: FloatingPopup[] = [];
    const draggingByPointer = new Map<number, number>();
    let selectedNodeId: number | null = world.nodes[0]?.id ?? null;

    const syncNodeMarkers = (): void => {
      const referenceById = new Map(world.referenceLayout.map((n) => [n.id, n] as const));
      setNodeMarkers(
        world.nodes.map((node) => {
          const reference = referenceById.get(node.id);
          return {
            id: node.id,
            x: node.x,
            y: node.y,
            radius: node.radius,
            targetX: reference?.x ?? node.x,
            targetY: reference?.y ?? node.y,
          };
        }),
      );
    };
    syncNodeMarkersRef.current = syncNodeMarkers;

    const spawnPopup = (text: string, x: number, y: number, color: number): void => {
      const label = new Text({
        text,
        style: { fill: color, fontSize: 18, fontWeight: "700" },
      });
      label.anchor.set(0.5, 1);
      label.position.set(x, y);
      popupContainer.addChild(label);
      floatingPopups.push({ text: label, age: 0 });
    };

    world.onRoundCleared = ({ bonus }) => {
      syncNodeMarkers();
      const cx = world.width / 2;
      const cy = world.height / 2;
      spawnPopup(`ほどけた! +${bonus}`, cx, cy, KNOT_SELECTED_COLOR);
    };
    world.onLifeLost = () => {
      syncNodeMarkers();
      const cx = world.width / 2;
      const cy = world.height / 2;
      spawnPopup("時間切れ…", cx, cy, STRING_CROSSING_COLOR);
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
      app.stage.addChild(stringsGraphics, knotsGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const crossingEdgeIndices = new Set<number>();

      const loop = new GameLoop((deltaSeconds) => {
        if (selectedNodeId !== null) {
          const node = world.nodes.find((n) => n.id === selectedNodeId);
          if (node) {
            let dx = 0;
            let dy = 0;
            if (input.isKeyDown("arrowleft") || input.isKeyDown("a")) dx -= 1;
            if (input.isKeyDown("arrowright") || input.isKeyDown("d")) dx += 1;
            if (input.isKeyDown("arrowup") || input.isKeyDown("w")) dy -= 1;
            if (input.isKeyDown("arrowdown") || input.isKeyDown("s")) dy += 1;
            if (dx !== 0 || dy !== 0) {
              const length = Math.hypot(dx, dy) || 1;
              world.setNodePosition(
                node.id,
                node.x + (dx / length) * SELECT_MOVE_SPEED * deltaSeconds,
                node.y + (dy / length) * SELECT_MOVE_SPEED * deltaSeconds,
              );
              syncNodeMarkers();
            }
          } else {
            selectedNodeId = world.nodes[0]?.id ?? null;
          }
        }

        world.step(deltaSeconds);
        setScore(Math.floor(world.score));
        setRound(world.round);
        setLives(world.lives);
        setTimeRemaining(Math.ceil(world.timeRemaining));
        setCrossingCount(world.crossingCount);
        if (world.isOver) setIsOver(true);

        crossingEdgeIndices.clear();
        for (const [a, b] of world.crossingEdgeIndexPairs) {
          crossingEdgeIndices.add(a);
          crossingEdgeIndices.add(b);
        }

        const positionById = new Map<number, KnotNode>(world.nodes.map((n) => [n.id, n]));

        stringsGraphics.clear();
        world.edges.forEach((edge, index) => {
          const from = positionById.get(edge.a);
          const to = positionById.get(edge.b);
          if (!from || !to) return;
          const isCrossing = crossingEdgeIndices.has(index);
          stringsGraphics
            .moveTo(from.x, from.y)
            .lineTo(to.x, to.y)
            .stroke({
              width: isCrossing ? 3.5 : 2.5,
              color: isCrossing ? STRING_CROSSING_COLOR : STRING_COLOR,
              alpha: isCrossing ? 0.95 : 0.55,
            });
        });

        knotsGraphics.clear();
        for (const node of world.nodes) {
          const isSelected = node.id === selectedNodeId;
          knotsGraphics
            .circle(node.x, node.y, node.radius)
            .fill({ color: isSelected ? KNOT_SELECTED_COLOR : KNOT_COLOR, alpha: 0.9 })
            .stroke({ width: 2, color: 0xffffff, alpha: isSelected ? 0.9 : 0.4 });
        }

        for (let i = floatingPopups.length - 1; i >= 0; i--) {
          const entry = floatingPopups[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 24;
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
          const node = world.findNodeAt(pointer.x, pointer.y);
          if (!node) return;
          draggingByPointer.set(pointer.id, node.id);
          selectedNodeId = node.id;
        },
        onPointerMove: (pointer) => {
          const nodeId = draggingByPointer.get(pointer.id);
          if (nodeId === undefined) return;
          world.setNodePosition(nodeId, pointer.x, pointer.y);
          syncNodeMarkers();
        },
        onPointerUp: (pointer) => {
          draggingByPointer.delete(pointer.id);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
            syncNodeMarkers();
          } else if (key === "n") {
            const currentIndex = world.nodes.findIndex((n) => n.id === selectedNodeId);
            const nextIndex = (currentIndex + 1) % world.nodes.length;
            selectedNodeId = world.nodes[nextIndex]?.id ?? null;
          }
        },
      });

      loopRef.current = loop;
      syncNodeMarkers();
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
    syncNodeMarkersRef.current();
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Marionette Strings"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="marionette-strings-stage">
        <div
          ref={canvasHostRef}
          className={styles.canvasHost}
          data-testid="marionette-strings-canvas"
        />
        <div className={styles.knotMarkerLayer} aria-hidden="true">
          {nodeMarkers.map((marker) => (
            <div
              key={marker.id}
              data-testid={`marionette-strings-knot-${marker.id}`}
              data-target-x={marker.targetX.toFixed(1)}
              data-target-y={marker.targetY.toFixed(1)}
              className={styles.knotMarker}
              style={{
                left: `${marker.x - marker.radius}px`,
                top: `${marker.y - marker.radius}px`,
                width: `${marker.radius * 2}px`,
                height: `${marker.radius * 2}px`,
              }}
            />
          ))}
        </div>
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="marionette-strings-round">
            幕 {round}
          </span>
          <span className={styles.badge} data-testid="marionette-strings-lives">
            {"♥".repeat(Math.max(0, lives))}
            {"♡".repeat(Math.max(0, LIVES_START - lives))}
          </span>
          <span className={styles.badge} data-testid="marionette-strings-timer">
            ⏱ {timeRemaining}s
          </span>
          <span className={styles.badge} data-testid="marionette-strings-crossing-count">
            もつれ {crossingCount}
          </span>
        </div>
        <div className={styles.hint}>
          結び目をドラッグして動かし、糸の交差（赤）をすべてなくそう。幕が上がる前に解ければ次の幕へ。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="marionette-strings-gameover">
            <div className={styles.gameOverTitle}>幕が上がらなかった…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="marionette-strings-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
