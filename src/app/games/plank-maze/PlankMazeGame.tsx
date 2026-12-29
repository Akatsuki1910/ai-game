"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GameLoop, InputManager, useElementSize } from "@/shared/engine";
import { GameShell } from "@/shared/ui";
import { levels } from "./engine/levels.ts";
import { BALL_RADIUS, PlankMazeWorld } from "./engine/world.ts";
import styles from "./PlankMazeGame.module.scss";

const WALL_HEIGHT = 0.6;
const HOLE_DEPTH = 0.5;
const MAX_TILT_ANGLE = Math.PI / 7;
const ORTHO_HALF_EXTENT = 7;
const DRAG_RADIUS_PX = 70;
const TILT_KEYS = {
  up: ["arrowup", "w"],
  down: ["arrowdown", "s"],
  left: ["arrowleft", "a"],
  right: ["arrowright", "d"],
} as const;

type StatusMessage = "cleared" | "fell" | null;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function disposeMesh(mesh: THREE.Mesh): void {
  mesh.geometry.dispose();
  const material = mesh.material;
  if (Array.isArray(material)) {
    for (const m of material) m.dispose();
  } else {
    material.dispose();
  }
}

export function PlankMazeGame() {
  const { ref: stageRef, size } = useElementSize<HTMLDivElement>();
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const joystickDotRef = useRef<HTMLDivElement | null>(null);

  const worldRef = useRef<PlankMazeWorld | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const loopRef = useRef<GameLoop | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(0);
  const [levelNumber, setLevelNumber] = useState(1);
  const [loopCount, setLoopCount] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [statusMessage, setStatusMessage] = useState<StatusMessage>(null);

  const handleTogglePause = useCallback(() => {
    if (!loopRef.current) return;
    setIsPaused(loopRef.current.togglePause());
  }, []);

  const handleRestart = useCallback(() => {
    worldRef.current?.reset();
    setIsOver(false);
    setStatusMessage(null);
    if (loopRef.current?.isPaused) {
      loopRef.current.resume();
      setIsPaused(false);
    }
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const world = new PlankMazeWorld();
    worldRef.current = world;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0c10);
    scene.fog = new THREE.Fog(0x0b0c10, 14, 26);

    const camera = new THREE.OrthographicCamera(-7, 7, 7, -7, 0.1, 100);
    camera.position.set(0, 10, 9);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    scene.add(new THREE.AmbientLight(0x8090ff, 0.65));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
    keyLight.position.set(6, 12, 8);
    scene.add(keyLight);

    const trayGroup = new THREE.Group();
    scene.add(trayGroup);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshStandardMaterial({ color: 0x1b1e27, roughness: 0.85, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI / 2;
    trayGroup.add(floor);

    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.5, 10.6),
      new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.7 }),
    );
    rim.position.y = -0.3;
    trayGroup.add(rim);

    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 16),
      new THREE.MeshStandardMaterial({
        color: 0x6ee7ff,
        emissive: 0x1b6b7a,
        emissiveIntensity: 0.5,
        roughness: 0.3,
        metalness: 0.3,
      }),
    );
    trayGroup.add(ballMesh);

    const goalMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.08, 10, 36),
      new THREE.MeshStandardMaterial({
        color: 0x7cf5c4,
        emissive: 0x2f8f6e,
        emissiveIntensity: 0.8,
      }),
    );
    goalMesh.rotation.x = Math.PI / 2;
    trayGroup.add(goalMesh);

    let wallMeshes: THREE.Mesh[] = [];
    let holeMeshes: THREE.Mesh[] = [];
    let builtLevelKey = -1;

    const rebuildLevelMeshes = () => {
      for (const mesh of wallMeshes) {
        trayGroup.remove(mesh);
        disposeMesh(mesh);
      }
      for (const mesh of holeMeshes) {
        trayGroup.remove(mesh);
        disposeMesh(mesh);
      }

      const level = world.level;
      const centerX = level.boundsWidth / 2;
      const centerY = level.boundsHeight / 2;

      wallMeshes = level.walls.map((wall) => {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(wall.width, WALL_HEIGHT, wall.height),
          new THREE.MeshStandardMaterial({ color: 0x3a3f4d, roughness: 0.6 }),
        );
        mesh.position.set(wall.x - centerX, WALL_HEIGHT / 2, wall.y - centerY);
        trayGroup.add(mesh);
        return mesh;
      });

      holeMeshes = level.holes.map((hole) => {
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(hole.radius, hole.radius * 0.85, HOLE_DEPTH, 24),
          new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 1 }),
        );
        mesh.position.set(hole.x - centerX, -HOLE_DEPTH / 2 + 0.02, hole.y - centerY);
        trayGroup.add(mesh);
        return mesh;
      });

      goalMesh.position.set(level.goal.x - centerX, 0.03, level.goal.y - centerY);
      goalMesh.scale.setScalar(level.goal.radius);

      builtLevelKey = world.levelIndex % levels.length;
    };
    rebuildLevelMeshes();

    const moteCount = 36;
    const motePositions = new Float32Array(moteCount * 3);
    const moteSpeeds = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 9;
      motePositions[i * 3 + 1] = Math.random() * 3 + 0.4;
      motePositions[i * 3 + 2] = (Math.random() - 0.5) * 9;
      moteSpeeds[i] = 0.15 + Math.random() * 0.25;
    }
    const moteGeometry = new THREE.BufferGeometry();
    moteGeometry.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(
      moteGeometry,
      new THREE.PointsMaterial({ color: 0x9aa0ac, size: 0.05, transparent: true, opacity: 0.6 }),
    );
    scene.add(motes);

    const input = new InputManager(renderer.domElement);
    inputRef.current = input;

    let isDragging = false;
    let pointerTiltX = 0;
    let pointerTiltY = 0;
    const keyTilt = { x: 0, y: 0 };

    const hideJoystick = () => {
      if (joystickRef.current) joystickRef.current.style.opacity = "0";
    };
    const showJoystickAt = (x: number, y: number) => {
      const el = joystickRef.current;
      if (!el) return;
      el.style.opacity = "1";
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    };
    const moveJoystickDot = (dx: number, dy: number) => {
      const dot = joystickDotRef.current;
      if (!dot) return;
      const len = Math.hypot(dx, dy);
      const clampedLen = Math.min(len, DRAG_RADIUS_PX);
      const scale = len > 0 ? clampedLen / len : 0;
      dot.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    };

    input.addListener({
      onPointerDown: (pointer) => {
        isDragging = true;
        showJoystickAt(pointer.x, pointer.y);
        moveJoystickDot(0, 0);
      },
      onPointerMove: (pointer) => {
        if (!isDragging) return;
        const dx = pointer.x - pointer.startX;
        const dy = pointer.y - pointer.startY;
        pointerTiltX = clamp(dx / DRAG_RADIUS_PX, -1, 1);
        pointerTiltY = clamp(dy / DRAG_RADIUS_PX, -1, 1);
        moveJoystickDot(dx, dy);
      },
      onPointerUp: () => {
        isDragging = false;
        pointerTiltX = 0;
        pointerTiltY = 0;
        hideJoystick();
      },
      onKeyDown: (key) => {
        if (key === " ") {
          setIsPaused(loop.togglePause());
        } else if (key === "r") {
          handleRestart();
        }
      },
    });

    const loop = new GameLoop((deltaSeconds, elapsedSeconds) => {
      keyTilt.x =
        (input.isKeyDown(TILT_KEYS.right[0]) || input.isKeyDown(TILT_KEYS.right[1]) ? 1 : 0) -
        (input.isKeyDown(TILT_KEYS.left[0]) || input.isKeyDown(TILT_KEYS.left[1]) ? 1 : 0);
      keyTilt.y =
        (input.isKeyDown(TILT_KEYS.down[0]) || input.isKeyDown(TILT_KEYS.down[1]) ? 1 : 0) -
        (input.isKeyDown(TILT_KEYS.up[0]) || input.isKeyDown(TILT_KEYS.up[1]) ? 1 : 0);

      world.setTilt(keyTilt.x + pointerTiltX, keyTilt.y + pointerTiltY);
      world.step(deltaSeconds);

      if (world.levelIndex % levels.length !== builtLevelKey) {
        rebuildLevelMeshes();
      }

      setScore(world.score);
      setLives(world.lives);
      setLevelNumber(world.levelNumber);
      setLoopCount(world.loopCount);
      setTimeRemaining(Math.ceil(world.timeRemaining));
      if (world.isOver) setIsOver(true);
      setStatusMessage(world.status === "cleared" || world.status === "fell" ? world.status : null);

      trayGroup.rotation.x = THREE.MathUtils.lerp(
        trayGroup.rotation.x,
        world.tiltY * MAX_TILT_ANGLE,
        Math.min(1, deltaSeconds * 10),
      );
      trayGroup.rotation.z = THREE.MathUtils.lerp(
        trayGroup.rotation.z,
        -world.tiltX * MAX_TILT_ANGLE,
        Math.min(1, deltaSeconds * 10),
      );

      const centerX = world.level.boundsWidth / 2;
      const centerY = world.level.boundsHeight / 2;
      ballMesh.position.set(world.ball.x - centerX, BALL_RADIUS, world.ball.y - centerY);
      ballMesh.rotation.x += (world.ball.vy / BALL_RADIUS) * deltaSeconds;
      ballMesh.rotation.z -= (world.ball.vx / BALL_RADIUS) * deltaSeconds;

      const pulse = 1 + Math.sin(elapsedSeconds * 2.4) * 0.08;
      goalMesh.scale.setScalar(world.level.goal.radius * pulse);

      const positions = moteGeometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const y = positions.getY(i) - moteSpeeds[i] * deltaSeconds;
        positions.setY(i, y < 0.2 ? 3.4 : y);
      }
      positions.needsUpdate = true;

      renderer.render(scene, camera);
    }, 0.1);

    loopRef.current = loop;
    loop.start();

    return () => {
      loopRef.current?.stop();
      loopRef.current = null;
      inputRef.current?.dispose();
      inputRef.current = null;

      for (const mesh of [...wallMeshes, ...holeMeshes, ballMesh, goalMesh, floor, rim]) {
        disposeMesh(mesh);
      }
      moteGeometry.dispose();
      (motes.material as THREE.Material).dispose();
      renderer.dispose();
      if (host.contains(renderer.domElement)) host.removeChild(renderer.domElement);
      rendererRef.current = null;
    };
  }, [handleRestart]);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    if (!renderer || !camera) return;

    renderer.setSize(size.width, size.height, false);
    const aspect = size.width / size.height;
    if (aspect >= 1) {
      camera.top = ORTHO_HALF_EXTENT;
      camera.bottom = -ORTHO_HALF_EXTENT;
      camera.left = -ORTHO_HALF_EXTENT * aspect;
      camera.right = ORTHO_HALF_EXTENT * aspect;
    } else {
      camera.left = -ORTHO_HALF_EXTENT;
      camera.right = ORTHO_HALF_EXTENT;
      camera.top = ORTHO_HALF_EXTENT / aspect;
      camera.bottom = -ORTHO_HALF_EXTENT / aspect;
    }
    camera.updateProjectionMatrix();
  }, [size.width, size.height]);

  return (
    <GameShell
      title="Plank Maze"
      score={score}
      isPaused={isPaused}
      onTogglePause={handleTogglePause}
    >
      <div ref={stageRef} className={styles.stageInner} data-testid="plank-maze-stage">
        <div ref={canvasHostRef} className={styles.canvasHost} data-testid="plank-maze-canvas" />

        <div className={styles.hud}>
          <span className={styles.hudItem} data-testid="plank-maze-level">
            面 {levelNumber}
            {loopCount > 0 ? ` (周回${loopCount})` : ""}
          </span>
          <span className={styles.hudItem} data-testid="plank-maze-timer">
            ⏱ {timeRemaining}s
          </span>
          <span className={styles.hudItem} data-testid="plank-maze-lives">
            {"●".repeat(Math.max(lives, 0))}
            {"○".repeat(Math.max(3 - lives, 0))}
          </span>
        </div>

        <div className={styles.hint}>
          ドラッグ/矢印キーでトレイを傾けて玉を転がし、黒い穴を避けてゴールのリングへ導こう。
        </div>

        <div ref={joystickRef} className={styles.joystick} aria-hidden="true">
          <div ref={joystickDotRef} className={styles.joystickDot} />
        </div>

        {statusMessage && !isOver && (
          <div
            className={statusMessage === "cleared" ? styles.toastClear : styles.toastFell}
            data-testid="plank-maze-status"
          >
            {statusMessage === "cleared" ? "ゴール!" : "穴に落ちた…"}
          </div>
        )}

        {isOver && (
          <div className={styles.gameOver} data-testid="plank-maze-gameover">
            <div className={styles.gameOverTitle}>ゲームオーバー</div>
            <div className={styles.gameOverScore}>
              SCORE {score.toLocaleString("ja-JP")} / 面 {levelNumber}
            </div>
            <button
              type="button"
              className={styles.restartButton}
              onClick={handleRestart}
              data-testid="plank-maze-restart"
            >
              もう一度あそぶ
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
