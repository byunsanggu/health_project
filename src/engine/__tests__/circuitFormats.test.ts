import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  FORMAT_LOCKED_KO,
  PULL_UP_PROOF_REPS,
  allowedFormat,
  benchmarkPickNote,
  buildCircuit,
  circuitFormatLine,
  circuitFormatOptions,
  circuitGear,
  circuitKitItems,
  circuitRecordBook,
  circuitRetryOk,
  circuitRetrySpec,
  circuitScoreDelta,
  circuitScoreText,
  compareCircuit,
  minutesSecondsText,
  pullUpReady,
  readCircuitRetrySpec,
  recordCircuit,
  swapCircuit,
  type CircuitInput,
  type CircuitResult,
  type CircuitSession,
} from '../circuit.ts';
import { COMMON_EQUIPMENT_IDS, EXERCISE_REQUIREMENTS } from '../equipment.ts';
import { EXERCISES, matchesExerciseQuery, exerciseById } from '../exercises.ts';
import type { SessionLog, TrainingLevel } from '../types.ts';

const DATE = '2026-12-02';
/** 저장했다 읽은 모양으로(값이 없는 칸은 빠진다) */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const result = (over: Partial<CircuitResult>): CircuitResult => ({
  id: 'circuit-' + (over.date ?? DATE) + (over.id ?? ''), date: DATE, name: '오늘의 서킷', benchmark: null, signature: 'sig', format: 'amrap',
  shape: 'rounds', minutes: 15, scales: {}, moves: [], fatigueLoad: 6, ...over,
});

/** 본 운동에 쓴 동작 id 전부(쉽게 · 기본 · 어렵게) */
const mainIds = (session: CircuitSession) => session.main.movements.flatMap((item) => [item.scales.easy, item.scales.base, item.scales.hard].map((move) => move.exerciseId));
const allIds = (session: CircuitSession) => [
  ...mainIds(session),
  ...(session.strength?.lifts ?? []).map((lift) => lift.exerciseId),
  ...[session.extra, session.finisher, session.closer].flatMap((block) => (block?.moves ?? []).map((move) => move.exerciseId)),
];

describe('서킷 방식 고르기 — 줄과 한 줄', () => {
  it('중급은 여섯 방식 다, 하고 쉬기가 먼저이고 기록이 남는 방식을 표시한다', () => {
    const rows = circuitFormatOptions('intermediate', 6);
    assert.deepEqual(rows.map((row) => row.name), ['하고 쉬기', '시간 안에 최대한', '빨리 끝내기', '1분마다', '한 바퀴마다 늘리기', '긴 목록 한 번에']);
    assert.ok(rows.every((row) => row.allowed && !row.why));
    assert.deepEqual(rows.filter((row) => row.record).map((row) => row.name), ['시간 안에 최대한', '빨리 끝내기', '한 바퀴마다 늘리기', '긴 목록 한 번에']);
    // 고를 수 있는 줄은 단계 규칙이 그대로 받아 준다
    for (const row of rows) assert.deepEqual(allowedFormat('intermediate', 6, row.format, row.shape), { format: row.format, shape: row.shape });
  });

  it('초보는 빨리 끝내기가 흐린 줄(까닭 한 줄), 처음 2주는 시간 안에 최대한도 — 규칙은 그대로', () => {
    const early = circuitFormatOptions('beginner', 0);
    assert.deepEqual(early.map((row) => row.name), ['하고 쉬기', '시간 안에 최대한', '빨리 끝내기', '1분마다']);
    const locked = early.filter((row) => !row.allowed);
    assert.deepEqual(locked.map((row) => [row.name, row.why]), [
      ['시간 안에 최대한', FORMAT_LOCKED_KO.amrapEarly],
      ['빨리 끝내기', FORMAT_LOCKED_KO.forTime],
    ]);
    const later = circuitFormatOptions('beginner', 2);
    assert.deepEqual(later.filter((row) => !row.allowed).map((row) => row.name), ['빨리 끝내기']);
    // 막힌 줄은 단계 규칙도 막는다(바꿔 버린다)
    for (const row of locked) assert.notEqual(allowedFormat('beginner', 0, row.format, row.shape).format, row.format);
  });

  it('줄마다 오늘 숫자로 무엇을 하고 무엇이 남는지 한 줄', () => {
    const input: CircuitInput = { level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, length: 45, weekIndex: 6, seed: 4 };
    const amrap = buildCircuit({ ...input, format: 'amrap' }).main;
    assert.equal(circuitFormatLine(amrap), `${amrap.minutes}분 동안 바퀴를 최대한 많이 · 몇 바퀴 했는지 남깁니다`);
    const forTime = buildCircuit({ ...input, format: 'forTime' }).main;
    assert.equal(circuitFormatLine(forTime), `${forTime.rounds}바퀴를 최대한 빨리 · 걸린 시간을 남깁니다 · 제한 ${forTime.minutes}분`);
    const intervals = buildCircuit({ ...input, format: 'intervals' }).main;
    assert.equal(circuitFormatLine(intervals), `${intervals.workSeconds}초 안에 정한 개수 · 남는 시간은 쉬기 · ${intervals.minutes}분`);
    const emom = buildCircuit({ ...input, format: 'emom' }).main;
    assert.equal(circuitFormatLine(emom), `매 분 시작에 정한 개수 · 남는 시간은 쉬기 · ${emom.minutes}분`);
    const ladder = buildCircuit({ ...input, format: 'amrap', shape: 'ladder' }).main;
    assert.match(circuitFormatLine(ladder), /^한 바퀴마다 2개씩 늘리기 · \d+분 · 몇 바퀴까지 갔는지 남깁니다$/);
    const chipper = buildCircuit({ ...input, format: 'forTime', shape: 'chipper' }).main;
    assert.match(circuitFormatLine(chipper), /^긴 목록을 한 번에 · 걸린 시간을 남깁니다 · 제한 \d+분$/);
  });

  it('고른 방식으로 다시 짜도 길이 · 강도 · 기구 · 하루 두 번째 규칙은 그대로', () => {
    const second: CircuitInput = {
      level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, length: 30, weekIndex: 6, seed: 9, intensityStep: 1,
      restMuscles: ['chest', 'frontDelt', 'triceps'],
    };
    for (const row of circuitFormatOptions('intermediate', 6)) {
      const session = swapCircuit({ ...second, format: row.format, shape: row.shape });
      assert.equal(session.main.format, row.format);
      assert.equal(session.main.shape, row.shape);
      assert.equal(session.length, 30);
      assert.equal(session.intensityStep, 1);
      assert.equal(session.strength, null, '하루 두 번째 서킷에는 근력 파트가 없다');
      assert.ok(session.totalMinutes <= 32, `${row.name}: ${session.totalMinutes}분`);
    }
  });

  it('기본 서킷 날 한 줄 — 다른 방식이면 오늘은 견주지 않는다', () => {
    assert.equal(benchmarkPickNote('기본 서킷 1'), '오늘은 기본 서킷 1입니다. 다른 방식을 고르면 오늘은 지난번과 견주지 않습니다.');
  });
});

describe('서킷 기록 — 큰 숫자 · 견주는 한 줄 · 한 곳', () => {
  it('큰 숫자는 "7바퀴 + 5개" · "12분 40초", 기록 숫자가 없는 방식은 null', () => {
    assert.equal(circuitScoreText(result({ format: 'amrap', rounds: 7, extraReps: 5 })), '7바퀴 + 5개');
    assert.equal(circuitScoreText(result({ format: 'amrap', rounds: 7, extraReps: 0 })), '7바퀴');
    assert.equal(circuitScoreText(result({ format: 'forTime', seconds: 760, capped: false })), '12분 40초');
    assert.equal(circuitScoreText(result({ format: 'forTime', seconds: 48, capped: false })), '48초');
    assert.equal(circuitScoreText(result({ format: 'forTime', seconds: 1080, capped: true, rounds: 2, extraReps: 5 })), '2바퀴 + 5개');
    assert.equal(circuitScoreText(result({ format: 'emom', completed: true })), null);
    assert.equal(circuitScoreText(result({ format: 'intervals', completed: true })), null);
    assert.equal(minutesSecondsText(780), '13분');
  });

  it('같은 구성의 지난 기록과 한 줄 — 바퀴 · 개 · 초', () => {
    const before = result({ id: 'a', date: '2026-11-20', rounds: 6, extraReps: 5 });
    assert.equal(circuitScoreDelta(result({ rounds: 7, extraReps: 5 }), before), '지난번보다 1바퀴 더');
    assert.equal(circuitScoreDelta(result({ rounds: 5, extraReps: 9 }), before), '지난번보다 1바퀴 덜');
    assert.equal(circuitScoreDelta(result({ rounds: 6, extraReps: 8 }), before), '지난번보다 3개 더');
    assert.equal(circuitScoreDelta(result({ rounds: 6, extraReps: 5 }), before), '지난번과 같습니다');
    const slow = result({ id: 'b', date: '2026-11-20', format: 'forTime', seconds: 808, capped: false });
    assert.equal(circuitScoreDelta(result({ format: 'forTime', seconds: 760, capped: false }), slow), '48초 빨라졌습니다');
    assert.equal(circuitScoreDelta(result({ format: 'forTime', seconds: 880, capped: false }), slow), '1분 12초 느려졌습니다');
    const capped = result({ id: 'c', date: '2026-11-20', format: 'forTime', seconds: 1080, capped: true, rounds: 2, extraReps: 4 });
    assert.equal(circuitScoreDelta(result({ format: 'forTime', seconds: 1000, capped: false }), capped), '이번에는 제한 시간 안에 끝냈습니다');
    assert.equal(circuitScoreDelta(result({ format: 'forTime', seconds: 1080, capped: true, rounds: 3, extraReps: 0 }), capped), '지난번보다 1바퀴 더');
    assert.equal(circuitScoreDelta(capped, slow), '지난번에는 제한 시간 안에 끝냈습니다');
    assert.equal(circuitScoreDelta(result({ format: 'emom', completed: true }), result({ format: 'emom', completed: true })), null);
    assert.equal(circuitScoreDelta(result({ rounds: 7 }), undefined), null);
  });

  it('견주는 지난 기록은 compareCircuit이 고른 것(같은 구성 · 같은 그날 강도)', () => {
    const history = [
      result({ id: 'old', date: '2026-11-10', rounds: 5 }),
      result({ id: 'other', date: '2026-11-20', rounds: 9, signature: 'different' }),
      result({ id: 'hard', date: '2026-11-25', rounds: 8, mode: 'hard' }),
    ];
    const today = result({ id: 'now', rounds: 7, extraReps: 2 });
    const comparison = compareCircuit(today, history);
    assert.equal(comparison.previous?.id, 'old');
    assert.equal(circuitScoreDelta(today, comparison.previous), '지난번보다 2바퀴 더');
  });

  it('기록 한 곳 — 기본 서킷마다 지난번 · 최고(같은 구성끼리), 최근 바퀴 · 시간 기록', () => {
    const history = [
      result({ id: 'b1a', date: '2026-10-05', benchmark: 1, signature: 'b1', rounds: 6 }),
      result({ id: 'b1b', date: '2026-11-02', benchmark: 1, signature: 'b1', rounds: 8, extraReps: 2 }),
      result({ id: 'b1c', date: '2026-11-30', benchmark: 1, signature: 'b1', rounds: 7, extraReps: 5 }),
      result({ id: 'b1x', date: '2026-09-07', benchmark: 1, signature: 'b1-old', rounds: 12 }),
      result({ id: 'b3a', date: '2026-11-16', benchmark: 3, signature: 'b3', format: 'forTime', seconds: 800, capped: false }),
      result({ id: 'b3b', date: '2026-10-19', benchmark: 3, signature: 'b3', format: 'forTime', seconds: 760, capped: false }),
      result({ id: 'r1', date: '2026-11-28', rounds: 9 }),
      result({ id: 'r2', date: '2026-11-29', format: 'forTime', seconds: 700, capped: false }),
      result({ id: 'r3', date: '2026-11-27', format: 'emom', completed: true }),
      result({ id: 'r4', date: '2026-11-26', format: 'intervals', completed: true }),
      result({ id: 'r5', date: '2026-11-25', strengthOnly: true }),
    ];
    const book = circuitRecordBook(history);
    assert.deepEqual(book.benchmarks.map((row) => [row.number, row.last.id, row.best.id, row.count]), [
      [1, 'b1c', 'b1b', 4],
      [3, 'b3a', 'b3b', 2],
    ]);
    assert.deepEqual(book.recent.map((item) => item.id), ['r2', 'r1'], '기록이 남는 방식만, 최근 것부터');
    assert.equal(circuitRecordBook(history, 1).recent.length, 1);
    assert.deepEqual(circuitRecordBook([]), { benchmarks: [], recent: [] });
  });
});

describe('같은 서킷 다시 하기(다시 도전)', () => {
  const input: CircuitInput = { level: 'intermediate', date: '2026-11-20', equipmentIds: COMMON_EQUIPMENT_IDS, length: 45, weekIndex: 6, seed: 11, intensityStep: 1 };

  it('시간 안에 최대한 · 빨리 끝내기만 남긴다 — 본 운동 · 열쇠 · 길이 · 강도', () => {
    const session = buildCircuit({ ...input, format: 'amrap' });
    const done = recordCircuit(session, { rounds: 6, extraReps: 3 });
    const spec = circuitRetrySpec(session, done)!;
    assert.ok(spec);
    assert.equal(spec.signature, done.signature);
    assert.deepEqual(spec.main, plain(session.main));
    assert.notEqual(spec.main, session.main, '복사해서 남긴다');
    assert.equal(spec.length, 45);
    assert.equal(spec.mode, 'base');
    assert.equal(spec.step, 1);
    assert.equal(spec.benchmark, null);
    const emom = buildCircuit({ ...input, format: 'emom' });
    assert.equal(circuitRetrySpec(emom, recordCircuit(emom, { completed: true })), null);
    assert.equal(circuitRetrySpec(session, { ...done, strengthOnly: true }), null);
  });

  it('다른 날 다시 짜면 본 운동이 그대로이고 열쇠가 같아 지난번과 견준다', () => {
    for (const format of ['amrap', 'forTime'] as const) {
      for (const shape of ['rounds', format === 'amrap' ? 'ladder' : 'chipper'] as const) {
        const session = buildCircuit({ ...input, format, shape });
        const before = recordCircuit(session, format === 'amrap' ? { rounds: 6, extraReps: 3 } : { seconds: 700 }, {}, 'circuit-before');
        const spec = readCircuitRetrySpec(JSON.parse(JSON.stringify(circuitRetrySpec(session, before))))!;
        assert.ok(spec, `${format}/${shape}: 남긴 것을 다시 읽는다`);
        // 다른 날 · 다른 길이 · 다른 강도 단계 · 다른 날짜 해시 — 본 운동은 그대로
        const later: CircuitInput = { ...input, date: '2026-12-02', seed: 3, intensityStep: -1, length: 60, retry: spec };
        assert.ok(circuitRetryOk(later, spec.main));
        const again = buildCircuit(later);
        assert.deepEqual(plain(again.main.movements), plain(session.main.movements), `${format}/${shape}: 동작 · 분량`);
        assert.equal(again.main.minutes, session.main.minutes);
        assert.equal(again.main.rounds, session.main.rounds);
        assert.equal(again.main.ladderStep, session.main.ladderStep);
        assert.equal(again.signature, before.signature);
        assert.equal(again.length, 60, '몸 풀기 · 근력 파트 · 스트레칭은 오늘 조건으로');
        const now = recordCircuit(again, format === 'amrap' ? { rounds: 7, extraReps: 0 } : { seconds: 652 }, {}, 'circuit-now');
        const comparison = compareCircuit(now, [before]);
        assert.equal(comparison.previous?.id, 'circuit-before');
        assert.equal(circuitScoreDelta(now, comparison.previous), format === 'amrap' ? '지난번보다 1바퀴 더' : '48초 빨라졌습니다');
      }
    }
  });

  it('오늘 그대로 못 하면(기구 · 아픈 곳 · 단계) 다시 하기를 내놓지 않는다', () => {
    const session = buildCircuit({ ...input, format: 'forTime' });
    const spec = circuitRetrySpec(session, recordCircuit(session, { seconds: 700 }))!;
    assert.ok(circuitRetryOk(input, spec.main));
    assert.equal(circuitRetryOk({ ...input, level: 'beginner' }, spec.main), false, '초보는 빨리 끝내기를 하지 않는다');
    const used = spec.main.movements.map((item) => item.scales.base.exerciseId).find((id) => (EXERCISE_REQUIREMENTS[id] ?? []).some((need) => need !== 'floor'));
    if (used) {
      const need = EXERCISE_REQUIREMENTS[used]!.filter((id) => id !== 'floor');
      assert.equal(circuitRetryOk({ ...input, equipmentIds: COMMON_EQUIPMENT_IDS.filter((id) => !need.includes(id) && id !== 'bench-incline') }, spec.main), false, used);
    }
  });

  it('남긴 것의 모양이 틀리면 읽지 않는다', () => {
    assert.equal(readCircuitRetrySpec(null), null);
    assert.equal(readCircuitRetrySpec({ signature: 'x', main: { format: 'emom', shape: 'rounds', minutes: 12, movements: [] } }), null);
    assert.equal(readCircuitRetrySpec({ signature: 'x', main: { format: 'amrap', shape: 'rounds', minutes: 12, movements: [{ slot: 'push', scales: { base: { exerciseId: 'no-such', name: '?', amount: 8, unit: 'reps', display: '8회' } } }] } }), null);
    const ok = readCircuitRetrySpec({ signature: 'x', mode: 'hard', step: 9, length: 33, main: { format: 'amrap', shape: 'rounds', minutes: 12, movements: [{ slot: 'push', scales: { base: { exerciseId: 'push-up', name: '푸시업', amount: 8, unit: 'reps', display: '8회' } } }] } });
    assert.ok(ok);
    assert.equal(ok.mode, 'hard');
    assert.equal(ok.step, 3, '강도 단계는 범위 안으로');
    assert.equal(ok.length, undefined, '모르는 길이는 버린다');
  });
});

describe('턱걸이 — 검색 · 서킷', () => {
  it('턱걸이 · 철봉으로 풀업을, 언더그립 턱걸이 · 친업으로 친업을, 보조 턱걸이로 어시스트 풀업을 찾는다', () => {
    const find = (query: string) => EXERCISES.filter((exercise) => matchesExerciseQuery(exercise, query)).map((exercise) => exercise.id);
    assert.ok(find('턱걸이').includes('pull-up'));
    assert.ok(find('턱걸이').includes('chin-up'));
    assert.ok(find('턱걸이').includes('assisted-pull-up'));
    assert.ok(find('철봉').includes('pull-up'));
    assert.deepEqual(find('언더그립 턱걸이'), ['chin-up']);
    assert.ok(find('친업').includes('chin-up'));
    assert.deepEqual(find('보조 턱걸이'), ['assisted-pull-up']);
    assert.ok(find('어시스트 풀업').includes('assisted-pull-up'));
    // 이름은 그대로(코치 목소리 조각이 있다)
    assert.equal(exerciseById('pull-up')!.name, '풀업');
  });

  const proof = (date: string, reps: number, exerciseId = 'pull-up', warmup = false): Pick<SessionLog, 'date' | 'sets'> => ({ date, sets: [{ exerciseId, weightKg: 0, reps, rir: 2, ...(warmup ? { warmup } : {}) }] });

  it('할 수 있다고 보였는가 — 최근 8주 안 맨몸 풀업 · 친업 5개 이상, 또는 고급. 초보는 늘 아니다', () => {
    const today = '2026-12-02';
    assert.equal(pullUpReady({ level: 'intermediate', history: [], today }), false);
    assert.equal(pullUpReady({ level: 'intermediate', history: [proof('2026-11-20', PULL_UP_PROOF_REPS)], today }), true);
    assert.equal(pullUpReady({ level: 'intermediate', history: [proof('2026-11-20', 6, 'chin-up')], today }), true);
    assert.equal(pullUpReady({ level: 'intermediate', history: [proof('2026-11-20', 4)], today }), false, '4개는 아직');
    assert.equal(pullUpReady({ level: 'intermediate', history: [proof('2026-11-20', 8, 'assisted-pull-up')], today }), false, '어시스트는 세지 않는다');
    assert.equal(pullUpReady({ level: 'intermediate', history: [proof('2026-11-20', 8, 'pull-up', true)], today }), false, '워밍업은 세지 않는다');
    assert.equal(pullUpReady({ level: 'intermediate', history: [{ date: '2026-11-20', sets: [{ exerciseId: 'pull-up', weightKg: -20, reps: 8, rir: 2 }] }], today }), false, '밴드 보조(마이너스 무게)는 세지 않는다');
    assert.equal(pullUpReady({ level: 'intermediate', history: [proof('2026-09-01', 8)], today }), false, '8주보다 오래됐다');
    assert.equal(pullUpReady({ level: 'advanced', history: [], today }), true);
    assert.equal(pullUpReady({ level: 'beginner', history: [proof('2026-11-20', 10)], today }), false);
  });

  const seeds = Array.from({ length: 24 }, (_, at) => at);
  const formats = ['amrap', 'emom', 'forTime', 'intervals'] as const;
  const sessionsFor = (level: TrainingLevel, equipmentIds: readonly string[], pullUpReadyFlag: boolean, extra: Partial<CircuitInput> = {}) =>
    seeds.flatMap((seed) => formats.map((format) => buildCircuit({
      level, date: DATE, equipmentIds, length: ([30, 45, 60] as const)[seed % 3], format, seed, weekIndex: 6, pullUpReady: pullUpReadyFlag, ...extra,
    })));
  const noBar = COMMON_EQUIPMENT_IDS.filter((id) => id !== 'pull-up-bar');

  it('풀업 바가 없으면 넣지 않는다', () => {
    for (const session of sessionsFor('intermediate', noBar, true)) assert.ok(!allIds(session).includes('pull-up'));
  });

  it('바가 있어도 할 수 있다고 보이지 않았으면 넣지 않는다(근력 파트도)', () => {
    for (const session of sessionsFor('intermediate', COMMON_EQUIPMENT_IDS, false)) {
      assert.ok(!allIds(session).some((id) => id === 'pull-up' || id === 'chin-up'), session.main.title);
    }
  });

  it('초보는 늘 넣지 않는다', () => {
    for (const session of sessionsFor('beginner', COMMON_EQUIPMENT_IDS, true)) assert.ok(!allIds(session).includes('pull-up'));
  });

  it('바 + 할 수 있다고 보였으면 당기기 자리에 들어올 수 있다 — 적은 개수, 쉽게는 다른 당기기, 준비물에 풀업 바', () => {
    const sessions = sessionsFor('intermediate', COMMON_EQUIPMENT_IDS, true);
    const withPullUp = sessions.filter((session) => session.main.movements.some((item) => item.scales.base.exerciseId === 'pull-up'));
    assert.ok(withPullUp.length > 0, '한 번도 안 나온다');
    for (const session of withPullUp) {
      const item = session.main.movements.find((one) => one.scales.base.exerciseId === 'pull-up')!;
      assert.equal(item.slot, 'pull');
      const base = item.scales.base;
      if (session.main.format === 'amrap' || session.main.format === 'forTime') {
        if (session.main.shape === 'rounds') assert.ok(base.amount >= 3 && base.amount <= 6, `${session.main.title}: ${base.amount}`);
      }
      if (session.main.format === 'intervals' && base.within) {
        // 한 번에 3초쯤 — 짧은 구간은 그만큼, 긴 구간도 6개쯤까지(강도 배수만큼 더)
        assert.ok(base.amount <= Math.min(Math.ceil(base.within / 3), Math.ceil(6 * (item.factor ?? 1))), `${base.within}초에 ${base.amount}개`);
        assert.ok(base.amount >= 3);
      }
      assert.notEqual(item.scales.easy.exerciseId, 'pull-up', '쉽게는 다른 당기기');
      assert.ok(['inverted-row', 'band-row', 'trx-row', 'one-arm-dumbbell-row', 'seated-cable-row', 'lat-pulldown'].includes(item.scales.easy.exerciseId), item.scales.easy.exerciseId);
      assert.equal(session.kit?.bar, true);
      assert.ok(circuitKitItems(session.kit!).includes('풀업 바'));
      // 없는 기구가 있어요 시트에 풀업 바
      assert.ok(circuitGear(session, COMMON_EQUIPMENT_IDS).some((row) => row.id === 'pull-up-bar' && row.kit && row.name === '풀업 바'));
    }
    const advanced = sessionsFor('advanced', COMMON_EQUIPMENT_IDS, true).filter((session) => mainIds(session).includes('pull-up'));
    assert.ok(advanced.length > 0);
  });

  it('바가 있고 할 수 있는 사람의 풀업 없는 서킷은 예전 구성 그대로가 아니어도 된다 — 하지만 없는 사람은 그대로', () => {
    // 할 수 있다고 보이지 않은 사람에게는 풀업이 후보에 없으니 구성이 예전과 같다(같은 날짜 해시)
    for (const seed of [1, 2, 5]) {
      const before = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, length: 45, format: 'amrap', seed, weekIndex: 6 });
      const now = buildCircuit({ level: 'intermediate', date: DATE, equipmentIds: COMMON_EQUIPMENT_IDS, length: 45, format: 'amrap', seed, weekIndex: 6, pullUpReady: false });
      assert.deepEqual(now, before);
    }
  });
});
