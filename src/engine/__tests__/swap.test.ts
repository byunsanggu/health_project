import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { availableExercises, COMMON_EQUIPMENT_IDS, EQUIPMENT_CATALOG, gymFromCatalog } from '../equipment.ts';
import { exerciseById } from '../exercises.ts';
import { screenExercise } from '../pain.ts';
import { primaryMuscle, type SessionTemplate } from '../session.ts';
import { swapChoices, swapProgramSlot, swapRepRange, type SwapInput } from '../swap.ts';
import { templatesForWeek } from '../variety.ts';
import type { Exercise } from '../types.ts';

function ex(id: string): Exercise {
  const found = exerciseById(id);
  assert.ok(found, `${id}: 종목이 없다`);
  return found!;
}

const FULL = EQUIPMENT_CATALOG.map((item) => item.id);

/** 그 기구 목록의 헬스장에서 바꿀 만한 운동 id — limit를 크게 주면 순서 전체 */
function choices(id: string, equipmentIds: readonly string[] = FULL, extra: Partial<SwapInput> = {}): string[] {
  return swapChoices({
    exercise: ex(id),
    today: [id],
    available: availableExercises(equipmentIds),
    gym: gymFromCatalog({ equipmentIds: [...equipmentIds] }),
    level: 'intermediate',
    ...extra,
  }).map((choice) => choice.exercise.id);
}

const KNEE = new Set(['squat', 'lunge']);

describe('swapChoices — 다른 운동으로 바꾸기', () => {
  it('셋까지만 내놓는다', () => {
    for (const id of ['back-squat', 'barbell-bench-press', 'lat-pulldown', 'barbell-curl']) {
      const list = choices(id);
      assert.ok(list.length > 0 && list.length <= 3, `${id}: ${list.join(', ')}`);
    }
  });

  it('같은 부위를 비슷한 동작으로 — 스쿼트 · 런지, 힌지, 미는 방향, 당기기, 한 근육 운동끼리', () => {
    const cases: [string, (item: Exercise) => boolean][] = [
      ['back-squat', (item) => KNEE.has(item.pattern)],
      ['walking-lunge', (item) => KNEE.has(item.pattern)],
      ['romanian-deadlift', (item) => item.pattern === 'hinge'],
      ['barbell-bench-press', (item) => item.pattern === 'horizontalPush'],
      ['seated-dumbbell-press', (item) => item.pattern === 'verticalPush'],
      ['pull-up', (item) => item.pattern === 'verticalPull' || item.pattern === 'horizontalPull'],
      ['barbell-row', (item) => item.pattern === 'verticalPull' || item.pattern === 'horizontalPull'],
      ['lying-leg-curl', (item) => item.pattern === 'isolation'],
      ['lateral-raise', (item) => item.pattern === 'isolation'],
      ['barbell-curl', (item) => item.pattern === 'isolation'],
    ];
    for (const [id, fits] of cases) {
      const list = choices(id, FULL, { limit: 50 });
      assert.ok(list.length > 0, `${id}: 후보가 없다`);
      for (const other of list) {
        assert.ok(fits(ex(other)), `${id} → ${other}: 동작 갈래가 다르다(${ex(other).pattern})`);
        assert.equal(primaryMuscle(ex(other)), primaryMuscle(ex(id)), `${id} → ${other}: 주로 쓰는 근육이 다르다`);
      }
    }
    // 레그컬 대신 루마니안(힌지)은 아니다 — 근육은 겹쳐도 한 근육 운동은 한 근육 운동끼리
    assert.ok(!choices('lying-leg-curl', FULL, { limit: 50 }).includes('romanian-deadlift'));
    // 가슴 프레스 대신 어깨 프레스는 아니다 — 미는 방향이 다르다
    assert.ok(!choices('barbell-bench-press', FULL, { limit: 50 }).some((id) => ex(id).pattern === 'verticalPush'));
  });

  it('버티는 종목은 버티는 종목끼리, 숨찬 마무리 동작은 안 나온다', () => {
    assert.deepEqual(choices('plank', FULL, { limit: 50 }), ['side-plank']);
    for (const id of ['bodyweight-squat', 'back-squat', 'goblet-squat']) {
      for (const other of choices(id, FULL, { limit: 50 })) {
        assert.ok(!['jumping-jack', 'squat-jump', 'step-back-burpee'].includes(other), `${id} → ${other}`);
      }
    }
  });

  it('이 헬스장에 있는 것만 — 덤벨뿐인 집에서는 덤벨 · 맨몸 운동', () => {
    const home = ['dumbbells', 'bench-flat', 'floor'];
    const list = choices('leg-press', home, { limit: 50 });
    assert.ok(list.length > 0, '덤벨 스쿼트도 없다');
    for (const id of list) assert.ok(['dumbbell', 'bodyweight'].includes(ex(id).equipment), `${id}: ${ex(id).equipment}`);
    // 기구 목록에 있어도 그 기구 종류가 없는 헬스장이면(스미스 없음) 안 나온다
    const noSmith = FULL.filter((id) => id !== 'smith-machine');
    assert.ok(!choices('back-squat', noSmith, { limit: 50 }).includes('smith-squat'));
  });

  it('오늘 아픈 곳에 막히는 운동은 빼고, 뺀 운동도 뺀다', () => {
    const pain = [{ joint: 'knee' as const, score: 6 }];
    const list = choices('leg-press', FULL, { pain, limit: 50 });
    for (const id of list) {
      const action = screenExercise(ex(id), pain).action;
      assert.ok(action !== 'stop' && action !== 'substitute', `${id}: 무릎 통증 6점인데 ${action}`);
    }
    assert.ok(!choices('pull-up', FULL, { excluded: ['lat-pulldown'], limit: 50 }).includes('lat-pulldown'));
    assert.ok(!choices('pull-up', FULL, { excluded: new Set(['lat-pulldown']), limit: 50 }).includes('lat-pulldown'));
  });

  it('초보 규칙 — 어려운 맨몸 종목 · 안 배운 바벨 기술 종목은 안 준다', () => {
    const beginner = { level: 'beginner' as const, limit: 50 };
    const pulls = choices('lat-pulldown', FULL, beginner);
    assert.ok(!pulls.includes('pull-up') && !pulls.includes('chin-up'), pulls.join(', '));
    const presses = choices('push-up', FULL, beginner);
    assert.ok(!presses.includes('chest-dip'), presses.join(', '));
    const squats = choices('goblet-squat', FULL, beginner);
    assert.ok(!squats.includes('back-squat') && !squats.includes('front-squat'), squats.join(', '));
    // 배운 기술 종목은 된다 — 백 스쿼트를 배웠으면 백 스쿼트는 나오고 프론트 스쿼트는 아직
    const learned = choices('goblet-squat', FULL, { ...beginner, learning: ['back-squat'] });
    assert.ok(learned.includes('back-squat') && !learned.includes('front-squat'), learned.join(', '));
    // 초보에서 올라오는 중(중급이어도 배울 목록이 있다)이면 안 배운 것은 아직
    const graduating = choices('goblet-squat', FULL, { level: 'intermediate', learning: [], limit: 50 });
    assert.ok(!graduating.includes('back-squat'), graduating.join(', '));
    // 다 배운 중급이면 바벨 스쿼트도 후보
    assert.ok(choices('goblet-squat', FULL, { limit: 50 }).includes('back-squat'));
  });

  it('오늘 목록에 이미 있는 운동은 안 나온다', () => {
    const today = ['pull-up', 'lat-pulldown', 'seated-cable-row'];
    const list = swapChoices({
      exercise: ex('pull-up'), today, available: availableExercises(FULL), gym: gymFromCatalog({ equipmentIds: FULL }), limit: 50,
    }).map((choice) => choice.exercise.id);
    assert.ok(list.length > 0);
    for (const id of today) assert.ok(!list.includes(id), `${id}가 또 나온다`);
  });

  it('철봉에 사람이 있으면 — 랫 풀다운이 먼저, 같은 철봉의 친업은 맨 뒤', () => {
    const list = choices('pull-up', FULL, { limit: 50 });
    assert.equal(list[0], 'lat-pulldown');
    const chin = list.indexOf('chin-up');
    const result = swapChoices({
      exercise: ex('pull-up'), today: ['pull-up'], available: availableExercises(FULL), limit: 50,
    });
    // 친업은 같은 자리(철봉) — 다른 자리 후보가 다 나온 뒤
    const firstSame = result.findIndex((choice) => !choice.otherStation);
    assert.ok(chin < 0 || chin >= firstSame, `친업이 다른 자리 후보보다 앞: ${list.join(', ')}`);
    assert.ok(result.slice(0, Math.max(0, firstSame)).every((choice) => choice.otherStation));
    // 보통 헬스장(랫 풀다운 있음)도 랫 풀다운이 먼저, 그다음은 다른 기구(덤벨 로우 …)
    const common = choices('pull-up', COMMON_EQUIPMENT_IDS);
    assert.equal(common[0], 'lat-pulldown');
    // 랫 풀다운 기계가 없으면 밴드 · TRX · 덤벨 로우 — 철봉을 또 쓰는 친업은 아니다
    const bare = ['pull-up-bar', 'resistance-bands', 'suspension-trainer', 'dumbbells', 'bench-flat', 'floor'];
    const fallback = choices('pull-up', bare);
    assert.ok(fallback.length === 3, fallback.join(', '));
    for (const id of fallback) assert.ok(['band-row', 'trx-row', 'one-arm-dumbbell-row', 'dumbbell-bent-over-row'].includes(id), fallback.join(', '));
  });

  it('바벨 자리가 차 있으면 — 바벨을 안 쓰는 운동이 먼저, 큰 운동은 무게를 실을 수 있는 기구부터', () => {
    const bench = choices('barbell-bench-press');
    assert.ok(ex(bench[0]!).equipment !== 'barbell', bench.join(', '));
    const squat = choices('back-squat');
    // 백 스쿼트 대신 맨 앞이 고블릿 스쿼트(덤벨)가 아니다 — 레그프레스 · 핵 스쿼트처럼 무겁게 싣는 기계가 먼저
    assert.ok(['machine', 'smith'].includes(ex(squat[0]!).equipment), squat.join(', '));
  });

  it('랫 풀다운 대신 풀업은 해 본 사람에게만 앞으로', () => {
    const fresh = choices('lat-pulldown', COMMON_EQUIPMENT_IDS);
    assert.ok(!fresh.includes('pull-up') && !fresh.includes('chin-up'), fresh.join(', '));
    const done = choices('lat-pulldown', COMMON_EQUIPMENT_IDS, { known: ['pull-up'] });
    assert.ok(done.includes('pull-up'), done.join(', '));
  });

  it('비슷한 게 없으면 빈 목록 — 억지로 내놓지 않는다', () => {
    assert.deepEqual(choices('plank', ['floor'].filter(() => false), { available: [ex('plank')] }), []);
  });
});

describe('swapRepRange — 바꾼 운동의 반복 범위', () => {
  it('직접 정한 반복이 먼저', () => {
    assert.deepEqual(swapRepRange(ex('lat-pulldown'), ex('seated-cable-row'), { min: 8, max: 12 }, { min: 6, max: 10 }), { min: 6, max: 10 });
  });
  it('바벨 주 종목의 저반복은 다른 운동이면 6~10회', () => {
    assert.deepEqual(swapRepRange(ex('back-squat'), ex('leg-press'), { min: 3, max: 5 }), { min: 6, max: 10 });
    assert.deepEqual(swapRepRange(ex('back-squat'), ex('front-squat'), { min: 3, max: 5 }), { min: 3, max: 5 });
  });
  it('맨몸 칸(푸시업 12~20회)에서 머신으로 오면 보통 칸, 맨몸 칸이 있는 운동으로 가면 그 칸', () => {
    assert.deepEqual(swapRepRange(ex('push-up'), ex('machine-chest-press'), { min: 12, max: 20 }), { min: 8, max: 12 });
    assert.deepEqual(swapRepRange(ex('machine-chest-press'), ex('push-up'), { min: 8, max: 12 }), { min: 12, max: 20 });
  });
  it('그대로 맞는 범위는 그대로, 데드리프트는 그 상한', () => {
    assert.deepEqual(swapRepRange(ex('pull-up'), ex('lat-pulldown'), { min: 6, max: 10 }), { min: 6, max: 10 });
    assert.deepEqual(swapRepRange(ex('romanian-deadlift'), ex('conventional-deadlift'), { min: 8, max: 12 }), { min: 4, max: 6 });
  });
  it('버티는 종목은 초 그대로', () => {
    assert.deepEqual(swapRepRange(ex('plank'), ex('side-plank'), { min: 30, max: 45 }), { min: 30, max: 45 });
  });
});

describe('swapProgramSlot — 앞으로도 이걸로', () => {
  const day: SessionTemplate = {
    name: '상체 A',
    slots: [
      { exerciseId: 'barbell-bench-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' },
      { exerciseId: 'lat-pulldown', sets: 3, repRange: { min: 8, max: 12 }, role: 'accessory',
        alternate: { exerciseId: 'seated-cable-row', repRange: { min: 8, max: 12 } } },
      { exerciseId: 'lateral-raise', sets: 3, repRange: { min: 12, max: 15 }, role: 'isolation',
        alternate: { exerciseId: 'cable-lateral-raise', repRange: { min: 12, max: 15 } } },
    ],
  };
  const other: SessionTemplate = { name: '하체 A', slots: [{ exerciseId: 'back-squat', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' }] };
  const program = { templates: [day, other], mainHomes: { 'barbell-bench-press': 'incline-barbell-press' } };
  const ids = (template: SessionTemplate) => template.slots.map((slot) => slot.exerciseId);

  it('홀수 주에 바꾸면 그 자리 종목을 — 다음 홀수 주에 바꾼 운동, 짝수 주는 번갈아 할 종목 그대로', () => {
    const out = swapProgramSlot(program, 0, ex('lateral-raise'), ex('machine-lateral-raise'), false);
    assert.ok(out);
    assert.deepEqual(ids(templatesForWeek(out!.templates, false)[0]!), ['barbell-bench-press', 'lat-pulldown', 'machine-lateral-raise']);
    assert.deepEqual(ids(templatesForWeek(out!.templates, true)[0]!), ['barbell-bench-press', 'seated-cable-row', 'cable-lateral-raise']);
    // 다른 날은 그대로
    assert.equal(out!.templates[1], other);
    assert.equal(program.templates[0]!.slots[2]!.exerciseId, 'lateral-raise', '원래 프로그램을 고치면 안 된다');
  });

  it('짝수 주에 바꾸면 번갈아 할 종목을 — 다음 짝수 주에 바꾼 운동, 홀수 주는 원래 종목 그대로', () => {
    const out = swapProgramSlot(program, 0, ex('seated-cable-row'), ex('chest-supported-row'), true);
    assert.ok(out);
    assert.deepEqual(ids(templatesForWeek(out!.templates, true)[0]!), ['barbell-bench-press', 'chest-supported-row', 'cable-lateral-raise']);
    assert.deepEqual(ids(templatesForWeek(out!.templates, false)[0]!), ['barbell-bench-press', 'lat-pulldown', 'lateral-raise']);
  });

  it('번갈아 할 종목과 같은 운동으로 바꾸면 그 자리는 매주 그 운동', () => {
    const out = swapProgramSlot(program, 0, ex('lat-pulldown'), ex('seated-cable-row'), false);
    assert.ok(out);
    assert.equal(out!.templates[0]!.slots[1]!.alternate, undefined);
    assert.deepEqual(ids(templatesForWeek(out!.templates, true)[0]!), ['barbell-bench-press', 'seated-cable-row', 'cable-lateral-raise']);
  });

  it('메인 자리 — 바꾼 메인이 짝으로 하던 메인이면 되돌아갈 줄(mainHomes)을 지운다, 반복 범위는 그 운동에 맞춘다', () => {
    const out = swapProgramSlot(program, 0, ex('barbell-bench-press'), ex('machine-chest-press'), false);
    assert.ok(out);
    assert.equal(out!.templates[0]!.slots[0]!.exerciseId, 'machine-chest-press');
    assert.equal(out!.templates[0]!.slots[0]!.role, 'primary');
    assert.deepEqual(out!.mainHomes, {});
    const heavy = { templates: [{ name: '하체', slots: [{ exerciseId: 'back-squat', sets: 3, repRange: { min: 3, max: 5 }, role: 'primary' as const }] }] };
    assert.deepEqual(swapProgramSlot(heavy, 0, ex('back-squat'), ex('leg-press'), false)!.templates[0]!.slots[0]!.repRange, { min: 6, max: 10 });
  });

  it('내 루틴의 날 · 그날 없는 종목이면 바꾸지 않는다', () => {
    assert.equal(swapProgramSlot({ templates: [{ ...day, fixed: true }] }, 0, ex('lateral-raise'), ex('machine-lateral-raise'), false), null);
    assert.equal(swapProgramSlot(program, 0, ex('leg-press'), ex('hack-squat'), false), null);
    assert.equal(swapProgramSlot(program, 5, ex('lateral-raise'), ex('machine-lateral-raise'), false), null);
  });
});
