"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import styles from "./CulvertKeeperGame.module.scss";
import {
  COLS,
  CulvertWorld,
  cellAtPoint,
  computeGridLayout,
  ENTRY_COL,
  ENTRY_ROW,
  EXIT_ROW,
  type GridCell,
  type GridLayout,
  getOpenDirectionKeys,
  type PipeTile,
  ROWS,
} from "./engine/world";

const COLOR_WET_PIPE = 0x6ee7ff;
const COLOR_DRY_PIPE = 0x3a3f4b;
const COLOR_GRID_LINE = 0x242832;
const COLOR_SELECTION = 0xffe066;
const COLOR_CLOG_FLASH = 0xff6b6b;
const COLOR_SOURCE = 0x7cf5c4;
const COLOR_DRAIN = 0xffe066;

const TAP_MAX_DRAG_DISTANCE = 8;
const CLOG_FLASH_LIFETIME = 0.6;

interface ClogFlash extends GridCell {
  age: number;
}

export function CulvertKeeperGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [reserve, setReserve] = useState(100);
  const [isConnected, setIsConnected] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<CulvertWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const layoutRef = useRef<GridLayout>({ cellSize: 0, offsetX: 0, offsetY: 0 });
  const selectedRef = useRef<GridCell>({ row: ENTRY_ROW, col: ENTRY_COL });

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
    // ボタンにフォーカスが残ると、直後のEnterキー（継ぎ手回転の操作キー）がボタンの
    // ネイティブなクリック動作として再度解釈され、一時停止が意図せず解除されてしまう。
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
    const world = new CulvertWorld();
    worldRef.current = world;

    const clogFlashes: ClogFlash[] = [];
    world.onClog = (cell) => {
      clogFlashes.push({ row: cell.row, col: cell.col, age: 0 });
    };

    const gridGraphics = new Graphics();
    const pipeGraphics = new Graphics();
    const markerGraphics = new Graphics();
    const overlayGraphics = new Graphics();

    function drawPipeStub(
      graphics: Graphics,
      centerX: number,
      centerY: number,
      cellSize: number,
      key: "N" | "E" | "S" | "W",
      color: number,
      alpha: number,
    ): void {
      const half = cellSize / 2;
      const target =
        key === "N"
          ? { x: centerX, y: centerY - half }
          : key === "E"
            ? { x: centerX + half, y: centerY }
            : key === "S"
              ? { x: centerX, y: centerY + half }
              : { x: centerX - half, y: centerY };
      graphics
        .moveTo(centerX, centerY)
        .lineTo(target.x, target.y)
        .stroke({ width: cellSize * 0.22, color, alpha, cap: "round" });
    }

    function drawTile(
      graphics: Graphics,
      tile: PipeTile,
      row: number,
      col: number,
      layout: GridLayout,
      isWet: boolean,
      pulse: number,
    ): void {
      const centerX = layout.offsetX + (col + 0.5) * layout.cellSize;
      const centerY = layout.offsetY + (row + 0.5) * layout.cellSize;
      const color = isWet ? COLOR_WET_PIPE : COLOR_DRY_PIPE;
      const alpha = isWet ? 0.75 + pulse * 0.25 : 0.9;
      for (const key of getOpenDirectionKeys(tile)) {
        drawPipeStub(graphics, centerX, centerY, layout.cellSize, key, color, alpha);
      }
      graphics.circle(centerX, centerY, layout.cellSize * 0.08).fill({ color, alpha });
    }

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x05060a,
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
      app.stage.addChild(gridGraphics, pipeGraphics, markerGraphics, overlayGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);
        setScore(Math.floor(world.score));
        setReserve(Math.round(world.reserve));
        setIsConnected(world.isConnected);
        if (world.isOver) setIsOver(true);

        const layout = layoutRef.current;
        const pulse = (Math.sin(elapsedSeconds * 4) + 1) / 2;

        gridGraphics.clear();
        for (let row = 0; row <= ROWS; row++) {
          const y = layout.offsetY + row * layout.cellSize;
          gridGraphics
            .moveTo(layout.offsetX, y)
            .lineTo(layout.offsetX + layout.cellSize * COLS, y)
            .stroke({ width: 1, color: COLOR_GRID_LINE, alpha: 0.6 });
        }
        for (let col = 0; col <= COLS; col++) {
          const x = layout.offsetX + col * layout.cellSize;
          gridGraphics
            .moveTo(x, layout.offsetY)
            .lineTo(x, layout.offsetY + layout.cellSize * ROWS)
            .stroke({ width: 1, color: COLOR_GRID_LINE, alpha: 0.6 });
        }

        pipeGraphics.clear();
        for (let row = 0; row < ROWS; row++) {
          for (let col = 0; col < COLS; col++) {
            drawTile(
              pipeGraphics,
              world.tiles[row][col],
              row,
              col,
              layout,
              world.wet[row][col],
              pulse,
            );
          }
        }

        markerGraphics.clear();
        const sourceY = layout.offsetY + (ENTRY_ROW + 0.5) * layout.cellSize;
        const sourceX = layout.offsetX;
        markerGraphics
          .moveTo(sourceX - layout.cellSize * 0.3, sourceY)
          .lineTo(sourceX, sourceY - layout.cellSize * 0.18)
          .lineTo(sourceX, sourceY + layout.cellSize * 0.18)
          .fill({ color: COLOR_SOURCE, alpha: 0.9 });

        const drainY = layout.offsetY + (EXIT_ROW + 0.5) * layout.cellSize;
        const drainX = layout.offsetX + COLS * layout.cellSize;
        markerGraphics
          .moveTo(drainX + layout.cellSize * 0.3, drainY)
          .lineTo(drainX, drainY - layout.cellSize * 0.18)
          .lineTo(drainX, drainY + layout.cellSize * 0.18)
          .fill({ color: COLOR_DRAIN, alpha: 0.9 });

        overlayGraphics.clear();
        const selected = selectedRef.current;
        const selX = layout.offsetX + selected.col * layout.cellSize;
        const selY = layout.offsetY + selected.row * layout.cellSize;
        overlayGraphics
          .rect(selX + 2, selY + 2, layout.cellSize - 4, layout.cellSize - 4)
          .stroke({ width: 2, color: COLOR_SELECTION, alpha: 0.8 });

        for (let i = clogFlashes.length - 1; i >= 0; i--) {
          const flash = clogFlashes[i];
          flash.age += deltaSeconds;
          if (flash.age >= CLOG_FLASH_LIFETIME) {
            clogFlashes.splice(i, 1);
            continue;
          }
          const flashAlpha = 1 - flash.age / CLOG_FLASH_LIFETIME;
          const fx = layout.offsetX + (flash.col + 0.5) * layout.cellSize;
          const fy = layout.offsetY + (flash.row + 0.5) * layout.cellSize;
          overlayGraphics
            .circle(fx, fy, layout.cellSize * 0.42)
            .stroke({ width: 3, color: COLOR_CLOG_FLASH, alpha: flashAlpha });
        }
      }, 0.1);

      function handleTapAt(x: number, y: number): void {
        const cell = cellAtPoint(x, y, layoutRef.current);
        if (!cell) return;
        world.rotateTileAt(cell.row, cell.col);
        selectedRef.current = cell;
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
          const current = selectedRef.current;
          if (key === "arrowup" || key === "w") {
            selectedRef.current = { row: Math.max(0, current.row - 1), col: current.col };
          } else if (key === "arrowdown" || key === "s") {
            selectedRef.current = { row: Math.min(ROWS - 1, current.row + 1), col: current.col };
          } else if (key === "arrowleft" || key === "a") {
            selectedRef.current = { row: current.row, col: Math.max(0, current.col - 1) };
          } else if (key === "arrowright" || key === "d") {
            selectedRef.current = { row: current.row, col: Math.min(COLS - 1, current.col + 1) };
          } else if (key === "enter") {
            world.rotateTileAt(current.row, current.col);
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
    layoutRef.current = computeGridLayout(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Culvert Keeper"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="culvert-keeper-stage">
        <div
          ref={canvasHostRef}
          className={styles.canvasHost}
          data-testid="culvert-keeper-canvas"
        />
        <div className={styles.hud}>
          <span
            className={styles.status}
            data-testid="culvert-keeper-status"
            data-leaking={!isConnected}
          >
            {isConnected ? "給水中" : "詰まり!"}
          </span>
          <div className={styles.reserveTrack}>
            <div
              className={styles.reserveFill}
              data-testid="culvert-keeper-reserve-fill"
              data-low={reserve < 30}
              style={{ width: `${reserve}%` }}
            />
          </div>
          <span className={styles.reserveValue} data-testid="culvert-keeper-reserve">
            水圧 {reserve}%
          </span>
        </div>
        <div className={styles.hint}>
          継ぎ手をタップ/クリックして90度ずつ回転。取水口(緑)から排水口(黄)まで水路を繋ぎ続けよう。
          放置すると土砂で継ぎ手がずれて水路が切れ、水圧が尽きると終了。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="culvert-keeper-gameover">
            <div className={styles.gameOverTitle}>水路決壊</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="culvert-keeper-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
