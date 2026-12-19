import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { assignRepRanges, buildProgram, runOnboarding, type OnboardingAnswers } from '../onboarding.ts';
import { buildSession } from '../session.ts';
import { HEAVY_PULLS } from '../exercises.ts';
import { COMMON_EQUIPMENT_IDS, EQUIPMENT_CATALOG } from '../equipment.ts';
import { presetEquipment } from '../gymPresets.ts';

const EQUIPMENT_IDS = new Set(EQUIPMENT_CATALOG.map((item) => item.id));
import { EXERCISES } from '../exercises.ts';
import { levelProfile } from '../levels.ts';
import { exerciseById } from '../exercises.ts';
import { aggregateVolume } from '../volume.ts';
import { index } from './helpers.ts';
import type { Exercise } from '../types.ts';

function answers(overrides: Partial<OnboardingAnswers> = {}): OnboardingAnswers {
  return {
    selfReportedLevel: 'intermediate',
    monthsTraining: 18,
    bodyweightKg: 78,
    sex: 'male',
    daysPerWeek: 4,
    goals: ['hypertrophy'],
    gym: { equipmentIds: COMMON_EQUIPMENT_IDS },
    ...overrides,
  };
}

function exercisesOf(program: ReturnType<typeof buildProgram>): Exercise[] {
  return program.templates.flatMap((template) =>
    template.slots.map((slot) => exerciseById(slot.exerciseId) as Exercise),
  );
}

describe('runOnboarding', () => {
  it('설문 하나로 단계 · 헬스장 · 프로그램 · 첫 주까지 만든다', () => {
    const result = runOnboarding(answers());

    assert.equal(result.level.level, 'intermediate');
    assert.equal(result.lifter.bodyweightKg, 78);
    assert.equal(result.program.templates.length, 4);
    assert.equal(result.firstWeek.weekInBlock, 1);
    assert.ok(result.notes.length > 0);
  });

  it('과대 신고한 단계를 낮추고 이유를 남긴다', () => {
    const result = runOnboarding(answers({ selfReportedLevel: 'expert', monthsTraining: 3 }));

    assert.equal(result.level.level, 'beginner');
    assert.equal(result.level.adjusted, true);
    assert.ok(result.notes.some((note) => note.includes('3개월')));
  });

  it('단계가 블록 길이와 첫 주 목표 RIR을 정한다', () => {
    const beginner = runOnboarding(answers({ selfReportedLevel: 'beginner', monthsTraining: 2 }));
    const advanced = runOnboarding(answers({ selfReportedLevel: 'advanced', monthsTraining: 40 }));

    assert.equal(beginner.firstWeek.targetRir, levelProfile('beginner').startingRir);
    assert.ok(beginner.firstWeek.targetRir > advanced.firstWeek.targetRir);
  });

  it('기구가 부족하면 무엇을 더하면 되는지 알려준다', () => {
    const result = runOnboarding(answers({
      gym: { equipmentIds: ['floor', 'barbell-set', 'power-rack', 'bench-flat'] },
    }));
    // 아예 없는 부위는 무엇을 더하면 되는지, 한 가지뿐인 부위는 바꿔 가며 못 한다는 것
    assert.ok(result.notes.some((note) => /더하면 채워집니다|기구를 더 고르면/.test(note)), result.notes.join(' / '));
  });

  it('덤벨만 있는 집에서도 등 · 가슴 · 뒤허벅지 · 후면 어깨를 하고, 메인 자리는 복합 동작이다', () => {
    const result = runOnboarding(answers({ selfReportedLevel: 'beginner', monthsTraining: 3, daysPerWeek: 3, gym: { equipmentIds: ['floor', 'dumbbells'] } }));
    const all = exercisesOf(result.program);
    for (const muscle of ['back', 'chest', 'hamstrings', 'rearDelt'] as const) {
      assert.ok(all.some((exercise) => (exercise.contribution[muscle] ?? 0) >= 0.85), muscle);
    }
    for (const template of result.program.templates) {
      for (const slot of template.slots.filter((item) => item.role === 'primary')) {
        assert.ok(!['isolation', 'core'].includes(exerciseById(slot.exerciseId)!.pattern), `${template.name}: ${slot.exerciseId}`);
      }
    }
    // 바벨이 없는 집에 "바벨 스쿼트는 중급에 들어온다"고 하지 않는다
    assert.ok(!result.notes.some((note) => note.includes('바벨 백 스쿼트')), result.notes.join(' / '));
  });

  it('주 2회 전신은 가슴을 두 번 한다', () => {
    const program = buildProgram(answers({ daysPerWeek: 2 }), 'intermediate');
    for (const template of program.templates) {
      assert.ok(template.slots.some((slot) => (exerciseById(slot.exerciseId)!.contribution.chest ?? 0) >= 0.75), template.name);
    }
  });

  it('주의 문구는 짠 프로그램의 실제 볼륨으로 — 주 2회 가슴 미달이면 말한다', () => {
    const program = buildProgram(answers({ daysPerWeek: 2 }), 'intermediate');
    assert.match(program.caution ?? '', /주 2회.*최소 세트보다 가볍게 시작해/);
  });

  it('초보의 주 3회 이상은 "최소 세트 아래" 안내를 띄우지 않는다 — 처음 시작하는 정석이다', () => {
    const beginner = (days: number) => buildProgram(answers({
      selfReportedLevel: 'beginner', monthsTraining: 0, bodyweightKg: 58, sex: 'female', daysPerWeek: days,
    }), 'beginner');
    assert.equal(beginner(3).caution, undefined);
    assert.equal(beginner(4).caution, undefined);
    // 주 2회는 하루 더 내면 크게 달라진다는 말이 쓸모 있다 — 그대로 둔다
    assert.ok(beginner(2).caution);
  });
});

describe('초보에게 주지 않는 맨몸 동작', () => {
  const beginner = (equipmentIds: readonly string[], days = 3) => buildProgram(answers({
    selfReportedLevel: 'beginner', monthsTraining: 0, bodyweightKg: 58, sex: 'female', daysPerWeek: days,
    gym: { equipmentIds: [...equipmentIds] },
  }), 'beginner');

  it('파이크 푸시업을 주지 않는다 — 매트 · 밴드뿐인 집에서도', () => {
    for (const ids of [['floor'], ['floor', 'resistance-bands'], COMMON_EQUIPMENT_IDS]) {
      for (const days of [2, 3, 4]) {
        const ids_ = exercisesOf(beginner(ids, days)).map((exercise) => exercise.id);
        assert.ok(!ids_.includes('pike-push-up'), `${ids.join(',')} 주 ${days}회: ${ids_.join(', ')}`);
      }
    }
    // 중급은 그대로 받는다(머리 위로 미는 종목이 그것뿐인 집)
    const intermediate = buildProgram(answers({ daysPerWeek: 3, gym: { equipmentIds: ['floor'] } }), 'intermediate');
    assert.ok(exercisesOf(intermediate).some((exercise) => exercise.id === 'pike-push-up'));
  });

  it('기구가 거의 없어 자리가 비면 쉬운 맨몸 종목으로 채운다 — 매트뿐이어도 하루 4종목', () => {
    // 매트 + 밴드면 밴드 종목이 자리를 채워 채우기 종목이 거의 필요 없다
    for (const ids of [['floor'], ['floor', 'resistance-bands']]) {
      for (const days of [2, 3]) {
        const program = beginner(ids, days);
        for (const template of program.templates) {
          const list = template.slots.map((slot) => slot.exerciseId).join(', ');
          assert.ok(template.slots.length >= 4, `${ids.join(',')} 주 ${days}회 ${template.name}: ${list}`);
          // 같은 날 같은 부위 채우기 종목을 둘 넣지 않는다
          const fill = template.slots.filter((slot) => ['dead-bug', 'reverse-crunch'].includes(slot.exerciseId));
          assert.ok(fill.length <= 1, template.name);
          assert.equal(new Set(template.slots.map((slot) => slot.exerciseId)).size, template.slots.length, list);
        }
      }
    }
    // 매트뿐인 주 3회 전신 B — 전에는 런지 · 데드버그 두 종목이었다
    const floorB = beginner(['floor'], 3).templates.find((template) => template.name === '전신 B')!;
    assert.ok(floorB.slots.length >= 4, floorB.slots.map((slot) => slot.exerciseId).join(', '));
    const bands = exercisesOf(beginner(['floor', 'resistance-bands'])).map((exercise) => exercise.id);
    for (const id of ['band-row', 'band-lateral-raise', 'band-pull-apart']) assert.ok(bands.includes(id), bands.join(', '));
  });

  it('상체 채우기(인클라인 푸시업)는 미는 부위 자리가 있는 날에만 — 당기는 날 · 하체 날에는 넣지 않는다', () => {
    for (const ids of [['floor'], ['floor', 'kettlebells']]) {
      for (const days of [4, 5, 6]) {
        const program = buildProgram(answers({
          selfReportedLevel: 'beginner', monthsTraining: 0, bodyweightKg: 58, sex: 'female', daysPerWeek: days,
          gym: { equipmentIds: ids },
        }), 'beginner');
        for (const template of program.templates) {
          if (!/^풀|하체|레그/.test(template.name)) continue;
          assert.ok(!template.slots.some((slot) => ['incline-push-up', 'push-up'].includes(slot.exerciseId)),
            `${ids.join(',')} 주 ${days}회 ${template.name}: ${template.slots.map((slot) => slot.exerciseId).join(', ')}`);
        }
      }
    }
  });

  it('하체 채우기(글루트 브릿지)는 하체 자리가 있는 날에만, 이틀 연달아 넣지 않는다', () => {
    for (const days of [3, 4, 5, 6, 7]) {
      const program = buildProgram(answers({
        selfReportedLevel: 'beginner', monthsTraining: 0, bodyweightKg: 58, sex: 'female', daysPerWeek: days,
        gym: { equipmentIds: ['floor'] },
      }), 'beginner');
      const bridged = program.templates.map((template) => template.slots.some((slot) => slot.exerciseId === 'glute-bridge'));
      program.templates.forEach((template, index) => {
        if (/상체|푸시|풀$|^풀 /.test(template.name)) assert.ok(!bridged[index], `주 ${days}회 ${template.name}에 브릿지`);
        // 맨몸 스쿼트 · 한발 카프레이즈 채우기도 하체 종목이다 — 상체 날에는 없다
        if (/상체|푸시|풀$|^풀 /.test(template.name)) {
          assert.ok(!template.slots.some((slot) => ['bodyweight-squat', 'single-leg-calf-raise', 'glute-bridge'].includes(slot.exerciseId)),
            `주 ${days}회 ${template.name}: ${template.slots.map((slot) => slot.exerciseId).join(', ')}`);
        }
        if (index > 0) assert.ok(!(bridged[index] && bridged[index - 1]), `주 ${days}회 ${index}·${index + 1}일째 연달아 브릿지`);
      });
      assert.ok(bridged.filter(Boolean).length < program.templates.length, `주 ${days}회 매일 브릿지`);
    }
  });

  it('기구가 넉넉한 헬스장에는 채우기 종목을 끼우지 않는다', () => {
    const program = beginner(COMMON_EQUIPMENT_IDS);
    assert.ok(!exercisesOf(program).some((exercise) => exercise.id === 'dead-bug'));
  });

  it('상급 복근 동작(앱 휠 롤아웃 · 행잉 레그레이즈)은 초보 과정에 없다 — 같은 날 쉬운 복근 운동으로(초보 규칙 HARD_BODYWEIGHT)', () => {
    const gyms: Record<string, string[]> = { common: [...COMMON_EQUIPMENT_IDS], box: presetEquipment('crossfit'), home: ['floor', 'dumbbells', 'bench-flat', 'ab-wheel', 'pull-up-bar'] };
    const hard = ['ab-wheel-rollout', 'hanging-leg-raise'];
    const easyCore = new Set(['reverse-crunch', 'dead-bug', 'plank', 'crunch', 'cable-crunch', 'bird-dog', 'side-plank']);
    let cores = 0;
    for (const [name, equipmentIds] of Object.entries(gyms)) {
      for (const days of [2, 3, 4, 5]) {
        for (const goals of [['hypertrophy'], ['fatLoss'], ['strength'], ['conditioning']] as OnboardingAnswers['goals'][]) {
          const result = runOnboarding(answers({
            selfReportedLevel: 'beginner', monthsTraining: 1, bodyweightKg: 62, sex: 'female', daysPerWeek: days, goals, gym: { equipmentIds },
          }));
          assert.equal(result.level.level, 'beginner');
          for (const template of result.program.templates) {
            for (const slot of template.slots) {
              const ids = [slot.exerciseId, slot.alternate?.exerciseId].filter(Boolean) as string[];
              for (const id of ids) assert.ok(!hard.includes(id), `${name} 주 ${days}회 ${goals?.join()} ${template.name}: ${id}`);
              if (exerciseById(slot.exerciseId)?.pattern === 'core') {
                cores += 1;
                assert.ok(easyCore.has(slot.exerciseId), `${name} 주 ${days}회 ${template.name}: 복근 자리 ${slot.exerciseId}`);
              }
            }
          }
        }
      }
    }
    assert.ok(cores > 20, '복근 자리가 있는 경우를 봤다: ' + cores);
    // 첫 과정 첫날(주 3회 · 앱 휠이 있는 헬스장 · 감량) — 전에는 앱 휠 롤아웃이었다
    const dayOne = runOnboarding(answers({
      selfReportedLevel: 'beginner', monthsTraining: 1, bodyweightKg: 62, sex: 'female', daysPerWeek: 3, goals: ['fatLoss'], gym: { equipmentIds: [...COMMON_EQUIPMENT_IDS] },
    })).program.templates[0]!;
    const core = dayOne.slots.find((slot) => exerciseById(slot.exerciseId)?.pattern === 'core');
    assert.ok(core && easyCore.has(core.exerciseId), dayOne.slots.map((slot) => slot.exerciseId).join(', '));
    // 중급은 그대로 받는다 — 같은 헬스장 주 5회
    const intermediate = runOnboarding(answers({ daysPerWeek: 5, goals: ['fatLoss'], gym: { equipmentIds: presetEquipment('crossfit') } }));
    assert.ok(intermediate.program.templates.some((template) => template.slots.some((slot) => hard.includes(slot.exerciseId))));
  });

  it('글루트 햄 레이즈 · 풀업 · 친업은 대안이 있으면 초보에게 주지 않는다', () => {
    const everything = EQUIPMENT_CATALOG.map((item) => item.id);
    for (const days of [2, 3, 4, 5]) {
      for (const sex of ['female', 'male'] as const) {
        const program = buildProgram(answers({
          selfReportedLevel: 'beginner', monthsTraining: 0, bodyweightKg: 58, sex, daysPerWeek: days,
          gym: { equipmentIds: everything },
        }), 'beginner');
        const ids = exercisesOf(program).map((exercise) => exercise.id);
        for (const hard of ['glute-ham-raise', 'pull-up', 'chin-up']) {
          assert.ok(!ids.includes(hard), `주 ${days}회 ${sex}: ${hard}`);
        }
      }
    }
  });
});

describe('buildProgram', () => {
  it('주당 일수에 맞는 분할을 만든다', () => {
    for (const days of [2, 3, 4, 5, 6]) {
      const program = buildProgram(answers({ daysPerWeek: days }), 'intermediate');
      assert.equal(program.templates.length, days, `주 ${days}회`);
      assert.ok(program.templates.every((t) => t.slots.length >= 3));
    }
  });

  it('범위를 벗어난 일수는 붙잡아 준다', () => {
    assert.equal(buildProgram(answers({ daysPerWeek: 9 }), 'intermediate').templates.length, 7);
    assert.equal(buildProgram(answers({ daysPerWeek: 0 }), 'intermediate').templates.length, 1);
  });

  it('헬스장에 없는 종목은 넣지 않는다', () => {
    const minimal = ['floor', 'barbell-set', 'power-rack', 'bench-flat'];
    const program = buildProgram(answers({ gym: { equipmentIds: minimal } }), 'intermediate');

    for (const exercise of exercisesOf(program)) {
      assert.ok(
        ['barbell', 'bodyweight'].includes(exercise.equipment),
        `${exercise.name}(${exercise.equipment})은 이 구성에서 불가능하다`,
      );
    }
  });

  it('한 종목에 4세트를 넘기지 않는다', () => {
    const program = buildProgram(answers(), 'advanced');
    for (const template of program.templates) {
      for (const slot of template.slots) {
        assert.ok(slot.sets <= 4, `${slot.exerciseId} ${slot.sets}세트`);
        assert.ok(slot.sets >= 2);
      }
    }
  });

  it('한 세션에서 허리에 최대 부하를 거듭 싣지 않는다', () => {
    const program = buildProgram(answers({ daysPerWeek: 5 }), 'advanced');
    for (const template of program.templates) {
      const heavy = template.slots
        .map((slot) => exerciseById(slot.exerciseId) as Exercise)
        .filter((exercise) => (exercise.jointStress.lowBack ?? 0) >= 0.8);
      assert.ok(heavy.length <= 1, `${template.name}: ${heavy.map((e) => e.name).join(', ')}`);
    }
  });

  it('목표에 따라 반복 범위가 달라진다', () => {
    const strength = buildProgram(answers({ goals: ['strength'] }), 'advanced');
    const hypertrophy = buildProgram(answers({ goals: ['hypertrophy'] }), 'advanced');

    const firstOf = (p: ReturnType<typeof buildProgram>) => p.templates[0]!.slots[0]!.repRange;
    assert.ok(firstOf(strength).max < firstOf(hypertrophy).max);
  });

  it('통증이 보고된 관절에 부담이 큰 종목은 제외한다', () => {
    const program = buildProgram(
      answers({ pain: [{ joint: 'shoulder', score: 8 }] }),
      'intermediate',
    );
    for (const exercise of exercisesOf(program)) {
      assert.ok((exercise.jointStress.shoulder ?? 0) <= 0.3, exercise.name);
    }
  });

  it('통증 3~6점이어도 그 관절에 부담이 큰 종목(오늘이면 대체할 종목)은 처음부터 빼고 짠다', () => {
    const onboarded = runOnboarding(answers({ pain: [{ joint: 'knee', score: 5 }] }));
    for (const exercise of exercisesOf(onboarded.program)) {
      assert.ok((exercise.jointStress.knee ?? 0) < 0.6, `${exercise.name} 무릎 ${exercise.jointStress.knee}`);
    }
    // 하체는 부담이 덜한 종목으로 남는다 — 통째로 빠지지 않는다
    assert.ok(exercisesOf(onboarded.program).some((exercise) => (exercise.contribution.quads ?? 0) >= 0.7));
    const note = onboarded.notes.find((line) => line.includes('통증'));
    assert.ok(note?.includes('무릎') && note.includes('백 스쿼트'), note);
  });

  it('통증이 없거나 뺄 종목이 없으면 "뺐다"고 말하지 않는다', () => {
    assert.ok(!runOnboarding(answers()).notes.some((line) => line.includes('통증')));
    // 목 통증 3점 — 목에 부담이 큰 종목이 없으면 뺀 것도 없다
    const neck = runOnboarding(answers({ pain: [{ joint: 'neck', score: 3 }] }));
    const removed = EXERCISES.some((exercise) => (exercise.jointStress.neck ?? 0) >= 0.6);
    assert.equal(neck.notes.some((line) => line.includes('빼고 짰습니다')), removed);
  });

  it('생성된 프로그램의 주간 볼륨이 MEV 근처에서 시작한다', () => {
    const program = buildProgram(answers(), 'intermediate');
    const sessions = program.templates.map((template, i) => ({
      date: `2026-09-1${4 + i}`,
      sets: template.slots.flatMap((slot) =>
        Array.from({ length: slot.sets }, () => ({
          exerciseId: slot.exerciseId,
          weightKg: 50,
          reps: slot.repRange.max,
          rir: 2,
        })),
      ),
    }));

    const chest = aggregateVolume(sessions, index).chest;
    assert.ok(chest.effectiveSets >= 8, `가슴 ${chest.effectiveSets}세트`);
    assert.ok(chest.effectiveSets <= 20);
    assert.equal(chest.discountedSets, 0, '첫 프로그램이 세션당 상한을 넘지 않는다');
  });

  it('부위당 주 2회 이상 돌아가게 짠다', () => {
    const program = buildProgram(answers({ daysPerWeek: 4 }), 'intermediate');
    const daysHittingChest = program.templates.filter((template) =>
      template.slots.some((slot) => ((exerciseById(slot.exerciseId) as Exercise).contribution.chest ?? 0) >= 0.5),
    ).length;
    assert.ok(daysHittingChest >= 2, `가슴 주 ${daysHittingChest}회`);
  });
});

describe('주 7일', () => {
  it('7일째는 또 하나의 하드 세션이 아니라 보완일이다', () => {
    const program = buildProgram(answers({ daysPerWeek: 7 }), 'advanced');
    assert.equal(program.templates.length, 7);
    const last = program.templates[6]!;
    assert.match(last.name, /보완|가벼운/);
  });

  it('보완일은 관절 부담이 큰 복합 동작을 넣지 않는다', () => {
    const program = buildProgram(answers({ daysPerWeek: 7 }), 'advanced');
    const last = program.templates[6]!;
    for (const slot of last.slots) {
      const exercise = EXERCISES.find((item) => item.id === slot.exerciseId)!;
      assert.ok(
        exercise.pattern === 'isolation' || exercise.pattern === 'core' || exercise.pattern === 'carry',
        `${exercise.name}(${exercise.pattern})는 가벼운 날에 맞지 않는다`,
      );
    }
  });
});

describe('주 1~2회', () => {
  it('주 1회는 전신 한 번이다', () => {
    const program = buildProgram(answers({ daysPerWeek: 1 }), 'intermediate');
    assert.equal(program.templates.length, 1);
    assert.match(program.name, /주 1회/);
  });

  it('주 1회로 늘릴 수 있다고 말하지 않는다', () => {
    const program = buildProgram(answers({ daysPerWeek: 1 }), 'intermediate');
    assert.ok(program.caution, '한계를 말하지 않으면 사용자가 몇 달 뒤에 앱을 탓한다');
    assert.match(program.caution!, /지키는|최소 자극선/);
  });

  it('빠지는 부위 없이 전신을 돌린다', () => {
    const program = buildProgram(answers({ daysPerWeek: 1 }), 'intermediate');
    const slots = program.templates[0]!.slots.length;
    assert.ok(slots >= 5, `전신인데 슬롯이 ${slots}개뿐이다`);
  });

  it('일수가 충분하면 경고하지 않는다', () => {
    const program = buildProgram(answers({ daysPerWeek: 5 }), 'intermediate');
    assert.equal(program.caution, undefined);
  });
});

describe('buildProgram — 트레이너 기준 점검', () => {

  const cases: { label: string; days: number; level: 'beginner' | 'intermediate' | 'advanced' }[] = [
    { label: '초보 주2', days: 2, level: 'beginner' },
    { label: '초보 주3', days: 3, level: 'beginner' },
    { label: '중급 주4', days: 4, level: 'intermediate' },
    { label: '고급 주5', days: 5, level: 'advanced' },
    { label: '고급 주6', days: 6, level: 'advanced' },
  ];

  it('고립 종목이 같은 날 복합 종목보다 세트를 많이 받지 않는다', () => {
    for (const { label, days, level } of cases) {
      const program = buildProgram(answers({ daysPerWeek: days }), level);
      for (const template of program.templates) {
        const compound = template.slots
          .filter((slot) => exerciseById(slot.exerciseId)!.pattern !== 'isolation')
          .map((slot) => slot.sets);
        if (compound.length === 0) continue;
        const most = Math.max(...compound);
        for (const slot of template.slots) {
          if (exerciseById(slot.exerciseId)!.pattern !== 'isolation') continue;
          // 종아리는 대신 채워 줄 복합 종목이 없다 — 고립 한 세트 더(4세트)는 예외로 둔다
          if (exerciseById(slot.exerciseId)!.contribution.calves === 1) {
            assert.ok(slot.sets <= Math.max(most, 4), `${label} ${template.name}: ${slot.exerciseId} ${slot.sets}`);
            continue;
          }
          assert.ok(slot.sets <= most, `${label} ${template.name}: ${slot.exerciseId} ${slot.sets} > ${most}`);
        }
      }
    }
  });

  it('측면 삼각근 고립 세트가 이두 고립 세트보다 적지 않다', () => {
    for (const { label, days, level } of cases) {
      if (days < 3) continue;
      const program = buildProgram(answers({ daysPerWeek: days }), level);
      const setsFor = (muscle: 'sideDelt' | 'biceps') => program.templates
        .flatMap((template) => template.slots)
        .filter((slot) => {
          const exercise = exerciseById(slot.exerciseId)!;
          return exercise.pattern === 'isolation' && (exercise.contribution[muscle] ?? 0) >= 0.85;
        })
        .reduce((sum, slot) => sum + slot.sets, 0);
      assert.ok(setsFor('sideDelt') >= setsFor('biceps'), `${label}: 어깨 ${setsFor('sideDelt')} / 이두 ${setsFor('biceps')}`);
    }
  });

  it('초보에게는 첫 블록에 기술이 필요한 바벨 종목을 주지 않는다', () => {
    const technical = ['back-squat', 'front-squat', 'conventional-deadlift', 'sumo-deadlift',
      'stiff-leg-deadlift', 'good-morning', 'barbell-row', 'pendlay-row', 'barbell-overhead-press'];
    for (const days of [2, 3, 4]) {
      const program = buildProgram(answers({ daysPerWeek: days }), 'beginner');
      for (const exercise of exercisesOf(program)) {
        assert.ok(!technical.includes(exercise.id), `주 ${days}회: ${exercise.name}`);
      }
    }
  });

  it('기술 종목밖에 없는 헬스장이면 초보에게도 준다', () => {
    const minimal = ['floor', 'barbell-set', 'power-rack', 'bench-flat'];
    const program = buildProgram(answers({ daysPerWeek: 3, gym: { equipmentIds: minimal } }), 'beginner');
    assert.ok(exercisesOf(program).some((exercise) => exercise.id === 'back-squat'));
  });

  it('케이블이 있으면 킥백 · 컨센트레이션 컬을 고르지 않는다', () => {
    for (const { days, level } of cases) {
      const program = buildProgram(answers({ daysPerWeek: days }), level);
      for (const exercise of exercisesOf(program)) {
        assert.ok(!['triceps-kickback', 'concentration-curl'].includes(exercise.id), exercise.name);
      }
    }
  });

  it('세션이 한 시간 남짓을 넘기지 않는다', () => {
    for (const { label, days, level } of cases) {
      const program = buildProgram(answers({ daysPerWeek: days }), level);
      const limit = days <= 3 ? 16 : level === 'advanced' ? 20 : 18;
      for (const template of program.templates) {
        const total = template.slots.reduce((sum, slot) => sum + slot.sets, 0);
        assert.ok(total <= limit, `${label} ${template.name}: ${total}세트`);
      }
    }
  });

  it('주 2회 전신도 대퇴사두를 두 번 자극한다', () => {
    const program = buildProgram(answers({ daysPerWeek: 2 }), 'beginner');
    for (const template of program.templates) {
      assert.ok(
        template.slots.some((slot) => (exerciseById(slot.exerciseId)!.contribution.quads ?? 0) >= 0.85),
        `${template.name}에 대퇴사두 종목이 없다`,
      );
    }
  });

  it('하루에 고중량 하체 복합은 하나만 둔다', () => {
    for (const { label, days, level } of cases) {
      const program = buildProgram(answers({ daysPerWeek: days, goals: ['strength'] }), level);
      for (const template of program.templates) {
        const heavyLower = template.slots.filter((slot) => {
          const exercise = exerciseById(slot.exerciseId)!;
          return ['squat', 'hinge', 'lunge'].includes(exercise.pattern) && slot.repRange.max <= 6;
        });
        assert.ok(heavyLower.length <= 1, `${label} ${template.name}: ${heavyLower.map((s) => s.exerciseId).join(', ')}`);
      }
    }
  });

  it('초보에게 바벨 기본 종목이 나중에 들어온다고 알려준다', () => {
    const result = runOnboarding(answers({ selfReportedLevel: 'beginner', monthsTraining: 2, daysPerWeek: 3 }));
    assert.ok(result.notes.some((note) => note.includes('중급으로 다시 짤 때')));
  });
});

describe('buildProgram — 하체 구성 · 데드리프트 · 풀업', () => {
  const isCurl = (id: string) => {
    const exercise = exerciseById(id)!;
    return exercise.pattern === 'isolation' && (exercise.contribution.hamstrings ?? 0) >= 0.85;
  };
  const heavyHinge = (id: string) => {
    const exercise = exerciseById(id)!;
    return exercise.pattern === 'hinge' && (exercise.jointStress.lowBack ?? 0) >= 0.5;
  };

  it('주 5 · 6회 레그 날마다 레그컬이 있다 — 힌지만으로는 뒤허벅지가 덜 자란다', () => {
    for (const days of [5, 6]) {
      for (const level of ['intermediate', 'advanced'] as const) {
        const program = buildProgram(answers({ daysPerWeek: days }), level);
        for (const template of program.templates.filter((item) => item.name.startsWith('레그'))) {
          assert.ok(template.slots.some((slot) => isCurl(slot.exerciseId)), `${days}회 ${level} ${template.name}`);
        }
      }
    }
  });

  it('하루에 허리를 많이 쓰는 힌지는 하나 — 데드리프트 뒤에 스티프 레그 데드를 붙이지 않는다', () => {
    const gyms = [COMMON_EQUIPMENT_IDS, ['floor', 'barbell-set', 'power-rack', 'bench-flat', 'dumbbells', 'pull-up-bar']];
    for (const equipmentIds of gyms) {
      for (const days of [2, 3, 4, 5, 6]) {
        const program = buildProgram(answers({ daysPerWeek: days, gym: { equipmentIds } }), 'intermediate');
        for (const template of program.templates) {
          const hinges = template.slots.filter((slot) => heavyHinge(slot.exerciseId)).map((slot) => slot.exerciseId);
          assert.ok(hinges.length <= 1, `${days}회 ${template.name}: ${hinges.join(', ')}`);
        }
      }
    }
  });

  it('데드리프트는 4~6회(근력이면 3~5회)이고, 블록 끝에도 여유를 2개는 남긴다', () => {
    const program = buildProgram(answers({ daysPerWeek: 4 }), 'intermediate');
    const slots = program.templates.flatMap((template) => template.slots).filter((slot) => HEAVY_PULLS.has(slot.exerciseId));
    assert.ok(slots.length > 0, '주 4회 하체 B에 데드리프트가 있어야 이 시험이 뜻이 있다');
    for (const slot of slots) assert.deepEqual(slot.repRange, { min: 4, max: 6 });
    const strength = buildProgram(answers({ daysPerWeek: 4, goals: ['strength'] }), 'intermediate');
    for (const slot of strength.templates.flatMap((template) => template.slots).filter((item) => HEAVY_PULLS.has(item.exerciseId))) {
      assert.deepEqual(slot.repRange, { min: 3, max: 5 });
    }
    const day = program.templates.find((template) => template.slots.some((slot) => HEAVY_PULLS.has(slot.exerciseId)))!;
    const plan = { ...runOnboarding(answers()).firstWeek, targetRir: 1, weekInBlock: 1 };
    const planned = buildSession({ template: day, date: '2026-09-21', plan, history: [], index });
    for (const item of planned.exercises) {
      const floor = HEAVY_PULLS.has(item.exercise.id) ? 2 : 1;
      assert.ok(item.sets.every((set) => set.targetRir === floor), `${item.exercise.name} ${item.sets[0]!.targetRir}`);
    }
  });

  it('데드리프트 전날에는 허리를 많이 쓰는 로우를 두지 않는다', () => {
    const program = buildProgram(answers({ daysPerWeek: 4 }), 'intermediate');
    program.templates.forEach((template, d) => {
      const next = program.templates[d + 1];
      if (!next?.slots.some((slot) => HEAVY_PULLS.has(slot.exerciseId))) return;
      for (const slot of template.slots) {
        assert.ok((exerciseById(slot.exerciseId)!.jointStress.lowBack ?? 0) < 0.7, `${template.name} ${slot.exerciseId}`);
      }
    });
  });

  it('중급부터는 고블릿 스쿼트 · 케이블 풀스루를 메인으로 두지 않는다 — 레그프레스 · 힙 쓰러스트가 있으면', () => {
    const residence = ['dumbbells', 'bench-flat', 'bench-incline', 'leg-press-machine', 'smith-machine', 'cable-station', 'lat-pulldown-machine', 'leg-curl-machine', 'leg-extension-machine', 'floor']
      .filter((id) => EQUIPMENT_IDS.has(id));
    const program = buildProgram(answers({ daysPerWeek: 4, gym: { equipmentIds: residence } }), 'intermediate');
    for (const template of program.templates) {
      const main = template.slots.filter((slot) => slot.role === 'primary').map((slot) => slot.exerciseId);
      assert.ok(!main.includes('goblet-squat') && !main.includes('cable-pull-through'), `${template.name}: ${main.join(', ')}`);
    }
    // 초보에게 고블릿 스쿼트는 좋은 첫 스쿼트다
    const beginner = buildProgram(answers({ selfReportedLevel: 'beginner', monthsTraining: 2, daysPerWeek: 3 }), 'beginner');
    assert.ok(beginner.templates.some((template) => template.slots.some((slot) => slot.role === 'primary' && slot.exerciseId === 'goblet-squat')));
  });

  it('랫풀다운이 있으면 풀업보다 먼저 — 몇 개 되는지 모르는 처음이다. 철봉뿐이면 풀업', () => {
    const ids = (program: ReturnType<typeof buildProgram>) => program.templates.flatMap((template) => template.slots.map((slot) => slot.exerciseId));
    for (const level of ['beginner', 'intermediate'] as const) {
      assert.ok(!ids(buildProgram(answers({ daysPerWeek: 4 }), level)).includes('pull-up'), level);
    }
    const bar = buildProgram(answers({ daysPerWeek: 4, gym: { equipmentIds: ['floor', 'dumbbells', 'bench-flat', 'pull-up-bar'] } }), 'intermediate');
    assert.ok(ids(bar).some((id) => id === 'pull-up' || id === 'chin-up'));
  });
});

describe('buildProgram — 약점 부위 · 메인 종목', () => {
  const setsFor = (program: ReturnType<typeof buildProgram>, muscle: 'calves' | 'sideDelt') => program.templates
    .flatMap((template) => template.slots)
    .filter((slot) => (exerciseById(slot.exerciseId)!.contribution[muscle] ?? 0) >= 0.85)
    .reduce((sum, slot) => sum + slot.sets, 0);

  it('약점 부위는 자리와 세트를 더 받는다', () => {
    const plain = buildProgram(answers({ daysPerWeek: 5 }), 'advanced');
    const focused = buildProgram(answers({ daysPerWeek: 5, priorities: ['calves', 'sideDelt'] }), 'advanced');
    assert.ok(setsFor(focused, 'calves') > setsFor(plain, 'calves'));
    assert.ok(setsFor(focused, 'sideDelt') > setsFor(plain, 'sideDelt'));
    assert.ok(focused.weeklyTargets.calves! > plain.weeklyTargets.calves!);
  });

  it('약점 부위를 넣어도 세션 상한은 지킨다', () => {
    const program = buildProgram(answers({ daysPerWeek: 3, priorities: ['biceps', 'calves'] }), 'intermediate');
    for (const template of program.templates) {
      assert.ok(template.slots.reduce((sum, slot) => sum + slot.sets, 0) <= 16, template.name);
    }
  });

  it('약점은 두 개까지만 받는다', () => {
    const two = buildProgram(answers({ priorities: ['calves', 'biceps'] }), 'intermediate');
    const three = buildProgram(answers({ priorities: ['calves', 'biceps', 'traps'] }), 'intermediate');
    assert.deepEqual(three, two);
  });

  it('고른 메인 종목이 그 동작의 메인 자리에 들어간다', () => {
    const program = buildProgram(
      answers({ daysPerWeek: 4, mainLifts: { horizontalPush: 'incline-barbell-press' }, gym: { equipmentIds: [...COMMON_EQUIPMENT_IDS, 'bench-incline'] } }),
      'intermediate',
    );
    const first = program.templates[0]!.slots[0]!;
    assert.equal(first.exerciseId, 'incline-barbell-press');
    assert.equal(first.role, 'primary');
  });

  it('메인 자리가 없는 분할이면 그날 맨 앞 메인으로 올리고 다른 하체 메인은 내린다', () => {
    const program = buildProgram(answers({ daysPerWeek: 5, mainLifts: { hinge: 'conventional-deadlift' } }), 'advanced');
    const day = program.templates.find((template) => template.slots.some((slot) => slot.exerciseId === 'conventional-deadlift'))!;
    assert.equal(day.slots[0]!.exerciseId, 'conventional-deadlift');
    assert.equal(day.slots[0]!.role, 'primary');
    const heavyLower = day.slots.filter((slot) => slot.role === 'primary' &&
      ['squat', 'hinge', 'lunge'].includes(exerciseById(slot.exerciseId)!.pattern));
    assert.equal(heavyLower.length, 1);
  });

  it('헬스장에 없는 종목을 골랐으면 무시한다', () => {
    const minimal = ['floor', 'barbell-set', 'power-rack', 'bench-flat'];
    const program = buildProgram(answers({ gym: { equipmentIds: minimal }, mainLifts: { squat: 'hack-squat' } }), 'intermediate');
    assert.ok(!exercisesOf(program).some((exercise) => exercise.id === 'hack-squat'));
  });
});

describe('근력 목표의 반복 범위', () => {
  const primaries = (program: ReturnType<typeof buildProgram>) => program.templates.flatMap((template) =>
    template.slots.filter((slot) => slot.role === 'primary').map((slot) => ({ slot, exercise: exerciseById(slot.exerciseId)!, day: template.name })));
  const lowRep = (slot: { repRange: { max: number } }) => slot.repRange.max <= 6;

  it('4~6회는 양손 바벨 주 종목에만 — 덤벨 · 머신 · 한쪽씩 · 루마니안은 근력이어도 6~10회', () => {
    for (const days of [3, 4]) {
      const program = buildProgram(answers({ daysPerWeek: days, goals: ['strength'] }), 'intermediate');
      for (const { slot, exercise } of primaries(program)) {
        const barbell = exercise.equipment === 'barbell' && !exercise.unilateral &&
          !['romanian-deadlift', 'stiff-leg-deadlift', 'good-morning', 'hip-thrust', 'landmine-press'].includes(exercise.id);
        if (!barbell) assert.deepEqual(slot.repRange, { min: 6, max: 10 }, exercise.name);
        // 근력만이면 같은 동작의 두 번째 날은 가벼운 날(6~8회) — 무거운 날 · 가벼운 날
        else assert.ok(slot.repRange.max <= 8, `${exercise.name} ${slot.repRange.min}-${slot.repRange.max}`);
      }
      // 동작마다 한 번은 무겁게(6회 이하)
      const patterns = new Set(primaries(program).filter(({ exercise }) => exercise.equipment === 'barbell').map(({ exercise }) => exercise.pattern));
      for (const pattern of patterns) {
        assert.ok(primaries(program).some(({ slot, exercise }) => exercise.pattern === pattern && lowRep(slot)), pattern + ' 무거운 날이 없습니다');
      }
    }
  });

  it('근력만 — 종목마다 그 주 첫 등장은 무거운 날, 풀 날에는 세로 당기기가 남는다', () => {
    for (const days of [2, 3, 5, 6]) {
      for (const level of ['intermediate', 'advanced'] as const) {
        const program = buildProgram(answers({ daysPerWeek: days, goals: ['strength'] }), level);
        const seen = new Set<string>();
        for (const { slot, exercise, day } of primaries(program)) {
          if (exercise.equipment !== 'barbell' || exercise.unilateral || seen.has(exercise.id) || !lowRep(slot) && slot.repRange.max > 8) continue;
          const barbellMain = ['back-squat', 'front-squat', 'barbell-bench-press', 'barbell-overhead-press', 'barbell-row', 'conventional-deadlift'].includes(exercise.id);
          if (barbellMain) assert.ok(slot.repRange.max <= 6, `${days}일 ${day}: ${exercise.name} 첫 등장인데 ${slot.repRange.min}-${slot.repRange.max}`);
          seen.add(exercise.id);
        }
        const ids = program.templates.flatMap((template) => template.slots.map((item) => exerciseById(item.exerciseId)!));
        if (days >= 3) assert.ok(ids.some((exercise) => exercise.pattern === 'verticalPull'), `${days}일 ${level}: 세로 당기기가 없다`);
        for (const template of program.templates) {
          const rows = template.slots.filter((item) => slotIsPrimaryRow(item.exerciseId, item.role)).length;
          assert.ok(rows <= 1, `${days}일 ${template.name}: 메인 가로 당기기 ${rows}개`);
        }
      }
    }
  });

  it('근력 + 근비대면 동작마다 한 주에 한 번만 무겁게 — 같은 동작의 다른 날은 볼륨', () => {
    for (const days of [3, 4, 5]) {
      const program = buildProgram(answers({ daysPerWeek: days, goals: ['strength', 'hypertrophy'] }), 'intermediate');
      const heavy = primaries(program).filter(({ slot }) => lowRep(slot));
      const patterns = heavy.map(({ exercise }) => exercise.pattern);
      assert.equal(new Set(patterns).size, patterns.length, `${days}회 무거운 동작이 겹칩니다: ${heavy.map((h) => h.exercise.name).join(', ')}`);
      assert.ok(heavy.length >= 2, `${days}회 무거운 종목이 너무 적습니다`);
      for (const template of program.templates) {
        assert.ok(template.slots.filter((slot) => slot.role === 'primary' && lowRep(slot)).length <= 2, template.name);
      }
    }
  });

  it('초보가 근력을 고르면 바벨 주 종목도 5~8회 — 자세가 잡히기 전에 최대 근처로 몇 개만 하지 않는다', () => {
    const program = buildProgram(answers({ daysPerWeek: 3, goals: ['strength'] }), 'beginner');
    for (const { slot, exercise } of primaries(program)) {
      assert.ok(slot.repRange.min >= 4 && slot.repRange.max >= 6, `${exercise.name} ${slot.repRange.min}-${slot.repRange.max}`);
      if (!HEAVY_PULLS.has(exercise.id)) assert.ok(slot.repRange.min >= 5, `${exercise.name} ${slot.repRange.min}-${slot.repRange.max}`);
    }
  });

  it('근비대만이면 바뀐 게 없다 — 주 종목 6~10회', () => {
    const program = buildProgram(answers({ daysPerWeek: 4, goals: ['hypertrophy'] }), 'intermediate');
    for (const { slot, exercise } of primaries(program)) {
      if (HEAVY_PULLS.has(exercise.id)) continue;
      assert.deepEqual(slot.repRange, { min: 6, max: 10 }, exercise.name);
    }
  });

  it('이미 저장된 예전 프로그램도 반복 범위만 새 규칙으로 — 종목 · 세트는 그대로, 내 루틴은 손대지 않는다', () => {
    const fresh = buildProgram(answers({ daysPerWeek: 3, goals: ['strength', 'hypertrophy'] }), 'intermediate');
    const old = fresh.templates.map((template) => ({
      ...template,
      slots: template.slots.map((slot) => (slot.role === 'primary' ? { ...slot, repRange: { min: 4, max: 6 } } : slot)),
    }));
    const fixed = assignRepRanges(old, ['strength', 'hypertrophy'], 'intermediate');
    assert.deepEqual(fixed, fresh.templates);
    const mine = [{ ...old[0]!, fixed: true }];
    assert.deepEqual(assignRepRanges(mine, ['strength', 'hypertrophy'], 'intermediate'), mine);
  });
});

describe('기구 골고루 · 맨몸 섞기', () => {
  const kitOf = (id: string) => (exerciseById(id) as Exercise).equipment;

  it('주 3회부터 맨몸 종목이 들어가고, 하루를 한 가지 기구로 채우지 않는다', () => {
    for (const daysPerWeek of [3, 4, 5]) for (const level of ['beginner', 'intermediate'] as const) {
      const { program } = runOnboarding(answers({ daysPerWeek, selfReportedLevel: level }));
      const kits = exercisesOf(program).map((exercise) => exercise.equipment);
      assert.ok(kits.filter((kit) => kit === 'bodyweight').length >= (daysPerWeek >= 4 ? 2 : 1), `${daysPerWeek}회 ${level}`);
      for (const template of program.templates) {
        const counts = new Map<string, number>();
        for (const slot of template.slots) counts.set(kitOf(slot.exerciseId), (counts.get(kitOf(slot.exerciseId)) ?? 0) + 1);
        assert.ok(Math.max(...counts.values()) <= Math.ceil(template.slots.length / 2), `${template.name}: ${[...counts]}`);
      }
    }
  });

  it('초보에게는 딥스 · 행잉 레그레이즈를 먼저 넣지 않고, 플랭크처럼 버티는 동작은 횟수 칸에 넣지 않는다', () => {
    for (const daysPerWeek of [3, 4, 5]) {
      const { program } = runOnboarding(answers({ daysPerWeek, selfReportedLevel: 'beginner', monthsTraining: 2 }));
      const ids = program.templates.flatMap((template) => template.slots.map((slot) => slot.exerciseId));
      for (const hard of ['chest-dip', 'triceps-dip', 'hanging-leg-raise', 'plank', 'side-plank']) {
        assert.ok(!ids.includes(hard), `${daysPerWeek}회: ${hard}`);
      }
    }
  });

  it('무게를 못 올리는 맨몸 종목은 횟수를 넓게 잡는다', () => {
    let seen = 0;
    for (const daysPerWeek of [4, 5]) {
      const { program } = runOnboarding(answers({ daysPerWeek }));
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        if (slot.exerciseId !== 'push-up') continue;
        assert.deepEqual(slot.repRange, { min: 12, max: 20 });
        seen += 1;
      }
    }
    assert.ok(seen > 0);
  });
});

function slotIsPrimaryRow(id: string, role?: string): boolean {
  return role === 'primary' && exerciseById(id)?.pattern === 'horizontalPull';
}

describe('새 종목으로 짜는 집 · 초보 프로그램', () => {
  const woman = (equipmentIds: readonly string[], days: number, level: 'beginner' | 'intermediate' = 'beginner', priorities?: OnboardingAnswers['priorities']) =>
    buildProgram(answers({
      selfReportedLevel: level, monthsTraining: level === 'beginner' ? 0 : 18, bodyweightKg: 55, sex: 'female', daysPerWeek: days,
      gym: { equipmentIds: [...equipmentIds] }, priorities,
    }), level);
  const RESIDENCE = ['floor', 'bench-flat', 'dumbbells', 'bench-incline', 'cable-station', 'lat-pulldown-machine',
    'chest-press-machine', 'leg-press-machine', 'leg-extension-machine', 'leg-curl-machine', 'smith-machine'];

  it('처음 온 55kg 여성에게 바닥 푸시업 12~20회가 아니라 인클라인 푸시업을 준다', () => {
    for (const ids of [['floor'], ['floor', 'dumbbells'], RESIDENCE, COMMON_EQUIPMENT_IDS]) {
      for (const days of [2, 3, 4]) {
        const program = woman(ids, days);
        const slots = program.templates.flatMap((template) => template.slots);
        assert.ok(!slots.some((slot) => slot.exerciseId === 'push-up'), `${ids.length}개 기구 주 ${days}회`);
        const incline = slots.find((slot) => slot.exerciseId === 'incline-push-up');
        if (incline) assert.deepEqual(incline.repRange, { min: 8, max: 15 });
      }
    }
    // 매트뿐인 집에서는 인클라인 푸시업이 가슴 운동이다
    assert.ok(exercisesOf(woman(['floor'], 3)).some((exercise) => exercise.id === 'incline-push-up'));
    // 중급은 바닥 푸시업도 받는다
    assert.ok(exercisesOf(woman(['floor'], 3, 'intermediate')).some((exercise) => exercise.id === 'push-up'));
  });

  it('밴드뿐인 집에서도 등 · 측면 · 후면 삼각근 세트가 있다', () => {
    for (const days of [2, 3, 4]) {
      const program = woman(['floor', 'resistance-bands'], days);
      const volume = new Map<string, number>();
      for (const slot of program.templates.flatMap((template) => template.slots)) {
        const exercise = exerciseById(slot.exerciseId)!;
        for (const [muscle, value] of Object.entries(exercise.contribution)) {
          if (value >= 0.85) volume.set(muscle, (volume.get(muscle) ?? 0) + slot.sets);
        }
      }
      for (const muscle of ['back', 'sideDelt', 'rearDelt']) assert.ok((volume.get(muscle) ?? 0) > 0, `주 ${days}회 ${muscle}`);
    }
  });

  it('밴드 · 새 맨몸 종목은 횟수로 올리는 넓은 범위를 받는다', () => {
    const slots = woman(['floor', 'resistance-bands'], 3).templates.flatMap((template) => template.slots);
    const range = (id: string) => slots.find((slot) => slot.exerciseId === id)?.repRange;
    assert.deepEqual(range('band-row'), { min: 12, max: 20 });
    assert.deepEqual(range('band-pull-apart'), { min: 15, max: 25 });
    assert.deepEqual(range('bodyweight-squat'), { min: 12, max: 20 });
  });

  it('둔근을 고르면 엉덩이 고립 운동(킥백 · 어브덕션 · 브릿지)이 들어간다', () => {
    const NEIGHBORHOOD = [...RESIDENCE, 'barbell-set', 'ez-bar', 'power-rack', 'pull-up-bar', 'dip-station', 'pec-deck-machine'];
    const isolation = new Set(['machine-hip-abduction', 'machine-glute-kickback', 'cable-glute-kickback', 'glute-bridge']);
    const machines = new Set(['machine-hip-abduction', 'machine-glute-kickback', 'cable-glute-kickback']);
    let machineSeen = 0;
    for (const ids of [NEIGHBORHOOD, RESIDENCE, EQUIPMENT_CATALOG.map((item) => item.id), ['floor', 'dumbbells', 'bench-flat', 'bench-incline']]) {
      for (const days of [2, 3, 4, 5]) {
        for (const level of ['beginner', 'intermediate'] as const) {
          const all = exercisesOf(woman(ids, days, level, ['glutes', 'hamstrings'])).map((exercise) => exercise.id);
          assert.ok(all.some((id) => isolation.has(id)), `${ids.length}개 기구 주 ${days}회 ${level}: ${all.join(', ')}`);
          if (all.some((id) => machines.has(id))) machineSeen += 1;
        }
      }
    }
    assert.ok(machineSeen > 0);
  });

  it('무게 실은 스쿼트 · 런지를 한 날에는 맨몸판을 또 넣지 않는다', () => {
    for (const ids of [COMMON_EQUIPMENT_IDS, ['floor', 'dumbbells'], ['floor', 'kettlebells']]) {
      for (const days of [2, 3, 4, 5]) {
        for (const level of ['beginner', 'intermediate'] as const) {
          for (const template of woman(ids, days, level).templates) {
            const day = template.slots.map((slot) => exerciseById(slot.exerciseId)!);
            for (const light of day.filter((exercise) => ['bodyweight-squat', 'bodyweight-reverse-lunge'].includes(exercise.id))) {
              assert.ok(!day.some((other) => other.pattern === light.pattern && other.equipment !== 'bodyweight' && other.equipment !== 'band'),
                `${template.name}: ${day.map((exercise) => exercise.id).join(', ')}`);
            }
          }
        }
      }
    }
  });

  /*
   * 둔근을 고르면 자리가 하나 더 생겨 맨몸 스쿼트가 먼저 들어간 날에 고블릿 · 덤벨 스모 스쿼트가 뒤따라왔다.
   * 같은 동작의 두 판(워킹 런지 + 덤벨 리버스 런지, 푸시업 + 인클라인 푸시업)도 하루에 둘 다 들어갔다.
   */
  it('하루에 같은 동작을 두 번 넣지 않는다 — 맨몸판 · 무게판 어느 쪽이 먼저 와도', () => {
    const presets = {
      home: presetEquipment('home'), floor: ['floor'], matBand: ['floor', 'resistance-bands'], kb: ['floor', 'kettlebells'],
      residence: presetEquipment('residence'), franchise: presetEquipment('franchise'),
      unknown: presetEquipment('unknown'), crossfit: presetEquipment('crossfit'),
    };
    const sameMovement = [
      ['bodyweight-reverse-lunge', 'dumbbell-reverse-lunge', 'walking-lunge'],
      ['push-up', 'incline-push-up'],
      ['hip-thrust', 'dumbbell-hip-thrust', 'machine-hip-thrust'],
    ];
    // 무게 싣는 가슴 운동이 없는 곳(매트 · 케틀벨뿐)에서만 푸시업 바로 뒤 인클라인 푸시업(가벼운 마무리)을 허용한다
    const backOff = (ids: readonly string[], dayIds: readonly string[]) =>
      !ids.includes('dumbbells') && !ids.includes('barbell-set') &&
      dayIds.indexOf('incline-push-up') === dayIds.indexOf('push-up') + 1 && dayIds.indexOf('push-up') >= 0;
    for (const [name, ids] of Object.entries(presets)) {
      for (const days of [2, 3, 4, 5]) {
        for (const level of ['beginner', 'intermediate'] as const) {
          for (const priorities of [undefined, ['glutes']] as OnboardingAnswers['priorities'][]) {
            for (const template of woman(ids, days, level, priorities).templates) {
              const tag = `${name} 주 ${days}회 ${level} ${priorities?.join() ?? ''} ${template.name}`;
              const day = template.slots.map((slot) => exerciseById(slot.exerciseId)!);
              const dayIds = day.map((exercise) => exercise.id);
              assert.equal(new Set(dayIds).size, dayIds.length, `${tag}: ${dayIds.join(', ')}`);
              for (const group of sameMovement) {
                if (group.includes('push-up') && backOff(ids, dayIds)) continue;
                assert.ok(dayIds.filter((id) => group.includes(id)).length <= 1, `${tag}: ${dayIds.join(', ')}`);
              }
              for (const light of day.filter((exercise) => ['bodyweight-squat', 'bodyweight-reverse-lunge'].includes(exercise.id))) {
                assert.ok(!day.some((other) => other.pattern === light.pattern && other.equipment !== 'bodyweight' && other.equipment !== 'band'),
                  `${tag}: ${dayIds.join(', ')}`);
              }
            }
          }
        }
      }
    }
  });

  /*
   * 같은 동작 두 판이 부딪치면 먼저 고른 쪽이 남아, 둔근 자리의 맨몸 스쿼트 때문에 고블릿 스쿼트 · 불가리안 스플릿 스쿼트가 빠졌다.
   * 무게 싣는(어려운) 판을 남기고 가벼운 판을 다른 종목으로 바꾼다.
   */
  it('같은 동작이 부딪치면 무게 싣는 판을 남긴다 — 하체 날에 무게 실은 다리 운동이 빠지지 않는다', () => {
    const day = (ids: readonly string[], days: number, level: 'beginner' | 'intermediate', name: string) => {
      const template = woman(ids, days, level, ['glutes']).templates.find((item) => item.name === name)!;
      return template.slots.map((slot) => slot.exerciseId);
    };
    const LIGHT = ['bodyweight-squat', 'bodyweight-reverse-lunge', 'glute-bridge', 'incline-push-up'];
    for (const ids of [presetEquipment('home'), ['floor', 'dumbbells']]) {
      // 무게 실은 덤벨 스쿼트가 하나 남는다(고블릿 · 스모 둘 다는 아니다 — 아래 '덤벨 스쿼트 둘째 판' 테스트)
      const lowerB = day(ids, 4, 'intermediate', '하체 B');
      assert.equal(lowerB.filter((id) => ['goblet-squat', 'dumbbell-sumo-squat'].includes(id)).length, 1, lowerB.join(', '));
      assert.ok(!lowerB.includes('bodyweight-squat'), lowerB.join(', '));
      for (const days of [2, 3]) {
        const fullB = day(ids, days, 'intermediate', '전신 B');
        assert.ok(fullB.includes('dumbbell-sumo-squat'), `주 ${days}회: ${fullB.join(', ')}`);
      }
    }
    const kbLowerB = day(['floor', 'kettlebells'], 4, 'intermediate', '하체 B');
    assert.ok(kbLowerB.some((id) => ['goblet-squat', 'kettlebell-swing'].includes(id)), kbLowerB.join(', '));
    const FULL_HOME = ['floor', 'dumbbells', 'kettlebells', 'resistance-bands', 'plyo-box', 'foam-roller', 'ab-wheel',
      'bench-flat', 'bench-incline', 'pull-up-bar'];
    for (const ids of [presetEquipment('unknown'), presetEquipment('crossfit'), FULL_HOME]) {
      const lowerB = day(ids, 4, 'beginner', '하체 B');
      assert.ok(lowerB.filter((id) => LIGHT.includes(id)).length <= 1, lowerB.join(', '));
      // 무게 실은 런지(불가리안 · 덤벨 리버스 런지 …)가 들어간다 — 불가리안은 하체 A의 덤벨 스쿼트 둘째 판 자리로 가기도 한다
      assert.ok(lowerB.some((id) => {
        const exercise = exerciseById(id)!;
        return exercise.pattern === 'lunge' && exercise.equipment !== 'bodyweight';
      }), lowerB.join(', '));
    }
    // 덤벨 · 케틀벨이 있으면 어느 하체 날에도 무게 실은 스쿼트 · 힌지 · 런지가 하나는 있다
    for (const ids of [presetEquipment('home'), ['floor', 'kettlebells'], ['floor', 'dumbbells']]) {
      for (const days of [4, 5]) {
        for (const level of ['beginner', 'intermediate'] as const) {
          for (const priorities of [undefined, ['glutes']] as OnboardingAnswers['priorities'][]) {
            for (const template of woman(ids, days, level, priorities).templates) {
              if (!/하체|레그/.test(template.name)) continue;
              const loaded = template.slots.map((slot) => exerciseById(slot.exerciseId)!)
                .filter((exercise) => ['squat', 'hinge', 'lunge'].includes(exercise.pattern) && exercise.equipment !== 'bodyweight');
              assert.ok(loaded.length > 0, `${ids.join(',')} 주 ${days}회 ${level} ${template.name}: ${template.slots.map((slot) => slot.exerciseId).join(', ')}`);
            }
          }
        }
      }
    }
  });

  it('매트(+케틀벨)뿐인 집의 중급 상체 · 푸시 날도 네 종목 — 푸시업 뒤 인클라인 푸시업, 파이크 푸시업으로 채운다', () => {
    for (const ids of [['floor'], ['floor', 'kettlebells']]) {
      for (const days of [4, 5]) {
        for (const priorities of [undefined, ['glutes']] as OnboardingAnswers['priorities'][]) {
          for (const template of woman(ids, days, 'intermediate', priorities).templates) {
            if (!/상체|푸시/.test(template.name)) continue;
            const dayIds = template.slots.map((slot) => slot.exerciseId);
            const tag = `${ids.join(',')} 주 ${days}회 ${template.name}: ${dayIds.join(', ')}`;
            assert.ok(dayIds.length >= 4, tag);
            assert.equal(new Set(dayIds).size, dayIds.length, tag);
            // 인클라인 푸시업은 메인이 아니라 푸시업 바로 뒤의 가벼운 마무리다
            const incline = template.slots.find((slot) => slot.exerciseId === 'incline-push-up');
            if (incline) {
              assert.notEqual(incline.role, 'primary', tag);
              assert.equal(dayIds.indexOf('incline-push-up'), dayIds.indexOf('push-up') + 1, tag);
            }
          }
        }
      }
    }
    // 덤벨이 있으면 마무리로 인클라인 푸시업을 덧붙이지 않는다
    for (const template of woman(presetEquipment('home'), 4, 'intermediate').templates) {
      const dayIds = template.slots.map((slot) => slot.exerciseId);
      assert.ok(!(dayIds.includes('push-up') && dayIds.includes('incline-push-up')), dayIds.join(', '));
    }
  });

  it('덤벨이 있는 집의 중급에게 인클라인 푸시업을 가슴 메인으로 주지 않는다 — 덤벨 플로어 프레스', () => {
    for (const days of [3, 4, 5]) {
      for (const priorities of [undefined, ['glutes']] as OnboardingAnswers['priorities'][]) {
        for (const template of woman(presetEquipment('home'), days, 'intermediate', priorities).templates) {
          const main = template.slots.filter((slot) => slot.role === 'primary').map((slot) => slot.exerciseId);
          assert.ok(!main.includes('incline-push-up'), `주 ${days}회 ${template.name}: ${main.join(', ')}`);
        }
      }
    }
    const upperB = woman(presetEquipment('home'), 4, 'intermediate').templates.find((template) => template.name === '상체 B')!;
    assert.ok(upperB.slots.some((slot) => slot.role === 'primary' && slot.exerciseId === 'dumbbell-floor-press'),
      upperB.slots.map((slot) => slot.exerciseId).join(', '));
    // 매트뿐인 집의 중급은 바닥 푸시업이 메인이다 — 둘째 상체 날에도 인클라인으로 내려가지 않는다
    for (const template of woman(['floor'], 4, 'intermediate').templates) {
      const main = template.slots.filter((slot) => slot.role === 'primary').map((slot) => slot.exerciseId);
      assert.ok(!main.includes('incline-push-up'), `${template.name}: ${main.join(', ')}`);
    }
  });

  it('기구가 넉넉한 헬스장의 중급에게 맨몸 스쿼트를 메인 하체 대신 주지 않는다', () => {
    for (const days of [3, 4, 5]) {
      const ids = exercisesOf(buildProgram(answers({ daysPerWeek: days }), 'intermediate')).map((exercise) => exercise.id);
      assert.ok(!ids.includes('bodyweight-squat'), `주 ${days}회: ${ids.join(', ')}`);
    }
  });

  it('매트뿐인 집에서 "가슴 종목을 할 기구가 없다"고 하지 않는다 — 인클라인 푸시업을 하고 있다', () => {
    const result = runOnboarding(answers({
      selfReportedLevel: 'beginner', monthsTraining: 0, bodyweightKg: 55, sex: 'female', daysPerWeek: 3,
      gym: { equipmentIds: ['floor'] },
    }));
    const gear = result.notes.find((note) => note.includes('기구가 없어'));
    assert.ok(gear, result.notes.join(' / '));
    assert.ok(!gear!.includes('가슴'), gear);
  });
});

/*
 * 세 번째 점검(7,344개 프로그램)에서 남은 것 — 초보에게 미루는 종목이 바꿔 넣기 · 다시 고르기에서 새어 들어왔고,
 * 맨몸 스쿼트가 워킹 런지 옆에, 덤벨 스쿼트 두 판이 한 날에, 데드버그가 프레스 앞에 왔다.
 */
describe('buildProgram — 초보 제외 · 무릎 갈래 · 덤벨 스쿼트 둘 · 코어 순서', () => {
  const build = (equipmentIds: readonly string[], level: 'beginner' | 'intermediate' | 'advanced', days: number,
    priorities: OnboardingAnswers['priorities'] = [], goal: 'hypertrophy' | 'strength' | 'fatLoss' = 'hypertrophy', sex: 'female' | 'male' = 'female') =>
    buildProgram(answers({
      selfReportedLevel: level, monthsTraining: level === 'beginner' ? 1 : level === 'intermediate' ? 18 : 48,
      bodyweightKg: 70, sex, daysPerWeek: days, goals: [goal], gym: { equipmentIds: [...equipmentIds] }, priorities,
    }), level);
  const dayOf = (program: ReturnType<typeof buildProgram>, name: string) =>
    program.templates.find((template) => template.name === name)!.slots.map((slot) => slot.exerciseId);
  const DB_KB = ['floor', 'dumbbells', 'kettlebells'];
  const HOMES: Record<string, readonly string[]> = {
    home: presetEquipment('home'), dbOnly: ['floor', 'dumbbells'], dbKb: DB_KB, kb: ['floor', 'kettlebells'],
    homeFull: ['floor', 'dumbbells', 'kettlebells', 'resistance-bands', 'plyo-box', 'foam-roller', 'ab-wheel', 'bench-flat', 'bench-incline', 'pull-up-bar'],
    dbBench: ['floor', 'dumbbells', 'bench-flat'], crossfit: presetEquipment('crossfit'), unknown: presetEquipment('unknown'),
  };

  it('레그컬 기계가 있는 헬스장의 초보 하체 B에 글루트 햄 레이즈를 주지 않는다 — 벨트 스쿼트가 들어간 날도', () => {
    for (const goal of ['hypertrophy', 'fatLoss'] as const) {
      for (const sex of ['female', 'male'] as const) {
        const lowerB = dayOf(build(presetEquipment('franchise'), 'beginner', 4, ['quads'], goal, sex), '하체 B');
        const tag = `${goal} ${sex}: ${lowerB.join(', ')}`;
        assert.ok(!lowerB.includes('glute-ham-raise'), tag);
        assert.ok(lowerB.some((id) => id === 'seated-leg-curl' || id === 'lying-leg-curl'), tag);
      }
    }
    // 어느 헬스장 · 분할 · 약점에서도 레그컬이 되는 곳이면 초보에게 글루트 햄 레이즈 · 파이크 푸시업이 없다
    for (const preset of ['franchise', 'neighborhood', 'residence', 'unknown'] as const) {
      for (const days of [2, 3, 4, 5, 6]) {
        for (const priorities of [[], ['glutes'], ['quads'], ['hamstrings']] as OnboardingAnswers['priorities'][]) {
          for (const goal of ['hypertrophy', 'strength', 'fatLoss'] as const) {
            const ids = exercisesOf(build(presetEquipment(preset), 'beginner', days, priorities, goal)).map((exercise) => exercise.id);
            assert.ok(!ids.includes('glute-ham-raise') && !ids.includes('pike-push-up'), `${preset} 주 ${days}회 ${priorities} ${goal}: ${ids.join(', ')}`);
          }
        }
      }
    }
  });

  // 케틀벨 데드리프트(7차)가 생겨 초보의 무게 실은 힌지가 둘이 됐다 — 덤벨 루마니안 또는 케틀벨 데드리프트, 하루에 하나
  it('덤벨이 있으면 초보 하체 B 힌지는 케틀벨 스윙이 아니라 덤벨 루마니안 · 케틀벨 데드리프트 — 케틀벨뿐이면 케틀벨 데드리프트', () => {
    for (const goal of ['hypertrophy', 'strength', 'fatLoss'] as const) {
      const lowerB = dayOf(build(DB_KB, 'beginner', 4, ['glutes'], goal), '하체 B');
      const tag = `${goal}: ${lowerB.join(', ')}`;
      const hinges = lowerB.filter((id) => id === 'dumbbell-romanian-deadlift' || id === 'kettlebell-deadlift');
      assert.equal(hinges.length, 1, tag);
      assert.ok(!lowerB.includes('kettlebell-swing'), tag);
      // 워킹 런지 옆에 맨몸 스쿼트를 두지 않는다 — 같은 무릎 갈래
      assert.ok(!lowerB.includes('bodyweight-squat'), tag);
    }
    // 덤벨이 있는 곳의 초보에게는 어느 날에도 스윙이 없다
    for (const name of ['home', 'dbOnly', 'dbKb', 'homeFull', 'crossfit']) {
      for (const days of [2, 3, 4, 5, 6]) {
        for (const priorities of [[], ['glutes'], ['quads']] as OnboardingAnswers['priorities'][]) {
          const ids = exercisesOf(build(HOMES[name]!, 'beginner', days, priorities)).map((exercise) => exercise.id);
          assert.ok(!ids.includes('kettlebell-swing'), `${name} 주 ${days}회 ${priorities}: ${ids.join(', ')}`);
        }
      }
    }
    // 케틀벨뿐인 집 — 예전엔 스윙 말고 무게 실은 힌지가 없어 초보에게도 스윙이 들어왔다. 이제는 천천히 드는 케틀벨 데드리프트
    const kb = exercisesOf(build(HOMES.kb!, 'beginner', 4)).map((exercise) => exercise.id);
    assert.ok(kb.includes('kettlebell-deadlift'), kb.join(', '));
  });

  it('가벼운 맨몸 스쿼트 · 런지는 무게 실은 스쿼트 · 런지와 한 날에 두지 않는다 — 스쿼트 · 런지를 가리지 않고', () => {
    const LIGHT_KNEE = ['bodyweight-squat', 'bodyweight-reverse-lunge'];
    for (const [name, ids] of Object.entries({ ...HOMES, franchise: presetEquipment('franchise') })) {
      for (const days of [2, 3, 4, 5]) {
        for (const level of ['beginner', 'intermediate'] as const) {
          for (const priorities of [[], ['glutes'], ['quads']] as OnboardingAnswers['priorities'][]) {
            for (const goal of ['hypertrophy', 'strength'] as const) {
              for (const template of build(ids, level, days, priorities, goal).templates) {
                const day = template.slots.map((slot) => exerciseById(slot.exerciseId)!);
                const knee = day.filter((exercise) => exercise.pattern === 'squat' || exercise.pattern === 'lunge');
                const tag = `${name} 주 ${days}회 ${level} ${priorities} ${goal} ${template.name}: ${day.map((exercise) => exercise.id).join(', ')}`;
                assert.ok(!(knee.some((exercise) => LIGHT_KNEE.includes(exercise.id)) &&
                  knee.some((exercise) => exercise.equipment !== 'bodyweight' && exercise.equipment !== 'band')), tag);
              }
            }
          }
        }
      }
    }
  });

  it('덤벨 스쿼트 둘째 판(고블릿 + 덤벨 스모)을 한 날에 넣지 않는다 — 바벨 · 머신 스쿼트 둘은 그대로', () => {
    for (const [name, ids] of Object.entries(HOMES)) {
      for (const days of [2, 3, 4, 5, 6]) {
        for (const level of ['beginner', 'intermediate', 'advanced'] as const) {
          for (const priorities of [[], ['glutes'], ['quads']] as OnboardingAnswers['priorities'][]) {
            for (const template of build(ids, level, days, priorities).templates) {
              const day = template.slots.map((slot) => exerciseById(slot.exerciseId)!);
              const bell = day.filter((exercise) => exercise.pattern === 'squat' && exercise.equipment === 'dumbbell');
              assert.ok(bell.length <= 1, `${name} 주 ${days}회 ${level} ${priorities} ${template.name}: ${day.map((exercise) => exercise.id).join(', ')}`);
              // 둘째 판을 빼도 하루가 네 종목 아래로 줄지 않는다
              assert.ok(day.length >= Math.min(4, template.slots.length), template.name);
            }
          }
        }
      }
    }
    // 집 · 덤벨 중급 하체 B는 덤벨 스쿼트 하나에 런지 · 힌지
    for (const priorities of [['glutes'], ['quads']] as OnboardingAnswers['priorities'][]) {
      const lowerB = dayOf(build(presetEquipment('home'), 'intermediate', 4, priorities), '하체 B');
      assert.ok(lowerB.some((id) => exerciseById(id)!.pattern === 'lunge'), lowerB.join(', '));
      assert.ok(lowerB.includes('dumbbell-romanian-deadlift'), lowerB.join(', '));
    }
    // 기구 많은 헬스장의 백 스쿼트 + 핵 스쿼트는 건드리지 않는다
    const lowerA = dayOf(build(presetEquipment('franchise'), 'intermediate', 4, [], 'hypertrophy', 'male'), '하체 A');
    assert.ok(lowerA.includes('back-squat') && lowerA.includes('hack-squat'), lowerA.join(', '));
  });

  it('복근 · 코어 종목은 그날 마지막 — 데드버그가 파이크 푸시업 앞에 오지 않는다', () => {
    const upperB = dayOf(build(['floor', 'kettlebells'], 'intermediate', 4), '상체 B');
    // 등 자리는 슈퍼맨(매트 · 케틀벨뿐이라 당기기가 없다) — 데드버그는 여전히 맨 끝
    assert.deepEqual(upperB, ['push-up', 'incline-push-up', 'superman', 'dead-bug']);
    for (const [name, ids] of Object.entries({ ...HOMES, mat: ['floor'], franchise: presetEquipment('franchise') })) {
      for (const days of [1, 2, 3, 4, 5, 6]) {
        for (const level of ['beginner', 'intermediate'] as const) {
          for (const template of build(ids, level, days, ['glutes']).templates) {
            const patterns = template.slots.map((slot) => exerciseById(slot.exerciseId)!.pattern);
            const firstCore = patterns.indexOf('core');
            assert.ok(firstCore < 0 || patterns.slice(firstCore).every((pattern) => pattern === 'core'),
              `${name} 주 ${days}회 ${level} ${template.name}: ${template.slots.map((slot) => slot.exerciseId).join(', ')}`);
          }
        }
      }
    }
  });
});
