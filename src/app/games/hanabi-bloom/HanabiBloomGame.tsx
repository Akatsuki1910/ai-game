"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  type BurstSuccessEvent,
  HanabiBloomWorld,
  type ShellFailedEvent,
  type ShellLaunchedEvent,
  START_SHELLS,
} from "./engine/world";
import styles from "./HanabiBloomGame.module.scss";

// 花火玉の高さ(エンジン側の正規化値)をどこまで画面の縦幅にマッピングするか。
// 満タンチャージ×ラウンド1だと理論上1.16近くまで届くため、少し余裕を持たせる。
const MAX_VISUAL_HEIGHT = 1.3;
const SKY_TOP_RATIO = 0.08;
const GROUND_RATIO = 0.9;

const SKY_COLOR_TOP = 0x090716;
const SKY_COLOR_BOTTOM = 0x160c22;
const PAD_COLOR = 0x3a2f4a;
const BAND_COLOR = 0xffd166;
const SHELL_COLOR = 0xfff3c4;
const TRAIL_COLOR = 0xffb454;
const SUCCESS_TEXT_COLOR = 0x7cf5c4;
const FAIL_TEXT_COLOR = 0xff6b6b;

const BURST_PALETTE = [0xff6b6b, 0xffd166, 0x6ee7ff, 0x7cf5c4, 0xff9ff3, 0xffffff];
const BURST_PARTICLE_COUNT = 28;
const BURST_LIFETIME = 0.9;
const FIZZLE_PARTICLE_COUNT = 10;
const FIZZLE_LIFETIME = 0.5;

const POPUP_LIFETIME = 1.0;
const TRAIL_MAX_LENGTH = 14;

const STAR_COUNT = 46;

interface FloatingPopup {
  text: Text;
  age: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
  color: number;
  radius: number;
}

interface TrailPoint {
  x: number;
  y: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function heightToScreenY(height: number, groundY: number, skyTopY: number): number {
  const ratio = clamp01(height / MAX_VISUAL_HEIGHT);
  return groundY - ratio * (groundY - skyTopY);
}

export function HanabiBloomGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [combo, setCombo] = useState(0);
  const [shellsRemaining, setShellsRemaining] = useState(START_SHELLS);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HanabiBloomWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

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

  const handlePrimaryDown = useCallback(() => {
    if (!worldRef.current || loopRef.current?.isPaused) return;
    const world = worldRef.current;
    if (world.phase === "ready") {
      world.startCharging();
    } else if (world.phase === "flying") {
      world.attemptDetonate();
    }
  }, []);

  const handlePrimaryUp = useCallback(() => {
    if (!worldRef.current || loopRef.current?.isPaused) return;
    worldRef.current.releaseCharge();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new HanabiBloomWorld();
    worldRef.current = world;

    const skyGraphics = new Graphics();
    const padGraphics = new Graphics();
    const bandGraphics = new Graphics();
    const shellGraphics = new Graphics();
    const gaugeGraphics = new Graphics();
    const particleGraphics = new Graphics();
    const popupHost = new Container();

    const trail: TrailPoint[] = [];
    const particles: Particle[] = [];
    const floatingPopups: FloatingPopup[] = [];
    const starRatios = Array.from({ length: STAR_COUNT }, () => ({
      x: Math.random(),
      y: Math.random() * SKY_TOP_RATIO + Math.random() * (GROUND_RATIO - SKY_TOP_RATIO) * 0.7,
      size: Math.random() * 1.4 + 0.6,
      twinklePhase: Math.random() * Math.PI * 2,
    }));

    const spawnPopup = (label: string, color: number, x: number, y: number, fontSize = 20) => {
      const text = new Text({ text: label, style: { fill: color, fontSize, fontWeight: "700" } });
      text.anchor.set(0.5, 0.5);
      text.position.set(x, y);
      popupHost.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    const spawnBurst = (x: number, y: number) => {
      for (let i = 0; i < BURST_PARTICLE_COUNT; i++) {
        const angle = (i / BURST_PARTICLE_COUNT) * Math.PI * 2 + Math.random() * 0.3;
        const speed = 80 + Math.random() * 160;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          lifetime: BURST_LIFETIME * (0.7 + Math.random() * 0.5),
          color: BURST_PALETTE[Math.floor(Math.random() * BURST_PALETTE.length)],
          radius: 2 + Math.random() * 2.5,
        });
      }
    };

    const spawnFizzle = (x: number, y: number) => {
      for (let i = 0; i < FIZZLE_PARTICLE_COUNT; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 20 + Math.random() * 40;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed * 0.6 + 20,
          age: 0,
          lifetime: FIZZLE_LIFETIME,
          color: 0x7a7a82,
          radius: 1.5 + Math.random() * 1.5,
        });
      }
    };

    world.onShellLaunched = (_event: ShellLaunchedEvent) => {
      trail.length = 0;
    };
    world.onBurstSuccess = ({ points, combo: comboCount }: BurstSuccessEvent) => {
      const { width, height } = sizeRef.current;
      const groundY = height * GROUND_RATIO;
      const skyTopY = height * SKY_TOP_RATIO;
      const y = heightToScreenY(world.height, groundY, skyTopY);
      spawnBurst(width / 2, y);
      const label = comboCount > 1 ? `開花! +${points} COMBO x${comboCount}` : `開花! +${points}`;
      spawnPopup(label, SUCCESS_TEXT_COLOR, width / 2, Math.max(y - 30, 20));
    };
    world.onShellFailed = ({ reason }: ShellFailedEvent) => {
      const { width, height } = sizeRef.current;
      const groundY = height * GROUND_RATIO;
      const skyTopY = height * SKY_TOP_RATIO;
      const y = heightToScreenY(world.height, groundY, skyTopY);
      spawnFizzle(width / 2, y);
      spawnPopup(
        reason === "dud" ? "不発…" : "タイミングが外れた",
        FAIL_TEXT_COLOR,
        width / 2,
        Math.max(y - 30, 20),
        18,
      );
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: SKY_COLOR_BOTTOM,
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
      app.stage.addChild(
        skyGraphics,
        padGraphics,
        bandGraphics,
        particleGraphics,
        shellGraphics,
        gaugeGraphics,
        popupHost,
      );
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setRound(world.round);
        setCombo(world.combo);
        setShellsRemaining(world.shellsRemaining);
        if (world.isOver) setIsOver(true);

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          const groundY = height * GROUND_RATIO;
          const skyTopY = height * SKY_TOP_RATIO;
          const padX = width / 2;

          skyGraphics.clear();
          skyGraphics
            .rect(0, 0, width, groundY)
            .fill({ color: SKY_COLOR_TOP, alpha: 1 })
            .rect(0, groundY, width, height - groundY)
            .fill({ color: 0x050308, alpha: 1 });
          for (const star of starRatios) {
            const twinkle = 0.5 + 0.5 * Math.sin(elapsedSeconds * 1.6 + star.twinklePhase);
            skyGraphics
              .circle(star.x * width, star.y * height, star.size)
              .fill({ color: 0xffffff, alpha: 0.3 + twinkle * 0.5 });
          }

          padGraphics.clear();
          padGraphics
            .roundRect(padX - 34, groundY - 6, 68, 10, 3)
            .fill({ color: PAD_COLOR, alpha: 0.9 });

          const bandTopY = heightToScreenY(world.bandMax, groundY, skyTopY);
          const bandBottomY = heightToScreenY(world.bandMin, groundY, skyTopY);
          bandGraphics.clear();
          bandGraphics
            .rect(0, bandTopY, width, Math.max(2, bandBottomY - bandTopY))
            .fill({ color: BAND_COLOR, alpha: world.phase === "flying" ? 0.22 : 0.14 })
            .rect(0, bandTopY, width, 2)
            .fill({ color: BAND_COLOR, alpha: 0.55 })
            .rect(0, bandBottomY - 2, width, 2)
            .fill({ color: BAND_COLOR, alpha: 0.55 });

          const shellY =
            world.phase === "flying"
              ? heightToScreenY(world.height, groundY, skyTopY)
              : groundY - 8;
          shellGraphics.clear();

          if (world.phase === "flying") {
            trail.push({ x: padX, y: shellY });
            if (trail.length > TRAIL_MAX_LENGTH) trail.shift();
            for (let i = 0; i < trail.length; i++) {
              const point = trail[i];
              const trailAlpha = (i / trail.length) * 0.5;
              shellGraphics
                .circle(point.x, point.y, 2 + (i / trail.length) * 2)
                .fill({ color: TRAIL_COLOR, alpha: trailAlpha });
            }
          } else {
            trail.length = 0;
          }

          shellGraphics
            .circle(padX, shellY, 7)
            .fill({ color: SHELL_COLOR, alpha: 0.95 })
            .circle(padX, shellY, 11)
            .stroke({ width: 2, color: SHELL_COLOR, alpha: 0.35 });

          gaugeGraphics.clear();
          if (world.phase === "charging") {
            const barWidth = Math.min(width * 0.4, 220);
            const barHeight = 10;
            const barX = padX - barWidth / 2;
            const barY = groundY + 14;
            gaugeGraphics
              .roundRect(barX, barY, barWidth, barHeight, 5)
              .fill({ color: 0x161b26, alpha: 0.85 });
            gaugeGraphics.roundRect(barX, barY, barWidth * world.chargeRatio, barHeight, 5).fill({
              color: world.chargeRatio >= 1 ? BAND_COLOR : SHELL_COLOR,
              alpha: 0.95,
            });
          }
        }

        particleGraphics.clear();
        for (let i = particles.length - 1; i >= 0; i--) {
          const particle = particles[i];
          particle.age += deltaSeconds;
          if (particle.age >= particle.lifetime) {
            particles.splice(i, 1);
            continue;
          }
          particle.x += particle.vx * deltaSeconds;
          particle.y += particle.vy * deltaSeconds;
          particle.vy += 70 * deltaSeconds;
          const lifeRatio = 1 - particle.age / particle.lifetime;
          particleGraphics
            .circle(particle.x, particle.y, particle.radius * lifeRatio)
            .fill({ color: particle.color, alpha: lifeRatio });
        }

        for (let i = floatingPopups.length - 1; i >= 0; i--) {
          const entry = floatingPopups[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 22;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            popupHost.removeChild(entry.text);
            entry.text.destroy();
            floatingPopups.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: () => {
          handlePrimaryDown();
        },
        onPointerUp: () => {
          handlePrimaryUp();
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
          } else if (key === "r") {
            world.reset();
            setIsOver(false);
          } else if (key === "enter") {
            handlePrimaryDown();
          }
        },
        onKeyUp: (key) => {
          if (key === "enter") {
            handlePrimaryUp();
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
  }, [handlePrimaryDown, handlePrimaryUp]);

  useEffect(() => {
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Hanabi Bloom"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="hanabi-bloom-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="hanabi-bloom-canvas" />
        <div className={styles.hud}>
          <span className={styles.round} data-testid="hanabi-bloom-round">
            ROUND {round}
          </span>
          <span className={styles.shells} data-testid="hanabi-bloom-shells">
            残り花火 {shellsRemaining}
          </span>
          {combo >= 2 && (
            <span className={styles.combo} data-testid="hanabi-bloom-combo">
              COMBO {combo}
            </span>
          )}
        </div>
        <div className={styles.hint}>
          長押しで花火をため、離すと発射。上昇中にタップ(またはEnterキー)で、光る帯の中に入ったタイミングを狙って起爆せよ。外すか不発になると花火玉が1つ減る。Space:
          一時停止 / R: リセット。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="hanabi-bloom-gameover">
            <div className={styles.gameOverTitle}>打ち上げ終了</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="hanabi-bloom-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
