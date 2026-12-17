export interface DiverState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** スティングを受けた直後の無敵時間（秒）。0より大きい間は再被弾しない。 */
  invulnerableSeconds: number;
}

export interface Pearl {
  id: number;
  x: number;
  y: number;
  radius: number;
  /** 水揚げ時に加算される価値。深いほど高い。 */
  value: number;
}

export interface Jellyfish {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface PearlCollectedEvent {
  pearl: Pearl;
}

export interface BankedEvent {
  value: number;
}

export interface StungEvent {
  oxygenLost: number;
}

const DIVER_RADIUS = 16;
const PEARL_RADIUS = 9;
const JELLYFISH_RADIUS = 15;

const SURFACE_FRAC = 0.14;

const THRUST_ACCEL = 420;
const BUOYANCY_ACCEL = 70;
const DRAG_PER_SECOND = 2.4;
const MAX_SPEED = 260;

export const OXYGEN_MAX = 100;
const OXYGEN_BASE_DRAIN = 9;
const OXYGEN_DEPTH_DRAIN = 9;
const OXYGEN_SURFACE_REGEN = 70;

const STING_OXYGEN_LOSS = 20;
const STING_COOLDOWN_SECONDS = 1.1;

const PEARL_SPAWN_INTERVAL_BASE = 2.2;
const JELLYFISH_SPAWN_INTERVAL_BASE = 3.6;
const MAX_PEARLS = 6;
const MAX_JELLYFISH = 5;
const PEARL_VALUE_MIN = 10;
const PEARL_VALUE_MAX = 50;
const JELLYFISH_SPEED_MIN = 24;
const JELLYFISH_SPEED_MAX = 46;

const DIFFICULTY_RAMP_PER_SECOND = 0.01;
const MAX_DIFFICULTY = 2.2;

let nextId = 1;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 海女の素潜りワールド。真珠は拾った瞬間ではなく、浮上して水面に戻るまで「持ち帰り中」
 * のまま確定しない。酸素が尽きる前に浮上して水揚げできるかが駆け引きの核。
 */
export class AmaDiveWorld {
  width = 0;
  height = 0;

  diver: DiverState = { x: 0, y: 0, vx: 0, vy: 0, radius: DIVER_RADIUS, invulnerableSeconds: 0 };
  thrust = { x: 0, y: 0 };

  oxygen = OXYGEN_MAX;
  /** まだ水揚げしていない、持ち帰り中の価値。酸素切れで失われる。 */
  carriedValue = 0;
  /** 水揚げに成功して確定したスコア。 */
  score = 0;

  pearls: Pearl[] = [];
  jellyfish: Jellyfish[] = [];

  isOver = false;

  private elapsedSeconds = 0;
  private pearlSpawnTimer = 0;
  private jellyfishSpawnTimer = 0;

  onPearlCollected: ((event: PearlCollectedEvent) => void) | null = null;
  onBanked: ((event: BankedEvent) => void) | null = null;
  onStung: ((event: StungEvent) => void) | null = null;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  reset(): void {
    this.oxygen = OXYGEN_MAX;
    this.carriedValue = 0;
    this.score = 0;
    this.isOver = false;
    this.elapsedSeconds = 0;
    this.pearlSpawnTimer = 0.8;
    this.jellyfishSpawnTimer = 1.6;
    this.thrust = { x: 0, y: 0 };
    this.diver = {
      x: this.width / 2,
      y: this.surfaceY * 0.5,
      vx: 0,
      vy: 0,
      radius: DIVER_RADIUS,
      invulnerableSeconds: 0,
    };
    this.pearls = [];
    this.jellyfish = [];
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const scaleX = this.width > 0 ? width / this.width : 1;
    const scaleY = this.height > 0 ? height / this.height : 1;
    if (this.width > 0 && this.height > 0) {
      this.diver.x *= scaleX;
      this.diver.y *= scaleY;
      this.diver.vx *= scaleX;
      this.diver.vy *= scaleY;
      for (const pearl of this.pearls) {
        pearl.x *= scaleX;
        pearl.y *= scaleY;
      }
      for (const jelly of this.jellyfish) {
        jelly.x *= scaleX;
        jelly.y *= scaleY;
      }
    }
    this.width = width;
    this.height = height;
  }

  get surfaceY(): number {
    return this.height * SURFACE_FRAC;
  }

  private get seabedY(): number {
    return this.height - DIVER_RADIUS;
  }

  get depthRatio(): number {
    const range = this.seabedY - this.surfaceY;
    if (range <= 0) return 0;
    return clamp((this.diver.y - this.surfaceY) / range, 0, 1);
  }

  isAtSurface(): boolean {
    return this.diver.y <= this.surfaceY;
  }

  private get difficulty(): number {
    return Math.min(MAX_DIFFICULTY, 1 + this.elapsedSeconds * DIFFICULTY_RAMP_PER_SECOND);
  }

  /** ステージ座標の一点へ向かって推進する。ポインタ操作向け。 */
  setThrustTowardStagePoint(x: number, y: number): void {
    const dx = x - this.diver.x;
    const dy = y - this.diver.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) {
      this.thrust = { x: 0, y: 0 };
      return;
    }
    this.thrust = { x: dx / dist, y: dy / dist };
  }

  /** 方向ベクトル（正規化不要）で推進する。キーボード操作向け。 */
  setThrust(dx: number, dy: number): void {
    this.thrust = { x: dx, y: dy };
  }

  private spawnPearl(): void {
    const minY = this.surfaceY + PEARL_RADIUS * 2;
    const maxY = this.seabedY - PEARL_RADIUS;
    if (maxY <= minY) return;
    const y = randRange(minY, maxY);
    const range = this.seabedY - this.surfaceY;
    const depthRatio = range > 0 ? clamp((y - this.surfaceY) / range, 0, 1) : 0;
    this.pearls.push({
      id: nextId++,
      x: randRange(PEARL_RADIUS, this.width - PEARL_RADIUS),
      y,
      radius: PEARL_RADIUS,
      value: Math.round(PEARL_VALUE_MIN + (PEARL_VALUE_MAX - PEARL_VALUE_MIN) * depthRatio),
    });
  }

  private spawnJellyfish(): void {
    const minY = this.surfaceY + JELLYFISH_RADIUS * 2;
    const maxY = this.seabedY - JELLYFISH_RADIUS;
    if (maxY <= minY) return;
    const speed = randRange(JELLYFISH_SPEED_MIN, JELLYFISH_SPEED_MAX) * this.difficulty;
    const angle = randRange(0, Math.PI * 2);
    this.jellyfish.push({
      id: nextId++,
      x: randRange(JELLYFISH_RADIUS, this.width - JELLYFISH_RADIUS),
      y: randRange(minY, maxY),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: JELLYFISH_RADIUS,
    });
  }

  private updateDiver(deltaSeconds: number): void {
    const diver = this.diver;
    const thrustLen = Math.hypot(this.thrust.x, this.thrust.y);
    if (thrustLen > 0.001) {
      const ux = this.thrust.x / thrustLen;
      const uy = this.thrust.y / thrustLen;
      diver.vx += ux * THRUST_ACCEL * deltaSeconds;
      diver.vy += uy * THRUST_ACCEL * deltaSeconds;
    }

    diver.vy -= BUOYANCY_ACCEL * deltaSeconds;

    const dragFactor = Math.max(0, 1 - DRAG_PER_SECOND * deltaSeconds);
    diver.vx *= dragFactor;
    diver.vy *= dragFactor;

    const speed = Math.hypot(diver.vx, diver.vy);
    if (speed > MAX_SPEED) {
      const scale = MAX_SPEED / speed;
      diver.vx *= scale;
      diver.vy *= scale;
    }

    diver.x = clamp(diver.x + diver.vx * deltaSeconds, diver.radius, this.width - diver.radius);
    diver.y = clamp(diver.y + diver.vy * deltaSeconds, diver.radius, this.height - diver.radius);

    if (diver.invulnerableSeconds > 0) {
      diver.invulnerableSeconds = Math.max(0, diver.invulnerableSeconds - deltaSeconds);
    }
  }

  private updateOxygen(deltaSeconds: number): void {
    if (this.isAtSurface()) {
      this.oxygen = Math.min(OXYGEN_MAX, this.oxygen + OXYGEN_SURFACE_REGEN * deltaSeconds);
      if (this.carriedValue > 0) {
        const value = this.carriedValue;
        this.carriedValue = 0;
        this.score += value;
        this.onBanked?.({ value });
      }
      return;
    }

    const drain = OXYGEN_BASE_DRAIN + OXYGEN_DEPTH_DRAIN * this.depthRatio;
    this.oxygen = Math.max(0, this.oxygen - drain * deltaSeconds);
    if (this.oxygen <= 0) {
      this.carriedValue = 0;
      this.isOver = true;
    }
  }

  private updateJellyfish(deltaSeconds: number): void {
    const minY = this.surfaceY + JELLYFISH_RADIUS;
    const maxY = this.seabedY;
    for (const jelly of this.jellyfish) {
      jelly.x += jelly.vx * deltaSeconds;
      jelly.y += jelly.vy * deltaSeconds;
      if (jelly.x < jelly.radius || jelly.x > this.width - jelly.radius) {
        jelly.vx *= -1;
        jelly.x = clamp(jelly.x, jelly.radius, this.width - jelly.radius);
      }
      if (jelly.y < minY || jelly.y > maxY) {
        jelly.vy *= -1;
        jelly.y = clamp(jelly.y, minY, maxY);
      }
    }
  }

  private collectPearls(): void {
    for (let i = this.pearls.length - 1; i >= 0; i--) {
      const pearl = this.pearls[i];
      const dist = Math.hypot(pearl.x - this.diver.x, pearl.y - this.diver.y);
      if (dist <= pearl.radius + this.diver.radius) {
        this.carriedValue += pearl.value;
        this.onPearlCollected?.({ pearl });
        this.pearls.splice(i, 1);
      }
    }
  }

  private checkStings(): void {
    if (this.diver.invulnerableSeconds > 0) return;
    for (const jelly of this.jellyfish) {
      const dist = Math.hypot(jelly.x - this.diver.x, jelly.y - this.diver.y);
      if (dist <= jelly.radius + this.diver.radius) {
        this.diver.invulnerableSeconds = STING_COOLDOWN_SECONDS;
        this.oxygen = Math.max(0, this.oxygen - STING_OXYGEN_LOSS);
        this.onStung?.({ oxygenLost: STING_OXYGEN_LOSS });
        if (this.oxygen <= 0) {
          this.carriedValue = 0;
          this.isOver = true;
        }
        return;
      }
    }
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.elapsedSeconds += deltaSeconds;
    this.updateDiver(deltaSeconds);
    this.updateOxygen(deltaSeconds);
    if (this.isOver) return;

    this.updateJellyfish(deltaSeconds);
    this.collectPearls();
    this.checkStings();

    this.pearlSpawnTimer -= deltaSeconds;
    if (this.pearlSpawnTimer <= 0 && this.pearls.length < MAX_PEARLS) {
      this.spawnPearl();
      this.pearlSpawnTimer = PEARL_SPAWN_INTERVAL_BASE / this.difficulty;
    }

    this.jellyfishSpawnTimer -= deltaSeconds;
    if (this.jellyfishSpawnTimer <= 0 && this.jellyfish.length < MAX_JELLYFISH) {
      this.spawnJellyfish();
      this.jellyfishSpawnTimer = JELLYFISH_SPAWN_INTERVAL_BASE / this.difficulty;
    }
  }
}
