"use client";

import { Application, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { GhostFrequencyWorld } from "./engine/world";
import styles from "./GhostFrequencyGame.module.scss";

interface FloatingText {
  text: Text;
  age: number;
}

type AudioCapableWindow = Window & { webkitAudioContext?: typeof AudioContext };

const POPUP_LIFETIME = 1.1;
const KEY_MOVE_SPEED = 0.6; // 正規化座標/秒
const MIN_FREQ_HZ = 220;
const MAX_FREQ_HZ = 880;
const MAX_GAIN = 0.1;
const AUDIO_SMOOTHING_SECONDS = 0.04;
const MOVE_KEYS = ["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s"];

function yFracToFrequency(yFrac: number): number {
  // y=0(上)が高音、y=1(下)が低音になるよう指数補間する(周波数は対数的に感じるため)。
  return MAX_FREQ_HZ * (MIN_FREQ_HZ / MAX_FREQ_HZ) ** yFrac;
}

function xFracToGain(xFrac: number): number {
  return xFrac * MAX_GAIN;
}

export function GhostFrequencyGame() {
  const { ref: stageRef } = useElementSize<HTMLDivElement>();
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const worldRef = useRef<GhostFrequencyWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const audioUnavailableRef = useRef(false);

  const [score, setScore] = useState(0);
  const [purity, setPurity] = useState(1);
  const [round, setRound] = useState(0);
  const [isTracking, setIsTracking] = useState(true);
  const [isPerforming, setIsPerforming] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const silenceAudio = useCallback((): void => {
    const ctx = audioContextRef.current;
    const gain = gainRef.current;
    if (!ctx || !gain) return;
    gain.gain.setTargetAtTime(0, ctx.currentTime, AUDIO_SMOOTHING_SECONDS);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new GhostFrequencyWorld();
    worldRef.current = world;

    const bgGraphics = new Graphics();
    const trailGraphics = new Graphics();
    const toleranceGraphics = new Graphics();
    const linkGraphics = new Graphics();
    const ghostGraphics = new Graphics();
    const handGraphics = new Graphics();
    const popupTexts: FloatingText[] = [];

    const ghostTrail: { x: number; y: number }[] = [];
    const TRAIL_MAX_POINTS = 40;

    let isPointerHolding = false;

    const ensureAudio = (): void => {
      if (audioContextRef.current || audioUnavailableRef.current) return;
      try {
        const AudioContextCtor =
          window.AudioContext ?? (window as AudioCapableWindow).webkitAudioContext;
        if (!AudioContextCtor) {
          audioUnavailableRef.current = true;
          return;
        }
        const ctx = new AudioContextCtor();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(ctx.destination);
        const oscillator = ctx.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.value = yFracToFrequency(world.playerY);
        oscillator.connect(gain);
        oscillator.start();
        audioContextRef.current = ctx;
        gainRef.current = gain;
        oscillatorRef.current = oscillator;
        ctx.resume().catch(() => {});
      } catch {
        audioUnavailableRef.current = true;
      }
    };

    world.onPhraseCleared = (bonus, clearedRound) => {
      const text = new Text({
        text: `フレーズ完走! +${bonus} (${clearedRound}節目へ)`,
        style: { fill: 0x7cf5c4, fontSize: 16, fontWeight: "700" },
      });
      text.anchor.set(0.5, 1);
      text.position.set(app.screen.width / 2, app.screen.height * 0.25);
      app.stage.addChild(text);
      popupTexts.push({ text, age: 0 });
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0b0a14,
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
        bgGraphics,
        trailGraphics,
        toleranceGraphics,
        linkGraphics,
        ghostGraphics,
        handGraphics,
      );
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        const width = app.screen.width || 1;
        const height = app.screen.height || 1;
        const minDim = Math.min(width, height);

        const keyboardHeld = MOVE_KEYS.some((key) => input.isKeyDown(key));
        if (keyboardHeld && !world.isOver) {
          let px = world.playerX;
          let py = world.playerY;
          if (input.isKeyDown("arrowleft") || input.isKeyDown("a"))
            px -= KEY_MOVE_SPEED * deltaSeconds;
          if (input.isKeyDown("arrowright") || input.isKeyDown("d"))
            px += KEY_MOVE_SPEED * deltaSeconds;
          if (input.isKeyDown("arrowup") || input.isKeyDown("w"))
            py -= KEY_MOVE_SPEED * deltaSeconds;
          if (input.isKeyDown("arrowdown") || input.isKeyDown("s"))
            py += KEY_MOVE_SPEED * deltaSeconds;
          world.setPlayerPosition(px, py);
        }

        const performingNow = (isPointerHolding || keyboardHeld) && !world.isOver;
        world.setPerforming(performingNow);

        world.step(deltaSeconds);

        setScore(world.score);
        setPurity(world.purity);
        setRound(world.round);
        setIsTracking(world.isTracking);
        setIsPerforming(performingNow);
        if (world.isOver) setIsOver(true);

        const ctx = audioContextRef.current;
        const gain = gainRef.current;
        const oscillator = oscillatorRef.current;
        if (ctx && gain && oscillator) {
          const targetGain = performingNow ? xFracToGain(world.playerX) : 0;
          const targetFreq = yFracToFrequency(world.playerY);
          gain.gain.setTargetAtTime(targetGain, ctx.currentTime, AUDIO_SMOOTHING_SECONDS);
          oscillator.frequency.setTargetAtTime(
            targetFreq,
            ctx.currentTime,
            AUDIO_SMOOTHING_SECONDS,
          );
        }

        // 背景: ゆっくり明滅する同心円(霊域の気配)
        bgGraphics.clear();
        for (let i = 0; i < 3; i++) {
          const pulse = (Math.sin(elapsedSeconds * 0.4 + i * 2.1) + 1) / 2;
          bgGraphics
            .circle(width / 2, height / 2, minDim * (0.25 + i * 0.16))
            .stroke({ width: 1, color: 0x6ee7ff, alpha: 0.03 + pulse * 0.04 });
        }

        const ghost = world.ghostPosition;
        const ghostPx = { x: ghost.x * width, y: ghost.y * height };
        const handPx = { x: world.playerX * width, y: world.playerY * height };

        ghostTrail.push({ x: ghostPx.x, y: ghostPx.y });
        if (ghostTrail.length > TRAIL_MAX_POINTS) ghostTrail.shift();

        trailGraphics.clear();
        for (let i = 1; i < ghostTrail.length; i++) {
          const alpha = (i / ghostTrail.length) * 0.35;
          trailGraphics
            .moveTo(ghostTrail[i - 1].x, ghostTrail[i - 1].y)
            .lineTo(ghostTrail[i].x, ghostTrail[i].y)
            .stroke({ width: 2, color: 0x9f7cff, alpha });
        }

        toleranceGraphics.clear();
        toleranceGraphics
          .ellipse(
            ghostPx.x,
            ghostPx.y,
            world.toleranceRadius * width,
            world.toleranceRadius * height,
          )
          .stroke({ width: 1.5, color: 0x9f7cff, alpha: 0.35 });

        linkGraphics.clear();
        if (!world.isTracking) {
          linkGraphics
            .moveTo(handPx.x, handPx.y)
            .lineTo(ghostPx.x, ghostPx.y)
            .stroke({ width: 1, color: 0xffb454, alpha: 0.4 });
        }

        const ghostPulse = 0.85 + Math.sin(elapsedSeconds * 4) * 0.15;
        ghostGraphics.clear();
        ghostGraphics
          .circle(ghostPx.x, ghostPx.y, minDim * 0.03)
          .fill({ color: 0x9f7cff, alpha: ghostPulse * 0.9 });
        ghostGraphics
          .circle(ghostPx.x, ghostPx.y, minDim * 0.05)
          .stroke({ width: 1, color: 0x9f7cff, alpha: ghostPulse * 0.4 });

        handGraphics.clear();
        const handColor = !performingNow ? 0x6b6f7a : world.isTracking ? 0x7cf5c4 : 0xffb454;
        handGraphics
          .circle(handPx.x, handPx.y, minDim * 0.022)
          .fill({ color: handColor, alpha: 0.95 });
        handGraphics
          .circle(handPx.x, handPx.y, minDim * 0.022)
          .stroke({ width: 1.5, color: 0x05060a, alpha: 0.6 });

        for (let i = popupTexts.length - 1; i >= 0; i--) {
          const entry = popupTexts[i];
          entry.age += deltaSeconds;
          entry.text.position.y -= deltaSeconds * 20;
          entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
          if (entry.age >= POPUP_LIFETIME) {
            app.stage.removeChild(entry.text);
            entry.text.destroy();
            popupTexts.splice(i, 1);
          }
        }
      }, 0.1);

      input.addListener({
        onPointerDown: (pointer) => {
          if (loop.isPaused || world.isOver) return;
          ensureAudio();
          isPointerHolding = true;
          world.setPlayerPosition(pointer.x / app.screen.width, pointer.y / app.screen.height);
        },
        onPointerMove: (pointer) => {
          if (!isPointerHolding || loop.isPaused) return;
          world.setPlayerPosition(pointer.x / app.screen.width, pointer.y / app.screen.height);
        },
        onPointerUp: () => {
          isPointerHolding = false;
        },
        onKeyDown: (key) => {
          if (key === " ") {
            const nowPaused = loop.togglePause();
            setIsPaused(nowPaused);
            if (nowPaused) silenceAudio();
            return;
          }
          if (key === "r") {
            world.reset();
            setIsOver(false);
            return;
          }
          if (MOVE_KEYS.includes(key)) {
            ensureAudio();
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
      if (oscillatorRef.current) {
        try {
          oscillatorRef.current.stop();
        } catch {
          // 既にcloseされたAudioContext上で停止しようとした場合は無視してよい。
        }
        oscillatorRef.current = null;
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      gainRef.current = null;
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
    };
  }, [silenceAudio]);

  const handleTogglePause = (): void => {
    if (!loopRef.current) return;
    const nowPaused = loopRef.current.togglePause();
    setIsPaused(nowPaused);
    if (nowPaused) silenceAudio();
  };

  const handleRestart = (): void => {
    worldRef.current?.reset();
    setIsOver(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  };

  const statusLabel = isOver
    ? "演奏終了"
    : isTracking
      ? "追従中"
      : isPerforming
        ? "ズレ中"
        : "未接触";

  return (
    <GameShell
      title="Ghost Frequency"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner}>
        <div ref={canvasHostRef} className={styles.canvasHost} />
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="ghost-frequency-purity">
            純度 {Math.round(purity * 100)}%
          </span>
          <span className={styles.badge} data-testid="ghost-frequency-round">
            {round + 1}節目
          </span>
          <span className={styles.badge} data-testid="ghost-frequency-status">
            {statusLabel}
          </span>
        </div>
        <div className={styles.hint}>
          ドラッグ/長押しで手(オーブ)を動かし、漂うゴーストに重ねて音程・音量を合わせ続けよう。重なっている間だけ音が鳴り、純度が回復してスコアが伸びる。離れるほど純度が減り、0になると演奏終了。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="ghost-frequency-game-over">
            <div className={styles.gameOverTitle}>演奏終了</div>
            <div className={styles.gameOverScore}>
              SCORE {Math.floor(score).toLocaleString("ja-JP")}
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="ghost-frequency-restart"
            >
              もう一度演奏する
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
