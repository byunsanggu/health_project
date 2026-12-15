import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backTarget, type BackLift } from '../setBack.ts';

/** 세트들 — 숫자는 끝낸 순서(오늘 기록의 자리), null은 아직 안 한 세트 */
function lift(exerciseId: string, ...orders: (number | null)[]): BackLift {
  return { exerciseId, sets: orders.map((order) => ({ done: order !== null, order: order ?? -1 })) };
}

describe('backTarget — "‹ 이전"이 갈 곳', () => {
  it('방금 건너뛴 세트가 먼저(전과 같다)', () => {
    assert.deepEqual(backTarget({ lifts: [lift('a', 0, null)], current: 0, skipPending: true }), { kind: 'skip' });
  });

  it('지금 운동에 끝낸 세트가 있으면 마지막으로 끝낸 세트로', () => {
    assert.deepEqual(backTarget({ lifts: [lift('a', 0, 1, null)], current: 0 }), { kind: 'set', liftIndex: 0, setIndex: 1 });
    // 두 번 — 그 세트를 다시 하게 되면(기록이 빠졌다) 그 앞 세트로
    assert.deepEqual(backTarget({ lifts: [lift('a', 0, null, null)], current: 0 }), { kind: 'set', liftIndex: 0, setIndex: 0 });
  });

  it('쉬는 중이면 그 휴식을 부른 세트로 — 다음 운동으로 넘어가는 휴식이어도', () => {
    const lifts = [lift('a', 0, 1, 2), lift('b', null, null)];
    assert.deepEqual(backTarget({ lifts, current: 1, restingFrom: 0 }), { kind: 'set', liftIndex: 0, setIndex: 2 });
    // 쉬지 않고 다음 운동 준비 중이면 — 다음 운동에 끝낸 세트가 없으니 앞 운동으로(전과 같다)
    assert.deepEqual(backTarget({ lifts, current: 1 }), { kind: 'lift', liftIndex: 0 });
  });

  it('슈퍼세트 · 묶음은 묶음 안에서 가장 최근에 끝낸 세트로', () => {
    const lifts = [lift('x', 0), lift('a', 1, 3, null), lift('b', 2, null, null)];
    const groups = [['a', 'b']];
    // b 2세트 차례(a 2세트까지 끝냄) — 가장 최근은 a 2세트
    assert.deepEqual(backTarget({ lifts, current: 2, groups }), { kind: 'set', liftIndex: 1, setIndex: 1 });
    // 묶음이 아니면 지금 운동 것만
    assert.deepEqual(backTarget({ lifts, current: 2 }), { kind: 'set', liftIndex: 2, setIndex: 0 });
    // 묶음 밖 운동(x)은 묶음에 안 든다
    assert.deepEqual(backTarget({ lifts: [lift('x', 5), lift('a', null), lift('b', null)], current: 2, groups }), { kind: 'lift', liftIndex: 1 });
  });

  it('끝낸 세트가 없으면 앞 운동으로, 첫 운동이면 없다', () => {
    assert.deepEqual(backTarget({ lifts: [lift('a', 0, 1), lift('b', null)], current: 1 }), { kind: 'lift', liftIndex: 0 });
    assert.equal(backTarget({ lifts: [lift('a', null, null)], current: 0 }), null);
  });

  it('기록이 없는 세트(order -1)로는 돌아가지 않는다', () => {
    assert.equal(backTarget({ lifts: [{ exerciseId: 'a', sets: [{ done: true, order: -1 }, { done: false, order: -1 }] }], current: 0 }), null);
  });

  it('세는 중에는 없다', () => {
    assert.equal(backTarget({ lifts: [lift('a', 0, null)], current: 0, counting: true }), null);
    assert.equal(backTarget({ lifts: [lift('a', 0, null)], current: 0, counting: true, skipPending: true }), null);
  });
});
