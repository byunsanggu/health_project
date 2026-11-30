import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CIRCUIT_CARDIO,
  CIRCUIT_EXPLAIN_KO,
  CIRCUIT_LENGTHS,
  CIRCUIT_SCALES,
  MAIN_MINUTES,
  allowedFormat,
  benchmarkForWeek,
  benchmarkHistory,
  buildCircuit,
  circuitClock,
  circuitBlockLines,
  circuitCardioById,
  circuitFocusAreas,
  circuitFocusLabel,
  circuitCardioIntroLine,
  circuitCardioOptions,
  circuitCueLine,
  circuitCues,
  circuitIntroLine,
  circuitLengthOf,
  circuitNextLine,
  circuitResultText,
  circuitSeconds,
  circuitSpeechSamples,
  circuitStrengthIntroLine,
  circuitStyleOf,
  circuitWeekPlan,
  compareCircuit,
  intervalCount,
  isCircuitCardio,
  LIGHT_NOTE_KO,
  isCircuitResult,
  moveForRound,
  PACE_SAFETY_KO,
  PACE_TEXT_KO,
  PRACTICE_LOAD_SHARE,
  circuitPaceKeepLine,
  circuitPaceLine,
  circuitPracticeIntroLine,
  paceFor,
  paceText,
  recordCircuit,
  strengthDaysFor,
  strengthLogText,
  swapCircuit,
  type CircuitCardio,
  type CircuitFormat,
  type CircuitLength,
  type CircuitSession,
} from '../circuit.ts';
import { COMMON_EQUIPMENT_IDS } from '../equipment.ts';
import { EXERCISES, HEAVY_PULLS, JUMP_MOVES, exerciseById } from '../exercises.ts';
import { aggregateVolume } from '../volume.ts';
import { prescribeLoad } from '../load.ts';
import { screenExercise } from '../pain.ts';
import { forSpeech } from '../coach.ts';
import { speechPieces } from '../speech.ts';
import { speechCorpus } from '../speechCorpus.ts';
import { buildStreak, hasWorkout } from '../streak.ts';
import { readBackup } from '../backup.ts';
import { cooldownLine, mobilityLine, restAnnounceLine } from '../ptSession.ts';
import { stretchMotionIds, cardioMotionIds } from '../motionsStretch.ts';
import { demoFor } from '../demos.ts';
import type { MuscleGroup, PainReport, SessionLog, SetLog, TrainingLevel } from '../types.ts';
import { existsSync } from 'node:fs';

const LEVELS: TrainingLevel[] = ['beginner', 'intermediate', 'advanced', 'expert'];
const FORMATS: CircuitFormat[] = ['amrap', 'emom', 'forTime', 'intervals'];
const DATE = '2026-11-28';

/** 한 서킷에 나오는 동작 전부 — 쉽게 · 기본 · 어렵게 다, 근력 파트 · 두 번째 블록까지 */
function allMoves(session: CircuitSession): string[] {
  const ids = session.main.movements.flatMap((item) => CIRCUIT_SCALES.map((scale) => item.scales[scale].exerciseId));
  return [...ids, ...(session.extra?.moves.map((move) => move.exerciseId) ?? []), ...(session.strength?.lifts.map((lift) => lift.exerciseId) ?? [])];
}

/** 종목 동작만(유산소 동작 "cardio:…"은 종목 목록에 없다) */
function exerciseMoves(session: CircuitSession): string[] {
  return allMoves(session).filter((id) => !isCircuitCardio(id));
}

/** 유산소 동작만 */
function cardioMoves(session: CircuitSession): CircuitCardio[] {
  return allMoves(session).filter(isCircuitCardio).map((id) => circuitCardioById(id)!);
}

describe('서킷 — 하루 만들기', () => {
  it('단계마다 본 운동 길이가 범위 안이고 동작이 셋 이상이다', () => {
    for (const level of LEVELS) {
      for (const format of FORMATS) {
        for (const minutes of [20, 30, 45, 60]) {
          const session = buildCircuit({ level, date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format, minutes, weekIndex: 4, seed: minutes });
          const [low, high] = MAIN_MINUTES[level];
          assert.ok(session.main.minutes >= low && session.main.minutes <= high, `${level} ${format} ${minutes}: ${session.main.minutes}`);
          assert.ok(session.main.movements.length >= 2, `${level} ${format}`);
          if (session.main.shape === 'rounds') assert.ok(session.main.movements.length >= 3, `${level} ${format}`);
          assert.ok(session.warmup.length > 0 && session.cooldown.length > 0);
          assert.ok(session.main.how.length > 10);
        }
      }
    }
  });

  it('쓸 수 있는 시간을 넘지 않는다 — 몸 풀기 · 본 운동 · 몸통 · 스트레칭을 다 합쳐도', () => {
    for (const level of LEVELS) {
      for (const format of FORMATS) {
        for (let minutes = 20; minutes <= 60; minutes += 5) {
          const session = buildCircuit({ level, date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format, minutes, weekIndex: 4 });
          assert.ok(session.totalMinutes <= minutes, `${level} ${format} ${minutes}분: ${session.totalMinutes}분`);
          // 38분부터는 근력 파트가 더해진다(길게 하는 것은 블록을 더해서다). 20분부터는 본 운동 앞에 동작 연습(2~4분)
          const sum = session.warmupMinutes + (session.strength?.minutes ?? 0) + (session.practice?.minutes ?? 0) + session.main.minutes + (session.extra?.minutes ?? 0) + session.cooldownMinutes;
          assert.equal(session.totalMinutes, sum);
        }
      }
    }
  });

  it('시간이 아주 짧으면 본 운동을 단계의 최소 길이로 두고 그렇다고 말한다', () => {
    const session = buildCircuit({ level: 'advanced', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap', minutes: 12 });
    assert.equal(session.main.minutes, MAIN_MINUTES.advanced[0]);
    assert.ok(session.notes.some((note) => note.includes('가장 짧은')));
  });

  it('바벨 · 스미스 · 무거운 당기기 · 기술 동작은 어느 단계에도 나오지 않는다', () => {
    for (const level of LEVELS) {
      for (const format of FORMATS) {
        for (let seed = 0; seed < 12; seed += 1) {
          const session = buildCircuit({ level, date: DATE, format, seed, weekIndex: 6, length: ([30, 45, 60] as const)[seed % 3] });
          for (const id of exerciseMoves(session)) {
            const exercise = exerciseById(id)!;
            assert.ok(exercise.equipment !== 'barbell' && exercise.equipment !== 'smith', `${level}: ${id}`);
            assert.ok(!HEAVY_PULLS.has(id), id);
            assert.ok(!['pull-up', 'chin-up', 'chest-dip', 'triceps-dip', 'pike-push-up'].includes(id), id);
          }
        }
      }
    }
  });

  it('초보에게는 뛰는 동작이 없다 — 쉽게 · 어렵게로 바꿔도', () => {
    for (const format of FORMATS) {
      for (let seed = 0; seed < 20; seed += 1) {
        const session = buildCircuit({ level: 'beginner', date: DATE, format, seed, weekIndex: 8, length: ([30, 45, 60] as const)[seed % 3] });
        for (const id of exerciseMoves(session)) assert.ok(!JUMP_MOVES.has(id), `${format} ${seed}: ${id}`);
        // 유산소도 — 줄넘기 · 달리기 · 계단 · 제자리 뛰기 없이(줄넘기 흉내 · 제자리 걷기 · 로잉 · 자전거만)
        for (const cardio of cardioMoves(session)) assert.ok(!cardio.impact && cardio.beginner, `${format} ${seed}: ${cardio.id}`);
      }
    }
  });

  it('아픈 날에는 뛰는 동작이 없고, 아픈 곳에 부담이 큰 동작도 없다', () => {
    const pain: PainReport[] = [{ joint: 'knee', score: 4 }];
    for (const level of ['intermediate', 'advanced'] as const) {
      for (let seed = 0; seed < 20; seed += 1) {
        const session = buildCircuit({ level, date: DATE, format: 'amrap', seed, pain, equipmentIds: COMMON_EQUIPMENT_IDS, weekIndex: 4, length: ([30, 45, 60] as const)[seed % 3] });
        for (const id of exerciseMoves(session)) {
          assert.ok(!JUMP_MOVES.has(id), id);
          assert.equal(screenExercise(exerciseById(id)!, pain).action, 'allow', id);
        }
        // 아픈 날에는 줄넘기 흉내도 빼고, 뛰는 유산소(달리기 · 계단 · 제자리 뛰기 · 줄넘기)는 없다
        for (const cardio of cardioMoves(session)) assert.ok(!cardio.impact && cardio.id !== 'rope-step', cardio.id);
        assert.ok(session.notes.some((note) => note.includes('아프다고')));
      }
    }
    // 어깨만 아파도 뛰는 동작은 뺀다(아픈 날)
    const shoulder = buildCircuit({ level: 'advanced', date: DATE, format: 'intervals', pain: [{ joint: 'shoulder', score: 2 }], seed: 4 });
    for (const id of exerciseMoves(shoulder)) assert.ok(!JUMP_MOVES.has(id), id);
    for (const cardio of cardioMoves(shoulder)) assert.ok(!cardio.impact, cardio.id);
  });

  it('기구에 맞춘다 — 매트뿐이면 맨몸 동작만, 덤벨 집이면 들고 하는 것만', () => {
    const mat = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: ['floor'], format: 'amrap', weekIndex: 4 });
    assert.ok(mat.main.movements.length >= 3);
    for (const id of exerciseMoves(mat)) assert.ok(['bodyweight', 'band'].includes(exerciseById(id)!.equipment), id);
    // 유산소 기계가 없으면 맨몸 유산소만(줄넘기 줄도 기구 목록을 준 곳에서는 없다고 본다)
    for (const cardio of cardioMoves(mat)) assert.ok(!cardio.equipmentId && !cardio.needsRope, cardio.id);
    const home = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: ['floor', 'dumbbells', 'adjustable-bench'], format: 'emom', weekIndex: 4 });
    for (const id of exerciseMoves(home)) assert.ok(!['machine', 'cable'].includes(exerciseById(id)!.equipment), id);
    for (const cardio of cardioMoves(home)) assert.ok(!cardio.equipmentId, cardio.id);
  });

  it('기계 · 케이블은 한 바퀴에 하나까지(유산소 기계도 하나) — 붐비는 헬스장에서 세 대를 오가지 않는다', () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const session = buildCircuit({ level: 'advanced', date: DATE, equipmentIds: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'stair-climber'], format: 'amrap', minutes: 45, seed });
      // 근력 기계 · 케이블 하나, 유산소 기계(로잉 · 자전거 · 러닝머신 · 계단) 하나까지 — 세 대를 오가지 않는다
      const ids = session.main.movements.map((item) => item.scales.base.exerciseId);
      const fixed = ids.filter((id) => !isCircuitCardio(id) && ['machine', 'cable'].includes(exerciseById(id)!.equipment));
      const cardioMachines = ids.filter((id) => isCircuitCardio(id) && circuitCardioById(id)!.equipmentId);
      assert.ok(fixed.length <= 1, `${seed}: ${fixed}`);
      assert.ok(cardioMachines.length <= 1, `${seed}: ${cardioMachines}`);
    }
  });

  it('오늘 근력 운동 대신이면 그날 쓰려던 부위를 쓴다', () => {
    const lower = swapCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, focusMuscles: ['quads', 'glutes', 'hamstrings'], minutes: 45, seed: 2 });
    const lowerHits = lower.main.movements.filter((item) => ['squat', 'lunge', 'hinge'].includes(item.slot)).length;
    assert.ok(lowerHits >= 2, lower.main.movements.map((item) => item.slot).join());
    const upper = swapCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, focusMuscles: ['chest', 'back', 'frontDelt', 'triceps'], minutes: 45, seed: 2 });
    const upperHits = upper.main.movements.filter((item) => ['push', 'pull', 'press'].includes(item.slot)).length;
    assert.ok(upperHits >= 2, upper.main.movements.map((item) => item.slot).join());
    assert.ok(upper.targetMuscles.includes('chest') || upper.targetMuscles.includes('back'));
  });

  it('비슷한 길이 — 오늘 운동 시간에 맞춰 본 운동이 길어지고 짧아진다', () => {
    const short = swapCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, minutes: 20, format: 'amrap' });
    const long = swapCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, minutes: 45, format: 'amrap' });
    assert.ok(short.totalMinutes <= 20 && long.totalMinutes > short.totalMinutes);
  });
});

describe('서킷 — 방식', () => {
  it('초보는 빨리 끝내기 · 사다리 · 긴 목록을 받지 않고, 처음 두 주는 시계가 정하는 방식만', () => {
    assert.deepEqual(allowedFormat('beginner', 0, 'forTime'), { format: 'emom', shape: 'rounds' });
    assert.deepEqual(allowedFormat('beginner', 0, 'amrap'), { format: 'emom', shape: 'rounds' });
    assert.deepEqual(allowedFormat('beginner', 3, 'forTime', 'chipper'), { format: 'amrap', shape: 'rounds' });
    assert.deepEqual(allowedFormat('beginner', 3, 'amrap', 'ladder'), { format: 'amrap', shape: 'rounds' });
    for (let week = 0; week < 2; week += 1) {
      for (const format of FORMATS) {
        const session = buildCircuit({ level: 'beginner', date: DATE, format, weekIndex: week });
        assert.ok(['emom', 'intervals'].includes(session.main.format), `${week} ${format} → ${session.main.format}`);
      }
    }
  });

  it('하고 쉬기 — 20초/10초는 고급 이상만, 초보는 30초/30초에서 시작한다', () => {
    const at = (level: TrainingLevel, week = 0) => buildCircuit({ level, date: DATE, format: 'intervals', weekIndex: week }).main;
    assert.deepEqual([at('beginner').workSeconds, at('beginner').restSeconds], [30, 30]);
    assert.deepEqual([at('beginner', 4).workSeconds, at('beginner', 4).restSeconds], [40, 20]);
    assert.deepEqual([at('intermediate').workSeconds, at('intermediate').restSeconds], [40, 20]);
    assert.deepEqual([at('advanced').workSeconds, at('advanced').restSeconds], [20, 10]);
  });

  it('사다리 · 긴 목록은 중급부터, 사다리는 바퀴마다 횟수가 는다', () => {
    const ladder = buildCircuit({ level: 'intermediate', date: DATE, format: 'amrap', shape: 'ladder', weekIndex: 4 });
    assert.equal(ladder.main.shape, 'ladder');
    const move = ladder.main.movements.find((item) => item.scales.base.unit === 'reps')!.scales.base;
    assert.equal(moveForRound(ladder.main, move, 0).amount, 2);
    assert.equal(moveForRound(ladder.main, move, 3).amount, 8);
    const chipper = buildCircuit({ level: 'advanced', date: DATE, format: 'forTime', shape: 'chipper', weekIndex: 4 });
    assert.equal(chipper.main.rounds, 1);
    assert.equal(chipper.main.movements.length, 5);
  });

  it('빨리 끝내기 바퀴 수가 제한 시간 안에 들어온다', () => {
    for (const level of ['intermediate', 'advanced'] as const) {
      const session = buildCircuit({ level, date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'forTime', minutes: 40 });
      assert.ok(session.main.rounds! >= 2 && session.main.rounds! <= 6);
      assert.match(session.main.title, /제한/);
    }
  });

  it('한 주 — 서킷 위주면 1~2번은 근력 날, 서킷 날마다 방식 · 쓰는 곳이 돈다', () => {
    assert.equal(strengthDaysFor(3), 1);
    assert.equal(strengthDaysFor(5), 2);
    for (const days of [2, 3, 4, 5, 6]) {
      const plan = circuitWeekPlan({ daysPerWeek: days, level: 'intermediate', weekIndex: 3, style: 'circuit' });
      assert.equal(plan.days.length, days);
      assert.ok(plan.strengthDays >= 1 && plan.strengthDays <= 2, `${days}: ${plan.strengthDays}`);
      assert.ok(plan.circuitDays >= plan.strengthDays, `${days}`);
      const circuits = plan.days.filter((day) => day.kind === 'circuit');
      for (let i = 1; i < circuits.length; i += 1) {
        const a = circuits[i - 1]!;
        const b = circuits[i]!;
        assert.ok(a.format !== b.format || a.shape !== b.shape || a.focus !== b.focus, `${days}: 같은 서킷이 이어진다`);
      }
    }
    const mixed = circuitWeekPlan({ daysPerWeek: 4, level: 'intermediate', weekIndex: 0, style: 'mixed' });
    assert.ok(mixed.days.every((day) => day.kind === 'strength'));
    assert.equal(circuitStyleOf('circuit'), 'circuit');
    assert.equal(circuitStyleOf('뭔가'), 'mixed');
  });

  it('주마다 방식이 바뀐다 — 넉 주 동안 같은 날에 같은 방식만 오지 않는다', () => {
    const second = (week: number) => circuitWeekPlan({ daysPerWeek: 4, level: 'advanced', weekIndex: week, style: 'circuit' }).days
      .filter((day) => day.kind === 'circuit')[1]!;
    const seen = new Set([0, 1, 2, 3].map((week) => `${second(week).format}/${second(week).shape}`));
    assert.ok(seen.size >= 3, [...seen].join());
  });
});

describe('서킷 — 강도', () => {
  it('동작마다 쉽게 · 기본 · 어렵게가 있고, 쉽게는 덜 힘들고 어렵게는 더 힘들다', () => {
    for (const level of LEVELS) {
      const session = buildCircuit({ level, date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap', weekIndex: 4, seed: 3 });
      for (const item of session.main.movements) {
        const { easy, base, hard } = item.scales;
        if (easy.exerciseId === base.exerciseId) assert.ok(easy.amount < base.amount, `${level} ${base.name} 쉽게`);
        if (hard.exerciseId === base.exerciseId) assert.ok(hard.amount > base.amount, `${level} ${base.name} 어렵게`);
        assert.ok(easy.exerciseId !== base.exerciseId || easy.amount !== base.amount);
      }
    }
  });

  it('푸시업은 쉽게 하면 무릎 · 벽에 기대는 푸시업으로 바뀐다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: ['floor'], format: 'amrap', focus: 'upper', weekIndex: 4 });
    const push = session.main.movements.find((item) => item.scales.base.exerciseId === 'push-up');
    assert.ok(push, session.main.movements.map((item) => item.scales.base.exerciseId).join());
    assert.ok(['knee-push-up', 'incline-push-up'].includes(push!.scales.easy.exerciseId));
  });

  it('기록에 고른 강도가 남는다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap' });
    const first = session.main.movements[0]!.scales.base.exerciseId;
    const result = recordCircuit(session, { rounds: 7, extraReps: 12 }, { [first]: 'easy' }, 'r1');
    assert.equal(result.scales[first], 'easy');
    assert.ok(Object.values(result.scales).filter((scale) => scale === 'base').length >= 2);
    assert.equal(result.moves[0], `${session.main.movements[0]!.scales.easy.name} ${session.main.movements[0]!.scales.easy.display}`);
    assert.equal(circuitResultText(result), '7바퀴 + 12회');
    assert.ok(isCircuitResult(result));
  });
});

describe('서킷 — 기본 서킷', () => {
  it('4주마다 1 · 2 · 3이 돌아오고 넷째 주는 쉰다', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(benchmarkForWeek), [1, 2, 3, null, 1, 2, 3, null]);
  });

  it('같은 기본 서킷은 날짜 · 무작위 값이 달라도 구성이 같다 — 지난번과 견줄 수 있게', () => {
    for (const level of LEVELS) {
      for (const number of [1, 2, 3] as const) {
        const a = buildCircuit({ level, date: '2026-11-02', equipmentIds: COMMON_EQUIPMENT_IDS, benchmark: number, seed: 11, weekIndex: 2, minutes: 30 });
        const b = buildCircuit({ level, date: '2026-11-30', equipmentIds: COMMON_EQUIPMENT_IDS, benchmark: number, seed: 97, weekIndex: 6, minutes: 45 });
        assert.equal(a.signature, b.signature, `${level} ${number}`);
        assert.equal(a.name, `기본 서킷 ${number}`);
      }
    }
  });

  it('한 주 계획의 첫 서킷이 그 주의 기본 서킷이다', () => {
    const week0 = circuitWeekPlan({ daysPerWeek: 3, level: 'intermediate', weekIndex: 0, style: 'circuit' });
    assert.equal(week0.days.find((day) => day.kind === 'circuit')!.benchmark, 1);
    const week4 = circuitWeekPlan({ daysPerWeek: 3, level: 'intermediate', weekIndex: 4, style: 'circuit' });
    assert.equal(week4.days.find((day) => day.kind === 'circuit')!.benchmark, 1);
    const week3 = circuitWeekPlan({ daysPerWeek: 3, level: 'intermediate', weekIndex: 3, style: 'circuit' });
    assert.ok(week3.days.every((day) => !day.benchmark));
  });

  it('지난번과 견준다 — 나아졌으면 나아졌다고, 강도를 바꿨으면 그렇다고', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, benchmark: 1 });
    const first = session.main.movements[0]!.scales.base.exerciseId;
    const before = recordCircuit({ ...session, date: '2026-10-31' }, { rounds: 6, extraReps: 4 }, {}, 'a');
    const now = recordCircuit(session, { rounds: 7, extraReps: 12 }, {}, 'b');
    const comparison = compareCircuit(now, [before]);
    assert.equal(comparison.trend, 'better');
    assert.match(comparison.text, /지난번 6바퀴 \+ 4회 → 오늘 7바퀴 \+ 12회/);
    const easier = recordCircuit(session, { rounds: 7 }, { [first]: 'easy' }, 'c');
    assert.equal(compareCircuit(easier, [before]).scaleChanged, true);
    assert.match(compareCircuit(easier, [before]).text, /강도/);
    // 처음이면 견주지 않고, 4주 뒤에 다시 한다고만
    assert.match(compareCircuit(before, []).text, /4주 뒤/);
    assert.deepEqual(benchmarkHistory([now, before], 1).map((item) => item.id), ['b', 'a']);
  });

  it('중간에 그만두면 그만둔 자리까지 기록한다', () => {
    const amrap = buildCircuit({ level: 'intermediate', date: DATE, format: 'amrap', minutes: 30 });
    const stoppedAmrap = recordCircuit(amrap, { rounds: 3, extraReps: 4, stoppedAtSecond: 420 }, {}, 'a');
    assert.equal(circuitResultText(stoppedAmrap), '3바퀴 + 4회 · 7분에서 멈춤');
    const emom = buildCircuit({ level: 'intermediate', date: DATE, format: 'emom', minutes: 30 });
    const stoppedEmom = recordCircuit(emom, { stoppedAtSecond: 125 }, {}, 'e');
    assert.equal(stoppedEmom.completed, false);
    assert.equal(circuitResultText(stoppedEmom), '2분에서 멈춤');
    assert.equal(circuitResultText(recordCircuit(emom, { completed: true }, {}, 'f')), `${emom.main.minutes}분 끝까지`);
    const forTime = buildCircuit({ level: 'advanced', date: DATE, format: 'forTime', minutes: 30 });
    const stoppedTime = recordCircuit(forTime, { rounds: 1, extraReps: 0, stoppedAtSecond: 300 }, {}, 't');
    assert.equal(stoppedTime.capped, true);
    assert.equal(circuitResultText(stoppedTime), '1바퀴 · 5분에서 멈춤');
  });

  it('빨리 끝내기는 짧을수록 좋다', () => {
    const session = buildCircuit({ level: 'advanced', date: DATE, benchmark: 3 });
    assert.equal(session.main.format, 'forTime');
    const slow = recordCircuit({ ...session, date: '2026-10-31' }, { seconds: 800 }, {}, 's');
    const fast = recordCircuit(session, { seconds: 754 }, {}, 'f');
    assert.equal(compareCircuit(fast, [slow]).trend, 'better');
    assert.equal(circuitResultText(fast), '12:34');
    const capped = recordCircuit(session, { seconds: 99999, rounds: 2, extraReps: 5 }, {}, 'c');
    assert.equal(capped.capped, true);
    assert.equal(compareCircuit(capped, [slow]).trend, 'worse');
  });
});

describe('서킷 — 시계', () => {
  const emom = buildCircuit({ level: 'intermediate', date: DATE, format: 'emom', minutes: 25, equipmentIds: COMMON_EQUIPMENT_IDS });

  it('1분마다 — 분이 바뀌면 다음 동작으로, 바뀌기 3 · 2 · 1초 전에 삑', () => {
    const n = emom.main.movements.length;
    assert.equal(circuitClock(emom.main, 30).movementIndex, 0);
    assert.equal(circuitClock(emom.main, 61).movementIndex, 1 % n);
    assert.equal(circuitClock(emom.main, 61).segmentLeft, 59);
    assert.equal(circuitClock(emom.main, 60 * n + 1).movementIndex, 0);
    const cues = circuitCues(emom.main);
    for (const at of [57, 58, 59]) assert.ok(cues.some((cue) => cue.at === at && cue.kind === 'beep'), String(at));
    assert.ok(cues.some((cue) => cue.at === 60 && cue.kind === 'next' && cue.movementIndex === 1 % n));
    assert.equal(cues.filter((cue) => cue.kind === 'next').length, emom.main.minutes - 1);
    assert.ok(cues.some((cue) => cue.kind === 'last'));
    assert.equal(cues[cues.length - 1]!.kind, 'done');
    assert.equal(cues[cues.length - 1]!.at, emom.main.minutes * 60);
  });

  it('하고 쉬기 — 운동 · 쉬기가 번갈아 오고, 쉬는 동안 다음 동작을 알린다', () => {
    const session = buildCircuit({ level: 'beginner', date: DATE, format: 'intervals', minutes: 25, weekIndex: 0 });
    const main = session.main;
    assert.equal(circuitClock(main, 10).working, true);
    assert.equal(circuitClock(main, 40).working, false);
    assert.equal(circuitClock(main, 40).movementIndex, 1);
    assert.equal(circuitSeconds(main), intervalCount(main) * 60 - 30);
    const cues = circuitCues(main);
    assert.ok(cues.some((cue) => cue.kind === 'rest' && cue.at === 30 && cue.movementIndex === 1));
    assert.ok(cues.some((cue) => cue.kind === 'go' && cue.at === 60));
  });

  it('시간 안에 최대한 — 절반 · 1분 · 30초 · 10초 · 끝', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, format: 'amrap', minutes: 30, equipmentIds: COMMON_EQUIPMENT_IDS });
    const kinds = circuitCues(session.main).map((cue) => cue.kind);
    for (const kind of ['start', 'half', 'oneMinute', 'thirtySec', 'last10', 'done'] as const) assert.ok(kinds.includes(kind), kind);
    assert.equal(circuitClock(session.main, session.main.minutes * 60 + 5).over, true);
  });
});

describe('서킷 — 약속 · 백업', () => {
  it('서킷만 한 날도 운동한 날이다', () => {
    assert.equal(hasWorkout({ sets: [], circuit: [{}] }), true);
    assert.equal(hasWorkout({ sets: [] }), false);
    const sessions = ['2026-11-23', '2026-11-25', '2026-11-27'].map((date) => ({ date, sets: [], circuit: [{ id: date }] }));
    const streak = buildStreak({ sessions, thisMonday: '2026-11-23', target: 3, today: '2026-11-28' });
    assert.equal(streak.weeks[0]!.days, 3);
    assert.equal(streak.weeks[0]!.kept, true);
  });

  it('백업 파일에서 서킷 기록 · 방식 고른 것을 되살린다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, format: 'amrap' });
    const result = recordCircuit(session, { rounds: 5 }, {}, 'x');
    const text = JSON.stringify({
      앱: '볼륨 코치', 형식: 2,
      설문: { selfReportedLevel: 'intermediate', bodyweightKg: 70, daysPerWeek: 3, goals: ['conditioning'], gym: { equipmentIds: ['floor'] }, circuitStyle: 'circuit' },
      운동기록: [{ date: DATE, sets: [{ exerciseId: 'goblet-squat', weightKg: 16, reps: 8, rir: 2, circuit: true }], circuit: [result, { 엉뚱한: 1 }] }],
    });
    const read = readBackup(text);
    assert.ok(read.ok);
    if (!read.ok) return;
    assert.equal(read.backup.sessions.length, 1);
    assert.equal((read.backup.sessions[0]!.circuit as unknown[]).length, 1);
    // 서킷 근력 파트의 세트 표시가 살아남는다 — 되살려도 그날이 근력 운동 날로 바뀌지 않게
    assert.equal(read.backup.sessions[0]!.sets[0]!.circuit, true);
    assert.equal(read.backup.answers?.circuitStyle, 'circuit');
  });
});

describe('서킷 — 코치 말', () => {
  const STYLES = ['tough', 'energetic', 'gentle', 'fun'] as const;
  const POLITE_END = /(니다|요|죠)[.!?]/;

  it('빡센 코치만 반말, 나머지는 존댓말', () => {
    const tough = circuitSpeechSamples('tough').join(' ') + circuitNextLine('tough', { name: '푸시업', amount: 10, unit: 'reps' });
    assert.doesNotMatch(tough, POLITE_END);
    for (const style of ['energetic', 'gentle', 'fun'] as const) {
      for (const moment of ['thirtySec', 'last', 'done', 'round'] as const) assert.match(circuitCueLine(style, moment), POLITE_END, `${style} ${moment}`);
    }
  });

  it('아무 서킷에서 나온 말도 전부 목소리 조각으로 덮인다', () => {
    for (const style of STYLES) {
      const corpus = new Set(speechCorpus(style));
      const lines: string[] = [...circuitSpeechSamples(style)];
      for (const level of LEVELS) {
        for (const format of FORMATS) {
          for (let seed = 0; seed < 6; seed += 1) {
            const session = buildCircuit({ level, date: DATE, format, seed, weekIndex: seed, equipmentIds: seed % 2 ? COMMON_EQUIPMENT_IDS : undefined });
            lines.push(circuitIntroLine(style, session.main.format, session.main.minutes));
            for (const item of session.main.movements) {
              for (const scale of CIRCUIT_SCALES) {
                for (let round = 0; round < 4; round += 1) lines.push(circuitNextLine(style, moveForRound(session.main, item.scales[scale], round)));
              }
            }
            for (const move of session.extra?.moves ?? []) lines.push(circuitNextLine(style, move));
          }
        }
        // 45 · 60분 — 근력 파트(시작 · 쉬는 동안 다음 세트) · 꾸준한 유산소 소개 · 늘인 몸 풀기 · 스트레칭
        for (const length of [45, 60] as const) {
          for (let seed = 0; seed < 4; seed += 1) {
            const session = buildCircuit({ level, date: DATE, length, seed, weekIndex: 4, equipmentIds: seed % 2 ? [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'stair-climber'] : ['floor', 'dumbbells'], longChipper: seed === 3 });
            const lifts = session.strength?.lifts ?? [];
            if (lifts[0]) lines.push(circuitStrengthIntroLine(style, { name: lifts[0].name, amount: lifts[0].repRange.max, unit: 'reps' }));
            for (const [at, set] of session.strength?.order ?? []) {
              lines.push(restAnnounceLine(style, { seconds: session.strength!.restSeconds, nextSet: set + 1, nextName: lifts[at]!.name }));
            }
            lines.push(circuitIntroLine(style, session.main.format, session.main.minutes));
            for (const item of session.main.movements) for (const scale of CIRCUIT_SCALES) lines.push(circuitNextLine(style, item.scales[scale]));
            if (session.extra?.kind === 'cardio') lines.push(circuitCardioIntroLine(style, session.extra.moves[0]!));
            for (const move of session.extra?.moves ?? []) lines.push(circuitNextLine(style, move));
            session.warmup.forEach((step, at) => lines.push(mobilityLine(style, step, at, session.warmup.length, session.warmupMinutes)));
            session.cooldown.forEach((step, at) => lines.push(cooldownLine(style, step, at, session.cooldown.length)));
          }
        }
      }
      for (const line of lines) {
        for (const piece of speechPieces(forSpeech(line), (sentence) => corpus.has(sentence))) assert.ok(corpus.has(piece), `${style}: ${piece} ← ${line}`);
      }
    }
  });
});

describe('서킷 — 길이(30 · 45 · 60분) · 근력 파트 · 유산소', () => {
  const GYMS: Record<string, readonly string[] | undefined> = {
    common: COMMON_EQUIPMENT_IDS,
    full: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'stair-climber', 'foam-roller', 'kettlebells'],
    mat: ['floor'],
    home: ['floor', 'dumbbells', 'adjustable-bench'],
    rower: ['floor', 'dumbbells', 'rowing-machine'],
    unknown: undefined,
  };
  const PAINS: PainReport[][] = [[], [{ joint: 'knee', score: 4 }], [{ joint: 'shoulder', score: 2 }]];
  const CAP: Record<TrainingLevel, number> = { beginner: 15, intermediate: 20, advanced: 25, expert: 25 };

  /** 길이 · 단계 · 기구 · 아픈 곳 · 주 · 날을 다 돌린다 */
  function* everyCircuit(): Generator<{ session: CircuitSession; level: TrainingLevel; length: CircuitLength; gym: string; pain: PainReport[] }> {
    for (const level of LEVELS) {
      for (const length of CIRCUIT_LENGTHS) {
        for (const [gym, equipmentIds] of Object.entries(GYMS)) {
          for (const pain of PAINS) {
            for (const week of [0, 4]) {
              for (let seed = 0; seed < 3; seed += 1) {
                const format = FORMATS[(seed + week) % FORMATS.length];
                // 오늘 운동 대신 — 하체 날 · 가슴 날(근력 파트 · 본 운동 앞자리가 오늘 부위로 바뀐다)도 같은 약속을 지킨다
                const session = seed === 2
                  ? swapCircuit({ level, date: DATE, length, equipmentIds, pain, weekIndex: week, seed, focusMuscles: week === 0 ? ['quads', 'glutes'] : ['chest', 'triceps', 'frontDelt'] })
                  : buildCircuit({ level, date: DATE, length, equipmentIds, pain, weekIndex: week, seed, format, longChipper: seed === 1 });
                yield { session, level, length, gym, pain };
              }
            }
          }
        }
      }
    }
  }

  it('길이는 30 · 45 · 60분 중 하나 — 모르면 45분, 오늘 운동 시간은 가장 가까운 것으로', () => {
    assert.deepEqual([...CIRCUIT_LENGTHS], [30, 45, 60]);
    assert.equal(circuitLengthOf(undefined), 45);
    assert.equal(circuitLengthOf(null), 45);
    assert.equal(circuitLengthOf(20), 30);
    assert.equal(circuitLengthOf(30), 30);
    assert.equal(circuitLengthOf(40), 45);
    assert.equal(circuitLengthOf(50), 45);
    assert.equal(circuitLengthOf(55), 60);
    assert.equal(circuitLengthOf(90), 60);
  });

  it('계획한 전체 분이 고른 길이 ±5분 안이고 넘지 않는다 — 블록을 다 합쳐서', () => {
    for (const { session, level, length, gym, pain } of everyCircuit()) {
      const label = `${level} ${length}분 ${gym} ${JSON.stringify(pain)}: ${session.totalMinutes}분`;
      assert.ok(session.totalMinutes <= length && session.totalMinutes >= length - 5, label);
      const sum = session.warmupMinutes + (session.strength?.minutes ?? 0) + (session.practice?.minutes ?? 0) + session.main.minutes + (session.extra?.minutes ?? 0) + session.cooldownMinutes;
      assert.equal(session.totalMinutes, sum, label);
      assert.equal(session.length, length);
    }
  });

  it('본 운동은 길이를 골라도 단계 상한 안이다(초보 15 · 중급 20 · 고급 25분) — 긴 목록만 25~35분', () => {
    for (const { session, level, length } of everyCircuit()) {
      if (session.longChipper) {
        assert.ok(session.main.minutes >= 25 && session.main.minutes <= 35, `${level} ${length}: ${session.main.minutes}`);
        assert.equal(session.main.shape, 'chipper');
        continue;
      }
      assert.ok(session.main.minutes <= CAP[level], `${level} ${length}: ${session.main.minutes}`);
      assert.ok(session.main.minutes >= MAIN_MINUTES[level][0], `${level} ${length}: ${session.main.minutes}`);
    }
  });

  it('근력 파트는 45 · 60분에 있고 30분에는 없다 — 45분 12~15분, 60분 15~20분', () => {
    for (const { session, level, length, gym } of everyCircuit()) {
      const label = `${level} ${length} ${gym}`;
      if (length === 30) { assert.equal(session.strength, null, label); continue; }
      assert.ok(session.strength, label);
      const strength = session.strength!;
      const [low, high] = length === 45 ? [12, 15] : [15, 20];
      assert.ok(strength.minutes >= low && strength.minutes <= high, `${label}: ${strength.minutes}`);
      assert.ok(strength.lifts.length >= 2, label);
      for (const lift of strength.lifts) {
        assert.ok(lift.sets >= 2 && lift.sets <= 5, `${label} ${lift.name} ${lift.sets}`);
        assert.ok(lift.repRange.min >= 5 && lift.repRange.max <= 10 && lift.repRange.min <= lift.repRange.max, label);
      }
      // 번갈아 — 한 동작의 세트가 연달아 오지 않는다
      for (let i = 1; i < strength.order.length; i += 1) assert.notEqual(strength.order[i]![0], strength.order[i - 1]![0], label);
      assert.equal(strength.order.length, strength.lifts.reduce((sum, lift) => sum + lift.sets, 0));
    }
  });

  it('근력 파트는 기구 · 아픈 곳 · 단계를 지킨다', () => {
    for (const { session, level, gym, pain } of everyCircuit()) {
      for (const lift of session.strength?.lifts ?? []) {
        const exercise = exerciseById(lift.exerciseId)!;
        assert.ok(exercise, lift.exerciseId);
        assert.ok(!['barbell', 'smith'].includes(exercise.equipment), lift.exerciseId);
        assert.equal(screenExercise(exercise, pain).action, 'allow', `${lift.exerciseId} ${JSON.stringify(pain)}`);
        if (gym === 'mat') assert.ok(['bodyweight', 'band'].includes(exercise.equipment), `mat: ${lift.exerciseId}`);
        if (gym === 'home') assert.ok(!['machine', 'cable'].includes(exercise.equipment), `home: ${lift.exerciseId}`);
        if (level === 'beginner') {
          assert.ok(!['bulgarian-split-squat', 'walking-lunge', 'dumbbell-romanian-deadlift', 'standing-dumbbell-press'].includes(lift.exerciseId), lift.exerciseId);
          assert.equal(lift.targetRir, 3);
        }
      }
    }
  });

  it('근력 파트 자리는 한 주 안에서 돈다 — 서킷 세 번이면 하체 셋 · 상체 셋을 다 한다', () => {
    const plan = circuitWeekPlan({ daysPerWeek: 4, level: 'intermediate', weekIndex: 1, style: 'circuit', length: 60 });
    const days = plan.days.filter((day) => day.kind === 'circuit');
    assert.equal(days.length, 3);
    assert.ok(days.every((day) => day.length === 60));
    const patterns = new Set<string>();
    for (const day of days) {
      const session = buildCircuit({ level: 'intermediate', date: DATE, length: 60, equipmentIds: GYMS.full, strengthTurn: day.strengthTurn, seed: 3, format: day.format, shape: day.shape, benchmark: day.benchmark });
      for (const lift of session.strength!.lifts) patterns.add(lift.pattern);
    }
    assert.ok(patterns.size >= 5, [...patterns].join());
    for (const pattern of ['squat', 'hinge', 'lunge']) assert.ok(patterns.has(pattern), pattern);
  });

  it('유산소 동작은 등록한 기구가 있을 때만 — 줄넘기 줄도 기구 목록을 주면 없다고 본다', () => {
    let rowSeen = false;
    for (const { session, gym } of everyCircuit()) {
      const equipment = GYMS[gym] ?? COMMON_EQUIPMENT_IDS;
      for (const cardio of cardioMoves(session)) {
        if (cardio.equipmentId) assert.ok(equipment.includes(cardio.equipmentId), `${gym}: ${cardio.id}`);
        if (cardio.needsRope) assert.equal(GYMS[gym], undefined, `${gym}: 줄넘기`);
        if (cardio.id === 'row') rowSeen = true;
      }
    }
    assert.ok(rowSeen, '로잉머신이 있는 곳에서 로잉이 한 번도 안 나왔습니다');
    assert.deepEqual(circuitCardioOptions({ level: 'intermediate', equipmentIds: ['floor'] }).map((item) => item.id).filter((id) => ['row', 'bike', 'run', 'stair', 'rope'].includes(id)), []);
    assert.ok(circuitCardioOptions({ level: 'intermediate', equipmentIds: ['rowing-machine'] }).some((item) => item.id === 'row'));
    // 헬스장(유산소 기계가 하나라도 있음)에서는 맨몸 유산소(줄넘기 · 제자리 뛰기)를 넣지 않는다 — 기계로
    const unknown = circuitCardioOptions({ level: 'intermediate' }).map((item) => item.id);
    assert.ok(!unknown.some((id) => ['rope', 'rope-step', 'high-knees', 'march', 'run-in-place'].includes(id)), '헬스장인데 맨몸 유산소: ' + unknown.join());
    assert.ok(unknown.includes('run') && unknown.includes('bike'), unknown.join());
    // 기계가 하나도 없으면(집) 맨몸 유산소
    const home = circuitCardioOptions({ level: 'intermediate', equipmentIds: ['dumbbell', 'flat-bench'] }).map((item) => item.id);
    assert.ok(home.includes('high-knees') || home.includes('run-in-place'), '집인데 맨몸 유산소가 없습니다: ' + home.join());
    // 로잉머신이 없는 헬스장 — 로잉은 안 나오고 러닝머신 · 계단으로
    const noRow = circuitCardioOptions({ level: 'beginner', equipmentIds: ['treadmill', 'stair-climber', 'dumbbell'] }).map((item) => item.id);
    assert.deepEqual(noRow.sort(), ['stair', 'walk-incline'], noRow.join());
  });

  it('초보 · 아픈 날에는 뛰는 유산소가 없다 — 초보는 줄넘기 흉내 · 제자리 걷기, 아픈 날은 흉내도 뺀다', () => {
    // 헬스장 초보 — 뛰지 않는 기계(경사 걷기 · 계단 · 자전거 · 로잉)
    const beginner = circuitCardioOptions({ level: 'beginner', equipmentIds: GYMS.full }).map((item) => item.id);
    assert.ok(beginner.includes('walk-incline') && beginner.includes('bike'), beginner.join());
    assert.ok(!beginner.some((id) => ['rope', 'run', 'high-knees', 'run-in-place', 'rope-step', 'march'].includes(id)), beginner.join());
    // 집 초보 — 줄넘기 흉내 · 제자리 걷기
    const homeBeginner = circuitCardioOptions({ level: 'beginner', equipmentIds: ['dumbbell'] }).map((item) => item.id);
    assert.ok(homeBeginner.includes('rope-step') && homeBeginner.includes('march'), homeBeginner.join());
    const sore = circuitCardioOptions({ level: 'advanced', equipmentIds: GYMS.full, pain: [{ joint: 'knee', score: 3 }] }).map((item) => item.id);
    assert.ok(!sore.some((id) => ['rope', 'rope-step', 'run', 'high-knees', 'run-in-place'].includes(id)), sore.join());
    assert.ok(!sore.includes('stair') && !sore.includes('walk-incline'), '무릎이 아픈 날 계단 · 경사 걷기: ' + sore.join());
    const shoulder = circuitCardioOptions({ level: 'advanced', equipmentIds: GYMS.full, pain: [{ joint: 'shoulder', score: 3 }] }).map((item) => item.id);
    assert.ok(shoulder.includes('stair'), '어깨가 아픈 날에는 계단은 됩니다: ' + shoulder.join());
    const soreHome = circuitCardioOptions({ level: 'advanced', equipmentIds: ['dumbbell'], pain: [{ joint: 'knee', score: 3 }] }).map((item) => item.id);
    assert.ok(!soreHome.includes('rope-step'), soreHome.join());
    const fresh = circuitCardioOptions({ level: 'advanced', equipmentIds: GYMS.full }).map((item) => item.id);
    assert.ok(fresh.includes('run') && !fresh.includes('high-knees') && !fresh.includes('march') && !fresh.includes('rope-step'), fresh.join());
    const freshHome = circuitCardioOptions({ level: 'advanced', equipmentIds: ['dumbbell'] }).map((item) => item.id);
    assert.ok(freshHome.includes('high-knees') && !freshHome.includes('march'), freshHome.join());
    for (const { session, level, pain } of everyCircuit()) {
      if (level !== 'beginner' && pain.length === 0) continue;
      for (const id of exerciseMoves(session)) assert.ok(!JUMP_MOVES.has(id), `${level}: ${id}`);
      for (const cardio of cardioMoves(session)) {
        assert.ok(!cardio.impact, `${level} ${JSON.stringify(pain)}: ${cardio.id}`);
        if (pain.length) assert.notEqual(cardio.id, 'rope-step');
      }
    }
  });

  it('긴 목록(25~35분)은 고급 60분에만 — 초보 · 중급 · 45분에는 없다', () => {
    for (const level of LEVELS) {
      for (const length of CIRCUIT_LENGTHS) {
        const session = buildCircuit({ level, date: DATE, length, equipmentIds: GYMS.full, longChipper: true, weekIndex: 5, seed: 1 });
        const expected = (level === 'advanced' || level === 'expert') && length === 60;
        assert.equal(session.longChipper, expected, `${level} ${length}`);
        if (expected) {
          assert.equal(session.extra, null, '긴 목록은 본 운동 + 두 번째 대신이다');
          assert.ok(session.strength, '근력 파트는 그대로');
          assert.ok(session.main.movements.length >= 6);
          assert.ok(isCircuitCardio(session.main.movements[0]!.scales.base.exerciseId), '유산소로 시작한다');
          assert.match(session.main.how, /꾸준한 빠르기/);
        }
      }
    }
    // 한 주 계획 — 8주 동안 고급 60분은 2주에 한 번, 다른 단계 · 길이는 한 번도 없다
    const count = (level: TrainingLevel, length: CircuitLength) => [0, 1, 2, 3, 4, 5, 6, 7]
      .flatMap((week) => circuitWeekPlan({ daysPerWeek: 4, level, weekIndex: week, style: 'circuit', length }).days)
      .filter((day) => day.longChipper).length;
    assert.equal(count('advanced', 60), 4);
    assert.equal(count('expert', 60), 4);
    assert.equal(count('advanced', 45), 0);
    assert.equal(count('intermediate', 60), 0);
    assert.equal(count('beginner', 60), 0);
  });

  it('60분의 두 번째 블록 — 두 번째 짧은 서킷이거나 꾸준한 유산소(기계가 있을 때만), 6~12분', () => {
    const kinds = new Set<string>();
    for (const { session, length, gym } of everyCircuit()) {
      if (length !== 60 || session.longChipper) continue;
      assert.ok(session.extra, `${gym}: 60분인데 두 번째 블록이 없습니다`);
      const extra = session.extra!;
      kinds.add(extra.kind!);
      assert.ok(extra.minutes >= 6 && extra.minutes <= 12, `${gym}: ${extra.minutes}`);
      assert.ok(extra.kind === 'piece' || extra.kind === 'cardio', String(extra.kind));
      if (extra.kind === 'cardio') {
        const cardio = circuitCardioById(extra.moves[0]!.exerciseId)!;
        assert.ok(cardio.equipmentId && !cardio.impact, cardio.id);
        assert.equal(extra.moves[0]!.unit, 'minutes');
      } else {
        assert.ok(extra.moves.some((move) => move.cardio), '두 번째 짧은 서킷에는 유산소가 하나 있다');
      }
    }
    assert.deepEqual([...kinds].sort(), ['cardio', 'piece']);
  });

  it('유산소 분량은 단계에 맞는 단위로 — 로잉 미터 · 자전거 칼로리 · 달리기 미터, 말은 "250미터" · "12칼로리"', () => {
    const row = CIRCUIT_CARDIO.find((item) => item.id === 'row')!;
    const bike = CIRCUIT_CARDIO.find((item) => item.id === 'bike')!;
    assert.equal(row.unit, 'meters');
    assert.equal(bike.unit, 'calories');
    assert.ok(row.amount.beginner < row.amount.intermediate && row.amount.intermediate < row.amount.advanced);
    assert.equal(circuitNextLine('gentle', { name: '로잉', amount: 250, unit: 'meters' }), '다음 동작입니다. 로잉 250미터.');
    assert.equal(circuitNextLine('gentle', { name: '자전거', amount: 12, unit: 'calories' }), '다음 동작입니다. 자전거 12칼로리.');
    assert.deepEqual(speechPieces(forSpeech('로잉 250미터.')), ['로잉', '이백오십', '미터']);
    assert.deepEqual(speechPieces(forSpeech('자전거 12칼로리.')), ['자전거', '십이', '칼로리']);
    // 시간 안에 최대한(고급) — 화면에는 "250m", 기계 화면을 보라는 덧붙임
    for (let seed = 0; seed < 40; seed += 1) {
      const session = buildCircuit({ level: 'advanced', date: DATE, length: 30, equipmentIds: ['floor', 'dumbbells', 'rowing-machine'], format: 'amrap', seed, weekIndex: 4 });
      const move = session.main.movements.map((item) => item.scales.base).find((item) => item.cardio === 'row');
      if (!move) continue;
      assert.equal(move.display, '250m');
      assert.match(move.note ?? '', /기계 화면의 거리/);
      return;
    }
    assert.fail('로잉이 한 번도 안 나왔습니다');
  });

  it('유산소는 피로 · 한 주 유산소 분에 넣고, 근육 키우는 세트로는 세지 않는다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, length: 60, equipmentIds: GYMS.full, seed: 1, weekIndex: 4 });
    assert.equal(session.extra?.kind, 'cardio');
    const steady = session.cardioLogs.find((log) => log.zone === 'steady');
    assert.ok(steady && steady.minutes === session.extra!.minutes, JSON.stringify(session.cardioLogs));
    assert.ok(session.cardioMinutes >= session.extra!.minutes);
    assert.ok(session.fatigueLoad > session.main.minutes * 0.4, '두 번째 블록도 피로에 더한다');
    // 맨몸 유산소(제자리 걷기 등)는 기계 유산소 분에 넣지 않는다
    const mat = buildCircuit({ level: 'beginner', date: DATE, length: 60, equipmentIds: ['floor'], seed: 1, weekIndex: 4 });
    assert.deepEqual(mat.cardioLogs, []);
    assert.equal(session.notes[0], '근육 키우는 세트 수에는 들어가지 않고 피로에만 더합니다. 한 주 약속에는 운동한 날로 셉니다.');
  });

  it('기본 서킷은 길이와 상관없이 같은 구성이다 — 유산소 기계를 넣지 않아 지난번과 견줄 수 있다', () => {
    for (const level of LEVELS) {
      for (const number of [1, 2, 3] as const) {
        const signatures = new Set(CIRCUIT_LENGTHS.map((length) =>
          buildCircuit({ level, date: DATE, length, benchmark: number, equipmentIds: GYMS.full, seed: length, weekIndex: 4 }).signature));
        assert.equal(signatures.size, 1, `${level} ${number}`);
        const session = buildCircuit({ level, date: DATE, length: 60, benchmark: number, equipmentIds: GYMS.full, weekIndex: 4 });
        assert.equal(cardioMoves({ ...session, extra: null, strength: null }).length, 0, `${level} ${number}`);
      }
    }
  });

  it('결과 · 기록에 길이와 블록(근력 세트 · 본 운동 · 두 번째)이 남는다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, length: 60, equipmentIds: GYMS.full, format: 'amrap', seed: 1, weekIndex: 4 });
    const lift = session.strength!.lifts[0]!;
    const strength = [{ exerciseId: lift.exerciseId, name: lift.name, sets: [{ weightKg: 16, reps: 8 }, { weightKg: 16, reps: 8 }, { weightKg: 16, reps: 7 }] }];
    const result = recordCircuit(session, { rounds: 6, extraReps: 3 }, {}, 'r60', { strength, extraDone: true, practiceDone: true });
    assert.equal(result.length, 60);
    assert.equal(result.totalMinutes, session.totalMinutes);
    assert.equal(result.strength![0]!.sets.length, 3);
    assert.equal(result.extra!.done, true);
    assert.ok(isCircuitResult(result));
    assert.equal(strengthLogText(strength[0]!), `${lift.name} 16kg × 8 · 8 · 7회`);
    assert.equal(strengthLogText({ exerciseId: 'push-up', name: '푸시업', sets: [{ weightKg: 0, reps: 10 }] }), '푸시업 맨몸 × 10회');
    const lines = circuitBlockLines(result);
    // 동작 연습은 근력 파트와 본 운동 사이 — 했는지만 남는다
    assert.deepEqual(lines.map((line) => line.label), ['근력 파트', '동작 연습', '본 운동', session.extra!.title]);
    assert.equal(lines[1]!.text, `${session.practice!.minutes}분 · 끝까지`);
    assert.match(lines[2]!.text, /6바퀴 \+ 3회/);
    assert.match(lines[3]!.text, /끝까지/);
    // 근력 파트만 하고 그만뒀다 — 운동한 날이지만 견주는 기록에서는 빠진다
    const only = recordCircuit(session, {}, {}, 'only', { strength, strengthOnly: true });
    assert.equal(circuitResultText(only), '근력 파트만 · 3세트');
    assert.equal(compareCircuit(only, [result]).text, '');
    assert.equal(compareCircuit(recordCircuit(session, { rounds: 7 }, {}, 'next'), [only]).previous, undefined);
    // 예전 기록(길이 없음)은 본 운동 한 줄
    const old = recordCircuit(buildCircuit({ level: 'intermediate', date: DATE, format: 'amrap', minutes: 30 }), { rounds: 5 }, {}, 'old');
    assert.equal(old.length, undefined);
    assert.deepEqual(circuitBlockLines(old).map((line) => line.label), ['본 운동']);
  });

  it('설명 한 줄 — "크로스핏"은 괄호 안의 견줌으로만, 이름으로 쓰지 않는다', () => {
    assert.match(CIRCUIT_EXPLAIN_KO, /^시계를 보며 근력 · 유산소 동작을 이어서 하는 운동입니다 \(크로스핏 수업과 비슷한 방식\)$/);
    for (const session of [buildCircuit({ level: 'advanced', date: DATE, length: 60, longChipper: true, seed: 1 }), buildCircuit({ level: 'beginner', date: DATE, length: 30 })]) {
      assert.doesNotMatch(session.name + session.main.title + session.main.how + (session.extra?.title ?? '') + (session.strength?.how ?? ''), /크로스핏/);
    }
  });

  it('유산소 동작의 3D 시연은 있는 것만 쓴다 — 없으면 비우고, 썸네일은 기구 그림', () => {
    const ids = stretchMotionIds();
    for (const item of CIRCUIT_CARDIO) {
      if (item.motion) assert.ok(ids.includes(item.motion) || cardioMotionIds().includes(item.motion), `${item.id}: ${item.motion}`);
      if (item.thumb) assert.ok(existsSync(new URL(`../../../prototype/thumbs/eq/${item.thumb}.webp`, import.meta.url)), `${item.id}: ${item.thumb}`);
    }
    assert.ok(CIRCUIT_CARDIO.filter((item) => item.equipmentId).every((item) => item.motion), '기계 유산소는 모두 시연이 있다');
  });

  it('새 말 — 빡센 코치만 반말, 나머지는 존댓말', () => {
    const move = { name: '자전거', amount: 10, unit: 'minutes' as const };
    assert.doesNotMatch(circuitStrengthIntroLine('tough', { name: '푸시업', amount: 8, unit: 'reps' }) + circuitCardioIntroLine('tough', move), /(니다|요|죠)[.!?]/);
    for (const style of ['energetic', 'gentle', 'fun'] as const) {
      assert.match(circuitStrengthIntroLine(style, { name: '푸시업', amount: 8, unit: 'reps' }), /(니다|요)[.!?]/);
      assert.match(circuitCardioIntroLine(style, move), /(니다|요)[.!?]/);
    }
    assert.equal(circuitCardioIntroLine('gentle', move), '유산소입니다. 자전거 10분. 대화가 될 만큼 편하게 이어 가세요.');
    assert.equal(circuitStrengthIntroLine('gentle', { name: '고블릿 스쿼트', amount: 8, unit: 'reps' }), '근력 파트입니다. 쉬면서 정확하게 드세요. 첫 동작입니다. 고블릿 스쿼트 8회.');
  });
});

describe('서킷 — 동작 연습 · 속도', () => {
  const GYMS: Record<string, readonly string[] | undefined> = {
    common: COMMON_EQUIPMENT_IDS,
    full: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'stair-climber', 'foam-roller', 'kettlebells'],
    mat: ['floor'],
    home: ['floor', 'dumbbells', 'adjustable-bench'],
    unknown: undefined,
  };
  const PAINS: PainReport[][] = [[], [{ joint: 'knee', score: 4 }]];
  const STYLES = ['tough', 'energetic', 'gentle', 'fun'] as const;
  const POLITE_END = /(니다|요|죠)[.!?]/;

  function* sessions(): Generator<{ session: CircuitSession; level: TrainingLevel; length: CircuitLength; label: string }> {
    for (const level of LEVELS) {
      for (const length of CIRCUIT_LENGTHS) {
        for (const [gym, equipmentIds] of Object.entries(GYMS)) {
          for (const pain of PAINS) {
            for (let seed = 0; seed < 4; seed += 1) {
              const format = FORMATS[seed % FORMATS.length];
              const benchmark = seed === 3 ? (((length / 15) % 3) + 1) as 1 | 2 | 3 : null;
              const session = buildCircuit({ level, date: DATE, length, equipmentIds, pain, weekIndex: 4, seed, format, benchmark, longChipper: seed === 1 });
              yield { session, level, length, label: `${level} ${length}분 ${gym} ${JSON.stringify(pain)} ${seed}` };
            }
          }
        }
      }
    }
  }

  it('동작 연습은 길이를 고른 서킷마다 있고, 길이에 따라 30분 2 · 45분 3 · 60분 4분쯤이다(동작 하나에 1분까지)', () => {
    const byLength = new Map<number, number[]>();
    for (const { session, length, label } of sessions()) {
      const practice = session.practice;
      assert.ok(practice, `${label}: 동작 연습이 없다`);
      assert.equal(practice.title, '동작 연습');
      assert.ok(practice.steps.length >= 1, label);
      assert.ok(practice.minutes >= 1 && practice.minutes <= ({ 30: 2, 45: 3, 60: 4 } as const)[length], `${label}: ${practice.minutes}분`);
      assert.ok(practice.minutes <= Math.max(2, practice.steps.length), `${label}: 동작 ${practice.steps.length}개에 ${practice.minutes}분`);
      for (const step of practice.steps) assert.ok(step.seconds >= 20 && step.seconds <= 60, `${label}: ${step.seconds}초`);
      const list = byLength.get(length) ?? [];
      list.push(practice.minutes);
      byLength.set(length, list);
    }
    const mean = (length: number) => { const list = byLength.get(length)!; return list.reduce((a, b) => a + b, 0) / list.length; };
    assert.ok(mean(30) < mean(45) && mean(45) < mean(60), `평균 ${mean(30)} · ${mean(45)} · ${mean(60)}`);
    // 동작이 넷 이상이면 꼭 맞는 길이
    for (const length of CIRCUIT_LENGTHS) {
      const session = buildCircuit({ level: 'intermediate', date: DATE, length, equipmentIds: GYMS.full, format: 'amrap', seed: 2, weekIndex: 4 });
      if (session.main.movements.length >= 4) assert.equal(session.practice!.minutes, ({ 30: 2, 45: 3, 60: 4 } as const)[length], `${length}분`);
    }
    // 20분 밑(길이를 고르지 않은 아주 짧은 서킷)에는 없다
    assert.equal(buildCircuit({ level: 'advanced', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap', minutes: 12 }).practice, null);
  });

  it('동작 연습을 넣어도 전체는 고른 길이 ±5분 안이고, 본 운동은 단계 상한 안이다 — 늘리지 않는다', () => {
    const CAP: Record<TrainingLevel, number> = { beginner: 15, intermediate: 20, advanced: 25, expert: 25 };
    for (const { session, level, length, label } of sessions()) {
      // 기본 서킷은 본 운동 길이가 정해져 있어 30분 초보는 원래도 짧았다(22분) — 넘지 않는지만 본다
      assert.ok(session.totalMinutes <= length && (session.benchmark || session.totalMinutes >= length - 5), `${label}: ${session.totalMinutes}분`);
      const sum = session.warmupMinutes + (session.strength?.minutes ?? 0) + (session.practice?.minutes ?? 0) + session.main.minutes + (session.extra?.minutes ?? 0) + session.cooldownMinutes;
      assert.equal(session.totalMinutes, sum, label);
      if (session.longChipper) assert.ok(session.main.minutes >= 25 && session.main.minutes <= 35, label);
      else if (!session.benchmark) assert.ok(session.main.minutes <= CAP[level] && session.main.minutes >= MAIN_MINUTES[level][0], `${label}: ${session.main.minutes}`);
    }
  });

  it('연습은 오늘 그 동작 그대로 — 무게는 절반쯤 · 3~5회, 맨몸은 천천히, 유산소 기계는 그 기계로 15~20초', () => {
    let loadedSteps = 0;
    for (const { session, level, label } of sessions()) {
      const practice = session.practice!;
      for (const step of practice.steps) {
        const item = session.main.movements.find((movement) => movement.scales.base.exerciseId === step.key);
        assert.ok(item, `${label}: ${step.key}`);
        const move = step.move;
        if (move.cardio) {
          assert.equal(move.unit, 'seconds', label);
          assert.ok(move.amount >= 15 && move.amount <= 20, `${label}: ${move.display}`);
          // 본 운동의 그 유산소 그대로 — 다른 기계 · 쉬운 동작으로 바꾸지 않는다
          assert.equal(move.cardio, item.scales.base.cardio, label);
          assert.equal(step.loadShare, undefined, label);
          continue;
        }
        // 케틀벨 스윙이면 케틀벨 스윙 — 쉬운 동작으로 바꾸지 않는다(뛰는 · 어려운 동작은 초보 · 아픈 날에 원래 안 나온다)
        assert.equal(move.exerciseId, item.scales.base.exerciseId, `${label}: ${move.name}은 본 운동 동작이 아니다(${item.scales.base.name})`);
        const exercise = exerciseById(move.exerciseId)!;
        const loaded = move.unit === 'reps' && exercise.equipment !== 'bodyweight' && exercise.equipment !== 'band';
        if (move.unit === 'seconds') assert.ok(move.amount >= 10 && move.amount <= 15, `${label}: ${move.display}`);
        else assert.ok(move.amount >= 3 && move.amount <= 5, `${label}: ${move.display}`);
        assert.match(move.note ?? '', move.unit === 'seconds' ? /편하게/ : loaded ? /가벼운 무게로/ : /천천히/, `${label}: ${move.name}`);
        if (loaded) {
          loadedSteps += 1;
          assert.equal(step.loadShare, PRACTICE_LOAD_SHARE, `${label}: ${move.name}`);
          assert.ok(step.workReps! >= 3, `${label}: ${move.name}`);
        } else assert.equal(step.loadShare, undefined, `${label}: ${move.name}`);
        // 자세 한 줄은 그 동작의 첫 자세 포인트
        assert.equal(step.cue, demoFor(exercise).cues[0], `${label}: ${move.name}`);
        void level;
      }
      const ids = practice.steps.map((step) => step.move.exerciseId);
      assert.equal(new Set(ids).size, ids.length, `${label}: ${ids}`);
    }
    assert.ok(loadedSteps > 0, '무게가 있는 연습이 한 번도 없다');
    assert.equal(PRACTICE_LOAD_SHARE, 0.5);
    // 케틀벨 스윙은 케틀벨 스윙으로 연습한다(쉽게 강도는 덤벨 힙 쓰러스트지만)
    const swing = [...sessions()].map(({ session }) => session.practice!.steps.find((step) => step.key === 'kettlebell-swing')).find(Boolean);
    assert.ok(swing, '케틀벨 스윙이 나오는 서킷이 없다');
    assert.equal(swing.move.exerciseId, 'kettlebell-swing');
    assert.match(swing.move.note!, /가벼운 무게로/);
  });

  it('동작 연습은 견주기 · 피로 · 세트에 들어가지 않는다 — 했는지 건너뛰었는지만 남는다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, length: 45, benchmark: 1, equipmentIds: GYMS.full, weekIndex: 4 });
    const without = { ...session, practice: null, totalMinutes: session.totalMinutes - session.practice!.minutes };
    assert.equal(session.signature, without.signature);
    const done = recordCircuit(session, { rounds: 6 }, {}, 'a', { practiceDone: true });
    const skipped = recordCircuit(session, { rounds: 6 }, {}, 'b', { practiceDone: false });
    assert.deepEqual(done.practice, { minutes: session.practice!.minutes, done: true });
    assert.deepEqual(skipped.practice, { minutes: session.practice!.minutes, done: false });
    assert.equal(done.fatigueLoad, skipped.fatigueLoad);
    assert.equal(done.strength, undefined);
    assert.equal(compareCircuit(done, [{ ...skipped, date: '2026-10-31' }]).trend, 'same');
    assert.match(circuitBlockLines(skipped).find((line) => line.label === '동작 연습')!.text, /건너뜀$/);
    // 피로는 본 운동 · 두 번째 블록만 — 연습을 빼도 같다
    assert.equal(buildCircuit({ level: 'intermediate', date: DATE, length: 45, benchmark: 1, equipmentIds: GYMS.full, weekIndex: 4 }).fatigueLoad, session.fatigueLoad);
  });

  it('속도 — 7분 이하 · 20초/10초는 처음부터 세게, 8~20분은 힘들지만 쉬지 않고, 20분 넘게 · 긴 목록 · 꾸준한 유산소는 꾸준히', () => {
    assert.equal(paceFor({ format: 'amrap', minutes: 7 }), 'sprint');
    assert.equal(paceFor({ format: 'forTime', minutes: 6 }), 'sprint');
    assert.equal(paceFor({ format: 'intervals', minutes: 12, workSeconds: 20, restSeconds: 10 }), 'sprint');
    assert.equal(paceFor({ format: 'intervals', minutes: 12, workSeconds: 40, restSeconds: 20 }), 'hard-steady');
    assert.equal(paceFor({ format: 'intervals', minutes: 10, workSeconds: 30, restSeconds: 30 }), 'hard-steady');
    for (const minutes of [8, 10, 12, 15, 18, 20]) {
      for (const format of ['amrap', 'emom', 'forTime'] as const) assert.equal(paceFor({ format, minutes }), 'hard-steady', `${format} ${minutes}`);
    }
    assert.equal(paceFor({ format: 'amrap', minutes: 21 }), 'steady');
    assert.equal(paceFor({ format: 'forTime', shape: 'chipper', minutes: 18 }), 'hard-steady');
    // 긴 목록(25~35분) · 60분의 꾸준한 유산소
    const chipper = buildCircuit({ level: 'advanced', date: DATE, length: 60, longChipper: true, seed: 1, equipmentIds: GYMS.full });
    assert.ok(chipper.longChipper);
    assert.equal(paceFor(chipper.main), 'steady');
    let steadyCardio = 0;
    for (let seed = 0; seed < 8; seed += 1) {
      const session = buildCircuit({ level: 'intermediate', date: DATE, length: 60, seed, equipmentIds: GYMS.full, weekIndex: 4 });
      if (session.extra?.kind !== 'cardio') continue;
      steadyCardio += 1;
      assert.equal(paceFor(session.extra), 'steady');
      assert.equal(paceFor({ format: 'amrap', minutes: session.extra.minutes, steady: true }), 'steady');
    }
    assert.ok(steadyCardio > 0, '꾸준한 유산소가 한 번도 나오지 않았다');
    // 고급의 20초/10초 하고 쉬기
    const tabata = buildCircuit({ level: 'advanced', date: DATE, length: 45, format: 'intervals', equipmentIds: GYMS.full, weekIndex: 4 });
    assert.equal(tabata.main.workSeconds, 20);
    assert.equal(paceFor(tabata.main), 'sprint');
    // 글 — 사장님이 정한 그대로
    assert.equal(PACE_TEXT_KO.sprint, '짧으니 처음부터 세게 — 끝까지 버팁니다');
    assert.equal(PACE_TEXT_KO['hard-steady'], '힘들지만 쉬지 않고 계속 갈 수 있는 속도로. 처음 2분에 너무 달리지 마세요');
    assert.equal(PACE_TEXT_KO.steady, '말은 힘들어도 숨이 넘어가지 않는 꾸준한 속도로');
  });

  it('초보는 힘든 두 갈래(처음부터 세게 · 힘들지만 쉬지 않고)에 안전 한 줄을 더 받는다 — 꾸준히에는 없다', () => {
    for (const pace of ['sprint', 'hard-steady'] as const) {
      assert.equal(paceText(pace, 'beginner'), `${PACE_TEXT_KO[pace]}. 자세가 무너지면 쉽게로 바꾸세요`);
      assert.equal(paceText(pace, 'intermediate'), PACE_TEXT_KO[pace]);
      for (const style of STYLES) {
        assert.ok(circuitPaceLine(style, pace, 'beginner').length > circuitPaceLine(style, pace, 'intermediate').length, `${style} ${pace}`);
        assert.match(circuitPaceLine(style, pace, 'beginner'), /쉽게로/);
        assert.doesNotMatch(circuitPaceLine(style, pace, 'advanced'), /쉽게로/);
      }
    }
    assert.equal(paceText('steady', 'beginner'), PACE_TEXT_KO.steady);
    for (const style of STYLES) assert.doesNotMatch(circuitPaceLine(style, 'steady', 'beginner'), /쉽게로/);
    assert.equal(PACE_SAFETY_KO, '자세가 무너지면 쉽게로 바꾸세요');
  });

  it('"속도 유지"는 힘들지만 쉬지 않고 갈 속도의 본 운동에만, 3분의 1쯤 — 겹치면 30초 안의 가장 가까운 빈자리, 없으면 뺀다', () => {
    let exact = 0;
    let moved = 0;
    for (const { session, label } of sessions()) {
      const main = session.main;
      const cues = circuitCues(main);
      const pace = cues.filter((cue) => cue.kind === 'pace');
      const others = cues.filter((cue) => cue.kind !== 'pace');
      if (paceFor(main) !== 'hard-steady') {
        assert.equal(pace.length, 0, `${label}: ${paceFor(main)}인데 속도 유지가 있다`);
        continue;
      }
      assert.ok(pace.length <= 1, label);
      const target = Math.round(circuitSeconds(main) / 3);
      const free = (at: number) => others.every((cue) => Math.abs(cue.at - at) > 10);
      if (pace.length === 0) {
        // 앞뒤 30초 어디에도 빈자리가 없을 때만 뺀다
        for (let at = target - 30; at <= target + 30; at += 1) assert.ok(!free(at), `${label}: ${at}초가 비었는데 속도 유지가 없다`);
        continue;
      }
      const at = pace[0]!.at;
      assert.ok(free(at), `${label}: 속도 유지(${at}초)가 다른 말과 10초 안에 겹친다`);
      assert.ok(Math.abs(at - target) <= 30, `${label}: ${at}초는 3분의 1(${target}초)에서 30초 넘게 떨어졌다`);
      // 가장 가까운 빈자리다 — 더 가까운 빈자리가 없다
      for (let shift = 0; shift < Math.abs(at - target); shift += 1) assert.ok(!free(target + shift) && !free(target - shift), `${label}: ${target}±${shift}초가 더 가깝다`);
      if (at === target) exact += 1; else moved += 1;
      // 두 번째 블록 · 몸통 마무리처럼 부르면(pace: false) 없다
      assert.deepEqual(circuitCues(main, { pace: false }), others, label);
    }
    assert.ok(exact > 0 && moved > 0, `제자리 ${exact} · 옮김 ${moved}`);
    // 시간 안에 최대한 12분 — 4:00 그대로(절반 6:00 · 1분 남음 11:00과 멀다)
    const amrap = { format: 'amrap', shape: 'rounds', minutes: 12, movements: [], title: '', how: '' } as const;
    assert.deepEqual(circuitCues({ ...amrap, movements: [] }).filter((cue) => cue.kind === 'pace').map((cue) => cue.at), [240]);
    // 1분마다 12분 — 4:00에는 "다음 동작"(3:57~3:59 삑)이 있어 가장 가까운 빈자리 4:11로 옮긴다
    assert.deepEqual(circuitCues({ ...amrap, format: 'emom', movements: [] }).filter((cue) => cue.kind === 'pace').map((cue) => cue.at), [251]);
  });

  it('새 말(동작 연습 · 속도) — 빡센 코치만 반말, 나머지는 존댓말, 짧게', () => {
    const first = { name: '케틀벨 스윙', amount: 4, unit: 'reps' as const };
    assert.equal(circuitPracticeIntroLine('gentle', first), '본 운동 전에 오늘 동작을 가볍게 한 번씩 해 봅니다. 첫 동작입니다. 케틀벨 스윙 4회.');
    assert.doesNotMatch(circuitPracticeIntroLine('tough', first) + circuitPaceKeepLine('tough'), POLITE_END);
    for (const pace of ['sprint', 'hard-steady', 'steady'] as const) {
      assert.doesNotMatch(circuitPaceLine('tough', pace, 'beginner'), POLITE_END);
      for (const style of ['energetic', 'gentle', 'fun'] as const) assert.match(circuitPaceLine(style, pace, 'intermediate'), POLITE_END, `${style} ${pace}`);
      // 시작 한마디로 시작한다 — 본 운동 시작의 "시작" 말을 대신한다
      for (const style of STYLES) assert.match(circuitPaceLine(style, pace, 'intermediate'), /^(가자, 시작!|시작해요!|시작하겠습니다\.|출발!) /);
    }
    for (const style of ['energetic', 'gentle', 'fun'] as const) {
      assert.match(circuitPracticeIntroLine(style, first), POLITE_END);
      assert.match(circuitPaceKeepLine(style), POLITE_END);
    }
    for (const style of STYLES) assert.ok(circuitPaceKeepLine(style).length <= 20, circuitPaceKeepLine(style));
  });

  it('동작 연습 · 속도 말도 전부 목소리 조각으로 덮인다', () => {
    for (const style of STYLES) {
      const corpus = new Set(speechCorpus(style));
      const lines: string[] = [circuitPaceKeepLine(style)];
      for (const { session, level } of sessions()) {
        const steps = session.practice?.steps ?? [];
        if (steps[0]) lines.push(circuitPracticeIntroLine(style, steps[0].move));
        for (const step of steps.slice(1)) lines.push(circuitNextLine(style, step.move));
        lines.push(circuitPaceLine(style, paceFor(session.main), level));
      }
      for (const line of new Set(lines)) {
        for (const piece of speechPieces(forSpeech(line), (sentence) => corpus.has(sentence))) assert.ok(corpus.has(piece), `${style}: ${piece} ← ${line}`);
      }
    }
  });
});

describe('서킷 — 오늘 운동 대신이면 오늘 부위가 주인공', () => {
  const GYMS: Record<string, readonly string[] | undefined> = {
    common: COMMON_EQUIPMENT_IDS,
    full: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'stair-climber', 'kettlebells'],
    mat: ['floor'],
    home: ['floor', 'dumbbells', 'adjustable-bench'],
    unknown: undefined,
  };
  const PAINS: PainReport[][] = [[], [{ joint: 'knee', score: 4 }], [{ joint: 'shoulder', score: 2 }]];
  /** 오늘 근력 운동이 부위마다 쓰려던 양(세트 × 기여도) — 실제 프로그램에서 뽑은 값 */
  const DAYS = {
    // 내 루틴의 가슴 날(벤치 · 인클라인 · 플라이 · 푸시업 · 푸시다운)
    chest: { focusMuscles: ['chest', 'triceps', 'frontDelt'], focusWeights: { chest: 12.1, triceps: 4.5, frontDelt: 4.1 } },
    // 주 4회 상체 A — 가슴이 먼저, 등이 둘째(팔 · 어깨 옆이 등보다 많아도)
    upper: {
      focusMuscles: ['chest', 'triceps', 'biceps', 'sideDelt', 'frontDelt', 'back'],
      focusWeights: { chest: 4.6, triceps: 4.5, biceps: 4.5, sideDelt: 4, frontDelt: 3.5, back: 3 },
    },
    // 미는 날 — 팔 뒤가 가장 많아도 가슴 · 어깨
    push: { focusMuscles: ['triceps', 'sideDelt', 'chest', 'frontDelt'], focusWeights: { triceps: 6.5, sideDelt: 5.5, chest: 5.4, frontDelt: 4.5 } },
    pull: { focusMuscles: ['back', 'biceps', 'rearDelt', 'sideDelt', 'abs'], focusWeights: { back: 6, biceps: 4.5, rearDelt: 4.5, sideDelt: 2, abs: 2 } },
    legs: { focusMuscles: ['quads', 'glutes', 'hamstrings', 'calves'], focusWeights: { quads: 5, glutes: 4.9, hamstrings: 4, calves: 4 } },
    quads: { focusMuscles: ['quads', 'glutes', 'abs'], focusWeights: { quads: 12, glutes: 6, abs: 2 } },
    glutes: { focusMuscles: ['glutes', 'hamstrings', 'quads'], focusWeights: { glutes: 14, hamstrings: 4.8, quads: 2.4 } },
  } as const;
  const CHEST_MUSCLES = ['chest', 'frontDelt', 'triceps'];
  const primary = (id: string) => {
    const exercise = exerciseById(id)!;
    return Object.entries(exercise.contribution).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]![0];
  };
  const baseIds = (session: CircuitSession) => session.main.movements.map((item) => item.scales.base.exerciseId);

  function* swaps(day: keyof typeof DAYS, extra: { avoidMuscles?: readonly MuscleGroup[] } = {}): Generator<{ session: CircuitSession; level: TrainingLevel; length: CircuitLength; gym: string; pain: PainReport[]; label: string }> {
    for (const level of LEVELS) {
      for (const length of CIRCUIT_LENGTHS) {
        for (const [gym, equipmentIds] of Object.entries(GYMS)) {
          for (const pain of PAINS) {
            for (let seed = 0; seed < 4; seed += 1) {
              const session = swapCircuit({
                level, date: DATE, length, equipmentIds, pain, weekIndex: 4, seed, turn: seed % 2,
                focusMuscles: [...DAYS[day].focusMuscles], focusWeights: DAYS[day].focusWeights, ...extra,
              });
              yield { session, level, length, gym, pain, label: `${day} ${level} ${length}분 ${gym} ${JSON.stringify(pain)} ${seed}` };
            }
          }
        }
      }
    }
  }

  it('오늘 부위 갈래 — 가슴 날은 가슴만, 상체 날은 가슴 · 등, 미는 날은 가슴 · 어깨, 하체 날은 하체', () => {
    assert.deepEqual(circuitFocusAreas(DAYS.chest), ['chest']);
    assert.deepEqual(circuitFocusAreas(DAYS.upper), ['chest', 'back']);
    assert.deepEqual(circuitFocusAreas(DAYS.push), ['chest', 'shoulders']);
    assert.deepEqual(circuitFocusAreas(DAYS.pull), ['back']);
    assert.deepEqual(circuitFocusAreas(DAYS.legs).sort(), ['hinge', 'quads']);
    assert.deepEqual(circuitFocusAreas(DAYS.quads), ['quads']);
    assert.deepEqual(circuitFocusAreas(DAYS.glutes), ['hinge']);
    // 양을 안 주면 차례로 어림한다 — 예전 앱 · 시험이 넘기던 모양
    assert.deepEqual(circuitFocusAreas({ focusMuscles: ['chest', 'back', 'frontDelt', 'triceps'] }), ['chest', 'back']);
    assert.deepEqual(circuitFocusAreas({ focusMuscles: ['chest', 'triceps', 'frontDelt'] }), ['chest']);
    // 부위를 모르거나 기본 서킷이면 없다
    assert.deepEqual(circuitFocusAreas({}), []);
    assert.deepEqual(circuitFocusAreas({ ...DAYS.chest, benchmark: 1 }), []);
    assert.equal(circuitFocusLabel(['chest']), '가슴 위주');
    assert.equal(circuitFocusLabel(['chest', 'back']), '가슴 · 등');
    assert.equal(circuitFocusLabel(['quads', 'hinge']), '하체 위주');
    assert.equal(circuitFocusLabel(['hinge']), '엉덩이 · 허벅지 뒤 위주');
  });

  it('가슴 날 — 근력 파트는 미는 동작뿐이고(한 곳만 하는 날이라 둘, 다른 각도), 카드에 "가슴 위주"', () => {
    for (const { session, level, length, gym, pain, label } of swaps('chest')) {
      assert.equal(session.focusLabel, '가슴 위주', label);
      assert.ok(session.focusNote && /^가슴은 근력 파트에서 제대로 하고/.test(session.focusNote) === Boolean(session.strength), `${label}: ${session.focusNote}`);
      if (length === 30) { assert.equal(session.strength, null, label); continue; }
      const lifts = session.strength!.lifts;
      assert.ok(lifts.length >= 2, label);
      // 아픈 곳 · 매트뿐인 집은 가슴 동작이 모자랄 수 있다 — 그때만 다른 곳으로 채운다
      if (pain.length || gym === 'mat') continue;
      const pushes = lifts.filter((lift) => lift.pattern === 'push');
      assert.ok(pushes.length >= 2, `${label}: ${lifts.map((lift) => lift.exerciseId)}`);
      assert.ok(pushes.every((lift) => primary(lift.exerciseId) === 'chest'), `${label}: ${pushes.map((lift) => lift.exerciseId)}`);
      // 초보 60분의 셋째는 맞서지 않는 곳(당기기) — 나머지는 전부 밀기
      if (!(level === 'beginner' && length === 60)) assert.equal(pushes.length, lifts.length, `${label}: ${lifts.map((lift) => lift.exerciseId)}`);
      // 다른 각도 · 다른 동작 — 같은 동작을 무게만 바꾼 둘(푸시업 + 무릎 푸시업)은 아니다
      const [a, b] = pushes;
      assert.ok(!(/push-up/.test(a!.exerciseId) && /push-up/.test(b!.exerciseId)), `${label}: ${a!.exerciseId} ${b!.exerciseId}`);
      // 기울인 덤벨 프레스는 초보에게 어깨 부담이 커 중급부터
      if ((gym === 'common' || gym === 'full') && level !== 'beginner') {
        assert.ok(pushes.some((lift) => /incline/.test(lift.exerciseId)), `${label}: 기울인 프레스가 없습니다 ${pushes.map((lift) => lift.exerciseId)}`);
      }
    }
  });

  it('가슴 날 본 운동 — 가슴 동작 1~2개(한 바퀴에 둘까지, 붙어 있지 않게), 숨차기 · 몸통이 하나 이상, 가슴 동작으로 시작', () => {
    for (const { session, pain, gym, label } of swaps('chest')) {
      const ids = baseIds(session);
      const chest = ids.map((id, at) => ({ id, at })).filter(({ id }) => !isCircuitCardio(id) && CHEST_MUSCLES.includes(primary(id)));
      assert.ok(chest.length <= 2, `${label}: ${ids}`);
      if (!pain.length && gym !== 'mat') {
        assert.ok(chest.length >= 1, `${label}: ${ids}`);
        assert.equal(chest[0]!.at, 0, `${label}: 가슴 동작으로 시작하지 않습니다 ${ids}`);
      }
      if (chest.length === 2) assert.ok(chest[1]!.at - chest[0]!.at >= 2, `${label}: 가슴 동작이 붙어 있습니다 ${ids}`);
      if (ids.length >= 3) assert.ok(session.main.movements.some((item) => item.slot === 'engine' || item.slot === 'core'), `${label}: ${ids}`);
      // 가슴 날에 위로 밀기(어깨 앞 · 팔 뒤)를 또 얹지 않는다
      assert.ok(!session.main.movements.some((item) => item.slot === 'press'), `${label}: ${session.main.movements.map((item) => item.slot)}`);
      // 다른 부위는 가볍게 — "가볍게"가 붙고, 가슴을 세게 쓰지 않는다
      for (const item of session.main.movements.filter((move) => move.scales.base.note?.includes(LIGHT_NOTE_KO))) {
        assert.ok(!CHEST_MUSCLES.some((muscle) => (exerciseById(item.scales.base.exerciseId)!.contribution[muscle as MuscleGroup] ?? 0) >= 0.5), `${label}: ${item.scales.base.exerciseId}`);
      }
    }
  });

  it('동작 연습은 본 운동 동작을 쓴다 — 오늘 부위가 있어도', () => {
    for (const { session, label } of swaps('chest')) {
      const main = new Set(session.main.movements.map((item) => item.scales.base.exerciseId));
      for (const step of session.practice?.steps ?? []) assert.ok(main.has(step.key), `${label}: ${step.key}`);
    }
  });

  it('등 날은 당기기, 하체 날은 무릎 굽히기 · 엉덩이 접기 · 한 발씩 — 근력 파트도 본 운동 첫 동작도', () => {
    for (const day of ['pull', 'legs'] as const) {
      const patterns = day === 'pull' ? ['pull'] : ['squat', 'hinge', 'lunge'];
      const slots = day === 'pull' ? ['pull'] : ['squat', 'hinge', 'lunge'];
      for (const { session, level, length, gym, pain, label } of swaps(day)) {
        // 그 부위 동작이 하나라도 있으면 카드에 오늘 부위, 하나도 없으면(매트뿐인 집의 등 날 30분) 말하지 않는다
        const own = [...(session.strength?.lifts.map((lift) => lift.pattern) ?? []), ...session.main.movements.map((item) => item.slot)]
          .filter((slot) => patterns.includes(slot));
        // 하체 날 30분처럼 앞자리가 하나뿐이면 실제로 한 갈래만 말한다(엉덩이 · 허벅지 뒤 위주)
        const labels = day === 'pull' ? ['등 위주'] : ['하체 위주', '허벅지 앞 위주', '엉덩이 · 허벅지 뒤 위주'];
        if (own.length) assert.ok(labels.includes(session.focusLabel ?? ''), `${label}: ${session.focusLabel} ${own}`);
        else assert.equal(session.focusLabel, undefined, label);
        // 집 · 매트는 당기기 기구가 없을 수 있고, 아픈 날은 동작이 빠진다 — 그때는 다른 곳으로 채운다
        if (pain.length || gym === 'mat' || gym === 'home') continue;
        assert.ok(slots.includes(session.main.movements[0]!.slot), `${label}: ${session.main.movements.map((item) => item.slot)}`);
        if (length === 30) continue;
        const lifts = session.strength!.lifts;
        const ownLifts = lifts.filter((lift) => patterns.includes(lift.pattern));
        assert.ok(ownLifts.length >= 2, `${label}: ${lifts.map((lift) => `${lift.exerciseId}:${lift.pattern}`)}`);
        if (!(level === 'beginner' && length === 60)) assert.equal(ownLifts.length, lifts.length, `${label}: ${lifts.map((lift) => lift.exerciseId)}`);
        // 하체 날(허벅지 앞 · 엉덩이 둘 다)은 무릎 굽히기 하나 · 엉덩이 접기 하나
        if (day === 'legs') {
          assert.ok(lifts.some((lift) => lift.pattern === 'hinge') && lifts.some((lift) => lift.pattern === 'squat' || lift.pattern === 'lunge'), `${label}: ${lifts.map((lift) => lift.pattern)}`);
          // 하체 날의 가벼운 자리는 상체 — 다리를 또 쓰지 않는다
          for (const item of session.main.movements.filter((move) => move.scales.base.note?.includes(LIGHT_NOTE_KO))) assert.ok(['push', 'pull', 'press'].includes(item.slot), `${label}: ${item.slot}`);
        }
      }
    }
  });

  it('한 곳만 하는 날은 그 부위 근력 동작 둘 — 허벅지 앞은 스쿼트 + 런지, 엉덩이는 접기 + 들기, 등은 로우 + 위에서 당기기', () => {
    const want: Record<string, readonly [string, string]> = { quads: ['squat', 'lunge'], glutes: ['hinge', 'hinge'], pull: ['pull', 'pull'], chest: ['push', 'push'] };
    for (const [day, patterns] of Object.entries(want)) {
      for (const level of ['intermediate', 'advanced'] as const) {
        for (const length of [45, 60] as const) {
          const session = swapCircuit({ level, date: DATE, length, equipmentIds: GYMS.full, weekIndex: 4, seed: 1, ...DAYS[day as keyof typeof DAYS] });
          const lifts = session.strength!.lifts;
          assert.deepEqual(lifts.map((lift) => lift.pattern), [...patterns], `${day} ${level} ${length}: ${lifts.map((lift) => lift.exerciseId)}`);
          assert.notEqual(lifts[0]!.exerciseId, lifts[1]!.exerciseId);
        }
      }
    }
    const back = swapCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: GYMS.full, weekIndex: 4, seed: 1, ...DAYS.pull }).strength!.lifts;
    assert.ok(back.some((lift) => /pulldown|pull-up/.test(lift.exerciseId)) && back.some((lift) => /row/.test(lift.exerciseId)), back.map((lift) => lift.exerciseId).join());
    const glute = swapCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: GYMS.full, weekIndex: 4, seed: 1, ...DAYS.glutes }).strength!.lifts;
    assert.ok(glute.some((lift) => /hip-thrust|glute-bridge/.test(lift.exerciseId)) && glute.some((lift) => /deadlift|pull-through|back-extension/.test(lift.exerciseId)), glute.map((lift) => lift.exerciseId).join());
  });

  it('두 곳을 하는 날은 갈래마다 하나 — 상체 날 근력 파트는 밀기 하나 · 당기기 하나, 카드에 "가슴 · 등"', () => {
    for (const level of ['intermediate', 'advanced', 'expert'] as const) {
      for (const length of [45, 60] as const) {
        for (let seed = 0; seed < 4; seed += 1) {
          const session = swapCircuit({ level, date: DATE, length, equipmentIds: GYMS.common, weekIndex: 4, seed, ...DAYS.upper });
          assert.equal(session.focusLabel, '가슴 · 등');
          assert.deepEqual(session.strength!.lifts.map((lift) => lift.pattern), ['push', 'pull'], `${level} ${length} ${seed}`);
          const ids = baseIds(session);
          assert.equal(session.main.movements[0]!.slot, 'push', ids.join());
        }
      }
    }
  });

  it('기구 · 아픈 곳 · 단계는 그대로 — 근력 파트도 본 운동도, 그리고 전체 길이 약속', () => {
    for (const day of ['chest', 'upper', 'push', 'pull', 'legs', 'glutes'] as const) {
      for (const { session, level, length, gym, pain, label } of swaps(day)) {
        assert.ok(session.totalMinutes <= length && session.totalMinutes >= length - 5, `${label}: ${session.totalMinutes}`);
        for (const id of exerciseMoves(session)) {
          const exercise = exerciseById(id)!;
          assert.ok(!['barbell', 'smith'].includes(exercise.equipment) && !HEAVY_PULLS.has(id), `${label}: ${id}`);
          assert.equal(screenExercise(exercise, pain).action, 'allow', `${label}: ${id}`);
          if (gym === 'mat') assert.ok(['bodyweight', 'band'].includes(exercise.equipment), `${label}: ${id}`);
          if (gym === 'home') assert.ok(!['machine', 'cable'].includes(exercise.equipment), `${label}: ${id}`);
          if (level === 'beginner' || pain.length) assert.ok(!JUMP_MOVES.has(id), `${label}: ${id}`);
        }
        for (const lift of session.strength?.lifts ?? []) {
          if (level === 'beginner') assert.ok(!['bulgarian-split-squat', 'walking-lunge', 'dumbbell-romanian-deadlift', 'standing-dumbbell-press', 'pull-up', 'pike-push-up'].includes(lift.exerciseId), `${label}: ${lift.exerciseId}`);
        }
        // 한 바퀴에 같은 부위(주로 쓰는 근육)는 둘까지
        const counts = new Map<string, number>();
        for (const id of baseIds(session).filter((item) => !isCircuitCardio(item))) counts.set(primary(id), (counts.get(primary(id)) ?? 0) + 1);
        assert.ok([...counts.values()].every((count) => count <= 2), `${label}: ${baseIds(session)}`);
      }
    }
  });

  it('다음 운동 날 부위는 가볍게도 쓰지 않는다 — 내일 하체면 가슴 날 서킷에 다리 동작이 없다(유산소 기계는 된다)', () => {
    const tomorrowLegs: MuscleGroup[] = ['quads', 'glutes', 'calves'];
    for (const { session, label } of swaps('chest', { avoidMuscles: tomorrowLegs })) {
      for (const id of baseIds(session).filter((item) => !isCircuitCardio(item))) {
        const exercise = exerciseById(id)!;
        assert.ok(!['quads', 'glutes'].some((muscle) => (exercise.contribution[muscle as MuscleGroup] ?? 0) >= 0.5), `${label}: ${id}`);
      }
      assert.match(session.focusNote ?? '', /다음 운동 날 쓸 허벅지 앞 · 엉덩이는 세게 쓰지 않습니다\./, label);
    }
    // 오늘 부위가 다음 날과 겹쳐도 오늘 부위가 먼저다 — 하체 날이 하체로 시작한다
    const legs = swapCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: GYMS.common, weekIndex: 4, seed: 0, ...DAYS.legs, avoidMuscles: tomorrowLegs });
    assert.ok(['squat', 'hinge', 'lunge'].includes(legs.main.movements[0]!.slot));
    assert.ok(legs.strength!.lifts.every((lift) => ['squat', 'hinge', 'lunge'].includes(lift.pattern)));
    assert.doesNotMatch(legs.focusNote ?? '', /다음 운동 날/);
  });

  it('서킷 날(계획) · 기본 서킷은 그대로 — 오늘 부위를 안 주면 다음 날 부위 · 양을 줘도 같은 구성, 카드 한 줄도 없다', () => {
    for (const level of LEVELS) {
      for (const length of CIRCUIT_LENGTHS) {
        for (let seed = 0; seed < 3; seed += 1) {
          const input = { level, date: DATE, length, equipmentIds: GYMS.full, weekIndex: 4, seed, strengthTurn: seed, focus: (['full', 'lower', 'upper'] as const)[seed] };
          const plain = buildCircuit(input);
          const noisy = buildCircuit({ ...input, avoidMuscles: ['quads', 'chest'], focusWeights: { chest: 9 } });
          assert.equal(noisy.signature, plain.signature);
          assert.deepEqual(noisy.strength?.lifts.map((lift) => lift.exerciseId), plain.strength?.lifts.map((lift) => lift.exerciseId));
          assert.equal(plain.focusLabel, undefined);
          assert.equal(plain.focusAreas, undefined);
          const bench = buildCircuit({ ...input, benchmark: 1, focusMuscles: ['chest'] });
          assert.equal(bench.focusLabel, undefined);
          assert.equal(bench.signature, buildCircuit({ ...input, benchmark: 1 }).signature);
        }
      }
    }
  });

  it('근력 파트 세트는 진짜 세트 — 한 주 볼륨에 들어가고 다음 무게를 정하는 데 쓴다(서킷 표시가 있어도)', () => {
    const session = swapCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: GYMS.common, weekIndex: 4, seed: 0, ...DAYS.chest });
    const lift = session.strength!.lifts[0]!;
    const exercise = exerciseById(lift.exerciseId)!;
    const sets: SetLog[] = Array.from({ length: lift.sets }, () => ({ exerciseId: lift.exerciseId, weightKg: 20, reps: lift.repRange.max, rir: lift.targetRir, circuit: true }));
    const index = new Map(EXERCISES.map((item) => [item.id, item]));
    const volume = aggregateVolume([{ date: DATE, sets } as SessionLog], index);
    assert.ok(volume.chest.effectiveSets >= lift.sets * 0.9, JSON.stringify(volume.chest));
    const next = prescribeLoad(exercise, sets, { repRange: lift.repRange, targetRir: lift.targetRir });
    assert.ok(next.weightKg !== null && next.weightKg > 20, JSON.stringify(next));
  });

  it('오늘 부위 서킷의 말도 전부 목소리 조각으로 덮인다 — 새 말이 없다', () => {
    for (const style of ['tough', 'energetic', 'gentle', 'fun'] as const) {
      const corpus = new Set(speechCorpus(style));
      const lines = new Set<string>();
      for (const day of ['chest', 'upper', 'push', 'pull', 'legs', 'glutes'] as const) {
        for (const level of LEVELS) {
          for (const length of [45, 60] as const) {
            for (const [gym, equipmentIds] of Object.entries(GYMS)) {
              for (let seed = 0; seed < 2; seed += 1) {
                const session = swapCircuit({ level, date: DATE, length, equipmentIds, weekIndex: 4, seed, ...DAYS[day], avoidMuscles: gym === 'home' ? ['quads', 'glutes'] : undefined });
                const lifts = session.strength?.lifts ?? [];
                if (lifts[0]) lines.add(circuitStrengthIntroLine(style, { name: lifts[0].name, amount: lifts[0].repRange.max, unit: 'reps' }));
                for (const [at, set] of session.strength?.order ?? []) lines.add(restAnnounceLine(style, { seconds: session.strength!.restSeconds, nextSet: set + 1, nextName: lifts[at]!.name }));
                for (const item of session.main.movements) for (const scale of CIRCUIT_SCALES) lines.add(circuitNextLine(style, item.scales[scale]));
              }
            }
          }
        }
      }
      for (const line of lines) {
        for (const piece of speechPieces(forSpeech(line), (sentence) => corpus.has(sentence))) assert.ok(corpus.has(piece), `${style}: ${piece} ← ${line}`);
      }
    }
  });
});
