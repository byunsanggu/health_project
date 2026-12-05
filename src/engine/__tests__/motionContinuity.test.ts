import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EXERCISES } from '../exercises.ts';
import { clipFrame, clipPose, plank, type Clip } from '../motionKit.ts';
import { faultsFor, motionFor } from '../motions.ts';
import { cardioMotionFor, cardioMotionIds, stretchMotionFor, stretchMotionIds } from '../motionsStretch.ts';
import { blendPose, solvePose, type Pose3, type Solved, type Vec3 } from '../rig.ts';

/*
 * 동작이 끊기지 않는가 — 눈으로 찾지 않고 잰다.
 *
 * 모든 동작(종목의 바른 동작 · 흔한 실수 동작 · 몸 풀기 · 유산소 시연)을 촘촘히 짚어 두 가지를 본다.
 *   1. 끊김 — 아주 짧은 사이(주기의 1천만분의 1)에 관절이 3mm 넘게 옮겨 가거나 손바닥 · 발이 3° 넘게 돌면 튄 것이다.
 *      빠른 동작은 사이를 줄이면 옮겨 간 거리도 줄지만, 튄 곳은 줄지 않는다. 가장 많이 변한 칸들을 반씩 쪼개 찾는다.
 *   2. 한 프레임(1/60초)에 옮겨 가는 거리 — 관절 7cm, 손바닥 · 발 방향 20°까지. 일부러 빠른 동작만 아래 FAST에 따로 적는다.
 *
 * 예전에 잡힌 것(고친 것): 버피 판자 발끝 6.8cm · 프론트 스쿼트 팔꿈치 떨어짐 23cm · 버드독 엉덩이 기울기 21cm ·
 * 힙 어브덕션 흔들기 14cm · 머신 딥스 · 스트레이트 암 풀다운 어깨 들림 8cm · 풀업 반동 4.6cm · 스텝업 3cm ·
 * 손목 돌리기 14cm · 무릎 들기 스트레칭 48cm, 그리고 프레스 · 풀다운 29개 동작의 손바닥 180° 뒤집힘.
 */

interface Named { name: string; clip: Clip }

function everyClip(): Named[] {
  const out: Named[] = [];
  for (const exercise of EXERCISES) {
    out.push({ name: exercise.id, clip: motionFor(exercise)! });
    for (const fault of faultsFor(exercise)) out.push({ name: `${exercise.id}/${fault}`, clip: motionFor(exercise, fault)! });
  }
  for (const id of stretchMotionIds()) out.push({ name: `몸 풀기 ${id}`, clip: stretchMotionFor(id)! });
  for (const id of cardioMotionIds()) out.push({ name: `유산소 ${id}`, clip: cardioMotionFor(id)! });
  return out;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const degrees = (a: Vec3, b: Vec3) => {
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / ((len(a) * len(b)) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
};

/** 두 프레임 사이 — 가장 많이 옮겨 간 관절(m)과 가장 많이 돈 손바닥 · 손잡이 · 발(°) */
function change(p: Solved, q: Solved): { move: number; where: string; turn: number; turned: string } {
  let move = 0;
  let where = '';
  for (const bone of Object.keys(p.bones) as (keyof Solved['bones'])[]) {
    for (const end of ['a', 'b'] as const) {
      const d = len(sub(p.bones[bone][end], q.bones[bone][end]));
      if (d > move) { move = d; where = `${bone}.${end}`; }
    }
  }
  let turn = 0;
  let turned = '';
  for (const side of ['L', 'R'] as const) {
    const d = len(sub(p.hands[side].grip, q.hands[side].grip));
    if (d > move) { move = d; where = `손${side}`; }
    const foot = (s: Solved) => sub(s.bones[`foot${side}`].b, s.bones[`foot${side}`].a);
    for (const [name, a, b] of [
      ['손바닥', p.hands[side].palm, q.hands[side].palm], ['손잡이', p.hands[side].axis, q.hands[side].axis],
      ['발', foot(p), foot(q)], ['발등', p.bones[`foot${side}`].f, q.bones[`foot${side}`].f],
    ] as const) {
      const d = degrees(a, b);
      if (d > turn) { turn = d; turned = `${name}${side}`; }
    }
  }
  return { move, where, turn, turned };
}

/** 끊긴 곳 — 많이 변한 칸을 반씩 쪼개 끝까지 따라간 사이의 변화 */
function jumps(clip: Clip, steps = 360): { move: number; where: string; turn: number; turned: string } {
  const at = (t: number) => clipFrame(clip, t).solved;
  const frames = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
  const cells = frames.slice(1).map((frame, i) => ({ i, ...change(frame, frames[i]!) }));
  const worst = [...cells].sort((a, b) => b.move - a.move).slice(0, 4).concat([...cells].sort((a, b) => b.turn - a.turn).slice(0, 4));
  const out = { move: 0, where: '', turn: 0, turned: '' };
  for (const cell of worst) {
    let lo = cell.i / steps;
    let hi = (cell.i + 1) / steps;
    let left = frames[cell.i]!;
    let right = frames[cell.i + 1]!;
    for (let k = 0; k < 24; k += 1) {
      const mid = (lo + hi) / 2;
      const m = at(mid);
      const a = change(m, left);
      const b = change(right, m);
      if (a.move + a.turn / 100 >= b.move + b.turn / 100) { hi = mid; right = m; } else { lo = mid; left = m; }
    }
    const last = change(right, left);
    if (last.move > out.move) { out.move = last.move; out.where = `${last.where} t=${lo.toFixed(4)}`; }
    if (last.turn > out.turn) { out.turn = last.turn; out.turned = `${last.turned} t=${lo.toFixed(4)}`; }
  }
  return out;
}

/** 한 프레임(1/60초) 사이의 가장 큰 변화 — 1/240초마다 짚어 1/60초 떨어진 두 프레임을 견준다 */
function perFrame(clip: Clip): { move: number; where: string; turn: number; turned: string } {
  const n = Math.ceil(clip.cycle * 240);
  const frames = Array.from({ length: n }, (_, i) => clipFrame(clip, i / n).solved);
  const out = { move: 0, where: '', turn: 0, turned: '' };
  for (let i = 0; i < n; i += 1) {
    const c = change(frames[(i + 4) % n]!, frames[i]!);
    if (c.move > out.move) { out.move = c.move; out.where = `${c.where} t=${(i / n).toFixed(3)}`; }
    if (c.turn > out.turn) { out.turn = c.turn; out.turned = `${c.turned} t=${(i / n).toFixed(3)}`; }
  }
  return out;
}

/** 아주 짧은 사이에 이만큼 넘게 변하면 튄 것 */
const JUMP_M = 0.003;
const JUMP_DEG = 3;
/**
 * 한 프레임(1/60초)에 관절이 옮겨 갈 수 있는 거리(초속 4.2m) · 손바닥 · 발이 돌 수 있는 각 — 아래 FAST를 뺀 바른 동작이 모두 지나는 값.
 * 지금 가장 빠른 바른 동작은 손목 돌리기 스트레칭(손 6.6cm · 손잡이 15°)과 무릎 들기 스트레칭(팔꿈치 6.2cm)이다
 */
const FRAME_M = 0.07;
const FRAME_DEG = 20;

/**
 * 일부러 빠른 동작 — 한 프레임 한도를 따로 둔다(그래도 끊김은 없어야 한다).
 *   점핑 잭 — 뛰는 사이 팔을 머리 위로 휘두른다(1.4초에 두 번). 손이 한 프레임에 8cm
 *   마운틴 클라이머 — 1.4초에 무릎을 두 번 가슴까지 당겼다 뻗는다. 무릎이 한 프레임에 11cm
 *   스텝백 버피 — 쪼그린 자세에서 한 발씩 판자 자세로 빼는 0.4초. 무릎이 한 프레임에 7.5cm
 *   …/drop — 내릴 때 버티지 않고 툭 떨어뜨리는 실수 그 자체(컬 · 레그 컬). 손 · 발이 9.3cm
 *   …/swing — 반동으로 흔드는 실수(행잉 레그 레이즈). 발이 7.4cm
 */
const FAST: Record<string, number> = {
  'jumping-jack': 0.085,
  'mountain-climber': 0.115,
  'step-back-burpee': 0.08,
};
const FAST_FAULTS: Record<string, number> = { drop: 0.095, swing: 0.08 };

function frameLimit(name: string): number {
  const [id, fault] = name.split('/');
  return Math.max(FAST[id!] ?? 0, fault ? FAST_FAULTS[fault] ?? 0 : 0, FRAME_M);
}

describe('동작 이어짐 — 프레임 사이에 튀지 않는다', () => {
  const clips = everyClip();

  it('끊긴 곳이 없다 — 바른 동작 · 실수 동작 · 몸 풀기 · 유산소 시연 전부 (3mm · 3° 안)', () => {
    const bad: string[] = [];
    for (const { name, clip } of clips) {
      const j = jumps(clip);
      if (j.move > JUMP_M) bad.push(`${name}: ${j.where} ${(j.move * 100).toFixed(1)}cm`);
      if (j.turn > JUMP_DEG) bad.push(`${name}: ${j.turned} ${j.turn.toFixed(0)}°`);
    }
    assert.deepEqual(bad, []);
  });

  it(`한 프레임(1/60초)에 관절은 ${FRAME_M * 100}cm, 손바닥 · 발은 ${FRAME_DEG}°까지 — 일부러 빠른 동작만 따로`, () => {
    const bad: string[] = [];
    for (const { name, clip } of clips) {
      const f = perFrame(clip);
      const limit = frameLimit(name);
      if (f.move > limit) bad.push(`${name}: ${f.where} ${(f.move * 100).toFixed(1)}cm (한도 ${(limit * 100).toFixed(1)})`);
      if (f.turn > FRAME_DEG) bad.push(`${name}: ${f.turned} ${f.turn.toFixed(0)}°`);
    }
    assert.deepEqual(bad, []);
  });

  it('따로 둔 빠른 동작은 정말 그만큼 빠르다 — 고쳐서 느려지면 목록에서 뺀다', () => {
    for (const id of Object.keys(FAST)) {
      const f = perFrame(motionFor({ id })!);
      assert.ok(f.move > FRAME_M, `${id}: 이제 ${(f.move * 100).toFixed(1)}cm — FAST에서 빼세요`);
    }
  });
});

describe('동작 이어짐 — 고친 곳', () => {
  it('스텝백 버피 — 판자 자세 동안 발볼 · 발가락이 바닥에 붙어 있다 (발끝 5mm 안, 높이 1cm 안)', () => {
    // 예전엔 판자 발을 발끝 한 점으로 세우고 선 발은 바닥을 적어, 두 자세가 이어지는 순간 발가락이 꺾였다 펴지며 6.8cm 튀었다
    for (const fault of [undefined, 'hips-sag', 'round-back']) {
      const clip = motionFor({ id: 'step-back-burpee' }, fault)!;
      const toe = (t: number) => clipFrame(clip, t).solved.bones.footL.b;
      const start = toe(0.42);
      for (let i = 0; i <= 24; i += 1) {
        const t = 0.42 + (0.12 * i) / 24;
        assert.ok(len(sub(toe(t), start)) < 0.005, `${fault ?? '바른 동작'} t=${t.toFixed(3)}: 발끝이 ${(len(sub(toe(t), start)) * 100).toFixed(1)}cm 움직였다`);
        assert.ok(Math.abs(toe(t)[1]) < 0.01, `${fault ?? '바른 동작'} t=${t.toFixed(3)}: 발끝이 바닥에서 ${toe(t)[1].toFixed(3)}m`);
      }
    }
  });

  it('판자 발 — 발볼과 꺾은 발가락이 바닥을 딛고, 발가락 끝은 toeZ', () => {
    for (const angle of [6, 12, 20]) {
      const solved = solvePose(plank(angle, -0.9));
      for (const side of ['L', 'R'] as const) {
        const foot = solved.bones[`foot${side}`];
        assert.ok(Math.abs(foot.b[1]) < 0.002 && Math.abs(foot.b[2] + 0.9) < 0.002, `${angle}°: 발끝 ${foot.b.map((v) => v.toFixed(3))}`);
        assert.ok(foot.a[1] > 0.15, `${angle}°: 뒤꿈치가 들려 있다`);
      }
    }
  });

  it('손바닥은 손잡이를 쥔 채 뒤집히지 않는다 — 팔꿈치를 벌린 벤치 · 중립 그립 풀다운 · 아놀드 프레스', () => {
    // 아래팔 앞면이 바와 나란해지면 손바닥 쪽을 고르는 값이 0 근처라 프레임마다 손바닥이 180° 뒤집혔다
    for (const [id, fault] of [['barbell-bench-press', 'elbow-flare'], ['neutral-grip-pulldown', undefined], ['arnold-press', undefined], ['pull-up', 'kip'], ['incline-dumbbell-press', undefined]] as const) {
      const clip = motionFor({ id }, fault)!;
      let prev = clipFrame(clip, 0).solved;
      for (let i = 1; i <= 600; i += 1) {
        const now = clipFrame(clip, i / 600).solved;
        for (const side of ['L', 'R'] as const) {
          const d = degrees(now.hands[side].palm, prev.hands[side].palm);
          assert.ok(d < 10, `${id}${fault ? '/' + fault : ''} t=${(i / 600).toFixed(3)} ${side}: 손바닥이 ${d.toFixed(0)}° 돌았다`);
        }
        prev = now;
      }
    }
  });

  it('뒤집히지 않게 고르면서도 늘 보이던 손바닥 쪽은 그대로다 (고름이 확실한 프레임이 많이 고른 쪽)', () => {
    const palm = (id: string, t: number) => clipFrame(motionFor({ id })!, t).solved.hands.L.palm;
    // 고치기 전에 보이던 값 그대로 — 벤치(−z) · 데드리프트(+z) · 로우(+z) · 푸시업(바닥을 짚은 손은 아래)
    assert.ok(palm('barbell-bench-press', 0.45)[2] < -0.9, `벤치 ${palm('barbell-bench-press', 0.45).map((v) => v.toFixed(2))}`);
    assert.ok(palm('conventional-deadlift', 0.5)[2] > 0.9, `데드리프트 ${palm('conventional-deadlift', 0.5).map((v) => v.toFixed(2))}`);
    assert.ok(palm('barbell-row', 0.3)[2] > 0.7, `로우 ${palm('barbell-row', 0.3).map((v) => v.toFixed(2))}`);
    assert.ok(palm('push-up', 0)[1] < -0.9, `푸시업 ${palm('push-up', 0).map((v) => v.toFixed(2))}`);
  });

  it('한쪽 키에만 적은 값(허리 굽힘 · 날개뼈)은 기본값에서 이어서 섞는다 — 다음 키에서 뚝 끊기지 않는다', () => {
    const a: Pose3 = { pelvis: [0, 1, 0] };
    const b: Pose3 = { pelvis: [0, 1, 0], spine: 30, scap: [1, 0] };
    const mid = blendPose(a, b, 0.5);
    assert.equal(mid.spine, 15);
    assert.deepEqual(mid.scap, [0.5, 0]);
    // 키 위에서는 키 자세 그대로
    const clip = motionFor({ id: 'machine-triceps-dip' }, 'shoulders-up')!;
    for (const key of clip.keys) assert.deepEqual(clipPose(clip, key.t).pose, key.pose);
  });
});
