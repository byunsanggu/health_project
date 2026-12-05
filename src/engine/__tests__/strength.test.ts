import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  calibrateFromSet,
  suggestStartingLoad,
  workingWeightFor,
  type LifterProfile,
} from '../strength.ts';
import { DEFAULT_GYM, loadingFor } from '../gym.ts';
import { exerciseById } from '../exercises.ts';
import { index, session, sets } from './helpers.ts';
import type { Exercise } from '../types.ts';

const bench = exerciseById('barbell-bench-press') as Exercise;
const machinePress = exerciseById('machine-chest-press') as Exercise;
const inclineDb = exerciseById('incline-dumbbell-press') as Exercise;
const plank = exerciseById('plank') as Exercise;

const repRange = { min: 8, max: 12 };
const targetRir = 3;

function suggest(exercise: Exercise, args: Partial<Parameters<typeof suggestStartingLoad>[0]> = {}) {
  return suggestStartingLoad({
    exercise,
    repRange,
    targetRir,
    loading: loadingFor(exercise, DEFAULT_GYM),
    index,
    ...args,
  });
}

describe('workingWeightFor', () => {
  it('반복과 RIR이 많을수록 작업 중량이 낮아진다', () => {
    const heavy = workingWeightFor(100, 5, 1);
    const light = workingWeightFor(100, 15, 3);
    assert.ok(heavy > light);
    assert.ok(heavy < 100, '1RM보다는 가볍다');
  });
});

describe('suggestStartingLoad', () => {
  it('근거가 없으면 숫자를 지어내지 않는다', () => {
    const result = suggest(bench);
    assert.equal(result.weightKg, null);
    assert.equal(result.method, 'unknown');
    // 할 일을 말한다: 짐작이라는 것, 가볍게 해 보라는 것, 숫자를 눌러 고치라는 것
    assert.match(result.rationale, /짐작/);
    assert.match(result.rationale, /가볍게/);
    assert.match(result.rationale, /숫자를 눌러/);
  });

  it('짐작한 무게라고 말하고, 바꾸는 법까지 알려 준다 — 현장 용어 없이', () => {
    const history = [session('2026-09-14', sets('barbell-bench-press', 3, { weightKg: 90, reps: 8, rir: 2 }))];
    for (const result of [
      suggest(bench),
      suggest(plank, { profile: { bodyweightKg: 60, level: 'beginner' } }),
      suggest(bench, { profile: { bodyweightKg: 60, level: 'beginner', sex: 'female' } }),
      suggest(machinePress, { history }),
    ]) {
      assert.match(result.rationale, /짐작/, result.rationale);
      assert.match(result.rationale, /숫자를 눌러/, result.rationale);
      assert.doesNotMatch(result.rationale, /환산|탐색|RIR|1RM|반드시 확인|보수적/, result.rationale);
    }
  });

  it('체중과 경력에서 보수적인 출발점을 낸다', () => {
    const profile: LifterProfile = { bodyweightKg: 75, level: 'beginner', sex: 'male' };
    const result = suggest(bench, { profile });

    assert.equal(result.method, 'bodyweight-ratio');
    assert.ok(result.weightKg! >= 20 && result.weightKg! <= 50, `초급 75kg 남성에게 ${result.weightKg}kg`);
    assert.equal(result.confidence, 'low');
    assert.equal(result.needsCalibration, true);
  });

  it('경력이 올라가면 제안 중량도 올라간다', () => {
    const bw = 75;
    const beginner = suggest(bench, { profile: { bodyweightKg: bw, level: 'beginner' } }).weightKg!;
    const advanced = suggest(bench, { profile: { bodyweightKg: bw, level: 'advanced' } }).weightKg!;
    assert.ok(advanced > beginner);
  });

  it('여성 프로필에는 다른 기준선을 쓴다', () => {
    const male = suggest(bench, { profile: { bodyweightKg: 65, level: 'beginner', sex: 'male' } }).weightKg!;
    const female = suggest(bench, { profile: { bodyweightKg: 65, level: 'beginner', sex: 'female' } }).weightKg!;
    assert.ok(female < male);
    assert.ok(female >= 20, '빈 바보다 가볍게 제안하지는 않는다');
  });

  it('관련 종목 기록이 있으면 그쪽을 더 믿는다', () => {
    const history = [session('2026-09-14', sets('barbell-bench-press', 3, { weightKg: 90, reps: 8, rir: 2 }))];
    const result = suggest(machinePress, { history, profile: { bodyweightKg: 75, level: 'beginner' } });

    assert.equal(result.method, 'related-lift');
    assert.equal(result.confidence, 'medium');
    assert.match(result.rationale, /바벨 벤치프레스/);
    assert.ok(result.weightKg! > 40, '벤치 90kg×8을 하는 사람에게 너무 가볍지 않다');
  });

  it('덤벨 종목은 한쪽 무게로 환산한다', () => {
    const history = [session('2026-09-14', sets('barbell-bench-press', 3, { weightKg: 100, reps: 5, rir: 1 }))];
    const result = suggest(inclineDb, { history });

    assert.ok(result.weightKg! < 50, '양손 합계가 아니라 한쪽 무게여야 한다');
    assert.ok(result.weightKg! > 10);
  });

  it('추정으로 나온 값은 무엇이든 확인을 요구한다', () => {
    const history = [session('2026-09-14', sets('barbell-bench-press', 3, { weightKg: 90, reps: 8, rir: 2 }))];
    for (const result of [
      suggest(machinePress, { history }),
      suggest(bench, { profile: { bodyweightKg: 75, level: 'intermediate' } }),
    ]) {
      assert.equal(result.needsCalibration, true);
    }
  });

  it('환산표에 없는 종목은 모른다고 말한다', () => {
    const result = suggest(plank, { profile: { bodyweightKg: 75, level: 'intermediate' } });
    assert.equal(result.weightKg, null);
    assert.equal(result.method, 'unknown');
  });

  it('제안 중량은 그 헬스장에서 실제로 만들 수 있는 값이다', () => {
    const result = suggest(bench, { profile: { bodyweightKg: 80, level: 'intermediate' } });
    assert.equal((result.weightKg! - 20) % 2.5, 0);
  });
});

describe('calibrateFromSet', () => {
  it('탐색 세트 하나로 작업 중량을 확정한다', () => {
    const result = calibrateFromSet(
      { weightKg: 40, reps: 10, rir: 4 },
      { repRange, targetRir: 2 },
      loadingFor(bench, DEFAULT_GYM),
    );
    assert.ok(result.weightKg >= 37.5 && result.weightKg <= 45, `나온 값 ${result.weightKg}kg`);
    assert.ok(result.estimated1RM > 40);
    assert.match(result.rationale, /한 번에 들 힘 약/);
    assert.doesNotMatch(result.rationale, /RIR|1RM/, '화면에 나가는 말에 현장 용어를 쓰지 않는다');
  });

  it('같은 중량이라도 여유가 많았으면 더 무겁게 잡는다', () => {
    const easy = calibrateFromSet({ weightKg: 50, reps: 10, rir: 5 }, { repRange, targetRir: 2 });
    const hard = calibrateFromSet({ weightKg: 50, reps: 10, rir: 0 }, { repRange, targetRir: 2 });
    assert.ok(easy.weightKg > hard.weightKg);
  });

  it('추정표보다 탐색 세트가 우선한다', () => {
    // 체중 기준선은 이 사람을 과소평가한다 — 탐색 세트가 그걸 바로잡는다
    const estimated = suggest(bench, { profile: { bodyweightKg: 70, level: 'beginner' } }).weightKg!;
    const calibrated = calibrateFromSet(
      { weightKg: 80, reps: 10, rir: 3 },
      { repRange, targetRir: 3 },
      loadingFor(bench, DEFAULT_GYM),
    ).weightKg;
    assert.ok(calibrated > estimated);
  });
});

describe('작은 고립 종목 기록으로 큰 종목을 키우지 않는다', () => {
  it('케이블 레터럴 5kg(기계 최소) 한 번으로 초보 여성 덤벨 숄더프레스가 체중 기준보다 무거워지지 않는다', () => {
    const press = exerciseById('seated-dumbbell-press') as Exercise;
    const profile = { bodyweightKg: 55, level: 'beginner' as const, sex: 'female' as const };
    const plain = suggest(press, { profile, repRange: { min: 6, max: 10 }, targetRir: 4 });
    const afterLateral = suggest(press, {
      profile, repRange: { min: 6, max: 10 }, targetRir: 4,
      history: [session('2026-09-07', sets('cable-lateral-raise', 1, { weightKg: 5, reps: 12, rir: 4 }))],
    });
    assert.ok((afterLateral.weightKg ?? 0) <= (plain.weightKg ?? 0), `${afterLateral.weightKg} > ${plain.weightKg}`);
  });
});

describe('짝 종목의 첫 무게 — 다른 기구 사이도 할 수 있는 무게의 85%를 넘지 않는다', () => {
  /*
   * [기록한 종목, 무게, 횟수 → 처음 하는 종목, 목표 횟수, 남길 여유, 메인 짝(관련 종목)으로 짐작하는가, 허용 범위].
   * 범위는 그 기록이 보여 준 힘을 실제에 가까운 비율로 옮긴 작업 무게의 55%~85%(기구 칸 반올림 몫만 조금 넉넉히).
   * 예전 값: 원암 덤벨 로우 32kg → 체스트 서포티드 로우 62.5kg(할 수 있는 무게의 122%), 덤벨 루마니안 24kg → 루마니안 52.5kg(96%),
   * 덤벨 벤치 30kg → 바벨 벤치 77.5kg(93%), 레그프레스 160kg → 핵 스쿼트 80kg(95%), 덤벨 힙 쓰러스트 30kg → 힙 쓰러스트 72.5kg(92%).
   */
  const table: [string, number, number, string, number, number, boolean, [number, number]][] = [
    ['one-arm-dumbbell-row', 32, 10, 'chest-supported-row', 10, 2, true, [28, 44]],
    ['barbell-row', 60, 8, 'one-arm-dumbbell-row', 10, 2, false, [15.5, 24.5]],
    ['barbell-bench-press', 80, 8, 'incline-barbell-press', 10, 3, true, [33.5, 52.5]],
    ['dumbbell-bench-press', 30, 10, 'barbell-bench-press', 8, 2, true, [45.5, 71]],
    ['barbell-bench-press', 80, 8, 'dumbbell-bench-press', 10, 2, true, [16, 25]],
    ['conventional-deadlift', 140, 5, 'romanian-deadlift', 10, 3, true, [49.5, 77.5]],
    ['trap-bar-deadlift', 120, 5, 'conventional-deadlift', 6, 3, true, [59.5, 93]],
    ['back-squat', 100, 6, 'hack-squat', 10, 3, true, [51, 79.5]],
    ['leg-press', 160, 10, 'hack-squat', 10, 2, true, [46, 72]],
    ['dumbbell-romanian-deadlift', 24, 10, 'romanian-deadlift', 10, 2, true, [30, 46.5]],
    ['dumbbell-hip-thrust', 30, 12, 'hip-thrust', 10, 2, true, [43, 67.5]],
    ['standing-dumbbell-press', 16, 10, 'dumbbell-push-press', 8, 2, false, [11, 17.5]],
    ['barbell-overhead-press', 50, 6, 'seated-dumbbell-press', 10, 2, true, [10.5, 16]],
    ['kettlebell-deadlift', 24, 10, 'romanian-deadlift', 10, 2, false, [26, 40.5]],
    ['conventional-deadlift', 100, 5, 'kettlebell-deadlift', 10, 3, false, [18, 28]],
  ];

  for (const [from, kg, reps, to, max, rir, related, [lo, hi]] of table) {
    it(`${from} ${kg}kg × ${reps} → ${to}: ${lo}~${hi}kg`, async () => {
      const { mainSiblings } = await import('../mainVariants.ts');
      const exercise = exerciseById(to) as Exercise;
      const history = [session('2026-11-20', sets(from, 2, { weightKg: kg, reps, rir: 2 }))];
      const start = suggest(exercise, { history, repRange: { min: 6, max }, targetRir: rir, related: related ? mainSiblings(to) : undefined });
      assert.equal(start.method, 'related-lift');
      assert.ok(start.weightKg !== null && start.weightKg >= lo && start.weightKg <= hi, `${start.weightKg}kg`);
    });
  }

  it('원암 덤벨 로우 32kg × 10 — 체스트 서포티드 로우가 하던 덤벨 두 개 무게(64kg)를 넘지 않고 50kg 밑에서 시작한다', async () => {
    const { mainSiblings } = await import('../mainVariants.ts');
    const history = [session('2026-11-20', sets('one-arm-dumbbell-row', 3, { weightKg: 32, reps: 10, rir: 2 }))];
    for (const [max, rir] of [[10, 2], [8, 3], [12, 2]] as const) {
      const start = suggest(exerciseById('chest-supported-row') as Exercise, { history, repRange: { min: 6, max }, targetRir: rir, related: mainSiblings('chest-supported-row') });
      assert.ok(start.weightKg! < 50, `${max}회 여유 ${rir}: ${start.weightKg}kg`);
    }
  });

  it('보조 딥스 — 미는 힘으로 도움을 짐작한다 (어시스트 풀업처럼 체중에서 뺀 몫, 말도 "밀 수 있을 만큼")', () => {
    const dip = exerciseById('assisted-dip') as Exercise;
    for (const [profile, lo, hi] of [
      [{ bodyweightKg: 75, level: 'beginner', sex: 'male' }, 30, 45],
      [{ bodyweightKg: 80, level: 'intermediate', sex: 'male' }, 20, 35],
      [{ bodyweightKg: 58, level: 'beginner', sex: 'female' }, 35, 44],
    ] as const) {
      const start = suggest(dip, { profile });
      assert.ok(start.weightKg !== null && start.weightKg >= lo && start.weightKg <= hi, `${JSON.stringify(profile)}: 도움 ${start.weightKg}kg`);
      assert.match(start.rationale, /밀 수 있을 만큼/);
    }
    assert.match(suggest(exerciseById('assisted-pull-up') as Exercise, { profile: { bodyweightKg: 75, level: 'beginner' } }).rationale, /당길 수 있을 만큼/);
  });
});
