"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { polygonCentroid } from "./engine/geometry";
import {
  type CutOutcome,
  type RoundOutcome,
  SoapSliceWorld,
  START_LIVES,
  timeLimitForRound,
} from "./engine/world";
import styles from "./SoapSliceGame.module.scss";

const PIECE_COLORS = [0xffd6e8, 0xd6f0ff, 0xe3ffd6, 0xfff3c4, 0xe6d9ff, 0xffe0c2] as const;

const OUTCOME_LABELS = {
  success: "ぴったり!",
  timeout: "タイムアップ!",
} as const satisfies Record<RoundOutcome, string>;

const OUTCOME_COLORS = {
  success: 0x7cf5c4,
  timeout: 0xff6b6b,
} as const satisfies Record<RoundOutcome, number>;

interface FloatingPopup {
  text: Text;
  age: number;
}

interface ActiveCut {
  pieceId: number;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface RejectedFlash {
  pieceId: number;
  age: number;
}

const POPUP_LIFETIME = 1.1;
const MIN_CUT_DRAG_PX = 16;
const PIECE_INSET_RATIO = 0.08;
const REJECTED_FLASH_SECONDS = 0.3;

export function SoapSliceGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [lives, setLives] = useState(START_LIVES);
  const [pieceCount, setPieceCount] = useState(1);
  const [targetPieceCount, setTargetPieceCount] = useState(2);
  const [timeRemaining, setTimeRemaining] = useState(timeLimitForRound(1));
  const [timeLimit, setTimeLimit] = useState(timeLimitForRound(1));
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<SoapSliceWorld | null>(null);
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
    const world = new SoapSliceWorld(1, 1);
    worldRef.current = world;

    const boardGraphics = new Graphics();
    const piecesGraphics = new Graphics();
    const previewGraphics = new Graphics();
    const popupHost = new Container();
    const floatingPopups: FloatingPopup[] = [];
    const activeCuts = new Map<number, ActiveCut>();
    const rejectedFlashes: RejectedFlash[] = [];
    let drawnBoardWidth = -1;
    let drawnBoardHeight = -1;

    world.onRoundSettled = (event) => {
      const label =
        event.outcome === "success"
          ? `${OUTCOME_LABELS[event.outcome]} +${event.scoreGained}`
          : OUTCOME_LABELS[event.outcome];
      const text = new Text({
        text: label,
        style: { fill: OUTCOME_COLORS[event.outcome], fontSize: 20, fontWeight: "700" },
      });
      text.anchor.set(0.5, 0.5);
      text.position.set(world.width / 2, world.height / 2);
      popupHost.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0d0b12,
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
      app.stage.addChild(boardGraphics, piecesGraphics, previewGraphics, popupHost);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setRound(world.round);
        setLives(world.lives);
        setPieceCount(world.pieces.length);
        setTargetPieceCount(world.targetPieceCount);
        setTimeRemaining(world.timeRemaining);
        setTimeLimit(world.timeLimit);
        if (world.isOver) setIsOver(true);

        if (drawnBoardWidth !== world.width || drawnBoardHeight !== world.height) {
          drawnBoardWidth = world.width;
          drawnBoardHeight = world.height;
          const margin = Math.min(world.width, world.height) * 0.08;
          boardGraphics
            .clear()
            .roundRect(margin, world.height * 0.2, world.width - margin * 2, world.height * 0.6, 16)
            .fill({ color: 0x1d1826 })
            .stroke({ width: 2, color: 0x362f44, alpha: 0.8 });
        }

        piecesGraphics.clear();
        world.pieces.forEach((piece, index) => {
          const centroid = polygonCentroid(piece.polygon);
          const bob = Math.sin(elapsedSeconds * 2.4 + index * 1.7) * 2.4;
          const color = PIECE_COLORS[piece.id % PIECE_COLORS.length];
          const insetPoints = piece.polygon.map((p) => ({
            x: centroid.x + (p.x - centroid.x) * (1 - PIECE_INSET_RATIO),
            y: centroid.y + (p.y - centroid.y) * (1 - PIECE_INSET_RATIO) + bob,
          }));
          piecesGraphics
            .poly(insetPoints)
            .fill({ color, alpha: 0.95 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
        });

        for (let i = rejectedFlashes.length - 1; i >= 0; i--) {
          const flash = rejectedFlashes[i];
          flash.age += deltaSeconds;
          if (flash.age >= REJECTED_FLASH_SECONDS) {
            rejectedFlashes.splice(i, 1);
            continue;
          }
          const piece = world.pieces.find((p) => p.id === flash.pieceId);
          if (!piece) continue;
          const alpha = 1 - flash.age / REJECTED_FLASH_SECONDS;
          piecesGraphics.poly([...piece.polygon]).stroke({ width: 4, color: 0xff6b6b, alpha });
        }

        previewGraphics.clear();
        for (const cut of activeCuts.values()) {
          if (!world.pieces.some((p) => p.id === cut.pieceId)) continue;
          previewGraphics
            .moveTo(cut.startX, cut.startY)
            .lineTo(cut.curX, cut.curY)
            .stroke({ width: 2, color: 0xffffff, alpha: 0.85 });
        }

        for (let i = floatingPopups.length - 1; i >= 0; i--) {
          const entry = floatingPopups[i];
          entry.age += deltaSeconds;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          entry.text.scale.set(1 + entry.age * 0.3);
          if (entry.age >= POPUP_LIFETIME) {
            popupHost.removeChild(entry.text);
            entry.text.destroy();
            floatingPopups.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          const piece = world.findPieceAt(pointer.x, pointer.y);
          if (!piece) return;
          activeCuts.set(pointer.id, {
            pieceId: piece.id,
            startX: pointer.x,
            startY: pointer.y,
            curX: pointer.x,
            curY: pointer.y,
          });
        },
        onPointerMove: (pointer) => {
          const cut = activeCuts.get(pointer.id);
          if (!cut) return;
          cut.curX = pointer.x;
          cut.curY = pointer.y;
        },
        onPointerUp: (pointer) => {
          const cut = activeCuts.get(pointer.id);
          activeCuts.delete(pointer.id);
          if (!cut || loop.isPaused) return;

          const dragDistance = Math.hypot(pointer.x - cut.startX, pointer.y - cut.startY);
          if (dragDistance < MIN_CUT_DRAG_PX) return;

          const outcome: CutOutcome = world.cutPiece(
            cut.pieceId,
            { x: cut.startX, y: cut.startY },
            { x: pointer.x, y: pointer.y },
          );
          if (!outcome.accepted && outcome.reason !== "gameOver") {
            rejectedFlashes.push({ pieceId: cut.pieceId, age: 0 });
          }
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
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

  const timeRatio = timeLimit > 0 ? timeRemaining / timeLimit : 0;

  return (
    <GameShell
      title="Soap Slice"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="soap-slice-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="soap-slice-canvas" />
        <div className={styles.hud}>
          <span className={styles.round} data-testid="soap-slice-round">
            ラウンド {round}
          </span>
          <span className={styles.lives} data-testid="soap-slice-lives">
            ライフ {lives}
          </span>
          <span className={styles.pieces} data-testid="soap-slice-pieces">
            カット {pieceCount}/{targetPieceCount}
          </span>
        </div>
        <div className={styles.timerBar} data-testid="soap-slice-timer">
          <div className={styles.timerLabel}>のこり {Math.ceil(timeRemaining)}s</div>
          <div className={styles.timerTrack}>
            <div
              className={styles.timerFill}
              style={{ width: `${Math.max(0, Math.min(100, timeRatio * 100))}%` }}
            />
          </div>
        </div>
        <div className={styles.hint}>
          石鹸をドラッグで横切るように切って、ちょうど目標の枚数に分けよう。
          薄く切りすぎると無効、時間切れになるとライフが減る。均等に切るほど高得点。 Space: 一時停止
          / R: リセット
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="soap-slice-gameover">
            <div className={styles.gameOverTitle}>まな板、終了</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="soap-slice-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
