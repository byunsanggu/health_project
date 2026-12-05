import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findPlateaus, PLATEAU_SESSIONS, RETURN_GAP_DAYS } from '../plateau.ts';
import { addDays } from '../volume.ts';
import type { SessionTemplate } from '../session.ts';
import type { SessionLog } from '../types.ts';
import { index } from './helpers.ts';

/**
 * 멈춘 종목을 "주"가 아니라 "그 종목을 한 번"으로 센다 — 격주로 번갈아 하는 보조 · 작은 운동도 찾고,
 * 두 과정 동안 짝으로 바꿨다가 돌아온 메인은 돌아오자마자 찾지 않는다.
 */

const MONDAY = '2026-01-05';

/** 종목 하나를 everyDays마다 한 기록 — rows는 [무게, 횟수]. */
function log(exerciseId: string, rows: readonly [number, number][], everyDays: number, start = MONDAY): SessionLog[] {
  return rows.map(([weightKg, reps], i) => ({
    date: addDays(start, Math.round(i * everyDays)),
    sets: [1, 2, 3].map(() => ({ exerciseId, weightKg, reps, rir: 2 })),
  }));
}

/** 상체 날 — 벤치(메인) · 레터럴 레이즈(격주로 케이블 레터럴 레이즈와 번갈아). */
const UPPER: SessionTemplate[] = [{
  name: '상체 A',
  slots: [
    { exerciseId: 'barbell-bench-press', sets: 3, repRange: { min: 6, max: 10 }, role: 'primary' },
    {
      exerciseId: 'lateral-raise', sets: 3, repRange: { min: 12, max: 15 }, role: 'isolation',
      alternate: { exerciseId: 'cable-lateral-raise', repRange: { min: 12, max: 15 } },
    },
  ],
}];

const after = (history: readonly SessionLog[]) => addDays([...history].sort((a, b) => a.date.localeCompare(b.date)).at(-1)!.date, 2);

describe('멈춘 종목 — 격주 종목은 번 수로 센다', () => {
  it('격주 보조가 3번 연속 같은 무게 · 횟수면 찾는다 — "3번 연속"', () => {
    // 레터럴 레이즈는 홀수 주, 케이블 레터럴 레이즈는 짝수 주(늘고 있다)
    const history = [
      ...log('lateral-raise', [[6, 12], [6, 12], [6, 12], [6, 12]], 14),
      ...log('cable-lateral-raise', [[5, 12], [5, 13], [5, 14], [5, 15]], 14, addDays(MONDAY, 7)),
    ];
    const found = findPlateaus({ history, templates: UPPER, index, today: after(history) });
    assert.equal(found.length, 1);
    assert.equal(found[0]!.exerciseId, 'lateral-raise');
    assert.equal(found[0]!.role, 'isolation');
    assert.equal(found[0]!.sessions, PLATEAU_SESSIONS);
    assert.equal(found[0]!.headline, '레터럴 레이즈 — 3번 연속 6kg × 12회에서 늘지 않았습니다.');
    assert.doesNotMatch(found[0]!.headline, /주째/);
  });

  it('번갈아 하는 짝 종목(자리의 alternate)도 본다', () => {
    const history = [
      ...log('lateral-raise', [[6, 12], [6, 13], [6, 14], [6, 15]], 14),
      ...log('cable-lateral-raise', [[5, 12], [5, 12], [5, 12], [5, 12]], 14, addDays(MONDAY, 7)),
    ];
    const [found, ...rest] = findPlateaus({ history, templates: UPPER, index, today: after(history) });
    assert.equal(rest.length, 0);
    assert.equal(found!.exerciseId, 'cable-lateral-raise');
    assert.equal(found!.role, 'isolation');
  });

  it('격주로 늘고 있으면 찾지 않는다', () => {
    const history = log('lateral-raise', [[6, 10], [6, 11], [6, 12], [7, 9], [7, 10], [7, 11]], 14);
    assert.deepEqual(findPlateaus({ history, templates: UPPER, index, today: after(history) }), []);
  });

  it('격주 종목이 아직 두 번만 그대로면 이르다', () => {
    const history = log('lateral-raise', [[6, 10], [6, 12], [6, 12], [6, 12]], 14);
    assert.deepEqual(findPlateaus({ history, templates: UPPER, index, today: after(history) }), []);
  });

  it('20주 안이면 오래전에 늘어난 날부터 센다 — 격주 6번(10주) 내내 그대로', () => {
    const history = log('lateral-raise', [[6, 12], [6, 12], [6, 12], [6, 12], [6, 12], [6, 12]], 14);
    const [found] = findPlateaus({ history, templates: UPPER, index, today: after(history) });
    assert.equal(found!.sessions, 5);
    assert.match(found!.headline, /5번 연속/);
  });

  it('번 수가 많은 쪽이 먼저 — 격주 종목이 기간만 길다고 앞서지 않는다', () => {
    const history = [
      // 벤치는 주 2회 다섯 번 그대로(2주 남짓), 레터럴 레이즈는 격주 세 번 그대로(6주)
      ...log('barbell-bench-press', [[60, 8], [60, 8], [60, 8], [60, 8], [60, 8], [60, 8]], 3.5, addDays(MONDAY, 25)),
      ...log('lateral-raise', [[6, 12], [6, 12], [6, 12], [6, 12]], 14),
    ];
    const found = findPlateaus({ history, templates: UPPER, index, today: after(history) });
    assert.deepEqual(found.map((item) => item.exerciseId), ['barbell-bench-press', 'lateral-raise']);
  });
});

describe('멈춘 종목 — 돌아온 메인', () => {
  // 벤치 10주(주 1회) 늘다가 80kg × 8회에서 끝 → 짝(인클라인)으로 12주 → 벤치로 돌아온다
  const before = log('barbell-bench-press', Array.from({ length: 10 }, (_, week) => [57.5 + week * 2.5, 8] as [number, number]), 7);
  const away = log('incline-barbell-press', Array.from({ length: 12 }, (_, week) => [50 + week * 2.5, 8] as [number, number]), 7, addDays(MONDAY, 70));
  const back = addDays(MONDAY, 70 + 12 * 7);

  it('돌아와서 지난번 무게 그대로 세 번 했어도 아직 멈춘 것이 아니다', () => {
    const history = [...before, ...away, ...log('barbell-bench-press', [[80, 8], [80, 8], [80, 8]], 7, back)];
    assert.ok(addDays(MONDAY, 63) >= addDays(back, -140), '석 달 전 기록도 보는 기간 안이다');
    assert.deepEqual(findPlateaus({ history, templates: UPPER, index, today: after(history) }), []);
  });

  it('돌아온 뒤로 세 번 넘게 · 2주 넘게 그대로면 그때 찾는다', () => {
    const history = [...before, ...away, ...log('barbell-bench-press', [[80, 8], [80, 8], [80, 8], [80, 8]], 7, back)];
    const [found] = findPlateaus({ history, templates: UPPER, index, today: after(history) });
    assert.equal(found!.exerciseId, 'barbell-bench-press');
    assert.equal(found!.sessions, 3);
    assert.equal(found!.lastDate, addDays(back, 21));
  });

  it('4주 넘게 빈 뒤의 첫 번이 새 출발점이다 — 4주 이하로 빈 것은 이어서 센다', () => {
    const gap = (days: number) => [
      ...log('barbell-bench-press', [[80, 8], [80, 8]], 7),
      ...log('barbell-bench-press', [[80, 8], [80, 8]], 7, addDays(MONDAY, 7 + days)),
    ];
    const near = gap(RETURN_GAP_DAYS);
    assert.equal(findPlateaus({ history: near, templates: UPPER, index, today: after(near) }).length, 1);
    const far = gap(RETURN_GAP_DAYS + 1);
    assert.deepEqual(findPlateaus({ history: far, templates: UPPER, index, today: after(far) }), []);
  });
});
