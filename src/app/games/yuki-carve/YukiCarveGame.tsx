"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { indexToCoord, type RoundResult, YukiCarveWorld } from "./engine/world";
import styles from "./YukiCarveGame.module.scss";

const CUBE_SIZE = 0.52;
const SPACING = 0.6;
/** ドラッグ1pxあたりのヨー/ピッチ回転量(ラジアン)。 */
const DRAG_YAW_SENSITIVITY = 0.01;
const DRAG_PITCH_SENSITIVITY = 0.01;
/** キーボード長押し時の回転速度(ラジアン/秒)。 */
const KEY_ROTATE_RADIANS_PER_SECOND = 1.4;
/** この距離未満の指の移動はドラッグ(回転)ではなくタップ(彫る操作)として扱う。 */
const TAP_MAX_DRAG_DISTANCE = 6;

interface VoxelMeshes {
  ice: THREE.Mesh[];
  guide: THREE.LineSegments[];
}

function detachVoxelMeshes(group: THREE.Group, meshes: VoxelMeshes): void {
  for (const mesh of meshes.ice) group.remove(mesh);
  for (const line of meshes.guide) group.remove(line);
}

export function YukiCarveGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const worldRef = useRef<YukiCarveWorld | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const [score, setScore] = useState(0);
  const [round, setRound] = useState(1);
  const [lives, setLives] = useState(3);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [liveMatch, setLiveMatch] = useState(0);
  const [lastResult, setLastResult] = useState<RoundResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);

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

  const handleFinish = useCallback(() => {
    worldRef.current?.finishAttempt();
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const world = new YukiCarveWorld();
    worldRef.current = world;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0e16);
    scene.fog = new THREE.Fog(0x0a0e16, 6, 16);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    rendererRef.current = renderer;
    host.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xbfdfff, 0.65));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x7cf5c4, 0.5, 12);
    rimLight.position.set(-2.5, 1.5, -2);
    scene.add(rimLight);

    const platform = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 40),
      new THREE.MeshStandardMaterial({ color: 0x11151f, roughness: 0.95 }),
    );
    platform.rotation.x = -Math.PI / 2;
    platform.position.y = -1.4;
    scene.add(platform);

    const blockGroup = new THREE.Group();
    scene.add(blockGroup);

    const cubeGeometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
    const edgesGeometry = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(CUBE_SIZE * 1.04, CUBE_SIZE * 1.04, CUBE_SIZE * 1.04),
    );
    // 氷は不透明にする(半透明+多数のオブジェクトはアルファブレンドのソートコストが高く、
    // 非力な環境だと描画が詰まってクリック等の操作が遅延しうるため)。目標の枠線は
    // depthTest を切って氷塊より後に描くことで、不透明な氷の上からでも常に透けて見える
    // ようにし、半透明表現を使わずに「ガイドが見える」体験を再現する。
    const iceMaterial = new THREE.MeshStandardMaterial({
      color: 0xcdeeff,
      roughness: 0.4,
      metalness: 0.05,
    });
    const guideMaterial = new THREE.LineBasicMaterial({
      color: 0x7cf5c4,
      depthTest: false,
    });

    let voxelMeshes: VoxelMeshes = { ice: [], guide: [] };

    const rebuildVoxels = () => {
      detachVoxelMeshes(blockGroup, voxelMeshes);
      const ice: THREE.Mesh[] = [];
      const guide: THREE.LineSegments[] = [];
      const { width, depth, height } = world;
      const offsetX = ((width - 1) * SPACING) / 2;
      const offsetZ = ((depth - 1) * SPACING) / 2;

      for (let i = 0; i < world.voxels.length; i++) {
        const coord = indexToCoord(i, width, depth);
        const px = coord.x * SPACING - offsetX;
        const py = coord.y * SPACING;
        const pz = coord.z * SPACING - offsetZ;

        const mesh = new THREE.Mesh(cubeGeometry, iceMaterial);
        mesh.position.set(px, py, pz);
        mesh.userData.index = i;
        blockGroup.add(mesh);
        ice.push(mesh);

        // 目標の枠線は目標の形に含まれるボクセルぶんだけ作る(ラウンド中は形が変わらないため、
        // 彫るたびに可視状態を更新し直す必要がない)。
        if (world.targetMask[i]) {
          const line = new THREE.LineSegments(edgesGeometry, guideMaterial);
          line.position.set(px, py, pz);
          line.renderOrder = 1;
          blockGroup.add(line);
          guide.push(line);
        }
      }
      voxelMeshes = { ice, guide };

      const maxExtent = Math.max(width, depth, height) * SPACING;
      camera.position.set(0, maxExtent * 0.42 + 0.4, maxExtent * 1.05 + 1.2);
      camera.lookAt(0, ((height - 1) * SPACING) / 4, 0);
      camera.updateProjectionMatrix();
    };

    world.onRoundStarted = () => rebuildVoxels();
    rebuildVoxels();

    let dragPointerId: number | null = null;
    let lastDragX = 0;
    let lastDragY = 0;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const performChisel = (px: number, py: number) => {
      const canvas = renderer.domElement;
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
      ndc.x = (px / canvas.clientWidth) * 2 - 1;
      ndc.y = -(py / canvas.clientHeight) * 2 + 1;
      blockGroup.updateMatrixWorld(true);
      raycaster.setFromCamera(ndc, camera);
      const visibleIce = voxelMeshes.ice.filter((mesh) => mesh.visible);
      const hit = raycaster.intersectObjects(visibleIce, false)[0];
      if (!hit) return;
      const index = hit.object.userData.index as number;
      world.removeVoxelAt(index);
    };

    const input = new InputManager(renderer.domElement);
    inputRef.current = input;
    input.addListener({
      onPointerDown: (pointer) => {
        if (dragPointerId !== null) return;
        dragPointerId = pointer.id;
        lastDragX = pointer.x;
        lastDragY = pointer.y;
      },
      onPointerMove: (pointer) => {
        if (pointer.id !== dragPointerId) return;
        const deltaX = pointer.x - lastDragX;
        const deltaY = pointer.y - lastDragY;
        lastDragX = pointer.x;
        lastDragY = pointer.y;
        world.rotateBy(deltaX * DRAG_YAW_SENSITIVITY, deltaY * DRAG_PITCH_SENSITIVITY);
      },
      onPointerUp: (pointer) => {
        if (pointer.id !== dragPointerId) return;
        dragPointerId = null;
        const dragDistance = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
        if (dragDistance < TAP_MAX_DRAG_DISTANCE) performChisel(pointer.x, pointer.y);
      },
      onKeyDown: (key) => {
        if (key === " ") {
          setIsPaused(loop.togglePause());
        } else if (key === "r") {
          world.reset();
          setIsOver(false);
          setLastResult(null);
        } else if (key === "enter") {
          world.finishAttempt();
        }
      },
    });

    world.onRoundFinished = (result) => setLastResult(result);
    world.onGameOver = () => setIsOver(true);

    const loop = new GameLoop((deltaSeconds) => {
      let yawInput = 0;
      if (input.isKeyDown("arrowleft") || input.isKeyDown("a")) yawInput -= 1;
      if (input.isKeyDown("arrowright") || input.isKeyDown("d")) yawInput += 1;
      let pitchInput = 0;
      if (input.isKeyDown("arrowup") || input.isKeyDown("w")) pitchInput -= 1;
      if (input.isKeyDown("arrowdown") || input.isKeyDown("s")) pitchInput += 1;
      if (yawInput !== 0 || pitchInput !== 0) {
        world.rotateBy(
          yawInput * KEY_ROTATE_RADIANS_PER_SECOND * deltaSeconds,
          pitchInput * KEY_ROTATE_RADIANS_PER_SECOND * deltaSeconds,
        );
      }

      world.step(deltaSeconds);

      for (let i = 0; i < voxelMeshes.ice.length; i++) {
        voxelMeshes.ice[i].visible = world.voxels[i];
      }

      blockGroup.quaternion.setFromEuler(new THREE.Euler(world.pitch, world.yaw, 0, "YXZ"));

      setScore(world.score);
      setRound(world.round);
      setLives(world.lives);
      setTimeRemaining(world.timeRemaining);
      setLiveMatch(world.computeMatchRatio());
      if (world.isOver) setIsOver(true);

      renderer.render(scene, camera);
    }, 0.1);

    loopRef.current = loop;
    loop.start();

    return () => {
      loopRef.current?.stop();
      loopRef.current = null;
      inputRef.current?.dispose();
      inputRef.current = null;
      detachVoxelMeshes(blockGroup, voxelMeshes);
      cubeGeometry.dispose();
      edgesGeometry.dispose();
      iceMaterial.dispose();
      guideMaterial.dispose();
      platform.geometry.dispose();
      (platform.material as THREE.Material).dispose();
      renderer.dispose();
      if (host.contains(renderer.domElement)) host.removeChild(renderer.domElement);
      rendererRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    if (!renderer || !camera) return;

    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Yuki Carve"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="yuki-carve-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="yuki-carve-canvas" />
        <div className={styles.hud}>
          <span className={styles.round} data-testid="yuki-carve-round">
            ROUND {round}
          </span>
          <span className={styles.lives} data-testid="yuki-carve-lives">
            {"❄".repeat(Math.max(0, lives))}
          </span>
          <span className={styles.timer} data-testid="yuki-carve-timer">
            ⏱ {Math.ceil(Math.max(0, timeRemaining))}s
          </span>
        </div>
        <div className={styles.carvePanel}>
          <div className={styles.matchRow}>
            <span>一致度</span>
            <span data-testid="yuki-carve-match">{Math.round(liveMatch * 100)}%</span>
          </div>
          {lastResult && (
            <div
              className={lastResult.passed ? styles.resultPassed : styles.resultFailed}
              data-testid="yuki-carve-last-result"
            >
              前回 {Math.round(lastResult.matchRatio * 100)}%{" "}
              {lastResult.passed ? `合格 +${lastResult.points}` : "不合格"}
            </div>
          )}
          <button
            type="button"
            className={styles.finishButton}
            onClick={handleFinish}
            disabled={isOver || isPaused}
            data-testid="yuki-carve-finish"
          >
            仕上げる
          </button>
        </div>
        <div className={styles.hint}>
          ドラッグで氷塊を回転させ、緑の枠線(目標)以外の氷をクリック/タップで彫り落とそう。枠線を
          誤って彫るとミスになる。「仕上げる」(Enterキー)か時間切れで判定され、一致度72%以上で合格。
        </div>
        {isOver && (
          <div className={styles.gameOver} data-testid="yuki-carve-gameover">
            <div className={styles.gameOverTitle}>彫刻が崩れてしまった…</div>
            <div className={styles.gameOverScore}>
              SCORE {Math.floor(score).toLocaleString("ja-JP")}
            </div>
            <div className={styles.gameOverSub}>到達ラウンド {round}</div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="yuki-carve-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
