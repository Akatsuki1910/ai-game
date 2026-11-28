export interface Bird {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Hawk {
  x: number;
  y: number;
  vx: number;
  vy: number;
  isActive: boolean;
  timeRemaining: number;
  cooldownRemaining: number;
}

export interface Gate {
  x: number;
  gapCenterY: number;
  gapHalfHeight: number;
  changeTimer: number;
}

export interface CallPoint {
  x: number;
  y: number;
}

const BIRD_COUNT_INITIAL = 24;
const NEIGHBOR_RADIUS = 70;
const SEPARATION_RADIUS = 20;
const COHESION_WEIGHT = 1.0;
const ALIGNMENT_WEIGHT = 0.7;
const SEPARATION_WEIGHT = 1.3;
const CALL_WEIGHT = 3.4;
const HAWK_AVOID_WEIGHT = 2.6;
const HAWK_AVOID_RADIUS = 110;
const HAWK_CATCH_RADIUS = 16;
const HAWK_SPEED = 320;
const HAWK_DIVE_DURATION = 2.4;
const HAWK_SPAWN_MARGIN = 60;
const HAWK_COOLDOWN_MIN_INITIAL = 7;
const HAWK_COOLDOWN_MAX_INITIAL = 11;
const HAWK_COOLDOWN_REDUCTION_PER_POINT = 0.05;
const HAWK_COOLDOWN_MIN_FLOOR = 3;
const HAWK_COOLDOWN_MAX_FLOOR = 5;
const MAX_ACCEL = 900;
const MAX_SPEED = 240;
const BOUND_MARGIN = 24;
const WRAP_MARGIN = 16;
const GATE_X_RATIO = 0.76;
const GATE_EDGE_MARGIN = 36;
const GATE_GAP_HALF_INITIAL = 95;
const GATE_GAP_HALF_MIN = 50;
const GATE_GAP_SHRINK_PER_POINT = 2.2;
const GATE_CHANGE_INTERVAL_INITIAL = 4.4;
const GATE_CHANGE_INTERVAL_MIN = 2.2;
const GATE_INTERVAL_SHRINK_PER_POINT = 0.06;

export const INITIAL_BIRD_COUNT = BIRD_COUNT_INITIAL;

let nextId = 1;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * ボイド(群れ)シミュレーション。プレイヤーは個体を直接操作せず、
 * 「呼び声(callPoint)」という引力点を動かして群れ全体を間接的に誘導する。
 */
export class FlockCallWorld {
  width = 0;
  height = 0;
  birds: Bird[] = [];
  callPoint: CallPoint = { x: 0, y: 0 };
  hawk: Hawk = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    isActive: false,
    timeRemaining: 0,
    cooldownRemaining: 0,
  };
  gate: Gate = { x: 0, gapCenterY: 0, gapHalfHeight: GATE_GAP_HALF_INITIAL, changeTimer: 0 };
  score = 0;
  isOver = false;

  constructor(width: number, height: number) {
    this.resize(width, height);
    this.reset();
  }

  reset(): void {
    this.score = 0;
    this.isOver = false;
    this.birds = [];
    for (let i = 0; i < BIRD_COUNT_INITIAL; i++) {
      this.birds.push({
        id: nextId++,
        x: randRange(this.width * 0.06, this.width * 0.34),
        y: randRange(this.height * 0.12, this.height * 0.88),
        vx: randRange(-20, 20),
        vy: randRange(-20, 20),
      });
    }
    this.callPoint = { x: this.width * 0.26, y: this.height * 0.5 };
    this.gate = {
      x: this.width * GATE_X_RATIO,
      gapCenterY: this.height * 0.5,
      gapHalfHeight: GATE_GAP_HALF_INITIAL,
      changeTimer: GATE_CHANGE_INTERVAL_INITIAL,
    };
    this.hawk = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      isActive: false,
      timeRemaining: 0,
      cooldownRemaining: randRange(HAWK_COOLDOWN_MIN_INITIAL, HAWK_COOLDOWN_MAX_INITIAL),
    };
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const scaleX = this.width > 0 ? width / this.width : 1;
    const scaleY = this.height > 0 ? height / this.height : 1;
    if (this.width > 0 && this.height > 0) {
      for (const bird of this.birds) {
        bird.x *= scaleX;
        bird.y *= scaleY;
      }
      this.callPoint.x *= scaleX;
      this.callPoint.y *= scaleY;
      this.gate.x *= scaleX;
      this.gate.gapCenterY *= scaleY;
      this.hawk.x *= scaleX;
      this.hawk.y *= scaleY;
    }
    this.width = width;
    this.height = height;
  }

  setCallPoint(x: number, y: number): void {
    this.callPoint = { x: clamp(x, 0, this.width), y: clamp(y, 0, this.height) };
  }

  moveCallPointBy(dx: number, dy: number): void {
    this.setCallPoint(this.callPoint.x + dx, this.callPoint.y + dy);
  }

  private flockCentroid(): CallPoint {
    if (this.birds.length === 0) return { x: this.width / 2, y: this.height / 2 };
    let sx = 0;
    let sy = 0;
    for (const bird of this.birds) {
      sx += bird.x;
      sy += bird.y;
    }
    return { x: sx / this.birds.length, y: sy / this.birds.length };
  }

  private currentGateHalfHeight(): number {
    return Math.max(
      GATE_GAP_HALF_MIN,
      GATE_GAP_HALF_INITIAL - this.score * GATE_GAP_SHRINK_PER_POINT,
    );
  }

  private currentGateChangeInterval(): number {
    return Math.max(
      GATE_CHANGE_INTERVAL_MIN,
      GATE_CHANGE_INTERVAL_INITIAL - this.score * GATE_INTERVAL_SHRINK_PER_POINT,
    );
  }

  private currentHawkCooldownRange(): readonly [number, number] {
    const reduction = this.score * HAWK_COOLDOWN_REDUCTION_PER_POINT;
    return [
      Math.max(HAWK_COOLDOWN_MIN_FLOOR, HAWK_COOLDOWN_MIN_INITIAL - reduction),
      Math.max(HAWK_COOLDOWN_MAX_FLOOR, HAWK_COOLDOWN_MAX_INITIAL - reduction),
    ];
  }

  private pickNewGate(): void {
    const half = this.currentGateHalfHeight();
    const margin = GATE_EDGE_MARGIN + half;
    this.gate.gapHalfHeight = half;
    this.gate.gapCenterY =
      margin * 2 >= this.height ? this.height / 2 : randRange(margin, this.height - margin);
    this.gate.changeTimer = this.currentGateChangeInterval();
  }

  private launchHawk(): void {
    if (this.birds.length === 0) return;
    const centroid = this.flockCentroid();
    const fromTop = Math.random() < 0.5;
    const startY = fromTop ? -HAWK_SPAWN_MARGIN : this.height + HAWK_SPAWN_MARGIN;
    const startX = clamp(centroid.x + randRange(-80, 80), 0, this.width);
    const dx = centroid.x - startX;
    const dy = centroid.y - startY;
    const dist = Math.hypot(dx, dy) || 1;
    this.hawk.x = startX;
    this.hawk.y = startY;
    this.hawk.vx = (dx / dist) * HAWK_SPEED;
    this.hawk.vy = (dy / dist) * HAWK_SPEED;
    this.hawk.isActive = true;
    this.hawk.timeRemaining = HAWK_DIVE_DURATION;
  }

  private updateHawk(deltaSeconds: number): void {
    const hawk = this.hawk;
    if (hawk.isActive) {
      hawk.x += hawk.vx * deltaSeconds;
      hawk.y += hawk.vy * deltaSeconds;
      hawk.timeRemaining -= deltaSeconds;
      if (hawk.timeRemaining <= 0) {
        hawk.isActive = false;
        const [min, max] = this.currentHawkCooldownRange();
        hawk.cooldownRemaining = randRange(min, max);
      }
      return;
    }
    hawk.cooldownRemaining -= deltaSeconds;
    if (hawk.cooldownRemaining <= 0) {
      this.launchHawk();
    }
  }

  /** 分離・結合・整列・呼び声・鷹回避を合成し、正規化した進行方向を返す。 */
  private computeSteeringDirection(bird: Bird): CallPoint {
    let cohX = 0;
    let cohY = 0;
    let cohCount = 0;
    let aliX = 0;
    let aliY = 0;
    let aliCount = 0;
    let sepX = 0;
    let sepY = 0;

    for (const other of this.birds) {
      if (other === bird) continue;
      const dx = other.x - bird.x;
      const dy = other.y - bird.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0 || dist >= NEIGHBOR_RADIUS) continue;
      cohX += other.x;
      cohY += other.y;
      cohCount++;
      aliX += other.vx;
      aliY += other.vy;
      aliCount++;
      if (dist < SEPARATION_RADIUS) {
        sepX -= dx / dist;
        sepY -= dy / dist;
      }
    }

    let steerX = 0;
    let steerY = 0;

    if (cohCount > 0) {
      const dx = cohX / cohCount - bird.x;
      const dy = cohY / cohCount - bird.y;
      const dist = Math.hypot(dx, dy) || 1;
      steerX += (dx / dist) * COHESION_WEIGHT;
      steerY += (dy / dist) * COHESION_WEIGHT;
    }

    if (aliCount > 0) {
      const avx = aliX / aliCount;
      const avy = aliY / aliCount;
      const mag = Math.hypot(avx, avy) || 1;
      steerX += (avx / mag) * ALIGNMENT_WEIGHT;
      steerY += (avy / mag) * ALIGNMENT_WEIGHT;
    }

    const sepMag = Math.hypot(sepX, sepY);
    if (sepMag > 0) {
      steerX += (sepX / sepMag) * SEPARATION_WEIGHT;
      steerY += (sepY / sepMag) * SEPARATION_WEIGHT;
    }

    const callDx = this.callPoint.x - bird.x;
    const callDy = this.callPoint.y - bird.y;
    const callDist = Math.hypot(callDx, callDy) || 1;
    steerX += (callDx / callDist) * CALL_WEIGHT;
    steerY += (callDy / callDist) * CALL_WEIGHT;

    if (this.hawk.isActive) {
      const hawkDx = bird.x - this.hawk.x;
      const hawkDy = bird.y - this.hawk.y;
      const hawkDist = Math.hypot(hawkDx, hawkDy);
      if (hawkDist > 0 && hawkDist < HAWK_AVOID_RADIUS) {
        const strength = (1 - hawkDist / HAWK_AVOID_RADIUS) * HAWK_AVOID_WEIGHT;
        steerX += (hawkDx / hawkDist) * strength;
        steerY += (hawkDy / hawkDist) * strength;
      }
    }

    const steerMag = Math.hypot(steerX, steerY) || 1;
    return { x: steerX / steerMag, y: steerY / steerMag };
  }

  step(deltaSeconds: number): void {
    if (this.isOver) return;

    this.updateHawk(deltaSeconds);

    this.gate.changeTimer -= deltaSeconds;
    if (this.gate.changeTimer <= 0) {
      this.pickNewGate();
    }

    const gateX = this.gate.x;
    const toRemove = new Set<number>();

    for (const bird of this.birds) {
      const direction = this.computeSteeringDirection(bird);
      bird.vx += direction.x * MAX_ACCEL * deltaSeconds;
      bird.vy += direction.y * MAX_ACCEL * deltaSeconds;

      const speed = Math.hypot(bird.vx, bird.vy);
      if (speed > MAX_SPEED) {
        bird.vx = (bird.vx / speed) * MAX_SPEED;
        bird.vy = (bird.vy / speed) * MAX_SPEED;
      }

      const prevX = bird.x;
      bird.x += bird.vx * deltaSeconds;
      bird.y += bird.vy * deltaSeconds;

      if (bird.y < BOUND_MARGIN) {
        bird.y = BOUND_MARGIN;
        bird.vy = Math.abs(bird.vy);
      } else if (bird.y > this.height - BOUND_MARGIN) {
        bird.y = this.height - BOUND_MARGIN;
        bird.vy = -Math.abs(bird.vy);
      }
      if (bird.x < WRAP_MARGIN) {
        bird.x = WRAP_MARGIN;
        bird.vx = Math.abs(bird.vx);
      }

      if (this.hawk.isActive) {
        const hawkDist = Math.hypot(bird.x - this.hawk.x, bird.y - this.hawk.y);
        if (hawkDist < HAWK_CATCH_RADIUS) {
          toRemove.add(bird.id);
          continue;
        }
      }

      if (prevX < gateX && bird.x >= gateX) {
        const withinGap = Math.abs(bird.y - this.gate.gapCenterY) <= this.gate.gapHalfHeight;
        if (withinGap) {
          this.score += 1;
          bird.x = WRAP_MARGIN;
          bird.y = clamp(bird.y + randRange(-20, 20), BOUND_MARGIN, this.height - BOUND_MARGIN);
        } else {
          toRemove.add(bird.id);
        }
      }
    }

    if (toRemove.size > 0) {
      this.birds = this.birds.filter((bird) => !toRemove.has(bird.id));
    }

    if (this.birds.length === 0) {
      this.isOver = true;
    }
  }
}
