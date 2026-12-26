"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { KnotUntangleWorld, NODE_PICK_RADIUS, START_LIVES } from "./engine/world";
import styles from "./KnotUntangleGame.module.scss";

const EDGE_COLOR_OK = 0x7cf5c4;
const EDGE_COLOR_CROSSING = 0xff6b6b;
const NODE_COLOR = 0x6ee7ff;
const NODE_COLOR_DRAGGING = 0xffb454;
const NODE_RING_COLOR = 0xf2f3f5;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function KnotUntangleGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(START_LIVES);
  const [round, setRound] = useState(1);
  const [crossingCount, setCrossingCount] = useState(0);
  const [timePercent, setTimePercent] = useState(100);
  const [nodesSnapshotJson, setNodesSnapshotJson] = useState("[]");
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<KnotUntangleWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const draggingPointerIdRef = useRef<number | null>(null);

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
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new KnotUntangleWorld();
    worldRef.current = world;

    const edgeGraphics = new Graphics();
    const nodeGraphics = new Graphics();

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
      app.stage.addChild(edgeGraphics, nodeGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const toNormalized = (x: number, y: number) => {
        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return { nx: 0.5, ny: 0.5 };
        return { nx: clamp01(x / width), ny: clamp01(y / height) };
      };

      input.addListener({
        onPointerDown: (pointer) => {
          if (draggingPointerIdRef.current !== null) return;
          const { nx, ny } = toNormalized(pointer.x, pointer.y);
          const nodeId = world.pickNode(nx, ny);
          if (nodeId === null) return;
          draggingPointerIdRef.current = pointer.id;
          world.beginDrag(nodeId);
        },
        onPointerMove: (pointer) => {
          if (draggingPointerIdRef.current !== pointer.id) return;
          const { nx, ny } = toNormalized(pointer.x, pointer.y);
          world.dragTo(nx, ny);
        },
        onPointerUp: (pointer) => {
          if (draggingPointerIdRef.current !== pointer.id) return;
          draggingPointerIdRef.current = null;
          world.endDrag();
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            world.reset();
            setIsOver(false);
            draggingPointerIdRef.current = null;
          }
        },
      });

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setLives(world.lives);
        setRound(world.round);
        setCrossingCount(world.crossingCount);
        setTimePercent(
          world.roundTimeLimit > 0
            ? Math.round((world.timeRemaining / world.roundTimeLimit) * 100)
            : 0,
        );
        setNodesSnapshotJson(
          JSON.stringify(world.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y }))),
        );
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;

        const edgeFlags = world.edgeCrossingFlags;
        edgeGraphics.clear();
        world.edges.forEach((edge, index) => {
          const [fromId, toId] = edge;
          const from = world.nodes.find((node) => node.id === fromId);
          const to = world.nodes.find((node) => node.id === toId);
          if (!from || !to) return;
          const crossing = edgeFlags[index] === true;
          edgeGraphics
            .moveTo(from.x * width, from.y * height)
            .lineTo(to.x * width, to.y * height)
            .stroke({
              width: crossing ? 3.5 : 2.5,
              color: crossing ? EDGE_COLOR_CROSSING : EDGE_COLOR_OK,
              alpha: crossing ? 0.95 : 0.65,
            });
        });

        nodeGraphics.clear();
        const nodeRadius = Math.max(10, Math.min(width, height) * NODE_PICK_RADIUS * 0.72);
        for (const node of world.nodes) {
          const isDragging = node.id === world.draggingNodeId;
          const cx = node.x * width;
          const cy = node.y * height;
          nodeGraphics
            .circle(cx, cy, isDragging ? nodeRadius * 1.25 : nodeRadius)
            .fill({ color: isDragging ? NODE_COLOR_DRAGGING : NODE_COLOR, alpha: 0.95 })
            .stroke({ width: 2, color: NODE_RING_COLOR, alpha: 0.5 });
        }
      }, 0.1);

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
      title="Knot Untangle"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div
        ref={stageRef}
        className={styles.stageInner}
        data-testid="knot-untangle-stage"
        data-nodes={nodesSnapshotJson}
      >
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="knot-untangle-canvas" />

        <div className={styles.hud}>
          <div className={styles.round} data-testid="knot-untangle-round">
            ROUND {round}
          </div>
          <div className={styles.lives} data-testid="knot-untangle-lives">
            {"♥".repeat(Math.max(0, lives))}
            {"♡".repeat(Math.max(0, START_LIVES - lives))}
          </div>
        </div>

        <div
          className={styles.crossingReadout}
          data-testid="knot-untangle-crossing"
          data-crossing-count={crossingCount}
        >
          交差 {crossingCount}
        </div>

        <div className={styles.timerRow}>
          <span className={styles.barLabel}>残り時間</span>
          <div
            className={styles.timerTrack}
            data-testid="knot-untangle-timer"
            data-time-percent={timePercent}
          >
            <div
              className={`${styles.timerFill} ${timePercent < 30 ? styles.timerFillUrgent : ""}`}
              style={{ width: `${timePercent}%` }}
            />
          </div>
        </div>

        <div className={styles.hint}>
          辺が交差している結び目を、ノードをドラッグして解きほぐそう。すべての辺の交差がゼロになればラウンドクリア。
          Space: 一時停止 / R: ラウンドをリセット
        </div>

        {isOver && (
          <div className={styles.gameOver} data-testid="knot-untangle-gameover">
            <div className={styles.gameOverTitle}>結び目がほどけなかった…</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="knot-untangle-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
