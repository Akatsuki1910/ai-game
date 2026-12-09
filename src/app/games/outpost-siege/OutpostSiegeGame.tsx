"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  CORE_MAX_HP,
  type EnemyKind,
  type GameOverEvent,
  LANE_COUNT,
  OutpostSiegeWorld,
  SLOTS_PER_LANE,
} from "./engine/world";
import styles from "./OutpostSiegeGame.module.scss";

const FIELD_RADIUS_RATIO = 0.42;
const CORE_VISUAL_RADIUS = 22;
const HP_RING_RADIUS = CORE_VISUAL_RADIUS + 7;
const BREACH_FLASH_DECAY_PER_SECOND = 1.2;
const BREACH_FLASH_PEAK = 0.4;

const LANE_LINE_COLOR = 0x2b2f3a;
const CORE_FILL_COLOR = 0x11131a;
const CORE_HEALTHY_COLOR = 0x6ee7ff;
const CORE_LOW_HP_COLOR = 0xff6b6b;
const TURRET_RANGE_COLOR = 0x7cf5c4;
const BEAM_COLOR = 0xffd166;
const ENEMY_HP_BACK_COLOR = 0x11131a;
const ENEMY_HP_FILL_COLOR = 0x7cf5c4;
const FLASH_COLOR = 0xff0000;

const ENEMY_COLORS: Record<EnemyKind, number> = {
  grunt: 0xffb454,
  runner: 0x6ee7ff,
  brute: 0xff6b6b,
};
const ENEMY_RADIUS: Record<EnemyKind, number> = {
  grunt: 8,
  runner: 6,
  brute: 13,
};

const TOTAL_SLOTS = LANE_COUNT * SLOTS_PER_LANE;
const SLOT_FLAT_INDEXES = Array.from({ length: TOTAL_SLOTS }, (_, index) => index);

interface FieldGeometry {
  centerX: number;
  centerY: number;
  radius: number;
}

function fieldGeometry(width: number, height: number): FieldGeometry {
  return {
    centerX: width / 2,
    centerY: height / 2,
    radius: Math.min(width, height) * FIELD_RADIUS_RATIO,
  };
}

function laneDirection(laneIndex: number): { dx: number; dy: number } {
  const angle = (laneIndex / LANE_COUNT) * Math.PI * 2 - Math.PI / 2;
  return { dx: Math.cos(angle), dy: Math.sin(angle) };
}

function positionOnLane(
  laneIndex: number,
  distanceRatio: number,
  geometry: FieldGeometry,
): { x: number; y: number } {
  const { dx, dy } = laneDirection(laneIndex);
  return {
    x: geometry.centerX + dx * distanceRatio * geometry.radius,
    y: geometry.centerY + dy * distanceRatio * geometry.radius,
  };
}

export function OutpostSiegeGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [essence, setEssence] = useState(0);
  const [coreHp, setCoreHp] = useState(CORE_MAX_HP);
  const [survivedSeconds, setSurvivedSeconds] = useState(0);
  const [kills, setKills] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [finalStats, setFinalStats] = useState<GameOverEvent | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<OutpostSiegeWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const slotButtonRefs = useRef(new Map<number, HTMLButtonElement>());

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    setIsOver(false);
    setFinalStats(null);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  const handleActivateSlot = useCallback((flatIndex: number) => {
    if (!worldRef.current || loopRef.current?.isPaused) return;
    const laneIndex = Math.floor(flatIndex / SLOTS_PER_LANE);
    const slotIndex = flatIndex % SLOTS_PER_LANE;
    worldRef.current.activateSlot(laneIndex, slotIndex);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new OutpostSiegeWorld();
    worldRef.current = world;

    const laneGraphics = new Graphics();
    const rangeGraphics = new Graphics();
    const beamGraphics = new Graphics();
    const coreGraphics = new Graphics();
    const enemyGraphics = new Graphics();
    const flashGraphics = new Graphics();

    let breachFlash = 0;
    world.onCoreBreached = () => {
      breachFlash = BREACH_FLASH_PEAK;
    };
    world.onGameOver = (event) => {
      setFinalStats(event);
      setIsOver(true);
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0b0c10,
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
        laneGraphics,
        rangeGraphics,
        beamGraphics,
        coreGraphics,
        enemyGraphics,
        flashGraphics,
      );
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setEssence(Math.floor(world.essence));
        setCoreHp(Math.ceil(world.core.hp));
        setSurvivedSeconds(Math.floor(world.elapsedSeconds));
        setKills(world.kills);

        breachFlash = Math.max(0, breachFlash - deltaSeconds * BREACH_FLASH_DECAY_PER_SECOND);

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          const geometry = fieldGeometry(width, height);

          laneGraphics.clear();
          for (let laneIndex = 0; laneIndex < LANE_COUNT; laneIndex++) {
            const edge = positionOnLane(laneIndex, 1, geometry);
            laneGraphics
              .moveTo(geometry.centerX, geometry.centerY)
              .lineTo(edge.x, edge.y)
              .stroke({ width: 2, color: LANE_LINE_COLOR, alpha: 0.7 });
          }

          const hpRatio = world.core.hp / CORE_MAX_HP;
          const coreColor = hpRatio > 0.3 ? CORE_HEALTHY_COLOR : CORE_LOW_HP_COLOR;
          coreGraphics.clear();
          coreGraphics
            .circle(geometry.centerX, geometry.centerY, CORE_VISUAL_RADIUS)
            .fill({ color: CORE_FILL_COLOR, alpha: 0.95 })
            .circle(geometry.centerX, geometry.centerY, CORE_VISUAL_RADIUS)
            .stroke({ width: 2, color: coreColor, alpha: 0.6 });
          const ringStart = -Math.PI / 2;
          const ringEnd = ringStart + Math.PI * 2 * Math.max(0, hpRatio);
          coreGraphics
            .arc(geometry.centerX, geometry.centerY, HP_RING_RADIUS, ringStart, ringEnd)
            .stroke({ width: 5, color: coreColor, alpha: 0.95 });

          rangeGraphics.clear();
          beamGraphics.clear();
          for (const lane of world.lanes) {
            for (const slot of lane.slots) {
              const turret = slot.turret;
              if (!turret) continue;
              const pos = positionOnLane(lane.index, slot.distance, geometry);
              const rangePx = turret.range * geometry.radius;
              rangeGraphics
                .circle(pos.x, pos.y, rangePx)
                .stroke({ width: 1, color: TURRET_RANGE_COLOR, alpha: 0.16 });
              if (turret.targetEnemyId !== null) {
                const target = world.enemies.find((e) => e.id === turret.targetEnemyId);
                if (target) {
                  const targetPos = positionOnLane(target.laneIndex, target.distance, geometry);
                  beamGraphics
                    .moveTo(pos.x, pos.y)
                    .lineTo(targetPos.x, targetPos.y)
                    .stroke({ width: 2, color: BEAM_COLOR, alpha: 0.65 });
                }
              }
            }
          }

          enemyGraphics.clear();
          for (const enemy of world.enemies) {
            const pos = positionOnLane(enemy.laneIndex, enemy.distance, geometry);
            const radius = ENEMY_RADIUS[enemy.kind];
            enemyGraphics
              .circle(pos.x, pos.y, radius)
              .fill({ color: ENEMY_COLORS[enemy.kind], alpha: 0.95 });
            const hpRatioEnemy = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
            enemyGraphics
              .rect(pos.x - radius, pos.y - radius - 7, radius * 2, 3)
              .fill({ color: ENEMY_HP_BACK_COLOR, alpha: 0.85 })
              .rect(pos.x - radius, pos.y - radius - 7, radius * 2 * hpRatioEnemy, 3)
              .fill({ color: ENEMY_HP_FILL_COLOR, alpha: 0.95 });
          }

          flashGraphics.clear();
          if (breachFlash > 0) {
            flashGraphics
              .rect(0, 0, width, height)
              .fill({ color: FLASH_COLOR, alpha: breachFlash * 0.35 });
          }

          for (const flatIndex of SLOT_FLAT_INDEXES) {
            const laneIndex = Math.floor(flatIndex / SLOTS_PER_LANE);
            const slotIndex = flatIndex % SLOTS_PER_LANE;
            const slot = world.lanes[laneIndex]?.slots[slotIndex];
            const button = slotButtonRefs.current.get(flatIndex);
            if (!slot || !button) continue;

            const pos = positionOnLane(laneIndex, slot.distance, geometry);
            button.style.left = `${pos.x}px`;
            button.style.top = `${pos.y}px`;

            const cost = world.getActionCost(laneIndex, slotIndex);
            const level = slot.turret?.level ?? 0;
            const affordable = cost !== null && world.essence >= cost;
            button.dataset.level = String(level);
            button.dataset.cost = cost === null ? "" : String(cost);
            button.dataset.affordable = String(affordable);
            button.dataset.maxed = String(cost === null && level > 0);
            button.textContent =
              level > 0
                ? cost === null
                  ? `Lv${level}\nMAX`
                  : `Lv${level}\n↑${cost}`
                : `設置\n${cost ?? ""}`;
          }
        }
      }, 0.1);

      input.addListener({
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (key === "r") {
            world.reset();
            setIsOver(false);
            setFinalStats(null);
            return;
          }
          const digit = Number(key);
          if (Number.isInteger(digit) && digit >= 1 && digit <= TOTAL_SLOTS) {
            handleActivateSlot(digit - 1);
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
  }, [handleActivateSlot]);

  useEffect(() => {
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Outpost Siege"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="outpost-siege-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="outpost-siege-canvas" />
        <div className={styles.hud}>
          <span className={styles.badge} data-testid="outpost-siege-essence">
            エッセンス {essence}
          </span>
          <span className={styles.badge} data-testid="outpost-siege-core-hp">
            コアHP {coreHp}
          </span>
          <span className={styles.badge} data-testid="outpost-siege-time">
            生存 {survivedSeconds}s
          </span>
          <span className={styles.badge} data-testid="outpost-siege-kills">
            撃破 {kills}
          </span>
        </div>
        <div className={styles.slotsLayer}>
          {SLOT_FLAT_INDEXES.map((flatIndex) => (
            <button
              key={flatIndex}
              ref={(el) => {
                if (el) slotButtonRefs.current.set(flatIndex, el);
                else slotButtonRefs.current.delete(flatIndex);
              }}
              type="button"
              className={styles.slotButton}
              data-testid={`outpost-siege-slot-${flatIndex}`}
              onClick={() => handleActivateSlot(flatIndex)}
            />
          ))}
        </div>
        <div className={styles.hint}>
          砲台スロット(クリック/タップ、または数字キー1〜8)で設置・強化。コアへ迫る敵はタレットが自動で攻撃する。エッセンスは時間で回復し撃破でも増える。Space:
          一時停止 / R: リセット。
        </div>
        {isOver && finalStats && (
          <div className={styles.gameOver} data-testid="outpost-siege-gameover">
            <div className={styles.gameOverTitle}>前哨基地は陥落した…</div>
            <div className={styles.gameOverScore}>
              SCORE {finalStats.score.toLocaleString("ja-JP")}
            </div>
            <div className={styles.gameOverSub}>
              生存時間 {Math.floor(finalStats.survivedSeconds)}秒 / 撃破 {finalStats.kills}体
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="outpost-siege-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
