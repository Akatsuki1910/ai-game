"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  FaceWorld,
  faceGeometry,
  LIVES_START,
  PART_IDS,
  type Part,
  type PartId,
  type Phase,
  type RoundResult,
} from "./engine/faceWorld";
import styles from "./FukuwaraiFlashGame.module.scss";

const PART_HIT_RADIUS = 30;
const PART_RADIUS = 20;
const KEY_MOVE_PX_PER_SEC = 240;
const POPUP_LIFETIME = 1.1;

const PART_COLOR: Record<PartId, number> = {
  leftBrow: 0x3d2a1f,
  rightBrow: 0x3d2a1f,
  leftEye: 0xffffff,
  rightEye: 0xffffff,
  nose: 0xffcf9e,
  mouth: 0xff6b6b,
};

const PHASE_LABEL: Record<Phase, string> = {
  preview: "見て覚えて!",
  blind: "思い出して配置!",
  reveal: "結果発表",
  over: "終了",
};

interface FloatingText {
  text: Text;
  age: number;
}

function drawFacePart(g: Graphics, id: PartId, x: number, y: number): void {
  const color = PART_COLOR[id];
  if (id === "leftEye" || id === "rightEye") {
    g.ellipse(x, y, 15, 10).fill({ color, alpha: 0.95 }).stroke({ width: 1.5, color: 0x1b1e27 });
    g.circle(x, y, 4.5).fill({ color: 0x1b1e27 });
    return;
  }
  if (id === "leftBrow" || id === "rightBrow") {
    const dir = id === "leftBrow" ? -1 : 1;
    g.moveTo(x - 18 * dir, y + 4)
      .lineTo(x + 2 * dir, y - 6)
      .lineTo(x + 18 * dir, y + 2)
      .stroke({ width: 6, color, cap: "round", join: "round" });
    return;
  }
  if (id === "nose") {
    g.poly([x, y - 12, x - 10, y + 10, x + 10, y + 10]).fill({ color, alpha: 0.95 });
    return;
  }
  // mouth
  g.moveTo(x - 20, y - 2)
    .quadraticCurveTo(x, y + 14, x + 20, y - 2)
    .stroke({ width: 7, color, cap: "round" });
}

export function FukuwaraiFlashGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [lives, setLives] = useState(LIVES_START);
  const [phase, setPhase] = useState<Phase>("preview");
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [lastResult, setLastResult] = useState<RoundResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<FaceWorld | null>(null);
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
    setLastResult(null);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleDecide = useCallback(() => {
    worldRef.current?.decide();
  }, []);

  const handleAdvance = useCallback(() => {
    worldRef.current?.advance();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new FaceWorld(1, 1);
    worldRef.current = world;

    const faceGraphics = new Graphics();
    const partGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingTexts: FloatingText[] = [];
    const draggingByPointer = new Map<number, PartId>();
    let elapsedTotal = 0;
    let selectedPartId: PartId = PART_IDS[0];

    const spawnPopup = (x: number, y: number, label: string, color: number) => {
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 18, fontWeight: "700" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(x, y);
      popupContainer.addChild(text);
      floatingTexts.push({ text, age: 0 });
    };

    world.onRoundScored = (result) => {
      setLastResult(result);
      const geometry = faceGeometry(world.width, world.height);
      const label = result.passed
        ? `OK +${result.pointsAwarded}`
        : `NG 平均${Math.round(result.averageScore)}点`;
      spawnPopup(
        geometry.cx,
        geometry.cy - geometry.radius - 16,
        label,
        result.passed ? 0x7cf5c4 : 0xff6b6b,
      );
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0f0a1a,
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
      app.stage.addChild(faceGraphics, partGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const findSelectablePart = (): Part | undefined =>
        world.parts.find((p) => p.id === selectedPartId);

      const loop = new GameLoop((deltaSeconds) => {
        elapsedTotal += deltaSeconds;
        world.step(deltaSeconds);
        setScore(world.score);
        setRound(world.round);
        setLives(world.lives);
        setPhase(world.phase);
        setTimeRemaining(world.timeRemaining);
        if (world.isOver) setIsOver(true);

        if (world.phase === "blind") {
          const moving = findSelectablePart();
          if (moving) {
            let dx = 0;
            let dy = 0;
            if (input.isKeyDown("arrowleft") || input.isKeyDown("a")) dx -= 1;
            if (input.isKeyDown("arrowright") || input.isKeyDown("d")) dx += 1;
            if (input.isKeyDown("arrowup") || input.isKeyDown("w")) dy -= 1;
            if (input.isKeyDown("arrowdown") || input.isKeyDown("s")) dy += 1;
            if (dx !== 0 || dy !== 0) {
              const len = Math.hypot(dx, dy) || 1;
              world.nudgePartPosition(
                moving.id,
                (dx / len) * KEY_MOVE_PX_PER_SEC * deltaSeconds,
                (dy / len) * KEY_MOVE_PX_PER_SEC * deltaSeconds,
              );
            }
          }
        }

        const geometry = faceGeometry(world.width, world.height);
        faceGraphics.clear();
        const breathe = 0.4 + 0.08 * Math.sin(elapsedTotal * 1.6);
        faceGraphics
          .circle(geometry.cx, geometry.cy, geometry.radius)
          .stroke({ width: 3, color: 0xffffff, alpha: breathe });

        if (world.phase === "blind") {
          faceGraphics
            .circle(geometry.cx, geometry.cy, geometry.radius * 0.94)
            .fill({ color: 0x05060a, alpha: 0.55 });
        }

        if (world.phase === "reveal" && world.lastResult) {
          for (const partScore of world.lastResult.perPart) {
            const target = world.targets[partScore.id];
            faceGraphics
              .circle(target.x, target.y, PART_RADIUS * 0.7)
              .stroke({ width: 2, color: partScore.score >= 50 ? 0x7cf5c4 : 0xffe066, alpha: 0.8 });
          }
        }

        partGraphics.clear();
        for (const part of world.parts) {
          const isSelected = world.phase === "blind" && part.id === selectedPartId;
          if (isSelected) {
            partGraphics
              .circle(part.x, part.y, PART_HIT_RADIUS)
              .stroke({ width: 2, color: 0xffe066, alpha: 0.8 });
          }
          drawFacePart(partGraphics, part.id, part.x, part.y);
        }

        for (let i = floatingTexts.length - 1; i >= 0; i--) {
          const entry = floatingTexts[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 22;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            popupContainer.removeChild(entry.text);
            entry.text.destroy();
            floatingTexts.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          const part = world.findPartAt(pointer.x, pointer.y, PART_HIT_RADIUS);
          if (!part) return;
          draggingByPointer.set(pointer.id, part.id);
          selectedPartId = part.id;
        },
        onPointerMove: (pointer) => {
          const partId = draggingByPointer.get(pointer.id);
          if (partId !== undefined) world.setPartPosition(partId, pointer.x, pointer.y);
        },
        onPointerUp: (pointer) => {
          draggingByPointer.delete(pointer.id);
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            world.reset();
            setIsOver(false);
            setLastResult(null);
            return;
          }
          const digit = Number(key);
          if (Number.isInteger(digit) && digit >= 1 && digit <= PART_IDS.length) {
            selectedPartId = PART_IDS[digit - 1];
            return;
          }
          if (key === "enter") {
            if (world.phase === "blind") world.decide();
            else if (world.phase === "reveal") world.advance();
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

  return (
    <GameShell
      title="Fukuwarai Flash"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="fukuwarai-flash-stage">
        <div
          ref={canvasHostRef}
          className={styles.canvasHost}
          data-testid="fukuwarai-flash-canvas"
        />
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="fukuwarai-flash-round">
            ROUND {round}
          </span>
          <span className={styles.badge} data-testid="fukuwarai-flash-lives">
            {"❤".repeat(Math.max(0, lives))}
            {"♡".repeat(Math.max(0, LIVES_START - lives))}
          </span>
          <span className={styles.badge} data-testid="fukuwarai-flash-phase">
            {PHASE_LABEL[phase]} ⏱ {timeRemaining.toFixed(1)}s
          </span>
        </div>
        <div className={styles.hint}>
          一瞬だけ見える福笑いの配置を覚え、目隠し中にパーツをドラッグして同じ位置へ再現しよう。
          平均点が低いとライフが減る。1〜6キーでパーツ選択+矢印キー移動、Enterで決定/次へ、Rでリセット。
        </div>
        {lastResult && phase === "reveal" && (
          <div className={styles.resultBanner} data-testid="fukuwarai-flash-result">
            {lastResult.passed ? "合格" : "不合格"} / 平均 {Math.round(lastResult.averageScore)}点
          </div>
        )}
        {phase === "blind" && (
          <button
            type="button"
            className={styles.decideButton}
            onClick={handleDecide}
            data-testid="fukuwarai-flash-decide"
          >
            これで決定
          </button>
        )}
        {phase === "reveal" && !isOver && (
          <button
            type="button"
            className={styles.decideButton}
            onClick={handleAdvance}
            data-testid="fukuwarai-flash-advance"
          >
            次のラウンドへ
          </button>
        )}
        {isOver && (
          <div className={styles.gameOver} data-testid="fukuwarai-flash-gameover">
            <div className={styles.gameOverTitle}>ゲームオーバー</div>
            <div className={styles.gameOverScore}>
              SCORE {Math.floor(score).toLocaleString("ja-JP")}
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="fukuwarai-flash-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
