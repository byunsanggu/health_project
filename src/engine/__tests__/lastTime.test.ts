import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lastSetFor, lastSessionFor } from '../lastTime.ts';
import { exerciseById } from '../exercises.ts';
import type { SessionLog, SetLog } from '../types.ts';

const set = (exerciseId: string, weightKg: number, reps: number, extra: Partial<SetLog> = {}): SetLog =>
  ({ exerciseId, weightKg, reps, rir: 2, ...extra });
const day = (date: string, sets: SetLog[], extra: Partial<SessionLog> = {}): SessionLog =>
  ({ id: 'd-' + date, date, sets, ...extra } as SessionLog);

const bench = exerciseById('barbell-bench-press')!;
const squat = exerciseById('back-squat')!;
const legPress = exerciseById('leg-press')!;

describe('지난번 무게 · 횟수 — 세트마다', () => {
  const history = [
    day('2026-11-20', [set('barbell-bench-press', 40, 10), set('barbell-bench-press', 40, 9)]),
    day('2026-11-27', [
      set('barbell-bench-press', 20, 8, { warmup: true }),
      set('barbell-bench-press', 45, 8), set('barbell-bench-press', 45, 8), set('barbell-bench-press', 45, 7),
      set('one-arm-dumbbell-row', 30, 10),
    ]),
    day('2026-12-04', [set('one-arm-dumbbell-row', 32, 10)]),
    day('2026-12-07', [set('barbell-bench-press', 47.5, 8)]),
  ];

  it('오늘 전에 그 종목을 마지막으로 한 날 — 워밍업은 빼고, 한 순서 그대로', () => {
    const last = lastSessionFor(history, bench, '2026-12-07');
    assert.equal(last?.date, '2026-11-27');
    assert.deepEqual(last?.sets.map((one) => [one.weightKg, one.reps]), [[45, 8], [45, 8], [45, 7]]);
  });

  it('오늘 한 세트는 지난번이 아니다 · 한 적이 없으면 null · 지운 기록은 안 본다', () => {
    assert.equal(lastSessionFor(history, bench, '2026-12-07')?.date, '2026-11-27');
    assert.equal(lastSessionFor(history, squat, '2026-12-07'), null);
    assert.equal(lastSessionFor([day('2026-11-27', [set('barbell-bench-press', 45, 8)], { deleted: true })], bench, '2026-12-07'), null);
  });

  it('기록 순서가 섞여 있어도 가장 최근 날', () => {
    const shuffled = [history[1]!, history[0]!, history[2]!];
    assert.equal(lastSessionFor(shuffled, bench, '2026-12-07')?.date, '2026-11-27');
  });

  it('0회 세트는 지난번 숫자가 아니다', () => {
    const last = lastSessionFor([day('2026-11-27', [set('barbell-bench-press', 45, 0), set('barbell-bench-press', 45, 6)])], bench, '2026-12-07');
    assert.deepEqual(last?.sets.map((one) => one.reps), [6]);
  });

  it('머신은 같은 헬스장 기록만 — 다른 헬스장 레그프레스 숫자는 지난번이 아니다', () => {
    const gyms = [
      day('2026-11-28', [set('leg-press', 120, 10)], { gymId: 'gym-a' }),
      day('2026-12-02', [set('leg-press', 200, 10)], { gymId: 'gym-b' }),
    ];
    assert.equal(lastSessionFor(gyms, legPress, '2026-12-07', { gymId: 'gym-a' })?.sets[0]?.weightKg, 120);
    assert.equal(lastSessionFor(gyms, legPress, '2026-12-07', { gymId: 'gym-c' }), null);
    // 바벨은 헬스장을 가리지 않는다
    const barbell = [day('2026-12-02', [set('barbell-bench-press', 50, 8)], { gymId: 'gym-b' })];
    assert.equal(lastSessionFor(barbell, bench, '2026-12-07', { gymId: 'gym-a' })?.sets[0]?.weightKg, 50);
  });

  it('같은 번호 세트끼리 — 지난번 세트가 적었으면 마지막 세트', () => {
    const last = lastSessionFor(history, bench, '2026-12-07');
    assert.equal(lastSetFor(last, 0)?.reps, 8);
    assert.equal(lastSetFor(last, 2)?.reps, 7);
    assert.equal(lastSetFor(last, 4)?.reps, 7);
    assert.equal(lastSetFor(null, 0), null);
  });
});
