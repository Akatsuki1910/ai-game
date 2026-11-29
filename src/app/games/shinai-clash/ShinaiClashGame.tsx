"use client";

import { Application, Container, Graphics, Text } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  type FeintEvadedEvent,
  type ParrySuccessEvent,
  type PlayerHitEvent,
  ShinaiClashWorld,
  START_LIVES,
  ZONES,
  type Zone,
} from "./engine/world";
import styles from "./ShinaiClashGame.module.scss";

const ZONE_LABEL: Record<Zone, string> = { men: "面", kote: "小手", do: "胴" };
const ZONE_KEY_HINT: Record<Zone, string> = { men: "↑/W", kote: "←/A", do: "→/D" };

const REAL_COLOR = 0xff6b6b;
const FEINT_COLOR = 0x9aa0ac;
const SUCCESS_COLOR = 0x7cf5c4;
const EVADE_COLOR = 0x6ee7ff;
const IDLE_ZONE_COLOR = 0x4a4f5c;
const PLAYER_COLOR = 0x6ee7ff;
const OPPONENT_COLOR = 0xffb454;
const POPUP_LIFETIME = 0.9;

/** 各ゾーンのマーカー位置を、ステージ中心を基準とした比率で定義する(円=面, 左=小手, 右=胴)。 */
const ZONE_OFFSET: Record<Zone, { x: number; y: number }> = {
  men: { x: 0, y: -0.22 },
  kote: { x: -0.16, y: 0.08 },
  do: { x: 0.16, y: 0.08 },
};

interface FloatingPopup {
  text: Text;
  age: number;
}

export function ShinaiClashGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(START_LIVES);
  const [level, setLevel] = useState(1);
  const [combo, setCombo] = useState(0);
  const [cueZone, setCueZone] = useState<Zone | null>(null);
  const [isFeint, setIsFeint] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<ShinaiClashWorld | null>(null);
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

  const handleParry = useCallback((zone: Zone) => {
    if (!worldRef.current || loopRef.current?.isPaused) return;
    worldRef.current.attemptParry(zone);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    const world = new ShinaiClashWorld();
    worldRef.current = world;

    const sceneGraphics = new Graphics();
    const popupHost = new Container();
    const floatingPopups: FloatingPopup[] = [];
    let cueSignature = "";

    const zonePoint = (zone: Zone, width: number, height: number) => {
      const cx = width / 2;
      const cy = height / 2;
      const scale = Math.min(width, height);
      const offset = ZONE_OFFSET[zone];
      return { x: cx + offset.x * scale, y: cy + offset.y * scale };
    };

    const spawnPopup = (label: string, color: number, zone: Zone | null): void => {
      const { width, height } = sizeRef.current;
      if (width === 0 || height === 0) return;
      const point = zone ? zonePoint(zone, width, height) : { x: width / 2, y: height / 2 };
      const text = new Text({
        text: label,
        style: { fill: color, fontSize: 18, fontWeight: "700" },
      });
      text.anchor.set(0.5, 0.5);
      text.position.set(point.x, point.y - 24);
      popupHost.addChild(text);
      floatingPopups.push({ text, age: 0 });
    };

    world.onParrySuccess = ({ zone, points, combo: comboCount }: ParrySuccessEvent) => {
      const label =
        comboCount > 1 ? `受けた! +${points} COMBO x${comboCount}` : `受けた! +${points}`;
      spawnPopup(label, SUCCESS_COLOR, zone);
    };
    world.onFeintEvaded = ({ points, combo: comboCount }: FeintEvadedEvent) => {
      const label =
        comboCount > 1 ? `見切った! +${points} COMBO x${comboCount}` : `見切った! +${points}`;
      spawnPopup(label, EVADE_COLOR, null);
    };
    world.onPlayerHit = ({ reason, cueZone: hitZone }: PlayerHitEvent) => {
      const label =
        reason === "baited"
          ? "フェイントに釣られた!"
          : reason === "timeout"
            ? "受けきれず被弾!"
            : "見当違いの方向!";
      spawnPopup(label, REAL_COLOR, hitZone);
    };

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x0b0a12,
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
      app.stage.addChild(sceneGraphics, popupHost);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        setScore(world.score);
        setLives(world.lives);
        setLevel(world.level);
        setCombo(world.combo);
        if (world.isOver) setIsOver(true);

        const signature = `${world.phase}:${world.cue?.zone ?? ""}:${world.cue?.isFeint ?? ""}`;
        if (signature !== cueSignature) {
          cueSignature = signature;
          setCueZone(world.cue?.zone ?? null);
          setIsFeint(world.cue?.isFeint ?? false);
        }

        const { width, height } = sizeRef.current;
        if (width > 0 && height > 0) {
          const cx = width / 2;
          const cy = height / 2;
          const zoneRadius = Math.min(width, height) * 0.09;

          sceneGraphics.clear();

          // 常に小さく息づくような動き(構え待ち)を付け、実際にループが動いていることが
          // 見た目でも分かるようにする(フェイント判定の点滅とは別に、静止画と誤解されないため)。
          const breathing = 1 + Math.sin(elapsedSeconds * 2.4) * 0.06;

          // 対峙する二人のシルエット(左: プレイヤー, 右: 相手)
          sceneGraphics
            .circle(cx - Math.min(width, height) * 0.3, cy, zoneRadius * 0.7 * breathing)
            .fill({ color: PLAYER_COLOR, alpha: 0.25 })
            .stroke({ width: 2, color: PLAYER_COLOR, alpha: 0.7 });
          sceneGraphics
            .circle(cx + Math.min(width, height) * 0.3, cy, zoneRadius * 0.7 * breathing)
            .fill({ color: OPPONENT_COLOR, alpha: 0.25 })
            .stroke({ width: 2, color: OPPONENT_COLOR, alpha: 0.7 });

          const cue = world.cue;
          for (const [zoneIndex, zone] of ZONES.entries()) {
            const point = zonePoint(zone, width, height);
            const isTargeted = world.phase === "cue" && cue?.zone === zone;
            const ringColor = isTargeted
              ? cue?.isFeint
                ? FEINT_COLOR
                : REAL_COLOR
              : IDLE_ZONE_COLOR;
            const pulse =
              isTargeted && cue?.isFeint ? 0.45 + Math.sin(elapsedSeconds * 11) * 0.25 : 1;
            const ringAlpha = isTargeted
              ? pulse
              : 0.25 + Math.sin(elapsedSeconds * 1.6 + zoneIndex) * 0.08;

            sceneGraphics
              .circle(point.x, point.y, zoneRadius)
              .stroke({ width: isTargeted ? 4 : 2, color: ringColor, alpha: ringAlpha });

            if (isTargeted && cue) {
              const ratio = cue.duration > 0 ? Math.max(0, cue.timer / cue.duration) : 0;
              const startAngle = -Math.PI / 2;
              const endAngle = startAngle + Math.PI * 2 * ratio;
              sceneGraphics
                .moveTo(
                  point.x + Math.cos(startAngle) * (zoneRadius + 8),
                  point.y + Math.sin(startAngle) * (zoneRadius + 8),
                )
                .arc(point.x, point.y, zoneRadius + 8, startAngle, endAngle)
                .stroke({ width: 3, color: ringColor, alpha: 0.9 });
            }
          }

          for (let i = floatingPopups.length - 1; i >= 0; i--) {
            const entry = floatingPopups[i];
            entry.age += deltaSeconds;
            entry.text.position.y -= deltaSeconds * 28;
            entry.text.alpha = Math.max(0, 1 - entry.age / POPUP_LIFETIME);
            if (entry.age >= POPUP_LIFETIME) {
              popupHost.removeChild(entry.text);
              entry.text.destroy();
              floatingPopups.splice(i, 1);
            }
          }
        }
      }, 0.1);

      input.addListener({
        onKeyDown: (key) => {
          if (key === " ") {
            setIsPaused(loop.togglePause());
            return;
          }
          if (loop.isPaused) return;
          if (key === "r") {
            world.reset();
            setIsOver(false);
            return;
          }
          if (key === "arrowup" || key === "w") handleParry("men");
          else if (key === "arrowleft" || key === "a") handleParry("kote");
          else if (key === "arrowright" || key === "d") handleParry("do");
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
  }, [handleParry]);

  useEffect(() => {
    sizeRef.current = { width: size.width, height: size.height };
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Shinai Clash"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="shinai-clash-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="shinai-clash-canvas" />
        <div className={styles.hud}>
          <span className={styles.level} data-testid="shinai-clash-level">
            LEVEL {level}
          </span>
          <span className={styles.lives} data-testid="shinai-clash-lives">
            ライフ {lives}
          </span>
          {combo >= 2 && (
            <span className={styles.combo} data-testid="shinai-clash-combo">
              COMBO {combo}
            </span>
          )}
        </div>
        <div
          className={`${styles.cueBanner} ${isFeint ? styles.cueBannerFeint : styles.cueBannerReal}`}
          data-testid="shinai-clash-cue"
          data-phase={cueZone ? "cue" : "recovery"}
          data-zone={cueZone ?? ""}
          data-feint={String(isFeint)}
        >
          {cueZone ? `${ZONE_LABEL[cueZone]} ${isFeint ? "…?" : "!!"}` : "構え…"}
        </div>
        <div className={styles.hint}>
          鮮明に光るゾーンは本物の一撃。狙われた方向(面=上/小手=左/胴=右)のボタンまたはキーで受けよう。
          薄く揺れて光るのはフェイントなので何もせず見切るのが正解。反応すると「釣られた」扱いになる。
          Space: 一時停止 / R: リセット。
        </div>
        <div className={styles.zoneButtons} data-testid="shinai-clash-zones">
          {ZONES.map((zone) => (
            <button
              key={zone}
              type="button"
              className={styles.zoneButton}
              data-testid={`shinai-clash-zone-${zone}`}
              data-active={cueZone === zone}
              onClick={() => handleParry(zone)}
            >
              <span className={styles.zoneButtonLabel}>{ZONE_LABEL[zone]}</span>
              <span className={styles.zoneButtonKey}>{ZONE_KEY_HINT[zone]}</span>
            </button>
          ))}
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="shinai-clash-gameover">
            <div className={styles.gameOverTitle}>一本取られた</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <div className={styles.gameOverSub}>到達レベル {level}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="shinai-clash-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
