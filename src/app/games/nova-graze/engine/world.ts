export interface Vector2 {
  x: number;
  y: number;
}

export type BulletKind = "radial" | "aimed";

export interface Bullet extends Vector2 {
  vx: number;
  vy: number;
  kind: BulletKind;
  grazed: boolean;
}

export interface ArenaLayout {
  centerX: number;
  centerY: number;
  radius: number;
}

/** 論理空間(原点中心・半径1の円)での自機の可動範囲。 */
export const PLAYER_BOUND_RADIUS = 0.92;
/** ボス(発生源)の論理座標。アリーナ円の縁寄り上部に固定。 */
export const BOSS_POSITION: Readonly<Vector2> = { x: 0, y: -0.84 };

export const HIT_DISTANCE = 0.05;
export const GRAZE_DISTANCE = 0.15;
export const INVULN_DURATION = 0.8;
export const START_LIVES = 3;
export const PLAYER_SPEED = 1;
export const BULLET_REMOVE_RADIUS = 1.6;

export const BASE_RADIAL_INTERVAL = 2.4;
const RADIAL_INTERVAL_STEP = 0.18;
const MIN_RADIAL_INTERVAL = 1;
export const RADIAL_COUNT_BASE = 10;
const RADIAL_COUNT_STEP = 2;
const RADIAL_COUNT_MAX = 22;
const RADIAL_SPEED_BASE = 0.42;
const RADIAL_SPEED_STEP = 0.04;
const RING_ROTATION_STEP = 0.37;

export const BASE_AIMED_INTERVAL = 1.6;
const AIMED_INTERVAL_STEP = 0.1;
const MIN_AIMED_INTERVAL = 0.6;
const AIMED_SPEED_BASE = 0.55;
const AIMED_SPEED_STEP = 0.05;

const GRAZE_CHARGE_GAIN = 0.12;
export const GRAZE_SCORE = 20;
export const SURVIVAL_SCORE_RATE = 5;
export const OVERDRIVE_SCORE = 150;
export const WAVE_CLEAR_BONUS = 300;
const BOSS_HP_BASE = 4;

export function bossHpForWave(wave: number): number {
  return BOSS_HP_BASE + wave;
}

/** ステージの実サイズから、円形アリーナの中心と半径を求める。描画側とテスト側で共有する。 */
export function computeArenaLayout(stageWidth: number, stageHeight: number): ArenaLayout {
  const radius = Math.max(1, Math.min(stageWidth, stageHeight) * 0.42);
  return { centerX: stageWidth / 2, centerY: stageHeight / 2, radius };
}

export function toScreenPoint(logical: Vector2, layout: ArenaLayout): Vector2 {
  return {
    x: layout.centerX + logical.x * layout.radius,
    y: layout.centerY + logical.y * layout.radius,
  };
}

export function toLogicalPoint(screenX: number, screenY: number, layout: ArenaLayout): Vector2 {
  if (layout.radius <= 0) return { x: 0, y: 0 };
  return {
    x: (screenX - layout.centerX) / layout.radius,
    y: (screenY - layout.centerY) / layout.radius,
  };
}

function clampToRadius(pos: Vector2, maxRadius: number): Vector2 {
  const dist = Math.hypot(pos.x, pos.y);
  if (dist <= maxRadius || dist === 0) return pos;
  const scale = maxRadius / dist;
  return { x: pos.x * scale, y: pos.y * scale };
}

function distance(a: Vector2, b: Vector2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * ボスが放つ弾幕を自機でグレイズ(かすらせる)ことでオーバードライブを溜める
 * リアルタイム弾幕回避パズルのワールド。
 *
 * HIT_DISTANCE未満への接触はダメージ、HIT_DISTANCE以上GRAZE_DISTANCE未満は
 * 「かすった」扱いでスコアとオーバードライブ充填になる。弾は発生源(ボス)の
 * 1点から放射状/自機狙いで生まれるため、ボスの直近(HIT〜GRAZE境界)に踏み込んで
 * 一斉弾を同時にグレイズするほどハイリスク・ハイリターンになる。
 */
export class NovaWorld {
  playerPos: Vector2 = { x: 0, y: 0.5 };
  moveAxis: Vector2 = { x: 0, y: 0 };
  bullets: Bullet[] = [];
  lives = START_LIVES;
  score = 0;
  overdriveCharge = 0;
  wave = 1;
  bossHp = bossHpForWave(1);
  bossHpMax = bossHpForWave(1);
  invulnTimer = 0;
  isOver = false;
  elapsed = 0;

  private radialTimer = BASE_RADIAL_INTERVAL;
  private aimedTimer = BASE_AIMED_INTERVAL;
  private radialRotation = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.playerPos = { x: 0, y: 0.5 };
    this.moveAxis = { x: 0, y: 0 };
    this.bullets = [];
    this.lives = START_LIVES;
    this.score = 0;
    this.overdriveCharge = 0;
    this.wave = 1;
    this.bossHpMax = bossHpForWave(this.wave);
    this.bossHp = this.bossHpMax;
    this.invulnTimer = 0;
    this.isOver = false;
    this.elapsed = 0;
    this.radialTimer = BASE_RADIAL_INTERVAL;
    this.aimedTimer = BASE_AIMED_INTERVAL;
    this.radialRotation = 0;
  }

  get isOverdriveReady(): boolean {
    return this.overdriveCharge >= 1;
  }

  setPlayerPosition(x: number, y: number): void {
    if (this.isOver) return;
    this.playerPos = clampToRadius({ x, y }, PLAYER_BOUND_RADIUS);
  }

  setMoveAxis(x: number, y: number): void {
    this.moveAxis = { x, y };
  }

  /** オーバードライブ発射。弾幕を一掃してボスにダメージを与える。発射できたかを返す。 */
  fireOverdrive(): boolean {
    if (this.isOver || !this.isOverdriveReady) return false;
    this.overdriveCharge = 0;
    this.bullets = [];
    this.score += OVERDRIVE_SCORE;
    this.bossHp -= 1;
    if (this.bossHp <= 0) {
      this.wave += 1;
      this.bossHpMax = bossHpForWave(this.wave);
      this.bossHp = this.bossHpMax;
      this.score += WAVE_CLEAR_BONUS;
    }
    return true;
  }

  private spawnRadialBurst(): void {
    const count = Math.min(
      RADIAL_COUNT_MAX,
      RADIAL_COUNT_BASE + (this.wave - 1) * RADIAL_COUNT_STEP,
    );
    const speed = RADIAL_SPEED_BASE + (this.wave - 1) * RADIAL_SPEED_STEP;
    for (let i = 0; i < count; i++) {
      const angle = this.radialRotation + (i / count) * Math.PI * 2;
      this.bullets.push({
        x: BOSS_POSITION.x,
        y: BOSS_POSITION.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        kind: "radial",
        grazed: false,
      });
    }
    this.radialRotation = (this.radialRotation + RING_ROTATION_STEP) % (Math.PI * 2);
  }

  private spawnAimedShot(): void {
    const speed = AIMED_SPEED_BASE + (this.wave - 1) * AIMED_SPEED_STEP;
    const dx = this.playerPos.x - BOSS_POSITION.x;
    const dy = this.playerPos.y - BOSS_POSITION.y;
    const dist = Math.hypot(dx, dy);
    // 自機がちょうどボス位置に重なっている(dist=0)場合、方向が定まらず弾が
    // その場に静止し続けてしまうため、便宜上下方向へ飛ばす。
    const dirX = dist > 1e-6 ? dx / dist : 0;
    const dirY = dist > 1e-6 ? dy / dist : 1;
    this.bullets.push({
      x: BOSS_POSITION.x,
      y: BOSS_POSITION.y,
      vx: dirX * speed,
      vy: dirY * speed,
      kind: "aimed",
      grazed: false,
    });
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;
    this.elapsed += deltaSeconds;
    this.score += SURVIVAL_SCORE_RATE * deltaSeconds;

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - deltaSeconds);

    const axisLength = Math.hypot(this.moveAxis.x, this.moveAxis.y);
    if (axisLength > 0) {
      const nx = this.moveAxis.x / axisLength;
      const ny = this.moveAxis.y / axisLength;
      const moved = {
        x: this.playerPos.x + nx * PLAYER_SPEED * deltaSeconds,
        y: this.playerPos.y + ny * PLAYER_SPEED * deltaSeconds,
      };
      this.playerPos = clampToRadius(moved, PLAYER_BOUND_RADIUS);
    }

    for (const bullet of this.bullets) {
      bullet.x += bullet.vx * deltaSeconds;
      bullet.y += bullet.vy * deltaSeconds;
    }
    this.bullets = this.bullets.filter(
      (bullet) => Math.hypot(bullet.x, bullet.y) <= BULLET_REMOVE_RADIUS,
    );

    this.radialTimer -= deltaSeconds;
    if (this.radialTimer <= 0) {
      this.spawnRadialBurst();
      this.radialTimer = Math.max(
        MIN_RADIAL_INTERVAL,
        BASE_RADIAL_INTERVAL - (this.wave - 1) * RADIAL_INTERVAL_STEP,
      );
    }

    this.aimedTimer -= deltaSeconds;
    if (this.aimedTimer <= 0) {
      this.spawnAimedShot();
      this.aimedTimer = Math.max(
        MIN_AIMED_INTERVAL,
        BASE_AIMED_INTERVAL - (this.wave - 1) * AIMED_INTERVAL_STEP,
      );
    }

    for (const bullet of this.bullets) {
      const d = distance(this.playerPos, bullet);
      // 一度グレイズした弾は、その後も自機に向かって飛んでくる(狙い撃ち弾など)ことがあるが、
      // 「かすって、やり過ごした」弾として以後は無害にする。そうしないと、せっかくグレイズした
      // 弾に少し後で普通に当たってしまうという理不尽さが生まれるため。
      if (bullet.grazed) continue;

      if (d < HIT_DISTANCE) {
        if (this.invulnTimer <= 0) {
          this.lives -= 1;
          this.invulnTimer = INVULN_DURATION;
          if (this.lives <= 0) {
            this.isOver = true;
            break;
          }
        }
      } else if (d < GRAZE_DISTANCE) {
        bullet.grazed = true;
        this.score += GRAZE_SCORE;
        this.overdriveCharge = Math.min(1, this.overdriveCharge + GRAZE_CHARGE_GAIN);
      }
    }
  }
}
