"use client";

import { Application, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import styles from "./BonsaiWireGame.module.scss";
import {
  BASE_FY,
  BonsaiWireWorld,
  MATCH_THRESHOLD_PERCENT,
  type RoundOutcome,
  START_LIVES,
} from "./engine/world";

const OUTCOME_LABELS = {
  success: "固定できた!",
  fail: "形が合わない…",
  timeout: "時間切れ…",
} as const satisfies Record<RoundOutcome, string>;

const OUTCOME_COLORS = {
  success: 0x8ce29b,
  fail: 0xff9e6b,
  timeout: 0xff6b6b,
} as const satisfies Record<RoundOutcome, number>;

const POPUP_LIFETIME = 1.1;
const OFFSET_NUDGE_PER_SECOND = 0.5;
const TRUNK_COLOR = 0x6b4a33;
const TARGET_COLOR = 0x8ce29b;
const HANDLE_RADIUS = 11;
const LEAF_COLOR = 0x5fbf6e;

const NUDGE_KEYS: Record<string, number> = {
  arrowleft: -1,
  a: -1,
  arrowright: 1,
  d: 1,
};

interface FloatingPopup {
  text: Text;
  age: number;
}

/** 文字キーは選択中の点番号(1始まり)に対応する。 */
function pointIndexFromDigitKey(key: string): number | null {
  if (key.length !== 1) return null;
  const digit = Number(key);
  if (!Number.isInteger(digit) || digit < 1 || digit > 9) return null;
  return digit - 1;
}

export function BonsaiWireGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [lives, setLives] = useState(START_LIVES);
  const [matchPercent, setMatchPercent] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [timeLimit, setTimeLimit] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<BonsaiWireWorld | null>(null);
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

  const handleFinalize = useCallback(() => {
    if (loopRef.current?.isPaused) return;
    worldRef.current?.finalize();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new BonsaiWireWorld(1, 1);
    worldRef.current = world;

    const potGraphics = new Graphics();
    const branchGraphics = new Graphics();
    const popupHost = new Graphics();
    const floatingPopups: FloatingPopup[] = [];
    let drawnWidth = -1;
    let drawnHeight = -1;
    let activePointerId: number | null = null;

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
      text.position.set(world.width / 2, world.height * 0.5);
      popupHost.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x10140f,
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
      app.stage.addChild(potGraphics, branchGraphics, popupHost);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        for (const [key, direction] of Object.entries(NUDGE_KEYS)) {
          if (input.isKeyDown(key)) {
            world.nudgeSelected(direction * OFFSET_NUDGE_PER_SECOND * deltaSeconds);
          }
        }

        setScore(world.score);
        setRound(world.round);
        setLives(world.lives);
        setMatchPercent(world.matchPercent);
        setTimeRemaining(world.timeRemaining);
        setTimeLimit(world.timeLimit);
        if (world.isOver) setIsOver(true);

        if (drawnWidth !== world.width || drawnHeight !== world.height) {
          drawnWidth = world.width;
          drawnHeight = world.height;
          const potWidth = world.width * 0.3;
          const potTop = world.height * (BASE_FY + 0.02);
          const potHeight = world.height * 0.08;
          potGraphics
            .clear()
            .moveTo(world.width / 2 - potWidth * 0.55, potTop)
            .lineTo(world.width / 2 + potWidth * 0.55, potTop)
            .lineTo(world.width / 2 + potWidth * 0.4, potTop + potHeight)
            .lineTo(world.width / 2 - potWidth * 0.4, potTop + potHeight)
            .closePath()
            .fill({ color: 0x3a2a20 })
            .stroke({ width: 2, color: 0x5a4030, alpha: 0.9 });
        }

        branchGraphics.clear();

        // 目標シルエット(破線でトレース)
        const targetChain = [world.basePosition, ...world.targetPoints];
        drawDashedPolyline(branchGraphics, targetChain, TARGET_COLOR, 0.55);

        // 現在の枝
        const currentChain = [world.basePosition, ...world.currentPoints];
        branchGraphics.moveTo(currentChain[0].x, currentChain[0].y);
        for (let i = 1; i < currentChain.length; i++) {
          branchGraphics.lineTo(currentChain[i].x, currentChain[i].y);
        }
        branchGraphics.stroke({ width: 7, color: TRUNK_COLOR, alpha: 1, cap: "round" });

        world.currentPoints.forEach((point, index) => {
          const isSelected = index === world.selectedIndex;
          const pulse = isSelected ? Math.sin(elapsedSeconds * 5) * 2.5 : 0;
          branchGraphics
            .circle(point.x, point.y, HANDLE_RADIUS + pulse)
            .fill({ color: isSelected ? 0xffe8a3 : 0xd9c2a3, alpha: 0.95 })
            .stroke({ width: 2, color: 0x2b1f16, alpha: 0.8 });
        });

        // 先端の葉(常に揺れて、画面が生きていることを示す)
        const tip = world.currentPoints[world.currentPoints.length - 1];
        if (tip) {
          for (let leaf = 0; leaf < 3; leaf++) {
            const angle = (leaf / 3) * Math.PI * 2 + elapsedSeconds * 0.6;
            const sway = Math.sin(elapsedSeconds * 1.8 + leaf) * 4;
            const lx = tip.x + Math.cos(angle) * (14 + sway);
            const ly = tip.y + Math.sin(angle) * (10 + sway) - 6;
            branchGraphics.ellipse(lx, ly, 9, 5).fill({ color: LEAF_COLOR, alpha: 0.85 });
          }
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
          if (loop.isPaused || world.isOver) return;
          const selected = world.selectPointAtY(pointer.y);
          if (!selected) return;
          activePointerId = pointer.id;
          world.setSelectedOffsetFromPointerX(pointer.x);
        },
        onPointerMove: (pointer) => {
          if (activePointerId !== pointer.id || loop.isPaused) return;
          world.setSelectedOffsetFromPointerX(pointer.x);
        },
        onPointerUp: (pointer) => {
          if (activePointerId === pointer.id) activePointerId = null;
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
          if (key === "enter" || key === "f") {
            world.finalize();
            return;
          }
          const digitIndex = pointIndexFromDigitKey(key);
          if (digitIndex !== null) {
            world.selectPoint(digitIndex);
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
  const isMatchReady = matchPercent >= MATCH_THRESHOLD_PERCENT;

  return (
    <GameShell
      title="Bonsai Wire"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="bonsai-wire-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="bonsai-wire-canvas" />
        <div className={styles.hud}>
          <span className={styles.round} data-testid="bonsai-wire-round">
            ラウンド {round}
          </span>
          <span className={styles.lives} data-testid="bonsai-wire-lives">
            ライフ {lives}
          </span>
          <span
            className={`${styles.match} ${isMatchReady ? styles.matchReady : ""}`}
            data-testid="bonsai-wire-match"
          >
            一致度 {Math.round(matchPercent)}%
          </span>
        </div>
        <div className={styles.timerBar} data-testid="bonsai-wire-timer">
          <div className={styles.timerLabel}>のこり {Math.ceil(timeRemaining)}s</div>
          <div className={styles.timerTrack}>
            <div
              className={styles.timerFill}
              style={{ width: `${Math.max(0, Math.min(100, timeRatio * 100))}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          className={styles.finalizeButton}
          onClick={handleFinalize}
          data-testid="bonsai-wire-finalize"
        >
          仕上げる
        </button>
        <div className={styles.hint}>
          ドラッグで選んだ点を左右に動かし、薄緑の目標シルエットに枝を近づけよう。 一致度
          {MATCH_THRESHOLD_PERCENT}%以上で「仕上げる」と成功、時間切れや仕上げ失敗でライフが減る。
          1〜5: 点を選択 / ←→・AD: 選択中の点を動かす / Enter・F: 仕上げる / Space: 一時停止 / R:
          リセット
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="bonsai-wire-gameover">
            <div className={styles.gameOverTitle}>針金、切れた</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="bonsai-wire-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}

function drawDashedPolyline(
  graphics: Graphics,
  points: readonly { x: number; y: number }[],
  color: number,
  alpha: number,
): void {
  const dashLength = 10;
  const gapLength = 7;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1];
    const to = points[i];
    const segmentLength = Math.hypot(to.x - from.x, to.y - from.y);
    const direction = {
      x: (to.x - from.x) / (segmentLength || 1),
      y: (to.y - from.y) / (segmentLength || 1),
    };
    let travelled = 0;
    let drawing = true;
    while (travelled < segmentLength) {
      const stepLength = Math.min(drawing ? dashLength : gapLength, segmentLength - travelled);
      const start = { x: from.x + direction.x * travelled, y: from.y + direction.y * travelled };
      const end = {
        x: from.x + direction.x * (travelled + stepLength),
        y: from.y + direction.y * (travelled + stepLength),
      };
      if (drawing) {
        graphics.moveTo(start.x, start.y).lineTo(end.x, end.y).stroke({ width: 3, color, alpha });
      }
      travelled += stepLength;
      drawing = !drawing;
    }
  }
}
