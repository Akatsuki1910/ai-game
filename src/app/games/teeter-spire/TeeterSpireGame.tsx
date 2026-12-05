"use client";

import { Application, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import {
  computePullProgress,
  computeTowerLayout,
  INITIAL_LAYER_COUNT,
  PULL_DISTANCE_FACTOR,
  PULL_RATE_KEYBOARD,
  SLOTS_PER_LAYER,
  type SlotIndex,
  type SlotPosition,
  slotAtPoint,
  slotCenter,
  TOTAL_BLOCK_COUNT,
  type TowerLayout,
  TowerWorld,
} from "./engine/tower";
import styles from "./TeeterSpireGame.module.scss";

const COLOR_BLOCK = 0xd79a5a;
const COLOR_BLOCK_GRABBED = 0xffe066;
const COLOR_SELECTION = 0x6ee7ff;
const COLOR_GROUND = 0x2b2f3a;

const TAP_MAX_DRAG_DISTANCE = 6;

function slotRenderSign(slot: SlotIndex, centerSign: 1 | -1): number {
  if (slot === 0) return -1;
  if (slot === 2) return 1;
  return centerSign;
}

export function TeeterSpireGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const [score, setScore] = useState(0);
  const [remaining, setRemaining] = useState(TOTAL_BLOCK_COUNT);
  const [stabilityPercent, setStabilityPercent] = useState(100);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<TowerWorld | null>(null);
  const appRef = useRef<Application | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const layoutRef = useRef<TowerLayout>({
    blockWidth: 0,
    blockHeight: 0,
    offsetX: 0,
    offsetY: 0,
    pivotX: 0,
    pivotY: 0,
  });
  const selectedRef = useRef<SlotPosition>({
    layer: Math.floor(INITIAL_LAYER_COUNT / 2),
    slot: 1,
  });
  const grabPointerIdRef = useRef<number | null>(null);
  const keyboardGrabActiveRef = useRef(false);
  const centerPullSignRef = useRef<1 | -1>(1);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    grabPointerIdRef.current = null;
    keyboardGrabActiveRef.current = false;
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
    const world = new TowerWorld();
    worldRef.current = world;

    const groundGraphics = new Graphics();
    const blocksGraphics = new Graphics();

    (async () => {
      await app.init({
        resizeTo: host,
        backgroundColor: 0x090a0f,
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
      app.stage.addChild(groundGraphics, blocksGraphics);
      appRef.current = app;

      const input = new InputManager(app.canvas);
      inputRef.current = input;

      function releaseIfGrabbed(): void {
        if (world.grabbed) world.releaseGrab();
        grabPointerIdRef.current = null;
      }

      const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
        world.step(deltaSeconds);

        if (keyboardGrabActiveRef.current && world.grabbed) {
          world.setPullProgress(world.pullProgress + PULL_RATE_KEYBOARD * deltaSeconds);
        }

        setScore(world.score);
        setRemaining(world.remainingBlockCount);
        setStabilityPercent(world.stabilityPercent);
        if (world.isOver) setIsOver(true);

        const layout = layoutRef.current;

        groundGraphics.clear();
        groundGraphics
          .moveTo(layout.pivotX - layout.blockWidth * 2.2, layout.pivotY)
          .lineTo(layout.pivotX + layout.blockWidth * 2.2, layout.pivotY)
          .stroke({ width: 3, color: COLOR_GROUND, alpha: 0.9 });

        // 無傷の塔は物理的にほぼ静止するため、常に微小な「呼吸」揺れを見た目だけに加えて
        // 止まった絵に見えないようにする(物理(world.angle)には影響しない)。
        const idleSway = Math.sin(elapsedSeconds * 1.3) * 0.004;

        blocksGraphics.clear();
        blocksGraphics.pivot.set(layout.pivotX, layout.pivotY);
        blocksGraphics.position.set(layout.pivotX, layout.pivotY);
        blocksGraphics.rotation = world.angle + idleSway;

        const gapX = layout.blockWidth * 0.06;
        const gapY = layout.blockHeight * 0.12;

        for (let layerIndex = 0; layerIndex < INITIAL_LAYER_COUNT; layerIndex++) {
          for (let slot = 0; slot < SLOTS_PER_LAYER; slot++) {
            const pos: SlotPosition = { layer: layerIndex, slot: slot as SlotIndex };
            if (!world.isSlotPresent(pos)) continue;

            const center = slotCenter(layout, pos);
            const isGrabbed =
              world.grabbed?.layer === pos.layer && world.grabbed?.slot === pos.slot;
            const offset = isGrabbed
              ? world.pullProgress *
                layout.blockWidth *
                PULL_DISTANCE_FACTOR *
                slotRenderSign(pos.slot, centerPullSignRef.current)
              : 0;
            const isSelected =
              selectedRef.current.layer === pos.layer && selectedRef.current.slot === pos.slot;

            blocksGraphics
              .roundRect(
                center.x - layout.blockWidth / 2 + gapX / 2 + offset,
                center.y - layout.blockHeight / 2 + gapY / 2,
                layout.blockWidth - gapX,
                layout.blockHeight - gapY,
                layout.blockWidth * 0.12,
              )
              .fill({ color: isGrabbed ? COLOR_BLOCK_GRABBED : COLOR_BLOCK, alpha: 0.95 });

            if (isSelected) {
              blocksGraphics
                .roundRect(
                  center.x - layout.blockWidth / 2 + gapX / 2 + offset,
                  center.y - layout.blockHeight / 2 + gapY / 2,
                  layout.blockWidth - gapX,
                  layout.blockHeight - gapY,
                  layout.blockWidth * 0.12,
                )
                .stroke({ width: 2, color: COLOR_SELECTION, alpha: 0.9 });
            }
          }
        }
      }, 0.1);

      function tryGrabAt(x: number, y: number): SlotPosition | null {
        const pos = slotAtPoint(x, y, layoutRef.current);
        if (!pos) return null;
        selectedRef.current = pos;
        if (!world.isSlotPresent(pos)) return null;
        centerPullSignRef.current = 1;
        return world.grab(pos) ? pos : null;
      }

      input.addListener({
        onPointerDown: (pointer) => {
          if (world.grabbed) return;
          const grabbedPos = tryGrabAt(pointer.x, pointer.y);
          if (grabbedPos) grabPointerIdRef.current = pointer.id;
        },
        onPointerMove: (pointer) => {
          if (grabPointerIdRef.current !== pointer.id) return;
          const grabbed = world.grabbed;
          if (!grabbed) return;
          const dragX = pointer.x - pointer.startX;
          if (grabbed.slot === 1 && dragX !== 0) {
            centerPullSignRef.current = dragX > 0 ? 1 : -1;
          }
          world.setPullProgress(
            computePullProgress(grabbed.slot, dragX, layoutRef.current.blockWidth),
          );
        },
        onPointerUp: (pointer) => {
          const dragDistance = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
          if (grabPointerIdRef.current === pointer.id) {
            releaseIfGrabbed();
            return;
          }
          // ドラッグせずタップだけした場合も、その場所を選択状態にする。
          if (dragDistance <= TAP_MAX_DRAG_DISTANCE) {
            const pos = slotAtPoint(pointer.x, pointer.y, layoutRef.current);
            if (pos && world.isSlotPresent(pos)) selectedRef.current = pos;
          }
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
          const current = selectedRef.current;
          if (key === "arrowup" || key === "w") {
            selectedRef.current = {
              layer: Math.min(INITIAL_LAYER_COUNT - 1, current.layer + 1),
              slot: current.slot,
            };
          } else if (key === "arrowdown" || key === "s") {
            selectedRef.current = { layer: Math.max(0, current.layer - 1), slot: current.slot };
          } else if (key === "arrowleft" || key === "a") {
            selectedRef.current = {
              layer: current.layer,
              slot: Math.max(0, current.slot - 1) as SlotIndex,
            };
          } else if (key === "arrowright" || key === "d") {
            selectedRef.current = {
              layer: current.layer,
              slot: Math.min(SLOTS_PER_LAYER - 1, current.slot + 1) as SlotIndex,
            };
          } else if (key === "enter") {
            if (!world.grabbed && world.isSlotPresent(current)) {
              centerPullSignRef.current = 1;
              if (world.grab(current)) keyboardGrabActiveRef.current = true;
            }
          }
        },
        onKeyUp: (key) => {
          if (key === "enter" && keyboardGrabActiveRef.current) {
            keyboardGrabActiveRef.current = false;
            releaseIfGrabbed();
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
    layoutRef.current = computeTowerLayout(size.width, size.height);
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Teeter Spire"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="teeter-spire-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="teeter-spire-canvas" />
        <div className={styles.hud}>
          <span className={styles.remaining} data-testid="teeter-spire-remaining">
            残り {remaining}/{TOTAL_BLOCK_COUNT}本
          </span>
          <div className={styles.stabilityTrack}>
            <div
              className={styles.stabilityFill}
              data-testid="teeter-spire-stability-fill"
              data-low={stabilityPercent < 35}
              style={{ width: `${stabilityPercent}%` }}
            />
          </div>
          <span className={styles.stabilityValue} data-testid="teeter-spire-stability">
            安定度 {stabilityPercent}%
          </span>
        </div>
        <div className={styles.hint}>
          ブロックをドラッグ/タップして引き出す。端は塔を傾ける向きを持ち、急に引くと揺れる。
          中央は安全だが、抜くほど塔全体の復元力が弱まり、やがて倒れやすくなる。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="teeter-spire-gameover">
            <div className={styles.gameOverTitle}>塔が崩れた</div>
            <div className={styles.gameOverScore}>SCORE {score.toLocaleString("ja-JP")}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="teeter-spire-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
