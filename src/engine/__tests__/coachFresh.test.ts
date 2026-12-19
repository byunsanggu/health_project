/**
 * 코치 말 돌려 쓰기 — 들은 말을 기억해서, 한 바퀴를 다 듣기 전에는 같은 말을 안 하고,
 * 운동마다 순서가 바뀐다(freshPick). 그리고 늘어난 말이 코치 말투 · 길이 규칙을 지킨다.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CUE_FAMILIES, FEEL_ACK, FORM_CUES, HEARD_MAX_TABLES, LAST_CALL, LIFT_DONE, LIFT_DONE_HARD, PUSH, PUSH_CONTROLLED, READY_SOON, REST_TIPS, WATCH_HEAVY, WRAP_CLOSE,
  afterSetLines, beforeSetLines, cleanHeardLog, cueFamily, formCueLine, freshPick, freshSeed, lastCallLine, pushLine, readySoonLine,
  restTipLine, speechSeconds, watchLine, wrapUpLines, type CoachStyle, type FreshLines,
} from '../coach.ts';
import { FEEDBACK_IN, FEEDBACK_SHORT, FEEDBACK_TOP, TRANSITION_SETTLE, restFeedbackLine, transitionLines } from '../ptSession.ts';
import { EXERCISES } from '../exercises.ts';
import { mistakesFor } from '../mistakes.ts';
import { speechPieces } from '../speech.ts';
import { speechCorpus } from '../speechCorpus.ts';

const STYLES: CoachStyle[] = ['energetic', 'gentle', 'tough', 'fun'];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const fresh = (seed: number, heard = {}): FreshLines => ({ heard: JSON.parse(JSON.stringify(heard)), seed });
/** 한 표에서 count번 고른다 */
const draw = (lines: readonly string[], mix: FreshLines, count: number, key = 'test') => range(count).map(() => freshPick(key, lines, mix));

describe('들은 말을 기억해서 고른다', () => {
  const tables = { push: PUSH.tough, tips: REST_TIPS.gentle, ready: READY_SOON.fun, wrap: WRAP_CLOSE.energetic, two: ['가', '나'] };

  it('한 표의 말을 다 듣기 전에는 같은 말을 다시 하지 않는다', () => {
    for (const [name, lines] of Object.entries(tables)) {
      for (const seed of [1, 2, 3, 99, 2026]) {
        const first = draw(lines, fresh(seed), lines.length);
        assert.equal(new Set(first).size, lines.length, `${name} ${seed}: ${first.join(' / ')}`);
      }
    }
  });

  it('바퀴가 바뀌어도 막 들은 말이 바로 또 나오지 않는다 — 표의 3분의 1 안에서는 안 겹친다', () => {
    for (const [name, lines] of Object.entries(tables)) {
      const n = lines.length;
      const gap = n < 2 ? 0 : Math.min(n - 1, Math.max(1, Math.floor(n / 3)));
      const said = draw(lines, fresh(7), n * 30);
      for (let i = 0; i < said.length; i += 1) {
        for (let j = i + 1; j <= i + gap && j < said.length; j += 1) assert.notEqual(said[i], said[j], `${name}: ${i}번째와 ${j}번째`);
      }
      // 오래 돌려도 모든 말이 고르게 나온다
      const counts = new Map<string, number>();
      for (const line of said) counts.set(line, (counts.get(line) ?? 0) + 1);
      assert.equal(counts.size, n, name);
      const mean = said.length / n;
      assert.ok(Math.min(...counts.values()) >= mean * 0.6 && Math.max(...counts.values()) <= mean * 1.4, `${name}: ${[...counts.values()].join(',')}`);
    }
  });

  it('운동마다 순서가 다르다 — 1세트가 늘 같은 말이 아니다', () => {
    const lines = PUSH.energetic;
    // 같은 기록에서 시작해도 날(씨앗)이 다르면 순서가 다르다
    const a = draw(lines, fresh(freshSeed('2026-12-01', 1764547200000)), lines.length);
    const b = draw(lines, fresh(freshSeed('2026-12-03', 1764720000000)), lines.length);
    assert.notDeepEqual(a, b);
    // 한 달 동안 매일 첫 세트에 듣는 말 — 여러 가지다
    const firsts = new Set(range(30).map((day) => freshPick('push', lines, fresh(freshSeed(`2026-11-${String(day + 1).padStart(2, '0')}`, day)))));
    assert.ok(firsts.size >= 6, `${firsts.size}`);
  });

  it('두 운동을 이어서 — 앞 운동에서 들은 말은 다음 운동 첫머리에 안 나오고, 순서도 다르다', () => {
    const lines = REST_TIPS.tough;
    const heard = {};
    const one: FreshLines = { heard, seed: freshSeed('2026-12-01', 'a') };
    const morning = draw(lines, one, 8, 'tip:tough');
    const two: FreshLines = { heard, seed: freshSeed('2026-12-03', 'b') };
    const evening = draw(lines, two, 8, 'tip:tough');
    assert.equal(new Set([...morning, ...evening]).size, 16, '다 들을 때까지 겹치지 않는다');
    // 같은 기록에서 첫 운동의 씨앗으로 골랐다면 — 다른 순서였다
    const replay = draw(lines, { heard: JSON.parse(JSON.stringify({ 'tip:tough': morning.map((line) => lines.indexOf(line)) })), seed: one.seed }, 8, 'tip:tough');
    assert.notDeepEqual(evening, replay);
  });

  it('같은 씨앗 · 같은 기록이면 늘 같은 말 — 미리 만든 말(화면 꺼짐 소리)과 실제 말이 맞는다', () => {
    const start = { 'push:tough': [3, 1], 'tip:tough': [0, 5, 9] };
    const a = fresh(42, start);
    const b = fresh(42, start);
    assert.deepEqual(draw(PUSH.tough, a, 20, 'push:tough'), draw(PUSH.tough, b, 20, 'push:tough'));
    assert.deepEqual(a.heard, b.heard);
    assert.equal(restTipLine('tough', 0, fresh(42, start)), restTipLine('tough', 0, fresh(42, start)));
  });

  it('고르면 기록에 적는다 — 표 이름마다 따로, 크기는 정해진 만큼', () => {
    const mix = fresh(5);
    pushLine('tough', 0, false, mix);
    pushLine('tough', 0, true, mix);
    restTipLine('tough', 0, mix);
    assert.deepEqual(Object.keys(mix.heard).sort(), ['push:tough', 'pushCalm:tough', 'tip:tough']);
    for (let i = 0; i < HEARD_MAX_TABLES + 40; i += 1) freshPick(`t${i}`, ['가', '나', '다'], mix);
    assert.equal(Object.keys(mix.heard).length, HEARD_MAX_TABLES);
    // 막 쓴 표가 남는다
    assert.ok(mix.heard[`t${HEARD_MAX_TABLES + 39}`]);
    assert.equal(mix.heard['push:tough'], undefined);
    // 상냥한 코치는 무리 안 하는 날의 표가 같다 — 기록도 하나
    const calm = fresh(5);
    pushLine('gentle', 0, false, calm);
    pushLine('gentle', 0, true, calm);
    assert.deepEqual(Object.keys(calm.heard), ['push:gentle']);
    assert.equal(calm.heard['push:gentle']!.length, 2);
  });

  it('들은 말 기록이 없으면 예전처럼 순번으로 고른다', () => {
    for (const style of STYLES) {
      for (const at of range(5)) {
        assert.equal(pushLine(style, at, false, null), PUSH[style][at % PUSH[style].length]);
        assert.equal(restTipLine(style, at), REST_TIPS[style][at % REST_TIPS[style].length]);
      }
      assert.equal(lastCallLine(style), LAST_CALL[style][0]);
    }
    assert.equal(lastCallLine('tough'), '하나 더! 마지막!!');
  });

  it('저장해 둔 기록을 다듬는다', () => {
    assert.deepEqual(cleanHeardLog(null), {});
    assert.deepEqual(cleanHeardLog([1, 2]), {});
    assert.deepEqual(cleanHeardLog({ a: [1, 'x', -1, 2.5, 3], b: 'no', c: [] }), { a: [1, 3], c: [] });
    const big = Object.fromEntries(range(HEARD_MAX_TABLES + 10).map((i) => [`k${i}`, range(100)]));
    const clean = cleanHeardLog(big);
    assert.equal(Object.keys(clean).length, HEARD_MAX_TABLES);
    assert.ok(Object.values(clean).every((list) => list.length <= 64));
    // 표가 줄어 없는 번호가 있어도 고를 수 있다
    assert.ok(['가', '나'].includes(freshPick('a', ['가', '나'], fresh(1, { a: [7, 9] }))));
  });
});

describe('세트 중 자세 한마디 — 종목의 짧은 말과 동작 갈래의 말을 섞는다', () => {
  it('카탈로그 종목은 갈래가 있다 — 뛰는 동작 · 스윙만 짧은 말만', () => {
    const byId = (id: string) => EXERCISES.find((item) => item.id === id)!;
    assert.equal(cueFamily(byId('leg-press')), 'legPress');
    assert.equal(cueFamily(byId('hip-thrust')), 'bridge');
    assert.equal(cueFamily(byId('glute-bridge')), 'bridge');
    assert.equal(cueFamily(byId('standing-calf-raise')), 'calf');
    assert.equal(cueFamily(byId('torso-rotation')), 'rotation');
    assert.equal(cueFamily(byId('plank')), 'antiExtension');
    assert.equal(cueFamily(byId('farmers-walk')), 'carry');
    assert.equal(cueFamily(byId('back-squat')), 'squat');
    assert.equal(cueFamily(byId('kettlebell-swing')), null);
    assert.equal(cueFamily({ id: 'custom-1', pattern: 'hinge' }), 'hinge');
  });

  it('한 바퀴 안에서 짧은 말과 갈래 말이 모두 나오고, 겹치지 않는다', () => {
    const shrug = EXERCISES.find((item) => item.id === 'dumbbell-shrug')!;
    const shorts = mistakesFor(shrug).map((item) => item.short);
    for (const style of STYLES) {
      const mix = fresh(11);
      const register = style === 'tough' ? 'tough' : style === 'gentle' ? 'polite' : 'push';
      const pool = new Set([...shorts.map((short) => formCueLine(style, null, 0, [short])!), ...FORM_CUES.isolation[register]]);
      const said = range(pool.size).map((at) => formCueLine(style, cueFamily(shrug), at, shorts, mix)!);
      assert.equal(new Set(said).size, pool.size, style);
      assert.deepEqual(new Set(said), pool, style);
    }
  });

  it('갈래 말이 없는 종목(뛰는 동작)은 짧은 말만 돌린다', () => {
    const jump = EXERCISES.find((item) => item.id === 'squat-jump')!;
    const shorts = mistakesFor(jump).map((item) => item.short);
    const said = range(6).map((at) => formCueLine('energetic', cueFamily(jump), at, shorts, fresh(3))!);
    assert.ok(said.every((line) => shorts.some((short) => line.startsWith(short))), said.join(' / '));
  });
});

describe('늘어난 말 — 줄 수 · 길이 · 말투', () => {
  it('표마다 줄 수', () => {
    for (const style of STYLES) {
      assert.ok(PUSH[style].length >= 12, `${style} PUSH`);
      assert.ok(PUSH_CONTROLLED[style].length >= 8, `${style} PUSH_CONTROLLED`);
      assert.ok(LAST_CALL[style].length >= 6, `${style} LAST_CALL`);
      assert.ok(READY_SOON[style].length >= 8, `${style} READY_SOON`);
      assert.ok(LIFT_DONE[style].length >= 8, `${style} LIFT_DONE`);
      assert.ok(LIFT_DONE_HARD[style].length >= 8, `${style} LIFT_DONE_HARD`);
      assert.ok(REST_TIPS[style].length >= 30, `${style} REST_TIPS`);
      assert.ok(WRAP_CLOSE[style].length >= 8, `${style} WRAP_CLOSE`);
    }
    // 카탈로그가 쓰는 동작 패턴은 다 있다 — 들고 걷기(파머스 워크)도
    for (const exercise of EXERCISES) assert.ok(CUE_FAMILIES.includes(exercise.pattern), exercise.pattern);
    for (const family of CUE_FAMILIES) {
      for (const register of ['push', 'polite', 'tough'] as const) assert.ok(FORM_CUES[family][register].length >= 6, `${family} ${register}`);
    }
  });

  it('숫자 사이에 끼는 말은 짧다 — 열 음절 남짓', () => {
    const syllables = (line: string) => (line.match(/[가-힣]/g) ?? []).length;
    for (const style of STYLES) {
      for (const line of [...PUSH[style], ...PUSH_CONTROLLED[style], ...LAST_CALL[style]]) {
        assert.ok(syllables(line) <= 10 && speechSeconds(line) < 2.2, `${style}: ${line}`);
      }
    }
    for (const family of CUE_FAMILIES) {
      for (const register of ['push', 'polite', 'tough'] as const) {
        for (const line of FORM_CUES[family][register]) {
          assert.ok(syllables(line) <= 11 && speechSeconds(line) < 2.6, line);
          if (register === 'tough') assert.doesNotMatch(line, /요[.!]$/, line);
          else assert.doesNotMatch(line, /(펴|열어|내려|줘|마)!$/, line);
        }
      }
    }
  });

  it('빡센 코치만 반말 — 나머지 셋은 존댓말', () => {
    const tables = [PUSH, PUSH_CONTROLLED, LAST_CALL, READY_SOON, LIFT_DONE, LIFT_DONE_HARD, REST_TIPS, WRAP_CLOSE];
    for (const style of STYLES) {
      const said = tables.flatMap((table) => table[style]).join(' ');
      if (style === 'tough') assert.doesNotMatch(said, /(니다|세요|어요|아요|해요|에요|예요|죠)[.!?]/);
      else {
        assert.doesNotMatch(said, /(해|가자|버텨|해라|하자|펴|열어|간다|이야|거야|했어)[.!]/, style);
        assert.doesNotMatch(said, /(^|\s)(야|너)(\s|,)/, style);
      }
    }
  });

  it('무리 안 하는 날의 재촉 · 마지막 하나 전 말은 끝까지 밀지 않는다', () => {
    const ALL_OUT = /마지막인 것처럼|갈아 넣|끝까지|더 할 수 있어|다 쏟|포기 안|버티는 놈|최고 기록|남은 힘 다|버티면/;
    for (const style of STYLES) {
      for (const line of [...PUSH_CONTROLLED[style], ...LAST_CALL[style]]) assert.doesNotMatch(line, ALL_OUT, `${style}: ${line}`);
    }
  });

  it('소리로 읽을 수 있는 말만 — 영어 · 숫자 · 이모지 없이, 새 조각 없이 문장 그대로', () => {
    const tables = [PUSH, PUSH_CONTROLLED, LAST_CALL, READY_SOON, LIFT_DONE, LIFT_DONE_HARD, REST_TIPS, WRAP_CLOSE];
    for (const style of STYLES) {
      for (const line of tables.flatMap((table) => table[style])) {
        assert.doesNotMatch(line, /[A-Za-z]|\p{Extended_Pictographic}/u, line);
        // 예전 "10초" 말만 숫자가 있다 — 숫자 조각으로 읽는다
        if (!line.startsWith('10초') && !line.startsWith('이제 10초')) assert.doesNotMatch(line, /\d/, line);
      }
    }
    for (const style of STYLES) {
      for (const line of REST_TIPS[style].slice(12)) {
        assert.deepEqual(speechPieces(line), line.split(/(?<=[.!?])\s+/), `종목 이름이 끼어 조각이 갈렸다: ${line}`);
      }
    }
  });
});

describe('PT가 고른 말은 전부 소리 조각이 있다', () => {
  it('들은 말 기록으로 하루를 돌려도 조각 목록 밖으로 나가지 않는다', () => {
    for (const style of STYLES) {
      const corpus = new Set(speechCorpus(style));
      const missing = new Set<string>();
      const check = (lines: string | readonly string[] | null | undefined) => {
        for (const line of typeof lines === 'string' ? [lines] : lines ?? []) {
          for (const piece of speechPieces(line, (sentence) => corpus.has(sentence))) if (!corpus.has(piece)) missing.add(`${piece} ← ${line}`);
        }
      };
      for (const day of range(3)) {
        const mix = fresh(freshSeed(`2026-12-0${day + 1}`, day));
        for (const exercise of EXERCISES.slice(day * 40, day * 40 + 40)) {
          const shorts = mistakesFor(exercise).map((item) => item.short);
          for (const setIndex of range(4)) {
            for (const restrained of [false, true]) {
              check(beforeSetLines({
                style, exerciseName: exercise.name, setIndex, totalSets: 4, weightKg: 60, repsMin: 8, repsMax: 10, targetRir: 2,
                restrained, liftIndex: setIndex, totalLifts: 6, fresh: mix,
              }));
              check(pushLine(style, setIndex, restrained, mix));
            }
            check(formCueLine(style, cueFamily(exercise), setIndex, shorts, mix));
            check(lastCallLine(style, setIndex, mix));
            check(restTipLine(style, setIndex, mix));
            check(readySoonLine(style, setIndex, mix));
            for (const feel of ['light', 'right', 'heavy'] as const) {
              for (const lastOfLift of [false, true]) check(afterSetLines({ style, feel, lastOfLift, nextWeightKg: 60, deltaKg: 0, at: setIndex, fresh: mix }));
            }
          }
        }
        check(wrapUpLines({ style, setsDone: 16, liftsDone: 5, goal: 'strength', at: day, fresh: mix }));
      }
      assert.deepEqual([...missing].slice(0, 10), [], style);
    }
  });
});

/*
 * PT 한 번(세트 열셋 · 열다섯)에 서너 번씩 같은 말을 하던 표 — 방금 세트 이야기 · "무거웠어요" 대꾸 · 무거울 때 실수를 짚는
 * 머리말 · 종목을 옮길 때 자리 잡으라는 끝말. 줄을 여섯 이상으로 늘리고 들은 말 기록으로 돌려 쓴다.
 */
describe('자주 하던 말 — 방금 세트 · 무거웠을 때 · 자리 잡기', () => {
  const fixed = (table: readonly ((...args: number[]) => string)[]) => table.map((line) => line(10, 10));
  const tablesOf = (style: CoachStyle): Record<string, readonly string[]> => ({
    top: fixed(FEEDBACK_TOP[style]), in: fixed(FEEDBACK_IN[style]), short: fixed(FEEDBACK_SHORT[style]),
    ack: FEEL_ACK[style].heavy ?? [], watch: WATCH_HEAVY[style], settle: TRANSITION_SETTLE[style],
  });

  it('표마다 코치마다 여섯 줄 이상, 같은 줄 없이', () => {
    for (const style of STYLES) {
      for (const [name, lines] of Object.entries(tablesOf(style))) {
        assert.ok(lines.length >= 6, `${style} ${name}: ${lines.length}`);
        assert.equal(new Set(lines).size, lines.length, `${style} ${name}`);
      }
    }
  });

  it('PT 한 번(세트 열다섯 · 종목 여섯)에 — 한 바퀴를 다 듣기 전에는 같은 말이 안 나온다', () => {
    for (const style of STYLES) {
      const mix = fresh(freshSeed('2026-12-19', 1766100000000));
      const said = { top: [] as string[], short: [] as string[], ack: [] as string[], watch: [] as string[], settle: [] as string[] };
      for (let set = 0; set < 15; set += 1) {
        said.top.push(restFeedbackLine(style, { reps: 10, repsMin: 8, repsMax: 10, at: set, fresh: mix }));
        said.short.push(restFeedbackLine(style, { reps: 5, repsMin: 8, repsMax: 10, at: set, fresh: mix }));
        said.ack.push(afterSetLines({ style, feel: 'heavy', lastOfLift: false, nextWeightKg: 60, deltaKg: 0, at: set, fresh: mix })[0]!);
        said.watch.push(watchLine(style, '무릎은 바깥으로', 'heavy', set, mix));
      }
      for (let lift = 0; lift < 6; lift += 1) said.settle.push(transitionLines(style, { nextName: '레그 프레스', seconds: 75, at: lift, fresh: mix }).at(-1)!);
      const tables = tablesOf(style);
      const sizes: Record<string, number> = { top: tables.top!.length, short: tables.short!.length, ack: tables.ack!.length, watch: tables.watch!.length, settle: tables.settle!.length };
      for (const [name, lines] of Object.entries(said)) {
        const n = sizes[name]!;
        assert.equal(new Set(lines.slice(0, n)).size, Math.min(n, lines.length), `${style} ${name}: ${lines.slice(0, n).join(' / ')}`);
        // 열다섯 번 중 같은 말은 고르게 — 한 줄이 몇 번 나오는지가 (15 ÷ 줄 수)에서 하나 넘게 벗어나지 않는다(전에는 표가 한두 줄이라 일곱 번 넘게)
        const counts = new Map<string, number>();
        for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
        assert.ok(Math.max(...counts.values()) <= Math.ceil(lines.length / n) + 1, `${style} ${name}: ${[...counts.entries()].map(([k, v]) => v + '×' + k).join(' / ')}`);
      }
      // 숫자는 그대로 — 방금 세트 이야기에는 늘 개수, 자리 잡기 앞에는 쉬는 시간
      assert.ok(said.top.every((line) => /10개/.test(line)) && said.short.every((line) => /5개/.test(line)), style);
      assert.ok(said.settle.every((line) => /^1분 15초 /.test(line)), style);
    }
  });

  it('말투 — 빡센 코치만 반말, 나머지는 존댓말. 영어 · 이모지 · 숫자(개수 · 시간 말고) 없이', () => {
    for (const style of STYLES) {
      const all = Object.values(tablesOf(style)).flat();
      for (const line of all) {
        assert.doesNotMatch(line, /[A-Za-z]|\p{Extended_Pictographic}/u, line);
        assert.doesNotMatch(line.replace(/10개/g, ''), /\d/, line);
        if (style === 'tough') assert.doesNotMatch(line, /(니다|세요|어요|아요|해요|에요|예요|죠)[.!?]/, line);
        else {
          assert.doesNotMatch(line, /(해|가자|버텨|해라|하자|봐|밀어|간다|올린다|본다|이야|거야|했어)[.!]/, `${style}: ${line}`);
          assert.doesNotMatch(line, /(^|\s)(야|너)(\s|,)/, `${style}: ${line}`);
        }
      }
      // 무거울 때의 머리말은 다 무게 이야기다 — 왜 지금 짚는지
      for (const head of WATCH_HEAVY[style]) assert.match(head, /무거|무게/, head);
      // 목표 아래 · 목표 안의 말에 "깔끔 · 다 채웠다"는 없다
      for (const line of [...tablesOf(style).in!, ...tablesOf(style).short!]) assert.doesNotMatch(line, /깔끔|만점|다 채/, line);
    }
  });

  it('새 말은 전부 소리 조각이 있다 — 줄마다', () => {
    for (const style of STYLES) {
      const corpus = new Set(speechCorpus(style));
      const missing: string[] = [];
      const check = (line: string) => {
        for (const piece of speechPieces(line, (sentence) => corpus.has(sentence))) if (!corpus.has(piece)) missing.push(`${piece} ← ${line}`);
      };
      for (let at = 0; at < 8; at += 1) {
        for (const reps of [4, 8, 10, 12, 20]) check(restFeedbackLine(style, { reps, repsMin: 8, repsMax: 12, at }));
        check(watchLine(style, mistakesFor(EXERCISES[0]!)[0]?.cue ?? '가슴을 펴세요', 'heavy', at));
        check(afterSetLines({ style, feel: 'heavy', lastOfLift: false, nextWeightKg: 60, deltaKg: 0, at })[0]!);
        for (const seconds of [60, 75, 90, 120]) check(transitionLines(style, { nextName: '레그 프레스', seconds, at }).at(-1)!);
      }
      assert.deepEqual(missing.slice(0, 10), [], style);
    }
  });
});
