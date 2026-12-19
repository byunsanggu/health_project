import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MISTAKES, mistakeToWatch, mistakesFor } from '../mistakes.ts';
import { EXERCISES, exerciseById } from '../exercises.ts';
import { WATCH_HEAVY, beforeSetLines, formCueLine, speechSeconds, watchLine } from '../coach.ts';

const squat = exerciseById('back-squat')!;

describe('흔한 실수 목록', () => {
  it('목록의 종목은 모두 실제 종목이다', () => {
    for (const id of Object.keys(MISTAKES)) assert.ok(exerciseById(id), id);
  });

  it('모든 종목에 짚을 실수가 하나 이상 있다', () => {
    for (const exercise of EXERCISES) assert.ok(mistakesFor(exercise).length > 0, exercise.name);
  });

  it('한 종목 안에서 같은 실수가 두 번 나오지 않는다', () => {
    for (const [id, list] of Object.entries(MISTAKES)) {
      assert.equal(new Set(list.map((item) => item.id)).size, list.length, id);
    }
  });

  it('고치는 말은 존댓말 "~세요"로 끝나고 문장부호는 붙이지 않는다', () => {
    for (const exercise of EXERCISES) {
      for (const item of mistakesFor(exercise)) {
        assert.match(item.cue, /세요$/, `${exercise.name}: ${item.cue}`);
        assert.doesNotMatch(item.short, /[.!?]$/, item.short);
        assert.ok(item.sign.length > 0 && item.why.length > 0);
      }
    }
  });

  it('세트 중 짧은 말은 숫자 사이에 들어갈 만큼 짧다', () => {
    for (const exercise of EXERCISES) {
      const shorts = mistakesFor(exercise).map((item) => item.short);
      for (let at = 0; at < shorts.length; at += 1) {
        for (const style of ['energetic', 'gentle', 'tough', 'fun'] as const) {
          const line = formCueLine(style, exercise.pattern, at, shorts)!;
          assert.ok(speechSeconds(line) < 2.6, line);
          assert.doesNotMatch(line, /[.!]{2}|요요/, line);
        }
      }
    }
  });
});

describe('이번 세트에 짚을 실수', () => {
  const base = { exercise: squat, totalSets: 4 };

  it('회원이 체크한 실수가 제일 먼저다 — 첫 세트와 마지막 세트에', () => {
    const first = mistakeToWatch({ ...base, setIndex: 0, flagged: ['heels-up'] })!;
    assert.equal(first.moment, 'flagged');
    assert.equal(first.mistake.id, 'heels-up');
    assert.equal(mistakeToWatch({ ...base, setIndex: 3, flagged: ['heels-up'] })!.moment, 'flagged');
    assert.equal(mistakeToWatch({ ...base, setIndex: 1, flagged: ['heels-up'] }), null, '중간 세트마다 잔소리하지 않는다');
  });

  it('무거웠다고 하면 무거울 때 무너지는 실수를 짚는다', () => {
    const picked = mistakeToWatch({ ...base, setIndex: 1, afterHeavy: true })!;
    assert.equal(picked.moment, 'heavy');
    assert.equal(picked.mistake.underLoad, true);
  });

  it('처음 하는 종목은 첫 세트에 제일 흔한 실수 하나', () => {
    const picked = mistakeToWatch({ ...base, setIndex: 0, firstTime: true })!;
    assert.equal(picked.moment, 'first');
    assert.equal(picked.mistake.id, MISTAKES['back-squat']![0]!.id);
  });

  it('마지막 세트는 지칠 때 무너지는 실수를 짚는다', () => {
    assert.equal(mistakeToWatch({ ...base, setIndex: 3 })!.moment, 'lastSet');
  });

  it('평범한 중간 세트에는 아무것도 짚지 않는다', () => {
    assert.equal(mistakeToWatch({ ...base, setIndex: 1 }), null);
  });
});

describe('코치가 실수를 짚는 말', () => {
  it('짚을 실수가 있으면 동작 포인트 대신 그걸 말한다 — 한 세트에 한 가지', () => {
    const lines = beforeSetLines({
      style: 'tough', exerciseName: '백 스쿼트', setIndex: 1, totalSets: 4, weightKg: 100,
      repsMin: 6, repsMax: 10, targetRir: 2, cues: ['가슴을 펴고'],
      watch: { cue: '무릎을 발끝 방향으로 밀어 주세요', short: '무릎은 바깥으로', moment: 'heavy' },
    }).join(' ');
    // 반말 코치는 짧은 말로 — 반말 머리 뒤에 "밀어 주세요"를 붙이지 않는다. 무거울 때의 머리말은 표에서 돌려 쓴다(WATCH_HEAVY)
    assert.ok(WATCH_HEAVY.tough.some((head) => lines.includes(`${head} 무릎은 바깥으로!`)), lines);
    assert.doesNotMatch(lines, /가슴을 펴고|주세요/);
  });

  it('왜 지금 말하는지가 앞에 붙는다', () => {
    assert.match(watchLine('gentle', '뒤꿈치로 바닥을 누르세요', 'flagged'), /^체크해 두신 부분입니다/);
    for (const style of ['energetic', 'gentle', 'tough', 'fun'] as const) {
      assert.match(watchLine(style, '뒤꿈치로 바닥을 누르세요', 'lastSet'), /지칠|지치면/, style);
      assert.match(watchLine(style, '뒤꿈치로 바닥을 누르세요', 'heavy'), /무거울/, style);
    }
  });
});

describe('같은 실수를 세 번 짚지 않는다', () => {
  const base = { exercise: squat, totalSets: 4 };

  it('오늘 이미 짚은 실수는 다시 고르지 않는다 — 쉬는 동안 설명에서 한 말을 첫 세트 앞에서 또 하지 않는다', () => {
    const first = MISTAKES['back-squat']![0]!.id;
    const picked = mistakeToWatch({ ...base, setIndex: 0, firstTime: true, said: [first] })!;
    assert.notEqual(picked.mistake.id, first);
    const all = MISTAKES['back-squat']!.map((item) => item.id);
    assert.equal(mistakeToWatch({ ...base, setIndex: 3, afterHeavy: true, said: all }), null, '다 짚었으면 아무것도');
  });

  it('맨몸 운동은 "무거웠다"는 답으로 "무거울수록 자세가 먼저"를 짚지 않는다', () => {
    const pushUp = exerciseById('push-up')!;
    const picked = mistakeToWatch({ exercise: pushUp, totalSets: 2, setIndex: 1, afterHeavy: true, bodyweight: true });
    assert.ok(!picked || picked.moment !== 'heavy', JSON.stringify(picked));
  });

  it('딥스에 벤치 이야기를 하지 않는다', () => {
    for (const id of ['chest-dip', 'machine-triceps-dip', 'triceps-dip']) {
      for (const item of MISTAKES[id] ?? []) assert.doesNotMatch(item.cue, /벤치/, id);
    }
  });

  it('랫 풀다운 — 세트 중 짧은 말과 고치는 말이 같은 방향이다', () => {
    const lean = MISTAKES['lat-pulldown']!.find((item) => item.id === 'lean-back')!;
    assert.ok(lean.cue.startsWith(lean.short), `${lean.short} / ${lean.cue}`);
  });
});
