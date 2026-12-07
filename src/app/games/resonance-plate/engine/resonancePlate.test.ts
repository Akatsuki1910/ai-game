import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chladniValue,
  createInitialState,
  createParticles,
  createRound,
  INITIAL_LIVES,
  MODE_RANGE_MAX,
  MODE_RANGE_MIN,
  maxModeForRound,
  type ParticleState,
  type ResonanceState,
  stepParticlesTowardNodes,
  timeLimitForRound,
  toleranceForRound,
  updateResonanceState,
} from "./resonancePlate.ts";

test("maxModeForRound はラウンドが進むほど範囲が広がり、上限でクランプされる", () => {
  assert.equal(maxModeForRound(1), MODE_RANGE_MIN);
  assert.equal(maxModeForRound(5), MODE_RANGE_MIN + 1);
  assert.equal(maxModeForRound(1000), MODE_RANGE_MAX);
});

test("toleranceForRound / timeLimitForRound はラウンドが進むほど厳しくなり下限でクランプされる", () => {
  assert.ok(toleranceForRound(1) > toleranceForRound(50));
  assert.equal(toleranceForRound(10000), 0.22);
  assert.ok(timeLimitForRound(1) > timeLimitForRound(50));
  assert.equal(timeLimitForRound(10000), 4);
});

test("createRound は目標モードを常に 1..maxMode の範囲で生成する", () => {
  for (let roundNumber = 1; roundNumber <= 40; roundNumber++) {
    const round = createRound(roundNumber);
    assert.ok(round.targetNx >= 1 && round.targetNx <= round.maxMode, "targetNx が範囲内");
    assert.ok(round.targetNy >= 1 && round.targetNy <= round.maxMode, "targetNy が範囲内");
  }
});

test("起動直後は1ラウンド目で、ニュートラル周波数・ライフ満タン・スコア0から始まる", () => {
  const state = createInitialState();
  assert.equal(state.phase, "playing");
  assert.equal(state.round.roundNumber, 1);
  assert.equal(state.lives, INITIAL_LIVES);
  assert.equal(state.score, 0);
  assert.equal(state.holdSeconds, 0);
});

function fixedState(overrides: Partial<ResonanceState> = {}): ResonanceState {
  return {
    phase: "playing",
    round: {
      roundNumber: 1,
      targetNx: 3,
      targetNy: 3,
      toleranceNx: 0.5,
      toleranceNy: 0.5,
      timeLimitSeconds: 5,
      maxMode: 3,
    },
    nx: 1,
    ny: 1,
    holdSeconds: 0,
    roundTimeRemaining: 5,
    lives: 3,
    score: 0,
    ...overrides,
  };
}

test("目標の周波数を保持し続けるとラウンドが成功し、スコアが増えて次のラウンドへ進む", () => {
  let state = fixedState();
  const input = { isActive: true, targetNx: 3, targetNy: 3 };

  let advanced = false;
  for (let i = 0; i < 300 && !advanced; i++) {
    state = updateResonanceState(state, 1 / 60, input);
    if (state.round.roundNumber === 2) advanced = true;
  }

  assert.ok(advanced, "一定時間保持すると次のラウンドに進む");
  assert.equal(state.phase, "playing");
  assert.ok(state.score > 0, "スコアが増える");
  assert.equal(state.holdSeconds, 0, "ラウンドをクリアすると保持ゲージはリセットされる");
});

test("目標から外れたままだとタイムアウトしてライフが減り、尽きるとゲームオーバーになる", () => {
  let state = fixedState({ lives: 1 });
  const inactiveInput = { isActive: false, targetNx: 1, targetNy: 1 };

  // ニュートラル(1,1)はtargetNx/Ny=3から離れているため、保持できずタイムアウトする。
  for (let i = 0; i < 10 && state.phase === "playing"; i++) {
    state = updateResonanceState(state, 1, inactiveInput);
  }

  assert.equal(state.phase, "gameOver");
  assert.equal(state.lives, 0);
});

test("ライフが複数残っていればタイムアウトしてもゲームは続く", () => {
  let state = fixedState({ lives: 3 });
  const inactiveInput = { isActive: false, targetNx: 1, targetNy: 1 };

  for (let i = 0; i < 10; i++) {
    state = updateResonanceState(state, 1, inactiveInput);
  }

  assert.equal(state.phase, "playing");
  assert.equal(state.lives, 2, "1回だけタイムアウトしてライフが1減る");
});

test("ゲームオーバー後は状態が変化しない", () => {
  const over = fixedState({ phase: "gameOver", lives: 0 });
  const next = updateResonanceState(over, 1, { isActive: true, targetNx: 3, targetNy: 3 });
  assert.deepEqual(next, over);
});

test("chladniValue は原点付近で0になり、xとyの入れ替えに対して対称", () => {
  assert.equal(chladniValue(0, 0, 3, 4), 0);
  assert.ok(Math.abs(chladniValue(0.5, 0.5, 1, 1) - 2) < 1e-9);
  assert.ok(
    Math.abs(chladniValue(0.3, 0.7, 2, 5) - chladniValue(0.7, 0.3, 5, 2)) < 1e-9,
    "nx/ny と x/y を同時に入れ替えても同じ値になる",
  );
});

test("createParticles は指定数ぶん 0..1 の範囲で生成する", () => {
  const particles = createParticles(50);
  assert.equal(particles.length, 50);
  for (const particle of particles) {
    assert.ok(particle.xNorm >= 0 && particle.xNorm <= 1);
    assert.ok(particle.yNorm >= 0 && particle.yNorm <= 1);
  }
});

test("stepParticlesTowardNodes はジッターなしでは振幅の絶対値を減らす方向へ粒子を動かす", () => {
  const particles: ParticleState[] = [
    { xNorm: 0.12, yNorm: 0.83 },
    { xNorm: 0.64, yNorm: 0.21 },
    { xNorm: 0.4, yNorm: 0.4 },
    { xNorm: 0.9, yNorm: 0.05 },
  ];
  const randomFn = () => 0.5;
  const amplitudeSum = (list: readonly ParticleState[]) =>
    list.reduce((sum, p) => sum + Math.abs(chladniValue(p.xNorm, p.yNorm, 2, 3)), 0);

  const before = amplitudeSum(particles);
  for (let i = 0; i < 60; i++) {
    stepParticlesTowardNodes(particles, 2, 3, 1 / 30, 0, randomFn);
  }
  const after = amplitudeSum(particles);

  assert.ok(after < before, "節線に向かって振幅の総和が減る");
});
