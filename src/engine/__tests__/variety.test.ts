import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  VARIETY_VERSION, assignRepRanges, buildProgram, fillAlternates, runOnboarding, TECHNICAL_LIFTS,
  type OnboardingAnswers, type TrainingProgram,
} from '../onboarding.ts';
import {
  alternatePartners, alternateWeek, alternationLine, hasAlternates, templatesForWeek, varietyDayOf, varietyHint, varietyRuleLine,
} from '../variety.ts';
import { blockStatus, changedExerciseCount, markDeload, programChanges, startTraining } from '../blocks.ts';
import { readBackup, BACKUP_FORMAT } from '../backup.ts';
import { COMMON_EQUIPMENT_IDS, availableExercises } from '../equipment.ts';
import { presetEquipment } from '../gymPresets.ts';
import { HEAVY_PULLS, exerciseById, isTimed, isUnloaded } from '../exercises.ts';
import { screenExercise } from '../pain.ts';
import { routineProgram } from '../routine.ts';
import { addDays } from '../volume.ts';
import { planWeekSets } from '../weekSets.ts';
import type { WeeklyPlan } from '../mesocycle.ts';
import type { SessionSlot, SessionTemplate } from '../session.ts';
import type { MovementPattern, MuscleGroup, PainReport, TrainingLevel } from '../types.ts';
import { index } from './helpers.ts';

/*
 * 운동이 지루하지 않게 — 다음 주에는 같은 부위를 다른 종목으로. 보조 · 고립 자리마다 격주로 번갈아 할 종목(메인은 그대로),
 * 홀수 · 짝수 주 고르기, 예전 프로그램 채우기, 사람이 정한 것이 먼저, 지금 바꾸기(메인은 그대로), 오늘 화면 · 프로그램 칸의 말.
 */
const GYMS: Record<string, readonly string[]> = {
  franchise: presetEquipment('franchise'),
  common: COMMON_EQUIPMENT_IDS,
  home: ['floor', 'dumbbells'],
  mat: ['floor'],
};
const LEVELS: TrainingLevel[] = ['beginner', 'intermediate', 'advanced'];

function answers(level: TrainingLevel, days: number, gym: string, over: Partial<OnboardingAnswers> = {}): OnboardingAnswers {
  return {
    selfReportedLevel: level, monthsTraining: level === 'beginner' ? 1 : level === 'intermediate' ? 14 : 40,
    bodyweightKg: 78, sex: 'male', daysPerWeek: days, goals: ['hypertrophy'], gym: { equipmentIds: GYMS[gym]! }, ...over,
  };
}

function everyCase(run: (program: TrainingProgram, level: TrainingLevel, days: number, gym: string) => void): void {
  for (const gym of Object.keys(GYMS)) for (const level of LEVELS) for (const days of [2, 3, 4, 5, 6]) {
    run(buildProgram(answers(level, days, gym), level), level, days, gym);
  }
}

function topMuscle(id: string): MuscleGroup {
  const exercise = exerciseById(id)!;
  return (Object.entries(exercise.contribution) as [MuscleGroup, number][]).sort((a, b) => b[1] - a[1])[0]![0];
}

const small = (id: string) => ['isolation', 'core'].includes(exerciseById(id)!.pattern);
/** 보조 자리의 짝이 들어갈 수 있는 동작 갈래 — 힌지는 힌지, 스쿼트 · 런지는 스쿼트 · 런지 */
const FAMILY: Partial<Record<MovementPattern, MovementPattern[]>> = {
  squat: ['squat', 'lunge'], lunge: ['squat', 'lunge'], hinge: ['hinge'], horizontalPush: ['horizontalPush'],
  verticalPush: ['verticalPush'], horizontalPull: ['horizontalPull'], verticalPull: ['verticalPull'], isolation: ['isolation'],
};
/** 기구만 다른 같은 동작(바벨 ↔ 덤벨 루마니안) */
const implementTwin = (a: string, b: string) => {
  const key = (id: string) => exerciseById(id)!.nameEn.toLowerCase()
    .replace(/\b(smith machine|barbell|dumbbell|smith|machine|cable|band|trx|kettlebell|bodyweight|seated|standing)\b/g, ' ')
    .replace(/[^a-z]+/g, ' ').trim();
  return a !== b && key(a) === key(b);
};
const stripped = (program: TrainingProgram): TrainingProgram => ({
  ...program,
  variety: undefined,
  templates: program.templates.map((template) => ({
    ...template, slots: template.slots.map(({ alternate: _drop, ...slot }) => slot),
  })),
});

describe('격주로 번갈아 할 종목 — 고르기', () => {
  it('보조 · 고립 자리에 붙는다 — 같은 근육을 비슷하게 쓰고, 원래 종목과 다르고, 같은 날 다른 종목과 겹치지 않는다', () => {
    let alternates = 0;
    let accessories = 0;
    everyCase((program, level, days, gym) => {
      const where = `${gym} ${level} ${days}`;
      assert.equal(program.variety, VARIETY_VERSION, where);
      for (const template of program.templates) {
        const dayIds = template.slots.map((slot) => slot.exerciseId);
        const dayAlternates = template.slots.flatMap((slot) => (slot.alternate ? [slot.alternate.exerciseId] : []));
        assert.equal(new Set(dayAlternates).size, dayAlternates.length, `${where} ${template.name}: 같은 날 격주 종목이 겹친다`);
        for (const slot of template.slots) {
          if (!slot.alternate) continue;
          alternates += 1;
          const label = `${where} ${template.name} ${slot.exerciseId} ↔ ${slot.alternate.exerciseId}`;
          assert.ok(slot.role === 'isolation' || slot.role === 'accessory', label);
          assert.notEqual(slot.alternate.exerciseId, slot.exerciseId, label);
          assert.ok(!dayIds.includes(slot.alternate.exerciseId), `${label}: 그날 이미 하는 종목`);
          const muscle = topMuscle(slot.exerciseId);
          const main = exerciseById(slot.exerciseId)!.contribution[muscle] ?? 0;
          const other = exerciseById(slot.alternate.exerciseId)!.contribution[muscle] ?? 0;
          assert.ok(other >= main - 0.15 - 1e-9, `${label}: ${muscle} ${main} → ${other}`);
          if (slot.role === 'isolation') assert.ok(other >= 0.85, `${label}: ${muscle} ${other}`);
          if (small(slot.exerciseId)) assert.ok(small(slot.alternate.exerciseId), `${label}: 작은 운동 자리에 큰 운동`);
          assert.ok(!isTimed(exerciseById(slot.exerciseId)!) && !isTimed(exerciseById(slot.alternate.exerciseId)!), `${label}: 초로 버티는 종목`);
          assert.ok(!HEAVY_PULLS.has(slot.alternate.exerciseId), `${label}: 바닥 데드리프트를 8~12회로`);
          assert.ok(slot.alternate.repRange.min >= 1 && slot.alternate.repRange.min <= slot.alternate.repRange.max, label);
          if (slot.role === 'accessory') accessories += 1;
        }
      }
    });
    assert.ok(alternates > 500, `격주 종목이 너무 적다: ${alternates}`);
    assert.ok(accessories > 150, `보조 자리 짝이 너무 적다: ${accessories}`);
  });

  it('보조 자리의 짝은 그 자리 동작 갈래 안에서 — 힌지는 힌지, 스쿼트 · 런지는 스쿼트 · 런지, 무게를 싣던 자리는 무게 싣는 종목', () => {
    let hinge = 0;
    let knee = 0;
    everyCase((program, level, days, gym) => {
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        if (slot.role !== 'accessory' || !slot.alternate) continue;
        const main = exerciseById(slot.exerciseId)!;
        const other = exerciseById(slot.alternate.exerciseId)!;
        const label = `${gym} ${level} ${days}: ${main.id} ↔ ${other.id}`;
        assert.ok(FAMILY[main.pattern]?.includes(other.pattern), `${label}: ${main.pattern} → ${other.pattern}`);
        if (!isUnloaded(main)) assert.ok(!isUnloaded(other), `${label}: 무게 싣던 자리에 맨몸`);
        // 그 자리 종목이 주로 쓰는 부위를 다 비슷하게 — 백 익스텐션(엉덩이 · 뒤허벅지) 짝이 힙 쓰러스트(엉덩이만)가 되지 않게
        const top = Math.max(...Object.values(main.contribution).map((value) => value ?? 0));
        for (const [muscle, value] of Object.entries(main.contribution) as [MuscleGroup, number][]) {
          if (value >= top - 0.1) assert.ok((other.contribution[muscle] ?? 0) >= value - 0.15 - 1e-9, `${label}: ${muscle}`);
        }
        if (main.pattern === 'hinge') hinge += 1;
        if (main.pattern === 'squat' || main.pattern === 'lunge') knee += 1;
      }
    });
    assert.ok(hinge >= 20 && knee >= 40, `힌지 ${hinge} · 스쿼트 · 런지 ${knee}`);
  });

  it('보조 자리는 기구만 바꾼 같은 동작보다 다른 종목이 먼저 — 큰 헬스장 중급의 루마니안 짝은 덤벨 루마니안이 아니다', () => {
    for (const days of [4, 5]) {
      const program = buildProgram(answers('intermediate', days, 'franchise'), 'intermediate');
      const rdl = program.templates.flatMap((template) => template.slots)
        .find((slot) => slot.role === 'accessory' && slot.exerciseId === 'romanian-deadlift');
      assert.ok(rdl?.alternate, `${days}: 루마니안 보조 자리에 짝이 없다`);
      assert.notEqual(rdl.alternate.exerciseId, 'dumbbell-romanian-deadlift', `${days}`);
      assert.equal(exerciseById(rdl.alternate.exerciseId)!.pattern, 'hinge');
    }
    // 큰 헬스장 · 보통 헬스장에서는 보조 자리 짝 대부분이 다른 종목이다
    let pairs = 0;
    let twins = 0;
    for (const gym of ['franchise', 'common']) for (const level of LEVELS) for (const days of [3, 4, 5, 6]) {
      for (const slot of buildProgram(answers(level, days, gym), level).templates.flatMap((template) => template.slots)) {
        if (slot.role !== 'accessory' || !slot.alternate) continue;
        pairs += 1;
        if (implementTwin(slot.exerciseId, slot.alternate.exerciseId)) twins += 1;
      }
    }
    assert.ok(pairs >= 40 && twins <= pairs * 0.1, `기구만 바꾼 짝 ${twins} / ${pairs}`);
  });

  it('메인 자리는 과정 내내 그대로 — 격주 종목이 없다', () => {
    everyCase((program) => {
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        if (slot.role === 'primary') assert.equal(slot.alternate, undefined, slot.exerciseId);
      }
      // 짝수 주에도 메인은 같은 종목
      const even = templatesForWeek(program.templates, true);
      program.templates.forEach((template, d) => template.slots.forEach((slot, i) => {
        if (slot.role === 'primary') assert.equal(even[d]!.slots[i]!.exerciseId, slot.exerciseId);
      }));
    });
  });

  it('그 헬스장 기구로 할 수 있는 종목만, 처음 설문의 통증으로 뺀 종목은 주지 않는다', () => {
    const pain: PainReport[] = [{ joint: 'shoulder', score: 5 }, { joint: 'knee', score: 4 }];
    for (const gym of Object.keys(GYMS)) for (const level of LEVELS) for (const days of [3, 4, 5]) {
      const program = buildProgram(answers(level, days, gym, { pain }), level);
      const reachable = new Set(availableExercises(GYMS[gym]!).map((exercise) => exercise.id));
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        if (!slot.alternate) continue;
        assert.ok(reachable.has(slot.alternate.exerciseId), `${gym}: ${slot.alternate.exerciseId} 기구가 없다`);
        const action = screenExercise(exerciseById(slot.alternate.exerciseId)!, pain).action;
        assert.ok(action !== 'stop' && action !== 'substitute', `${gym} ${level}: ${slot.alternate.exerciseId} ${action}`);
      }
    }
  });

  it('초보에게는 미루는 종목을 주지 않는다 — 파이크 푸시업 · 아직 안 배운 바벨 종목 · 한 개도 못 하는 맨몸 종목', () => {
    for (const gym of Object.keys(GYMS)) for (const days of [2, 3, 4, 5, 6]) for (const goals of [['hypertrophy'], ['strength']] as const) {
      const program = buildProgram(answers('beginner', days, gym, { goals: [...goals] }), 'beginner');
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        if (!slot.alternate) continue;
        const label = `${gym} ${days} ${goals}: ${slot.exerciseId} ↔ ${slot.alternate.exerciseId}`;
        assert.notEqual(slot.alternate.exerciseId, 'pike-push-up', label);
        assert.ok(!TECHNICAL_LIFTS.has(slot.alternate.exerciseId), label);
        assert.ok(!['chest-dip', 'triceps-dip', 'hanging-leg-raise', 'glute-ham-raise', 'pull-up', 'chin-up'].includes(slot.alternate.exerciseId), label);
      }
    }
  });

  it('초보에서 올라오는 중이면 배운 바벨 종목만 — 백 스쿼트를 배웠으면 백 스쿼트는 되고, 바벨 로우 · 스티프 레그는 아직', () => {
    let seen = 0;
    for (const gym of ['franchise', 'common']) for (const days of [3, 4, 5, 6]) {
      const program = buildProgram(answers('intermediate', days, gym), 'intermediate', { technicalIntroduced: ['back-squat'] });
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        if (!slot.alternate) continue;
        seen += 1;
        const id = slot.alternate.exerciseId;
        assert.ok(!TECHNICAL_LIFTS.has(id) || id === 'back-squat', `${gym} ${days}: ${slot.exerciseId} ↔ ${id}`);
      }
      // 다 배운 중급(제한 없음)은 스티프 레그 데드리프트 같은 바벨 종목도 짝이 될 수 있다
    }
    assert.ok(seen > 40);
    const free = buildProgram(answers('intermediate', 4, 'franchise'), 'intermediate');
    assert.ok(free.templates.flatMap((template) => template.slots).some((slot) => slot.alternate && TECHNICAL_LIFTS.has(slot.alternate.exerciseId)),
      '제한이 없으면 바벨 종목도 짝이 된다');
  });

  it('A · B 날의 같은 부위 자리는 같은 주에 다른 종목이다 — 다른 게 있으면(보조 · 고립 다)', () => {
    for (const gym of ['franchise', 'common']) for (const level of LEVELS) {
      const program = buildProgram(answers(level, 4, gym), level);
      for (const alternate of [false, true]) {
        const week = templatesForWeek(program.templates, alternate);
        for (const [a, b] of [[0, 2], [1, 3]] as const) {
          const byMuscle = new Map<MuscleGroup, string[][]>();
          [week[a]!, week[b]!].forEach((template, n) => {
            for (const slot of template.slots.filter((item) => item.role !== 'primary')) {
              const muscle = topMuscle(slot.exerciseId);
              const lists = byMuscle.get(muscle) ?? [[], []];
              lists[n]!.push(slot.exerciseId);
              byMuscle.set(muscle, lists);
            }
          });
          for (const [muscle, [one, two]] of byMuscle) {
            for (const id of one!) {
              assert.ok(!two!.includes(id), `${gym} ${level} ${alternate ? '짝수' : '홀수'} 주 ${week[a]!.name} · ${week[b]!.name} ${muscle}: 둘 다 ${id}`);
            }
          }
        }
      }
    }
  });

  it('짝수 주의 한 주 — 보조 · 고립 종목이 지난주(홀수 주)와 다르고, 한 주 안에서 같은 종목이 두 번 나오지 않는다(큰 헬스장)', () => {
    for (const level of LEVELS) for (const days of [3, 4, 5]) {
      const program = buildProgram(answers(level, days, 'franchise'), level);
      const odd = templatesForWeek(program.templates, false);
      const even = templatesForWeek(program.templates, true);
      const nonPrimary = (templates: readonly SessionTemplate[]) => templates.flatMap((template) => template.slots)
        .filter((slot) => slot.role !== 'primary').map((slot) => slot.exerciseId);
      // 주 5회는 측면 어깨 자리가 넷이라(상체 · 푸시 둘 · 풀) 레터럴 레이즈 판(덤벨 · 케이블 · 머신 · 밴드)이 모자라 겹칠 수 있다
      const evenIds = nonPrimary(even).filter((id) => days < 5 || topMuscle(id) !== 'sideDelt');
      assert.equal(new Set(evenIds).size, evenIds.length, `${level} ${days}: 짝수 주에 같은 종목이 두 번`);
      const changed = program.templates.flatMap((template, d) => template.slots.map((slot, i) => [slot, d, i] as const))
        .filter(([slot]) => slot.role !== 'primary')
        .filter(([, d, i]) => odd[d]!.slots[i]!.exerciseId !== even[d]!.slots[i]!.exerciseId).length;
      assert.ok(changed >= nonPrimary(odd).length - 3, `${level} ${days}: 바뀐 자리 ${changed} / ${nonPrimary(odd).length}`);
    }
  });

  it('될 수 있으면 이번 주 어디에도 없는 종목 — 큰 헬스장은 격주 종목 대부분이 새 종목이다', () => {
    const program = buildProgram(answers('intermediate', 4, 'franchise'), 'intermediate');
    const week = new Set(program.templates.flatMap((template) => template.slots.map((slot) => slot.exerciseId)));
    const pairs = program.templates.flatMap((template) => template.slots).filter((slot) => slot.alternate);
    const fresh = pairs.filter((slot) => !week.has(slot.alternate!.exerciseId));
    assert.ok(pairs.length >= 8 && fresh.length >= pairs.length - 2, `${fresh.length} / ${pairs.length}`);
  });

  it('반복 범위는 그 종목에 맞춘다 — 그 종목이 그 자리 메인일 때와 같은 칸, 스타일을 바꾸면 같이 바뀐다', () => {
    // 번갈아 할 종목을 그 자리 종목으로 놓고 매긴 반복 범위 — 밴드 · 맨몸 종목은 그 종목 칸(한발 카프레이즈 10~20회 ↔ 레그프레스 카프레이즈 10~15회)
    const expected = (templates: readonly SessionTemplate[], style: 'auto' | 'light') => assignRepRanges(
      templates.map((template) => ({
        ...template,
        slots: template.slots.map(({ alternate, ...slot }) => (alternate ? { ...slot, exerciseId: alternate.exerciseId } : slot)),
      })), ['hypertrophy'], 'intermediate', style);
    for (const gym of ['common', 'home']) {
      const program = buildProgram(answers('intermediate', 4, gym), 'intermediate');
      for (const style of ['auto', 'light'] as const) {
        const ranged = assignRepRanges(program.templates, ['hypertrophy'], 'intermediate', style);
        const want = expected(program.templates, style);
        let checked = 0;
        ranged.forEach((template, d) => template.slots.forEach((slot, i) => {
          if (!slot.alternate) return;
          checked += 1;
          assert.deepEqual(slot.alternate.repRange, want[d]!.slots[i]!.repRange, `${gym} ${style} ${slot.alternate.exerciseId}`);
        }));
        assert.ok(checked >= 4, `${gym} ${style}`);
        if (style === 'auto') assert.deepEqual(ranged, program.templates, '같은 규칙이면 그대로');
      }
    }
  });

  it('내 루틴에는 붙이지 않는다', () => {
    const base = buildProgram(answers('intermediate', 3, 'common'), 'intermediate');
    const routine = {
      days: base.templates.map((template) => ({
        name: template.name,
        slots: template.slots.map((slot) => ({ exerciseId: slot.exerciseId, sets: slot.sets, repRange: slot.repRange })),
      })),
    };
    const mine = routineProgram(routine, index);
    assert.ok(!hasAlternates(mine.templates));
    const filled = fillAlternates(mine, { equipmentIds: COMMON_EQUIPMENT_IDS, level: 'intermediate', goals: ['hypertrophy'] });
    assert.equal(filled, mine);
  });
});

describe('홀수 주 · 짝수 주', () => {
  it('쌓는 주 중 짝수 주만 번갈아 할 종목 — 가볍게 하는 주 · 과정이 끝난 주는 원래 종목', () => {
    assert.equal(alternateWeek({ stage: 'accumulation', weekInBlock: 1 }), false);
    assert.equal(alternateWeek({ stage: 'accumulation', weekInBlock: 2 }), true);
    assert.equal(alternateWeek({ stage: 'accumulation', weekInBlock: 3 }), false);
    assert.equal(alternateWeek({ stage: 'accumulation', weekInBlock: 4 }), true);
    // 중급은 5주 쌓고 6주차가 가볍게 하는 주 — 짝수 주여도 원래 종목
    assert.equal(alternateWeek({ stage: 'deload', weekInBlock: 6 }), false);
    assert.equal(alternateWeek({ stage: 'deload', weekInBlock: 7 }), false);
    assert.equal(alternateWeek({ stage: 'done', weekInBlock: 8 }), false);
  });

  it('블록 날짜로 — 1 · 3 · 5주차는 원래 종목, 2 · 4주차는 번갈아 할 종목, 피로로 일찍 가볍게 하는 주도 원래 종목', () => {
    const monday = '2026-11-30';
    const block = startTraining({ today: monday, level: 'intermediate' });
    const weeks = [0, 1, 2, 3, 4, 5].map((n) => alternateWeek(blockStatus(block, addDays(monday, 7 * n + 2))));
    assert.deepEqual(weeks, [false, true, false, true, false, false]);
    const early = markDeload(block, addDays(monday, 7 * 3 + 1));   // 4주차에 피로로 가볍게
    assert.equal(alternateWeek(blockStatus(early, addDays(monday, 7 * 3 + 2))), false);
  });

  it('짝수 주에는 보조 · 고립 자리만 바꿔 끼우고, 바꾼 자리는 원래 종목을 짝으로 든다 — 2주마다 같은 종목이 돌아온다', () => {
    const program = buildProgram(answers('intermediate', 4, 'common'), 'intermediate');
    const odd = templatesForWeek(program.templates, false);
    const even = templatesForWeek(program.templates, true);
    program.templates.forEach((template, d) => {
      template.slots.forEach((slot, i) => {
        assert.equal(odd[d]!.slots[i]!.exerciseId, slot.exerciseId);
        const swapped = even[d]!.slots[i]!;
        if (slot.alternate) {
          assert.equal(swapped.exerciseId, slot.alternate.exerciseId);
          assert.deepEqual(swapped.repRange, slot.alternate.repRange);
          assert.deepEqual(swapped.alternate, { exerciseId: slot.exerciseId, repRange: slot.repRange });
          assert.equal(swapped.sets, slot.sets);
        } else {
          assert.equal(swapped.exerciseId, slot.exerciseId);
        }
      });
    });
    // 짝은 어느 주든 "격주로 ○○와"
    const partners = alternatePartners(even[0]);
    for (const slot of program.templates[0]!.slots.filter((item) => item.alternate)) {
      assert.equal(partners[slot.alternate!.exerciseId], slot.exerciseId);
      assert.equal(alternatePartners(odd[0])[slot.exerciseId], slot.alternate!.exerciseId);
    }
    // 템플릿을 고치지 않는다
    assert.ok(program.templates[0]!.slots.some((slot) => slot.alternate));
    // 보조 자리도 바뀐다
    assert.ok(program.templates.some((template, d) => template.slots.some((slot, i) =>
      slot.role === 'accessory' && slot.alternate && even[d]!.slots[i]!.exerciseId === slot.alternate.exerciseId)));
  });
});

describe('세트는 그 자리가 지난주에 한 만큼에서', () => {
  const plan = {
    weekStart: '', phase: 'accumulation', weekInBlock: 2, targetRir: 2, intensityMultiplier: 1,
    fatigue: { score: 0, threshold: 5, deloadRecommended: false, signals: [] }, neglected: [], frequency: [], summary: '',
    volume: [{ muscle: 'quads', label: '', currentSets: 6, prescribedSets: 6, deltaSets: 0, zone: 'productive', zoneLabel: '', action: 'hold', rationale: '' }],
  } as unknown as WeeklyPlan;

  for (const role of ['isolation', 'accessory'] as const) {
    it(`짝수 주의 번갈아 할 종목(${role === 'isolation' ? '고립' : '보조'})은 지난주 원래 종목이 한 세트에서 출발한다 — 주마다 처음 세트로 돌아가지 않게`, () => {
      const program = buildProgram(answers('intermediate', 4, 'common'), 'intermediate');
      const even = templatesForWeek(program.templates, true);
      const odd = templatesForWeek(program.templates, false);
      const d = program.templates.findIndex((template) => template.slots.some((slot) => slot.role === role && slot.alternate));
      const i = program.templates[d]!.slots.findIndex((slot) => slot.role === role && slot.alternate);
      const slot = program.templates[d]!.slots[i]!;
      // 지난주 그 자리(원래 종목)를 템플릿보다 두 세트 더 했다
      const lastWeek = [{ date: '2026-12-01', sets: Array.from({ length: slot.sets + 2 }, () => ({ exerciseId: slot.exerciseId, weightKg: 8, reps: 12, rir: 2 })) }];
      const fresh = planWeekSets({ templates: even, plan, index });
      const carried = planWeekSets({ templates: even, plan, index, lastWeek });
      assert.equal(fresh[d]![i], slot.sets);
      assert.ok(carried[d]![i]! > slot.sets, `${carried[d]![i]} > ${slot.sets}`);
      // 그다음 홀수 주 — 지난주(짝 종목)에 한 세트에서 원래 종목이 출발한다
      const back = [{ date: '2026-12-08', sets: Array.from({ length: slot.sets + 2 }, () => ({ exerciseId: slot.alternate!.exerciseId, weightKg: 8, reps: 12, rir: 2 })) }];
      assert.ok(planWeekSets({ templates: odd, plan, index, lastWeek: back })[d]![i]! > slot.sets);
    });
  }
});

describe('예전 프로그램에 한 번 채우기', () => {
  it('지금 종목 · 세트 · 반복은 그대로, 비어 있던 보조 · 고립 자리에만 붙는다', () => {
    for (const gym of ['franchise', 'common', 'home']) for (const level of LEVELS) for (const days of [3, 4, 6]) {
      const built = buildProgram(answers(level, days, gym), level);
      const old = stripped(built);
      assert.ok(!hasAlternates(old.templates));
      const filled = fillAlternates(old, { equipmentIds: GYMS[gym]!, level, goals: ['hypertrophy'] });
      assert.equal(filled.variety, VARIETY_VERSION);
      filled.templates.forEach((template, d) => {
        assert.equal(template.slots.length, old.templates[d]!.slots.length);
        template.slots.forEach((slot, i) => {
          const was = old.templates[d]!.slots[i]!;
          assert.equal(slot.exerciseId, was.exerciseId);
          assert.equal(slot.sets, was.sets);
          assert.deepEqual(slot.repRange, was.repRange);
          assert.equal(slot.role, was.role);
          if (slot.alternate) assert.ok(slot.role === 'isolation' || slot.role === 'accessory');
        });
      });
      // 처음 짤 때와 같은 규칙이라 같은 종목이 붙는다
      assert.deepEqual(filled.templates, built.templates, `${gym} ${level} ${days}`);
      // 두 번 채워도 그대로
      assert.deepEqual(fillAlternates(filled, { equipmentIds: GYMS[gym]!, level, goals: ['hypertrophy'] }).templates, filled.templates);
    }
  });

  it('앞 판(고립 자리만 짝이 있던 프로그램) — 보조 자리에만 짝이 새로 붙고, 지금 종목 · 고립 자리 짝은 그대로', () => {
    let added = 0;
    for (const gym of ['franchise', 'common', 'home']) for (const level of LEVELS) for (const days of [3, 4, 5]) {
      const built = buildProgram(answers(level, days, gym), level);
      // 1판 — 보조 자리 짝을 지운다. 고립 자리 짝은 그 판이 고른 것(여기서는 지금 것을 그대로 쓴다)
      const v1: TrainingProgram = {
        ...built, variety: 1,
        templates: built.templates.map((template) => ({
          ...template,
          slots: template.slots.map((slot) => {
            if (slot.role !== 'accessory') return slot;
            const { alternate: _drop, ...rest } = slot;
            return rest;
          }),
        })),
      };
      const filled = fillAlternates(v1, { equipmentIds: GYMS[gym]!, level, goals: ['hypertrophy'] });
      assert.equal(filled.variety, VARIETY_VERSION);
      assert.equal(VARIETY_VERSION, 2);
      filled.templates.forEach((template, d) => template.slots.forEach((slot, i) => {
        const was = v1.templates[d]!.slots[i]!;
        const where = `${gym} ${level} ${days} ${template.name} ${slot.exerciseId}`;
        assert.equal(slot.exerciseId, was.exerciseId, where);
        assert.equal(slot.sets, was.sets, where);
        assert.deepEqual(slot.repRange, was.repRange, where);
        if (slot.role === 'isolation') assert.deepEqual(slot.alternate, was.alternate, `${where}: 고립 자리 짝이 바뀌었다`);
        if (slot.role === 'primary') assert.equal(slot.alternate, undefined, where);
        if (slot.role === 'accessory' && slot.alternate) {
          added += 1;
          // 이미 있는 고립 짝 · 그 주 종목과 겹치지 않는다(될 수 있으면)
          const others = filled.templates[d]!.slots.filter((item) => item !== slot)
            .flatMap((item) => [item.exerciseId, item.alternate?.exerciseId]);
          assert.ok(!others.includes(slot.alternate.exerciseId), `${where}: 그날 다른 자리와 겹친다`);
        }
      }));
      // 두 번 채워도 그대로
      assert.deepEqual(fillAlternates(filled, { equipmentIds: GYMS[gym]!, level, goals: ['hypertrophy'] }).templates, filled.templates);
    }
    assert.ok(added > 40, `보조 자리 짝 ${added}`);
  });

  it('멈춘 종목 처방으로 바꿔 넣은 종목 자리(keep)는 비워 둔다', () => {
    const built = stripped(buildProgram(answers('intermediate', 4, 'common'), 'intermediate'));
    const isolation = built.templates[0]!.slots.find((slot) => slot.role === 'isolation')!;
    const accessory = built.templates[0]!.slots.find((slot) => slot.role === 'accessory')!;
    const keep = [isolation.exerciseId, accessory.exerciseId];
    const filled = fillAlternates(built, { equipmentIds: COMMON_EQUIPMENT_IDS, level: 'intermediate', goals: ['hypertrophy'], keep });
    for (const slot of filled.templates.flatMap((template) => template.slots)) {
      if (keep.includes(slot.exerciseId)) assert.equal(slot.alternate, undefined);
    }
    assert.ok(hasAlternates(filled.templates));
  });

  it('백업 — 격주 종목이 없는 예전 프로그램도, 있는 프로그램도 읽고, 틀린 칸은 그 칸만 버린다', () => {
    const program = runOnboarding(answers('intermediate', 3, 'common')).program;
    const broken = JSON.parse(JSON.stringify(program)) as TrainingProgram;
    const flat = broken.templates.flatMap((template) => template.slots);
    const paired = flat.map((slot, i) => (slot.alternate ? i : -1)).filter((i) => i >= 0);
    assert.ok(paired.length >= 3);
    const [gone, wrong] = [paired[0]!, paired[1]!];
    flat[gone]!.alternate!.exerciseId = 'retired-exercise';
    (flat[wrong] as unknown as { alternate: unknown }).alternate = 'lateral-raise';
    const payload = (prog: unknown) => JSON.stringify({
      앱: '볼륨 코치', 형식: BACKUP_FORMAT, 내보낸시각: '2026-10-20T11:00:00.000Z', 설문: answers('intermediate', 3, 'common'), 프로그램: prog,
    });
    const read = readBackup(payload(broken));
    assert.ok(read.ok && read.backup.program, '프로그램은 그대로 쓴다');
    const kept = read.ok ? read.backup.program!.templates.flatMap((template) => template.slots) : [];
    const original = program.templates.flatMap((template) => template.slots);
    kept.forEach((slot, i) => {
      assert.equal(slot.exerciseId, original[i]!.exerciseId);
      if (i === gone || i === wrong) assert.equal(slot.alternate, undefined, `${i}번째 칸은 버린다`);
      else assert.deepEqual(slot.alternate, original[i]!.alternate);
    });
    const old = readBackup(payload(stripped(program)));
    assert.ok(old.ok && old.backup.program && !hasAlternates(old.backup.program.templates));
  });
});

describe('사람이 정한 것이 먼저', () => {
  const program = buildProgram(answers('intermediate', 4, 'common'), 'intermediate');
  const day = program.templates[0]!;
  const pair = day.slots.find((slot) => slot.alternate)!;

  it('뺀 종목 · 없는 기구 · 아픈 날(allow가 아니라고 하면) — 그 자리는 짝수 주에도 원래 종목, 번갈아 한다는 말도 빠진다', () => {
    const banned = pair.alternate!.exerciseId;
    const week = templatesForWeek(program.templates, true, (_main, other) => other !== banned);
    const slot = week[0]!.slots[day.slots.indexOf(pair)]!;
    assert.equal(slot.exerciseId, pair.exerciseId);
    assert.equal(slot.alternate, undefined);
    assert.equal(alternatePartners(week[0])[pair.exerciseId], undefined);
    // 다른 자리는 그대로 바뀐다
    assert.ok(week[0]!.slots.some((item, i) => item.exerciseId !== day.slots[i]!.exerciseId));
  });

  it('원래 종목을 뺐으면 번갈아 할 종목을 대신 넣지 않는다 — 원래 종목 그대로 두면 앱이 그 자리를 뺀다', () => {
    const week = templatesForWeek(program.templates, true, (main) => main !== pair.exerciseId);
    assert.equal(week[0]!.slots[day.slots.indexOf(pair)]!.exerciseId, pair.exerciseId);
  });

  it('같은 날 같은 종목이 두 번 나오게 되면(그 사이 다른 자리를 바꿨다) 원래 종목으로', () => {
    const other = day.slots.find((slot) => slot !== pair)!;
    const clash: SessionTemplate = {
      ...day,
      slots: day.slots.map((slot) => (slot === other ? { ...slot, exerciseId: pair.alternate!.exerciseId } : slot)),
    };
    const week = templatesForWeek([clash], true);
    assert.equal(week[0]!.slots[day.slots.indexOf(pair)]!.exerciseId, pair.exerciseId);
    const ids = week[0]!.slots.map((slot) => slot.exerciseId);
    assert.equal(new Set(ids).size, ids.length);
  });

  it('지금 앱에 없는 종목 · 틀린 칸 · 메인 자리의 짝 · 내 루틴의 날은 쓰지 않는다', () => {
    const odd: SessionSlot[] = [
      { exerciseId: 'lateral-raise', sets: 3, repRange: { min: 10, max: 15 }, role: 'isolation', alternate: { exerciseId: 'retired', repRange: { min: 10, max: 15 } } },
      { exerciseId: 'barbell-bench-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary', alternate: { exerciseId: 'dumbbell-bench-press', repRange: { min: 6, max: 10 } } },
    ];
    const week = templatesForWeek([{ name: '상체 A', slots: odd }], true);
    assert.deepEqual(week[0]!.slots.map((slot) => slot.exerciseId), ['lateral-raise', 'barbell-bench-press']);
    const fixed = { name: '내 루틴', fixed: true, slots: [{ ...pair }] };
    assert.equal(templatesForWeek([fixed], true)[0], fixed);
  });
});

describe('보조 종목 지금 바꾸기 · 과정이 바뀔 때', () => {
  it('메인은 그대로, 보조 · 작은 운동은 바뀌고, 지난 과정의 격주 종목도 될 수 있으면 피한다', () => {
    for (const gym of ['franchise', 'common']) for (const days of [3, 4, 5]) {
      const a = answers('intermediate', days, gym);
      const current = buildProgram(a, 'intermediate');
      const next = buildProgram(a, 'intermediate', { previous: current });
      current.templates.forEach((template, d) => template.slots.forEach((slot, i) => {
        if (slot.role === 'primary') assert.equal(next.templates[d]!.slots[i]!.exerciseId, slot.exerciseId, `${gym} ${days} ${template.name}`);
      }));
      assert.ok(programChanges(current, next).length >= 3, `${gym} ${days}`);
      const before = new Set(current.templates.flatMap((template) => template.slots)
        .flatMap((slot) => (slot.alternate ? [slot.exerciseId, slot.alternate.exerciseId] : [slot.exerciseId])));
      const brandNew = next.templates.flatMap((template) => template.slots)
        .filter((slot) => slot.role === 'isolation' && !before.has(slot.exerciseId));
      assert.ok(brandNew.length >= 1, `${gym} ${days}: 새 작은 운동이 하나도 없다`);
      // 보조 자리 짝도 새로 — 지난 과정에 하던 종목(메인 · 격주 짝)은 될 수 있으면 다시 짝으로 주지 않는다
      const accessoryPairs = next.templates.flatMap((template) => template.slots).filter((slot) => slot.role === 'accessory' && slot.alternate);
      const reused = accessoryPairs.filter((slot) => before.has(slot.alternate!.exerciseId));
      assert.ok(accessoryPairs.length >= 2 && reused.length <= Math.floor(accessoryPairs.length / 2), `${gym} ${days}: ${reused.length} / ${accessoryPairs.length}`);
      // 큰 헬스장에서는 작은 운동 자리에 큰 운동이 들어오지 않는다(바꿔 끼울 새 종목이 떨어져도)
      for (const slot of next.templates.flatMap((template) => template.slots)) {
        if (slot.role === 'isolation') assert.ok(small(slot.exerciseId), `${gym} ${days}: ${slot.exerciseId}`);
      }
    }
  });

  it('바뀐 종목은 같은 부위끼리 짝짓는다 — 순서만 바뀐 종목은 바뀐 것이 아니다', () => {
    const slot = (exerciseId: string, role: SessionSlot['role']): SessionSlot => ({ exerciseId, sets: 3, repRange: { min: 10, max: 15 }, role });
    const before: TrainingProgram = {
      name: 't', daysPerWeek: 1, weeklyTargets: {},
      templates: [{ name: '상체 A', slots: [slot('barbell-bench-press', 'primary'), slot('lateral-raise', 'isolation'), slot('triceps-pushdown', 'isolation')] }],
    };
    const after: TrainingProgram = {
      ...before,
      templates: [{ name: '상체 A', slots: [slot('barbell-bench-press', 'primary'), slot('skull-crusher', 'isolation'), slot('lateral-raise', 'isolation')] }],
    };
    assert.deepEqual(programChanges(before, after).map((change) => [change.from, change.to]),
      [[exerciseById('triceps-pushdown')!.name, exerciseById('skull-crusher')!.name]]);
  });

  it('바뀐 자리 한 줄에 격주 짝도 같이 — 과정이 바뀌면 보조 자리 하나에서 두 종목이 바뀐다', () => {
    const slot = (exerciseId: string, role: SessionSlot['role'], alternate?: string): SessionSlot => ({
      exerciseId, sets: 3, repRange: { min: 8, max: 12 }, role, ...(alternate ? { alternate: { exerciseId: alternate, repRange: { min: 8, max: 12 } } } : {}),
    });
    const name = (id: string) => exerciseById(id)!.name;
    const before: TrainingProgram = {
      name: 't', daysPerWeek: 1, weeklyTargets: {},
      templates: [{ name: '하체 A', slots: [
        slot('back-squat', 'primary'), slot('romanian-deadlift', 'accessory', 'stiff-leg-deadlift'),
        slot('leg-press', 'accessory', 'hack-squat'), slot('standing-calf-raise', 'isolation', 'seated-calf-raise'),
        slot('lying-leg-curl', 'isolation'),
      ] }],
    };
    const after: TrainingProgram = {
      ...before,
      templates: [{ name: '하체 A', slots: [
        slot('back-squat', 'primary'), slot('good-morning', 'accessory', 'cable-pull-through'),
        // 짝만 바뀐 자리 · 짝 순서만 바뀐 자리 · 새로 짝이 생긴 자리
        slot('leg-press', 'accessory', 'v-squat'), slot('seated-calf-raise', 'isolation', 'standing-calf-raise'),
        slot('lying-leg-curl', 'isolation', 'seated-leg-curl'),
      ] }],
    };
    const changes = programChanges(before, after);
    assert.deepEqual(changes, [
      { from: name('romanian-deadlift'), to: name('good-morning'), fromAlternate: name('stiff-leg-deadlift'), toAlternate: name('cable-pull-through') },
      { from: name('leg-press'), to: name('leg-press'), fromAlternate: name('hack-squat'), toAlternate: name('v-squat') },
      { from: name('lying-leg-curl'), to: name('lying-leg-curl'), toAlternate: name('seated-leg-curl') },
    ]);
    assert.equal(changedExerciseCount(changes), 4);
    // 짝이 없는 예전 소식(블록 소식에 저장된 것)도 그대로 센다
    assert.equal(changedExerciseCount([{ from: 'a', to: 'b' }]), 1);
  });

  it('실제 과정 바꾸기 — 보조 자리 줄마다 짝도 새로, 메인 줄은 없다', () => {
    const a = answers('intermediate', 4, 'franchise');
    const current = buildProgram(a, 'intermediate');
    const next = buildProgram(a, 'intermediate', { previous: current });
    const changes = programChanges(current, next);
    const mains = new Set(current.templates.flatMap((template) => template.slots).filter((slot) => slot.role === 'primary')
      .map((slot) => exerciseById(slot.exerciseId)!.name));
    assert.ok(changes.every((change) => !mains.has(change.from)), '메인이 바뀐 것으로 나온다');
    assert.ok(changes.filter((change) => change.toAlternate).length >= 6, JSON.stringify(changes));
    assert.ok(changedExerciseCount(changes) > changes.length);
  });
});

describe('말', () => {
  const block = startTraining({ today: '2026-11-30', level: 'intermediate' });
  const day = { name: '상체 A', primaries: ['바벨 벤치프레스', '랫 풀다운'], steady: [], alternates: true };

  it('홀수 주 — 다음 주 그날은 같은 부위를 다른 종목으로, 메인은 그대로(날짜는 말하지 않는다)', () => {
    assert.equal(varietyHint(block, '2026-12-01', day), '다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
    assert.equal(varietyHint(block, '2026-12-16', { ...day, name: '하체 B', primaries: ['컨벤셔널 데드리프트'] }),
      '다음 주 하체 ②는 같은 부위를 다른 종목으로 합니다 · 컨벤셔널 데드리프트는 그대로');
    // 번갈아 하지 않는 자리(플랭크 · 짝이 없는 자리)도 그대로라고 — 넷이 넘으면 셋까지와 "외 N개"("· 등은"은 부위 '등'으로 읽힌다)
    assert.equal(varietyHint(block, '2026-12-01', { ...day, steady: ['플랭크'] }),
      '다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운 · 플랭크는 그대로');
    assert.equal(varietyHint(block, '2026-12-01', { ...day, steady: ['푸시업', '플랭크'] }),
      '다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운 · 푸시업 외 1개는 그대로');
    assert.equal(varietyHint(block, '2026-12-01', { ...day, name: '레그', primaries: ['백 스쿼트'] }),
      '다음 주 하체는 같은 부위를 다른 종목으로 합니다 · 백 스쿼트는 그대로');
  });

  it('짝수 주 — 지난주와 다른 종목으로', () => {
    assert.equal(varietyHint(block, '2026-12-08', day), '지난주와 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
    assert.equal(varietyHint(block, '2026-12-22', day), '지난주와 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
  });

  it('그날 번갈아 하는 자리가 없으면(매트뿐인 집) 번갈아 하는 말은 없다 · 내 루틴(날이 없다)도 없다', () => {
    assert.equal(varietyHint(block, '2026-12-01', { ...day, alternates: false }), null);
    assert.equal(varietyHint(block, '2026-12-08', { ...day, alternates: false }), null);
    assert.equal(varietyHint(block, '2026-12-01', null), null);
    assert.equal(varietyDayOf({ name: '내 루틴', fixed: true, slots: [] }), null);
  });

  it('다음 주가 가볍게 하는 주 · 가볍게 하는 주 — 다음 과정에서 보조 종목을 새로 고른다(바뀌는 게 있을 때만)', () => {
    // 중급은 5주 쌓는다 — 5주차(홀수) 다음은 가볍게 하는 주라 번갈아 하지 않는다
    assert.equal(varietyHint(block, '2026-12-29', day), '가볍게 하는 주를 지나면 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
    assert.equal(varietyHint(block, '2027-01-06', day), '다음 주부터 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
    assert.equal(varietyHint(block, '2027-01-06', { ...day, steady: ['플랭크'] }), '다음 주부터 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
    assert.equal(varietyHint(block, '2027-01-06', day, () => false), null);
    assert.equal(varietyHint(block, '2026-12-29', day, () => false), null);
    assert.equal(varietyHint(block, '2027-01-12', day), null);
    // 초보는 6주 쌓는다 — 5주차 다음 6주차는 번갈아 하는 주
    const beginner = startTraining({ today: '2026-11-30', level: 'beginner' });
    assert.match(varietyHint(beginner, '2026-12-29', day)!, /^다음 주 상체 ①은/);
    // 피로로 일찍 가볍게 하는 주에 들어갔으면 그 주가 가볍게 하는 주
    assert.equal(varietyHint(markDeload(block, '2026-12-14'), '2026-12-15', day), '다음 주부터 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로');
  });

  it('그날 모습 — 메인 이름, 번갈아 하지 않는 자리, 번갈아 하는 자리가 있는지(그 주 템플릿에서)', () => {
    const program = buildProgram(answers('intermediate', 4, 'franchise'), 'intermediate');
    for (const alternate of [false, true]) {
      const week = templatesForWeek(program.templates, alternate);
      const seen = varietyDayOf(week[0])!;
      assert.equal(seen.name, '상체 A');
      assert.deepEqual(seen.primaries, program.templates[0]!.slots.filter((slot) => slot.role === 'primary').map((slot) => exerciseById(slot.exerciseId)!.name));
      assert.equal(seen.alternates, true);
    }
    // 매트뿐인 집도 복근 자리는 번갈아 한다 — 번갈아 하지 않는 자리는 그대로라고 말한다
    const mat = varietyDayOf(templatesForWeek(buildProgram(answers('intermediate', 4, 'mat'), 'intermediate').templates, false)[0])!;
    assert.ok(mat.steady.length >= 1);
  });

  it('프로그램 칸의 규칙 · 종목 줄의 짝 — 쉬운 말 두 문장, 조사까지', () => {
    assert.equal(varietyRuleLine(true), '같은 부위를 주마다 다른 종목으로 번갈아 하고, 몇 주마다 종목을 새로 고릅니다. 먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 봅니다.');
    assert.equal(varietyRuleLine(false), '몇 주마다 보조 종목을 새로 고릅니다. 먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 봅니다.');
    assert.equal(alternationLine('레터럴 레이즈'), '격주로 레터럴 레이즈와 번갈아 합니다');
    assert.equal(alternationLine('바벨 컬'), '격주로 바벨 컬과 번갈아 합니다');
    for (const line of [varietyRuleLine(true), varietyHint(block, '2026-12-01', day)!, varietyHint(block, '2027-01-06', day)!, alternationLine('프리처 컬')]) {
      assert.ok(!/블록|디로드|볼륨|RIR|메조|로테이션|\d+월|\d+일/.test(line), line);
    }
  });
});
