"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  createInitialState,
  createParticles,
  INITIAL_LIVES,
  NEUTRAL_MODE,
  type ParticleState,
  REQUIRED_HOLD_SECONDS,
  type ResonanceState,
  stepParticlesTowardNodes,
  timeLimitForRound,
  updateResonanceState,
} from "./engine/resonancePlate";
import styles from "./ResonancePlateGame.module.scss";

const PARTICLE_COUNT = 260;
const KEY_TUNE_SPEED = 2.5;
const BASE_JITTER = 0.9;
const PARTICLE_RADIUS = 1.6;

interface PlateSize {
  width: number;
  height: number;
}

interface Hud {
  score: number;
  round: number;
  lives: number;
  holdPercent: number;
  roundTimeRemaining: number;
  targetNx: number;
  targetNy: number;
  isGameOver: boolean;
}

function hudFromState(state: ResonanceState): Hud {
  return {
    score: state.score,
    round: state.round.roundNumber,
    lives: state.lives,
    holdPercent: Math.round((state.holdSeconds / REQUIRED_HOLD_SECONDS) * 100),
    roundTimeRemaining: Math.ceil(state.roundTimeRemaining),
    targetNx: state.round.targetNx,
    targetNy: state.round.targetNy,
    isGameOver: state.phase === "gameOver",
  };
}

/**
 * サーバー/クライアント双方の初回レンダリングで同じ文言になるよう、
 * 乱数(createInitialState)を使わない固定値を使う。ハイドレーション不一致を避けるため。
 */
const INITIAL_HUD: Hud = {
  score: 0,
  round: 1,
  lives: INITIAL_LIVES,
  holdPercent: 0,
  roundTimeRemaining: Math.ceil(timeLimitForRound(1)),
  targetNx: NEUTRAL_MODE,
  targetNy: NEUTRAL_MODE,
  isGameOver: false,
};

function modeToPixel(mode: number, maxMode: number, length: number): number {
  if (maxMode <= 1) return length / 2;
  return ((mode - 1) / (maxMode - 1)) * length;
}

export function ResonancePlateGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const [isPaused, setIsPaused] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const stateRef = useRef<ResonanceState>(createInitialState());
  const particlesRef = useRef<ParticleState[]>(createParticles(PARTICLE_COUNT));
  const plateSizeRef = useRef<PlateSize>({ width: 1, height: 1 });
  const pointerActiveRef = useRef(false);
  const pointerNormRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const keyboardCursorRef = useRef<{ nx: number; ny: number }>({
    nx: NEUTRAL_MODE,
    ny: NEUTRAL_MODE,
  });

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    stateRef.current = createInitialState();
    particlesRef.current = createParticles(PARTICLE_COUNT);
    pointerActiveRef.current = false;
    keyboardCursorRef.current = { nx: NEUTRAL_MODE, ny: NEUTRAL_MODE };
    setHud(hudFromState(stateRef.current));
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
    const particleGraphics = new Graphics();
    const targetGraphics = new Graphics();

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
      app.stage.addChild(targetGraphics, particleGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const updatePointerNorm = (x: number, y: number) => {
        const { width, height } = plateSizeRef.current;
        pointerNormRef.current = {
          x: Math.min(Math.max(x / Math.max(width, 1), 0), 1),
          y: Math.min(Math.max(y / Math.max(height, 1), 0), 1),
        };
      };

      const loop = new GameLoop((deltaSeconds) => {
        const { width, height } = plateSizeRef.current;
        const maxMode = stateRef.current.round.maxMode;

        const movingLeft = input.isKeyDown("arrowleft") || input.isKeyDown("a");
        const movingRight = input.isKeyDown("arrowright") || input.isKeyDown("d");
        const movingUp = input.isKeyDown("arrowup") || input.isKeyDown("w");
        const movingDown = input.isKeyDown("arrowdown") || input.isKeyDown("s");
        const keyboardActive = movingLeft || movingRight || movingUp || movingDown;

        if (keyboardActive) {
          const cursor = keyboardCursorRef.current;
          if (movingLeft) cursor.nx -= KEY_TUNE_SPEED * deltaSeconds;
          if (movingRight) cursor.nx += KEY_TUNE_SPEED * deltaSeconds;
          if (movingUp) cursor.ny -= KEY_TUNE_SPEED * deltaSeconds;
          if (movingDown) cursor.ny += KEY_TUNE_SPEED * deltaSeconds;
          cursor.nx = Math.min(Math.max(cursor.nx, 1), maxMode);
          cursor.ny = Math.min(Math.max(cursor.ny, 1), maxMode);
        }

        const isActive = pointerActiveRef.current || keyboardActive;
        const targetNx = pointerActiveRef.current
          ? 1 + pointerNormRef.current.x * (maxMode - 1)
          : keyboardCursorRef.current.nx;
        const targetNy = pointerActiveRef.current
          ? 1 + pointerNormRef.current.y * (maxMode - 1)
          : keyboardCursorRef.current.ny;

        stateRef.current = updateResonanceState(stateRef.current, deltaSeconds, {
          isActive,
          targetNx,
          targetNy,
        });
        const state = stateRef.current;
        setHud(hudFromState(state));

        const settledness = Math.min(1, state.holdSeconds / REQUIRED_HOLD_SECONDS);
        const jitterAmount = BASE_JITTER * (1 - settledness);
        stepParticlesTowardNodes(
          particlesRef.current,
          state.nx,
          state.ny,
          deltaSeconds,
          jitterAmount,
        );

        particleGraphics.clear();
        const particleColor = 0xf2f3f5;
        const glowColor = 0x6ee7ff;
        for (const particle of particlesRef.current) {
          particleGraphics
            .circle(particle.xNorm * width, particle.yNorm * height, PARTICLE_RADIUS)
            .fill({
              color: settledness > 0.5 ? glowColor : particleColor,
              alpha: 0.55 + settledness * 0.45,
            });
        }

        targetGraphics.clear();
        const x1 = modeToPixel(state.round.targetNx - state.round.toleranceNx, maxMode, width);
        const x2 = modeToPixel(state.round.targetNx + state.round.toleranceNx, maxMode, width);
        const y1 = modeToPixel(state.round.targetNy - state.round.toleranceNy, maxMode, height);
        const y2 = modeToPixel(state.round.targetNy + state.round.toleranceNy, maxMode, height);
        targetGraphics
          .rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
          .stroke({ width: 2, color: 0xffe066, alpha: 0.6 + settledness * 0.4 });
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          pointerActiveRef.current = true;
          updatePointerNorm(pointer.x, pointer.y);
        },
        onPointerMove: (pointer) => {
          if (!pointerActiveRef.current) return;
          updatePointerNorm(pointer.x, pointer.y);
        },
        onPointerUp: () => {
          pointerActiveRef.current = false;
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            handleRestart();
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
  }, [handleRestart]);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    plateSizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Resonance Plate"
      score={hud.score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="resonance-plate-stage">
        <div
          ref={canvasHostRef}
          className={styles.canvasHost}
          data-testid="resonance-plate-canvas"
        />
        <div className={styles.hud}>
          <span data-testid="resonance-plate-round">ROUND {hud.round}</span>
          <span data-testid="resonance-plate-lives">LIFE {hud.lives}</span>
          <span data-testid="resonance-plate-timer">⏱ {hud.roundTimeRemaining}s</span>
        </div>
        <div className={styles.target} data-testid="resonance-plate-target">
          目標 m={hud.targetNx} / n={hud.targetNy}
        </div>
        <div className={styles.holdBar} data-testid="resonance-plate-hold">
          <div className={styles.holdBarFill} style={{ width: `${hud.holdPercent}%` }} />
          <span className={styles.holdBarLabel}>保持 {hud.holdPercent}%</span>
        </div>
        <div className={styles.hint}>
          ドラッグ/長押しした位置で砂を鳴らす周波数を合わせ、黄色い帯の中に重ねて保持し続けよう。
        </div>
        {hud.isGameOver && (
          <div className={styles.gameOver} data-testid="resonance-plate-gameover">
            <div className={styles.gameOverTitle}>共鳴停止</div>
            <div className={styles.gameOverScore}>SCORE {hud.score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="resonance-plate-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
