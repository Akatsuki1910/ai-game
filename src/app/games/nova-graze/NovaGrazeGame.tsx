"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  type ArenaLayout,
  BOSS_POSITION,
  bossHpForWave,
  computeArenaLayout,
  GRAZE_DISTANCE,
  HIT_DISTANCE,
  NovaWorld,
  START_LIVES,
  toLogicalPoint,
  toScreenPoint,
} from "./engine/world";
import styles from "./NovaGrazeGame.module.scss";

const COLOR_ARENA_RING = 0x2b2f3a;
const COLOR_BOSS = 0xff6b6b;
const COLOR_RADIAL_BULLET = 0xffb454;
const COLOR_AIMED_BULLET = 0xff6b6b;
const COLOR_PLAYER = 0x7cf5c4;
const COLOR_PLAYER_INVULN = 0xf2f3f5;
const COLOR_GRAZE_RING = 0x6ee7ff;
const COLOR_HIT_RING = 0xff6b6b;

const BULLET_RADIUS_PX_RATIO = 0.018;
const PLAYER_RADIUS_PX_RATIO = 0.03;

export function NovaGrazeGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(START_LIVES);
  const [wave, setWave] = useState(1);
  const [bossHp, setBossHp] = useState(bossHpForWave(1));
  const [bossHpMax, setBossHpMax] = useState(bossHpForWave(1));
  const [overdrivePercent, setOverdrivePercent] = useState(0);
  const [isOverdriveReady, setIsOverdriveReady] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<NovaWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const layoutRef = useRef<ArenaLayout>({ centerX: 0, centerY: 0, radius: 0 });
  const dragPointerIdRef = useRef<number | null>(null);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    dragPointerIdRef.current = null;
    setIsOver(false);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleFireOverdrive = useCallback(() => {
    worldRef.current?.fireOverdrive();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new NovaWorld();
    worldRef.current = world;

    const arenaGraphics = new Graphics();
    const entitiesGraphics = new Graphics();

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
      app.stage.addChild(arenaGraphics, entitiesGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        const axisX =
          (input.isKeyDown("arrowright") || input.isKeyDown("d") ? 1 : 0) -
          (input.isKeyDown("arrowleft") || input.isKeyDown("a") ? 1 : 0);
        const axisY =
          (input.isKeyDown("arrowdown") || input.isKeyDown("s") ? 1 : 0) -
          (input.isKeyDown("arrowup") || input.isKeyDown("w") ? 1 : 0);
        world.setMoveAxis(axisX, axisY);

        world.step(deltaSeconds);

        setScore(world.score);
        setLives(world.lives);
        setWave(world.wave);
        setBossHp(world.bossHp);
        setBossHpMax(world.bossHpMax);
        setOverdrivePercent(Math.round(world.overdriveCharge * 100));
        setIsOverdriveReady(world.isOverdriveReady);
        if (world.isOver) setIsOver(true);

        const layout = layoutRef.current;

        arenaGraphics.clear();
        arenaGraphics
          .circle(layout.centerX, layout.centerY, layout.radius)
          .stroke({ width: 2, color: COLOR_ARENA_RING, alpha: 0.8 });

        // 弾がまだ発生していない最初の数秒間も画面が止まった絵に見えないよう、
        // ボスのコアを常時脈動させる(ゲームロジックには影響しない見た目だけの演出)。
        const bossPulse = 1 + Math.sin(elapsedSeconds * 4) * 0.18;
        const bossScreen = toScreenPoint(BOSS_POSITION, layout);
        arenaGraphics
          .circle(bossScreen.x, bossScreen.y, layout.radius * 0.045 * bossPulse)
          .fill({ color: COLOR_BOSS, alpha: 0.95 });

        entitiesGraphics.clear();

        const bulletRadiusPx = layout.radius * BULLET_RADIUS_PX_RATIO;
        for (const bullet of world.bullets) {
          const screen = toScreenPoint(bullet, layout);
          entitiesGraphics.circle(screen.x, screen.y, bulletRadiusPx).fill({
            color: bullet.kind === "radial" ? COLOR_RADIAL_BULLET : COLOR_AIMED_BULLET,
            alpha: bullet.grazed ? 0.45 : 0.95,
          });
        }

        const playerScreen = toScreenPoint(world.playerPos, layout);
        const isFlashing = world.invulnTimer > 0 && Math.floor(world.invulnTimer * 10) % 2 === 0;

        entitiesGraphics
          .circle(playerScreen.x, playerScreen.y, layout.radius * GRAZE_DISTANCE)
          .stroke({ width: 1, color: COLOR_GRAZE_RING, alpha: 0.35 });
        entitiesGraphics
          .circle(playerScreen.x, playerScreen.y, layout.radius * HIT_DISTANCE)
          .stroke({ width: 1, color: COLOR_HIT_RING, alpha: 0.5 });

        const playerRadiusPx = layout.radius * PLAYER_RADIUS_PX_RATIO;
        entitiesGraphics
          .circle(playerScreen.x, playerScreen.y, playerRadiusPx)
          .fill({ color: isFlashing ? COLOR_PLAYER_INVULN : COLOR_PLAYER, alpha: 0.95 });
      }, 0.1);

      function dragToLogical(x: number, y: number) {
        const logical = toLogicalPoint(x, y, layoutRef.current);
        world.setPlayerPosition(logical.x, logical.y);
      }

      input.addListener({
        onPointerDown: (pointer) => {
          if (dragPointerIdRef.current !== null) return;
          dragPointerIdRef.current = pointer.id;
          dragToLogical(pointer.x, pointer.y);
        },
        onPointerMove: (pointer) => {
          if (dragPointerIdRef.current !== pointer.id) return;
          dragToLogical(pointer.x, pointer.y);
        },
        onPointerUp: (pointer) => {
          if (dragPointerIdRef.current === pointer.id) dragPointerIdRef.current = null;
        },
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            handleRestart();
            return;
          }
          if (key === "f" || key === "enter") {
            handleFireOverdrive();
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
  }, [handleRestart, handleFireOverdrive]);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    layoutRef.current = computeArenaLayout(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Nova Graze"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="nova-graze-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="nova-graze-canvas" />
        <div className={styles.hud}>
          <span className={styles.wave} data-testid="nova-graze-wave">
            WAVE {wave}
          </span>
          <div className={styles.bossHpTrack}>
            <div
              className={styles.bossHpFill}
              data-testid="nova-graze-boss-hp"
              style={{ width: `${bossHpMax > 0 ? (bossHp / bossHpMax) * 100 : 0}%` }}
            />
          </div>
          <span className={styles.lives} data-testid="nova-graze-lives">
            {"♥".repeat(Math.max(0, lives))}
          </span>
        </div>
        <div className={styles.bottomHud}>
          <div className={styles.overdriveTrack}>
            <div
              className={styles.overdriveFill}
              data-testid="nova-graze-overdrive"
              data-ready={isOverdriveReady}
              style={{ width: `${overdrivePercent}%` }}
            />
          </div>
          <button
            type="button"
            className={styles.fireButton}
            data-testid="nova-graze-fire"
            data-ready={isOverdriveReady}
            disabled={!isOverdriveReady}
            onClick={handleFireOverdrive}
          >
            OVERDRIVE
          </button>
        </div>
        <div className={styles.hint}>
          ドラッグで自機を移動。ボスの間際(内側の赤丸より外・外側の青丸より内)で弾をかすらせ続けると
          OVERDRIVEが満ちる。赤丸の内側に入ると被弾するので注意。満ちたらOVERDRIVEボタンかEnter/Fキーで発射。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="nova-graze-gameover">
            <div className={styles.gameOverTitle}>GAME OVER</div>
            <div className={styles.gameOverScore}>
              SCORE {Math.floor(score).toLocaleString("ja-JP")}
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="nova-graze-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
