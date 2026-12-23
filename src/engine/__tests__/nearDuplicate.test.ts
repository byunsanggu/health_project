import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildSession, type SessionTemplate } from '../session.ts';
import { planNextWeek } from '../mesocycle.ts';
import { landmarksFor } from '../muscles.ts';
import { exerciseById } from '../exercises.ts';
import { DEFAULT_GYM } from '../gym.ts';
import { nearDuplicate } from '../pain.ts';
import { swapChoices } from '../swap.ts';
import { index } from './helpers.ts';

const ex = (id: string) => exerciseById(id)!;

describe('사실상 같은 운동(nearDuplicate) — "하체인데 백스쿼트하고 스미스 스쿼트도 해?"', () => {
  it('바벨과 스미스로 하는 같은 스쿼트는 같은 운동이다 · 머신 · 덤벨 · 한 발 운동은 다른 운동이다', () => {
    assert.equal(nearDuplicate(ex('back-squat'), ex('smith-squat')), true);
    assert.equal(nearDuplicate(ex('back-squat'), ex('leg-press')), false, '레그프레스(머신)는 다른 운동');
    assert.equal(nearDuplicate(ex('back-squat'), ex('goblet-squat')), false, '고블릿(덤벨)은 다른 운동');
    assert.equal(nearDuplicate(ex('back-squat'), ex('bulgarian-split-squat')), false, '한 발 운동은 다른 동작');
    assert.equal(nearDuplicate(ex('barbell-bench-press'), ex('smith-bench-press')), true);
    assert.equal(nearDuplicate(ex('barbell-bench-press'), ex('machine-chest-press')), false);
  });

  it('레그프레스가 없는 헬스장 — 백스쿼트가 있는 날 레그프레스 대신 스미스 스쿼트를 넣지 않는다', () => {
    const lower: SessionTemplate = {
      name: '하체 ①',
      slots: [
        { exerciseId: 'back-squat', sets: 3, repRange: { min: 4, max: 6 } },
        { exerciseId: 'romanian-deadlift', sets: 2, repRange: { min: 8, max: 12 } },
        { exerciseId: 'leg-press', sets: 2, repRange: { min: 8, max: 12 } },
      ],
    };
    const gym = { ...DEFAULT_GYM, overrides: { ...DEFAULT_GYM.overrides, 'leg-press': 'unavailable' as const } };
    const plan = planNextWeek({ sessions: [], index, landmarks: landmarksFor('intermediate'), asOf: '2026-09-18', weekInBlock: 2 });
    const planned = buildSession({ template: lower, date: '2026-09-21', plan, history: [], index, gym });
    const swapped = planned.exercises.find((item) => item.substitutedFrom?.id === 'leg-press');
    assert.ok(swapped, '레그프레스 자리에 대체가 있어야 합니다');
    assert.notEqual(swapped!.exercise.id, 'smith-squat', '백스쿼트와 같은 운동을 두 번 넣었습니다');
    assert.ok(!planned.exercises.some((item) => item !== swapped && nearDuplicate(item.exercise, swapped!.exercise)),
      '대체가 그날 다른 운동과 같은 운동입니다: ' + swapped!.exercise.name);
  });

  it('바꾸기 추천 — 그날 백스쿼트가 있으면 레그프레스 대신 스미스 스쿼트를 맨 앞에 두지 않는다', () => {
    const today = ['back-squat', 'romanian-deadlift', 'leg-press'];
    const without = swapChoices({ exercise: ex('leg-press'), today: ['leg-press'], limit: 10 }).map((choice) => choice.exercise.id);
    const withSquat = swapChoices({ exercise: ex('leg-press'), today, limit: 10 }).map((choice) => choice.exercise.id);
    if (without.includes('smith-squat')) {
      assert.ok(withSquat.indexOf('smith-squat') === -1 || withSquat.indexOf('smith-squat') > without.indexOf('smith-squat') || withSquat[0] !== 'smith-squat',
        '스미스 스쿼트가 그대로 앞에 있습니다: ' + withSquat.join(', '));
      assert.notEqual(withSquat[0], 'smith-squat');
    }
  });
});
