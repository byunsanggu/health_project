import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CIRCUIT_CARDIO,
  CIRCUIT_EXPLAIN_KO,
  CIRCUIT_LENGTHS,
  circuitLengthsFor,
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
  type CircuitResult,
  type CircuitIntensity,
  CIRCUIT_INTENSITY_LABELS_KO,
  INTENSITY_LINES_KO,
  PACE_HARD_TEXT_KO,
  SPRINT_TITLE_KO,
  circuitBeatSignal,
  circuitFormatsFor,
  circuitHardGate,
  circuitIntensity,
  circuitIntensityLevel,
  circuitIntensityLine,
  circuitKitItems,
  circuitKitText,
  circuitResultTags,
  circuitSprintIntroLine,
  circuitSwapOption,
  circuitWithSwap,
  circuitZone,
  circuitGear,
  circuitGearName,
  circuitMoveGear,
  circuitRefit,
  defaultScaleFor,
  inCircuitZone,
  intervalTiming,
  kitPairs,
  withCircuitIntensity,
} from '../circuit.ts';
import { COMMON_EQUIPMENT_IDS, requirementsMet } from '../equipment.ts';
import { presetEquipment } from '../gymPresets.ts';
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
          const sum = session.warmupMinutes + (session.strength?.minutes ?? 0) + (session.practice?.minutes ?? 0) + session.main.minutes + (session.finisher?.minutes ?? 0) + (session.extra?.minutes ?? 0) + (session.closer?.minutes ?? 0) + session.cooldownMinutes;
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
    assert.equal(circuitResultText(result), '7바퀴 + 12개');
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
    assert.match(comparison.text, /지난번 6바퀴 \+ 4개 → 오늘 7바퀴 \+ 12개/);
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
    assert.equal(circuitResultText(stoppedAmrap), '3바퀴 + 4개 · 7분에서 멈춤');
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
    assert.equal(circuitResultText(fast), '12분 34초');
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
      // 75분은 중급부터(초보가 75분을 고르면 60분이다)
      for (const length of circuitLengthsFor(level)) {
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

  it('길이는 30 · 45 · 60 · 75분 중 하나(75분은 중급부터) — 모르면 45분, 오늘 운동 시간은 가장 가까운 것으로', () => {
    // 75분이 생겼다(중급부터) — 초보는 고를 수 없고, 70분 넘게 적어도 60분이다
    assert.deepEqual([...CIRCUIT_LENGTHS], [30, 45, 60, 75]);
    assert.deepEqual(circuitLengthsFor('beginner'), [30, 45, 60]);
    assert.deepEqual(circuitLengthsFor('intermediate'), [30, 45, 60, 75]);
    assert.equal(circuitLengthOf(75), 75);
    assert.equal(circuitLengthOf(90, 'beginner'), 60);
    assert.equal(circuitLengthOf(75, 'beginner'), 60);
    assert.equal(buildCircuit({ level: 'beginner', date: DATE, length: 75 }).length, 60);
    assert.equal(circuitLengthOf(undefined), 45);
    assert.equal(circuitLengthOf(null), 45);
    assert.equal(circuitLengthOf(20), 30);
    assert.equal(circuitLengthOf(30), 30);
    assert.equal(circuitLengthOf(40), 45);
    assert.equal(circuitLengthOf(50), 45);
    assert.equal(circuitLengthOf(55), 60);
    assert.equal(circuitLengthOf(67), 60);
    assert.equal(circuitLengthOf(90), 75);
  });

  it('계획한 전체 분이 고른 길이 ±5분 안이고 넘지 않는다 — 블록을 다 합쳐서', () => {
    for (const { session, level, length, gym, pain } of everyCircuit()) {
      const label = `${level} ${length}분 ${gym} ${JSON.stringify(pain)}: ${session.totalMinutes}분`;
      assert.ok(session.totalMinutes <= length && session.totalMinutes >= length - 5, label);
      const sum = session.warmupMinutes + (session.strength?.minutes ?? 0) + (session.practice?.minutes ?? 0) + session.main.minutes + (session.finisher?.minutes ?? 0) + (session.extra?.minutes ?? 0) + (session.closer?.minutes ?? 0) + session.cooldownMinutes;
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
      // 집(한 방)이면 로잉머신이 본 운동에 들어간다 — 헬스장(한자리)이면 본 운동 밖(몸 풀기 · 두 번째 블록 · 시작과 끝)이다
      const session = buildCircuit({ level: 'advanced', date: DATE, length: 30, equipmentIds: ['floor', 'dumbbells', 'rowing-machine'], format: 'amrap', seed, weekIndex: 4, home: true });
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
    assert.match(lines[2]!.text, /6바퀴 \+ 3개/);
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
    assert.match(CIRCUIT_EXPLAIN_KO, /^시계를 보며 근력 · 유산소 동작을 이어서 하는 운동입니다\.$/);
    assert.doesNotMatch(CIRCUIT_EXPLAIN_KO, /크로스핏/);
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
      for (const length of circuitLengthsFor(level)) {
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
      assert.ok(practice.minutes >= 1 && practice.minutes <= ({ 30: 2, 45: 3, 60: 4, 75: 4 } as const)[length], `${label}: ${practice.minutes}분`);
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
      if (session.main.movements.length >= 4) assert.equal(session.practice!.minutes, ({ 30: 2, 45: 3, 60: 4, 75: 4 } as const)[length], `${length}분`);
    }
    // 20분 밑(길이를 고르지 않은 아주 짧은 서킷)에는 없다
    assert.equal(buildCircuit({ level: 'advanced', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap', minutes: 12 }).practice, null);
  });

  it('동작 연습을 넣어도 전체는 고른 길이 ±5분 안이고, 본 운동은 단계 상한 안이다 — 늘리지 않는다', () => {
    const CAP: Record<TrainingLevel, number> = { beginner: 15, intermediate: 20, advanced: 25, expert: 25 };
    for (const { session, level, length, label } of sessions()) {
      // 기본 서킷은 본 운동 길이가 정해져 있어 30분 초보는 원래도 짧았다(22분) — 넘지 않는지만 본다
      assert.ok(session.totalMinutes <= length && (session.benchmark || session.totalMinutes >= length - 5), `${label}: ${session.totalMinutes}분`);
      const sum = session.warmupMinutes + (session.strength?.minutes ?? 0) + (session.practice?.minutes ?? 0) + session.main.minutes + (session.finisher?.minutes ?? 0) + (session.extra?.minutes ?? 0) + (session.closer?.minutes ?? 0) + session.cooldownMinutes;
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
      for (const length of circuitLengthsFor(level)) {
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
      // 75분도 세 동작이라 셋째는 맞서지 않는 곳
      if (!(level === 'beginner' && length === 60) && length !== 75) assert.equal(pushes.length, lifts.length, `${label}: ${lifts.map((lift) => lift.exerciseId)}`);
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
        if (!(level === 'beginner' && length === 60) && length !== 75) assert.equal(ownLifts.length, lifts.length, `${label}: ${lifts.map((lift) => lift.exerciseId)}`);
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


describe('서킷 — 사람마다 강도 단계', () => {
  const START = '2026-11-02';
  const base = buildCircuit({ level: 'intermediate', date: START, length: 45, format: 'emom', seed: 3, weekIndex: 4 });
  const dayAfter = (days: number) => new Date(Date.parse(START + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  /** 하루 한 서킷 — 끝까지 했고, 답(없으면 안 고름) · 덧붙일 것 */
  const day = (at: number, intensity?: CircuitIntensity, extra: Partial<CircuitResult> = {}): CircuitResult => {
    const result = recordCircuit({ ...base, date: dayAfter(at) }, { completed: true }, {}, `r${at}`);
    return { ...(intensity ? withCircuitIntensity(result, intensity) : result), ...extra };
  };
  const level = (list: CircuitResult[], who: TrainingLevel = 'intermediate', today = dayAfter(60)) => circuitIntensityLevel(list, { level: who, startedOn: START, today });

  it('답마다 — 쉬웠어요 +1, 적당했어요는 그대로(세 번 이어지면 +1), 힘들었어요 그대로, 너무 힘들었어요 -1, 안 고르면 그대로', () => {
    assert.equal(level([]), 0);
    assert.equal(level([day(0, 'easy')]), 1);
    assert.equal(level([day(0, 'easy'), day(2, 'easy')]), 2);
    assert.equal(level([day(0, 'right'), day(2, 'right')]), 0);
    assert.equal(level([day(0, 'right'), day(2, 'right'), day(4, 'right')]), 1);
    // 오른 뒤에는 그 단계에서 다시 세 번
    assert.equal(level([day(0, 'right'), day(2, 'right'), day(4, 'right'), day(6, 'right'), day(8, 'right')]), 1);
    assert.equal(level([0, 2, 4, 6, 8, 10].map((at) => day(at, 'right'))), 2);
    // 힘들었어요는 그대로지만 적당했어요가 이어진 것을 끊는다
    assert.equal(level([day(0, 'right'), day(2, 'right'), day(4, 'hard'), day(6, 'right')]), 0);
    assert.equal(level([day(0, 'hard'), day(2, 'hard')]), 0);
    // 안 고른 날은 그대로 — 이어진 것을 끊지도 않는다
    assert.equal(level([day(0, 'right'), day(2), day(4, 'right'), day(6, 'right')]), 1);
    assert.equal(level([day(0), day(2), day(4)]), 0);
    assert.equal(level([day(0, 'tooHard')]), -1);
    assert.equal(level([day(0, 'tooHard'), day(2, 'tooHard'), day(4, 'tooHard')]), -2, '-2 밑으로는 안 내려간다');
    assert.equal(level([day(0, 'easy'), day(2, 'tooHard')]), 0);
    assert.equal(level([0, 2, 4, 6, 8].map((at) => day(at, 'easy'))), 3, '+3까지');
    // 카드 한 줄 — 마지막 기록이 단계를 바꿨을 때만, 그 기록이 오늘보다 앞일 때만
    const up = circuitIntensity([day(0, 'easy')], { level: 'intermediate', startedOn: START, today: dayAfter(2) });
    assert.equal(circuitIntensityLine(up, dayAfter(2)), INTENSITY_LINES_KO.easy);
    assert.equal(INTENSITY_LINES_KO.easy, '지난번 쉬웠다고 하셔서 오늘은 조금 더 세게 짰습니다');
    assert.equal(circuitIntensityLine(up, dayAfter(0)), null, '오늘 한 서킷이 바꾼 것은 다음 서킷 이야기');
    const down = circuitIntensity([day(0, 'tooHard')], { level: 'intermediate', startedOn: START, today: dayAfter(2) });
    assert.match(circuitIntensityLine(down, dayAfter(2))!, /조금 가볍게 짰습니다$/);
    assert.equal(circuitIntensityLine(circuitIntensity([day(0, 'easy'), day(2, 'right')], { level: 'intermediate', startedOn: START }), dayAfter(4)), null);
    assert.deepEqual(Object.values(CIRCUIT_INTENSITY_LABELS_KO), ['쉬웠어요', '적당했어요', '힘들었어요', '너무 힘들었어요']);
  });

  it('초보는 처음 4주 동안 +1까지(그 뒤 +2), 중급부터 +3', () => {
    const easy = [0, 2, 4, 6].map((at) => day(at, 'easy'));
    assert.equal(level(easy, 'beginner', dayAfter(7)), 1);
    assert.equal(level([...easy, day(30, 'easy')], 'beginner', dayAfter(31)), 2, '5주째의 쉬웠어요는 센다');
    assert.equal(level([...easy, day(30, 'easy'), day(32, 'easy'), day(34, 'easy')], 'beginner', dayAfter(35)), 2);
    assert.equal(level(easy, 'intermediate', dayAfter(7)), 3);
  });

  it('기록도 센다 — 같은 구성 바퀴가 훨씬 많다 · 제한 시간보다 훨씬 빨리 · 대부분 어렵게(한 번에 +1까지, 힘들었다는 답이 먼저)', () => {
    const amrap = buildCircuit({ level: 'intermediate', date: START, length: 45, format: 'amrap', seed: 2, weekIndex: 4 });
    const round = (at: number, rounds: number, intensity?: CircuitIntensity) => {
      const result = recordCircuit({ ...amrap, date: dayAfter(at) }, { rounds }, {}, `a${at}`);
      return intensity ? withCircuitIntensity(result, intensity) : result;
    };
    assert.equal(level([round(0, 5), round(7, 7)]), 1, '5 → 7바퀴(40% 넘게)');
    assert.equal(circuitIntensity([round(0, 5), round(7, 7)], { level: 'intermediate', startedOn: START }).changed?.reason, 'record');
    assert.equal(level([round(0, 5), round(7, 6)]), 0, '5 → 6바퀴(20%)는 "훨씬"이 아니다 — 25% 이상 · 1바퀴 이상');
    assert.equal(level([round(0, 4), round(7, 5)]), 1, '4 → 5바퀴(25%)');
    assert.equal(level([round(0, 5), round(7, 8, 'easy')]), 1, '쉬웠어요 + 기록이라도 한 번에 +1');
    assert.equal(level([round(0, 5), round(7, 8, 'hard')]), 0, '힘들었다는 답이 먼저');
    // 빨리 끝내기 — 제한 시간의 65% 안
    const forTime = buildCircuit({ level: 'intermediate', date: START, length: 45, format: 'forTime', seed: 1, weekIndex: 4 });
    const fast = recordCircuit(forTime, { seconds: Math.round(forTime.main.minutes * 60 * 0.5) }, {}, 'f1');
    const slow = recordCircuit(forTime, { seconds: Math.round(forTime.main.minutes * 60 * 0.9) }, {}, 'f2');
    assert.equal(circuitBeatSignal(fast, []), true);
    assert.equal(circuitBeatSignal(slow, []), false);
    assert.equal(circuitBeatSignal(recordCircuit(forTime, { capped: true }, {}, 'f3'), []), false);
    // 동작 대부분을 어렵게 — 처음 눌린 강도보다
    const keys = base.main.movements.map((item) => item.scales.base.exerciseId);
    const harder = Object.fromEntries(keys.map((key, at) => [key, at === 0 ? 'base' : 'hard'])) as Record<string, 'base' | 'hard'>;
    assert.equal(circuitBeatSignal(recordCircuit(base, { completed: true }, harder, 'h1'), []), true);
    const stepped = buildCircuit({ level: 'intermediate', date: START, length: 45, format: 'emom', seed: 3, weekIndex: 4, intensityStep: 2 });
    assert.equal(stepped.defaultScale, 'hard');
    assert.equal(circuitBeatSignal(recordCircuit(stepped, { completed: true }, {}, 'h2'), []), false, '처음부터 어렵게였으면 고른 것이 아니다');
  });

  it('아픈 날 · 중간에 그만둔 날은 올리지 않는다(너무 힘들었어요의 -1은 그대로)', () => {
    assert.equal(level([day(0, 'easy', { painDay: true })]), 0);
    assert.equal(level([day(0, 'easy', { completed: false, stoppedAtSecond: 300 })]), 0);
    assert.equal(level([day(0, 'easy', { strengthOnly: true })]), 0);
    assert.equal(level([day(0, 'tooHard', { painDay: true })]), -1);
    // 아픈 날의 적당했어요는 이어진 것을 끊는다
    assert.equal(level([day(0, 'right'), day(2, 'right', { painDay: true }), day(4, 'right')]), 0);
  });

  it('강도 되돌리기 — 그 전 기록은 세지 않는다', () => {
    const list = [day(0, 'easy'), day(2, 'easy')];
    assert.equal(circuitIntensityLevel(list, { level: 'intermediate', startedOn: START, reset: { date: dayAfter(2), ids: ['r2'] } }), 0);
    assert.equal(circuitIntensityLevel([...list, day(4, 'easy')], { level: 'intermediate', startedOn: START, reset: { date: dayAfter(2), ids: ['r2'] } }), 1);
  });

  it('단계마다 — 분량 10%씩 · 처음 눌린 강도 · 본 운동 1~2분 · 하고 쉬기 · 근력 파트 여유, 상한 · 안전 규칙은 그대로', () => {
    const CAP: Record<TrainingLevel, number> = { beginner: 15, intermediate: 20, advanced: 25, expert: 25 };
    for (const who of LEVELS) {
      for (const length of circuitLengthsFor(who)) {
        for (const format of FORMATS) {
          const zero = buildCircuit({ level: who, date: DATE, length, format, seed: 4, weekIndex: 6 });
          for (let step = -2; step <= 3; step += 1) {
            const session = buildCircuit({ level: who, date: DATE, length, format, seed: 4, weekIndex: 6, intensityStep: step });
            const label = `${who} ${length} ${format} ${step}`;
            assert.ok(session.totalMinutes <= length && session.totalMinutes >= length - 5, `${label}: ${session.totalMinutes}`);
            assert.ok(session.main.minutes <= CAP[who] && session.main.minutes >= MAIN_MINUTES[who][0], `${label}: ${session.main.minutes}`);
            if (step > 0) assert.ok(session.main.minutes >= zero.main.minutes && session.main.minutes <= zero.main.minutes + 2, `${label}: ${zero.main.minutes} → ${session.main.minutes}`);
            if (step < 0 && format !== 'emom') assert.ok(session.main.minutes <= zero.main.minutes, `${label}`);
            assert.equal(session.defaultScale ?? 'base', defaultScaleFor(step), label);
            // 분량 — 같은 동작끼리 단계마다 10%(반올림 · 1분마다 상한 안에서)
            if (format === 'amrap' || format === 'forTime') {
              let now = 0;
              let then = 0;
              for (const item of session.main.movements) {
                const before = zero.main.movements.find((other) => other.scales.base.exerciseId === item.scales.base.exerciseId);
                if (!before || item.scales.base.unit !== before.scales.base.unit || zero.main.shape !== session.main.shape || session.main.shape === 'ladder') continue;
                now += item.scales.base.amount;
                then += before.scales.base.amount;
              }
              if (then > 0) assert.ok(Math.abs(now / then - (1 + 0.1 * step)) <= 0.08, `${label}: ${then} → ${now}`);
            }
            for (const id of exerciseMoves(session)) {
              assert.ok(!['barbell', 'smith'].includes(exerciseById(id)!.equipment) && !HEAVY_PULLS.has(id), `${label}: ${id}`);
              if (who === 'beginner') assert.ok(!JUMP_MOVES.has(id), `${label}: ${id}`);
            }
            if (session.main.format === 'intervals' && who === 'beginner') assert.ok(!(session.main.workSeconds === 20 && session.main.restSeconds === 10), label);
            for (const lift of session.strength?.lifts ?? []) {
              const dose = zero.strength!.lifts[0]!.targetRir;
              assert.equal(lift.targetRir, step >= 2 ? Math.max(1, dose - 1) : dose, label);
              assert.ok(lift.targetRir >= 1, label);
            }
          }
        }
      }
    }
    // 하고 쉬기 — 단계가 오를수록 쉬기가 짧다. 초보는 20초/10초가 없다, 중급은 +2부터
    for (const who of LEVELS) {
      let rest = Infinity;
      for (let step = -2; step <= 3; step += 1) {
        const timing = intervalTiming(who, 6, step);
        assert.ok(timing.restSeconds <= rest, `${who} ${step}`);
        rest = timing.restSeconds;
        if (who === 'beginner') assert.ok(!(timing.workSeconds === 20 && timing.restSeconds === 10), `${who} ${step}`);
      }
    }
    assert.deepEqual(intervalTiming('intermediate', 6, 0), { workSeconds: 40, restSeconds: 20 });
    assert.deepEqual(intervalTiming('intermediate', 6, 2), { workSeconds: 20, restSeconds: 10 });
    assert.deepEqual(intervalTiming('beginner', 0, 1), { workSeconds: 35, restSeconds: 25 });
    // +2부터 짧고 센 하고 쉬기가 더 자주
    const count = (step: number) => circuitFormatsFor('intermediate', 4, step).filter((item) => item.format === 'intervals').length;
    assert.ok(count(2) > count(0));
    assert.equal(circuitFormatsFor('beginner', 4, 3).length, circuitFormatsFor('beginner', 4, 0).length);
    // 기본 서킷(4주마다 견주는 잣대)은 단계와 상관없이 같다
    for (const number of [1, 2, 3] as const) {
      assert.equal(buildCircuit({ level: 'intermediate', date: DATE, length: 45, benchmark: number, intensityStep: 3 }).signature,
        buildCircuit({ level: 'intermediate', date: DATE, length: 45, benchmark: number }).signature);
    }
  });

  it('근력 파트를 더 했으면(횟수 · 무게) 다음 무게가 오른다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, length: 45, seed: 0, weekIndex: 4 });
    const lift = session.strength!.lifts.find((item) => !exerciseById(item.exerciseId)!.unilateral && exerciseById(item.exerciseId)!.equipment === 'dumbbell') ?? session.strength!.lifts[0]!;
    const exercise = exerciseById(lift.exerciseId)!;
    const rule = { repRange: lift.repRange, targetRir: lift.targetRir };
    // 정한 대로(횟수 상단 · 여유 그대로) — 오른다
    const asPlanned = Array.from({ length: lift.sets }, () => ({ exerciseId: lift.exerciseId, weightKg: 16, reps: lift.repRange.max, rir: lift.targetRir, circuit: true }));
    const planned = prescribeLoad(exercise, asPlanned, rule);
    // 더 했다 — 횟수를 3개씩 더(남은 힘도 더)
    const moreReps = asPlanned.map((set) => ({ ...set, reps: set.reps + 3, rir: lift.targetRir + 2 }));
    const more = prescribeLoad(exercise, moreReps, rule);
    assert.ok(more.weightKg! > 16 && more.weightKg! >= planned.weightKg!, `${planned.weightKg} / ${more.weightKg}`);
    // 무게를 올려서 했다 — 다음은 그 무게부터
    const heavier = asPlanned.map((set) => ({ ...set, weightKg: 20 }));
    assert.ok(prescribeLoad(exercise, heavier, rule).weightKg! > 20);
  });
});

describe('서킷 — 빡세게', () => {
  const today = '2026-11-30';
  const past = (days: number) => new Date(Date.parse(today + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10);
  const session = buildCircuit({ level: 'intermediate', date: today, length: 45, format: 'emom', seed: 1, weekIndex: 4 });
  const done = (days: number, extra: Partial<CircuitResult> = {}): CircuitResult => ({ ...recordCircuit({ ...session, date: past(days) }, { completed: true }, {}, `d${days}`), ...extra });
  const six = [20, 18, 16, 12, 10, 8].map((days) => done(days));

  it('고를 수 있는가 — 중급부터, 초보는 서킷 6번 · 최근 2주 아픈 날 없이', () => {
    const gate = (level: TrainingLevel, history: CircuitResult[], painDays: string[] = []) =>
      circuitHardGate({ level, history, painDays, today, painToday: false, wanted: 'hard' });
    const fresh = gate('beginner', []);
    assert.equal(fresh.available, false);
    assert.equal(fresh.mode, 'base');
    assert.equal(fresh.why, '서킷을 6번 마치면 고를 수 있습니다 (지금 0번)');
    assert.equal(gate('beginner', six.slice(0, 5)).available, false);
    assert.equal(gate('beginner', [...six.slice(0, 5), done(4, { strengthOnly: true })]).available, false, '근력 파트만 한 날은 마친 서킷이 아니다');
    assert.equal(gate('beginner', six).available, true);
    assert.equal(gate('beginner', six).mode, 'hard');
    const sore = gate('beginner', six, [past(5)]);
    assert.equal(sore.available, false);
    assert.match(sore.why!, /2주 안에 아픈 날/);
    assert.equal(gate('beginner', six, [past(20)]).available, true, '2주보다 전의 아픈 날은 괜찮다');
    assert.equal(gate('intermediate', []).available, true);
    assert.equal(gate('intermediate', []).mode, 'hard');
    // 고르지 않았으면 기본
    assert.equal(circuitHardGate({ level: 'intermediate', history: [], painDays: [], today, painToday: false, wanted: 'base' }).mode, 'base');
  });

  it('지난번 너무 힘들었어요 · 오늘 아픈 날은 기본으로(까닭 한 줄), 7일에 3번까지', () => {
    const want = (history: CircuitResult[], painToday = false) => circuitHardGate({ level: 'advanced', history, painDays: [], today, painToday, wanted: 'hard' });
    const tired = want([done(2, { intensity: 'hard' }), done(1, { intensity: 'tooHard' })]);
    assert.equal(tired.mode, 'base');
    assert.equal(tired.note, '지난번 너무 힘드셨다고 하셔서 오늘은 기본으로 합니다');
    assert.equal(want([done(2, { intensity: 'tooHard' }), done(1, { intensity: 'right' })]).mode, 'hard', '그 다음이 괜찮았으면');
    const sore = want([], true);
    assert.equal(sore.mode, 'base');
    assert.equal(sore.note, '오늘 아픈 곳이 있어 기본으로 합니다');
    const three = [1, 3, 5].map((days) => done(days, { mode: 'hard' }));
    const full = want(three);
    assert.equal(full.mode, 'base');
    assert.equal(full.recent, 3);
    assert.match(full.note!, /최근 7일에 빡세게를 3번/);
    assert.equal(want([done(1, { mode: 'hard' }), done(3, { mode: 'hard' }), done(8, { mode: 'hard' })]).mode, 'hard', '8일 전 것은 세지 않는다');
  });

  it('빡세게 서킷 — 본 운동은 단계 상한까지, 60 · 75분은 4~6분 전력 마무리, 분량 20% · 처음은 어렵게 · 준비 5초', () => {
    const CAP: Record<TrainingLevel, number> = { beginner: 15, intermediate: 20, advanced: 25, expert: 25 };
    for (const level of LEVELS) {
      for (const length of circuitLengthsFor(level)) {
        for (const [gym, equipmentIds] of Object.entries({ common: COMMON_EQUIPMENT_IDS, mat: ['floor'], home: ['floor', 'dumbbells', 'adjustable-bench'] })) {
          for (const pain of [[], [{ joint: 'knee', score: 3 }]] as PainReport[][]) {
            const plain = buildCircuit({ level, date: DATE, length, equipmentIds, pain, format: 'amrap', seed: 2, weekIndex: 6 });
            const hard = buildCircuit({ level, date: DATE, length, equipmentIds, pain, format: 'amrap', seed: 2, weekIndex: 6, mode: 'hard' });
            const label = `${level} ${length} ${gym} ${pain.length}`;
            assert.equal(hard.mode, 'hard');
            assert.equal(hard.defaultScale, 'hard');
            assert.equal(hard.readySeconds, 5);
            assert.equal(plain.readySeconds, 10);
            assert.ok(hard.totalMinutes <= length && hard.totalMinutes >= length - 5, `${label}: ${hard.totalMinutes}`);
            assert.ok(hard.main.minutes >= plain.main.minutes && hard.main.minutes <= CAP[level], `${label}: ${plain.main.minutes} → ${hard.main.minutes}`);
            if (length >= 60) {
              assert.ok(hard.finisher, `${label}: 전력 마무리가 없다`);
              assert.equal(hard.finisher!.kind, 'sprint');
              assert.equal(hard.finisher!.title, SPRINT_TITLE_KO);
              assert.ok(hard.finisher!.minutes >= 4 && hard.finisher!.minutes <= 6, `${label}: ${hard.finisher!.minutes}`);
              const sprint = paceFor({ minutes: hard.finisher!.minutes, format: 'intervals', workSeconds: hard.finisher!.workSeconds, restSeconds: hard.finisher!.restSeconds });
              if (level === 'beginner') assert.notEqual(hard.finisher!.workSeconds, 20, '초보는 20초/10초가 없다');
              else assert.equal(sprint, 'sprint');
              for (const move of hard.finisher!.moves) {
                if (level === 'beginner' || pain.length) assert.ok(!JUMP_MOVES.has(move.exerciseId), `${label}: ${move.exerciseId}`);
                assert.notEqual(move.exerciseId, 'kettlebell-swing', '지친 채로 엉덩이 접기는 넣지 않는다');
              }
            } else {
              assert.equal(hard.finisher ?? null, null, label);
            }
            // 분량 — 같은 동작끼리 20%
            let now = 0;
            let then = 0;
            for (const item of hard.main.movements) {
              const before = plain.main.movements.find((other) => other.scales.base.exerciseId === item.scales.base.exerciseId);
              if (!before || before.scales.base.unit !== item.scales.base.unit) continue;
              now += item.scales.base.amount;
              then += before.scales.base.amount;
            }
            if (then > 0) assert.ok(Math.abs(now / then - 1.2) <= 0.08, `${label}: ${then} → ${now}`);
            for (const id of exerciseMoves(hard)) assert.ok(!['barbell', 'smith'].includes(exerciseById(id)!.equipment) && !HEAVY_PULLS.has(id), id);
          }
        }
      }
    }
    // 속도 한 줄 — 힘들지만 쉬지 않고 갈 속도가 세게 쪽으로, 처음부터 세게 · 꾸준히는 그대로
    assert.equal(paceText('hard-steady', 'intermediate', 'hard'), PACE_HARD_TEXT_KO);
    assert.equal(PACE_HARD_TEXT_KO, '숨이 차도 멈추지 않을 만큼 세게');
    assert.equal(paceText('sprint', 'intermediate', 'hard'), PACE_TEXT_KO.sprint);
    assert.equal(paceText('steady', 'intermediate', 'hard'), PACE_TEXT_KO.steady);
    assert.equal(circuitPaceLine('gentle', 'hard-steady', 'intermediate', 'hard'), '시작하겠습니다. 숨이 차도 멈추지 않을 만큼 세게 가세요.');
  });

  it('기록 — 빡세게 딱지 · 전력 마무리 줄, 기본 서킷은 같은 강도끼리만 견주고 다르면 그렇다고 말한다', () => {
    const hard = buildCircuit({ level: 'intermediate', date: DATE, length: 60, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap', seed: 1, weekIndex: 6, mode: 'hard' });
    const result = withCircuitIntensity(recordCircuit(hard, { rounds: 6 }, {}, 'h', { finisherDone: true }), 'easy');
    assert.equal(result.mode, 'hard');
    assert.equal(result.intensity, 'easy');
    assert.deepEqual(circuitResultTags(result), ['빡세게']);
    assert.deepEqual(circuitResultTags(recordCircuit(session, { completed: true }, {}, 'b')), []);
    assert.ok(isCircuitResult(result));
    const lines = circuitBlockLines(result);
    assert.ok(lines.findIndex((line) => line.label === SPRINT_TITLE_KO) === lines.findIndex((line) => line.label === '본 운동') + 1, lines.map((line) => line.label).join());
    assert.match(lines.find((line) => line.label === SPRINT_TITLE_KO)!.text, /끝까지/);
    // 기본 서킷 1 — 지난번 기본, 오늘 빡세게: 견주지 않고 한 줄
    const bench = (mode: 'base' | 'hard', date: string, rounds: number) =>
      recordCircuit(buildCircuit({ level: 'intermediate', date, length: 45, benchmark: 1, mode }), { rounds }, {}, `${mode}${date}`);
    const then = bench('base', '2026-10-05', 7);
    const now = bench('hard', '2026-11-02', 6);
    const compared = compareCircuit(now, [then]);
    assert.equal(compared.previous, undefined);
    assert.equal(compared.modeChanged, true);
    assert.equal(compared.text, '지난번 기본 서킷 1은 강도 기본으로 해서 오늘(빡세게)과 견주지 않습니다.');
    // 같은 강도끼리는 견준다 · 바꾼 동작이 있으면 덧말
    const again = bench('hard', '2026-11-30', 8);
    assert.equal(compareCircuit(again, [then, now]).trend, 'better');
    const swapped = compareCircuit({ ...again, swaps: [{ from: 'push-up', to: 'knee-push-up' }] }, [then, now]);
    assert.equal(swapped.swapped, true);
    assert.match(swapped.text, /다른 동작으로 바꾼 것이 있습니다/);
  });
});

describe('서킷 — 75분', () => {
  it('75분은 중급부터 — 몸 풀기 10 · 근력 파트 16~20 · 동작 연습 3~4 · 본 운동 20(단계 상한 안) · 두 번째 8~12 · 몸통 블록 · 스트레칭, 전체 ±5분', () => {
    for (const level of ['intermediate', 'advanced', 'expert'] as const) {
      for (const [gym, equipmentIds] of Object.entries({ common: COMMON_EQUIPMENT_IDS, full: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'kettlebells', 'foam-roller'], mat: ['floor'], unknown: undefined })) {
        for (const format of FORMATS) {
          for (let seed = 0; seed < 3; seed += 1) {
            const session = buildCircuit({ level, date: DATE, length: 75, equipmentIds, format, seed, weekIndex: 5 });
            const label = `${level} ${gym} ${format} ${seed}`;
            assert.equal(session.length, 75, label);
            assert.ok(session.totalMinutes <= 75 && session.totalMinutes >= 70, `${label}: ${session.totalMinutes}`);
            assert.ok(session.strength && session.strength.minutes >= 12 && session.strength.minutes <= 20, `${label}: ${session.strength?.minutes}`);
            assert.ok(session.practice && session.practice.minutes >= 2 && session.practice.minutes <= 4, label);
            assert.ok(session.main.minutes <= 20 && session.main.minutes >= 12, `${label}: ${session.main.minutes}`);
            assert.ok(session.extra && session.extra.minutes >= 8 && session.extra.minutes <= 12, `${label}: ${session.extra?.minutes}`);
            assert.ok(session.closer && session.closer.minutes >= 4 && session.closer.minutes <= 8 && session.closer.kind === 'core', `${label}: ${session.closer?.minutes}`);
            assert.equal(session.longChipper, false);
          }
        }
      }
    }
    // 초보는 75분이 없다 — 골라도 60분
    assert.equal(buildCircuit({ level: 'beginner', date: DATE, length: 75 }).length, 60);
    // 한 주 계획 · 바꾸기도 75분 — 서킷 위주 주에도 다른 날처럼 센다
    const plan = circuitWeekPlan({ daysPerWeek: 4, level: 'intermediate', weekIndex: 5, style: 'circuit', length: 75 });
    assert.ok(plan.days.filter((item) => item.kind === 'circuit').every((item) => item.length === 75));
    assert.equal(plan.circuitDays + plan.strengthDays, 4);
    assert.ok(circuitWeekPlan({ daysPerWeek: 4, level: 'beginner', weekIndex: 5, style: 'circuit', length: 75 }).days.filter((item) => item.kind === 'circuit').every((item) => item.length === 60));
    const swap = swapCircuit({ level: 'advanced', date: DATE, length: 75, equipmentIds: COMMON_EQUIPMENT_IDS, seed: 2, weekIndex: 5, focusMuscles: ['chest', 'triceps'] });
    assert.equal(swap.length, 75);
    assert.ok(swap.totalMinutes >= 70 && swap.totalMinutes <= 75);
    // 결과 · 기록에 몸통 블록 줄
    const result = recordCircuit(buildCircuit({ level: 'intermediate', date: DATE, length: 75, format: 'amrap', seed: 1 }), { rounds: 5 }, {}, 'x', { extraDone: true, closerDone: true });
    assert.equal(result.length, 75);
    assert.deepEqual(circuitBlockLines(result).slice(-2).map((line) => line.text.endsWith('끝까지')), [true, true]);
  });
});

describe('서킷 — 한자리(헬스장에서 걷지 않게)', () => {
  const GYMS = {
    common: COMMON_EQUIPMENT_IDS,
    full: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'stair-climber', 'kettlebells', 'resistance-bands'],
    cable: ['floor', 'cable-station', 'chest-press-machine', 'leg-press-machine', 'treadmill', 'lat-pulldown-machine'],
    unknown: undefined,
  } as const;

  it('헬스장 본 운동 — 근력 기계 0개, 동작이 전부 한 구역, 유산소 기계는 본 운동 밖(빨리 끝내기의 시작과 끝 · 긴 목록 첫 줄만)', () => {
    let bookends = 0;
    for (const [gym, equipmentIds] of Object.entries(GYMS)) {
      for (const level of LEVELS) {
        for (const length of circuitLengthsFor(level)) {
          for (const format of FORMATS) {
            for (let seed = 0; seed < 4; seed += 1) {
              for (const mode of ['base', 'hard'] as const) {
                const session = buildCircuit({ level, date: DATE, length, equipmentIds, format, seed, weekIndex: 6, mode, longChipper: seed === 3 });
                const zone = circuitZone({ equipmentIds })!;
                const label = `${gym} ${level} ${length} ${format} ${seed} ${mode}`;
                assert.ok(zone, label);
                assert.equal(session.zone, zone.kind);
                const rows = session.main.movements.slice(session.longChipper ? 1 : 0);
                for (const item of rows) {
                  for (const scale of CIRCUIT_SCALES) {
                    const id = item.scales[scale].exerciseId;
                    if (isCircuitCardio(id)) assert.ok(!circuitCardioById(id)!.equipmentId, `${label}: 유산소 기계 ${id}`);
                    else assert.notEqual(exerciseById(id)!.equipment, 'machine', `${label}: 근력 기계 ${id}`);
                    if (session.main.transitionSeconds === undefined) assert.ok(inCircuitZone(id, zone), `${label}: 한 구역 밖 ${id}`);
                  }
                }
                for (const move of session.finisher?.moves ?? []) assert.ok(inCircuitZone(move.exerciseId, zone), `${label}: ${move.exerciseId}`);
                if (session.main.bookend) {
                  bookends += 1;
                  assert.equal(session.main.format, 'forTime');
                  assert.ok(circuitCardioById(session.main.bookend.exerciseId)!.equipmentId, label);
                  assert.match(session.main.title, /^빨리 끝내기/);
                }
                // 두 번째 블록 — 기계가 있으면 꾸준한 유산소(한 번 걷고 그 자리에서)
                if (session.extra?.kind === 'piece') for (const move of session.extra.moves) assert.ok(!circuitCardioById(move.exerciseId)?.equipmentId, `${label}: ${move.exerciseId}`);
              }
            }
          }
        }
      }
    }
    assert.ok(bookends > 0, '빨리 끝내기의 시작과 끝이 한 번도 안 나왔다');
    // 시작과 끝 — 카드 분량은 한 번 분량의 두 배쯤(러닝머신 400m)
    const run = Array.from({ length: 12 }, (_, seed) => buildCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: ['floor', 'dumbbells', 'bench-flat', 'treadmill'], format: 'forTime', seed, weekIndex: 6 }))
      .find((session) => session.main.bookend)!;
    assert.equal(run.main.bookend!.display, '400m');
    assert.match(run.main.bookend!.note!, /시작과 끝에 한 번씩/);
    assert.ok(run.cardioLogs.some((log) => log.block === 'main'), '시작과 끝의 달리기도 한 주 유산소에 든다');
  });

  it('준비물 — 처음 눌린 강도의 덤벨 동작 · 벤치 · 매트, 무게가 많이 다르면 두 쌍', () => {
    for (let seed = 0; seed < 8; seed += 1) {
      const session = buildCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: COMMON_EQUIPMENT_IDS, format: 'amrap', seed, weekIndex: 6 });
      const kit = session.kit!;
      const scale = session.defaultScale ?? 'base';
      const moves = session.main.movements.map((item) => item.scales[scale]);
      const dumbbell = moves.filter((move) => !move.cardio && exerciseById(move.exerciseId)!.equipment === 'dumbbell');
      assert.deepEqual(kit.loads.map((load) => load.exerciseId).sort(), dumbbell.map((move) => move.exerciseId).sort(), `${seed}`);
      const needsBench = moves.some((move) => !move.cardio && /bench|row|hip-thrust|step-up|seated-dumbbell|bulgarian/.test(move.exerciseId) && ['one-arm-dumbbell-row', 'dumbbell-hip-thrust', 'step-up', 'seated-dumbbell-press', 'bulgarian-split-squat', 'dumbbell-bench-press', 'incline-dumbbell-press'].includes(move.exerciseId));
      assert.equal(kit.bench, needsBench, `${seed}: ${moves.map((move) => move.exerciseId)}`);
      assert.ok(session.setupSeconds! >= 30 && session.setupSeconds! <= 60);
    }
    const kit = { zone: 'dumbbell' as const, loads: [{ exerciseId: 'goblet-squat', reps: 12, tool: 'dumbbell' as const }], bench: true, cable: false, bands: false, abWheel: false };
    assert.equal(circuitKitText(kit, { dumbbell: [10] }), '준비물: 덤벨 한 쌍(10kg) · 벤치 1 · 매트 — 한곳에 모아 두고 시작하세요');
    assert.equal(circuitKitText(kit, { dumbbell: [8, 14] }), '준비물: 덤벨 두 쌍(8kg · 14kg) · 벤치 1 · 매트 — 한곳에 모아 두고 시작하세요');
    assert.equal(circuitKitText(kit), '준비물: 덤벨 한 쌍 · 벤치 1 · 매트 — 한곳에 모아 두고 시작하세요');
    assert.deepEqual(kitPairs([10, 12, 11]), [10]);
    assert.deepEqual(kitPairs([8, 16, 12]), [8, 16]);
    assert.deepEqual(circuitKitItems({ ...kit, loads: [], bench: false }), ['매트']);
    // 케이블 하나뿐인 헬스장 — 케이블 1 · 매트(근력 기계 · 러닝머신은 본 운동에 없다)
    const cable = buildCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: GYMS.cable, format: 'amrap', seed: 1, weekIndex: 6 });
    assert.equal(cable.zone, 'cable');
  });

  it('기구가 차 있어요 — 같은 자리의 한 구역 안 동작으로, 같은 배수로', () => {
    let swapped = 0;
    for (const level of LEVELS) {
      for (const format of FORMATS) {
        for (let seed = 0; seed < 4; seed += 1) {
          const input = { level, date: DATE, length: 45 as const, equipmentIds: GYMS.full, format, seed, weekIndex: 6 };
          const session = buildCircuit(input);
          const zone = circuitZone(input)!;
          for (const item of session.main.movements) {
            const key = item.scales.base.exerciseId;
            const other = circuitSwapOption(input, session, key);
            if (!other) continue;
            swapped += 1;
            assert.equal(other.slot, item.slot, `${key} → ${other.scales.base.exerciseId}`);
            assert.notEqual(other.scales.base.exerciseId, key);
            assert.ok(!session.main.movements.some((movement) => movement.scales.base.exerciseId === other.scales.base.exerciseId));
            for (const scale of CIRCUIT_SCALES) assert.ok(inCircuitZone(other.scales[scale].exerciseId, zone), other.scales[scale].exerciseId);
            // 하고 쉬기 — 바꾼 동작도 구간 안 개수("12개" · "20초 안에"), 시간으로 세는 동작만 "40초 동안"
            if (format === 'intervals') {
              const base = other.scales.base;
              if (base.unit === 'seconds') assert.equal(base.display, `${session.main.workSeconds}초 동안`);
              else {
                assert.equal(base.within, session.main.workSeconds);
                assert.equal(base.display, `${base.amount}개`);
                assert.match(base.note ?? '', new RegExp(`^${session.main.workSeconds}초 안에`));
              }
            }
            if (level === 'beginner') assert.ok(!JUMP_MOVES.has(other.scales.base.exerciseId));
            const next = circuitWithSwap(session, key, other);
            assert.equal(next.main.movements.length, session.main.movements.length);
            assert.equal(next.signature, session.signature);
          }
        }
      }
    }
    assert.ok(swapped > 20, `바꿀 수 있는 동작이 너무 적다: ${swapped}`);
  });

  it('근력 파트 — 헬스장이면 두 동작이 같은 자리(덤벨 + 벤치)로, 할 수 있을 때', () => {
    let same = 0;
    let total = 0;
    for (const level of LEVELS) {
      for (const length of [45, 60] as const) {
        for (let seed = 0; seed < 6; seed += 1) {
          const input = { level, date: DATE, length, equipmentIds: GYMS.common, seed, strengthTurn: seed, weekIndex: 6 };
          const session = buildCircuit(input);
          const zone = circuitZone(input)!;
          const lifts = session.strength!.lifts;
          total += 1;
          if (lifts.every((lift) => inCircuitZone(lift.exerciseId, zone))) same += 1;
        }
      }
    }
    assert.ok(same / total >= 0.8, `${same}/${total}`);
    // 초보 가슴 날 — 기계 둘(체스트 프레스 + 인클라인 머신)을 오가지 않는다
    const chest = swapCircuit({ level: 'beginner', date: DATE, length: 45, equipmentIds: [...COMMON_EQUIPMENT_IDS, 'incline-chest-press-machine'], seed: 0, weekIndex: 6, focusMuscles: ['chest', 'triceps'] });
    const machines = chest.strength!.lifts.filter((lift) => exerciseById(lift.exerciseId)!.equipment === 'machine');
    assert.ok(machines.length <= 1, chest.strength!.lifts.map((lift) => lift.exerciseId).join());
  });

  it('집 · 맨몸은 그대로 — 집은 한자리 규칙 없이(로잉머신이 본 운동에), 매트뿐이면 맨몸 동작 · 준비물은 매트', () => {
    assert.equal(circuitZone({ equipmentIds: ['floor', 'dumbbells', 'rowing-machine'], home: true }), null);
    let rowInMain = false;
    for (let seed = 0; seed < 30 && !rowInMain; seed += 1) {
      const home = buildCircuit({ level: 'advanced', date: DATE, length: 30, equipmentIds: ['floor', 'dumbbells', 'rowing-machine'], format: 'amrap', seed, weekIndex: 4, home: true });
      assert.equal(home.zone, undefined);
      assert.equal(home.kit, undefined);
      rowInMain = home.main.movements.some((item) => item.scales.base.cardio === 'row');
    }
    assert.ok(rowInMain, '집이면 로잉머신이 본 운동에 들어간다');
    const mat = buildCircuit({ level: 'intermediate', date: DATE, length: 45, equipmentIds: ['floor'], format: 'amrap', seed: 1, weekIndex: 4 });
    assert.equal(mat.zone, 'floor');
    assert.ok(mat.main.movements.length >= 3);
    assert.deepEqual(circuitKitItems(mat.kit!), ['매트']);
    assert.equal(mat.setupSeconds, 0, '모을 것이 없으면 자리 만들기도 없다');
  });
});

describe('서킷 — 새 말(빡세게 · 전력 마무리)', () => {
  const STYLES = ['tough', 'energetic', 'gentle', 'fun'] as const;
  it('빡센 코치만 반말, 나머지는 존댓말 · 전부 목소리 조각으로 덮인다', () => {
    const first = { name: '마운틴 클라이머', amount: 20, unit: 'seconds' as const };
    assert.equal(circuitSprintIntroLine('gentle', first), '전력 마무리입니다. 짧으니 있는 힘을 다해 갑니다. 첫 동작입니다. 마운틴 클라이머 20초.');
    assert.doesNotMatch(circuitSprintIntroLine('tough', first) + circuitPaceLine('tough', 'hard-steady', 'intermediate', 'hard'), /(니다|요|죠)[.!?]/);
    for (const style of ['energetic', 'gentle', 'fun'] as const) {
      assert.match(circuitSprintIntroLine(style, first), /(니다|요)[.!?]/);
      assert.match(circuitPaceLine(style, 'hard-steady', 'intermediate', 'hard'), /(니다|요)[.!?]$/);
    }
    for (const style of STYLES) {
      const corpus = new Set(speechCorpus(style));
      const lines = new Set<string>();
      for (const level of LEVELS) {
        for (const length of circuitLengthsFor(level)) {
          for (const format of FORMATS) {
            for (const [mode, step] of [['hard', 0], ['base', 3], ['base', -2], ['hard', 2]] as const) {
              const session = buildCircuit({ level, date: DATE, length, format, seed: 2, weekIndex: 6, mode, intensityStep: step, equipmentIds: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'kettlebells'] });
              lines.add(circuitIntroLine(style, session.main.format, session.main.minutes));
              lines.add(circuitPaceLine(style, paceFor(session.main), level, mode));
              for (const item of session.main.movements) for (const scale of CIRCUIT_SCALES) lines.add(circuitNextLine(style, item.scales[scale]));
              if (session.main.bookend) lines.add(circuitNextLine(style, session.main.bookend));
              if (session.finisher) lines.add(circuitSprintIntroLine(style, session.finisher.moves[0]!));
              for (const block of [session.finisher, session.extra, session.closer]) for (const move of block?.moves ?? []) lines.add(circuitNextLine(style, move));
              if (session.extra?.kind === 'cardio') lines.add(circuitCardioIntroLine(style, session.extra.moves[0]!));
              session.warmup.forEach((step2, at) => lines.add(mobilityLine(style, step2, at, session.warmup.length, session.warmupMinutes)));
              const lifts = session.strength?.lifts ?? [];
              if (lifts[0]) lines.add(circuitStrengthIntroLine(style, { name: lifts[0].name, amount: lifts[0].repRange.max, unit: 'reps' }));
              for (const [at, set] of session.strength?.order ?? []) lines.add(restAnnounceLine(style, { seconds: session.strength!.restSeconds, nextSet: set + 1, nextName: lifts[at]!.name }));
              // 기구가 차 있어요로 바꾼 동작도 다음 동작 말에
              for (const item of session.main.movements) {
                const other = circuitSwapOption({ level, date: DATE, length, format, seed: 2, weekIndex: 6, equipmentIds: [...COMMON_EQUIPMENT_IDS, 'rowing-machine', 'kettlebells'] }, session, item.scales.base.exerciseId);
                if (other) for (const scale of CIRCUIT_SCALES) lines.add(circuitNextLine(style, other.scales[scale]));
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

describe('서킷 — 있는 기구만 · 시간 대신 개수', () => {
  const STYLES = ['tough', 'energetic', 'gentle', 'fun'] as const;
  /** 한 서킷이 쓰는 모든 동작(쉽게 · 기본 · 어렵게, 근력 파트, 동작 연습, 시작과 끝, 뒤 블록 셋) */
  const everyMove = (session: CircuitSession) => [
    ...session.main.movements.flatMap((item) => CIRCUIT_SCALES.map((scale) => item.scales[scale])),
    ...(session.main.bookend ? [session.main.bookend] : []),
    ...[session.finisher, session.extra, session.closer].flatMap((block) => block?.moves ?? []),
    ...(session.practice?.steps.map((step) => step.move) ?? []),
    ...(session.strength?.lifts.map((lift) => ({ exerciseId: lift.exerciseId, cardio: undefined })) ?? []),
  ];
  const usable = (move: { exerciseId: string; cardio?: string }, owned: readonly string[]) => {
    if (move.cardio) {
      const item = circuitCardioById(move.cardio)!;
      return !item.equipmentId || owned.includes(item.equipmentId);
    }
    return requirementsMet(move.exerciseId, new Set(owned));
  };
  const FRANCHISE = presetEquipment('franchise');

  it('기구 목록 없이 짜도 흔한 헬스장 기구만 쓴다 — 케틀벨 · 케이블 밖 기구가 나오지 않는다', () => {
    for (const level of LEVELS) {
      for (const length of circuitLengthsFor(level)) {
        for (const format of FORMATS) {
          for (const home of [false, true]) {
            for (let seed = 0; seed < 3; seed += 1) {
              const input = { level, date: DATE, length, format, seed, weekIndex: 4, home };
              for (const session of [buildCircuit(input), swapCircuit({ ...input, focusMuscles: ['chest', 'triceps'] as MuscleGroup[] })]) {
                for (const move of everyMove(session)) {
                  assert.ok(usable(move, COMMON_EQUIPMENT_IDS), `${level} ${length} ${format} ${home ? '집' : '헬스장'} ${seed}: ${move.exerciseId}`);
                }
              }
            }
          }
        }
      }
    }
  });

  it('대형 · 프랜차이즈에서 케틀벨을 빼면 케틀벨 스윙이 나오지 않는다(빼기 전에는 나온다)', () => {
    const noBell = FRANCHISE.filter((id) => id !== 'kettlebells');
    let before = 0;
    for (const level of LEVELS) {
      for (const length of circuitLengthsFor(level)) {
        for (const format of FORMATS) {
          for (const mode of ['base', 'hard'] as const) {
            for (let seed = 0; seed < 4; seed += 1) {
              const input = { level, date: DATE, length, format, seed, weekIndex: 6, mode };
              const full = buildCircuit({ ...input, equipmentIds: FRANCHISE });
              if (everyMove(full).some((move) => move.exerciseId === 'kettlebell-swing')) before += 1;
              const session = buildCircuit({ ...input, equipmentIds: noBell });
              for (const move of everyMove(session)) {
                assert.notEqual(move.exerciseId, 'kettlebell-swing', `${level} ${length} ${format} ${mode} ${seed}`);
                assert.ok(usable(move, noBell), `${level} ${length} ${format}: ${move.exerciseId}`);
              }
              assert.ok(!circuitGear(session, noBell).some((row) => row.id === 'kettlebells'));
            }
          }
        }
      }
    }
    assert.ok(before > 0, '대형 · 프랜차이즈(기구 전부)에서는 케틀벨 스윙이 나온다');
  });

  it('매트뿐인 헬스장은 맨몸 서킷이다 — 기계 · 덤벨 없이, 맨몸 유산소는 된다', () => {
    for (const level of LEVELS) {
      for (const length of circuitLengthsFor(level)) {
        for (const format of FORMATS) {
          const session = buildCircuit({ level, date: DATE, length, format, seed: 1, weekIndex: 4, equipmentIds: ['floor'] });
          assert.equal(session.zone, 'floor');
          for (const move of everyMove(session)) assert.ok(usable(move, ['floor']), `${level} ${length} ${format}: ${move.exerciseId}`);
          assert.deepEqual(circuitGear(session, ['floor']), [], '매트만 쓰면 없는 기구 목록도 비어 있다');
        }
      }
    }
  });

  it('하고 쉬기 · 전력 마무리 · 몸통 마무리 · 두 번째 짧은 서킷은 개수로, 버티는 동작 · 유산소는 시간으로', () => {
    let reps = 0;
    let held = 0;
    for (const level of LEVELS) {
      for (const length of circuitLengthsFor(level)) {
        for (const [mode, step] of [['base', 0], ['base', 2], ['base', -2], ['hard', 0]] as const) {
          for (let seed = 0; seed < 4; seed += 1) {
            const session = buildCircuit({ level, date: DATE, length, format: 'intervals', seed, weekIndex: 6, mode, intensityStep: step, equipmentIds: [...COMMON_EQUIPMENT_IDS, 'kettlebells', 'rowing-machine'] });
            const blocks: [readonly import('../circuit.ts').CircuitMove[], number][] = [];
            if (session.main.format === 'intervals') {
              blocks.push([session.main.movements.flatMap((item) => CIRCUIT_SCALES.map((scale) => item.scales[scale])), session.main.workSeconds!]);
            }
            for (const block of [session.finisher, session.extra, session.closer]) {
              if (block && block.kind !== 'cardio') blocks.push([block.moves, block.workSeconds]);
            }
            for (const [moves, seconds] of blocks) {
              for (const move of moves) {
                const label = `${level} ${length} ${mode} ${step} ${seed}: ${move.name} ${move.display} · ${move.note ?? ''}`;
                const timed = Boolean(move.cardio) || ['plank', 'side-plank', 'bear-crawl'].includes(move.exerciseId);
                if (timed) {
                  held += 1;
                  assert.equal(move.unit, 'seconds', label);
                  assert.equal(move.display, `${seconds}초 동안`, label);
                  assert.equal(move.within, undefined, label);
                } else {
                  reps += 1;
                  assert.equal(move.unit, 'reps', label);
                  assert.equal(move.within, seconds, label);
                  assert.ok(move.amount >= 3 && Number.isInteger(move.amount), label);
                  assert.equal(move.display, `${move.amount}개`, label);
                  assert.match(move.note ?? '', new RegExp(`^${seconds}초 안에`), label);
                  // 보기 좋은 수 — 12까지 그대로, 20까지 짝수, 그 위는 5 단위
                  assert.ok(move.amount <= 12 || (move.amount <= 20 ? move.amount % 2 === 0 : move.amount % 5 === 0), label);
                  // 구간 안에 할 수 있는 개수 — 한 번에 0.6초보다 빠르지 않게(마운틴 클라이머 한 발 기준)
                  assert.ok(move.amount <= seconds / 0.6, label);
                }
              }
            }
          }
        }
      }
    }
    assert.ok(reps > 100 && held > 10, `${reps} ${held}`);
  });

  it('개수는 한 번에 드는 초 · 단계 · 강도 단계 · 빡세게로 정한다(푸시업 20초 = 8개)', () => {
    const pushUps = (level: TrainingLevel, step: number, mode: 'base' | 'hard' = 'base') => {
      for (let seed = 0; seed < 40; seed += 1) {
        const session = buildCircuit({ level, date: DATE, length: 30, format: 'intervals', seed, weekIndex: 6, intensityStep: step, mode, equipmentIds: ['floor'] });
        for (const item of session.main.movements) {
          for (const scale of CIRCUIT_SCALES) {
            const move = item.scales[scale];
            if (move.exerciseId === 'push-up' && item.scales.base.exerciseId === 'push-up' && scale === 'base') return { move, work: session.main.workSeconds! };
          }
        }
      }
      return null;
    };
    const plain = pushUps('intermediate', 0)!;
    assert.ok(plain, '푸시업이 나오는 하고 쉬기');
    assert.equal(plain.move.amount, Math.round(plain.work / 2.5), `${plain.work}초 → ${plain.move.amount}개`);
    const up = pushUps('intermediate', 1)!;
    // 강도 단계를 올리면 구간이 길어지고 개수도 는다
    assert.ok(up.move.amount > plain.move.amount, `${plain.move.amount} → ${up.move.amount}`);
    const beginner = pushUps('beginner', 0);
    if (beginner) assert.ok(beginner.move.amount / beginner.work < plain.move.amount / plain.work + 1e-9, '초보는 같은 초에 더 적게');
    // 쉽게는 덜, 어렵게는 더(같은 동작이면)
    const session = buildCircuit({ level: 'intermediate', date: DATE, length: 45, format: 'intervals', seed: 3, weekIndex: 6, equipmentIds: COMMON_EQUIPMENT_IDS });
    for (const item of session.main.movements) {
      const { easy, base, hard } = item.scales;
      if (base.unit !== 'reps') continue;
      if (easy.exerciseId === base.exerciseId && easy.unit === 'reps') assert.ok(easy.amount <= base.amount, `${easy.display} ≤ ${base.display}`);
      if (hard.exerciseId === base.exerciseId && hard.unit === 'reps') assert.ok(hard.amount >= base.amount, `${hard.display} ≥ ${base.display}`);
      if (easy.unit === 'reps' && easy.exerciseId !== base.exerciseId) assert.ok(easy.amount <= base.amount, `${easy.name} ${easy.display}`);
      if (hard.unit === 'reps' && hard.exerciseId !== base.exerciseId) assert.ok(hard.amount >= base.amount, `${hard.name} ${hard.display}`);
    }
  });

  it('개수로 바꿔도 기록 · 결과 줄 · 견주기가 그대로 돈다', () => {
    const session = buildCircuit({ level: 'intermediate', date: DATE, length: 60, format: 'intervals', seed: 2, weekIndex: 6, mode: 'hard', equipmentIds: COMMON_EQUIPMENT_IDS });
    const result = recordCircuit(session, { completed: true }, {}, 'w1', { extraDone: true, finisherDone: true });
    for (const line of result.moves) assert.match(line, /\d+(개|초 동안|칼로리|m|분)$/, line);
    assert.ok(result.moves.some((line) => /\d+개$/.test(line)), result.moves.join(' / '));
    assert.equal(circuitResultText(result), `${session.main.minutes}분 끝까지`);
    const lines = circuitBlockLines(result);
    assert.ok(lines.some((line) => line.label === '본 운동'));
    if (session.finisher) assert.ok(lines.some((line) => line.label === SPRINT_TITLE_KO && /끝까지/.test(line.text)));
    const again = recordCircuit(session, { completed: true }, {}, 'w2');
    assert.equal(compareCircuit({ ...again, date: '2026-12-05' }, [result]).trend, 'same');
    // 준비물 무게는 예전처럼 12회 무게로(빠르게 여러 번 하는 동작)
    for (const load of session.kit?.loads ?? []) assert.equal(load.reps, 12, load.exerciseId);
  });

  it('개수 말은 "푸시업 8개" — 숫자 조각("여덟 개")과 이름 조각으로 다 덮인다(새 말 없음)', () => {
    assert.equal(circuitNextLine('gentle', { name: '푸시업', amount: 8, unit: 'reps', within: 20 }), '다음 동작입니다. 푸시업 8개.');
    assert.equal(circuitNextLine('gentle', { name: '푸시업', amount: 8, unit: 'reps' }), '다음 동작입니다. 푸시업 8회.');
    assert.equal(circuitSprintIntroLine('gentle', { name: '스텝백 버피', amount: 6, unit: 'reps', within: 20 }),
      '전력 마무리입니다. 짧으니 있는 힘을 다해 갑니다. 첫 동작입니다. 스텝백 버피 6개.');
    for (const style of STYLES) {
      const corpus = new Set(speechCorpus(style));
      const lines = new Set<string>();
      for (const level of LEVELS) {
        for (const length of circuitLengthsFor(level)) {
          for (const [mode, step] of [['base', 0], ['base', 3], ['hard', 2], ['base', -2]] as const) {
            for (const equipmentIds of [COMMON_EQUIPMENT_IDS, ['floor'], FRANCHISE]) {
              const session = buildCircuit({ level, date: DATE, length, format: 'intervals', seed: 1, weekIndex: 6, mode, intensityStep: step, equipmentIds });
              for (const item of session.main.movements) for (const scale of CIRCUIT_SCALES) lines.add(circuitNextLine(style, item.scales[scale]));
              if (session.finisher) lines.add(circuitSprintIntroLine(style, session.finisher.moves[0]!));
              for (const block of [session.finisher, session.extra, session.closer]) for (const move of block?.moves ?? []) lines.add(circuitNextLine(style, move));
            }
          }
        }
      }
      for (const line of lines) {
        for (const piece of speechPieces(forSpeech(line), (sentence) => corpus.has(sentence))) assert.ok(corpus.has(piece), `${style}: ${piece} ← ${line}`);
      }
    }
  });

  it('없는 기구 목록 — 준비물이 먼저, 그다음 본 운동 밖의 기계(몸 풀기 · 근력 파트 · 두 번째 블록), 매트는 없다', () => {
    let machines = 0;
    for (const level of LEVELS) {
      for (const length of circuitLengthsFor(level)) {
        for (let seed = 0; seed < 4; seed += 1) {
          const session = buildCircuit({ level, date: DATE, length, format: 'forTime', seed, weekIndex: 6, equipmentIds: FRANCHISE });
          const rows = circuitGear(session, FRANCHISE);
          assert.ok(rows.length > 0);
          assert.ok(rows.every((row) => FRANCHISE.includes(row.id) && row.id !== 'floor' && row.where.length > 0 && row.name.length > 0));
          // 준비물(한자리) 줄은 카드의 준비물과 같다 — 덤벨이 있으면 덤벨이 맨 앞
          const kit = session.kit!;
          if (kit.loads.some((load) => load.tool === 'dumbbell')) assert.equal(rows[0]!.id, 'dumbbells');
          if (kit.loads.some((load) => load.tool === 'kettlebell')) assert.ok(rows.some((row) => row.id === 'kettlebells' && row.kit && row.name === '케틀벨'));
          const kitRows = rows.filter((row) => row.kit);
          assert.ok(rows.slice(0, kitRows.length).every((row) => row.kit) || kitRows.length === 0 || rows.findIndex((row) => !row.kit) > rows.findIndex((row) => row.kit));
          if (rows.some((row) => ['treadmill', 'stationary-bike', 'rowing-machine', 'stair-climber'].includes(row.id))) machines += 1;
          // 목록의 기구를 빼고 다시 짜면 그 기구는 더 나오지 않는다
          const drop = rows[0]!.id;
          const fewer = FRANCHISE.filter((id) => id !== drop);
          const next = buildCircuit({ level, date: DATE, length, format: 'forTime', seed, weekIndex: 6, equipmentIds: fewer });
          assert.ok(!circuitGear(next, fewer).some((row) => row.id === drop));
          for (const move of everyMove(next)) assert.ok(usable(move, fewer), `${drop} 뺀 뒤: ${move.exerciseId}`);
        }
      }
    }
    assert.ok(machines > 0, '본 운동 밖의 기계(몸 풀기 · 두 번째 블록)도 목록에 나온다');
    assert.equal(circuitGearName('kettlebells'), '케틀벨');
    assert.equal(circuitGearName('treadmill'), '러닝머신');
    assert.equal(circuitGearName('leg-press-machine'), '레그프레스');
    assert.deepEqual(circuitMoveGear({ exerciseId: 'goblet-squat' }, COMMON_EQUIPMENT_IDS), ['dumbbells']);
    assert.deepEqual(circuitMoveGear({ exerciseId: 'push-up' }, COMMON_EQUIPMENT_IDS), []);
    assert.deepEqual(circuitMoveGear({ exerciseId: 'cardio:row', cardio: 'row' }, FRANCHISE), ['rowing-machine']);
  });

  it('본 운동 중 기구를 빼면 그 기구를 쓰는 동작만 그 자리에서 바뀐다 — 시계 · 이름 · 견주는 열쇠는 그대로', () => {
    let refits = 0;
    for (const level of LEVELS) {
      for (const format of FORMATS) {
        for (let seed = 0; seed < 6; seed += 1) {
          const input = { level, date: DATE, length: 45 as const, format, seed, weekIndex: 6, equipmentIds: FRANCHISE };
          const session = buildCircuit(input);
          const bell = session.main.movements.some((item) => CIRCUIT_SCALES.some((scale) => item.scales[scale].exerciseId === 'kettlebell-swing'));
          if (!bell) continue;
          const fewer = FRANCHISE.filter((id) => id !== 'kettlebells');
          const out = circuitRefit({ ...input, equipmentIds: fewer }, session, buildCircuit({ ...input, equipmentIds: fewer }));
          refits += 1;
          assert.equal(out.session.signature, session.signature);
          assert.equal(out.session.main.minutes, session.main.minutes);
          assert.equal(out.session.main.format, session.main.format);
          assert.equal(out.session.main.movements.length, session.main.movements.length);
          for (const item of out.session.main.movements) {
            for (const scale of CIRCUIT_SCALES) assert.notEqual(item.scales[scale].exerciseId, 'kettlebell-swing', `${level} ${format} ${seed}`);
          }
          assert.ok(!(out.session.kit?.loads ?? []).some((load) => load.tool === 'kettlebell'));
          for (const swap of out.swaps) assert.ok(session.main.movements.some((item) => item.scales.base.exerciseId === swap.from));
          // 케틀벨을 안 쓰는 동작은 그대로
          session.main.movements.forEach((item, at) => {
            if (!CIRCUIT_SCALES.some((scale) => item.scales[scale].exerciseId === 'kettlebell-swing')) assert.deepEqual(out.session.main.movements[at], item);
          });
        }
      }
    }
    assert.ok(refits > 0, '케틀벨 스윙이 든 서킷이 있어야 한다');
  });
});
