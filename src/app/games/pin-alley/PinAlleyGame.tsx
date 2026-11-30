"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  BALL_RADIUS,
  PIN_RADIUS,
  PinAlleyWorld,
  type SpinType,
  type ThrowSettledEvent,
  TOTAL_THROWS,
} from "./engine/world";
import styles from "./PinAlleyGame.module.scss";

const GRAB_RADIUS = 48;
const AIM_LINE_SCALE = 1.4;
const POPUP_LIFETIME = 1.1;

const SPIN_LABEL: Record<SpinType, string> = {
  straight: "直球",
  "hook-left": "左フック",
  "hook-right": "右フック",
};

interface FloatingPopup {
  text: Text;
  age: number;
}

function laneBreakHint(laneBreak: number): string {
  if (Math.abs(laneBreak) < 2) return "レーン: 流れなし";
  const arrow = laneBreak > 0 ? "→" : "←";
  return `レーン: ${arrow} ${Math.round(Math.abs(laneBreak))}`;
}

function throwResultLabel(event: ThrowSettledEvent): string {
  if (event.isGutter) return "GUTTER";
  if (event.isStrike) return "STRIKE!";
  return `${event.knockedCount} pins`;
}

export function PinAlleyGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [throwsUsed, setThrowsUsed] = useState(0);
  const [combo, setCombo] = useState(0);
  const [laneBreak, setLaneBreak] = useState(0);
  const [selectedSpin, setSelectedSpin] = useState<SpinType>("straight");
  const [lastResultLabel, setLastResultLabel] = useState("");
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<PinAlleyWorld | null>(null);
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
    setLastResultLabel("");
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleSelectSpin = useCallback((spin: SpinType) => {
    worldRef.current?.selectSpin(spin);
    setSelectedSpin(spin);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new PinAlleyWorld(1, 1);
    worldRef.current = world;

    const laneGraphics = new Graphics();
    const pinGraphics = new Graphics();
    const ballGraphics = new Graphics();
    const aimGraphics = new Graphics();
    const popupContainer = new Container();
    const floatingPopups: FloatingPopup[] = [];
    let drawnLaneWidth = -1;
    let drawnLaneHeight = -1;
    let draggingPointerId: number | null = null;

    world.onThrowSettled = (event) => {
      setLastResultLabel(throwResultLabel(event));
      const label = throwResultLabel(event);
      const text = new Text({
        text: label,
        style: {
          fill: event.isStrike ? 0xffe066 : event.isGutter ? 0xff6b6b : 0xf2f3f5,
          fontSize: event.isStrike ? 26 : 20,
          fontWeight: "800",
        },
      });
      text.anchor.set(0.5, 1);
      text.position.set(world.width * 0.5, world.height * 0.45);
      popupContainer.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x070810,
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
      app.stage.addChild(laneGraphics, pinGraphics, ballGraphics, aimGraphics, popupContainer);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);
        setScore(world.score);
        setThrowsUsed(world.throwsUsed);
        setCombo(world.combo);
        setLaneBreak(world.laneBreak);
        if (world.isOver) setIsOver(true);

        if (drawnLaneWidth !== world.width || drawnLaneHeight !== world.height) {
          drawnLaneWidth = world.width;
          drawnLaneHeight = world.height;
          laneGraphics
            .clear()
            .rect(0, 0, world.width, world.height)
            .fill({ color: 0x14161d })
            .rect(world.laneLeft, 0, world.laneRight - world.laneLeft, world.height)
            .fill({ color: 0x1f2330 });
        }

        pinGraphics.clear();
        for (const pin of world.pins) {
          if (pin.isStanding) {
            pinGraphics
              .circle(pin.x, pin.y, PIN_RADIUS)
              .fill({ color: 0xfff4e0 })
              .stroke({ width: 2, color: 0x3a3c45 });
          } else {
            pinGraphics
              .ellipse(pin.x, pin.y, PIN_RADIUS * 1.2, PIN_RADIUS * 0.45)
              .fill({ color: 0x4a4d57, alpha: 0.75 });
          }
        }

        // 構え中は物理的には止まっているが、見た目にも生きたゲームだと分かるよう軽く上下に揺らす。
        const idleBobY = world.phase === "aiming" ? Math.sin(elapsedSeconds * 2.4) * 3 : 0;
        ballGraphics
          .clear()
          .circle(world.ball.x, world.ball.y + idleBobY, BALL_RADIUS)
          .fill({ color: 0x6ee7ff })
          .stroke({ width: 2, color: 0xffffff, alpha: 0.5 });

        aimGraphics.clear();
        const preview = world.aimPreview;
        if (preview) {
          const tipX = world.ball.x - preview.pullX * AIM_LINE_SCALE;
          const tipY = world.ball.y - preview.pullY * AIM_LINE_SCALE;
          aimGraphics
            .moveTo(world.ball.x, world.ball.y)
            .lineTo(tipX, tipY)
            .stroke({ width: 3, color: 0xffe066, alpha: 0.3 + preview.powerT * 0.6 });
          aimGraphics.circle(tipX, tipY, 5).fill({ color: 0xffe066, alpha: 0.9 });
        }

        for (let i = floatingPopups.length - 1; i >= 0; i--) {
          const entry = floatingPopups[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 22;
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
          if (loop.isPaused || draggingPointerId !== null) return;
          const dist = Math.hypot(pointer.x - world.ball.x, pointer.y - world.ball.y);
          if (dist > GRAB_RADIUS) return;
          draggingPointerId = pointer.id;
          world.startAim(pointer.x, pointer.y);
        },
        onPointerMove: (pointer) => {
          if (loop.isPaused || pointer.id !== draggingPointerId) return;
          world.updateAim(pointer.x, pointer.y);
        },
        onPointerUp: (pointer) => {
          if (pointer.id !== draggingPointerId) return;
          draggingPointerId = null;
          if (loop.isPaused) return;
          world.release();
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
            setLastResultLabel("");
          } else if (key === "1") {
            handleSelectSpin("straight");
          } else if (key === "2") {
            handleSelectSpin("hook-left");
          } else if (key === "3") {
            handleSelectSpin("hook-right");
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
  }, [handleSelectSpin]);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    worldRef.current?.resize(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Pin Alley"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="pin-alley-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="pin-alley-canvas" />
        <div className={styles.hud}>
          <span className={styles.throws} data-testid="pin-alley-throws">
            投球 {throwsUsed}/{TOTAL_THROWS}
          </span>
          {combo > 0 && (
            <span className={styles.combo} data-testid="pin-alley-combo">
              COMBO {combo}
            </span>
          )}
        </div>
        <div className={styles.laneBreakHint} data-testid="pin-alley-lane-break">
          {laneBreakHint(laneBreak)}
        </div>
        {lastResultLabel && (
          <div className={styles.lastResult} data-testid="pin-alley-last-result">
            {lastResultLabel}
          </div>
        )}
        <div className={styles.hint}>
          ボール付近を下にドラッグして引き、離すと逆方向(ピン側)へ投球。横に引くほどコースが曲がる。レーンの流れ(オイル)を見て、打ち消すフックを選んでから投げよう。中央のポケットを直撃させるとストライク。
        </div>
        <div className={styles.spinRow}>
          {(["straight", "hook-left", "hook-right"] as const).map((spin) => (
            <button
              key={spin}
              type="button"
              className={
                selectedSpin === spin
                  ? `${styles.spinButton} ${styles.spinButtonActive}`
                  : styles.spinButton
              }
              onClick={() => handleSelectSpin(spin)}
              aria-pressed={selectedSpin === spin}
              data-testid={`pin-alley-spin-${spin}`}
            >
              {SPIN_LABEL[spin]}
            </button>
          ))}
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="pin-alley-gameover">
            <div className={styles.gameOverTitle}>全{TOTAL_THROWS}投終了</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="pin-alley-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
