import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseById } from '../exercises.ts';
import { restFor, restKind } from '../rest.ts';
import {
  REST_FLOOR_SECONDS, REST_MIN_LEARN_SECONDS, applyRestLearn, emptyRestLearn, isRestLearnShape, noteRest, noteRestNext, restLearnFloor, restLearnLine,
  restLearnPaused, reviewAllRestLearn, reviewRestLearn, sanitizeRestLearn, stopRestLearn,
  type RestLearnEntry, type RestLearnState, type RestRecord,
} from '../restLearn.ts';
import { readBackup } from '../backup.ts';
import type { Exercise } from '../types.ts';

const bench = exerciseById('barbell-bench-press') as Exercise;
const legPress = exerciseById('leg-press') as Exercise;
const lateral = exerciseById('lateral-raise') as Exercise;
const plank = exerciseById('plank') as Exercise;
const crunch = exerciseById('cable-crunch') as Exercise;

/** 휴식 한 번 — 정해 준 p초 중 a초 쉬었다(계산한 휴식 c · 바닥 f). */
function rest(a: number, o: Partial<RestRecord> = {}): RestRecord {
  return { p: 150, c: 150, f: 75, a, by: a < (o.p ?? 150) ? 'person' : 'timer', plus: 0, minus: 0, prevReps: 10, prevKg: 60, ...o };
}

/** 날마다 휴식들을 적은 기록 */
function logged(days: Record<string, RestRecord[]>, base: RestLearnEntry = emptyRestLearn()): RestLearnEntry {
  let state: RestLearnState = { x: base };
  for (const [date, rests] of Object.entries(days)) {
    for (const one of rests) state = noteRest(state, 'x', date, one);
  }
  return state.x!;
}

describe('restLearn — 바닥', () => {
  it('바닥은 한 표 — rest.ts 종목 종류(restKind)마다', () => {
    assert.deepEqual(REST_FLOOR_SECONDS, { heavyCompound: 120, compound: 75, isolation: 45, core: 30 });
    // 6회 이하 큰 운동 · 근력 과정(늘리는 배수)은 무거운 큰 운동
    assert.equal(restKind(bench, 5), 'heavyCompound');
    assert.equal(restKind(bench, 8, 1.5), 'heavyCompound');
    assert.equal(restKind(bench, 8), 'compound');
    assert.equal(restKind(bench, 8, 0.65), 'compound');
    assert.equal(restKind(lateral, 12), 'isolation');
    assert.equal(restKind(crunch, 12), 'core');
    assert.equal(restKind(plank, 30), 'core');
    assert.equal(restLearnFloor(bench, 5), 120);
    assert.equal(restLearnFloor(legPress, 10), 75);
    assert.equal(restLearnFloor(lateral, 12), 45);
    assert.equal(restLearnFloor(plank, 30), 30);
  });
});

describe('restLearn — 줄이기', () => {
  it('두 번 연달아 75% 이하로 쉬었으면 실제로 쉰 시간(가운데 값, 15초 단위)으로 줄인다', () => {
    const entry = logged({ '2026-11-02': [rest(88), rest(95)], '2026-11-09': [rest(92), rest(100), rest(150)] });
    const review = reviewRestLearn(entry, '2026-11-16');
    // 둘째 날 가운데 값 100(≤ 112.5) · 다섯 번의 가운데 값 95 → 15초 단위로 90초
    assert.equal(review.change?.kind, 'shorter');
    assert.equal(review.change?.seconds, 90);
    assert.equal(review.entry.deltaSeconds, -60);
    assert.equal(review.entry.since, '2026-11-16');
    assert.equal(applyRestLearn(150, review.entry, 75), 90);
    // 같은 날 다시 봐도 또 줄이지 않는다
    assert.equal(reviewRestLearn(review.entry, '2026-11-16').change, null);
  });

  it('한 번만 덜 쉬었으면 그대로 — 그날 컨디션일 수 있다', () => {
    const entry = logged({ '2026-11-02': [rest(150), rest(150)], '2026-11-09': [rest(60), rest(60)] });
    assert.equal(reviewRestLearn(entry, '2026-11-16').change, null);
    // 오늘 기록은 아직 안 본다(하는 중이다)
    const today = logged({ '2026-11-09': [rest(60)], '2026-11-16': [rest(60)] });
    assert.equal(reviewRestLearn(today, '2026-11-16').change, null);
  });

  it('조금 덜 쉰 것(75%를 넘게)은 그냥 둔다', () => {
    const entry = logged({ '2026-11-02': [rest(120), rest(125)], '2026-11-09': [rest(120), rest(120)] });
    assert.equal(reviewRestLearn(entry, '2026-11-16').change, null);
  });

  it('바닥 아래로는 안 줄인다 — 무거운 큰 운동 2분 · 큰 운동 1분 15초 · 작은 운동 45초 · 몸통 30초', () => {
    const heavy = logged({ '2026-11-02': [rest(40, { p: 180, c: 180, f: 120 })], '2026-11-09': [rest(40, { p: 180, c: 180, f: 120 })] });
    assert.equal(reviewRestLearn(heavy, '2026-11-16').change?.seconds, 120);
    const compound = logged({ '2026-11-02': [rest(30)], '2026-11-09': [rest(30)] });
    assert.equal(reviewRestLearn(compound, '2026-11-16').change?.seconds, 75);
    // (15초 밑은 몰아 적은 것이라 세지 않는다 — 바닥보다 짧게 쉰 것은 15초 넘게로 본다)
    const small = logged({ '2026-11-02': [rest(20, { p: 75, c: 75, f: 45 })], '2026-11-09': [rest(20, { p: 75, c: 75, f: 45 })] });
    assert.equal(reviewRestLearn(small, '2026-11-16').change?.seconds, 45);
    const core = logged({ '2026-11-02': [rest(16, { p: 60, c: 60, f: 30 })], '2026-11-09': [rest(16, { p: 60, c: 60, f: 30 })] });
    assert.equal(reviewRestLearn(core, '2026-11-16').change?.seconds, 30);
    // 바닥에 닿아 있으면 더 바꾸지 않는다(15초도 안 준다)
    const atFloor = logged({ '2026-11-02': [rest(40, { p: 120, c: 180, f: 120 })], '2026-11-09': [rest(40, { p: 120, c: 180, f: 120 })] },
      { ...emptyRestLearn(), deltaSeconds: -60, since: '2026-11-01' });
    assert.equal(reviewRestLearn(atFloor, '2026-11-16').change, null);
  });

  it('줄인 뒤에도 또 덜 쉬면 한 번 더 — 줄인 날부터 다시 센다', () => {
    const first = reviewRestLearn(logged({ '2026-11-02': [rest(100)], '2026-11-09': [rest(100)] }), '2026-11-16').entry;
    assert.equal(applyRestLearn(150, first, 75), 105);
    // 줄인 날 전 기록은 다시 쓰지 않는다 — 줄인 뒤 한 번만으로는 그대로
    let state: RestLearnState = { x: first };
    state = noteRest(state, 'x', '2026-11-16', rest(75, { p: 105 }));
    assert.equal(reviewRestLearn(state.x!, '2026-11-23').change, null);
    state = noteRest(state, 'x', '2026-11-23', rest(75, { p: 105 }));
    const second = reviewRestLearn(state.x!, '2026-11-30');
    assert.equal(second.change?.kind, 'shorter');
    assert.equal(second.change?.seconds, 75);
  });
});

describe('restLearn — 세지 않는 휴식', () => {
  it('15초 밑의 휴식은 적지 않는다 — 세트를 나중에 몰아 적은 것이지 덜 쉰 것이 아니다', () => {
    assert.equal(REST_MIN_LEARN_SECONDS, 15);
    const state: RestLearnState = { x: emptyRestLearn() };
    assert.equal(noteRest(state, 'x', '2026-11-02', rest(3)), state, '3초 — 그대로');
    assert.equal(noteRest(state, 'x', '2026-11-02', rest(14)), state, '14초 — 그대로');
    assert.equal(noteRest(state, 'x', '2026-11-02', rest(15)).x!.sessions[0]!.rests.length, 1, '15초부터 적는다');
    // 몰아 적은 날이 두 번 있어도 휴식을 줄이지 않는다(전에는 가운데 값이 몇 초로 내려가 바닥까지 줄었다)
    const entry = logged({ '2026-11-02': [rest(2), rest(3), rest(150)], '2026-11-09': [rest(4), rest(1), rest(140)] });
    assert.equal(reviewRestLearn(entry, '2026-11-16').change, null);
  });

  it('예전에 적힌 15초 밑의 휴식도 판단에 쓰지 않는다', () => {
    const old: RestLearnEntry = {
      ...emptyRestLearn(),
      sessions: [
        { date: '2026-11-02', rests: [rest(3), rest(5), rest(150)] },
        { date: '2026-11-09', rests: [rest(2), rest(4), rest(145)] },
      ],
    };
    assert.equal(reviewRestLearn(old, '2026-11-16').change, null);
    // 진짜로 덜 쉰 날은 그대로 줄인다 — 섞여 있어도
    const real: RestLearnEntry = {
      ...emptyRestLearn(),
      sessions: [
        { date: '2026-11-02', rests: [rest(3), rest(88), rest(95)] },
        { date: '2026-11-09', rests: [rest(92), rest(2), rest(100)] },
      ],
    };
    assert.equal(reviewRestLearn(real, '2026-11-16').change?.kind, 'shorter');
  });

  it('가볍게 하는 주 · 돌아오는 주에는 적지 않는다 — 무게를 덜 드는 주라 덜 쉬어도 되는 게 당연하다', () => {
    assert.equal(restLearnPaused({ deload: true }), true);
    assert.equal(restLearnPaused({ comeback: true }), true);
    assert.equal(restLearnPaused({ deload: false, comeback: false }), false);
    assert.equal(restLearnPaused({}), false);
    const state: RestLearnState = { x: emptyRestLearn() };
    assert.equal(noteRest(state, 'x', '2026-11-02', rest(80), { comeback: true }), state);
    assert.equal(noteRest(state, 'x', '2026-11-02', rest(80), { deload: true }), state);
    assert.equal(noteRest(state, 'x', '2026-11-02', rest(80), { deload: false, comeback: false }).x!.sessions.length, 1);
    // 돌아오는 두 주 동안 덜 쉬어도 휴식은 그대로다
    let comeback: RestLearnState = { x: emptyRestLearn() };
    for (const date of ['2026-11-02', '2026-11-09']) for (const a of [80, 85, 90]) comeback = noteRest(comeback, 'x', date, rest(a), { comeback: true });
    assert.equal(reviewRestLearn(comeback.x!, '2026-11-16').change, null);
  });
});

describe('restLearn — 늘리기', () => {
  it('두 번 다 절반 넘는 휴식에서 +30초를 눌렀으면 30초 늘린다', () => {
    const entry = logged({
      '2026-11-02': [rest(180, { plus: 1, by: 'timer' }), rest(150)],
      '2026-11-09': [rest(180, { plus: 1, by: 'timer' }), rest(210, { plus: 2, by: 'timer' })],
    });
    const review = reviewRestLearn(entry, '2026-11-16');
    assert.equal(review.change?.kind, 'longer');
    assert.equal(review.change?.seconds, 180);
    assert.equal(applyRestLearn(150, review.entry, 75), 180);
  });

  it('계산한 휴식의 1.5배까지만', () => {
    const base = { ...emptyRestLearn(), deltaSeconds: 60, since: '2026-11-01' };
    const entry = logged({ '2026-11-02': [rest(240, { p: 210, plus: 1 })], '2026-11-09': [rest(240, { p: 210, plus: 1 })] }, base);
    const review = reviewRestLearn(entry, '2026-11-16');
    assert.equal(review.change?.seconds, 225);
    assert.equal(applyRestLearn(150, review.entry, 75), 225);
    // 이미 1.5배면 더 안 늘린다
    const capped = logged({ '2026-11-16': [rest(255, { p: 225, plus: 1 })], '2026-11-23': [rest(255, { p: 225, plus: 1 })] }, review.entry);
    assert.equal(reviewRestLearn(capped, '2026-11-30').change, null);
    // 띠 · 과정이 바뀌어 계산이 길어져도 1.5배를 넘지 않는다
    assert.equal(applyRestLearn(100, { ...emptyRestLearn(), deltaSeconds: 200 }, 75), 150);
  });

  it('반도 안 눌렀으면 그대로', () => {
    const entry = logged({ '2026-11-02': [rest(180, { plus: 1 }), rest(150), rest(150)], '2026-11-09': [rest(180, { plus: 1 }), rest(150), rest(150)] });
    assert.equal(reviewRestLearn(entry, '2026-11-16').change, null);
  });
});

describe('restLearn — 되돌리기', () => {
  const shortened = { ...emptyRestLearn(), deltaSeconds: -60, since: '2026-11-02' };

  it('줄인 뒤 다음 세트가 같은 무게에서 2회 이상 떨어진 날이 두 번이면 줄인 것을 되돌리고 다시 줄이지 않는다', () => {
    let state: RestLearnState = { x: shortened };
    for (const date of ['2026-11-02', '2026-11-09']) {
      state = noteRest(state, 'x', date, rest(60, { p: 90, prevReps: 10, prevKg: 60 }));
      state = noteRestNext(state, 'x', date, 8, 60);
    }
    const review = reviewRestLearn(state.x!, '2026-11-16');
    assert.equal(review.change?.kind, 'undone');
    assert.equal(review.change?.seconds, 150);
    assert.equal(review.entry.deltaSeconds, 0);
    assert.equal(review.entry.noShorten, true);
    assert.equal(applyRestLearn(150, review.entry, 75), null);
    // 그 뒤로 또 덜 쉬어도 다시 줄이지 않는다
    let after: RestLearnState = { x: review.entry };
    after = noteRest(after, 'x', '2026-11-16', rest(60));
    after = noteRest(after, 'x', '2026-11-23', rest(60));
    assert.equal(reviewRestLearn(after.x!, '2026-11-30').change, null);
  });

  it('무게가 달랐거나 한 번만 떨어졌으면 그대로', () => {
    let state: RestLearnState = { x: shortened };
    state = noteRest(state, 'x', '2026-11-02', rest(90, { p: 90 }));
    state = noteRestNext(state, 'x', '2026-11-02', 7, 55);
    state = noteRest(state, 'x', '2026-11-09', rest(90, { p: 90 }));
    state = noteRestNext(state, 'x', '2026-11-09', 7, 60);
    assert.equal(reviewRestLearn(state.x!, '2026-11-16').change, null);
  });

  it('다음 세트는 그날 마지막 휴식에 한 번만 붙는다', () => {
    let state: RestLearnState = {};
    state = noteRest(state, 'x', '2026-11-02', rest(90));
    state = noteRestNext(state, 'x', '2026-11-02', 9, 60);
    state = noteRestNext(state, 'x', '2026-11-02', 5, 60);
    assert.equal(state.x!.sessions[0]!.rests[0]!.nextReps, 9);
    // 다른 날 · 없는 종목은 그대로
    assert.equal(noteRestNext(state, 'x', '2026-11-03', 5, 60), state);
    assert.equal(noteRestNext(state, 'y', '2026-11-02', 5, 60), state);
  });

  it('사람이 되돌리면 배운 것을 지우고 그 종목은 더 배우지 않는다', () => {
    const stopped = stopRestLearn(shortened);
    assert.equal(stopped.off, true);
    assert.equal(applyRestLearn(150, stopped, 75), null);
    const state = noteRest({ x: stopped }, 'x', '2026-11-16', rest(30));
    assert.equal(state.x!.sessions.length, 0);
    assert.equal(reviewRestLearn(logged({ '2026-11-02': [rest(30)], '2026-11-09': [rest(30)] }, stopped), '2026-11-16').change, null);
  });
});

describe('restLearn — 직접 정한 휴식 · 띠 · 과정', () => {
  it('직접 정한 휴식이 이긴다 — restFor가 그 값을 그대로 쓰고, 앱은 배운 것을 얹지 않는다', () => {
    const manual = restFor({ exercise: bench, reps: 8, targetRir: 2, overrideSeconds: 200 });
    assert.equal(manual.seconds, 200);
  });

  it('배운 것은 계산한 휴식에 얹는 차이 — 띠 · 과정 배수가 바뀌면 같이 움직인다', () => {
    const entry = { ...emptyRestLearn(), deltaSeconds: -30 };
    const normal = restFor({ exercise: legPress, reps: 10, targetRir: 2 }).seconds;
    const strength = restFor({ exercise: legPress, reps: 10, targetRir: 2, multiplier: 1.5 }).seconds;
    assert.equal(applyRestLearn(normal, entry, restLearnFloor(legPress, 10)), normal - 30);
    assert.equal(applyRestLearn(strength, entry, restLearnFloor(legPress, 10, 1.5)), strength - 30);
    // 짧게 잡은 띠로 계산이 이미 바닥보다 짧으면 그보다 줄이지 않는다
    assert.equal(applyRestLearn(60, { ...emptyRestLearn(), deltaSeconds: -30 }, 75), null);
  });

  it('여러 종목을 한 번에 보고, 바뀐 것만 알린다', () => {
    const state: RestLearnState = {
      a: logged({ '2026-11-02': [rest(60)], '2026-11-09': [rest(60)] }),
      b: logged({ '2026-11-02': [rest(150)], '2026-11-09': [rest(150)] }),
    };
    const out = reviewAllRestLearn(state, '2026-11-16');
    assert.deepEqual(out.changes.map((item) => item.exerciseId), ['a']);
    assert.equal(out.state.a!.news?.seen, false);
    assert.equal(out.state.b, state.b);
    assert.equal(reviewAllRestLearn(out.state, '2026-11-16').changes.length, 0);
  });
});

describe('restLearn — 한 줄 · 저장', () => {
  it('바뀐 것을 한 줄로', () => {
    assert.equal(restLearnLine('레그 프레스', { kind: 'shorter', seconds: 90 }), '레그 프레스는 쉬는 시간을 1분 30초로 줄였습니다');
    assert.equal(restLearnLine('벤치 프레스', { kind: 'longer', seconds: 180 }), '벤치 프레스는 쉬는 시간을 3분으로 늘렸습니다');
    assert.equal(restLearnLine('스쿼트', { kind: 'undone', seconds: 150 }), '스쿼트는 다음 세트 횟수가 떨어져서 쉬는 시간을 2분 30초로 되돌렸습니다');
  });

  it('반올림은 15초 단위', () => {
    const entry = logged({ '2026-11-02': [rest(97)], '2026-11-09': [rest(97)] });
    assert.equal(reviewRestLearn(entry, '2026-11-16').change?.seconds, 90);
    const up = logged({ '2026-11-02': [rest(103)], '2026-11-09': [rest(103)] });
    assert.equal(reviewRestLearn(up, '2026-11-16').change?.seconds, 105);
  });

  it('깨진 값은 버리고 맞는 것만 남긴다', () => {
    const good = logged({ '2026-11-02': [rest(60)] });
    const clean = sanitizeRestLearn({
      x: { ...good, deltaSeconds: -30, since: '2026-11-02', news: { kind: 'shorter', seconds: 90, at: '2026-11-02', seen: true }, off: 'yes' },
      y: 'oops',
      z: { sessions: [{ date: 'nope', rests: [] }, { date: '2026-11-02', rests: [{ p: 'x' }, rest(30)] }] },
    });
    assert.deepEqual(Object.keys(clean), ['x', 'z']);
    assert.equal(clean.x!.deltaSeconds, -30);
    assert.equal(clean.x!.off, undefined);
    assert.equal(clean.x!.news?.kind, 'shorter');
    assert.equal(clean.z!.sessions.length, 1);
    assert.equal(clean.z!.sessions[0]!.rests.length, 1);
    assert.deepEqual(sanitizeRestLearn(null), {});
    assert.deepEqual(sanitizeRestLearn([1]), {});
    assert.equal(isRestLearnShape({ x: {} }), true);
    assert.equal(isRestLearnShape({ x: 3 }), false);
    assert.equal(isRestLearnShape([]), false);
  });

  it('백업에 실리고 다시 읽힌다', () => {
    const restLearn = { 'leg-press': logged({ '2026-11-02': [rest(60)] }, { ...emptyRestLearn(), deltaSeconds: -30, since: '2026-11-01' }) };
    const file = JSON.stringify({ 앱: '볼륨 코치', 형식: 2, 운동기록: [], 설정: { restLearn } });
    const read = readBackup(file);
    assert.ok(read.ok);
    if (read.ok) assert.deepEqual(read.backup.settings.restLearn, sanitizeRestLearn(restLearn));
    const broken = readBackup(JSON.stringify({ 앱: '볼륨 코치', 형식: 2, 운동기록: [], 설정: { restLearn: [1, 2] } }));
    assert.ok(broken.ok && broken.backup.settings.restLearn === undefined);
  });
});
