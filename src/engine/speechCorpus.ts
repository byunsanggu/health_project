/**
 * 코치가 할 수 있는 말 전부 — 코치 목소리 조각을 만들 목록.
 *
 * 소리를 만드는 쪽(tools/voice)이 이걸로 무엇을 만들지 정하고, 테스트가 아무 입력으로나 만든
 * 말이 이 목록 밖으로 나가지 않는지 본다. 말을 새로 쓰면 여기에도 들어와야 하고, 빠지면
 * 테스트가 잡는다 — 코치 목소리는 기기 음성합성으로 대신 읽지 않으니, 빠진 조각은 소리가 안 난다.
 *
 * 숫자 값마다 다 돌릴 필요는 없다 — 숫자는 따로 조각(numberInventory)이 있다. 여기서는
 * 말의 모양(갈래 · 돌려 쓰는 순번)을 다 밟는다.
 */
import {
  COACH_STYLES, CUE_FAMILIES, FEELS, FEEL_ACK, LAST_CALL, LIFT_DONE, LIFT_DONE_HARD, PUSH, PUSH_CONTROLLED, READY_SOON, REST_TIPS, WATCH_HEAVY, WRAP_CLOSE,
  afterSetLines, askFeelLine, beforeSetLines, formCueLine, lastCallLine, liftNameLine,
  ptStartLine, pushLine, readySoonLine, restTipLine, resumeFromLine, resumeLine, sessionStartLines, setupLines, watchLine,
  wrapUpLines, type CoachStyle, type Feel,
} from './coach.ts';
import { exerciseGuideLines, restGuideLines } from './coachGuide.ts';
import { demoFor } from './demos.ts';
import { EXERCISES } from './exercises.ts';
import { mistakesFor, type MistakeMoment } from './mistakes.ts';
import {
  COOLDOWN_STEPS, FINISHER_FORMATS, FINISHER_ZONES, MOBILITY_STEPS, cooldownDoneLine, finisherCueLine, finisherIntroLine, cooldownLine, cooldownSwitchLine, mobilityDoneLine, mobilityLine,
  FEEDBACK_IN, FEEDBACK_SHORT, FEEDBACK_TOP, TRANSITION_SETTLE,
  restAnnounceLine, restBreathLine, restCheerLine, restCueLine, restFeedbackLine, skipLiftLine, skipSetLine, stopHintLine, weightChangedLine, setsChangedLine, repsChangedLine, timeCheck, transitionLines, trimLine, warmupDoneLine, warmupRestLine, warmupSetLine,
} from './ptSession.ts';
import { setupFor } from './setupGuide.ts';
import { numberInventory, sentences, speechNames, speechPieces } from './speech.ts';
import { buildCues, koreanCount } from './tempo.ts';
import { buildHoldCues, holdCountdownWord, holdFeedbackLine } from './hold.ts';
import { isTimed } from './exercises.ts';
import { forSpeech, screenOnly } from './coach.ts';
import { CARDIO } from './cardio.ts';
import { seasonDayLine } from './season.ts';
import { fiveMinuteAskLine } from './shortSession.ts';
import { CIRCUIT_MOVE_IDS, circuitCardioSpeechSamples, circuitNextLine, circuitSpeechSamples, circuitStrengthIntroLine } from './circuit.ts';
import { exerciseById } from './exercises.ts';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const MOMENTS: MistakeMoment[] = ['flagged', 'heavy', 'first', 'lastSet'];

/** 앱이 직접 하는 짧은 말 — 세기 시작 · 들어 보기 */
export const APP_SAYINGS: readonly string[] = ['시작', '하나', '둘', '셋', '하나, 둘, 셋', '하나, 둘, 셋, 넷'];

/**
 * 통째로 만들어 두는 문장 — 모든 코치가 같이 쓰는 설명(세팅 · 동작 · 실수 · 몸 풀기 · 스트레칭).
 * 숫자가 들어 있어도("경사 3에서 5") 쪼개지 않고 한 문장으로 읽는다.
 */
export function wholeSentences(): Set<string> {
  const texts: string[] = [];
  for (const exercise of EXERCISES) {
    texts.push(...setupFor(exercise), ...demoFor(exercise).cues);
    for (const mistake of mistakesFor(exercise)) texts.push(mistake.sign, mistake.cue);
  }
  for (const step of [...MOBILITY_STEPS, ...COOLDOWN_STEPS]) texts.push(step.cue);
  const out = new Set<string>();
  for (const text of texts) {
    const base = text.trim().replace(/[.!?]+$/, '');
    for (const mark of ['.', '!']) for (const sentence of sentences(forSpeech(base + mark))) out.add(sentence);
  }
  return out;
}

/** 한 코치가 하는 말 전부 (화면 글 그대로 — 아직 조각으로 나누기 전). */
export function coachTexts(style: CoachStyle): string[] {
  const out: string[] = [];
  const say = (lines: string | readonly string[] | null | undefined) => {
    if (!lines) return;
    if (typeof lines === 'string') out.push(lines);
    else out.push(...lines);
  };
  const last = (weightKg: number) => ({ date: '2026-10-01', daysAgo: 7, weightKg, reps: 10, rir: 2, sets: 3 });

  // 세트 전 — 갈래(첫 세트 · 중간 · 마지막 · 마지막 종목 · 무리 안 하는 날 · 지난번 대비)와 돌려 쓰는 순번
  for (const exercise of EXERCISES) {
    const cues = demoFor(exercise).cues;
    const mistakes = mistakesFor(exercise);
    for (const setIndex of range(4)) {
      for (const restrained of [false, true]) {
        for (const liftIndex of range(6)) {
          say(beforeSetLines({
            style, exerciseName: exercise.name, setIndex, totalSets: 4, weightKg: 60, repsMin: 8, repsMax: 10,
            targetRir: 2, restrained, liftIndex, totalLifts: 6, cues,
            last: setIndex === 0 ? last([50, 60, 70][liftIndex % 3]!) : null,
            firstTime: liftIndex === 0, setup: setupFor(exercise), machineSetting: liftIndex === 1 ? '시트 4' : null,
          }));
        }
      }
    }
    say(beforeSetLines({ style, exerciseName: exercise.name, setIndex: 0, totalSets: 3, weightKg: 0, repsMin: 10, repsMax: 10, targetRir: 3 }));
    for (const mistake of mistakes) {
      for (const moment of MOMENTS) say(watchLine(style, mistake.cue, moment));
      // 무거울 때의 머리말은 표에서 돌려 쓴다 — 줄마다
      for (const at of range(WATCH_HEAVY[style].length)) say(watchLine(style, mistake.cue, 'heavy', at));
    }
    const shorts = mistakes.map((item) => item.short);
    for (const at of range(shorts.length)) say(formCueLine(style, exercise.pattern, at, shorts));
    say(exerciseGuideLines(style, exercise));
    say(restGuideLines(style, exercise));
    // 그날 첫 종목(앞에 쉬는 시간 없음) · 처음 하는 종목의 세팅 뒤(자리 잡는 말 생략)
    say(restGuideLines(style, exercise, { resting: false }));
    say(restGuideLines(style, exercise, { resting: false, grip: false }));
    // PT 첫 워밍업 앞 — 이름 · 세팅 순서
    say(liftNameLine(style, exercise.name));
    say(setupLines(style, setupFor(exercise)));
    // 쉬는 동안 다음 세트 포인트 — 빡센 코치는 짧은 말, 나머지는 고치는 말 · 동작 설명
    for (const at of range(2)) {
      if (style === 'tough') for (const mistake of mistakes) say(restCueLine(style, mistake.short, at));
      else {
        for (const mistake of mistakes) say(restCueLine(style, mistake.cue, at));
        for (const cue of cues) say(restCueLine(style, cue, at));
      }
    }
  }
  // 쉬는 동안 — 방금 세트 이야기(돌려 쓰는 줄 전부) · 격려 · 숨 고르기
  const feedbackLines = Math.max(FEEDBACK_TOP[style].length, FEEDBACK_IN[style].length, FEEDBACK_SHORT[style].length);
  for (const at of range(feedbackLines)) {
    for (const reps of [3, 8, 10, 12]) {
      for (const lastWeightKg of [null, 57.5, 55]) say(restFeedbackLine(style, { reps, repsMin: 8, repsMax: 10, weightKg: 60, lastWeightKg, at }));
    }
  }
  for (const at of range(3)) {
    for (const kind of ['lastSet', 'half', 'general'] as const) say(restCheerLine(style, kind, at));
    say(restBreathLine(style, at));
  }
  for (const weightKg of [0, 42.5, 60]) say(weightChangedLine(style, weightKg));
  // PT 화면에서 세트 수 · 목표 개수를 바꿨을 때
  for (const change of ['more', 'less', 'end'] as const) say(setsChangedLine(style, change, 4));
  say(repsChangedLine(style, 8));
  // 세트 중 자세 한마디 — 동작 갈래마다 전부(PT는 종목의 짧은 말과 섞어 돌려 쓴다)
  for (const family of CUE_FAMILIES) {
    for (const at of range(12)) say(formCueLine(style, family, at));
  }

  // 세트 중 — 두 개 전 · 마지막 하나 · 세는 말
  for (const at of range(Math.max(PUSH[style].length, PUSH_CONTROLLED[style].length))) { say(pushLine(style, at)); say(pushLine(style, at, true)); }
  // 마지막 하나 전 — 숫자와 붙어 한 조각("아홉, 하나 더!")이 되므로 줄마다 숫자를 다 밟는다
  for (const at of range(LAST_CALL[style].length)) say(lastCallLine(style, at));
  for (let max = 1; max <= 30; max += 1) {
    for (const min of [1, Math.max(1, max - 4), max]) {
      for (const at of range(LAST_CALL[style].length)) say(buildCues({ repRange: { min, max }, lastCall: lastCallLine(style, at) }).map((cue) => cue.say));
      say(buildCues({ repRange: { min, max } }).map((cue) => cue.say));
    }
  }
  for (let n = 1; n <= 30; n += 1) say(resumeFromLine(style, koreanCount(n)));

  // 버티기(플랭크) — 세트 앞 · 세는 말(시작 · 절반 · 5초 전 · 넷 셋 둘 하나 · 끝) · 쉬는 동안 한마디
  for (const exercise of EXERCISES.filter((item) => isTimed(item))) {
    for (const setIndex of range(4)) {
      for (const restrained of [false, true]) {
        for (const liftIndex of range(6)) {
          say(beforeSetLines({
            style, exerciseName: exercise.name, setIndex, totalSets: 4, weightKg: 0, repsMin: 20, repsMax: 30, targetRir: 2,
            restrained, liftIndex, totalLifts: 6, cues: demoFor(exercise).cues, seconds: true,
            last: setIndex === 0 && liftIndex % 2 ? { date: '2026-10-01', daysAgo: 7, weightKg: 0, reps: 30, rir: 2, sets: 3 } : null,
          }));
        }
      }
    }
  }
  for (const seconds of [10, 15, 20, 30, 45, 60, 90]) say(buildHoldCues({ seconds, style }).map((cue) => cue.say));
  for (const seconds of [10, 25, 30, 35]) say(holdFeedbackLine(style, { seconds, min: 20, max: 30 }));
  for (const left of [1, 2, 3, 4]) say(holdCountdownWord(left));
  for (const at of range(4)) {
    for (const lastOfLift of [false, true]) say(afterSetLines({ style, feel: 'right', lastOfLift, at, setsDone: 2, seconds: true }));
  }

  // 세트 후 — 종목 끝 말 · 무거웠을 때 대꾸가 제일 길다(LIFT_DONE · LIFT_DONE_HARD · FEEL_ACK)
  const acks = Math.max(...Object.values(FEEL_ACK[style]).map((lines) => lines?.length ?? 0));
  for (const at of range(Math.max(8, LIFT_DONE[style].length, LIFT_DONE_HARD[style].length, acks))) {
    say(askFeelLine(style, at));
    for (const feel of FEELS.map((item) => item.id) as Feel[]) {
      for (const deltaKg of [2.5, -5, 0]) {
        for (const lastOfLift of [false, true]) say(afterSetLines({ style, feel, lastOfLift, nextWeightKg: 62.5, deltaKg, at, setsDone: 3 }));
      }
      say(afterSetLines({ style, feel, lastOfLift: false, nextWeightKg: 60, deltaKg: 0, at, weightPr: true, name: '민수' }));
      for (const daysAgo of [7, 21]) say(afterSetLines({ style, feel, lastOfLift: false, nextWeightKg: 60, deltaKg: 0, at, growth: { daysAgo, thenReps: 8, nowReps: 10 } }));
      for (const lastOfLift of [false, true]) say(afterSetLines({ style, feel, lastOfLift, at, stopReason: '계획한 4세트를 마쳤습니다' }));
    }
  }

  // 쉬는 동안
  for (const at of range(REST_TIPS[style].length + 2)) say(restTipLine(style, at));
  for (const at of range(READY_SOON[style].length)) say(readySoonLine(style, at));

  // 시작 · 끝 — 마지막 인사(WRAP_CLOSE)를 다 밟는다
  for (const at of range(Math.max(6, WRAP_CLOSE[style].length))) {
    for (const goal of ['hypertrophy', 'strength', 'fatLoss', 'conditioning', 'general', null] as const) {
      say(wrapUpLines({ style, setsDone: 16, liftsDone: 5, grew: at % 2 ? 2 : 0, weekDone: at % 3 === 0 ? 3 : 1, weekTarget: 3, goal, at, name: at % 2 ? '민수' : null }));
    }
    say(wrapUpLines({ style, setsDone: 12, liftsDone: 4, firstEver: true, at }));
  }
  for (const minutes of [undefined, 45]) {
    const common = { style, sessionName: '하체 A', lifts: 5, minutes, name: '민수' };
    say(sessionStartLines(common));
    say(sessionStartLines({ ...common, firstEver: true }));
    say(sessionStartLines({ ...common, phase: 'deload' }));
    say(sessionStartLines({ ...common, weekInBlock: 1, accumulationWeeks: 4, streakWeeks: 3 }));
    say(sessionStartLines({ ...common, weekInBlock: 4, accumulationWeeks: 4 }));
    say(sessionStartLines({ ...common, condition: 50 }));
    say(sessionStartLines({ ...common, resuming: true }));
  }
  say(resumeLine(style));
  say(ptStartLine(style));
  for (const info of COACH_STYLES) say(info.sample);

  // PT 세션 — 워밍업 · 휴식 안내 · 종목 이동 · 시간 · 몸 풀기 · 스트레칭
  const steps = [{ weightKg: 0, reps: 10, restSeconds: 45 }, { weightKg: 40, reps: 5, restSeconds: 60 }, { weightKg: 60, reps: 3, restSeconds: 90 }];
  const [one, two] = [EXERCISES[0]!.name, EXERCISES[1]!.name];
  for (const index of range(3)) say(warmupSetLine(style, one, index, steps));
  say(warmupSetLine(style, one, 0, steps, false, { named: false }));
  say(warmupRestLine(style, 45));
  say(warmupDoneLine(style));
  say(stopHintLine(style));
  // PT 화면의 "다음 ›" · "다음 운동 ›" — 건너뛰었다는 한마디(뒤에 다음 것의 말이 이어진다)
  say(skipSetLine(style));
  say(skipLiftLine(style));
  for (const firstTime of [false, true]) {
    say(restAnnounceLine(style, { seconds: 90, nextSet: 2, firstTime }));
    say(restAnnounceLine(style, { seconds: 30, nextSet: 1, firstTime, nextName: two }));
  }
  for (const at of range(TRANSITION_SETTLE[style].length)) say(transitionLines(style, { nextName: one, seconds: 75, at }));
  say(transitionLines(style, { nextName: one, seconds: 60, machineSetting: '시트 4' }));
  say(transitionLines(style, { nextName: one, seconds: 90, firstTime: true }));
  say(trimLine(style, [{ name: one, sets: 1 }, { name: two, sets: 2 }]));
  /*
   * 이름을 소리로 못 부르는 운동(직접 만든 운동 — 녹음이 없다): 이름 없는 이동 안내("다음 동작입니다.") · 짝 종목 휴식 ·
   * 줄인 세트. 이름은 화면에만 붙는다(screenOnly) — 새 조각이 생기지 않는다(customExercise.test.ts가 본다).
   */
  const custom = '직접 만든 운동';
  for (const firstTime of [false, true]) say(transitionLines(style, { nextName: custom, named: false, seconds: 75, firstTime }));
  say(restAnnounceLine(style, { seconds: 30, nextSet: 1, nextName: screenOnly(custom) }));
  say(trimLine(style, [{ name: one, sets: 1 }, { name: custom, sets: 2, spoken: false }]));
  say(trimLine(style, [{ name: custom, sets: 2, spoken: false }]));
  say(timeCheck(style, { elapsedSeconds: 1500, plannedSeconds: 3000, said: [] })?.line);
  say(timeCheck(style, { elapsedSeconds: 2460, plannedSeconds: 3000, said: ['half'] })?.line);
  for (const step of MOBILITY_STEPS) for (const index of [0, 1]) say(mobilityLine(style, step, index, 6, 5));
  say(mobilityDoneLine(style));
  for (const step of COOLDOWN_STEPS) for (const index of [0, 1]) say(cooldownLine(style, step, index, 6));
  say(cooldownSwitchLine(style));
  say(cooldownDoneLine(style));
  // 마무리 운동(피니셔) — 소개(진행 방식 · 유산소 종목 × 세기) · 시계 도는 동안의 한마디
  for (const format of FINISHER_FORMATS) say(finisherIntroLine(style, { kind: 'wod', minutes: 10, format }));
  for (const cardio of CARDIO) {
    for (const zone of FINISHER_ZONES) say(finisherIntroLine(style, { kind: 'cardio', minutes: 12, name: cardio.name, zone }));
  }
  for (const moment of ['start', 'half', 'oneMinute', 'last10', 'done'] as const) say(finisherCueLine(style, moment));
  for (const zone of FINISHER_ZONES) say(finisherCueLine(style, 'zone', zone));

  // 시즌 대회 당일 — 오른 시즌 · 같은 무대에 다시 서는 시즌
  for (const outcome of ['promoted', 'again'] as const) say(seasonDayLine(style, outcome));
  // 5분만 하기 — 5분이 차면 계속할지 묻는다
  say(forSpeech(fiveMinuteAskLine(style)));
  // 서킷 운동 — 본 운동 소개(방식 · 분) · 30초 남음 · 마지막 · 끝 · 한 바퀴, 다음 동작(이름 · 회 · 초).
  // 시작 · 절반 · 1분 남음 · 10초는 마무리 운동 말을, 몸 풀기 · 스트레칭은 PT 말을 그대로 쓴다
  say(circuitSpeechSamples(style));
  for (const id of CIRCUIT_MOVE_IDS) {
    const exercise = exerciseById(id);
    if (!exercise) continue;
    for (const amount of [8, 12, 20, 30, 45]) {
      say(circuitNextLine(style, { name: exercise.name, amount, unit: 'reps' }));
      say(circuitNextLine(style, { name: exercise.name, amount, unit: 'seconds' }));
    }
  }
  // 서킷 유산소(로잉 250미터 · 자전거 12칼로리 · 꾸준한 유산소 10분) · 근력 파트 시작(첫 동작 이름 · 횟수)
  say(circuitCardioSpeechSamples(style));
  for (const reps of [5, 6, 8, 10]) say(circuitStrengthIntroLine(style, { name: one, amount: reps, unit: 'reps' }));

  say(APP_SAYINGS);
  return out;
}

/** 한 코치 목소리로 만들 조각 전부. */
export function speechCorpus(style: CoachStyle): string[] {
  const wholes = wholeSentences();
  const pieces = new Set<string>([...numberInventory(), ...speechNames()]);
  for (const text of coachTexts(style)) {
    for (const piece of speechPieces(text, (sentence) => wholes.has(sentence))) pieces.add(piece);
  }
  return [...pieces];
}
