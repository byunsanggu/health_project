/**
 * 서킷 유산소 동작 시연 — 맨몸 제자리 유산소(줄넘기 · 줄넘기 흉내 · 제자리 뛰기 · 무릎 올려 뛰기 · 무릎 올려 걷기)와 에어바이크.
 *
 * 예전에는 시연이 없어 선 그림 한 장만 보였다. 점핑 잭 · 마운틴 클라이머처럼 한 주기를 이어 돌리는 동작으로 짓는다 —
 * 주기 위치 s(0~1)의 자세를 함수로 정하고 촘촘히 짚어 smooth(키를 멈추지 않고 지나는 곡선)로 잇는다.
 * 그림은 우리 마네킹 · 기구 조각만 쓴다(줄넘기 줄은 엔진이 손에서 손까지 고리로 그린다 — Clip.rope).
 */
import { STAND_HEIGHT, footOn, keys, mat, type Clip, type Link, type Prim } from './motionKit.ts';
import { normalize, type ArmSpec, type BoneName, type LegSpec, type Pose3, type Vec3 } from './rig.ts';

type KeyList = [number, string | undefined, Pose3][];

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

/** 주기를 n등분한 키 — 마지막 키는 처음 자세(이어 돌린다) */
function loop(n: number, at: (s: number) => Pose3, label: string): KeyList {
  const list: KeyList = [];
  for (let i = 0; i <= n; i += 1) list.push([i / n, i === 0 ? label : undefined, at(i === n ? 0 : i / n)]);
  return list;
}

const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const lerp3 = (a: Vec3, b: Vec3, u: number): Vec3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
/** 반 주기만 0보다 큰 들림 — 0~1, 가운데서 가장 크다 */
const hump = (phase: number, power = 1): number => Math.max(0, Math.sin(phase)) ** power;

/**
 * 발 — 발볼이 (x, lift, z)에 있고 뒤꿈치를 heel°만큼 든다. 딛은 면은 늘 바닥(높이 0)이라 뜬 발은 발가락이 곧고,
 * 바닥에 닿으면 발가락이 꺾여 바닥에 눕는다(rig.ts footBone). 뜬 발에 그 높이의 면을 주면 허공에서 발가락이 꺾인다
 */
function foot(x: number, z: number, lift: number, heel: number, out = 8, pole?: Vec3): LegSpec {
  const side = x >= 0 ? 1 : -1;
  const toward: Vec3 = [side * Math.sin(out * DEG), 0, Math.cos(out * DEG)];
  return { ...footOn([x, lift, z], [0, 1, 0], toward, heel, pole ?? [side * 0.15, 0.1, 1]), groundAt: 0 };
}

/** 굽힌 팔을 앞뒤로 흔든다 — swing + 앞으로, 팔꿈치 elbow°. 손은 주먹 쥔 중립(turn 90) */
const pumpArm = (swing: number, elbow: number, plane = 4): ArmSpec => ({ fk: [plane, 12 + swing, 0, elbow], turn: 90 });

/* ── 줄넘기 · 줄넘기 흉내 ─────────────────────────── */

/** 줄을 쥔 손 — 허리 옆에서 팔꿈치를 붙이고, 손목으로 작은 원을 그린다 */
function ropeArm(s: number, turns: number): ArmSpec {
  const a = TAU * turns * s;
  return { fk: [34, 16 + 4 * Math.sin(a), 0, 58 + 6 * Math.cos(a), 18 * Math.sin(a)], turn: 70 };
}

/** 줄넘기 — 앞꿈치로 가볍게 두 번 뛰는 동안 줄이 두 바퀴. 발이 가장 높을 때 줄이 발밑을 지난다 */
export function jumpRope(id: string): Clip {
  const at = (s: number): Pose3 => {
    // 한 주기에 두 번 — s = 0 · 0.5에 바닥, 0.25 · 0.75에 가장 높이
    const up = 0.5 - 0.5 * Math.cos(2 * TAU * s);
    const lift = 0.05 * up;
    const dip = 0.02 * (1 - up);
    const heel = 16 + 6 * up;
    return {
      pelvis: [0, STAND_HEIGHT + 0.015 + lift - dip, -0.02], pitch: 3, spine: 0, neck: 0,
      legL: foot(0.1, 0.12, lift, heel), legR: foot(-0.1, 0.12, lift, heel),
      armL: ropeArm(s, 2), armR: ropeArm(s, 2),
    };
  };
  return {
    id, cycle: 1.1, view: [40, 8], keys: keys(...loop(24, at, '앞꿈치로 가볍게 뛰기')), smooth: true, work: [0, 1],
    scene: [mat([0, 0, 0], 1.0, 1.4)],
    // 줄 고리 — 처음(발이 바닥)에는 머리 위, 발이 가장 높을 때 발밑
    rope: { turns: 2, at: 180, reach: 0.93 },
    highlight: { calves: 1 },
  };
}

/** 줄넘기 흉내 — 줄 없이, 발을 번갈아 가볍게 디디며 손목만 줄을 돌리듯 */
export function ropeStep(id: string): Clip {
  const at = (s: number): Pose3 => {
    const l = hump(TAU * s, 1.5);
    const r = hump(TAU * s + Math.PI, 1.5);
    return {
      pelvis: [0, STAND_HEIGHT + 0.005 + 0.012 * Math.max(l, r), -0.02], pitch: 3, spine: 0, neck: 0,
      legL: foot(0.1, 0.12, 0.05 * l, 12 + 18 * l), legR: foot(-0.1, 0.12, 0.05 * r, 12 + 18 * r),
      armL: ropeArm(s, 2), armR: ropeArm(s, 2),
    };
  };
  return {
    id, cycle: 1.1, view: [40, 8], keys: keys(...loop(24, at, '발을 번갈아 가볍게 디디기')), smooth: true, work: [0, 1],
    scene: [mat([0, 0, 0], 1.0, 1.4)],
    highlight: { calves: 1 },
  };
}

/* ── 제자리 뛰기 · 무릎 올리기 ─────────────────────── */

/** 제자리 뛰기 — 앞꿈치로 번갈아 뛰며 뒤꿈치를 엉덩이 쪽으로 차올린다. 팔은 굽혀 다리와 반대로 */
export function runInPlace(id: string): Clip {
  const leg = (x: number, phase: number): LegSpec => {
    const up = hump(phase, 1.3);
    // 든 발은 뒤로 차올린다 — 발볼이 뒤 · 위로, 발끝은 아래를 본다
    return foot(x, 0.12 - 0.2 * up, 0.24 * up, 14 + 56 * up, 8, [x * 1.5, -0.1, 1]);
  };
  const at = (s: number): Pose3 => {
    const a = TAU * s;
    // 딛는 가운데(s 0.25 · 0.75)에 가장 낮게, 발을 바꾸는 사이에 높게
    const bob = 0.5 + 0.5 * Math.cos(2 * TAU * (s - 0.25));
    const swing = 34 * Math.sin(a);
    return {
      pelvis: [0, STAND_HEIGHT + 0.005 - 0.025 * bob, -0.03], pitch: 6, spine: 2, neck: -2,
      legL: leg(0.1, a), legR: leg(-0.1, a + Math.PI),
      armL: pumpArm(-swing, 84), armR: pumpArm(swing, 84),
    };
  };
  return {
    id, cycle: 1.0, view: [62, 8], keys: keys(...loop(24, at, '앞꿈치로 빠르게 번갈아 뛰기')), smooth: true, work: [0, 1],
    scene: [mat([0, 0, 0], 1.0, 1.4)],
  };
}

/**
 * 무릎을 엉덩이 높이까지 번갈아 올린다. hop이면 앞꿈치로 뛰며(무릎 올려 제자리 뛰기), 아니면 한 발은 늘 바닥에 붙인 채
 * 천천히(무릎 올려 제자리 걷기). 든 발은 무릎 밑에, 발끝은 살짝 아래로
 */
function kneeDrive(id: string, hop: boolean): Clip {
  const stanceHeel = hop ? 16 : 0;
  const leg = (x: number, phase: number): LegSpec => {
    const up = hump(phase, hop ? 1.2 : 1.1);
    const low = foot(x, 0.12, 0, stanceHeel);
    // 무릎이 엉덩이 높이(넓적다리가 거의 수평) — 발목은 무릎 아래, 정강이는 거의 수직
    const knee = hop ? 0.86 : 0.8;
    const high: Vec3 = [x, 0.47 + (hop ? 0.04 : 0), 0.36 * knee];
    const fwd = normalize(lerp3(low.fwd!, [0, -0.45, 0.9], up));
    const top = normalize(lerp3(low.up!, [0, 0.9, 0.45], up));
    return { ...low, ankle: lerp3(low.ankle!, high, up), fwd, up: top, pole: lerp3(low.pole!, [x * 0.6, 0.6, 1], up) };
  };
  const at = (s: number): Pose3 => {
    const a = TAU * s;
    const bob = 0.5 + 0.5 * Math.cos(2 * TAU * (s - 0.25));
    const swing = (hop ? 40 : 46) * Math.sin(a);
    return {
      pelvis: [0, STAND_HEIGHT - (hop ? 0.03 : 0.012) - (hop ? 0.03 : 0.012) * bob, -0.04], pitch: hop ? 2 : 0, spine: -2, neck: 0,
      legL: leg(0.1, a), legR: leg(-0.1, a + Math.PI),
      // 걷기는 팔을 크게(팔꿈치를 덜 굽혀), 뛰기는 굽혀 빠르게
      armL: pumpArm(-swing, hop ? 86 : 40), armR: pumpArm(swing, hop ? 86 : 40),
    };
  };
  return {
    id, cycle: hop ? 1.0 : 1.6, view: [58, 8],
    keys: keys(...loop(24, at, hop ? '무릎을 엉덩이 높이로 번갈아 뛰기' : '무릎을 높이 들며 팔을 크게')),
    smooth: true, work: [0, 1], scene: [mat([0, 0, 0], 1.0, 1.4)],
    highlight: { abs: 0.6 },
  };
}

export const highKnees = (id: string): Clip => kneeDrive(id, true);
export const kneeMarch = (id: string): Clip => kneeDrive(id, false);

/* ── 에어바이크 ─────────────────────────────────── */

/**
 * 에어바이크 — 앉아서 페달을 돌리며 두 손잡이를 번갈아 밀고 당긴다(앞 바퀴는 바람개비 날개). 왼발이 앞으로 밀 때 왼손은 당긴다.
 * 손잡이는 앞쪽 아래 축에서 뻗은 긴 봉이라, 손은 그 봉 끝을 따라 앞뒤로 흔든다
 */
export function airBike(id: string): Clip {
  const saddle = 0.88;
  const crank: Vec3 = [0, 0.32, 0.24];
  const r = 0.16;
  const pivot = { y: 0.42, z: 0.4 };
  const lever = 0.7;
  const pedal = (x: number, a: number): LegSpec => {
    const ball: Vec3 = [x, crank[1] + r * Math.cos(a) + 0.02, crank[2] + r * Math.sin(a)];
    return footOn(ball, [0, 1, 0], [0, 0, 1], 8 + 10 * Math.sin(a), [x * 2, 0.3, 1]);
  };
  // 손잡이 봉의 각 — 0이 수직, +면 몸 쪽으로 당긴 것
  const handle = (side: 1 | -1, a: number): ArmSpec => {
    const lean = (10 + 16 * Math.sin(a)) * DEG;
    return {
      ik: [side * 0.27, pivot.y + lever * Math.cos(lean), pivot.z - lever * Math.sin(lean)],
      pole: [side * 0.5, -1, -0.6], hand: [0, 1, 0.1],
    };
  };
  const at = (s: number): Pose3 => {
    const a = TAU * s;
    return {
      pelvis: [0, saddle + 0.09, -0.14], pitch: 22, spine: 6, neck: -10,
      legL: pedal(0.13, a), legR: pedal(-0.13, a + Math.PI),
      // 왼발이 앞으로 밀 때(a 0 → π) 왼손은 당긴다
      armL: handle(1, a), armR: handle(-1, a + Math.PI),
    };
  };
  const pedalLink = (bone: BoneName, x: number): Link => ({ kind: 'pad', bone, u: 0.55, off: [0, 0, -0.015], size: [0.1, 0.12, 0.025], pivot: [x, crank[1], crank[2]] });
  const handleLink = (bone: BoneName, x: number): Link => ({
    kind: 'bar', bone, u: 0.4, fixed: { x: [0, 1, 0], y: [0, 0, 1] }, off: [0.06, 0, 0], size: [0.018, 0.34], pivot: [x, pivot.y, pivot.z], leverAt: -0.15,
  });
  const scene: Prim[] = [
    // 앉는 판 · 기둥
    { kind: 'pad', p: [0, saddle - 0.03, -0.12], size: [0.2, 0.06, 0.3] },
    { kind: 'frame', p: [0, (saddle - 0.06) / 2 + 0.08, -0.08], size: [0.05, saddle - 0.18, 0.05], y: normalize([0, 1, -0.2]) },
    // 바닥 틀 — 뒤 받침 · 앞 받침 · 긴 몸통
    { kind: 'frame', p: [0, 0.04, 0.2], size: [0.1, 0.08, 1.25] },
    { kind: 'frame', p: [0, 0.03, -0.38], size: [0.56, 0.06, 0.08] },
    { kind: 'frame', p: [0, 0.03, 0.8], size: [0.56, 0.06, 0.08] },
    // 앞 바람개비 바퀴 — 커다란 둥근 통
    { kind: 'plate', p: [0, 0.52, 0.78], size: [0.32, 0.2] },
    { kind: 'frame', p: [0, 0.36, 0.55], size: [0.05, 0.5, 0.05], y: normalize([0, 1, 0.8]) },
    // 크랭크 축 · 손잡이 축
    { kind: 'bar', p: crank, size: [0.02, 0.3] },
    { kind: 'bar', p: [0, pivot.y, pivot.z], size: [0.022, 0.6] },
    // 계기판
    { kind: 'pad', p: [0, 1.18, 0.62], size: [0.24, 0.06, 0.14], y: normalize([0, 1, 0.6]) },
    { kind: 'frame', p: [0, 0.82, 0.6], size: [0.05, 0.7, 0.05] },
  ];
  return {
    id, cycle: 1.2, view: [66, 10], keys: keys(...loop(16, at, '팔과 다리를 같이 밀고 당기기')), linear: true, work: [0, 1],
    scene,
    links: [pedalLink('footL', 0.1), pedalLink('footR', -0.1), handleLink('handL', 0.27), handleLink('handR', -0.27)],
  };
}

/** 서킷 유산소 시연 표 — motionsStretch의 cardioMotionFor가 함께 받는다 */
export const CIRCUIT_CARDIO_CLIPS: Record<string, (id: string) => Clip> = {
  'jump-rope': jumpRope,
  'rope-step': ropeStep,
  'run-in-place': runInPlace,
  'high-knees': highKnees,
  march: kneeMarch,
  'air-bike': airBike,
};
