import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildProgram, mainsRotate, planMainSwaps, TECHNICAL_LIFTS, isStrengthLift,
  type MainRotation, type OnboardingAnswers, type TrainingProgram,
} from '../onboarding.ts';
import {
  INCLINE_PRESSES, MAIN_FAMILIES, mainPairStarts, mainSiblings, mainSwapHint, mainSwapNames, mainSwapNews, mainSwapNextLine,
  mainSwapsBetween, primaryIds,
} from '../mainVariants.ts';
import { varietyHint, varietyRuleLine, varietyDayOf, templatesForWeek } from '../variety.ts';
import { programChanges, startTraining } from '../blocks.ts';
import { readBackup, BACKUP_FORMAT } from '../backup.ts';
import { availableExercises, COMMON_EQUIPMENT_IDS } from '../equipment.ts';
import { presetEquipment } from '../gymPresets.ts';
import { exerciseById, EXERCISES } from '../exercises.ts';
import { estimate1RM } from '../load.ts';
import { suggestStartingLoad, workingWeightFor, ANCHOR_FACTORS, firstFromRecordFactor } from '../strength.ts';
import { buildSession } from '../session.ts';
import { DEFAULT_GYM } from '../gym.ts';
import { findPlateaus } from '../plateau.ts';
import { liftProgress } from '../progress.ts';
import { programRoadmap } from '../roadmap.ts';
import { routineProgram } from '../routine.ts';
import { addDays } from '../volume.ts';
import type { WeeklyPlan } from '../mesocycle.ts';
import type { SessionTemplate } from '../session.ts';
import type { MovementPattern, PainReport, SessionLog, TrainingLevel } from '../types.ts';
import { index } from './helpers.ts';

/*
 * 메인 종목도 지루하지 않게 — 두 과정마다 비슷한 종목(짝)으로 바꿨다가 다시 돌아온다. 1~2 A · 3~4 B · 5~6 A,
 * 바꾸지 않는 사람 · 메인, 아픈 곳 · 기구, 처음 하는 짝의 무게, 보조 종목과 겹치지 않기, 기록이 이어지는지.
 */
const FRANCHISE = presetEquipment('franchise');
const GYMS: Record<string, readonly string[]> = {
  franchise: FRANCHISE,
  common: COMMON_EQUIPMENT_IDS,
  neighborhood: presetEquipment('neighborhood'),
  residence: presetEquipment('residence'),
  crossfit: presetEquipment('crossfit'),
  home: ['floor', 'dumbbells'],
};

function answers(level: TrainingLevel, days: number, gym: readonly string[] = FRANCHISE, over: Partial<OnboardingAnswers> = {}): OnboardingAnswers {
  return {
    selfReportedLevel: level, monthsTraining: level === 'beginner' ? 1 : level === 'intermediate' ? 14 : 40,
    bodyweightKg: 78, sex: 'male', daysPerWeek: days, goals: ['hypertrophy'], gym: { equipmentIds: gym }, ...over,
  };
}

/** 과정 1번부터 n번까지 — 새 과정으로 넘어갈 때마다 앱처럼 지난 프로그램 · 새 과정 번호를 준다. */
function blocks(input: OnboardingAnswers, level: TrainingLevel, count: number, rotation: Omit<MainRotation, 'block'> = {}): TrainingProgram[] {
  const out = [buildProgram(input, level)];
  for (let number = 2; number <= count; number += 1) {
    out.push(buildProgram(input, level, { previous: out[out.length - 1], mainRotation: { ...rotation, block: number } }));
  }
  return out;
}

const mainsOf = (program: TrainingProgram) => program.templates.map((template) =>
  template.slots.filter((slot) => slot.role === 'primary').map((slot) => slot.exerciseId));

/** 무릎 위주 갈래(스쿼트 · 런지)는 하나로 */
const family = (pattern: MovementPattern) => (pattern === 'lunge' ? 'squat' : pattern);

describe('메인의 짝 — 표', () => {
  it('표의 종목은 다 카탈로그에 있고, 짝은 같은 동작 갈래에서 같은 근육을 거의 같게 쓴다', () => {
    for (const [home, list] of Object.entries(MAIN_FAMILIES)) {
      const main = exerciseById(home);
      assert.ok(main, home);
      assert.ok(list.length > 0 && !list.includes(home), home);
      const top = Object.entries(main.contribution).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]!;
      for (const id of list) {
        const other = exerciseById(id);
        assert.ok(other, `${home} → ${id}`);
        assert.equal(family(other.pattern), family(main.pattern), `${home} → ${id}: 동작 갈래`);
        // 데드리프트 → 루마니안(엉덩이 1 → 0.8, 뒤허벅지가 주동근)까지 — 같은 힌지로 같은 근육을 크게 쓴다
        assert.ok((other.contribution[top[0] as keyof typeof other.contribution] ?? 0) >= (top[1] ?? 0) - 0.2 - 1e-9,
          `${home} → ${id}: ${top[0]}을 덜 쓴다`);
        assert.ok(ANCHOR_FACTORS[id] || ['pull-up', 'chin-up'].includes(id), `${id}: 처음 무게를 짐작할 계수가 없다`);
      }
    }
  });

  it('대형 헬스장이면 짝이 있는 메인마다 할 수 있는 짝이 하나는 있다', () => {
    const reachable = new Set(availableExercises(FRANCHISE).map((exercise) => exercise.id));
    for (const [home, list] of Object.entries(MAIN_FAMILIES)) {
      if (!reachable.has(home)) continue;
      assert.ok(list.some((id) => reachable.has(id)), home);
    }
  });

  it('짝 과정은 3 · 5 · 7번째 과정에서 시작한다', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(mainPairStarts), [false, false, true, false, true, false, true, false]);
  });

  it('짝으로 오가는 종목 — 그 종목의 짝과 그 종목을 짝으로 두는 메인', () => {
    assert.deepEqual(mainSiblings('incline-barbell-press').sort(), ['barbell-bench-press', 'incline-dumbbell-press'].sort());
    assert.ok(mainSiblings('trap-bar-deadlift').includes('conventional-deadlift'));
    assert.ok(!mainSiblings('back-squat').includes('back-squat'));
    assert.deepEqual(mainSiblings('lateral-raise'), []);
  });
});

describe('두 과정마다 A → B → A', () => {
  it('중급 주 4회 대형 헬스장 — 1~2 원래 메인, 3~4 짝, 5~6 다시 원래 메인, 7번째에 다시 짝', () => {
    const programs = blocks(answers('intermediate', 4), 'intermediate', 7);
    const [one, two, three, four, five, six, seven] = programs.map(mainsOf);
    assert.deepEqual(two, one, '2번째 과정에는 메인이 그대로');
    assert.deepEqual(one, [['barbell-bench-press', 'lat-pulldown'], ['back-squat'], ['one-arm-dumbbell-row', 'dumbbell-bench-press'], ['conventional-deadlift']]);
    assert.deepEqual(three, [['incline-barbell-press', 'neutral-grip-pulldown'], ['front-squat'], ['chest-supported-row', 'dumbbell-bench-press'], ['trap-bar-deadlift']]);
    assert.deepEqual(four, three, '4번째 과정에는 짝 그대로');
    assert.deepEqual(five, one, '5번째 과정에 원래 메인으로');
    assert.deepEqual(six, one);
    assert.deepEqual(seven, three, '7번째에 다시 같은 짝');
    assert.deepEqual(programs[2]!.mainHomes, {
      'incline-barbell-press': 'barbell-bench-press', 'neutral-grip-pulldown': 'lat-pulldown', 'front-squat': 'back-squat',
      'chest-supported-row': 'one-arm-dumbbell-row', 'trap-bar-deadlift': 'conventional-deadlift',
    });
    assert.deepEqual(programs[3]!.mainHomes, programs[2]!.mainHomes);
    assert.equal(programs[4]!.mainHomes, undefined, '돌아오면 짝 기록이 없다');
    assert.equal(programs[0]!.mainHomes, undefined);
  });

  it('여러 헬스장 · 일수 · 단계에서 — 짝 과정에만 바뀌고, 짝은 그 주 다른 메인과 겹치지 않고, 5번째에 다 돌아온다', () => {
    let rotated = 0;
    for (const [gym, ids] of Object.entries(GYMS)) for (const level of ['intermediate', 'advanced'] as const) for (const days of [2, 3, 4, 5, 6]) {
      const where = `${gym} ${level} ${days}`;
      const programs = blocks(answers(level, days, ids), level, 6);
      const mains = programs.map(mainsOf);
      assert.deepEqual(mains[1], mains[0], `${where}: 2번째`);
      assert.deepEqual(mains[3], mains[2], `${where}: 4번째`);
      assert.deepEqual(mains[4], mains[0], `${where}: 5번째에 다 돌아온다`);
      const swaps = mainSwapsBetween(programs[1]!, programs[2]!);
      rotated += swaps.length;
      const before = new Set(primaryIds(programs[1]!.templates));
      for (const swap of swaps) {
        assert.ok(MAIN_FAMILIES[swap.from]?.includes(swap.to), `${where}: ${swap.from} → ${swap.to}는 짝이 아니다`);
        assert.ok(!before.has(swap.to), `${where}: ${swap.to}는 이미 그 주 메인이었다`);
      }
      const after = primaryIds(programs[2]!.templates);
      assert.ok(after.filter((id) => INCLINE_PRESSES.has(id)).length <= Math.max(1, primaryIds(programs[1]!.templates).filter((id) => INCLINE_PRESSES.has(id)).length),
        `${where}: 가슴 메인이 둘 다 인클라인: ${after.join(', ')}`);
    }
    assert.ok(rotated > 100, `바뀐 메인이 너무 적다: ${rotated}`);
  });

  it('짝으로 바꾼 날 보조 · 작은 운동(격주 짝 포함)은 그날 메인과 같은 종목이 아니고, 바꾸기 전 메인(원래 메인)과도 겹치지 않는다', () => {
    for (const [gym, ids] of Object.entries(GYMS)) for (const days of [3, 4, 5, 6]) {
      const programs = blocks(answers('intermediate', days, ids), 'intermediate', 4);
      for (const program of programs.slice(2)) {
        const homes = new Set(Object.values(program.mainHomes ?? {}));
        for (const template of program.templates) {
          const mains = template.slots.filter((slot) => slot.role === 'primary').map((slot) => slot.exerciseId);
          const ids2 = template.slots.map((slot) => slot.exerciseId);
          assert.equal(new Set(ids2).size, ids2.length, `${gym} ${days} ${template.name}: 같은 종목 두 번`);
          for (const slot of template.slots) {
            if (slot.role === 'primary') continue;
            const label = `${gym} ${days} ${template.name} ${slot.exerciseId}/${slot.alternate?.exerciseId}`;
            assert.ok(!mains.includes(slot.alternate?.exerciseId ?? ''), `${label}: 격주 짝이 그날 메인`);
            assert.ok(!homes.has(slot.exerciseId) && !homes.has(slot.alternate?.exerciseId ?? ''), `${label}: 원래 메인이 보조로`);
          }
        }
      }
    }
  });
});

describe('메인을 바꾸지 않을 때', () => {
  const base = answers('intermediate', 4);
  const program = buildProgram(base, 'intermediate');

  it('내 루틴 · 초보는 바꾸지 않는다', () => {
    const routine = routineProgram({
      days: [{ name: '가슴', slots: [{ exerciseId: 'barbell-bench-press', sets: 3, repRange: { min: 6, max: 10 } }] }],
    }, index);
    assert.equal(routine.custom, true);
    assert.deepEqual(planMainSwaps(routine, base, 'intermediate', { block: 3 }), []);
    const beginner = answers('beginner', 4);
    const programs = blocks(beginner, 'beginner', 5);
    assert.deepEqual(mainsOf(programs[2]!), mainsOf(programs[0]!), '초보는 3번째 과정에도 그대로');
    assert.deepEqual(planMainSwaps(programs[0]!, beginner, 'beginner', { block: 3 }), []);
    assert.equal(mainsRotate(programs[0]!, beginner, 'beginner'), false);
    assert.equal(mainsRotate(program, base, 'intermediate'), true);
  });

  it('직접 고른 메인은 그대로, 나머지만 바뀐다', () => {
    const pinned = answers('intermediate', 4, FRANCHISE, { mainLifts: { horizontalPush: 'barbell-bench-press', squat: 'back-squat' } });
    const programs = blocks(pinned, 'intermediate', 3);
    const mains = primaryIds(programs[2]!.templates);
    assert.ok(mains.includes('barbell-bench-press') && mains.includes('back-squat'), mains.join(', '));
    assert.ok(mains.includes('neutral-grip-pulldown') && mains.includes('trap-bar-deadlift'), mains.join(', '));
  });

  it('근력이 목표면(또는 근력 · 한계 돌파 과정이면) 바벨 주 종목은 그대로 — 그 무게를 올리는 게 목표다', () => {
    for (const [input, rotation] of [
      [answers('intermediate', 4, FRANCHISE, { goals: ['strength'] }), {}],
      [answers('intermediate', 4, FRANCHISE, { goals: ['strength', 'hypertrophy'] }), {}],
      [base, { strengthFocus: true }],
    ] as const) {
      const programs = blocks(input, 'intermediate', 3, rotation);
      const swaps = mainSwapsBetween(programs[1]!, programs[2]!);
      assert.ok(swaps.length > 0, '바벨이 아닌 메인은 바뀐다');
      for (const swap of swaps) assert.ok(!isStrengthLift(exerciseById(swap.from)!), `${swap.from}가 바뀌었다`);
      for (const id of primaryIds(programs[1]!.templates)) {
        if (isStrengthLift(exerciseById(id)!)) assert.ok(primaryIds(programs[2]!.templates).includes(id), `${id}가 빠졌다`);
      }
    }
  });

  it('바벨 종목을 배우는 중이면 배운 기술 종목 메인은 그대로, 아직 안 배운 기술 종목은 짝으로 주지 않는다', () => {
    const introduced = ['back-squat'];
    const swaps = planMainSwaps(program, base, 'intermediate', { block: 3 }, introduced);
    assert.ok(!swaps.some((swap) => swap.from === 'back-squat'), '배우는 백 스쿼트가 바뀌었다');
    for (const swap of swaps) {
      assert.ok(!TECHNICAL_LIFTS.has(swap.to) || introduced.includes(swap.to), `${swap.to}는 아직 안 배웠다`);
      assert.ok(!TECHNICAL_LIFTS.has(swap.from), `${swap.from}는 배우는 중이다`);
    }
    assert.ok(swaps.some((swap) => swap.from === 'barbell-bench-press'), '기술 종목이 아닌 메인은 바뀐다');
  });

  it('짝이 그 헬스장에 없으면 다음 짝, 다 없으면 원래 메인 그대로 — 뺀 종목도 같다', () => {
    const noTrapBar = FRANCHISE.filter((id) => id !== 'trap-bar');
    const swaps = planMainSwaps(program, answers('intermediate', 4, noTrapBar), 'intermediate', { block: 3 });
    assert.deepEqual(swaps.find((swap) => swap.from === 'conventional-deadlift')?.to, 'romanian-deadlift');
    const excluded = planMainSwaps(program, base, 'intermediate', { block: 3, exclude: ['incline-barbell-press', 'neutral-grip-pulldown'] });
    assert.equal(excluded.find((swap) => swap.from === 'barbell-bench-press')?.to, undefined,
      '인클라인을 뺐고 덤벨 벤치는 그 주 메인 — 바벨 벤치 그대로');
    assert.equal(excluded.find((swap) => swap.from === 'lat-pulldown'), undefined, '풀업은 아직 — 랫 풀다운 그대로');
    assert.ok(excluded.some((swap) => swap.from === 'back-squat'));
  });

  it('아픈 곳 — 짝이 그 관절에 원래 메인보다 부담이 크면 주지 않는다(설문 통증 · 오늘 통증)', () => {
    const knee: PainReport[] = [{ joint: 'knee', score: 2 }];
    const swaps = planMainSwaps(program, base, 'intermediate', { block: 3, pain: knee });
    assert.equal(swaps.find((swap) => swap.from === 'back-squat')?.to, 'hack-squat', '무릎이 아프면 프론트 스쿼트 대신 핵 스쿼트');
    assert.equal(swaps.find((swap) => swap.from === 'conventional-deadlift')?.to, 'romanian-deadlift', '트랩바는 무릎을 더 쓴다');
    for (const joint of ['knee', 'shoulder', 'lowBack', 'elbow', 'wrist', 'hip'] as const) {
      const pain: PainReport[] = [{ joint, score: 3 }];
      const sore = answers('intermediate', 4, FRANCHISE, { pain });
      const own = buildProgram(sore, 'intermediate');
      for (const swap of planMainSwaps(own, sore, 'intermediate', { block: 3 })) {
        const from = exerciseById(swap.from)!;
        const to = exerciseById(swap.to)!;
        assert.ok((to.jointStress[joint] ?? 0) <= (from.jointStress[joint] ?? 0) + 1e-9, `${joint}: ${swap.from} → ${swap.to}`);
      }
    }
  });

  it('풀업은 할 수 있다고 보인 사람 · 고급만 풀다운의 짝으로', () => {
    // 주 6회 — 랫 풀다운 · 중립그립 풀다운이 둘 다 메인이라 풀다운끼리는 짝이 못 된다
    const six = answers('intermediate', 6);
    const programSix = buildProgram(six, 'intermediate');
    assert.ok(primaryIds(programSix.templates).includes('neutral-grip-pulldown'));
    const without = planMainSwaps(programSix, six, 'intermediate', { block: 3 });
    assert.ok(!without.some((swap) => swap.to === 'pull-up'), '보인 적 없는 중급에게 풀업');
    const ready = planMainSwaps(programSix, six, 'intermediate', { block: 3, pullUpReady: true });
    assert.equal(ready.find((swap) => swap.from === 'lat-pulldown')?.to, 'pull-up');
  });

  it('과정 한가운데서는 바꾸지 않는다 — 짝이 아닌 과정 · 보조 종목 새로 고르기 · 다듬기(지난 프로그램 없이)', () => {
    const programs = blocks(base, 'intermediate', 3);
    const variant = programs[2]!;
    // 4번째 과정(짝 과정 둘째)
    const four = buildProgram(base, 'intermediate', { previous: variant, mainRotation: { block: 4 } });
    assert.deepEqual(mainsOf(four), mainsOf(variant));
    // 보조 종목 새로 고르기 — 지금 과정 그대로 다시 짜기(rotation 없음)
    const refreshed = buildProgram(base, 'intermediate', { previous: variant });
    assert.deepEqual(mainsOf(refreshed), mainsOf(variant), '새로 고르기가 메인을 바꿨다');
    assert.deepEqual(refreshed.mainHomes, variant.mainHomes);
    assert.ok(programChanges(variant, refreshed).every((change) => !change.main), '새로 고르기에 메인 줄');
    // 다듬기 — 지난 프로그램 없이, 지금 짝만 넘겨서
    const tuned = buildProgram(base, 'intermediate', { mainHomes: variant.mainHomes });
    assert.deepEqual(mainsOf(tuned), mainsOf(variant), '다듬기가 원래 메인으로 돌렸다');
    assert.deepEqual(tuned.mainHomes, variant.mainHomes);
    // 처음 짤 때(1번째 과정)는 rotation이 있어도 그대로
    assert.deepEqual(mainsOf(buildProgram(base, 'intermediate', { previous: program, mainRotation: { block: 2 } })), mainsOf(program));
  });

  it('지금 쓰는 사람(이 기능 전 프로그램) — 다음 짝 과정이 시작될 때 처음 바뀐다', () => {
    // 3번째 과정 중인 사람: 4번째로 넘어갈 때는 그대로, 5번째에 처음 짝으로
    const four = buildProgram(base, 'intermediate', { previous: program, mainRotation: { block: 4 } });
    assert.deepEqual(mainsOf(four), mainsOf(program));
    const five = buildProgram(base, 'intermediate', { previous: four, mainRotation: { block: 5 } });
    assert.ok(mainSwapsBetween(four, five).length >= 4);
    assert.ok(mainSwapsBetween(four, five).every((swap) => !swap.back));
  });

  it('짝으로 하는 중에 근력 목표를 넣으면 다음 과정(짝 과정 둘째라도)에 바벨 원래 메인으로 돌아온다', () => {
    const variant = blocks(base, 'intermediate', 3)[2]!;
    const strength = { ...base, goals: ['strength', 'hypertrophy'] as OnboardingAnswers['goals'] };
    const four = buildProgram(strength, 'intermediate', { previous: variant, mainRotation: { block: 4 } });
    const mains = primaryIds(four.templates);
    assert.ok(mains.includes('barbell-bench-press') && mains.includes('back-squat') && mains.includes('conventional-deadlift'), mains.join(', '));
    assert.ok(mains.includes('neutral-grip-pulldown'), '바벨이 아닌 짝은 과정이 끝날 때까지 그대로');
    assert.equal(four.mainHomes?.['incline-barbell-press'], undefined);
  });
});

describe('처음 하는 짝의 무게 — 하던 메인의 최근 기록으로, 낮게', () => {
  const set = (exerciseId: string, weightKg: number, reps: number, rir = 2) => ({ exerciseId, weightKg, reps, rir });
  const history: SessionLog[] = [
    { date: '2026-08-03', sets: [set('barbell-bench-press', 70, 8), set('back-squat', 90, 8), set('conventional-deadlift', 120, 5)] },
    { date: '2026-10-19', sets: [set('barbell-bench-press', 80, 8), set('barbell-bench-press', 80, 7), set('back-squat', 100, 6), set('conventional-deadlift', 140, 5)] },
  ];
  const cases: [string, string, number][] = [
    ['incline-barbell-press', 'barbell-bench-press', 10],
    ['front-squat', 'back-squat', 10],
    ['trap-bar-deadlift', 'conventional-deadlift', 6],
    ['hack-squat', 'back-squat', 10],
  ];

  // 85%(기구 갈래가 다르면 — 바벨 → 핵 스쿼트 기계 — 그 85%)로 낮춘다. 예전엔 90%였다 — 원암 덤벨 로우 기록에서 체스트 서포티드
  // 로우가 할 수 있는 무게보다 무겁게 나와(strength.ts FIRST_FROM_RECORD · CROSS_IMPLEMENT) 다른 종목 기록에서 옮긴 첫 무게를 모두 낮췄다
  it('최근 날의 가장 잘한 세트로 계수 비만큼 옮기고, 85%로 낮춰 내림한다 — 같은 반복 · 여유로 든 무게보다 늘 가볍다', () => {
    for (const [id, from, max] of cases) {
      const exercise = exerciseById(id)!;
      const start = suggestStartingLoad({ exercise, repRange: { min: 6, max }, targetRir: 3, history, index, related: mainSiblings(id) });
      const recent = Math.max(...history[1]!.sets.filter((one) => one.exerciseId === from).map((one) => estimate1RM(one)));
      const equivalent = workingWeightFor(recent / ANCHOR_FACTORS[from]!.factor * ANCHOR_FACTORS[id]!.factor, max, 3);
      assert.equal(start.method, 'related-lift', id);
      const factor = firstFromRecordFactor(from, id);
      assert.ok(factor <= 0.85 + 1e-9, `${id}: ${factor}`);
      assert.ok(start.weightKg !== null && start.weightKg <= equivalent * factor + 1e-9 && start.weightKg >= equivalent * factor - 0.5, `${id}: ${start.weightKg} vs ${equivalent}`);
      assert.match(start.rationale, new RegExp(exerciseById(from)!.name));
      assert.match(start.rationale, /가볍게/);
    }
    const incline = suggestStartingLoad({ exercise: exerciseById('incline-barbell-press')!, repRange: { min: 6, max: 10 }, targetRir: 3, history, index, related: mainSiblings('incline-barbell-press') });
    assert.equal(incline.weightKg, 50.5, '벤치 80kg × 8회(여유 2) → 인클라인 10회 여유 3에 50.5kg');
    assert.ok(incline.weightKg! < 80 * 0.8, '하던 벤치 무게의 80%보다 가볍다');
  });

  it('옛 기록이 아니라 최근 기록 — 석 달 전 70kg가 아니라 지난번 80kg로 짐작한다', () => {
    const exercise = exerciseById('incline-barbell-press')!;
    const recentOnly = suggestStartingLoad({ exercise, repRange: { min: 6, max: 10 }, targetRir: 3, history: [history[1]!], index, related: mainSiblings(exercise.id) });
    const both = suggestStartingLoad({ exercise, repRange: { min: 6, max: 10 }, targetRir: 3, history, index, related: mainSiblings(exercise.id) });
    assert.equal(both.weightKg, recentOnly.weightKg);
  });

  it('메인 자리의 처음 하는 짝만 이 길로 — 그 종목 기록이 있으면 그 기록에서 이어 간다', () => {
    const plan: WeeklyPlan = {
      weekStart: '2026-11-02', phase: 'accumulation', weekInBlock: 1, targetRir: 3, intensityMultiplier: 1,
      fatigue: { score: 0, threshold: 5, deloadRecommended: false, signals: [] }, volume: [], neglected: [], frequency: [], summary: '',
    };
    const template: SessionTemplate = {
      name: '상체 A', slots: [
        { exerciseId: 'incline-barbell-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' },
        { exerciseId: 'dumbbell-bench-press', sets: 3, repRange: { min: 8, max: 12 }, role: 'accessory' },
      ],
    };
    const lifter = { bodyweightKg: 78, level: 'intermediate' as const, sex: 'male' as const };
    const first = buildSession({ template, date: '2026-11-03', plan, history, index, gym: DEFAULT_GYM, lifter });
    const main = first.exercises.find((item) => item.exercise.id === 'incline-barbell-press')!;
    assert.equal(main.startingLoad?.method, 'related-lift');
    assert.match(main.startingLoad!.rationale, /바벨 벤치프레스 최근 기록/);
    assert.ok(main.sets[0]!.weightKg! <= 57.5 && main.sets[0]!.weightKg! >= 50, String(main.sets[0]!.weightKg));
    const accessory = first.exercises.find((item) => item.exercise.id === 'dumbbell-bench-press')!;
    assert.doesNotMatch(accessory.startingLoad?.rationale ?? '', /최근 기록\(/, '보조 자리는 원래 길로');
    // 돌아온 원래 메인 — 지난번 그 종목 기록(80kg × 8)에서 이어 간다
    const back: SessionTemplate = { name: '상체 A', slots: [{ exerciseId: 'barbell-bench-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' }] };
    const returned = buildSession({ template: back, date: '2027-01-11', plan, history, index, gym: DEFAULT_GYM, lifter });
    assert.equal(returned.exercises[0]!.startingLoad, undefined);
    assert.ok(returned.exercises[0]!.sets[0]!.weightKg! >= 80, '지난번 무게에서 이어 간다');
  });
});

describe('기록이 이어진다 — 종목마다 따로', () => {
  /** 1~2 과정 벤치(늘어남) → 3~4 인클라인 → 5번째 벤치로 돌아옴 */
  const day = (date: string, id: string, kg: number, reps = 8) => ({ date, sets: [1, 2, 3].map(() => ({ exerciseId: id, weightKg: kg, reps, rir: 2 })) });
  const history: SessionLog[] = [];
  let date = '2026-01-05';
  for (let week = 0; week < 12; week += 1) { history.push(day(date, 'barbell-bench-press', 60 + week * 2.5)); date = addDays(date, 7); }
  for (let week = 0; week < 12; week += 1) { history.push(day(date, 'incline-barbell-press', 50 + week * 2.5)); date = addDays(date, 7); }
  const back = date;

  it('기록 그래프 — 짝은 짝의 기록, 원래 메인은 원래 메인의 기록', () => {
    const lifts = liftProgress(history, index);
    const bench = lifts.find((lift) => lift.exerciseId === 'barbell-bench-press')!;
    const incline = lifts.find((lift) => lift.exerciseId === 'incline-barbell-press')!;
    assert.ok(bench && incline);
    assert.equal(bench.sessionCount, 12);
    assert.equal(incline.sessionCount, 12);
    assert.equal(incline.trend, 'up');
  });

  it('멈춘 종목 — 석 달 만에 돌아온 원래 메인을 "몇 주째 늘지 않았다"로 보지 않는다', () => {
    const templates: SessionTemplate[] = [{ name: '상체 A', slots: [{ exerciseId: 'barbell-bench-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' }] }];
    const returned = [...history, day(back, 'barbell-bench-press', 87.5), day(addDays(back, 7), 'barbell-bench-press', 87.5)];
    assert.deepEqual(findPlateaus({ history: returned, templates, index, today: addDays(back, 10) }), []);
  });

  it('내 프로그램 — 이번 과정에 는 것은 지금 메인(짝)의 기록으로, 다음 줄은 메인이 돌아온다고 말한다', () => {
    const block = { ...startTraining({ today: '2026-03-30', level: 'intermediate' }), number: 4 };
    const templates: SessionTemplate[] = [{ name: '상체 A', slots: [{ exerciseId: 'incline-barbell-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' }] }];
    const map = programRoadmap({
      block, today: '2026-04-28', goals: ['hypertrophy'], style: 'hypertrophy', templates, history,
      mainSwaps: [{ from: '인클라인 바벨프레스', to: '바벨 벤치프레스', back: true }],
    });
    assert.ok(map.gains.some((line) => line.startsWith('인클라인 바벨프레스')), map.gains.join(' / '));
    assert.match(map.next, /먼저 하는 큰 운동은 처음 종목으로 돌아갑니다\(인클라인 바벨프레스 → 바벨 벤치프레스\)/);
    const plain = programRoadmap({ block, today: '2026-04-28', goals: ['hypertrophy'], style: 'hypertrophy', templates, history });
    assert.match(plain.next, /먼저 하는 큰 운동은 그대로/);
  });
});

describe('화면의 말', () => {
  const base = answers('intermediate', 4);
  const programs = blocks(base, 'intermediate', 5);

  it('새 과정 카드 — 메인을 바꾼 것 · 돌아온 것을 따로, 보조 종목 줄에는 메인이 없다', () => {
    const away = mainSwapNames(mainSwapsBetween(programs[1]!, programs[2]!));
    assert.deepEqual(away[0], { from: '바벨 벤치프레스', to: '인클라인 바벨프레스', back: false });
    const news = mainSwapNews(away);
    assert.equal(news.length, 1);
    assert.equal(news[0]!.title, '먼저 하는 큰 운동도 바꿉니다');
    assert.match(news[0]!.note, /두 과정 뒤 다시 돌아옵니다/);
    const back = mainSwapNews(mainSwapNames(mainSwapsBetween(programs[3]!, programs[4]!)));
    assert.equal(back[0]!.title, '먼저 하는 큰 운동은 처음 종목으로 돌아옵니다');
    assert.deepEqual(back[0]!.rows[0], { from: '인클라인 바벨프레스', to: '바벨 벤치프레스', back: true });
    assert.match(back[0]!.note, /지난번 이 종목 기록에서 이어 갑니다/);
    const changes = programChanges(programs[1]!, programs[2]!);
    assert.ok(changes.some((change) => change.main && change.from === '바벨 벤치프레스' && change.to === '인클라인 바벨프레스'));
    assert.ok(changes.some((change) => !change.main), '보조 종목도 바뀐다');
    assert.deepEqual(mainSwapsBetween(programs[0]!, programs[1]!), []);
    assert.deepEqual(mainSwapsBetween(programs[2]!, programs[3]!), []);
  });

  it('가볍게 하는 주(과정이 바뀌기 바로 전 주) 한 줄 — 그날 메인이 바뀌면 한 번, 짧게', () => {
    // 중급 — 5주 쌓고 6주째가 가볍게 하는 주. 2번째 과정 6주째
    const block = { ...startTraining({ today: '2026-11-02', level: 'intermediate' }), number: 2 };
    const deload = addDays(block.startedOn, 7 * 5 + 1);
    const weekTemplates = templatesForWeek(programs[1]!.templates, false);
    const day = varietyDayOf(weekTemplates[0]);
    const swaps = () => mainSwapNames(planMainSwaps(programs[1]!, base, 'intermediate', { block: 3 }));
    const line = varietyHint(block, deload, day, () => true, swaps);
    assert.equal(line, '다음 주부터 보조 종목을 새로 고르고 먼저 하는 큰 운동도 바꿉니다 · 바벨 벤치프레스 → 인클라인 바벨프레스 등');
    // 그날 메인이 안 바뀌면 예전 줄 그대로
    assert.equal(varietyHint(block, deload, day, () => true, () => []), '다음 주부터 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
    // 쌓는 주에는 메인 이야기를 하지 않는다
    const week1 = varietyHint(block, addDays(block.startedOn, 1), day, () => true, swaps);
    assert.ok(week1 && !/메인|큰 운동/.test(week1) && /그대로/.test(week1), String(week1));
    assert.equal(mainSwapHint([{ from: 'A', to: 'B', back: true }], false), '다음 주부터 먼저 하는 큰 운동은 처음 종목으로 돌아갑니다 · A → B');
    assert.equal(mainSwapNextLine([]), null);
  });

  it('프로그램 칸 — 메인이 바뀌는 프로그램만 한 마디 더, 두 문장', () => {
    const rotating = varietyRuleLine(true, true);
    assert.equal(rotating, '같은 부위를 주마다 다른 종목으로 번갈아 하고, 몇 주마다 종목을 새로 고릅니다. 먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 보고, 두 과정마다 비슷한 종목으로 바꿨다가 다시 돌아옵니다.');
    assert.equal(rotating.split('. ').length, 2);
    assert.equal(varietyRuleLine(true), '같은 부위를 주마다 다른 종목으로 번갈아 하고, 몇 주마다 종목을 새로 고릅니다. 먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 봅니다.');
    // 집(덤벨 · 매트) — 바꿀 짝이 없으면 그 말은 없다
    const home = answers('intermediate', 4, ['floor', 'dumbbells']);
    assert.equal(mainsRotate(buildProgram(home, 'intermediate'), home, 'intermediate'), false);
    assert.equal(mainsRotate(programs[2]!, base, 'intermediate'), true, '짝으로 하는 중이면 돌아올 것이니 참');
  });
});

describe('백업', () => {
  it('짝으로 하는 메인 기록은 백업으로 옮겨지고, 틀린 모양이면 그것만 버린다', () => {
    const variant = blocks(answers('intermediate', 4), 'intermediate', 3)[2]!;
    const read = (program: unknown) => {
      const result = readBackup(JSON.stringify({ 형식: BACKUP_FORMAT, 프로그램: program }));
      assert.ok(result.ok);
      return result.backup.program;
    };
    assert.deepEqual(read(variant)?.mainHomes, variant.mainHomes);
    const broken = read({ ...variant, mainHomes: { 'incline-barbell-press': 'no-such-lift' } });
    assert.ok(broken, '프로그램은 살린다');
    assert.equal(broken?.mainHomes, undefined);
  });
});

describe('카탈로그', () => {
  it('짝으로 새로 나올 수 있는 종목은 모두 이름이 있다(목소리 조각은 speech.test가 본다)', () => {
    const ids = new Set(Object.values(MAIN_FAMILIES).flat());
    for (const id of ids) assert.ok(EXERCISES.some((exercise) => exercise.id === id && exercise.name.length > 0), id);
  });
});
