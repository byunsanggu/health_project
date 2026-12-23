import { CONDITIONING_ONLY, EXERCISES, exerciseById, isTimed, isUnloaded } from './exercises.ts';
import { EXERCISE_REQUIREMENTS } from './equipment.ts';
import { isAvailableAt, type GymProfile } from './gym.ts';
import type { RepRange } from './load.ts';
import { BEGINNER_EXCLUDED, BODYWEIGHT_REPS, HARD_BODYWEIGHT, TECHNICAL_LIFTS, heavyPullRange, isStrengthLift } from './onboarding.ts';
import { nearDuplicate, screenExercise, similarity } from './pain.ts';
import { cleanRange } from './repRules.ts';
import { primaryMuscle, type SessionSlot, type SessionTemplate } from './session.ts';
import type { Exercise, PainReport, TrainingLevel } from './types.ts';

/**
 * 운동 중에 다른 운동으로 바꾸기.
 *
 * "운동 중에 운동 대체할 수 있는 게 없는데? 누가 풀업 사용하고 있거나 하기 싫으면 다른 운동으로 대체가 필요할 듯."
 * 기구에 사람이 있을 때 · 그 기구가 없을 때 · 그냥 하기 싫을 때 — 셋 다 같은 일이다: 비슷한 운동 몇 개 중 하나를 고른다.
 * 그래서 고를 것을 셋까지만 내놓는다. 첫 줄이 추천이다.
 *
 * 후보가 되는 것
 *   · 같은 부위(가장 많이 쓰는 근육이 같다)를 비슷한 동작으로 — 스쿼트 · 런지는 무릎 갈래 하나, 힌지는 힌지, 미는 운동은 미는
 *     방향(가슴 앞 · 머리 위)끼리, 당기는 운동은 당기는 운동끼리(세로 당기기가 먼저, 로우는 그다음), 한 근육 운동은 한 근육
 *     운동끼리. 근육 겹침(similarity)이 절반은 넘어야 한다 — 그보다 낮으면 다른 운동이지 대체가 아니다.
 *   · 이 헬스장에 있고, 오늘 아픈 곳에 막히지 않고(통증 게이트가 대체 · 중단으로 보는 종목은 뺀다), 뺀 종목이 아니다.
 *   · 초보 규칙 — 처음엔 한 개도 못 하는 맨몸 종목(풀업 · 딥스 …) · 초보에게 안 주는 종목은 안 주고, 아직 안 배운 바벨 기술
 *     종목(백 스쿼트 · 데드리프트 …)도 안 준다(프로그램이 일부러 미뤄 둔 것을 "바꾸기" 한 번으로 들이면 안 된다).
 *   · 오늘 목록에 이미 있는 종목은 아니다 — 그건 바꾸기가 아니라 같은 운동을 두 번 하는 것이다.
 *   · 마무리 운동에만 쓰는 숨찬 동작은 아니다. 버티는 종목(플랭크)은 버티는 종목끼리.
 *
 * 순서 — 지금 비어 있을 것 같고 바로 시작할 수 있는 것부터.
 *   · 다른 자리(다른 기구)가 먼저다. 풀업 철봉에 사람이 있으면 같은 철봉의 친업은 뒤로, 랫 풀다운이 앞으로. 바벨 랙이 차
 *     있으면 같은 바벨을 쓰는 종목은 뒤로. 덤벨 · 매트 · 벤치처럼 여러 개 있는 것은 자리로 세지 않는다.
 *   · 그다음 자극이 많이 겹치는 것, 같은 동작 갈래, 준비가 빠른 기구(핀만 꽂는 머신 · 케이블 > 덤벨 > 밴드 · 맨몸 > 스미스 >
 *     원판을 끼우는 바벨), 해 본 적 있는 종목(무게를 기록으로 정한다).
 *   · 체중이 곧 무게인 맨몸 종목(풀업 · 친업 · 딥스)은 해 본 적 있을 때만 앞으로.
 *   · 더 가벼운 기구로 내려가면 그 사람 무게를 못 싣는다 — 큰 운동은 한 칸 내려갈 때마다 뒤로, 무게를 싣던 운동을 맨몸 · 밴드로
 *     바꾸면 더 뒤로(lighterPenalty).
 */

export interface SwapInput {
  /** 바꿀 종목 */
  exercise: Exercise;
  /** 오늘 목록의 종목 id — 끝낸 것까지. 후보에서 뺀다 */
  today: readonly string[];
  /** 이 헬스장 기구로 할 수 있는 종목(equipment.ts availableExercises). 없으면 전부 */
  available?: readonly Exercise[];
  /** 기구 종류(스미스 · 케이블 …)로 한 번 더 거른다 */
  gym?: GymProfile;
  pain?: readonly PainReport[];
  /** 뺀 종목(오늘만 뺀 것까지) */
  excluded?: Iterable<string>;
  level?: TrainingLevel;
  /**
   * 지금까지 배운 바벨 기술 종목(blocks.ts technicalIntroduced). null이면 다 배운 사람. 없으면 초보는 아무것도 안 배운 것으로,
   * 초보가 아니면 다 배운 것으로 본다.
   */
  learning?: readonly string[] | null;
  /** 해 본 적 있는 종목 — 무게를 기록으로 정할 수 있어서 조금 앞으로 */
  known?: Iterable<string>;
  /** 몇 개까지(기본 3) */
  limit?: number;
}

export interface SwapChoice {
  exercise: Exercise;
  /** 근육 겹침(0~1, 소수 둘째 자리) */
  overlap: number;
  /** 지금 종목과 같은 동작 갈래(pattern)인가 */
  samePattern: boolean;
  /** 지금 종목과 다른 자리(기구)에서 하는가 — 그 기구에 사람이 있어도 할 수 있다 */
  otherStation: boolean;
}

export const SWAP_LIMIT = 3;

/** 대체로 인정할 최소 근육 겹침. 이보다 낮으면 다른 운동이지 대체가 아니다. */
const MIN_OVERLAP = 0.5;
/** 그날 다른 운동과 사실상 같은 운동(nearDuplicate)은 이만큼 뒤로 — 다른 기구 · 다른 동작 후보가 먼저 */
const DUPLICATE_PENALTY = 0.4;

/** 여러 개 있거나 어디서나 되는 것 — 자리로 세지 않는다(덤벨 랙 · 매트 · 벤치 · 밴드). */
const SHARED_GEAR: ReadonlySet<string> = new Set([
  'floor', 'dumbbells', 'kettlebells', 'resistance-bands', 'bench-flat', 'bench-incline', 'plyo-box', 'ab-bench',
]);

/** 준비가 빠른 기구 — 핀만 꽂는 머신 · 케이블이 먼저, 원판을 끼우는 바벨이 맨 뒤. */
const SETUP_BONUS: Readonly<Record<Exercise['equipment'], number>> = {
  machine: 0.06, cable: 0.06, dumbbell: 0.04, band: 0.03, bodyweight: 0.02, smith: 0.01, barbell: 0,
};

/**
 * 얼마나 무겁게 실을 수 있는 기구인가. 큰 운동(스쿼트 · 프레스 · 로우 …)을 이보다 가벼운 기구로 바꾸면 그 사람 무게를 못 싣는다 —
 * 백 스쿼트 100kg 대신 고블릿 스쿼트를 맨 앞에 두지 않는다(핵 스쿼트 · 레그프레스가 먼저).
 */
const LOAD_CEILING: Readonly<Record<Exercise['equipment'], number>> = {
  barbell: 3, smith: 3, machine: 3, cable: 2, dumbbell: 2, band: 1, bodyweight: 1,
};

/** 한 근육 운동 · 몸통 운동인가 */
function small(exercise: Exercise): boolean {
  return exercise.pattern === 'isolation' || exercise.pattern === 'core';
}

/**
 * 더 가벼운 기구로 내려가는 만큼 뒤로 — 큰 운동은 한 칸 0.05, 두 칸(바벨 · 머신 → 맨몸 · 밴드) 0.15. 한 근육 운동은 기구 무게
 * 차이가 자극을 크게 바꾸지 않아 무게를 싣던 것을 맨몸 · 밴드로 바꿀 때만 0.15(통증 대체 findSubstitutes와 같은 값).
 */
function lighterPenalty(from: Exercise, to: Exercise): number {
  if (small(from)) return !isUnloaded(from) && isUnloaded(to) ? 0.15 : 0;
  const drop = LOAD_CEILING[from.equipment] - LOAD_CEILING[to.equipment];
  return drop >= 2 ? 0.15 : drop === 1 ? 0.05 : 0;
}

/** 동작 갈래 — 미는 운동은 방향까지, 당기는 운동은 하나(세로 당기기 대신 로우를 할 수 있다). */
function family(exercise: Exercise): string {
  switch (exercise.pattern) {
    case 'squat':
    case 'lunge':
      return 'knee';
    case 'horizontalPull':
    case 'verticalPull':
      return 'pull';
    default:
      return exercise.pattern;
  }
}

/** 그 종목이 서는 자리 — 요구 기구 중 여러 개 있지 않은 것. 바벨 종목은 바벨(원판)을 같이 쓴다. */
function stations(exercise: Exercise): string[] {
  return (EXERCISE_REQUIREMENTS[exercise.id] ?? []).filter((id) => !SHARED_GEAR.has(id));
}

/** 그날 아픈 곳에 막히는가 — 통증 게이트가 대체 · 중단으로 보는 종목. */
function painBlocked(exercise: Exercise, pain: readonly PainReport[]): boolean {
  if (!pain.some((report) => report.score > 0)) return false;
  const action = screenExercise(exercise, pain).action;
  return action === 'stop' || action === 'substitute';
}

/** 초보 규칙에 걸리는가 — 처음엔 한 개도 못 하는 맨몸 종목 · 초보에게 안 주는 종목 · 아직 안 배운 바벨 기술 종목. */
export function beginnerBlocked(exercise: Exercise, level?: TrainingLevel, learning?: readonly string[] | null): boolean {
  if (level === 'beginner' && (HARD_BODYWEIGHT.has(exercise.id) || BEGINNER_EXCLUDED.has(exercise.id))) return true;
  const learned = learning === undefined ? (level === 'beginner' ? [] : null) : learning;
  return Boolean(learned && TECHNICAL_LIFTS.has(exercise.id) && !learned.includes(exercise.id));
}

/** 바꿀 만한 운동 — 먼저 고를 것부터, limit개까지. 없으면 빈 목록(억지로 안 비슷한 것을 내놓지 않는다). */
export function swapChoices(input: SwapInput): SwapChoice[] {
  const from = input.exercise;
  const muscle = primaryMuscle(from);
  if (!muscle) return [];
  const today = new Set(input.today);
  const excluded = new Set(input.excluded ?? []);
  const known = new Set(input.known ?? []);
  const pain = input.pain ?? [];
  const busy = new Set(stations(from));
  const timed = isTimed(from);
  // 그날 다른 운동 — 그것과 사실상 같은 운동(백스쿼트가 있는 날의 스미스 스쿼트)은 뒤로(nearDuplicate)
  const others = input.today
    .filter((id) => id !== from.id)
    .map((id) => exerciseById(id))
    .filter((item): item is Exercise => Boolean(item));

  return (input.available ?? EXERCISES)
    .filter((candidate) => {
      if (candidate.id === from.id || today.has(candidate.id) || excluded.has(candidate.id)) return false;
      if (CONDITIONING_ONLY.has(candidate.id) || isTimed(candidate) !== timed) return false;
      if (input.gym && !isAvailableAt(candidate, input.gym)) return false;
      if (family(candidate) !== family(from) || primaryMuscle(candidate) !== muscle) return false;
      if (beginnerBlocked(candidate, input.level, input.learning)) return false;
      return !painBlocked(candidate, pain);
    })
    .map((candidate) => {
      const overlap = similarity(from, candidate);
      const otherStation = !stations(candidate).some((id) => busy.has(id));
      const samePattern = candidate.pattern === from.pattern;
      const score = overlap +
        (otherStation ? 0.3 : 0) +
        (samePattern ? 0.08 : 0) +
        SETUP_BONUS[candidate.equipment] +
        (known.has(candidate.id) ? 0.04 : 0) -
        lighterPenalty(from, candidate) -
        // 체중이 곧 무게인 맨몸 종목(풀업 · 딥스)은 해 본 사람에게만 앞으로 — 랫 풀다운 대신 풀업 8~12회를 권하면 못 한다
        (HARD_BODYWEIGHT.has(candidate.id) && !known.has(candidate.id) ? 0.15 : 0) -
        (others.some((other) => nearDuplicate(candidate, other)) ? DUPLICATE_PENALTY : 0);
      return { candidate, overlap, otherStation, samePattern, score };
    })
    .filter((entry) => entry.overlap >= MIN_OVERLAP)
    .sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name, 'ko'))
    .slice(0, input.limit ?? SWAP_LIMIT)
    .map((entry) => ({
      exercise: entry.candidate,
      overlap: Math.round(entry.overlap * 100) / 100,
      samePattern: entry.samePattern,
      otherStation: entry.otherStation,
    }));
}

/**
 * 바꾼 운동의 반복 범위 — 남은 세트는 그대로 두고 범위만 그 운동에 맞춘다.
 *   · 그 종목에 직접 정한 반복이 있으면 그것.
 *   · 버티는 종목끼리는 그대로(초).
 *   · 맨몸 종목 칸(푸시업 12~20회 …)이 있는 종목이면 그 칸. 맨몸 칸에서 무게를 싣는 종목으로 오면 보통 칸(한 근육 운동 10~15회,
 *     그 밖 8~12회) — 머신 체스트프레스를 20회 하라고 하지 않는다.
 *   · 바벨 주 종목의 저반복(5회 이하)은 바벨 주 종목에만 — 다른 운동이면 6~10회.
 *   · 바닥에서 드는 데드리프트는 그 상한(heavyPullRange).
 */
export function swapRepRange(from: Exercise, to: Exercise, range: RepRange, override?: unknown): RepRange {
  const own = cleanRange(override);
  if (own && !isTimed(to)) return own;
  if (isTimed(to)) return isTimed(from) ? range : { min: 20, max: 30 };
  const bodyweight = BODYWEIGHT_REPS[to.id];
  if (bodyweight) return { ...bodyweight };
  let out: RepRange = { ...range };
  if (BODYWEIGHT_REPS[from.id] || isTimed(from)) {
    out = to.pattern === 'isolation' || to.pattern === 'core' ? { min: 10, max: 15 } : { min: 8, max: 12 };
  }
  if (out.max <= 5 && !isStrengthLift(to)) out = { min: 6, max: 10 };
  return heavyPullRange(to, out);
}

interface ProgramLike {
  templates: readonly SessionTemplate[];
  mainHomes?: Readonly<Record<string, string>>;
}

/**
 * "앞으로도 이걸로" — 프로그램에서 그날(templateIndex)의 그 자리를 바꾼 운동으로. 이번 주에 보이는 쪽만 바꾼다:
 * 번갈아 하는 자리(variety.ts)는 홀수 주에 하는 종목과 짝수 주에 하는 종목(alternate)이 따로라, 홀수 주에 바꾸면 그 자리 종목을,
 * 짝수 주에 바꾸면 번갈아 할 종목을 바꾼다 — 다음 주(다른 쪽)는 원래대로, 다다음 주(같은 쪽)부터 바꾼 운동이 나온다.
 *
 * 과정이 바뀌면 프로그램을 다시 짜므로 보조 · 고립 자리는 거기서 새로 고른다(그때까지만). 메인 자리는 과정이 바뀌어도 지난
 * 메인을 그대로 이어 가는 규칙(onboarding.ts previousMainInSlot) 그대로라 바꾼 메인이 다음 과정에도 이어진다 — 기록도 그 종목
 * 것으로 이어 간다. 바꾼 메인이 짝으로 하던 메인(mainHomes의 키)이었으면 그 줄을 지운다: 사람이 다른 운동을 골랐는데 다음 짝 과정에
 * 예전 메인으로 되돌리면 안 된다.
 *
 * 내 루틴(fixed)의 날 · 그 종목이 그날 자리에 없으면 null.
 */
export function swapProgramSlot<P extends ProgramLike>(
  program: P,
  templateIndex: number,
  from: Exercise,
  to: Exercise,
  alternateWeek: boolean,
  override?: unknown,
): P | null {
  const template = program.templates[templateIndex];
  if (!template || template.fixed || from.id === to.id) return null;
  const shown = (slot: SessionSlot) => alternateWeek && slot.alternate?.exerciseId === from.id &&
    (slot.role === 'isolation' || slot.role === 'accessory');
  let at = template.slots.findIndex(shown);
  const onAlternate = at >= 0;
  if (!onAlternate) at = template.slots.findIndex((slot) => slot.exerciseId === from.id);
  if (at < 0) return null;
  const slot = template.slots[at]!;
  let next: SessionSlot;
  if (onAlternate) {
    const alternate = slot.alternate!;
    next = { ...slot, alternate: { exerciseId: to.id, repRange: swapRepRange(from, to, alternate.repRange, override) } };
    if (to.id === slot.exerciseId) delete next.alternate;
  } else {
    next = { ...slot, exerciseId: to.id, repRange: swapRepRange(from, to, slot.repRange, override) };
    if (slot.alternate?.exerciseId === to.id) delete next.alternate;
  }
  const templates = program.templates.map((item, i) => i !== templateIndex ? item : {
    ...item,
    slots: item.slots.map((one, j) => (j === at ? next : one)),
  });
  const out = { ...program, templates } as P;
  if (!onAlternate && slot.role === 'primary' && program.mainHomes && program.mainHomes[from.id] !== undefined) {
    const homes = { ...program.mainHomes };
    delete homes[from.id];
    (out as { mainHomes?: Record<string, string> }).mainHomes = homes;
  }
  return out;
}
