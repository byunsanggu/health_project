import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  CUSTOM_IMPLEMENTS, CUSTOM_NAME_MAX, CUSTOM_REGIONS, CUSTOM_TEMPLATES, cleanCustomName, createCustomExercise, customHasRecords,
  customImplementsFor, customNameProblem, customTemplateId, mergeCustomExercises, removeCustomExercise, renameCustomExercise,
  restoreCustomExercise, sanitizeCustomExercises, similarExercises, visibleCustomExercises, type CustomExercise,
} from '../customExercises.ts';
import {
  CONDITIONING_ONLY, EXERCISES, EXERCISE_AKA, MISSING_EXERCISE_NAME, buildExerciseIndex, exerciseById, exerciseLabel,
  exerciseQueryRank, isAssisted, isCustomId, isTimed, matchesExerciseQuery, setCustomExercises,
} from '../exercises.ts';
import { aggregateVolume } from '../volume.ts';
import { prescribeLoad } from '../load.ts';
import { lastTimeFor, screenOnly, beforeSetLines, forSpeech, COACH_STYLES, type CoachStyle } from '../coach.ts';
import { lastSessionFor } from '../lastTime.ts';
import { liftProgress, personalRecords } from '../progress.ts';
import { recapMostImproved, recapNewRecords } from '../recap.ts';
import { suggestStartingLoad } from '../strength.ts';
import { buildSession, primaryMuscle } from '../session.ts';
import { planNextWeek } from '../mesocycle.ts';
import { landmarksFor } from '../muscles.ts';
import { demoFor } from '../demos.ts';
import { mistakesFor, mistakeToWatch } from '../mistakes.ts';
import { setupFor } from '../setupGuide.ts';
import { exerciseGuideLines, restGuideLines } from '../coachGuide.ts';
import { restAnnounceLine, transitionLines, trimLine, warmupSetLine } from '../ptSession.ts';
import { speechCorpus } from '../speechCorpus.ts';
import { speechPieces } from '../speech.ts';
import { readBackup } from '../backup.ts';
import { crowdSignals } from '../crowd.ts';
import { swapChoices } from '../swap.ts';
import { sanitizeRoutine, routineProgram } from '../routine.ts';
import type { Exercise, SessionLog } from '../types.ts';

const fixed = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

function make(name: string, baseId: string, existing: CustomExercise[] = [], options = {}): CustomExercise {
  return createCustomExercise(name, baseId, existing, { random: Math.random, today: '2026-12-01', ...options });
}

afterEach(() => setCustomExercises([]));

describe('직접 만든 운동 — 만들기', () => {
  it('비슷한 운동에서 기여도 · 관절 부담 · 동작 · 기구 · 무게 칸 · 한쪽씩 · 세는 단위를 물려받는다', () => {
    const base = exerciseById('reverse-pec-deck')!;
    const mine = make('  펙덱   리어델트 ', 'reverse-pec-deck');
    assert.ok(isCustomId(mine.id) && /^custom-[a-z0-9]{6}$/.test(mine.id), mine.id);
    assert.equal(mine.name, '펙덱 리어델트');
    assert.equal(mine.custom, true);
    assert.equal(mine.baseId, 'reverse-pec-deck');
    assert.deepEqual(mine.contribution, base.contribution);
    assert.notEqual(mine.contribution, base.contribution, '기여도는 복사본이다(카탈로그를 건드리지 않는다)');
    assert.deepEqual(mine.jointStress, base.jointStress);
    assert.equal(mine.pattern, base.pattern);
    assert.equal(mine.equipment, base.equipment);
    assert.equal(mine.increment, base.increment);
    assert.equal(mine.createdAt, '2026-12-01');

    const lunge = make('한발 스텝 런지', 'walking-lunge');
    assert.equal(lunge.unilateral, true, '한쪽씩 하는 종목이면 한쪽씩');
    const both = make('와이드 레그프레스', 'leg-press');
    assert.equal(both.unilateral, undefined);
    const hold = make('벽 짚고 버티기', 'plank');
    assert.equal(hold.measure, 'seconds');
    assert.equal(isTimed(hold), true);
  });

  it('id는 겹치지 않는다 — 같은 난수가 와도 번호를 붙인다', () => {
    const one = createCustomExercise('첫 운동', 'leg-press', [], { random: fixed([0.1]) });
    const two = createCustomExercise('둘째 운동', 'leg-press', [one], { random: fixed([0.1]) });
    assert.notEqual(one.id, two.id);
    assert.ok(isCustomId(two.id));
  });

  it('비슷한 운동은 카탈로그 종목이어야 한다 — 직접 만든 운동 · 마무리 운동 전용 · 없는 id는 안 된다', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    assert.throws(() => make('또 다른', mine.id, [mine]));
    assert.throws(() => make('점핑', [...CONDITIONING_ONLY][0]!));
    assert.throws(() => make('없는', 'no-such-lift'));
  });

  it('이름은 다듬는다 — 빈칸 하나로, 보이지 않는 글자는 빼고, 30자까지', () => {
    assert.equal(cleanCustomName(' 케이블\t\n와이드   로우 '), '케이블 와이드 로우');
    assert.equal(cleanCustomName('펙덱⁨리어⁩델트​'), '펙덱리어델트');
    assert.equal(Array.from(cleanCustomName('가'.repeat(40))).length, CUSTOM_NAME_MAX);
    assert.equal(cleanCustomName(42), '');
  });

  it('부위 × 기구 → 대표 종목 — 다 카탈로그에 있고, 부위가 맞다', () => {
    const regionMuscles: Record<string, string[]> = {
      chest: ['chest'], back: ['back', 'traps'], shoulders: ['frontDelt', 'sideDelt', 'rearDelt'],
      arms: ['biceps', 'triceps', 'forearms'], legs: ['quads', 'hamstrings', 'glutes', 'calves'], core: ['abs'],
    };
    for (const region of CUSTOM_REGIONS) {
      const implementsHere = customImplementsFor(region.id);
      assert.ok(implementsHere.length >= 3, region.label);
      for (const implement of CUSTOM_IMPLEMENTS) {
        const id = customTemplateId(region.id, implement.id);
        if (!implementsHere.includes(implement.id)) { assert.equal(id, null); continue; }
        const exercise = exerciseById(id!);
        assert.ok(exercise && !exercise.custom && !CONDITIONING_ONLY.has(exercise.id), `${region.label} · ${implement.label}: ${id}`);
        assert.ok(regionMuscles[region.id]!.includes(primaryMuscle(exercise)!), `${region.label} · ${implement.label}: ${exercise.name}`);
        const kind = implement.id === 'bodyweight' ? 'bodyweight' : implement.id;
        assert.equal(exercise.equipment, kind, `${region.label} · ${implement.label}: ${exercise.name}는 ${exercise.equipment}`);
      }
    }
    assert.deepEqual(customImplementsFor('core'), ['machine', 'cable', 'bodyweight']);
    assert.ok(Object.keys(CUSTOM_TEMPLATES).length === CUSTOM_REGIONS.length);
    const generic = createCustomExercise('가슴 머신 (모름)', customTemplateId('chest', 'machine')!, [], { generic: true });
    assert.equal(generic.generic, true);
    assert.equal(generic.baseId, 'machine-chest-press');
  });
});

describe('직접 만든 운동 — 같은 이름 규칙', () => {
  it('카탈로그 이름(띄어쓰기 · 대소문자만 다른 것 포함)과 같으면 안 된다 — 그 종목을 알려 준다', () => {
    const a = customNameProblem('바벨벤치프레스');
    assert.equal(a?.kind, 'catalog');
    assert.equal(a?.kind === 'catalog' && a.exercise.id, 'barbell-bench-press');
    assert.equal(customNameProblem('Leg Press')?.kind, 'catalog', '영어 정식 이름도 같은 이름이다');
    assert.equal(customNameProblem('레그 프레스')?.kind, 'catalog');
  });

  it('다른 이름(사레레)은 막지 않는다 — "혹시 이 운동인가요?"가 먼저 묻는다', () => {
    assert.equal(customNameProblem('사레레'), null);
    assert.equal(similarExercises('사레레')[0]?.id, 'lateral-raise');
  });

  it('이미 만든 운동 · 지운 운동과 같으면 안 된다(바꿀 때 자기 자신은 빼고)', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    assert.equal(customNameProblem('펙덱리어델트', [mine])?.kind, 'custom');
    assert.equal(customNameProblem('펙덱 리어델트', [mine], mine.id), null);
    const gone = removeCustomExercise([mine], mine.id, true);
    assert.equal(customNameProblem('펙덱 리어델트', gone)?.kind, 'hidden');
    assert.throws(() => make('펙덱 리어델트', 'reverse-pec-deck', [mine]));
  });

  it('빈 이름 · 30자 넘는 이름은 안 된다', () => {
    assert.equal(customNameProblem('   ')?.kind, 'empty');
    assert.equal(customNameProblem('가'.repeat(31))?.kind, 'long');
    assert.equal(customNameProblem('가'.repeat(30)), null);
  });

  it('이름 바꾸기 — 같은 규칙, 기록은 id라 그대로', () => {
    const one = make('케이블 와이드 로우', 'seated-cable-row');
    const two = make('펙덱 리어델트', 'reverse-pec-deck', [one]);
    const list = [one, two];
    assert.throws(() => renameCustomExercise(list, one.id, '펙덱 리어델트'));
    assert.throws(() => renameCustomExercise(list, one.id, '시티드 케이블 로우'));
    const renamed = renameCustomExercise(list, one.id, '와이드 로우 머신');
    assert.equal(renamed.find((x) => x.id === one.id)?.name, '와이드 로우 머신');
    assert.equal(renamed.find((x) => x.id === one.id)?.baseId, 'seated-cable-row');
  });

  it('지우기 — 기록이 있으면 목록에서만 빼고, 없으면 정말 지운다. 다시 꺼낼 수 있다', () => {
    const one = make('펙덱 리어델트', 'reverse-pec-deck');
    const history: SessionLog[] = [{ date: '2026-12-01', sets: [{ exerciseId: one.id, weightKg: 30, reps: 12, rir: 2 }] }];
    assert.equal(customHasRecords(history, one.id), true);
    assert.equal(customHasRecords(history, 'custom-other'), false);
    const kept = removeCustomExercise([one], one.id, true);
    assert.equal(kept.length, 1);
    assert.equal(kept[0]!.hidden, true);
    assert.deepEqual(visibleCustomExercises(kept), []);
    assert.equal(removeCustomExercise([one], one.id, false).length, 0);
    assert.equal(restoreCustomExercise(kept, one.id)[0]!.hidden, undefined);
  });
});

describe('직접 만든 운동 — 찾기 · 다른 이름', () => {
  it('줄임말 표 — 정확히 치면 그 종목이 맨 위(0), 같은 줄임말이 두 종목에 걸리지 않는다', () => {
    const cases: [string, string][] = [
      ['벤치', 'barbell-bench-press'], ['랫풀', 'lat-pulldown'], ['랫풀다운', 'lat-pulldown'], ['레그익스텐션', 'leg-extension'],
      ['스쿼트', 'back-squat'], ['데드', 'conventional-deadlift'], ['풀업', 'pull-up'], ['턱걸이', 'pull-up'],
      ['사레레', 'lateral-raise'], ['사이드 레터럴 레이즈', 'lateral-raise'], ['덤벨 컬', 'dumbbell-curl'], ['덤벨컬', 'dumbbell-curl'],
      ['숄더프레스', 'seated-dumbbell-press'], ['레그컬', 'lying-leg-curl'], ['딥스', 'chest-dip'], ['펙덱', 'pec-deck'],
      ['푸쉬업', 'push-up'], ['래터럴 레이즈', 'lateral-raise'], ['렛풀다운', 'lat-pulldown'], ['힙스러스트', 'hip-thrust'],
    ];
    for (const [query, id] of cases) {
      const top = EXERCISES.filter((exercise) => exerciseQueryRank(exercise, query) === 0).map((exercise) => exercise.id);
      assert.deepEqual(top, [id], `"${query}" → ${top.join(', ')}`);
    }
    // 띄어쓰기는 무시한다
    assert.ok(matchesExerciseQuery(exerciseById('leg-extension')!, '레그 익스 텐션'));
    // 줄임말이 두 종목에 걸리면 "벤치"가 어디로 갈지 모른다 — 한 종목만
    const owners = new Map<string, string[]>();
    for (const [id, names] of Object.entries(EXERCISE_AKA)) {
      for (const name of names) owners.set(name, [...(owners.get(name) ?? []), id]);
    }
    for (const short of ['벤치', '랫풀', '스쿼트', '데드', '딥스', '펙덱', '레그컬', '숄더프레스', '풀다운']) {
      assert.equal(owners.get(short)?.length, 1, `${short}: ${owners.get(short)?.join(', ')}`);
    }
    for (const id of Object.keys(EXERCISE_AKA)) assert.ok(exerciseById(id), `다른 이름 표의 ${id}가 카탈로그에 없다`);
  });

  it('검색 순위 — 이름과 같다 < 그걸로 시작한다 < 들어 있다', () => {
    assert.equal(exerciseQueryRank(exerciseById('barbell-bench-press')!, '벤치'), 0);
    assert.equal(exerciseQueryRank(exerciseById('dumbbell-bench-press')!, '덤벨 벤'), 1);
    assert.equal(exerciseQueryRank(exerciseById('dumbbell-bench-press')!, '벤치'), 2);
    assert.equal(exerciseQueryRank(exerciseById('leg-press')!, '벤치'), -1);
    assert.equal(exerciseQueryRank(exerciseById('leg-press')!, ''), 2);
  });

  it('직접 만든 운동도 이름으로 찾는다', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    assert.ok(matchesExerciseQuery(mine, '펙덱'));
    assert.ok(matchesExerciseQuery(mine, '리어델트'));
    assert.equal(exerciseQueryRank(mine, '펙덱리어델트'), 0);
  });

  it('혹시 이 운동인가요? — 아주 가까운 것만, 셋까지', () => {
    assert.deepEqual(similarExercises('벤치').map((x) => x.id)[0], 'barbell-bench-press');
    assert.ok(similarExercises('벤치 프레스').some((x) => x.id === 'barbell-bench-press'));
    assert.ok(similarExercises('벤치 프레스').length <= 3);
    assert.deepEqual(similarExercises('렛풀다운').map((x) => x.id)[0], 'lat-pulldown');
    assert.ok(similarExercises('랫풀다운 머신').some((x) => x.id === 'lat-pulldown'));
    assert.ok(similarExercises('레그 익스텐숀').some((x) => x.id === 'leg-extension'), '한 글자 틀림');
    assert.deepEqual(similarExercises('펙덱 리어델트'), [], '카탈로그에 없는 운동 — 묻지 않고 바로 만든다');
    assert.deepEqual(similarExercises('하체 원숭이 머신'), []);
    // 만든 운동도 본다(지운 것은 아니다)
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    assert.deepEqual(similarExercises('펙덱리어델트', [mine]).map((x) => x.id), [mine.id]);
    assert.deepEqual(similarExercises('펙덱리어델트', removeCustomExercise([mine], mine.id, true)), []);
    // 마무리 운동 전용 종목은 고르지 않는다
    assert.ok(similarExercises('점핑잭').every((x) => !CONDITIONING_ONLY.has(x.id)));
  });
});

describe('직접 만든 운동 — id로 찾기(등록)', () => {
  it('setCustomExercises로 걸면 exerciseById · buildExerciseIndex · isTimed · isAssisted가 찾는다', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    const assist = make('보조 친업 머신', 'assisted-pull-up');
    assert.equal(exerciseById(mine.id), undefined, '걸기 전에는 모른다');
    setCustomExercises([mine, assist]);
    assert.equal(exerciseById(mine.id), mine);
    assert.equal(buildExerciseIndex().get(mine.id), mine);
    assert.equal(buildExerciseIndex().get('leg-press')?.id, 'leg-press');
    assert.equal(isAssisted(assist.id), true, '어시스트 풀업을 따라 하면 숫자가 도움이다');
    assert.equal(isAssisted(assist), true);
    assert.equal(isAssisted(mine.id), false);
    // 카탈로그 id를 가로채지 못한다
    setCustomExercises([{ ...mine, id: 'leg-press' }, { ...mine, id: 'custom-x', name: '다른' }]);
    assert.equal(exerciseById('leg-press')?.custom, undefined);
    assert.equal(exerciseById('custom-x')?.name, '다른');
    setCustomExercises([]);
    assert.equal(exerciseById(mine.id), undefined);
  });

  it('정의가 없는 id(지운 운동 · 예전 백업)는 "지운 운동"으로 보이고, 계산은 그 세트를 건너뛴다', () => {
    const history: SessionLog[] = [
      { date: '2026-11-01', sets: [{ exerciseId: 'custom-gone01', weightKg: 40, reps: 10, rir: 2 }, { exerciseId: 'leg-press', weightKg: 100, reps: 10, rir: 2 }] },
      { date: '2026-11-08', sets: [{ exerciseId: 'custom-gone01', weightKg: 45, reps: 10, rir: 2 }] },
    ];
    const index = buildExerciseIndex();
    assert.equal(exerciseLabel('custom-gone01', index), MISSING_EXERCISE_NAME);
    assert.equal(exerciseLabel('leg-press', index), '레그프레스');
    assert.doesNotThrow(() => aggregateVolume(history, index));
    assert.equal(liftProgress(history, index).find((row) => row.exerciseId === 'custom-gone01')?.name, MISSING_EXERCISE_NAME);
    assert.equal(personalRecords(history, index).find((row) => row.exerciseId === 'custom-gone01')?.name, MISSING_EXERCISE_NAME);
    assert.equal(isTimed('custom-gone01'), false);
    assert.equal(isAssisted('custom-gone01'), false);
  });
});

describe('직접 만든 운동 — 볼륨 · 무게 · 지난번 · 최고 기록 · 돌아보기', () => {
  const mine = createCustomExercise('케이블 와이드 로우', 'seated-cable-row', [], { random: fixed([0.5]) });
  const sets = (date: string, weightKg: number, reps: number[]) => ({
    date, gymId: 'g1', sets: reps.map((n) => ({ exerciseId: mine.id, weightKg, reps: n, rir: 1 })),
  });

  it('볼륨은 물려받은 기여도로 센다 — 시티드 케이블 로우와 같은 몫', () => {
    setCustomExercises([mine]);
    const index = buildExerciseIndex();
    const theirs = aggregateVolume([{ date: '2026-12-01', sets: [{ exerciseId: 'seated-cable-row', weightKg: 50, reps: 10, rir: 2 }] }], index);
    const ours = aggregateVolume([{ date: '2026-12-01', sets: [{ exerciseId: mine.id, weightKg: 50, reps: 10, rir: 2 }] }], index);
    assert.ok(ours.back.effectiveSets > 0);
    for (const muscle of Object.keys(theirs) as (keyof typeof theirs)[]) {
      assert.equal(ours[muscle].effectiveSets, theirs[muscle].effectiveSets, muscle);
    }
  });

  it('무게 처방 · 진행은 id로 — 위 끝을 다 채우면 올린다', () => {
    setCustomExercises([mine]);
    const easy = sets('2026-12-01', 40, [12, 12, 12]).sets.map((set) => ({ ...set, rir: 3 }));
    const done = prescribeLoad(mine, easy, { repRange: { min: 8, max: 12 }, targetRir: 2 });
    assert.equal(done.change, 'increase');
    assert.ok(done.weightKg! > 40);
    const first = prescribeLoad(mine, undefined, { repRange: { min: 8, max: 12 }, targetRir: 2 });
    assert.equal(first.change, 'start');
  });

  it('지난번 — 같은 헬스장 기록에서 그 운동 것만', () => {
    setCustomExercises([mine]);
    const history = [sets('2026-11-24', 35, [10, 9]), sets('2026-12-01', 40, [10, 8])];
    const last = lastTimeFor(history, mine, '2026-12-05', { gymId: 'g1' });
    assert.equal(last?.weightKg, 40);
    assert.equal(lastSessionFor(history, mine, '2026-12-05', { gymId: 'g1' })?.date, '2026-12-01');
    assert.equal(lastTimeFor(history, mine, '2026-12-05', { gymId: 'other' }), null, '머신 · 케이블은 다른 헬스장 기록을 안 본다');
  });

  it('최고 기록 · 늘어난 그래프 · 올해 돌아보기에 그 이름으로', () => {
    setCustomExercises([mine]);
    const index = buildExerciseIndex();
    const history: SessionLog[] = [sets('2026-01-10', 30, [10, 10]), sets('2026-06-10', 40, [10, 10]), sets('2026-12-01', 50, [10, 10])];
    assert.equal(personalRecords(history, index)[0]?.name, '케이블 와이드 로우');
    assert.equal(personalRecords(history, index)[0]?.weightKg, 50);
    const progress = liftProgress(history, index);
    assert.equal(progress[0]?.exerciseId, mine.id);
    assert.equal(progress[0]?.trend, 'up');
    const improved = recapMostImproved(history, '2026-01-01', '2026-12-31', 'year', { index });
    assert.equal(improved?.exerciseId, mine.id);
    assert.equal(improved?.name, '케이블 와이드 로우');
    assert.ok(recapNewRecords(history, '2026-01-01', '2026-12-31') >= 2);
    // 이름을 바꾸면 지난 기록도 새 이름
    setCustomExercises(renameCustomExercise([mine], mine.id, '와이드 로우 머신'));
    assert.equal(personalRecords(history, buildExerciseIndex())[0]?.name, '와이드 로우 머신');
  });
});

describe('직접 만든 운동 — 처음 무게', () => {
  const rule = { repRange: { min: 8, max: 12 }, targetRir: 2 };

  it('자기 기록이 없으면 비슷한 운동의 최근 기록에서 — 85% × 기계가 다를 때 85%', () => {
    const mine = make('케이블 와이드 로우', 'seated-cable-row');
    const history: SessionLog[] = [{ date: '2026-12-01', sets: [{ exerciseId: 'seated-cable-row', weightKg: 60, reps: 10, rir: 2 }] }];
    const start = suggestStartingLoad({ exercise: mine, ...rule, history });
    assert.equal(start.method, 'related-lift');
    // 60 × 10 (여유 2) → 같은 반복 · 여유면 60kg — 그 0.85 × 0.85 ≈ 72% 안팎(12회로 잡아 조금 더 가볍다)
    assert.ok(start.weightKg! > 30 && start.weightKg! < 60 * 0.85, String(start.weightKg));
    assert.match(start.rationale, /시티드 케이블 로우/);
  });

  it('둘 다 없으면 만들 때 물어 둔 무게, 그것도 없으면 null(체중으로 짐작하지 않는다)', () => {
    const asked = make('케이블 와이드 로우', 'seated-cable-row', [], { startKg: 27.5 });
    const start = suggestStartingLoad({ exercise: asked, ...rule, history: [], profile: { bodyweightKg: 80, level: 'intermediate' } });
    assert.equal(start.method, 'asked');
    assert.equal(start.weightKg, 27.5);
    const none = make('케이블 와이드 로우', 'seated-cable-row');
    const unknown = suggestStartingLoad({ exercise: none, ...rule, history: [], profile: { bodyweightKg: 80, level: 'intermediate' } });
    assert.equal(unknown.weightKg, null);
    assert.equal(unknown.method, 'unknown');
  });

  it('오늘 끼워 넣으면 세션이 그 무게로 짠다 · 프로그램의 대체 후보는 아니다', () => {
    const mine = make('케이블 와이드 로우', 'seated-cable-row');
    setCustomExercises([mine]);
    const index = buildExerciseIndex();
    const history: SessionLog[] = [{ date: '2026-12-01', sets: [{ exerciseId: 'seated-cable-row', weightKg: 60, reps: 10, rir: 2 }] }];
    const plan = planNextWeek({ sessions: history, index, landmarks: landmarksFor('intermediate'), asOf: '2026-12-07', weekInBlock: 2 });
    const built = buildSession({
      template: { name: '등', slots: [{ exerciseId: 'barbell-row', sets: 3, repRange: { min: 6, max: 10 } }, { exerciseId: mine.id, sets: 3, repRange: { min: 8, max: 12 } }] },
      date: '2026-12-08', plan, history, index, pain: [{ joint: 'lowBack', score: 6 }],
    });
    const row = built.exercises.find((item) => item.exercise.id === mine.id);
    assert.ok(row, '직접 만든 운동이 오늘 목록에 있다');
    assert.equal(row!.startingLoad?.method, 'related-lift');
    // 허리가 아파 바벨 로우를 바꿔야 해도 직접 만든 운동으로 바꾸지 않는다
    assert.ok(built.exercises.every((item) => item.exercise.id === mine.id || !item.exercise.custom));
  });

  it('바꾸기 후보 — 직접 만든 운동을 넣어 주면 비슷한 운동끼리 고른다, 직접 만든 운동에서 바꿀 때도 된다', () => {
    const mine = make('케이블 와이드 로우', 'seated-cable-row');
    setCustomExercises([mine]);
    const picks = swapChoices({ exercise: exerciseById('seated-cable-row')!, today: ['seated-cable-row'], available: [...EXERCISES, mine] });
    assert.ok(picks.some((choice) => choice.exercise.id === mine.id), picks.map((c) => c.exercise.name).join(', '));
    const from = swapChoices({ exercise: mine, today: [mine.id] });
    assert.ok(from.length > 0 && from.every((choice) => !choice.exercise.custom));
  });

  it('내 루틴에 넣을 수 있다 — 지금 걸린 직접 만든 운동만 남는다', () => {
    const mine = make('케이블 와이드 로우', 'seated-cable-row');
    setCustomExercises([mine]);
    const routine = sanitizeRoutine({ days: [{ name: '등', slots: [{ exerciseId: mine.id, sets: 3, repRange: { min: 8, max: 12 } }, { exerciseId: 'custom-nope00', sets: 3, repRange: { min: 8, max: 12 } }] }] }, buildExerciseIndex());
    assert.deepEqual(routine?.days[0]?.slots.map((slot) => slot.exerciseId), [mine.id]);
    const program = routineProgram(routine!, buildExerciseIndex());
    assert.equal(program.templates[0]!.slots[0]!.exerciseId, mine.id);
  });
});

describe('직접 만든 운동 — 코치 목소리', () => {
  const NAMES = ['펙덱 리어델트', '바벨 컬 21'];

  /** 그 코치가 직접 만든 운동으로 하는 말 전부 — 앱이 부르는 방식 그대로(이름은 화면에만) */
  function customTexts(style: CoachStyle, exercise: CustomExercise): string[] {
    const out: string[] = [];
    const say = (lines: string | readonly string[] | null | undefined) => {
      if (!lines) return;
      if (typeof lines === 'string') out.push(lines); else out.push(...lines);
    };
    const shown = screenOnly(exercise.name);
    for (const setIndex of [0, 1, 2, 3]) {
      for (const restrained of [false, true]) {
        say(beforeSetLines({
          style, exerciseName: exercise.name, named: false, setIndex, totalSets: 4, weightKg: 30, repsMin: 10, repsMax: 15,
          targetRir: 2, restrained, liftIndex: setIndex, totalLifts: 6, cues: demoFor(exercise).cues, setup: setupFor(exercise),
          firstTime: true, last: setIndex === 0 ? { date: '2026-12-01', daysAgo: 7, weightKg: 25, reps: 12, rir: 2, sets: 3 } : null,
          watch: null,
        }));
      }
    }
    const steps = [{ weightKg: 0, reps: 10, restSeconds: 45 }, { weightKg: 20, reps: 5, restSeconds: 60 }];
    say(warmupSetLine(style, exercise.name, 0, steps, false, { named: false }));
    say(warmupSetLine(style, exercise.name, 1, steps, false, { named: false }));
    say(transitionLines(style, { nextName: exercise.name, named: false, seconds: 75 }));
    say(transitionLines(style, { nextName: exercise.name, named: false, seconds: 90, firstTime: true }));
    say(restAnnounceLine(style, { seconds: 30, nextSet: 2, nextName: shown }));
    say(trimLine(style, [{ name: '레그프레스', sets: 2 }, { name: exercise.name, sets: 1, spoken: false }]));
    say(trimLine(style, [{ name: exercise.name, sets: 1, spoken: false }]));
    say(exerciseGuideLines(style, exercise));
    say(restGuideLines(style, exercise));
    return out;
  }

  it('직접 만든 운동에는 자세 요령 · 실수 · 세팅 · 하는 법이 없다(다른 기계 이야기를 하지 않는다)', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    assert.deepEqual(demoFor(mine).cues, []);
    assert.deepEqual(mistakesFor(mine), []);
    assert.deepEqual(setupFor(mine), []);
    assert.equal(mistakeToWatch({ exercise: mine, setIndex: 0, totalSets: 3, firstTime: true }), null);
    for (const style of COACH_STYLES.map((info) => info.id)) {
      assert.deepEqual(exerciseGuideLines(style, mine), []);
      assert.deepEqual(restGuideLines(style, mine), []);
    }
  });

  it('네 코치 모두 — 이름을 소리로 말하지 않고, 모든 조각이 이미 녹음된 것이다', () => {
    for (const style of COACH_STYLES.map((info) => info.id)) {
      const corpus = new Set(speechCorpus(style));
      for (const name of NAMES) {
        const base = name.includes('컬') ? 'barbell-curl' : 'reverse-pec-deck';
        const mine = make(name, base);
        const texts = customTexts(style, mine);
        assert.ok(texts.length >= 15, `${style}: ${texts.length}`);
        for (const text of texts) {
          const spoken = forSpeech(text);
          assert.ok(!spoken.includes(name), `${style}: 이름을 말한다 — ${spoken}`);
          for (const piece of speechPieces(text)) {
            assert.ok(corpus.has(piece), `${style}: 녹음 없는 조각 "${piece}" — ${spoken}`);
            // 직접 만든 이름 안의 카탈로그 이름(바벨 컬)도 따로 떼어 말하지 않는다
            assert.notEqual(piece, '바벨 컬', `${style}: ${spoken}`);
          }
        }
        // 화면에는 이름이 보인다
        assert.ok(texts.some((text) => text.includes(name)), `${style}: 화면에 이름이 없다`);
      }
    }
  });

  it('이름 없는 이동 안내는 "다음 동작" — 이름을 빼서 끊긴 말("다음 종목은,")이 아니다', () => {
    const expected: Record<string, string> = { tough: '다음 동작.', energetic: '다음 동작이에요!', gentle: '다음 동작입니다.', fun: '다음 타자 나와요!' };
    for (const style of COACH_STYLES.map((info) => info.id)) {
      const lines = transitionLines(style, { nextName: '펙덱 리어델트', named: false, seconds: 75 });
      assert.equal(forSpeech(lines[0]!).trim(), expected[style]);
      assert.ok(lines[0]!.includes('펙덱 리어델트'));
      assert.deepEqual(speechPieces(lines[0]!), [expected[style]]);
    }
  });
});

describe('직접 만든 운동 — 저장 · 백업 · 함께 보는 표', () => {
  it('읽을 때 모양이 틀린 것은 버리고, 숫자는 비슷한 운동에서 다시 물려받는다', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    const tampered = { ...mine, contribution: { chest: 1, back: 1 }, increment: 99 };
    const list = sanitizeCustomExercises([
      tampered,
      { ...mine },                                   // 같은 id — 처음 것만
      { id: 'leg-press', name: '가짜', baseId: 'leg-press' },
      { id: 'custom-ok2', name: '', baseId: 'leg-press' },
      { id: 'custom-old1', name: '예전 판 운동', baseId: 'gone-lift', pattern: 'isolation', equipment: 'machine', contribution: { chest: 0.8 }, jointStress: {} },
      { id: 'custom-bad1', name: '모양 틀림', baseId: 'gone-lift', pattern: 'nope', equipment: 'machine', contribution: {}, jointStress: {} },
      'junk', null,
    ]);
    assert.deepEqual(list.map((x) => x.id), [mine.id, 'custom-old1']);
    assert.deepEqual(list[0]!.contribution, exerciseById('reverse-pec-deck')!.contribution);
    assert.equal(list[0]!.increment, exerciseById('reverse-pec-deck')!.increment);
    assert.equal(list[1]!.pattern, 'isolation');
    assert.deepEqual(sanitizeCustomExercises('nope'), []);
  });

  it('합치기 — 이 폰 것이 이기고, 없던 것만 더한다', () => {
    const one = make('하나', 'leg-press');
    const two = make('둘', 'leg-press', [one]);
    const merged = mergeCustomExercises([one], [{ ...one, name: '바뀐 하나' }, two]);
    assert.deepEqual(merged.map((x) => x.name), ['하나', '둘']);
  });

  function backupText(settings: Record<string, unknown>, sets: { exerciseId: string }[], program?: unknown): string {
    return JSON.stringify({
      형식: 2, 운동기록: [{ date: '2026-12-01', sets: sets.map((set) => ({ ...set, weightKg: 30, reps: 10, rir: 2 })) }],
      설정: settings, ...(program ? { 프로그램: program } : {}),
    });
  }

  it('백업에 실린다 — 내 루틴 프로그램에 든 직접 만든 운동도 받는다', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    const program = {
      name: '내 루틴', daysPerWeek: 1, custom: true, weeklyTargets: { chest: 10 },
      templates: [{ name: '등', slots: [{ exerciseId: mine.id, sets: 3, repRange: { min: 10, max: 15 } }] }],
    };
    const read = readBackup(backupText({ customExercises: [mine] }, [{ exerciseId: mine.id }], program));
    assert.ok(read.ok);
    if (!read.ok) return;
    assert.deepEqual((read.backup.settings.customExercises as CustomExercise[]).map((x) => x.name), ['펙덱 리어델트']);
    assert.equal(read.backup.sessions[0]!.sets[0]!.exerciseId, mine.id);
    assert.ok(read.backup.program, '정의가 같이 있으면 프로그램을 버리지 않는다');
    // 정의 없이 그 id가 든 프로그램은 예전처럼 버린다
    const orphan = readBackup(backupText({}, [{ exerciseId: mine.id }], program));
    assert.ok(orphan.ok && orphan.backup.program === null);
  });

  it('정의가 없는 예전 백업도 읽는다 — 기록은 그대로, 이름은 "지운 운동"', () => {
    const read = readBackup(backupText({ style: 'hypertrophy' }, [{ exerciseId: 'custom-abc123' }, { exerciseId: 'leg-press' }]));
    assert.ok(read.ok);
    if (!read.ok) return;
    assert.equal(read.backup.settings.customExercises, undefined);
    assert.equal(read.backup.sessions[0]!.sets.length, 2);
    assert.equal(exerciseLabel('custom-abc123', buildExerciseIndex()), MISSING_EXERCISE_NAME);
    // 모양이 다 틀린 목록은 칸째 뺀다
    const junk = readBackup(backupText({ customExercises: [{ id: 'x' }] }, [{ exerciseId: 'leg-press' }]));
    assert.ok(junk.ok && junk.backup.settings.customExercises === undefined);
  });

  it('헬스장 함께 보기(crowd)는 직접 만든 운동을 세지 않는다', () => {
    const mine = make('펙덱 리어델트', 'reverse-pec-deck');
    setCustomExercises([mine]);
    const signals = crowdSignals({
      reports: Array.from({ length: 10 }, () => ({ exerciseId: mine.id, reason: 'dislike' as const })),
      people: 10, index: buildExerciseIndex(),
    });
    assert.deepEqual(signals, []);
  });

  it('카탈로그 종목에는 custom · baseId가 없다', () => {
    assert.ok(EXERCISES.every((exercise: Exercise) => !exercise.custom && !exercise.baseId && !isCustomId(exercise.id)));
  });
});
