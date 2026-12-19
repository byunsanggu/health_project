import { EXERCISES, HEAVY_PULLS, JUMP_MOVES, exerciseById, isUnloaded } from './exercises.ts';
import { demoFor } from './demos.ts';
import { COMMON_EQUIPMENT_IDS, EXERCISE_REQUIREMENTS, availableExercises, equipmentItem, requirementsMet, satisfyingEquipment } from './equipment.ts';
import { screenExercise } from './pain.ts';
import { MUSCLE_GROUPS, MUSCLE_LABELS_KO } from './muscles.ts';
import { withParticle } from './korean.ts';
import { cooldownFor, mobilityFor, type CooldownStep, type MobilityStep } from './ptSession.ts';
import type { CardioMode } from './cardio.ts';
import type { CoachStyle } from './coach.ts';
import type { Exercise, Joint, MuscleGroup, PainReport, SessionLog, TrainingLevel } from './types.ts';

/**
 * 서킷 운동 — 헬스장 세트가 지루한 사람을 위한, 시계를 보며 도는 하루 운동.
 *
 * 근력 운동 뒤에 붙는 마무리 운동(conditioning.ts의 buildFinisher)과 다른 점은 이것이 **그날 운동 전부**라는
 * 것이다. 크로스핏 수업과 비슷한 모양 — 길이(30 · 45 · 60 · 75분)를 고르면 블록을 더해 길게 한다. 숨찬 본 운동을
 * 늘이지 않는다(본 운동은 단계마다 상한이 있다).
 *   · 30분: 몸 풀기 5 → 본 운동 → (남으면) 짧은 몸통 운동 → 스트레칭
 *   · 45분: 몸 풀기 8 → 근력 파트 12~15 → 본 운동 → 스트레칭
 *   · 60분: 몸 풀기 10 → 근력 파트 15~20 → 본 운동 12~20 → 두 번째 짧은 서킷 또는 꾸준한 유산소 8~10 → 스트레칭 5
 *   · 75분(중급부터): 몸 풀기 10 → 근력 파트 16~20(세 동작) → 동작 연습 3~4 → 본 운동 20(단계 상한 안) → 두 번째 12
 *     → 몸통 블록 5 → 스트레칭 5
 *   · 고급만, 2주에 한 번쯤: 본 운동 + 두 번째 대신 25~35분짜리 긴 목록(너무 숨차지 않게 꾸준히)
 * 사람마다 — 끝에 묻는 강도(쉬웠어요 …)와 기록으로 강도 단계(-2~+3)를 정해 다음 서킷의 분량 · 본 운동 분 · 하고 쉬기 ·
 * 처음 눌린 강도 · 근력 파트 여유를 바꾼다(circuitIntensity). 원하면 "빡세게"(중급부터 · 안전장치 — circuitHardGate).
 * 헬스장에서는 본 운동을 한자리(덤벨 · 벤치 · 매트)에서 — 기계 사이를 오가지 않는다(circuitZone).
 * 근력 파트는 쉬면서 하는 보통 세트다 — 진짜 세트로 기록하고 다음 무게를 정하는 데 쓴다(무게는 앱이 근력
 * 엔진으로 정한다). 유산소 동작(로잉 · 자전거 · 달리기 · 천국의 계단 · 줄넘기)은 등록한 기구로만 넣는다.
 *
 * 지키는 것:
 *   · 근육 키우는 세트 수에는 세지 않는다. 피로에만 더한다(conditioning.ts와 같은 원칙).
 *   · 시간에 쫓기며 하는 운동이라 배우기 쉬운 동작만 — 바벨 · 스미스 · 무거운 당기기 · 기술 동작(올림픽 리프트,
 *     반동 턱걸이, 머슬업)은 아예 후보에 없다. 관절 부하 상한도 단계마다 둔다.
 *   · 초보 · 아픈 날에는 뛰는 동작이 없다. 초보의 처음 두 주는 시계가 속도를 정하는 방식(1분마다 · 하고 쉬기)만.
 *   · 동작마다 쉽게 · 기본 · 어렵게 — 운동 중에 한 번 눌러 바꾼다.
 *   · 이름 붙은 기본 서킷 1 · 2 · 3은 4주마다 같은 구성으로 돌아온다 — 지난번과 견줄 수 있게.
 *   · 이름은 우리가 지은 것이다. 다른 곳의 이름 붙은 운동을 옮겨 오지 않는다.
 */

/* ── 고르는 것 ─────────────────────────────────── */

/** 체력 기르기의 방식 — 지금처럼 근력 운동 뒤 짧은 서킷('mixed') · 대부분의 날을 서킷으로('circuit'). */
export type CircuitStyle = 'mixed' | 'circuit';
export const CIRCUIT_STYLES: readonly CircuitStyle[] = ['mixed', 'circuit'];

export const CIRCUIT_STYLE_LABELS_KO: Readonly<Record<CircuitStyle, string>> = {
  mixed: '근력 + 짧은 서킷',
  circuit: '서킷 위주',
};

export const CIRCUIT_STYLE_HINTS_KO: Readonly<Record<CircuitStyle, string>> = {
  mixed: '근력 운동을 짧게 하고, 끝에 8~15분 서킷을 붙입니다',
  circuit: '대부분의 날은 서킷만 하고, 한 주에 1~2번 짧은 근력 운동으로 힘을 지킵니다',
};

/** 저장된 값이 무엇이든 둘 중 하나로 — 모르는 값은 지금 방식. */
export function circuitStyleOf(value: unknown): CircuitStyle {
  return value === 'circuit' ? 'circuit' : 'mixed';
}

/**
 * 서킷 운동이 무엇인지 한 줄 — 서킷 카드와 체력 기르기 방식 고르는 곳에. 기능 이름은 "서킷 운동"이고,
 * "크로스핏"은 괄호 안의 견줌으로만 쓴다(이름으로 쓰지 않는다).
 */
// 실제 운동 단체 · 상표 이름(크로스핏 등)에 빗대지 않는다 — 하는 일을 그대로 말한다
export const CIRCUIT_EXPLAIN_KO = '시계를 보며 근력 · 유산소 동작을 이어서 하는 운동입니다.';

/** 하루 서킷 길이 — 30 · 45 · 60분, 중급부터 75분. */
export type CircuitLength = 30 | 45 | 60 | 75;
export const CIRCUIT_LENGTHS: readonly CircuitLength[] = [30, 45, 60, 75];

/** 이 단계가 고를 수 있는 길이 — 75분은 중급부터(초보에게는 블록이 너무 많다) */
export function circuitLengthsFor(level: TrainingLevel): CircuitLength[] {
  return level === 'beginner' ? [30, 45, 60] : [...CIRCUIT_LENGTHS];
}

/** 75분을 못 고를 때 한 줄 */
export const LENGTH_75_LOCKED_KO = '중급부터';

/**
 * 아무 분이든 가장 가까운 길이로 — 모르면 45분. 오늘 운동 시간(분)을 그대로 넣어도 된다. 단계를 주면 그 단계가
 * 고를 수 있는 길이로(초보는 75분 대신 60분).
 */
export function circuitLengthOf(value: unknown, level?: TrainingLevel): CircuitLength {
  const minutes = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(minutes) || minutes <= 0) return 45;
  if (minutes < 38) return 30;
  if (minutes < 53) return 45;
  if (minutes < 68 || level === 'beginner') return 60;
  return 75;
}

/* ── 강도 기본 · 빡세게 ─────────────────────────── */

/** 그날 강도 — 기본 · 빡세게(고른 사람만, 안전장치를 지키며) */
export type CircuitMode = 'base' | 'hard';

export const CIRCUIT_MODE_LABELS_KO: Readonly<Record<CircuitMode, string>> = {
  base: '강도 기본',
  hard: '빡세게',
};

/** 저장된 값이 무엇이든 둘 중 하나로 — 모르는 값은 기본 */
export function circuitModeOf(value: unknown): CircuitMode {
  return value === 'hard' ? 'hard' : 'base';
}

/** 빡세게 처음 고를 때 한 번 보여 주는 설명 */
export const HARD_MODE_SHEET_KO: readonly string[] = [
  '숨이 끝까지 차는 운동입니다.',
  '자세가 무너지면 바로 쉽게로 바꾸세요.',
  '물을 챙기세요.',
  '어지럽거나 소변 색이 아주 진하면 멈추고 쉬세요.',
];

/* ── 끝나고 묻는 강도 ─────────────────────────── */

/** 서킷 끝에 한 번 묻는다 — 다음 서킷의 강도 단계(circuitIntensity)가 이것을 본다 */
export type CircuitIntensity = 'easy' | 'right' | 'hard' | 'tooHard';
export const CIRCUIT_INTENSITIES: readonly CircuitIntensity[] = ['easy', 'right', 'hard', 'tooHard'];

export const CIRCUIT_INTENSITY_ASK_KO = '오늘 강도는 어땠나요?';

export const CIRCUIT_INTENSITY_LABELS_KO: Readonly<Record<CircuitIntensity, string>> = {
  easy: '쉬웠어요',
  right: '적당했어요',
  hard: '힘들었어요',
  tooHard: '너무 힘들었어요',
};

export function isCircuitIntensity(value: unknown): value is CircuitIntensity {
  return value === 'easy' || value === 'right' || value === 'hard' || value === 'tooHard';
}

export type CircuitFormat = 'amrap' | 'emom' | 'forTime' | 'intervals';
/** 바퀴를 도는 보통 모양 · 바퀴마다 횟수가 느는 사다리 · 긴 목록을 한 번에(중급부터) */
export type CircuitShape = 'rounds' | 'ladder' | 'chipper';
export type CircuitScale = 'easy' | 'base' | 'hard';
export type CircuitFocus = 'full' | 'lower' | 'upper';

export const CIRCUIT_SCALES: readonly CircuitScale[] = ['easy', 'base', 'hard'];

export const SCALE_LABELS_KO: Readonly<Record<CircuitScale, string>> = {
  easy: '쉽게',
  base: '기본',
  hard: '어렵게',
};

/** 화면에 쓰는 방식 이름 — 하는 일로 부른다. 영어 줄임말은 쓰지 않는다. */
export const CIRCUIT_FORMAT_NAMES_KO: Readonly<Record<CircuitFormat, string>> = {
  amrap: '시간 안에 최대한',
  emom: '1분마다',
  forTime: '빨리 끝내기',
  intervals: '하고 쉬기',
};

export const CIRCUIT_SHAPE_NAMES_KO: Readonly<Record<CircuitShape, string>> = {
  rounds: '',
  ladder: '한 바퀴마다 늘리기',
  chipper: '긴 목록 한 번에',
};

export const CIRCUIT_FOCUS_LABELS_KO: Readonly<Record<CircuitFocus, string>> = {
  full: '온몸',
  lower: '하체 위주',
  upper: '상체 위주',
};

/* ── 동작 후보 ─────────────────────────────────── */

/** 한 바퀴 안의 자리 — 무릎 굽히기 · 한 발씩 · 엉덩이 접기 · 밀기 · 위로 밀기 · 당기기 · 몸통 · 숨차기 */
export type CircuitSlot = 'squat' | 'lunge' | 'hinge' | 'push' | 'press' | 'pull' | 'core' | 'engine';

/**
 * 자리마다 쓸 수 있는 동작 — 앞에 있을수록 먼저. 들고 옮길 수 있는 것(덤벨 · 맨몸 · 밴드)을 앞에 둔다.
 * 기계 · 케이블은 한 바퀴에 하나까지만 쓴다(붐비는 헬스장에서 세 대를 번갈아 차지할 수 없다).
 */
const SLOT_MOVES: Readonly<Record<CircuitSlot, readonly string[]>> = {
  squat: ['goblet-squat', 'dumbbell-sumo-squat', 'bodyweight-squat', 'leg-press'],
  lunge: ['dumbbell-reverse-lunge', 'step-up', 'bodyweight-reverse-lunge', 'walking-lunge', 'bulgarian-split-squat'],
  hinge: ['kettlebell-swing', 'kettlebell-deadlift', 'dumbbell-hip-thrust', 'glute-bridge', 'cable-pull-through', 'back-extension', 'machine-hip-thrust'],
  push: ['push-up', 'knee-push-up', 'dumbbell-floor-press', 'incline-push-up', 'trx-chest-press', 'machine-chest-press'],
  // 덤벨 푸시프레스 — 다리로 튕겨 미는 프레스라 숨도 찬다(중급부터, HARD_FOR_BEGINNER)
  press: ['seated-dumbbell-press', 'standing-dumbbell-press', 'dumbbell-push-press', 'machine-shoulder-press'],
  // 풀업은 맨 뒤 — 풀업 바가 있고 할 수 있다고 보인 사람만 후보에 든다(pullUpReady · poolFor). 그 밖에는 목록이 예전과 같다
  pull: ['one-arm-dumbbell-row', 'trx-row', 'band-row', 'inverted-row', 'seated-cable-row', 'lat-pulldown', 'machine-high-row', 'pull-up'],
  core: ['dead-bug', 'plank', 'mountain-climber', 'bird-dog', 'reverse-crunch', 'side-plank', 'crunch', 'hanging-leg-raise', 'ab-wheel-rollout'],
  // 숨차기 — 한자리에서 하는 동작만(케틀벨이 있으면 스윙). 덤벨 스러스터 · 덤벨 스윙은 종목 목록 · 시연이 없어 넣지 않는다(푸시프레스는 위로 밀기 자리에)
  engine: ['step-back-burpee', 'mountain-climber', 'bear-crawl', 'jumping-jack', 'squat-jump', 'kettlebell-swing'],
};

/** 쉽게 — 같은 일을 하는 더 쉬운 동작(앞에서부터, 쓸 수 있는 것). 없으면 같은 동작을 덜 한다. */
const EASIER: Readonly<Record<string, readonly string[]>> = {
  'push-up': ['knee-push-up', 'incline-push-up'],
  'knee-push-up': ['incline-push-up'],
  'dumbbell-floor-press': ['knee-push-up', 'incline-push-up'],
  'trx-chest-press': ['incline-push-up'],
  'goblet-squat': ['bodyweight-squat'],
  'dumbbell-sumo-squat': ['bodyweight-squat'],
  'leg-press': ['bodyweight-squat'],
  'dumbbell-reverse-lunge': ['bodyweight-reverse-lunge'],
  'step-up': ['bodyweight-reverse-lunge'],
  'walking-lunge': ['dumbbell-reverse-lunge', 'bodyweight-reverse-lunge'],
  'bulgarian-split-squat': ['dumbbell-reverse-lunge', 'bodyweight-reverse-lunge'],
  'kettlebell-swing': ['dumbbell-hip-thrust', 'glute-bridge'],
  'dumbbell-hip-thrust': ['glute-bridge'],
  'back-extension': ['glute-bridge'],
  'inverted-row': ['trx-row', 'band-row'],
  'trx-row': ['band-row'],
  // 풀업의 쉽게 — 인버티드 로우 · 밴드 로우가 있으면 그것, 없으면 다른 당기기
  'pull-up': ['inverted-row', 'band-row', 'trx-row', 'one-arm-dumbbell-row', 'seated-cable-row', 'lat-pulldown'],
  'seated-dumbbell-press': ['band-lateral-raise'],
  'standing-dumbbell-press': ['seated-dumbbell-press'],
  'dumbbell-push-press': ['standing-dumbbell-press', 'seated-dumbbell-press'],
  'kettlebell-deadlift': ['dumbbell-hip-thrust', 'glute-bridge'],
  'step-back-burpee': ['bodyweight-squat'],
  'mountain-climber': ['plank'],
  'bear-crawl': ['plank'],
  'squat-jump': ['bodyweight-squat'],
  'jumping-jack': ['bodyweight-squat'],
  'hanging-leg-raise': ['captains-chair-knee-raise', 'reverse-crunch'],
  'ab-wheel-rollout': ['plank'],
  'side-plank': ['plank'],
  'reverse-crunch': ['dead-bug'],
  'crunch': ['dead-bug'],
};

/** 어렵게 — 같은 일을 하는 더 힘든 동작. 없으면 같은 동작을 더 한다. 단계 상한 · 뛰기 규칙은 그대로 지킨다. */
const HARDER: Readonly<Record<string, readonly string[]>> = {
  'knee-push-up': ['push-up'],
  'incline-push-up': ['push-up', 'knee-push-up'],
  'bodyweight-squat': ['goblet-squat', 'squat-jump'],
  'dumbbell-sumo-squat': ['goblet-squat'],
  'bodyweight-reverse-lunge': ['dumbbell-reverse-lunge'],
  'dumbbell-reverse-lunge': ['walking-lunge', 'bulgarian-split-squat'],
  'glute-bridge': ['dumbbell-hip-thrust'],
  'dumbbell-hip-thrust': ['kettlebell-swing'],
  'standing-dumbbell-press': ['dumbbell-push-press'],
  'band-row': ['trx-row', 'one-arm-dumbbell-row'],
  'trx-row': ['inverted-row'],
  'bird-dog': ['dead-bug'],
  'dead-bug': ['mountain-climber'],
  'plank': ['mountain-climber'],
  'reverse-crunch': ['hanging-leg-raise'],
  'crunch': ['reverse-crunch'],
  'step-back-burpee': [],
};

/** 반복이 아니라 버티는 · 움직이는 시간으로 세는 동작 */
const TIMED = new Set(['plank', 'side-plank', 'bear-crawl']);

/** 초보에게 숨찬 채로는 어려운 몸통 동작 — 허리가 꺾이거나 매달려 흔들린다 */
const HARD_FOR_BEGINNER = new Set(['hanging-leg-raise', 'ab-wheel-rollout', 'walking-lunge', 'bulgarian-split-squat', 'dumbbell-push-press']);

/** 기본 횟수(중급 기준) — 자리 기본값, 동작마다 다르면 여기서 */
const SLOT_REPS: Readonly<Record<CircuitSlot, number>> = {
  squat: 12, lunge: 10, hinge: 12, push: 10, press: 10, pull: 10, core: 12, engine: 8,
};
const MOVE_REPS: Readonly<Record<string, number>> = {
  'push-up': 8, 'kettlebell-swing': 12, 'glute-bridge': 15, 'mountain-climber': 20, 'jumping-jack': 20,
  'squat-jump': 10, 'step-back-burpee': 8, 'dead-bug': 12, 'bird-dog': 12, 'plank': 30, 'side-plank': 20,
  'bear-crawl': 20, 'leg-press': 15, 'back-extension': 12, 'band-row': 15, 'crunch': 15, 'reverse-crunch': 12,
  'captains-chair-knee-raise': 10, 'band-lateral-raise': 12,
  // 풀업 — 적게(중급 4 · 고급 5). 지친 채 매달리는 동작이라 횟수를 늘리기보다 자세를 지킨다
  'pull-up': 4,
};

const LEVEL_FACTOR: Readonly<Record<TrainingLevel, number>> = { beginner: 0.8, intermediate: 1, advanced: 1.2, expert: 1.3 };

/**
 * 한 번에 드는 초(중급 기준, 어림) — 시계가 정한 구간 안에 할 개수를 정할 때(20초 ÷ 2.5초 = 푸시업 8개).
 * 한쪽씩 하는 동작은 한쪽 한 번의 초다(양쪽이면 두 배). 마운틴 클라이머 · 데드버그처럼 번갈아 하는 동작은 한 발 · 한쪽이 한 개.
 */
const SECONDS_PER_REP: Readonly<Record<string, number>> = {
  'push-up': 2.5, 'knee-push-up': 2.2, 'incline-push-up': 2.2, 'dumbbell-floor-press': 2.5, 'trx-chest-press': 2.5,
  'bodyweight-squat': 2, 'goblet-squat': 2.5, 'dumbbell-sumo-squat': 2.5, 'squat-jump': 2.2, 'leg-press': 2.5,
  'dumbbell-reverse-lunge': 2.5, 'bodyweight-reverse-lunge': 2.2, 'step-up': 2.2, 'walking-lunge': 2.2, 'bulgarian-split-squat': 2.8,
  'kettlebell-swing': 1.6, 'dumbbell-hip-thrust': 2.2, 'glute-bridge': 1.8, 'back-extension': 2.2, 'cable-pull-through': 2.2,
  'seated-dumbbell-press': 2.5, 'standing-dumbbell-press': 2.5, 'dumbbell-push-press': 2.2, 'kettlebell-deadlift': 2.5, 'band-lateral-raise': 2,
  'one-arm-dumbbell-row': 2.2, 'trx-row': 2.2, 'band-row': 2, 'inverted-row': 2.5, 'pull-up': 3,
  'dead-bug': 2, 'bird-dog': 2.5, 'reverse-crunch': 2, 'crunch': 1.8, 'hanging-leg-raise': 3, 'ab-wheel-rollout': 3.5,
  'captains-chair-knee-raise': 2.5, 'mountain-climber': 1, 'step-back-burpee': 4, 'jumping-jack': 1,
};
const SLOT_SECONDS_PER_REP: Readonly<Record<CircuitSlot, number>> = {
  squat: 2.5, lunge: 2.5, hinge: 2.2, push: 2.5, press: 2.5, pull: 2.5, core: 2, engine: 3,
};

/** 개수를 보기 좋게 — 12까지는 그대로, 20까지는 짝수, 그 위는 5 단위. 적어도 3개. most를 주면 그보다 많지 않게(내려 맞춘다) */
function tidyReps(value: number, most = Infinity): number {
  if (!Number.isFinite(value) || value < 3) return 3;
  const near = value <= 12 ? Math.round(value) : value <= 20 ? Math.round(value / 2) * 2 : Math.round(value / 5) * 5;
  if (near <= most) return near;
  const down = most <= 12 ? Math.floor(most) : most <= 20 ? Math.floor(most / 2) * 2 : Math.floor(most / 5) * 5;
  return Math.max(3, down);
}

/** 한 번에 드는 초의 이만큼보다 빠르게는 하지 않는다 — 어렵게 · 빡세게를 곱해도 구간 안에 할 수 있는 개수로 */
const FASTEST_SHARE = 0.6;

/**
 * 시계가 정한 구간(seconds) 안에 할 개수 — 한 번에 드는 초 × 한쪽씩이면 두 배로 나누고, 단계(초보 0.8 · 고급 1.2)와
 * 배수(강도 단계 · 빡세게 · 가벼운 자리)를 곱한다.
 */
function windowReps(exercise: Exercise, seconds: number, level: TrainingLevel, factor: number, slot?: CircuitSlot, share = 1): number {
  const per = SECONDS_PER_REP[exercise.id] ?? (slot ? SLOT_SECONDS_PER_REP[slot] : 2.5);
  const sides = exercise.unilateral ? 2 : 1;
  const scale = LEVEL_FACTOR[level] * factor * share;
  const cap = WINDOW_MOST[exercise.id];
  const most = Math.min(seconds / (per * sides * FASTEST_SHARE), cap ? cap * scale : Infinity);
  return tidyReps((seconds / (per * sides)) * scale, most);
}

/**
 * 구간이 길어도 이보다 많이 하지 않는 동작(중급 · 기본 강도 기준, 단계 · 강도 배수는 곱한다) — 풀업은 40초 구간이면 한 번에 3초로
 * 13개가 나오지만, 5개를 할 수 있다고 보인 사람이 지친 채 13개를 하지 못한다. 매달려 버티다 반동이 나온다.
 */
const WINDOW_MOST: Readonly<Record<string, number>> = { 'pull-up': 6 };

/** 관절 부하 상한 — 피로한 채로 하는 동작이라 근력 세션보다 낮게 */
const JOINT_CEILING: Readonly<Record<TrainingLevel, number>> = { beginner: 0.5, intermediate: 0.65, advanced: 0.7, expert: 0.7 };

/* ── 유산소 동작 ─────────────────────────────────── */

export type CircuitUnit = 'reps' | 'seconds' | 'meters' | 'calories' | 'minutes';

/** 서킷 안의 유산소 — 기계 넷(등록한 것만) · 줄넘기 · 맨몸으로 숨차기 */
export type CircuitCardioId = 'row' | 'bike' | 'run' | 'stair' | 'walk-incline' | 'elliptical' | 'air-bike' | 'rope' | 'rope-step' | 'high-knees' | 'march' | 'run-in-place';

type Tier = 'beginner' | 'intermediate' | 'advanced';

export interface CircuitCardio {
  id: CircuitCardioId;
  /** 화면 · 말에 쓰는 이름 — 짧게("로잉", "자전거") */
  name: string;
  /** 이 기구가 등록돼 있어야 한다(기구 목록 id). 없으면 맨몸 · 줄 */
  equipmentId?: string;
  /** 줄넘기 줄 — 기구 목록에 없어서, 기구 목록을 모를 때만 넣는다(conditioning.ts와 같은 원칙) */
  needsRope?: boolean;
  /** cardio.ts 종목 — 한 주 유산소 분에 더할 때 */
  cardioMode?: CardioMode;
  unit: 'reps' | 'seconds' | 'meters' | 'calories';
  /** 착지 충격이 있다(뛰기 · 달리기 · 계단) — 초보 · 아픈 날에는 넣지 않는다 */
  impact: boolean;
  /** 초보에게 줄 수 있는가 */
  beginner: boolean;
  /** 이 관절이 아픈 날에는 빼는 기계(계단 · 경사 걷기는 무릎 · 발목을 많이 쓴다) */
  avoidJoints?: readonly Joint[];
  /** 단계마다 한 번 분량(시간 안에 최대한 · 빨리 끝내기 기준). 0이면 그 단계에는 없다 */
  amount: Readonly<Record<Tier, number>>;
  /** 반올림 단위(50m · 1칼로리 · 5초 · 10회) */
  step: number;
  /** 화면 덧붙임 — 무엇을 보며 하는지 */
  note?: string;
  /** 쉽게 — 더 쉬운 유산소. 없으면 같은 것을 덜 */
  easier?: CircuitCardioId;
  /**
   * 3D 시연(우리 rig) — 몸 풀기 시연 id(stretchMotionFor) 또는 유산소 시연 id(cardioMotionFor — 일립티컬 · 에어바이크 ·
   * 맨몸 제자리 유산소). 꼭 맞는 시연이 없으면 가장 가까운 것.
   */
  motion?: string;
  /** 시연이 꼭 맞지 않고 가까운 것으로 대신했는가 — 보고에 쓴다 */
  motionApprox?: boolean;
  /** 선 그림(equipmentArt의 유산소 그림 id) */
  art: string;
  /** 3D 썸네일(prototype/thumbs/eq) — 기계는 그 기구 그림, 맨몸 유산소는 그 동작 그림(tools/thumbs가 시연으로 굽는다) */
  thumb?: string;
  /** 한 단위에 걸리는 초(어림) — 빨리 끝내기 바퀴 수 · 유산소 분 */
  secondsPer: number;
}

export const CIRCUIT_CARDIO: readonly CircuitCardio[] = [
  {
    id: 'row', name: '로잉', equipmentId: 'rowing-machine', cardioMode: 'row', unit: 'meters', impact: false, beginner: true,
    amount: { beginner: 150, intermediate: 200, advanced: 250 }, step: 50, note: '기계 화면의 거리를 보세요',
    motion: 'row-easy', art: 'row', thumb: 'rowing-machine', secondsPer: 0.24,
  },
  {
    id: 'bike', name: '자전거', equipmentId: 'stationary-bike', cardioMode: 'bike', unit: 'calories', impact: false, beginner: true,
    amount: { beginner: 6, intermediate: 9, advanced: 12 }, step: 1, note: '기계 화면의 칼로리를 보세요',
    motion: 'bike-easy', art: 'bike', thumb: 'stationary-bike', secondsPer: 5,
  },
  {
    id: 'run', name: '달리기', equipmentId: 'treadmill', cardioMode: 'treadmill-run', unit: 'meters', impact: true, beginner: false,
    amount: { beginner: 0, intermediate: 200, advanced: 200 }, step: 50, note: '러닝머신 화면의 거리를 보세요',
    // 달리는 시연은 없다 — 러닝머신 위를 빠르게 걷는 시연이 가장 가깝다
    motion: 'treadmill-walk', motionApprox: true, art: 'treadmill-run', thumb: 'treadmill', secondsPer: 0.3,
  },
  {
    // 러닝머신은 거의 모든 헬스장에 있다 — 달리기가 이른 사람(초보 · 아픈 날)도 경사 걷기는 된다
    id: 'walk-incline', name: '러닝머신 경사 걷기', equipmentId: 'treadmill', cardioMode: 'treadmill-walk', unit: 'seconds', impact: false, beginner: true,
    avoidJoints: ['knee', 'ankle'],
    amount: { beginner: 40, intermediate: 45, advanced: 45 }, step: 5, note: '경사를 높이고 손잡이는 잡지 않고 빠르게',
    motion: 'treadmill-walk', art: 'treadmill-walk', thumb: 'treadmill', secondsPer: 1,
  },
  {
    // 계단은 뛰지 않는다(발이 늘 붙어 있다) — 초보도 짧게는 된다
    id: 'stair', name: '천국의 계단', equipmentId: 'stair-climber', cardioMode: 'stair', unit: 'seconds', impact: false, beginner: true,
    avoidJoints: ['knee', 'ankle', 'hip'],
    amount: { beginner: 30, intermediate: 40, advanced: 45 }, step: 5, note: '손잡이에 기대지 않고',
    motion: 'stairs-easy', art: 'stair', thumb: 'stair-climber', secondsPer: 1,
  },
  {
    id: 'elliptical', name: '일립티컬', equipmentId: 'elliptical-machine', cardioMode: 'elliptical', unit: 'seconds', impact: false, beginner: true,
    amount: { beginner: 40, intermediate: 45, advanced: 50 }, step: 5, note: '팔과 다리를 같이 크게',
    motion: 'elliptical', art: 'elliptical', thumb: 'elliptical-machine', secondsPer: 1,
  },
  {
    // 에어바이크 — 칼로리가 실내 자전거보다 빨리 오른다(팔도 같이). 앉아서 하니 초보 · 아픈 날도 된다
    id: 'air-bike', name: '에어바이크', equipmentId: 'air-bike-machine', cardioMode: 'air-bike', unit: 'calories', impact: false, beginner: true,
    amount: { beginner: 5, intermediate: 8, advanced: 10 }, step: 1, note: '기계 화면의 칼로리를 보세요',
    motion: 'air-bike', art: 'air-bike', thumb: 'air-bike-machine', secondsPer: 4,
  },
  {
    id: 'rope', name: '줄넘기', needsRope: true, cardioMode: 'jump-rope', unit: 'reps', impact: true, beginner: false,
    amount: { beginner: 0, intermediate: 40, advanced: 50 }, step: 10, easier: 'rope-step',
    motion: 'jump-rope', art: 'jump-rope', thumb: 'jump-rope', secondsPer: 0.5,
  },
  {
    id: 'rope-step', name: '줄넘기 흉내', unit: 'seconds', impact: false, beginner: true,
    amount: { beginner: 30, intermediate: 30, advanced: 30 }, step: 5, note: '제자리 스텝 · 줄 없이 가볍게',
    motion: 'rope-step', art: 'jump-rope', thumb: 'rope-step', secondsPer: 1,
  },
  {
    id: 'high-knees', name: '무릎 올려 제자리 뛰기', unit: 'reps', impact: true, beginner: false,
    amount: { beginner: 0, intermediate: 30, advanced: 40 }, step: 10, note: '양발 합쳐 센다', easier: 'march',
    motion: 'high-knees', art: 'outdoor-run', thumb: 'high-knees', secondsPer: 0.5,
  },
  {
    id: 'march', name: '무릎 올려 제자리 걷기', unit: 'seconds', impact: false, beginner: true,
    amount: { beginner: 30, intermediate: 30, advanced: 30 }, step: 5, note: '팔을 크게 흔들며',
    motion: 'march', art: 'brisk-walk', thumb: 'march', secondsPer: 1,
  },
  {
    id: 'run-in-place', name: '제자리 뛰기', unit: 'seconds', impact: true, beginner: false,
    amount: { beginner: 0, intermediate: 30, advanced: 40 }, step: 5, note: '왕복 달리기처럼 빠르게', easier: 'march',
    motion: 'run-in-place', art: 'outdoor-run', thumb: 'run-in-place', secondsPer: 1,
  },
];

const CARDIO_PREFIX = 'cardio:';

export function circuitCardioById(id: string): CircuitCardio | undefined {
  const key = id.startsWith(CARDIO_PREFIX) ? id.slice(CARDIO_PREFIX.length) : id;
  return CIRCUIT_CARDIO.find((item) => item.id === key);
}

/** 이 동작 id가 유산소 동작인가("cardio:row") */
export function isCircuitCardio(exerciseId: string): boolean {
  return exerciseId.startsWith(CARDIO_PREFIX) && circuitCardioById(exerciseId) !== undefined;
}

function tierOf(level: TrainingLevel): Tier {
  return level === 'beginner' ? 'beginner' : level === 'intermediate' ? 'intermediate' : 'advanced';
}

/** 분량 글 — "250m" · "12칼로리" · "30초" · "40회" · "8분" */
export function unitDisplay(amount: number, unit: CircuitUnit): string {
  switch (unit) {
    case 'meters': return `${amount}m`;
    case 'calories': return `${amount}칼로리`;
    case 'seconds': return `${amount}초`;
    case 'minutes': return `${amount}분`;
    default: return `${amount}회`;
  }
}

/**
 * 오늘 쓸 수 있는 유산소 동작 — 앞에 있을수록 먼저(등록한 기계 → 맨몸).
 *   · 기계는 기구 목록에 있을 때만. 기구 목록을 모르면 흔한 헬스장(러닝머신 · 실내 자전거)으로 본다.
 *   · 유산소 기계가 하나라도 있으면(헬스장) 맨몸 유산소(줄넘기 · 제자리 뛰기 · 무릎 올리기)는 넣지 않는다 —
 *     헬스장 바닥에서 줄을 돌리거나 제자리에서 뛰기는 어렵고 눈치가 보인다. 러닝머신 · 계단 · 자전거로 한다.
 *     기계가 하나도 없을 때(집 · 맨몸)만 맨몸 유산소.
 *   · 줄넘기 줄은 기구 목록에 없다 — 기구 목록을 모를 때만 넣는다.
 *   · 뛰기 · 달리기 · 계단은 뛰는 동작을 넣어도 되는 날만(초보 · 아픈 날은 빠진다).
 *   · 초보는 줄넘기 대신 줄넘기 흉내(제자리 스텝), 무릎 올려 뛰기 대신 걷기. 아픈 날에는 줄넘기 흉내도 뺀다.
 */
export function circuitCardioOptions(input: Pick<CircuitInput, 'level' | 'equipmentIds' | 'pain'>): CircuitCardio[] {
  const pain = input.pain ?? [];
  const jumps = jumpsAllowed(input.level, pain);
  const sore = pain.some((report) => report.score >= 1);
  const owned = new Set(input.equipmentIds ?? COMMON_EQUIPMENT_IDS);
  const tier = tierOf(input.level);
  const atGym = CIRCUIT_CARDIO.some((item) => item.equipmentId && owned.has(item.equipmentId));
  return CIRCUIT_CARDIO.filter((item) => {
    if (item.amount[tier] <= 0) return false;
    if (item.equipmentId && !owned.has(item.equipmentId)) return false;
    if (!item.equipmentId && atGym) return false;
    if (item.avoidJoints && pain.some((report) => report.score >= 1 && item.avoidJoints!.includes(report.joint))) return false;
    if (item.needsRope && input.equipmentIds) return false;
    if (item.impact && !jumps) return false;
    if (input.level === 'beginner' && !item.beginner) return false;
    if (item.id === 'rope-step' && (sore || jumps)) return false;
    if (item.id === 'march' && jumps) return false;
    return true;
  });
}

/** 한 번 분량 — 방식에 맞게(1분마다는 1분 안에 끝나게 줄이고, 긴 목록은 늘린다). */
function cardioAmount(item: CircuitCardio, level: TrainingLevel, factor: number): number {
  const raw = item.amount[tierOf(level)] * factor;
  return Math.max(item.step * (item.unit === 'meters' ? 2 : 1), Math.round(raw / item.step) * item.step);
}

function cardioMove(item: CircuitCardio, amount: number, note?: string): CircuitMove {
  return {
    exerciseId: CARDIO_PREFIX + item.id,
    name: item.name,
    amount,
    unit: item.unit,
    display: unitDisplay(amount, item.unit),
    note: [item.note, note].filter(Boolean).join(' · ') || undefined,
    cardio: item.id,
  };
}

/** 유산소 동작의 쉽게 · 기본 · 어렵게 — 쉽게는 더 쉬운 동작(줄넘기 → 흉내) 또는 덜, 어렵게는 더. */
function cardioScales(item: CircuitCardio, level: TrainingLevel, factor: number, options: readonly CircuitCardio[]): Record<CircuitScale, CircuitMove> {
  const base = cardioAmount(item, level, factor);
  const easierItem = item.easier ? CIRCUIT_CARDIO.find((other) => other.id === item.easier) : undefined;
  const easy = easierItem && (options.includes(easierItem) || !easierItem.impact)
    ? cardioMove(easierItem, cardioAmount(easierItem, level, factor))
    : cardioMove(item, Math.max(item.step, Math.round((base * 0.7) / item.step) * item.step));
  const hardAmount = Math.max(base + item.step, Math.round((base * 1.3) / item.step) * item.step);
  return { easy, base: cardioMove(item, base), hard: cardioMove(item, hardAmount) };
}

/** 본 운동 길이(분) — 단계마다 */
export const MAIN_MINUTES: Readonly<Record<TrainingLevel, readonly [number, number]>> = {
  beginner: [8, 15], intermediate: [10, 20], advanced: [12, 25], expert: [12, 25],
};

/** 시간을 따로 정하지 않았을 때 하루 서킷 전체 길이(분) */
export const DEFAULT_CIRCUIT_MINUTES: Readonly<Record<TrainingLevel, number>> = {
  beginner: 25, intermediate: 35, advanced: 40, expert: 40,
};

/* ── 하루 서킷 ─────────────────────────────────── */

export interface CircuitMove {
  /** 종목 id — 유산소 동작이면 "cardio:<CircuitCardioId>" (종목 목록에는 없다) */
  exerciseId: string;
  name: string;
  amount: number;
  /** 회 · 초 · 미터(로잉 · 달리기) · 칼로리(자전거 · 로잉) · 분(꾸준한 유산소) */
  unit: CircuitUnit;
  /** 화면에 그대로 쓰는 분량 — "12회" · "30초" · "30초 동안" · "250m" · "12칼로리" */
  display: string;
  /** "한쪽씩" · "천천히" · "기계 화면의 거리를 보세요" 같은 덧붙임 */
  note?: string;
  /** 유산소 동작이면 그 id */
  cardio?: CircuitCardioId;
  /**
   * 시계가 정한 구간(하고 쉬기 · 전력 마무리 · 몸통 마무리 · 두 번째 짧은 서킷) 안에 할 개수 — 그 구간 초. 이때 분량은
   * 개수(unit 'reps', "12개")이고 덧붙임 앞에 "20초 안에"가 온다. 일찍 끝내면 남은 시간은 쉰다. 버티는 동작 · 유산소는 없다(초로 센다)
   */
  within?: number;
}

export interface CircuitMovement {
  slot: CircuitSlot;
  scales: Record<CircuitScale, CircuitMove>;
  /** 분량을 정한 배수(방식 · 강도 단계 · 빡세게) — "다른 동작으로 바꾸기" · "이 기구가 없어요"로 바꾼 동작도 같은 배수로 */
  factor?: number;
}

export interface CircuitMain {
  format: CircuitFormat;
  shape: CircuitShape;
  /** 시간 안에 최대한 · 1분마다 · 하고 쉬기는 길이, 빨리 끝내기는 제한 시간 */
  minutes: number;
  /** 빨리 끝내기 — 몇 바퀴 */
  rounds?: number;
  /** 하고 쉬기 — 운동 · 쉬기 초 */
  workSeconds?: number;
  restSeconds?: number;
  /** 사다리 — 바퀴마다 늘리는 횟수 */
  ladderStep?: number;
  movements: CircuitMovement[];
  /**
   * 빨리 끝내기의 시작과 끝 — 헬스장에서 유산소 기계는 바퀴마다 오가지 않고 시작과 끝에 한 번씩("시작과 끝에 러닝머신 400m").
   * 바퀴(movements)에는 들어가지 않는다
   */
  bookend?: CircuitMove;
  /** 한자리 밖 동작이 바퀴 안에 남았을 때 한 바퀴에 더하는 걷는 초(15~20초) — 어림 시간 · 빨리 끝내기 바퀴 수에 넣는다 */
  transitionSeconds?: number;
  /** 강도 단계 · 빡세게로 분량을 곱한 배수(1이면 없다) */
  adapt?: number;
  /** "시간 안에 최대한 12분" */
  title: string;
  /** 처음 보는 사람에게 한 줄 — 무엇을 어떻게 하는지 */
  how: string;
}

/** 본 운동 뒤 블록 — 몸통 마무리(30 · 45 · 75분) · 두 번째 짧은 서킷 · 꾸준한 유산소(60 · 75분) · 전력 마무리(빡세게) */
export type CircuitExtraKind = 'core' | 'piece' | 'cardio' | 'sprint';

export interface CircuitExtra {
  /** 없으면 몸통 마무리(예전 기록 · 예전 구성) */
  kind?: CircuitExtraKind;
  title: string;
  minutes: number;
  rounds: number;
  workSeconds: number;
  restSeconds: number;
  moves: CircuitMove[];
}

/** 근력 파트의 동작 자리 — 무릎 굽히기 · 엉덩이 접기 · 한 발씩 · 밀기 · 위로 밀기 · 당기기 */
export type StrengthPattern = 'squat' | 'hinge' | 'lunge' | 'push' | 'press' | 'pull';

export interface CircuitLift {
  exerciseId: string;
  name: string;
  pattern: StrengthPattern;
  sets: number;
  /** 횟수 범위 — 앱이 이 범위와 남길 여유로 근력 엔진(prescribeLoad)에서 무게를 정한다 */
  repRange: { min: number; max: number };
  targetRir: number;
  /** "한쪽씩" */
  note?: string;
}

/** 근력 파트 — 쉬면서 하는 보통 세트. 두세 동작을 번갈아 한 세트씩 한다. */
export interface CircuitStrength {
  title: string;
  minutes: number;
  lifts: CircuitLift[];
  /** 세트 사이 쉬는 초(번갈아 하므로 같은 동작 사이는 그보다 길다) */
  restSeconds: number;
  /** 하는 순서 — [동작 번호, 몇 번째 세트] */
  order: [number, number][];
  /** 처음 보는 사람에게 한 줄 */
  how: string;
}

/**
 * 동작 연습 한 칸 — 본 운동의 그 동작을 가볍게 한 번(무게는 절반쯤 · 맨몸은 천천히). 쉬는 시계는 없고, 스스로
 * "다음 동작"을 누르거나 seconds가 지나면 넘어간다.
 */
export interface CircuitPracticeStep {
  /** 본 운동의 그 동작(기본 강도) id — 강도 바꾸기 · 본 운동 동작과 같은 열쇠 */
  key: string;
  /** 연습할 동작 · 분량 — "케틀벨 스윙 4회 · 가벼운 무게로" · "푸시업 4회 · 천천히" · "로잉 20초 · 천천히" */
  move: CircuitMove;
  /** 자세 한 줄 — 그 동작의 첫 번째 자세 포인트(유산소는 정해 둔 한 줄) */
  cue: string;
  /** 누르지 않으면 이 초 뒤에 다음 동작으로 */
  seconds: number;
  /**
   * 무게가 있는 동작만 — 오늘 그 동작을 할 무게(workReps회를 할 무게)의 몇 배로 연습하는가(0.5). 앱이 근력 엔진으로
   * 오늘 무게를 짐작해 이만큼 곱하고, 그 헬스장에서 만들 수 있는 무게로 내려 맞춘다(없으면 가장 가벼운 것)
   */
  loadShare?: number;
  workReps?: number;
}

/** 동작 연습 — 몸 풀기(근력 파트가 있으면 근력 파트) 뒤, 본 운동 바로 앞. 2~4분 */
export interface CircuitPractice {
  title: string;
  minutes: number;
  steps: CircuitPracticeStep[];
  /** 처음 보는 사람에게 한 줄 */
  how: string;
}

/** 한 주 유산소 분에 더할 몫 — cardio.ts 종목 · 분 · 세기 */
export interface CircuitCardioLog {
  exerciseId: CardioMode;
  minutes: number;
  zone: 'steady' | 'hard';
  /** 어느 블록 몫인가 — 앱은 그 블록을 마쳤을 때 더한다(건너뛴 블록은 빼고) */
  block: 'main' | 'extra';
}

export interface CircuitSession {
  /** "오늘의 서킷" · "기본 서킷 1" */
  name: string;
  /** 이름 붙은 기본 서킷이면 그 번호 */
  benchmark: 1 | 2 | 3 | null;
  date: string;
  focus: CircuitFocus;
  warmup: MobilityStep[];
  warmupMinutes: number;
  main: CircuitMain;
  extra: CircuitExtra | null;
  cooldown: CooldownStep[];
  cooldownMinutes: number;
  totalMinutes: number;
  /** 고른 길이(30 · 45 · 60분). 길이 없이 분만 준 예전 방식이면 없다 */
  length?: CircuitLength;
  /** 근력 파트(45 · 60분) — 없으면 null */
  strength: CircuitStrength | null;
  /**
   * 동작 연습(2~4분) — 본 운동 바로 앞에 오늘 동작을 그대로 가볍게 한 번씩. 피로 · 세트로 세지 않고 견주는 열쇠(signature)와도
   * 상관없다. 시간이 아주 짧거나 동작이 없으면 null. 예전에 저장된 서킷에는 없다(undefined)
   */
  practice?: CircuitPractice | null;
  /** 고급의 긴 목록(25~35분) — 본 운동 + 두 번째 대신 */
  longChipper: boolean;
  /** 빡세게 — 본 운동 바로 뒤 4~6분 전력 마무리(60 · 75분). 없으면 null · undefined */
  finisher?: CircuitExtra | null;
  /** 75분 — 두 번째 블록 뒤 5분 몸통 블록 */
  closer?: CircuitExtra | null;
  /** 그날 강도(빡세게면 'hard') · 강도 단계(-2~+3, 이것으로 분량 · 시간 · 하고 쉬기를 정했다) */
  mode?: CircuitMode;
  intensityStep?: number;
  /** 동작마다 처음 눌려 있는 강도 — 단계 +2 · 빡세게는 어렵게, -2는 쉽게 */
  defaultScale?: CircuitScale;
  /** 본 운동 앞 준비 초(빡세게는 5초, 기본 10초) */
  readySeconds?: number;
  /**
   * 한자리 — 헬스장에서 본 운동을 한 구역(덤벨 · 벤치 · 매트 / 케이블 하나 · 매트 / 맨몸 · 매트)에서만 한다.
   * 집이면 없다(한 방이라 걸을 일이 없다)
   */
  zone?: CircuitZoneKind;
  /** 준비물(본 운동) — 앱이 무게를 채워 카드 한 줄로 쓴다(circuitKitText). 한자리가 아니면 없다 */
  kit?: CircuitKit | null;
  /** "자리 만들기" 초(30~60) — 동작 연습(없으면 본 운동 준비) 바로 앞. 0이면 없다 */
  setupSeconds?: number;
  /**
   * 오늘 근력 운동 대신일 때 오늘 부위 갈래(앞이 주인) — 근력 파트 · 본 운동 앞자리가 이것으로 정해진다. 그 밖에는 없다.
   * focusLabel은 카드의 "오늘 부위" 한 줄("가슴 위주" · "가슴 · 등"), focusNote는 자세히 안의 설명 한 줄
   */
  focusAreas?: CircuitArea[];
  focusLabel?: string;
  focusNote?: string;
  targetMuscles: MuscleGroup[];
  /** 근육 키우는 세트로는 세지 않고 피로에만 더할 값(세트분) — 근력 파트는 진짜 세트라 여기 없다 */
  fatigueLoad: number;
  /** 유산소 동작에 쓰는 어림 분 — 본 운동 · 두 번째 · 꾸준한 유산소 */
  cardioMinutes: number;
  /** 한 주 유산소 분에 더할 몫(기계 · 줄넘기만) */
  cardioLogs: CircuitCardioLog[];
  notes: string[];
  /** 같은 구성인지 가리는 열쇠 — 기본 서킷끼리 견줄 때. 본 운동만 본다(길이 · 근력 파트와 상관없다) */
  signature: string;
}

export interface CircuitInput {
  level: TrainingLevel;
  /** YYYY-MM-DD */
  date: string;
  /** 이 헬스장 · 집의 기구. 없으면 흔한 헬스장으로 본다 */
  equipmentIds?: readonly string[];
  pain?: readonly PainReport[];
  /** 쓸 수 있는 시간 — 몸 풀기 · 스트레칭까지 다 합친 분 */
  minutes?: number;
  /** 어디를 쓸지 — 오늘 근력 운동 대신 하면 그날 쓰려던 부위(focusMuscles)가 먼저다 */
  focus?: CircuitFocus;
  focusMuscles?: readonly MuscleGroup[];
  /** 부위마다 오늘 얼마나 쓰려 했나(세트 × 기여도). 없으면 focusMuscles 차례로 어림한다 */
  focusWeights?: Readonly<Partial<Record<MuscleGroup, number>>>;
  /** 다음 운동 날이 주로 쓰는 부위 — 오늘 부위가 아니면 본 운동의 가벼운 자리 · 숨차기 자리에서 세게 쓰지 않는다 */
  avoidMuscles?: readonly MuscleGroup[];
  /**
   * 오늘 앞서 근력 운동으로 쓴 부위 — 하루 두 번째 운동으로 하는 서킷(dayParts.ts). 본 운동 동작은 이 부위를 세게(기여 0.5
   * 이상) 쓰지 않고, 근력 파트는 두지 않는다(오늘 근력은 이미 했다). 숨차기 · 몸통 · 안 쓴 부위로 짠다. 전신을 한 날처럼
   * 그래도 동작이 셋이 안 되면 그 부위 동작을 가볍게(분량을 줄여 "가볍게") 채운다.
   */
  restMuscles?: readonly MuscleGroup[];
  format?: CircuitFormat;
  shape?: CircuitShape;
  /** 이름 붙은 기본 서킷 — 정하면 방식 · 길이 · 동작이 그 서킷 것으로 고정된다 */
  benchmark?: 1 | 2 | 3 | null;
  /** 날마다 다른 동작(날짜 해시) */
  seed?: number;
  /** 시작한 주부터 몇째 주인가(0부터) — 초보의 처음 두 주 */
  weekIndex?: number;
  /** 고른 길이 — 주면 minutes보다 먼저다 */
  length?: CircuitLength;
  /** 고급의 긴 목록 날(한 주 계획이 2주에 한 번 정한다). 고급이 아니거나 60분이 아니면 무시한다 */
  longChipper?: boolean;
  /** 근력 파트 동작 자리 차례 — 한 주 안에서 돈다. 없으면 seed */
  strengthTurn?: number;
  /** 강도 단계(-2~+3, circuitIntensityLevel) — 분량 · 본 운동 분 · 하고 쉬기 · 근력 파트 여유. 기본 서킷에는 쓰지 않는다 */
  intensityStep?: number;
  /** 빡세게(circuitModeToday가 허락했을 때만 'hard') */
  mode?: CircuitMode;
  /** 집이다 — 한자리 규칙 없이(한 방 안이다). 아니면 헬스장으로 보고 본 운동을 한 구역에서 */
  home?: boolean;
  /**
   * 풀업을 서킷에 넣어도 되는가(pullUpReady) — 최근 8주 안에 맨몸 풀업 · 친업을 한 세트 5개 이상 했거나 고급 이상. 풀업 바가
   * 있어야 하고 초보는 늘 아니다. 없으면 풀업 · 친업은 서킷 후보에 없다(본 운동 · 근력 파트 · 두 번째 블록 다)
   */
  pullUpReady?: boolean;
  /**
   * 같은 서킷 다시 하기(다시 도전) — 지난 기록의 본 운동을 그대로(방식 · 분 · 바퀴 · 동작 · 분량). 주면 본 운동을 새로 짜지 않고
   * 이것을 쓰고, 견주는 열쇠(signature)도 그 기록 것을 쓴다. 몸 풀기 · 근력 파트 · 스트레칭은 오늘 조건으로 짠다.
   * 앱은 circuitRetryOk로 오늘 그대로 할 수 있는지 먼저 본다
   */
  retry?: CircuitRetry;
}

/** 같은 서킷 다시 하기에 쓰는 것 — 지난 기록의 본 운동과 견주는 열쇠 */
export interface CircuitRetry {
  main: CircuitMain;
  signature: string;
}

function round5(value: number): number {
  return Math.max(10, Math.round(value / 5) * 5);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function primaryOf(exercise: Exercise): MuscleGroup | undefined {
  let best: MuscleGroup | undefined;
  let value = 0;
  for (const muscle of MUSCLE_GROUPS) {
    const share = exercise.contribution[muscle] ?? 0;
    if (share > value) { best = muscle; value = share; }
  }
  return best;
}

/** 오늘 뛰는 동작을 넣어도 되는가 — 초보와 어디든 아프다고 한 날은 넣지 않는다. */
export function jumpsAllowed(level: TrainingLevel, pain: readonly PainReport[] = []): boolean {
  return level !== 'beginner' && !pain.some((report) => report.score >= 1);
}

/** 매달려 하는 맨몸 당기기 — 할 수 있다고 보인 사람만(pullUpReady) */
const PULL_UPS: ReadonlySet<string> = new Set(['pull-up', 'chin-up']);

/** 풀업을 넣어도 되는가 — 할 수 있다고 보였고(pullUpReady) 초보가 아니다. 풀업 바는 기구 목록이 본다 */
function pullUpsOpen(input: Pick<CircuitInput, 'level' | 'pullUpReady'>): boolean {
  return Boolean(input.pullUpReady) && input.level !== 'beginner';
}

/** 풀업을 할 수 있다고 보인 세트 — 맨몸 풀업 · 친업 한 세트에 이만큼, 최근 이만큼(일) 안에 */
export const PULL_UP_PROOF_REPS = 5;
export const PULL_UP_PROOF_DAYS = 56;

/**
 * 서킷에 풀업을 넣어도 되는가 — 고급 이상이거나, 최근 8주 안에 맨몸 풀업 · 친업을 한 세트 5개 이상 한 기록이 있다(어시스트
 * 풀업은 다른 종목이라 세지 않고, 밴드 보조로 적은 마이너스 무게 세트도 세지 않는다). 초보는 늘 아니다. 지친 채 매달려 하는 동작이라, 한 번에 5개를 못 하는 사람에게 넣으면
 * 반동으로 하거나 매달려 있기만 한다. 풀업 바가 있는지는 서킷의 기구 목록이 본다.
 */
export function pullUpReady(input: { level: TrainingLevel; history: readonly Pick<SessionLog, 'date' | 'sets'>[]; today: string }): boolean {
  if (input.level === 'beginner') return false;
  if (input.level === 'advanced' || input.level === 'expert') return true;
  return input.history.some((session) => session.date <= input.today && daysBetween(session.date, input.today) <= PULL_UP_PROOF_DAYS &&
    (session.sets ?? []).some((set) => PULL_UPS.has(set.exerciseId) && !set.warmup && !(set.weightKg < 0) && set.reps >= PULL_UP_PROOF_REPS));
}

interface Pool {
  ok: (id: string) => boolean;
  get: (id: string) => Exercise | undefined;
}

function poolFor(input: CircuitInput, ceilings: Readonly<Record<TrainingLevel, number>> = JOINT_CEILING): Pool {
  const pain = input.pain ?? [];
  const jumps = jumpsAllowed(input.level, pain);
  const ceiling = ceilings[input.level];
  // 기구 목록을 모르면 흔한 헬스장으로 본다(유산소 · 한자리와 같은 규칙) — 모른다고 케틀벨 · TRX까지 열지 않는다
  const reachable = new Set(availableExercises(input.equipmentIds ?? COMMON_EQUIPMENT_IDS, EXERCISES).map((item) => item.id));
  const cache = new Map<string, boolean>();
  const ok = (id: string): boolean => {
    const known = cache.get(id);
    if (known !== undefined) return known;
    const exercise = exerciseById(id);
    const pass = Boolean(exercise) && reachable.has(id) &&
      exercise!.equipment !== 'barbell' && exercise!.equipment !== 'smith' && !HEAVY_PULLS.has(id) &&
      (!PULL_UPS.has(id) || pullUpsOpen(input)) &&
      (jumps || !JUMP_MOVES.has(id)) &&
      !(input.level === 'beginner' && HARD_FOR_BEGINNER.has(id)) &&
      Math.max(0, ...Object.values(exercise!.jointStress)) <= ceiling &&
      screenExercise(exercise!, pain).action === 'allow';
    cache.set(id, pass);
    return pass;
  };
  return { ok, get: exerciseById };
}

/* ── 한자리 ─────────────────────────────────────
   붐비는 헬스장에서 기계 사이를 오가면(체스트 프레스 → 러닝머신 → 푸시업) 시간이 새고 기계가 차 있기도 하다. 그래서
   헬스장의 본 운동은 한 구역에서만 한다 — 덤벨 + 벤치 + 매트(덤벨이 없으면 케이블 하나 + 매트, 그것도 없으면 맨몸 + 매트).
   근력 기계는 본 운동에 넣지 않는다. 유산소 기계는 몸 풀기 · 두 번째 블록(꾸준한 유산소) · 빨리 끝내기의 시작과 끝으로
   뺀다 — 기계까지 걷는 것은 시작과 끝에 한 번씩이다. 집은 한 방이라 이 규칙이 없다. */

export type CircuitZoneKind = 'dumbbell' | 'cable' | 'floor';

export const CIRCUIT_ZONE_LABELS_KO: Readonly<Record<CircuitZoneKind, string>> = {
  dumbbell: '덤벨 · 벤치 · 매트',
  cable: '케이블 하나 · 매트',
  floor: '맨몸 · 매트',
};

/** 들고 와서 같이 두는 작은 기구 */
const PORTABLE_IDS = ['resistance-bands', 'ab-wheel'];

export interface CircuitZone {
  kind: CircuitZoneKind;
  /** 그 구역의 기구 id — 이것만으로 되는 동작만 본 운동에 들어간다 */
  equipment: string[];
}

/** 오늘 본 운동의 한 구역 — 집이면 null(규칙 없음). 기구 목록을 모르면 흔한 헬스장(덤벨 · 벤치가 있다)으로 본다 */
export function circuitZone(input: Pick<CircuitInput, 'equipmentIds' | 'home'> & Partial<Pick<CircuitInput, 'level' | 'pullUpReady'>>): CircuitZone | null {
  if (input.home) return null;
  const owned = new Set(input.equipmentIds ?? COMMON_EQUIPMENT_IDS);
  // 풀업 바 — 들고 오지 못하니 그 옆에 자리를 잡는다. 풀업을 할 수 있다고 보인 사람만(아니면 구역에 없다)
  const portable = [...PORTABLE_IDS.filter((id) => owned.has(id)), ...(owned.has('pull-up-bar') && input.level && pullUpsOpen({ level: input.level, pullUpReady: input.pullUpReady }) ? ['pull-up-bar'] : [])];
  if (owned.has('dumbbells') || owned.has('kettlebells')) {
    const tools = ['dumbbells', 'kettlebells', 'bench-flat', 'bench-incline'].filter((id) => owned.has(id));
    return { kind: 'dumbbell', equipment: [...tools, 'floor', ...portable] };
  }
  if (owned.has('cable-station')) return { kind: 'cable', equipment: ['cable-station', 'floor', ...portable] };
  return { kind: 'floor', equipment: ['floor', ...portable] };
}

/** 이 동작을 그 구역 기구만으로 할 수 있는가 */
export function inCircuitZone(exerciseId: string, zone: CircuitZone): boolean {
  if (isCircuitCardio(exerciseId)) {
    const item = circuitCardioById(exerciseId);
    return Boolean(item && !item.equipmentId && !item.needsRope);
  }
  return requirementsMet(exerciseId, new Set(zone.equipment));
}

function zonePool(pool: Pool, zone: CircuitZone | null): Pool {
  if (!zone) return pool;
  return { ok: (id: string) => pool.ok(id) && inCircuitZone(id, zone), get: pool.get };
}

/** 준비물 — 본 운동(빡세게면 전력 마무리까지)을 한자리에서 하려면 무엇을 모아 둘지. 무게는 앱이 지난 기록으로 채운다 */
export interface CircuitKit {
  zone: CircuitZoneKind;
  /** 무게가 있는 동작 — 처음 눌린 강도의 분량(앱이 이 횟수로 무게를 짐작한다) */
  loads: { exerciseId: string; reps: number; tool: 'dumbbell' | 'kettlebell' }[];
  bench: boolean;
  cable: boolean;
  bands: boolean;
  abWheel: boolean;
  /** 풀업 바 — 들고 오지 못하니 그 옆에 자리를 잡는다. 예전에 저장된 준비물에는 없다 */
  bar?: boolean;
}

function kitFor(zone: CircuitZone, moves: readonly CircuitMove[]): CircuitKit {
  const kit: CircuitKit = { zone: zone.kind, loads: [], bench: false, cable: false, bands: false, abWheel: false };
  for (const move of moves) {
    if (move.cardio) continue;
    const exercise = exerciseById(move.exerciseId);
    if (!exercise) continue;
    const needs = satisfyingEquipment(exercise.id, zone.equipment);
    if (needs.includes('bench-flat') || needs.includes('bench-incline')) kit.bench = true;
    if (needs.includes('cable-station')) kit.cable = true;
    if (needs.includes('resistance-bands')) kit.bands = true;
    if (needs.includes('ab-wheel')) kit.abWheel = true;
    if (needs.includes('pull-up-bar')) kit.bar = true;
    const tool = needs.includes('kettlebells') ? 'kettlebell' : exercise.equipment === 'dumbbell' ? 'dumbbell' : null;
    if (tool && !kit.loads.some((load) => load.exerciseId === exercise.id)) {
      // 구간 안 개수(하고 쉬기)는 빠르게 여러 번 하는 것이라 12회 무게로(예전 시간 동작과 같다)
      kit.loads.push({ exerciseId: exercise.id, reps: move.unit === 'reps' && !move.within ? Math.max(5, move.amount) : 12, tool });
    }
  }
  return kit;
}

/** 덤벨 무게 몇 쌍 — 다 비슷하면(3kg 안) 한 쌍(가벼운 쪽), 많이 다르면 가벼운 쌍 · 무거운 쌍 둘 */
export function kitPairs(weights: readonly number[]): number[] {
  const list = [...new Set(weights.filter((kg) => Number.isFinite(kg) && kg > 0).map((kg) => Math.round(kg * 100) / 100))].sort((a, b) => a - b);
  if (list.length === 0) return [];
  const low = list[0]!;
  const high = list[list.length - 1]!;
  return high - low < 3 ? [low] : [low, high];
}

const KIT_TAIL_KO = '한곳에 모아 두고 시작하세요';

/**
 * 카드의 준비물 한 줄 — "준비물: 덤벨 한 쌍(10kg) · 벤치 1 · 매트 — 한곳에 모아 두고 시작하세요".
 * weights는 앱이 짐작한 무게(동작마다, kg). 없으면 무게 없이 "덤벨 한 쌍".
 */
export function circuitKitItems(kit: CircuitKit, weights: { dumbbell?: readonly number[]; kettlebell?: readonly number[] } = {}): string[] {
  const kg = (value: number) => `${Math.round(value * 100) / 100}kg`;
  const items: string[] = [];
  if (kit.loads.some((load) => load.tool === 'dumbbell')) {
    const pairs = kitPairs(weights.dumbbell ?? []);
    items.push(pairs.length === 2 ? `덤벨 두 쌍(${pairs.map(kg).join(' · ')})` : pairs.length === 1 ? `덤벨 한 쌍(${kg(pairs[0]!)})` : '덤벨 한 쌍');
  }
  if (kit.loads.some((load) => load.tool === 'kettlebell')) {
    const bells = kitPairs(weights.kettlebell ?? []);
    items.push(bells.length ? `케틀벨 ${bells.length}개(${bells.map(kg).join(' · ')})` : '케틀벨 1개');
  }
  if (kit.bench) items.push('벤치 1');
  if (kit.cable) items.push('케이블 1');
  if (kit.bands) items.push('밴드');
  if (kit.abWheel) items.push('앱 휠');
  if (kit.bar) items.push('풀업 바');
  items.push('매트');
  return items;
}

export function circuitKitText(kit: CircuitKit, weights: { dumbbell?: readonly number[]; kettlebell?: readonly number[] } = {}): string {
  return `준비물: ${circuitKitItems(kit, weights).join(' · ')} — ${KIT_TAIL_KO}`;
}

/** 자리 만들기 — 준비물을 모으는 30~60초. 덤벨 · 벤치 · 케이블처럼 가져올 것이 있을 때만 */
function setupSecondsFor(kit: CircuitKit | null): number {
  if (!kit) return 0;
  const things = (kit.loads.length ? 1 : 0) + (kit.bench ? 1 : 0) + (kit.cable ? 1 : 0) + (kit.bands ? 1 : 0) + (kit.abWheel ? 1 : 0) + (kit.bar ? 1 : 0);
  return things === 0 ? 0 : clamp(30 + things * 10, 30, 60);
}

/** 부위마다 어느 자리가 그 부위를 쓰는가 — 오늘 근력 운동 대신 할 때 같은 부위를 쓰게 */
const MUSCLE_SLOTS: Readonly<Partial<Record<MuscleGroup, readonly [CircuitSlot, number][]>>> = {
  quads: [['squat', 1], ['lunge', 0.7]],
  glutes: [['hinge', 1], ['lunge', 0.5]],
  hamstrings: [['hinge', 1]],
  calves: [['lunge', 0.3]],
  chest: [['push', 1]],
  triceps: [['push', 0.5], ['press', 0.4]],
  frontDelt: [['press', 0.8], ['push', 0.3]],
  sideDelt: [['press', 0.8]],
  back: [['pull', 1]],
  biceps: [['pull', 0.5]],
  rearDelt: [['pull', 0.5]],
  traps: [['pull', 0.3]],
  abs: [['core', 1]],
};

const FOCUS_SLOTS: Readonly<Record<CircuitFocus, readonly CircuitSlot[]>> = {
  full: ['squat', 'push', 'hinge', 'pull', 'engine', 'core'],
  lower: ['squat', 'hinge', 'lunge', 'core', 'engine'],
  upper: ['push', 'pull', 'press', 'core', 'engine'],
};

/** 자리 순서 — 부위를 주면 그 부위를 많이 쓰는 자리부터, 마지막 자리는 숨차기 · 몸통. */
function slotOrder(input: CircuitInput, count: number): CircuitSlot[] {
  const muscles = input.focusMuscles ?? [];
  if (muscles.length === 0) {
    const base = FOCUS_SLOTS[input.focus ?? 'full'];
    if (count <= 2) return [...base];
    const tail: CircuitSlot = base.includes('engine') && count >= 4 ? 'engine' : 'core';
    const order: CircuitSlot[] = [...base.slice(0, Math.max(1, count - 1)), tail, ...base];
    return order.filter((slot, at, all) => all.indexOf(slot) === at);
  }
  const weight = new Map<CircuitSlot, number>();
  muscles.forEach((muscle, at) => {
    // 앞에 있는 부위(그날 주로 쓰는 부위)일수록 무겁게
    const lead = 1 / (1 + at * 0.25);
    for (const [slot, share] of MUSCLE_SLOTS[muscle] ?? []) weight.set(slot, (weight.get(slot) ?? 0) + share * lead);
  });
  const ranked = [...weight.entries()]
    .filter(([slot]) => slot !== 'core')
    .sort((a, b) => b[1] - a[1])
    .map(([slot]) => slot);
  const lead = ranked.slice(0, Math.max(1, count - 1));
  const tail: CircuitSlot = count >= 4 ? (lead.includes('squat') || lead.includes('lunge') ? 'core' : 'engine') : 'core';
  const order: CircuitSlot[] = [...lead, tail, ...ranked.slice(lead.length), 'core', 'engine', 'squat', 'push', 'pull', 'hinge'];
  return order.filter((slot, at, all) => all.indexOf(slot) === at);
}

/* ── 오늘 부위(오늘 근력 운동 대신) ───────────────────── */

/**
 * 오늘 근력 운동 대신 서킷을 할 때 그날 부위의 갈래 — 가슴(밀기) · 등(당기기) · 어깨(위로 밀기) · 허벅지 앞(무릎 굽히기 ·
 * 한 발씩) · 엉덩이 · 허벅지 뒤(엉덩이 접기).
 *
 * 오늘 부위를 서킷 자리마다 다 채우지 않는다 — 가슴 동작만 도는 서킷은 푸시업이 금방 무너지고 바퀴가 안 돈다. 수업처럼
 * 근력 파트에서 그 부위를 제대로(진짜 세트) 하고, 본 운동에서는 앞자리 1~2개만 그 부위, 나머지는 겹치지 않는 동작
 * (유산소 기계 · 몸통 · 다른 부위 가볍게)이라 그 부위가 동작 사이에 쉰다.
 */
export type CircuitArea = 'chest' | 'back' | 'shoulders' | 'quads' | 'hinge';

/** 점수가 같으면 이 차례 */
const AREA_ORDER: readonly CircuitArea[] = ['chest', 'back', 'quads', 'hinge', 'shoulders'];

/**
 * 근육 → 갈래 몫. 어깨는 가슴 · 등 운동에서도 늘 같이 쓰여(벤치의 어깨 앞, 옆으로 들기) 반만 센다 — 상체 날이
 * "가슴 · 어깨"가 아니라 "가슴 · 등"이 되게. 엉덩이는 스쿼트에서도 쓰여 반만. 팔 · 종아리 · 어깨 뒤는 그 자체로 갈래가
 * 없어 가까운 갈래에 조금만(팔만 하는 날에나 뜻이 있다).
 */
const AREA_SHARE: Readonly<Partial<Record<MuscleGroup, readonly (readonly [CircuitArea, number])[]>>> = {
  chest: [['chest', 1]],
  back: [['back', 1]],
  frontDelt: [['shoulders', 0.5]],
  sideDelt: [['shoulders', 0.5]],
  rearDelt: [['back', 0.3]],
  traps: [['back', 0.3]],
  triceps: [['chest', 0.3]],
  biceps: [['back', 0.3]],
  forearms: [['back', 0.2]],
  quads: [['quads', 1]],
  calves: [['quads', 0.3]],
  hamstrings: [['hinge', 1]],
  glutes: [['hinge', 0.5]],
};

/** 둘째 갈래가 첫째의 이만큼은 되어야 두 곳을 하는 날(상체 날의 가슴 · 등) — 아니면 한 곳만 하는 날(가슴 날) */
const SECOND_AREA_SHARE = 0.5;

/** 화면에 쓰는 갈래 이름 — 쉬운 말 */
export const CIRCUIT_AREA_LABELS_KO: Readonly<Record<CircuitArea, string>> = {
  chest: '가슴', back: '등', shoulders: '어깨', quads: '허벅지 앞', hinge: '엉덩이 · 허벅지 뒤',
};

/** 본 운동 앞자리 — 한 곳만 하는 날은 둘 다(허벅지 앞은 무릎 굽히기 + 한 발씩), 두 곳이면 갈래마다 첫째 */
const AREA_SLOTS: Readonly<Record<CircuitArea, readonly [CircuitSlot, CircuitSlot]>> = {
  chest: ['push', 'push'], back: ['pull', 'pull'], shoulders: ['press', 'press'], quads: ['squat', 'lunge'], hinge: ['hinge', 'hinge'],
};

/** 그 갈래가 주로 쓰는 근육 — 본 운동의 다른 자리(숨차기 · 몸통 · 가벼운 자리)가 이 근육을 또 세게 쓰지 않게 */
const AREA_MUSCLES: Readonly<Record<CircuitArea, readonly MuscleGroup[]>> = {
  chest: ['chest', 'frontDelt', 'triceps'],
  back: ['back', 'biceps', 'rearDelt'],
  shoulders: ['frontDelt', 'sideDelt', 'triceps'],
  quads: ['quads'],
  hinge: ['hamstrings', 'glutes'],
};

/** 가벼운 자리 후보 — 앞에서부터. 가슴 · 어깨 날은 다리를, 하체 날은 상체를 가볍게 */
const LIGHT_SLOTS: Readonly<Record<CircuitArea, readonly CircuitSlot[]>> = {
  chest: ['squat', 'hinge', 'lunge', 'pull'],
  shoulders: ['squat', 'hinge', 'lunge', 'pull'],
  back: ['squat', 'lunge', 'push', 'hinge'],
  quads: ['pull', 'push', 'press'],
  hinge: ['pull', 'push', 'press'],
};

/** 자리마다 주로 쓰는 근육 — 가벼운 자리가 오늘 부위 · 다음 운동 날 부위와 겹치는지 볼 때 */
const SLOT_MUSCLES: Readonly<Record<CircuitSlot, readonly MuscleGroup[]>> = {
  squat: ['quads', 'glutes'], lunge: ['quads', 'glutes', 'hamstrings'], hinge: ['hamstrings', 'glutes'],
  push: ['chest', 'triceps', 'frontDelt'], press: ['frontDelt', 'sideDelt', 'triceps'], pull: ['back', 'biceps', 'rearDelt'],
  core: ['abs'], engine: [],
};

/** 가벼운 자리의 동작 — 맨몸 · 가벼운 것부터. 쓸 것이 없으면 그 자리의 보통 동작 */
const LIGHT_MOVES: Readonly<Partial<Record<CircuitSlot, readonly string[]>>> = {
  squat: ['bodyweight-squat', 'dumbbell-sumo-squat', 'goblet-squat'],
  lunge: ['bodyweight-reverse-lunge', 'step-up', 'dumbbell-reverse-lunge'],
  hinge: ['glute-bridge', 'dumbbell-hip-thrust', 'back-extension'],
  push: ['incline-push-up', 'knee-push-up', 'push-up', 'dumbbell-floor-press'],
  press: ['seated-dumbbell-press', 'machine-shoulder-press', 'standing-dumbbell-press'],
  pull: ['band-row', 'trx-row', 'one-arm-dumbbell-row', 'seated-cable-row', 'inverted-row'],
};

/** 가벼운 자리는 분량을 이만큼 — 오늘 부위가 쉬는 동안 몸만 데운다. 덧붙임은 화면 글(말하지 않는다) */
const LIGHT_FACTOR = 0.8;
export const LIGHT_NOTE_KO = '가볍게';

/**
 * 오늘 부위 갈래 — 근육마다 오늘 쓰려던 양(focusWeights, 없으면 focusMuscles 차례로 어림)을 갈래로 모아, 가장 큰 것과
 * (그 절반은 넘는) 둘째. 오늘 부위를 모르면(부위를 안 줬거나 기본 서킷) 빈 목록 — 그때는 예전 방식 그대로다.
 */
export function circuitFocusAreas(input: Pick<CircuitInput, 'focusMuscles' | 'focusWeights' | 'benchmark'>): CircuitArea[] {
  const muscles = input.benchmark ? [] : input.focusMuscles ?? [];
  if (muscles.length === 0) return [];
  const weights = input.focusWeights;
  const score = new Map<CircuitArea, number>();
  muscles.forEach((muscle, at) => {
    const weight = weights ? Math.max(0, weights[muscle] ?? 0) : 1 / (1 + at * 0.5);
    for (const [area, share] of AREA_SHARE[muscle] ?? []) score.set(area, (score.get(area) ?? 0) + weight * share);
  });
  const ranked = [...score.entries()]
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1] || AREA_ORDER.indexOf(a[0]) - AREA_ORDER.indexOf(b[0]));
  const [lead, second] = ranked;
  if (!lead) return [];
  return second && second[1] >= lead[1] * SECOND_AREA_SHARE ? [lead[0], second[0]] : [lead[0]];
}

/** 카드의 "오늘 부위" — 한 곳이면 "가슴 위주", 두 곳이면 "가슴 · 등", 허벅지 앞 + 엉덩이면 "하체 위주" */
export function circuitFocusLabel(areas: readonly CircuitArea[]): string {
  if (areas.length === 0) return '';
  if (areas.includes('quads') && areas.includes('hinge')) return '하체 위주';
  if (areas.length === 1) return `${CIRCUIT_AREA_LABELS_KO[areas[0]!]} 위주`;
  // 두 곳일 때 엉덩이 · 허벅지 뒤는 "엉덩이"로 줄인다 — 가운뎃점이 겹쳐 세 곳처럼 읽히지 않게
  return areas.slice(0, 2).map((area) => (area === 'hinge' ? '엉덩이' : CIRCUIT_AREA_LABELS_KO[area])).join(' · ');
}

/** 갈래 이름(설명 글 안) — "가슴" · "가슴 · 등" · "하체" */
function areaWords(areas: readonly CircuitArea[]): string {
  return circuitFocusLabel(areas).replace(/ 위주$/, '');
}

/** 다음 운동 날 부위 — 오늘 부위가 아닌 것만(오늘 부위가 먼저다) */
function avoidOf(input: Pick<CircuitInput, 'avoidMuscles'>, areas: readonly CircuitArea[]): Set<MuscleGroup> {
  const lead = new Set(areas.flatMap((area) => AREA_MUSCLES[area]));
  return new Set((input.avoidMuscles ?? []).filter((muscle) => !lead.has(muscle)));
}

/** 자세히 안의 설명 한 줄 — 왜 서킷 자리마다 오늘 부위가 아닌지 */
function focusNoteFor(areas: readonly CircuitArea[], withStrength: boolean, inMain: boolean, light: boolean, avoid: ReadonlySet<MuscleGroup>): string {
  const words = areaWords(areas);
  const parts = [!withStrength
    ? `서킷에서 ${words} 동작을 앞에 두고, 그 사이에 유산소 · 몸통을 넣어 쉬게 합니다.`
    : inMain
      ? `${withParticle(words, '은/는')} 근력 파트에서 제대로 하고, 서킷에서는 ${words} 동작 사이에 유산소 · 몸통을 넣어 쉬게 합니다.`
      // 기구 · 아픈 곳으로 서킷에 그 부위 동작이 없을 때
      : `${withParticle(words, '은/는')} 근력 파트에서 제대로 하고, 서킷은 유산소 · 몸통 위주로 합니다.`];
  if (light) parts.push('다른 부위는 가볍게 합니다.');
  const next = MUSCLE_GROUPS.filter((muscle) => avoid.has(muscle) && muscle !== 'calves' && muscle !== 'abs' && muscle !== 'forearms').slice(0, 2);
  if (next.length) parts.push(`다음 운동 날 쓸 ${withParticle(next.map((muscle) => MUSCLE_LABELS_KO[muscle]).join(' · '), '은/는')} 세게 쓰지 않습니다.`);
  return parts.join(' ');
}

/** 본 운동의 한 자리 — lead는 오늘 부위, light는 다른 부위 가볍게 */
interface SlotEntry {
  slot: CircuitSlot;
  role?: 'lead' | 'light';
}

/**
 * 하루 두 번째 서킷의 자리 차례 — 오늘 앞서 쓴 부위(rest)를 쓰는 자리는 빼고, 안 쓴 부위 자리(다음 운동 날 부위가 아닌 것)
 * → 숨차기 · 몸통을 번갈아 → 다음 운동 날 부위 자리 순. 자리가 모자라면 뒤쪽이 예비다.
 */
function restSlots(rest: ReadonlySet<MuscleGroup>, avoid: ReadonlySet<MuscleGroup>): SlotEntry[] {
  const hits = (slot: CircuitSlot, set: ReadonlySet<MuscleGroup>) => SLOT_MUSCLES[slot].some((muscle) => set.has(muscle));
  const free = (['squat', 'push', 'hinge', 'pull', 'lunge', 'press'] as const).filter((slot) => !hits(slot, rest));
  const clear = free.filter((slot) => !hits(slot, avoid));
  const later = free.filter((slot) => hits(slot, avoid));
  return [...clear, 'engine', 'core', 'engine', 'core', ...later, 'engine', 'core']
    .map((slot): SlotEntry => ({ slot: slot as CircuitSlot }));
}

/**
 * 오늘 부위가 있는 날의 자리 차례 — 앞자리 1~2개(동작 넷부터 둘)가 오늘 부위, 그다음 숨차기(유산소 기계 · 맨몸) →
 * 몸통 → 겹치지 않는 다른 부위 가볍게. 다음 운동 날 부위는 가벼운 자리로도 쓰지 않는다(다 겹치면 그 자리 대신 숨차기 ·
 * 몸통을 하나 더). 뒤쪽은 자리를 못 채웠을 때의 예비다.
 */
function focusSlots(areas: readonly CircuitArea[], count: number, avoid: ReadonlySet<MuscleGroup>): SlotEntry[] {
  const leadSlots = areas.length >= 2 ? [AREA_SLOTS[areas[0]!][0], AREA_SLOTS[areas[1]!][0]] : [...AREA_SLOTS[areas[0]!]];
  const leadCount = count >= 4 ? 2 : 1;
  const leadMuscles = new Set(areas.flatMap((area) => AREA_MUSCLES[area]));
  const light = [...new Set(areas.flatMap((area) => LIGHT_SLOTS[area]))]
    .filter((slot) => !SLOT_MUSCLES[slot].some((muscle) => leadMuscles.has(muscle) || avoid.has(muscle)));
  return [
    ...leadSlots.slice(0, leadCount).map((slot): SlotEntry => ({ slot, role: 'lead' })),
    { slot: 'engine' }, { slot: 'core' },
    ...light.map((slot): SlotEntry => ({ slot, role: 'light' })),
    { slot: 'engine' }, { slot: 'core' },
    ...leadSlots.slice(leadCount).map((slot): SlotEntry => ({ slot, role: 'lead' })),
  ];
}

/** 같은 동작을 쉽게 · 어렵게 바꾼 것인가(푸시업 · 무릎 푸시업) — 오늘 부위의 둘째 동작으로 고르지 않는다 */
function sameMove(a: string, b: string): boolean {
  return a === b || Boolean(EASIER[a]?.includes(b) || HARDER[a]?.includes(b) || EASIER[b]?.includes(a) || HARDER[b]?.includes(a));
}

/**
 * 오늘 부위 동작 둘을 떼어 놓는다 — 첫째, 다른 자리 하나, 둘째, 나머지. 같은 부위가 연달아 오지 않아 그 사이에 쉰다.
 */
function spreadLeads(picked: readonly Picked[]): Picked[] {
  const leads = picked.filter((pick) => pick.role === 'lead');
  const rest = picked.filter((pick) => pick.role !== 'lead');
  if (leads.length < 2) return [...leads, ...rest];
  return [leads[0]!, ...rest.slice(0, 1), leads[1]!, ...rest.slice(1), ...leads.slice(2)];
}

function moveCount(main: { format: CircuitFormat; shape: CircuitShape; minutes: number }): number {
  if (main.shape === 'chipper') return 5;
  if (main.shape === 'ladder') return main.minutes >= 14 ? 3 : 2;
  if (main.format === 'intervals') return 4;
  if (main.format === 'emom') return main.minutes % 4 === 0 ? 4 : 3;
  if (main.minutes <= 10) return 3;
  if (main.minutes <= 16) return 4;
  return 5;
}

function baseReps(id: string, slot: CircuitSlot, level: TrainingLevel): number {
  const raw = (MOVE_REPS[id] ?? SLOT_REPS[slot]) * LEVEL_FACTOR[level];
  return TIMED.has(id) ? round5(raw) : Math.max(4, Math.round(raw));
}

function makeMove(exercise: Exercise, amount: number, note?: string): CircuitMove {
  const timed = TIMED.has(exercise.id);
  const side = exercise.unilateral || exercise.id === 'side-plank' ? '한쪽씩' : undefined;
  return {
    exerciseId: exercise.id,
    name: exercise.name,
    amount,
    unit: timed ? 'seconds' : 'reps',
    display: timed ? `${amount}초` : `${amount}회`,
    note: [side, note].filter(Boolean).join(' · ') || undefined,
  };
}

/** 한 동작의 쉽게 · 기본 · 어렵게. */
function scalesFor(exercise: Exercise, slot: CircuitSlot, level: TrainingLevel, pool: Pool, factor: number): Record<CircuitScale, CircuitMove> {
  const amount = (id: string) => {
    const reps = baseReps(id, slot, level);
    return TIMED.has(id) ? round5(reps * factor) : Math.max(3, Math.round(reps * factor));
  };
  const base = makeMove(exercise, amount(exercise.id));
  const alt = (list: readonly string[] | undefined) => (list ?? []).find((id) => id !== exercise.id && pool.ok(id));
  const easyId = alt(EASIER[exercise.id]);
  const hardId = alt(HARDER[exercise.id]);
  // 쉬운 동작이 같은 단위로 더 많이(플랭크 25초 > 베어 크롤 15초) 나오지 않게, 어려운 동작은 더 적게 나오지 않게
  const sameUnit = (id: string) => TIMED.has(id) === TIMED.has(exercise.id);
  const easy = easyId
    ? makeMove(pool.get(easyId)!, sameUnit(easyId) ? Math.min(amount(easyId), base.amount) : amount(easyId))
    : makeMove(exercise, TIMED.has(exercise.id) ? round5(base.amount * 0.7) : Math.max(3, Math.round(base.amount * 0.7)));
  const hard = hardId
    ? makeMove(pool.get(hardId)!, sameUnit(hardId) ? Math.max(amount(hardId), base.amount) : amount(hardId))
    : makeMove(exercise, TIMED.has(exercise.id) ? round5(base.amount * 1.3) : Math.max(base.amount + 2, Math.round(base.amount * 1.3)));
  return { easy, base, hard };
}

/** 시간으로 세는 동작인가 — 버티는 동작(플랭크 · 사이드 플랭크) · 움직이는 시간(베어 크롤) · 유산소(기계 · 맨몸) */
function heldMove(move: Pick<CircuitMove, 'exerciseId' | 'cardio'>): boolean {
  return Boolean(move.cardio) || TIMED.has(move.exerciseId) || !exerciseById(move.exerciseId);
}

/** 구간 동안 시간으로 — "30초 동안". 유산소의 "기계 화면의 거리를 보세요"는 시간으로 할 때 맞지 않아 뗀다 */
function heldFor(move: CircuitMove, seconds: number, note?: string): CircuitMove {
  const { within: _within, ...rest } = move;
  void _within;
  return {
    ...rest, amount: seconds, unit: 'seconds', display: `${seconds}초 동안`,
    note: [move.cardio ? undefined : move.note, note].filter(Boolean).join(' · ') || undefined,
  };
}

/** 구간 안 개수로 — "12개", 덧붙임은 "20초 안에"가 먼저(한쪽씩 · 가볍게는 그 뒤) */
function repsWithin(move: CircuitMove, reps: number, seconds: number): CircuitMove {
  const note = (move.note ?? '').split(' · ').filter((part) => part && !/초 안에$/.test(part));
  return { ...move, amount: reps, unit: 'reps', display: `${reps}개`, note: [`${seconds}초 안에`, ...note].join(' · '), within: seconds };
}

/** 시계가 정한 구간 안의 한 동작 — 버티는 동작 · 유산소는 "40초 동안", 나머지는 "14개 · 40초 안에" */
function blockMove(exercise: Exercise, seconds: number, level: TrainingLevel, factor: number, slot?: CircuitSlot): CircuitMove {
  const move = makeMove(exercise, seconds);
  return heldMove(move) ? heldFor(move, seconds) : repsWithin(move, windowReps(exercise, seconds, level, factor, slot), seconds);
}

/**
 * 하고 쉬기 — 시계가 구간(운동 · 쉬기)을 넘긴다. 근력 · 맨몸 동작은 그 구간 안에 할 개수를 준다("12개 · 20초 안에" —
 * 일찍 끝내면 남은 시간은 쉰다). 버티는 동작 · 유산소는 그대로 시간이다. 쉽게 · 어렵게는 동작을 바꾸고, 같은 동작이면
 * 개수를 덜 · 더(시간으로 세는 동작은 빠르기를 말한다). 다른 동작으로 바꾼 쉽게는 기본보다 많지 않게, 어렵게는 적지 않게.
 */
function windowScales(scales: Record<CircuitScale, CircuitMove>, seconds: number, level: TrainingLevel, factor: number, slot: CircuitSlot): Record<CircuitScale, CircuitMove> {
  const count = (move: CircuitMove, share = 1) => windowReps(exerciseById(move.exerciseId)!, seconds, level, factor, slot, share);
  const same = (a: CircuitMove, b: CircuitMove) => a.exerciseId === b.exerciseId;
  const baseHeld = heldMove(scales.base);
  const reps = baseHeld ? 0 : count(scales.base);
  const base = baseHeld ? heldFor(scales.base, seconds) : repsWithin(scales.base, reps, seconds);
  // 같은 동작의 쉽게는 70%, 어렵게는 130%(구간 안에 할 수 있는 만큼까지 — 기본과 같아지면 그대로 둔다)
  const easy = heldMove(scales.easy)
    ? heldFor(scales.easy, seconds, same(scales.easy, scales.base) ? '천천히' : undefined)
    : repsWithin(scales.easy, same(scales.easy, scales.base) ? Math.min(reps, count(scales.easy, 0.7)) : baseHeld ? count(scales.easy) : Math.min(count(scales.easy), reps), seconds);
  const hard = heldMove(scales.hard)
    ? heldFor(scales.hard, seconds, same(scales.hard, scales.base) ? '빠르게' : undefined)
    : repsWithin(scales.hard, same(scales.hard, scales.base) ? Math.max(reps, count(scales.hard, 1.3)) : baseHeld ? count(scales.hard) : Math.max(count(scales.hard), reps), seconds);
  return { easy, base, hard };
}

/**
 * 기계 · 케이블은 한 바퀴에 하나까지, 유산소 기계(로잉 · 자전거 · 러닝머신 · 계단)도 하나까지 — 붐비는 헬스장에서
 * 세 대를 번갈아 차지하지 않는다. 근력 기계 하나 + 유산소 기계 하나(두 자리)는 수업에서도 흔하다.
 */
function stationary(pick: Picked): 'machine' | 'cardio' | null {
  if (pick.cardio) return pick.cardio.equipmentId ? 'cardio' : null;
  return pick.exercise!.equipment === 'machine' || pick.exercise!.equipment === 'cable' ? 'machine' : null;
}

/** 고른 동작 하나 — 종목이거나 유산소 동작이다 */
interface Picked {
  slot: CircuitSlot;
  exercise?: Exercise;
  cardio?: CircuitCardio;
  /** 오늘 부위가 있는 날 — 오늘 부위 자리(lead) · 다른 부위 가볍게(light) */
  role?: 'lead' | 'light';
}

function pickedId(pick: Picked): string {
  return pick.cardio ? CARDIO_PREFIX + pick.cardio.id : pick.exercise!.id;
}

/**
 * 자리마다 동작 하나씩. cardio를 주면 숨차기 자리(engine)에 유산소 동작이 맨몸 동작보다 앞에 선다 — 그래도
 * 날마다(seed) 돌아가며 고르니 늘 유산소인 것은 아니다. 기본 서킷은 cardio 없이 부른다(구성이 늘 같게).
 *
 * 오늘 부위가 있는 날(오늘 근력 운동 대신)은 focusSlots 차례로 — 오늘 부위 동작은 한 바퀴에 둘까지, 둘째는 첫째와 다른
 * 동작(푸시업 다음 무릎 푸시업은 안 된다). 숨차기 · 몸통 · 가벼운 자리는 오늘 부위 · 다음 운동 날 부위를 세게 쓰지 않는
 * 동작부터 고르고, 오늘 부위 동작 둘은 떼어 놓는다.
 */
function pickMovements(input: CircuitInput, pool: Pool, count: number, cardio: readonly CircuitCardio[] = []): Picked[] {
  const picked = pickMovementsOnce(input, pool, count, cardio, false);
  if (!(input.restMuscles?.length) || circuitFocusAreas(input).length || picked.length >= Math.min(count, 3)) return picked;
  /*
   * 하루 두 번째 서킷인데 오늘 쓴 부위(전신)를 빼고 나니 자리가 모자라다 — 그 부위 동작으로 채우되 가볍게(분량을 줄이고
   * "가볍게" 표시). 쉬게 할 부위를 쓰지 않는 동작이 먼저다.
   */
  const taken = new Set(picked.map(pickedId));
  const fill = pickMovementsOnce(input, pool, count, cardio, true)
    .filter((pick) => !taken.has(pickedId(pick)))
    .slice(0, count - picked.length)
    .map((pick): Picked => (pick.exercise ? { ...pick, role: 'light' } : pick));
  return [...picked, ...fill];
}

function pickMovementsOnce(input: CircuitInput, pool: Pool, count: number, cardio: readonly CircuitCardio[], softRest: boolean): Picked[] {
  const seed = input.benchmark ? 0 : Math.abs(Math.trunc(input.seed ?? 0));
  const areas = circuitFocusAreas(input);
  const leadMuscles = new Set<MuscleGroup>(areas.flatMap((area) => AREA_MUSCLES[area]));
  const avoid = avoidOf(input, areas);
  // 하루 두 번째 서킷 — 오늘 앞서 쓴 부위는 쉬게(오늘 부위가 있는 날의 다른 자리처럼 세게 쓰지 않는 동작부터)
  const rest = new Set<MuscleGroup>(areas.length ? [] : input.restMuscles ?? []);
  const entries: SlotEntry[] = areas.length ? focusSlots(areas, count, avoid)
    : rest.size ? restSlots(rest, avoid) : slotOrder(input, count).map((slot) => ({ slot }));
  const picked: Picked[] = [];
  const used = new Set<string>();
  const usedPrimary = new Map<MuscleGroup, number>();
  for (const [at, { slot, role }] of entries.entries()) {
    if (picked.length >= count) break;
    const engine = slot === 'engine';
    const bodyCardio = engine ? cardio.filter((item) => !item.equipmentId).map((item) => CARDIO_PREFIX + item.id) : [];
    const options = [...bodyCardio, ...SLOT_MOVES[slot].filter((id) => pool.ok(id))].filter((id) => !used.has(id));
    const turn = options.length ? (seed + at * 7) % options.length : 0;
    let ordered = [...options.slice(turn), ...options.slice(0, turn)];
    // 가벼운 자리는 맨몸 · 가벼운 동작부터(없으면 그 자리의 보통 동작)
    const light = role === 'light' ? (LIGHT_MOVES[slot] ?? []).filter((id) => pool.ok(id) && !used.has(id)) : [];
    if (light.length) ordered = [...light, ...ordered.filter((id) => !light.includes(id))];
    // 등록한 유산소 기계가 있으면 숨차기 자리 셋 중 둘은 기계부터(로잉 · 자전거 · 달리기 · 계단) — 수업처럼 자주 들어간다
    const machines = engine ? cardio.filter((item) => item.equipmentId).map((item) => CARDIO_PREFIX + item.id).filter((id) => !used.has(id)) : [];
    if (machines.length) {
      const spin = (seed + at) % machines.length;
      const machineOrder = [...machines.slice(spin), ...machines.slice(0, spin)];
      ordered = (seed + at) % 3 !== 2 ? [...machineOrder, ...ordered] : [...ordered, ...machineOrder];
    }
    if (ordered.length === 0) continue;
    const taken = new Set(picked.map(stationary).filter(Boolean));
    const leadIds = picked.filter((pick) => pick.role === 'lead' && pick.exercise).map((pick) => pick.exercise!.id);
    const fits = (pick: Picked, strict: boolean): boolean => {
      const kind = stationary(pick);
      if (kind && taken.has(kind)) return false;
      if (!pick.exercise) return true;
      const primary = primaryOf(pick.exercise);
      // 같은 부위가 셋째로 오지 않게 — 한 바퀴가 한 근육만 태우면 바퀴가 안 돈다
      if (primary && (usedPrimary.get(primary) ?? 0) >= 2) return false;
      if (role === 'lead') return !leadIds.some((id) => sameMove(id, pick.exercise!.id));
      const heavy = Object.entries(pick.exercise.contribution).filter(([, share]) => (share ?? 0) >= 0.5).map(([muscle]) => muscle as MuscleGroup);
      // 하루 두 번째 서킷 — 오늘 앞서 쓴 부위를 세게 쓰는 동작은 예비로도 넣지 않는다(그 자리는 건너뛴다)
      if (rest.size && !softRest && heavy.some((muscle) => rest.has(muscle))) return false;
      // 오늘 부위가 있는 날의 다른 자리 — 오늘 부위 · 다음 운동 날 부위를 세게(기여 0.5 이상) 쓰지 않는 동작부터
      if (!strict || (areas.length === 0 && rest.size === 0)) return true;
      return !heavy.some((muscle) => leadMuscles.has(muscle) || avoid.has(muscle));
    };
    const candidates = ordered.map((id): Picked => (id.startsWith(CARDIO_PREFIX) ? { slot, cardio: circuitCardioById(id)! } : { slot, exercise: pool.get(id)! }));
    const found = candidates.find((pick) => fits(pick, true)) ?? candidates.find((pick) => fits(pick, false));
    if (!found) continue;
    const choice: Picked = role ? { ...found, role } : found;
    picked.push(choice);
    used.add(pickedId(choice));
    const primary = choice.exercise ? primaryOf(choice.exercise) : undefined;
    if (primary) usedPrimary.set(primary, (usedPrimary.get(primary) ?? 0) + 1);
  }
  return areas.length ? spreadLeads(picked) : picked;
}

/**
 * 하고 쉬기 사다리 — 위로 갈수록 운동이 길고 쉬기가 짧다. 맨 위 20초/10초는 짧고 센 것(처음부터 세게)이라 초보에게는 없다.
 */
const INTERVAL_LADDER: readonly (readonly [number, number])[] = [[30, 30], [35, 25], [40, 20], [45, 15], [20, 10]];

/**
 * 하고 쉬기의 운동 · 쉬기 초 — 20초/10초는 고급 이상만(강도 단계 +2부터 중급도), 초보는 30초/30초에서 시작하고
 * 20초/10초는 받지 않는다. 강도 단계(step)가 오르면 운동이 길어지고 쉬기가 짧아진다(빡세게는 한 칸 더).
 */
export function intervalTiming(level: TrainingLevel, weekIndex = 0, step = 0, hard = false): { workSeconds: number; restSeconds: number } {
  const base = level === 'advanced' || level === 'expert' ? 4 : level === 'beginner' && weekIndex < 2 ? 0 : 2;
  const top = level === 'beginner' ? 3 : 4;
  const at = clamp(base + Math.trunc(step) + (hard ? 1 : 0), 0, top);
  const [workSeconds, restSeconds] = INTERVAL_LADDER[at]!;
  return { workSeconds, restSeconds };
}

/** 이 단계 · 이 주에 할 수 있는 방식으로 고친다. */
export function allowedFormat(level: TrainingLevel, weekIndex: number, format: CircuitFormat, shape: CircuitShape = 'rounds'): { format: CircuitFormat; shape: CircuitShape } {
  if (level === 'beginner') {
    // 초보에게 빨리 끝내기 · 사다리 · 긴 목록은 주지 않는다 — 속도를 스스로 정하면 자세가 먼저 무너진다
    const early = weekIndex < 2;
    if (format === 'forTime') return { format: early ? 'emom' : 'amrap', shape: 'rounds' };
    if (format === 'amrap' && early) return { format: 'emom', shape: 'rounds' };
    return { format, shape: 'rounds' };
  }
  if (shape === 'ladder' && format !== 'amrap') return { format: 'amrap', shape };
  if (shape === 'chipper' && format !== 'forTime') return { format: 'forTime', shape };
  if ((format === 'emom' || format === 'intervals') && shape !== 'rounds') return { format, shape: 'rounds' };
  return { format, shape };
}

/**
 * 이 단계 · 이 주에 돌리는 방식 목록 — 한 주 안에서 돌고, 주마다 시작 자리가 바뀐다. 강도 단계 +2부터(중급 이상)는
 * 짧고 센 하고 쉬기(20초/10초)가 한 번 더 들어간다.
 */
export function circuitFormatsFor(level: TrainingLevel, weekIndex = 0, step = 0): { format: CircuitFormat; shape: CircuitShape }[] {
  if (level === 'beginner') {
    return weekIndex < 2
      ? [{ format: 'emom', shape: 'rounds' }, { format: 'intervals', shape: 'rounds' }]
      : [{ format: 'emom', shape: 'rounds' }, { format: 'amrap', shape: 'rounds' }, { format: 'intervals', shape: 'rounds' }];
  }
  const list: { format: CircuitFormat; shape: CircuitShape }[] = [
    { format: 'amrap', shape: 'rounds' },
    { format: 'emom', shape: 'rounds' },
    { format: 'forTime', shape: 'rounds' },
    { format: 'intervals', shape: 'rounds' },
    { format: 'amrap', shape: 'ladder' },
    { format: 'forTime', shape: 'chipper' },
  ];
  if (step >= 2) list.splice(2, 0, { format: 'intervals', shape: 'rounds' });
  return list;
}

/* ── 방식 고르기 ─────────────────────────────────
   "이거 20분 동안 계속될 때까지 횟수 하는 거지? 기록 측정도 있으면 좋을 것 같긴 해. 최대한 빨리 끝내려는 것도 방법이고."
   방식은 날마다 돌지만 카드에서 직접 고를 수 있다. 줄마다 오늘 숫자로 한 줄(무엇을 하고 무엇이 남는지). 단계 규칙이 막는
   방식(초보의 빨리 끝내기 · 처음 2주의 시간 안에 최대한)도 흐린 줄로 보여 준다 — 있는 줄은 알게. 규칙 자체는 그대로다. */

export interface CircuitFormatOption {
  format: CircuitFormat;
  shape: CircuitShape;
  /** 줄 이름 — "하고 쉬기" · "시간 안에 최대한" · "빨리 끝내기" · "1분마다" · "한 바퀴마다 늘리기" · "긴 목록 한 번에" */
  name: string;
  /** 오늘 고를 수 있는가 — 단계 규칙(allowedFormat)이 막으면 false */
  allowed: boolean;
  /** 막은 까닭 한 줄 */
  why?: string;
  /** 기록(바퀴 수 · 걸린 시간)이 남는 방식인가 */
  record: boolean;
}

/** 초보가 못 고르는 방식의 까닭 */
export const FORMAT_LOCKED_KO = {
  forTime: '빨리 하려다 자세가 무너지기 쉬워 중급부터 합니다',
  amrapEarly: '처음 2주는 정한 개수로 익히고 3주째부터 합니다',
} as const;

/**
 * 방식 고르기의 줄 — 하고 쉬기 · 시간 안에 최대한 · 빨리 끝내기 · 1분마다(중급부터 한 바퀴마다 늘리기 · 긴 목록 한 번에).
 * 초보는 빨리 끝내기가, 처음 2주에는 시간 안에 최대한도 흐린 줄(까닭 한 줄)이다 — allowedFormat과 같은 규칙.
 */
export function circuitFormatOptions(level: TrainingLevel, weekIndex = 0): CircuitFormatOption[] {
  const beginner = level === 'beginner';
  const early = beginner && weekIndex < 2;
  const rows: CircuitFormatOption[] = [
    { format: 'intervals', shape: 'rounds', name: CIRCUIT_FORMAT_NAMES_KO.intervals, allowed: true, record: false },
    { format: 'amrap', shape: 'rounds', name: CIRCUIT_FORMAT_NAMES_KO.amrap, allowed: !early, ...(early ? { why: FORMAT_LOCKED_KO.amrapEarly } : {}), record: true },
    { format: 'forTime', shape: 'rounds', name: CIRCUIT_FORMAT_NAMES_KO.forTime, allowed: !beginner, ...(beginner ? { why: FORMAT_LOCKED_KO.forTime } : {}), record: true },
    { format: 'emom', shape: 'rounds', name: CIRCUIT_FORMAT_NAMES_KO.emom, allowed: true, record: false },
  ];
  if (!beginner) {
    rows.push({ format: 'amrap', shape: 'ladder', name: CIRCUIT_SHAPE_NAMES_KO.ladder, allowed: true, record: true });
    rows.push({ format: 'forTime', shape: 'chipper', name: CIRCUIT_SHAPE_NAMES_KO.chipper, allowed: true, record: true });
  }
  return rows;
}

/**
 * 방식 줄의 한 줄 — 오늘 짠 본 운동의 숫자로, 무엇을 하고 무엇이 남는지. "15분 동안 바퀴를 최대한 많이 · 몇 바퀴 했는지
 * 남깁니다" · "3바퀴를 최대한 빨리 · 걸린 시간을 남깁니다 · 제한 18분" · "20초 안에 정한 개수 · 남는 시간은 쉬기 · 20분".
 */
export function circuitFormatLine(main: Pick<CircuitMain, 'format' | 'shape' | 'minutes' | 'rounds' | 'workSeconds' | 'restSeconds' | 'ladderStep' | 'movements'>): string {
  if (main.shape === 'ladder') return `한 바퀴마다 ${main.ladderStep ?? 2}개씩 늘리기 · ${main.minutes}분 · 몇 바퀴까지 갔는지 남깁니다`;
  if (main.shape === 'chipper') return `긴 목록을 한 번에 · 걸린 시간을 남깁니다 · 제한 ${main.minutes}분`;
  switch (main.format) {
    case 'amrap':
      return `${main.minutes}분 동안 바퀴를 최대한 많이 · 몇 바퀴 했는지 남깁니다`;
    case 'forTime':
      return `${main.rounds ?? 3}바퀴를 최대한 빨리 · 걸린 시간을 남깁니다 · 제한 ${main.minutes}분`;
    case 'emom':
      return `매 분 시작에 정한 개수 · 남는 시간은 쉬기 · ${main.minutes}분`;
    case 'intervals':
      return main.movements.some((item) => item.scales.base.within)
        ? `${main.workSeconds ?? 30}초 안에 정한 개수 · 남는 시간은 쉬기 · ${main.minutes}분`
        : `${main.workSeconds ?? 30}초 하고 ${main.restSeconds ?? 30}초 쉬기 · ${main.minutes}분`;
  }
}

/** 기본 서킷 날 방식 고르기의 한 줄 — 다른 방식을 고르면 오늘은 견주지 않는다 */
export function benchmarkPickNote(name: string): string {
  return `오늘은 ${name}입니다. 다른 방식을 고르면 오늘은 지난번과 견주지 않습니다.`;
}

/* ── 이름 붙은 기본 서킷 ───────────────────────────── */

interface BenchmarkSpec { format: CircuitFormat; shape: CircuitShape; minutes: number; rounds?: number }

const BENCHMARKS: Readonly<Record<'beginner' | 'intermediate' | 'advanced', Readonly<Record<1 | 2 | 3, BenchmarkSpec>>>> = {
  beginner: {
    1: { format: 'emom', shape: 'rounds', minutes: 9 },
    2: { format: 'intervals', shape: 'rounds', minutes: 10 },
    3: { format: 'amrap', shape: 'rounds', minutes: 10 },
  },
  intermediate: {
    1: { format: 'amrap', shape: 'rounds', minutes: 12 },
    2: { format: 'emom', shape: 'rounds', minutes: 12 },
    3: { format: 'forTime', shape: 'rounds', minutes: 15, rounds: 3 },
  },
  advanced: {
    1: { format: 'amrap', shape: 'rounds', minutes: 15 },
    2: { format: 'emom', shape: 'rounds', minutes: 16 },
    3: { format: 'forTime', shape: 'rounds', minutes: 18, rounds: 4 },
  },
};

function benchmarkSpec(level: TrainingLevel, number: 1 | 2 | 3): BenchmarkSpec {
  const tier = level === 'beginner' ? 'beginner' : level === 'intermediate' ? 'intermediate' : 'advanced';
  return BENCHMARKS[tier][number];
}

export function benchmarkName(number: number): string {
  return `기본 서킷 ${number}`;
}

/** 이번 주의 기본 서킷 — 4주마다 1 · 2 · 3이 돌아오고, 넷째 주는 쉰다. */
export function benchmarkForWeek(weekIndex: number): 1 | 2 | 3 | null {
  const at = ((Math.trunc(weekIndex) % 4) + 4) % 4;
  return at === 3 ? null : ((at + 1) as 1 | 2 | 3);
}

/* ── 만들기 ─────────────────────────────────────── */

function formatTitle(main: { format: CircuitFormat; shape: CircuitShape; minutes: number; rounds?: number }): string {
  if (main.shape === 'ladder') return `${CIRCUIT_SHAPE_NAMES_KO.ladder} ${main.minutes}분`;
  if (main.shape === 'chipper') return `${CIRCUIT_SHAPE_NAMES_KO.chipper} · 제한 ${main.minutes}분`;
  if (main.format === 'forTime') return `${CIRCUIT_FORMAT_NAMES_KO.forTime} ${main.rounds ?? 3}바퀴 · 제한 ${main.minutes}분`;
  return `${CIRCUIT_FORMAT_NAMES_KO[main.format]} ${main.minutes}분`;
}

function formatHow(main: CircuitMain): string {
  switch (main.format) {
    case 'amrap':
      return main.shape === 'ladder'
        ? `한 바퀴마다 횟수가 ${main.ladderStep ?? 2}회씩 늘어납니다. ${main.minutes}분 동안 어디까지 가는지 봅니다.`
        : `${main.minutes}분 동안 아래 동작을 차례로 돕니다. 한 바퀴를 마칠 때마다 "+1 바퀴"를 누르세요.`;
    case 'emom':
      return '1분마다 새 동작을 시작합니다. 정해진 횟수를 하고 남는 시간에 쉽니다. 화면이 알아서 넘어갑니다.';
    case 'forTime':
      return main.shape === 'chipper'
        ? `긴 목록을 위에서부터 한 번에 끝냅니다. 중간에 쉬어도 되고, ${main.minutes}분이 지나면 멈춥니다.`
        : `아래 동작을 ${main.rounds ?? 3}바퀴, 될 수 있는 대로 빨리 끝냅니다. ${main.minutes}분이 지나면 멈춥니다.`;
    case 'intervals':
      // 개수로 하는 동작이 있으면 — 구간 안에 정한 개수를 하고, 일찍 끝내면 남은 시간도 쉰다
      return main.movements.some((item) => item.scales.base.within)
        ? `${main.workSeconds}초 안에 정한 개수를 하고 ${main.restSeconds}초 쉽니다. 일찍 끝내면 남은 시간도 쉽니다. 화면이 알아서 넘어갑니다.`
        : `${main.workSeconds}초 운동 · ${main.restSeconds}초 쉬기를 번갈아 합니다. 화면이 알아서 넘어갑니다.`;
  }
}

/** 한 바퀴에 걸리는 초 — 빨리 끝내기 바퀴 수를 제한 시간 안에 맞출 때 */
function roundSeconds(movements: readonly CircuitMovement[]): number {
  return movements.reduce((sum, item) => {
    const move = item.scales.base;
    const cardio = move.cardio ? circuitCardioById(move.cardio) : undefined;
    const per = cardio ? cardio.secondsPer : move.unit === 'seconds' ? 1 : item.slot === 'engine' ? 4 : 3;
    const sides = move.note?.includes('한쪽씩') ? 2 : 1;
    return sum + move.amount * per * sides + 10;
  }, 0);
}

function signatureOf(session: Pick<CircuitSession, 'benchmark'> & { main: CircuitMain }): string {
  const main = session.main;
  const moves = main.movements.map((item) => `${item.scales.base.exerciseId}:${item.scales.base.amount}`).join('|');
  return [session.benchmark ? `b${session.benchmark}` : 'd', main.format, main.shape, main.minutes, main.rounds ?? '', main.workSeconds ?? '', moves].join('/');
}

/**
 * 몸통 마무리 — 시간이 4분 넘게 남으면(8분이면 6분). 바닥에서 하는 몸통 동작 둘을 번갈아. 버티는 동작(플랭크)은
 * "40초 동안", 데드버그 · 크런치처럼 세는 동작은 그 구간 안 개수("14개 · 40초 안에"). factor는 강도 단계 · 빡세게 배수.
 */
function coreExtra(input: CircuitInput, pool: Pool, avoid: ReadonlySet<string>, minutes: number, factor = 1): CircuitExtra | null {
  const ids = ['plank', 'dead-bug', 'side-plank', 'bird-dog', 'reverse-crunch', 'crunch']
    .filter((id) => pool.ok(id) && !avoid.has(id))
    .slice(0, 2);
  if (ids.length < 2) return null;
  const timing = input.level === 'beginner' ? { workSeconds: 30, restSeconds: 30 } : { workSeconds: 40, restSeconds: 20 };
  const cycle = timing.workSeconds + timing.restSeconds;
  return {
    kind: 'core',
    title: '몸통 마무리',
    minutes,
    rounds: Math.max(1, Math.round((minutes * 60) / (cycle * ids.length))),
    ...timing,
    moves: ids.map((id) => blockMove(pool.get(id)!, timing.workSeconds, input.level, factor, 'core')),
  };
}

/* ── 근력 파트 ─────────────────────────────────── */

/**
 * 자리마다 쓸 수 있는 근력 동작 — 앞에 있을수록 먼저. 초보는 따로(무릎 · 벽 푸시업, 기계, 엉덩이 들기부터).
 * 바벨 · 스미스는 넣지 않는다(서킷 수업에서 랙을 차지하지 않는다). 덤벨 푸시 프레스 · 케틀벨 데드리프트는 종목
 * 목록에 없어 가장 가까운 스탠딩 덤벨 숄더프레스 · 덤벨 루마니안 데드리프트로 한다.
 */
const STRENGTH_MOVES: Readonly<Record<StrengthPattern, { all: readonly string[]; beginner: readonly string[] }>> = {
  squat: {
    all: ['goblet-squat', 'dumbbell-sumo-squat', 'leg-press', 'bodyweight-squat'],
    beginner: ['goblet-squat', 'leg-press', 'dumbbell-sumo-squat', 'bodyweight-squat'],
  },
  hinge: {
    // 케틀벨 데드리프트 — 케틀벨이 있는 곳의 쉬운 힌지(천천히 든다, 초보도)
    all: ['dumbbell-romanian-deadlift', 'kettlebell-deadlift', 'dumbbell-hip-thrust', 'machine-hip-thrust', 'cable-pull-through', 'back-extension', 'glute-bridge'],
    beginner: ['dumbbell-hip-thrust', 'kettlebell-deadlift', 'machine-hip-thrust', 'glute-bridge', 'cable-pull-through'],
  },
  lunge: {
    all: ['dumbbell-reverse-lunge', 'step-up', 'bulgarian-split-squat', 'bodyweight-reverse-lunge'],
    beginner: ['bodyweight-reverse-lunge', 'step-up', 'dumbbell-reverse-lunge'],
  },
  push: {
    all: ['dumbbell-bench-press', 'push-up', 'dumbbell-floor-press', 'machine-chest-press', 'knee-push-up'],
    beginner: ['incline-push-up', 'knee-push-up', 'machine-chest-press', 'dumbbell-floor-press'],
  },
  press: {
    all: ['standing-dumbbell-press', 'seated-dumbbell-press', 'machine-shoulder-press', 'dumbbell-push-press'],
    beginner: ['seated-dumbbell-press', 'machine-shoulder-press'],
  },
  pull: {
    all: ['one-arm-dumbbell-row', 'inverted-row', 'lat-pulldown', 'seated-cable-row', 'trx-row', 'band-row'],
    beginner: ['lat-pulldown', 'seated-cable-row', 'one-arm-dumbbell-row', 'trx-row', 'band-row'],
  },
};

const LOWER_PATTERNS: readonly StrengthPattern[] = ['squat', 'hinge', 'lunge'];
const UPPER_PATTERNS: readonly StrengthPattern[] = ['push', 'press', 'pull'];

/**
 * 근력 파트 차례 — 하체 하나 + 상체 하나(초보 60분은 상체 둘). 한 주 안에서 돌아 세 번이면
 * 무릎 굽히기 · 엉덩이 접기 · 한 발씩, 밀기 · 위로 밀기 · 당기기를 다 한 번씩 한다.
 */
const STRENGTH_TURNS: readonly (readonly StrengthPattern[])[] = [
  ['squat', 'push', 'pull'],
  ['hinge', 'press', 'pull'],
  ['lunge', 'pull', 'push'],
];

/** 근력 파트의 관절 부하 상한 — 숨차지 않은 채 쉬면서 하는 세트라 시계 운동보다 조금 높다 */
const STRENGTH_CEILING: Readonly<Record<TrainingLevel, number>> = { beginner: 0.6, intermediate: 0.75, advanced: 0.8, expert: 0.8 };

/** 단계마다 횟수 범위 · 남길 여유 · 세트 수 — 초보 3×8~10, 중급 4×6~8, 고급 5×5~6 */
const STRENGTH_DOSE: Readonly<Record<Tier, { repRange: { min: number; max: number }; targetRir: number; sets: number }>> = {
  beginner: { repRange: { min: 8, max: 10 }, targetRir: 3, sets: 3 },
  intermediate: { repRange: { min: 6, max: 8 }, targetRir: 2, sets: 4 },
  advanced: { repRange: { min: 5, max: 6 }, targetRir: 2, sets: 5 },
};

/** 세트 사이 쉬기 — 두 동작을 번갈아 하므로 같은 동작은 3분쯤 쉬고 다시 든다 */
export const STRENGTH_REST_SECONDS = 60;

/** 근력 파트 길이(분) — 45분 · 60분 · 75분 */
type StrengthLayout = 'mid' | 'long' | 'xlong';
const STRENGTH_WINDOW: Readonly<Record<StrengthLayout, readonly [number, number]>> = { mid: [12, 15], long: [15, 20], xlong: [16, 20] };

/**
 * 근력 파트 동작이 서는 자리 — 덤벨 · 맨몸 · 밴드는 한 구역(덤벨 + 벤치 + 매트)이고, 기계 · 케이블은 그 기계다.
 * 같은 자리 둘을 번갈아 하면 세트 사이에 걷지 않는다.
 */
function stationOf(id: string, zone: CircuitZone | null): string {
  if (zone && inCircuitZone(id, zone)) return 'zone';
  return (EXERCISE_REQUIREMENTS[id] ?? [id])[0] ?? id;
}

/**
 * 근력 파트를 한 자리로 — 헬스장(한자리)이면 두 동작이 같은 자리(덤벨 + 벤치, 또는 같은 기계)가 되게 뒤 동작을, 안 되면
 * 앞 동작을 같은 자리(같은 동작 자리 · 맞는 갈래)의 다른 동작으로 바꾼다. 바꿀 것이 없으면 그대로.
 */
function pairStations(picks: StrengthPick[], tier: Tier, pool: Pool, zone: CircuitZone | null, avoid: ReadonlySet<string>): StrengthPick[] {
  if (!zone || picks.length < 2) return picks;
  const station = (id: string) => stationOf(id, zone);
  const used = (out: StrengthPick[], skip: number) => new Set(out.filter((_, at) => at !== skip).map((pick) => pick.id));
  const alternatives = (pick: StrengthPick, out: StrengthPick[], at: number): string[] => {
    const taken = used(out, at);
    const families = new Set(out.filter((_, other) => other !== at).map((other) => familyOf(other.id)));
    const lists = [STRENGTH_MOVES[pick.pattern], ...Object.values(AREA_STRENGTH).flatMap((spec) =>
      spec.patterns.includes(pick.pattern) ? [spec.first, spec.second] : [])];
    const ids = lists.flatMap((list) => (tier === 'beginner' ? list.beginner : list.all));
    // 갈래가 겹치지 않게 — 원래 다른 각도 · 다른 동작이었으면 바꾼 것도 다른 각도 · 다른 동작(로우 + 위에서 당기기를 지킨다)
    const mixed = !families.has(familyOf(pick.id));
    const fresh = [...new Set(ids)].filter((id) => id !== pick.id && pool.ok(id) && !taken.has(id) &&
      (mixed ? !families.has(familyOf(id)) : !SAME_MOVE_FAMILIES.has(familyOf(id))) && patternOk(id, pick.pattern));
    return [...fresh.filter((id) => !avoid.has(id)), ...fresh.filter((id) => avoid.has(id))];
  };
  // 한 자리로 모은다 — 앞 동작 자리 → 한 구역(덤벨 + 벤치 + 매트) → 둘째 동작 자리 차례로 해 보고, 다 모이는 첫 자리로
  const gather = (target: string): StrengthPick[] | null => {
    const out = picks.map((pick) => ({ ...pick }));
    for (let at = 0; at < out.length; at += 1) {
      if (station(out[at]!.id) === target) continue;
      const id = alternatives(out[at]!, out, at).find((other) => station(other) === target);
      if (!id) return null;
      out[at] = { ...out[at]!, id };
    }
    return out;
  };
  if (picks.every((pick) => station(pick.id) === station(picks[0]!.id))) return picks;
  for (const target of [...new Set([station(picks[0]!.id), 'zone', station(picks[1]!.id)])]) {
    const out = gather(target);
    if (out) return out;
  }
  return picks;
}

/** 이 동작이 그 자리(무릎 굽히기 · 밀기 …)에 맞는가 — 자리 목록 어디에든 그 자리로 있으면 */
function patternOk(id: string, pattern: StrengthPattern): boolean {
  if (STRENGTH_MOVES[pattern].all.includes(id) || STRENGTH_MOVES[pattern].beginner.includes(id)) return true;
  return Object.values(AREA_STRENGTH).some((spec) =>
    (spec.patterns[0] === pattern && (spec.first.all.includes(id) || spec.first.beginner.includes(id))) ||
    (spec.patterns[1] === pattern && (spec.second.all.includes(id) || spec.second.beginner.includes(id))));
}

/** 한 세트에 드는 초(어림) — 한 번에 3초, 자리 잡기 15초. 한쪽씩이면 두 배 */
function liftSetSeconds(lift: Pick<CircuitLift, 'repRange' | 'note'>): number {
  const sides = lift.note?.includes('한쪽씩') ? 2 : 1;
  return lift.repRange.max * 3 * sides + 15;
}

interface StrengthPick {
  id: string;
  pattern: StrengthPattern;
}

/** 한 주 차례(strengthTurn · seed)대로 — 그 자리에 쓸 것이 없으면 같은 갈래(하체 · 상체)의 다른 자리에서 */
function turnLifts(input: CircuitInput, tier: Tier, pool: Pool, want: number, avoid: ReadonlySet<string>): StrengthPick[] {
  const turn = Math.abs(Math.trunc(input.strengthTurn ?? input.seed ?? 0)) % STRENGTH_TURNS.length;
  const picks: StrengthPick[] = [];
  const usedIds = new Set<string>();
  const usedPatterns = new Set<StrengthPattern>();
  for (const pattern of STRENGTH_TURNS[turn]!.slice(0, want)) {
    const region = LOWER_PATTERNS.includes(pattern) ? LOWER_PATTERNS : UPPER_PATTERNS;
    const tries = [pattern, ...region.filter((other) => other !== pattern)].filter((other) => !usedPatterns.has(other));
    for (const at of tries) {
      const list = (tier === 'beginner' ? STRENGTH_MOVES[at].beginner : STRENGTH_MOVES[at].all).filter((id) => pool.ok(id) && !usedIds.has(id));
      const id = list.find((candidate) => !avoid.has(candidate)) ?? list[0];
      if (!id) continue;
      picks.push({ id, pattern: at });
      usedIds.add(id);
      usedPatterns.add(at);
      break;
    }
  }
  return picks;
}

type StrengthList = { readonly all: readonly string[]; readonly beginner: readonly string[] };

/**
 * 오늘 근력 운동 대신일 때 근력 파트 — 갈래마다 첫 동작(first)과 둘째 동작(second: 다른 각도 · 다른 동작). 앞에 있을수록
 * 먼저, 초보는 따로(기계 · 벽 · 무릎 푸시업부터). 바벨 · 스미스는 넣지 않는다(서킷 수업에서 랙을 차지하지 않는다).
 *   · 가슴: 덤벨 벤치 · 머신 체스트 프레스 · 덤벨 플로어 프레스 · 푸시업(단계 · 기구에 따라) + 기울인 프레스 · 푸시업
 *   · 등: 로우 + 위에서 당기기   · 어깨: 덤벨 · 기계 프레스   · 허벅지 앞: 스쿼트 + 런지   · 엉덩이 · 허벅지 뒤: 접기 + 들기
 */
const AREA_STRENGTH: Readonly<Record<CircuitArea, { patterns: readonly [StrengthPattern, StrengthPattern]; first: StrengthList; second: StrengthList }>> = {
  chest: {
    patterns: ['push', 'push'],
    first: {
      all: ['dumbbell-bench-press', 'machine-chest-press', 'dumbbell-floor-press', 'push-up', 'knee-push-up', 'incline-push-up'],
      beginner: ['machine-chest-press', 'dumbbell-bench-press', 'dumbbell-floor-press', 'incline-push-up', 'knee-push-up'],
    },
    second: {
      all: ['incline-dumbbell-press', 'machine-incline-chest-press', 'push-up', 'trx-chest-press', 'machine-chest-press', 'dumbbell-floor-press', 'knee-push-up', 'incline-push-up'],
      beginner: ['machine-incline-chest-press', 'incline-push-up', 'knee-push-up', 'trx-chest-press', 'dumbbell-floor-press'],
    },
  },
  back: {
    patterns: ['pull', 'pull'],
    first: {
      all: ['one-arm-dumbbell-row', 'seated-cable-row', 'chest-supported-row', 'machine-high-row', 'dumbbell-bent-over-row', 'inverted-row', 'trx-row', 'band-row'],
      beginner: ['seated-cable-row', 'chest-supported-row', 'machine-high-row', 'one-arm-dumbbell-row', 'trx-row', 'band-row'],
    },
    second: {
      all: ['lat-pulldown', 'neutral-grip-pulldown', 'assisted-pull-up', 'inverted-row', 'trx-row', 'pull-up', 'band-row'],
      beginner: ['lat-pulldown', 'neutral-grip-pulldown', 'assisted-pull-up', 'trx-row', 'band-row'],
    },
  },
  shoulders: {
    patterns: ['press', 'press'],
    first: {
      all: ['seated-dumbbell-press', 'machine-shoulder-press', 'standing-dumbbell-press', 'arnold-press'],
      beginner: ['machine-shoulder-press', 'seated-dumbbell-press'],
    },
    second: {
      all: ['machine-shoulder-press', 'arnold-press', 'standing-dumbbell-press', 'pike-push-up', 'seated-dumbbell-press'],
      beginner: ['seated-dumbbell-press', 'machine-shoulder-press'],
    },
  },
  quads: { patterns: ['squat', 'lunge'], first: STRENGTH_MOVES.squat, second: STRENGTH_MOVES.lunge },
  hinge: {
    patterns: ['hinge', 'hinge'],
    first: {
      all: ['dumbbell-romanian-deadlift', 'kettlebell-deadlift', 'cable-pull-through', 'back-extension', 'dumbbell-hip-thrust', 'machine-hip-thrust', 'glute-bridge'],
      beginner: ['cable-pull-through', 'kettlebell-deadlift', 'dumbbell-hip-thrust', 'machine-hip-thrust', 'glute-bridge'],
    },
    second: {
      all: ['dumbbell-hip-thrust', 'machine-hip-thrust', 'glute-bridge', 'cable-pull-through', 'back-extension'],
      beginner: ['dumbbell-hip-thrust', 'machine-hip-thrust', 'glute-bridge', 'cable-pull-through'],
    },
  },
};

/**
 * 근력 동작의 각도 · 동작 묶음 — 한 부위만 하는 날 둘째 동작은 첫째와 다른 묶음부터(평평한 프레스 + 기울인 프레스,
 * 프레스 + 푸시업, 로우 + 위에서 당기기). 없는 동작은 그 자체가 한 묶음이다.
 */
const STRENGTH_FAMILY: Readonly<Record<string, string>> = {
  'dumbbell-bench-press': 'flat', 'machine-chest-press': 'flat', 'dumbbell-floor-press': 'flat',
  'incline-dumbbell-press': 'incline', 'machine-incline-chest-press': 'incline',
  'push-up': 'pushup', 'knee-push-up': 'pushup', 'incline-push-up': 'pushup', 'trx-chest-press': 'pushup',
  'one-arm-dumbbell-row': 'row', 'seated-cable-row': 'row', 'chest-supported-row': 'row', 'machine-high-row': 'row',
  'dumbbell-bent-over-row': 'row', 'inverted-row': 'row', 'trx-row': 'row', 'band-row': 'row',
  'lat-pulldown': 'vertical', 'neutral-grip-pulldown': 'vertical', 'assisted-pull-up': 'vertical', 'pull-up': 'vertical',
  'seated-dumbbell-press': 'dbpress', 'standing-dumbbell-press': 'dbpress', 'dumbbell-push-press': 'dbpress',
  'dumbbell-romanian-deadlift': 'hipHinge', 'kettlebell-deadlift': 'hipHinge', 'cable-pull-through': 'hipHinge', 'back-extension': 'hipHinge',
  'dumbbell-hip-thrust': 'bridge', 'machine-hip-thrust': 'bridge', 'glute-bridge': 'bridge',
};

/** 같은 동작을 무게 · 높이만 바꾼 묶음 — 다른 것이 없어도 둘째 동작으로 고르지 않는다(푸시업 + 무릎 푸시업) */
const SAME_MOVE_FAMILIES = new Set(['pushup', 'dbpress', 'bridge']);

function familyOf(id: string): string {
  return STRENGTH_FAMILY[id] ?? id;
}

/** 한 부위만 하는 날 · 그 부위 동작이 모자랄 때 채우는 자리 — 오늘 부위와 맞서지 않는 곳부터 */
const AREA_COMPLEMENT: Readonly<Record<CircuitArea, readonly StrengthPattern[]>> = {
  chest: ['pull', 'squat', 'hinge', 'lunge'],
  shoulders: ['pull', 'squat', 'hinge', 'lunge'],
  back: ['push', 'squat', 'lunge', 'hinge'],
  quads: ['hinge', 'pull', 'push'],
  hinge: ['squat', 'pull', 'push'],
};

/**
 * 오늘 부위로 근력 파트 동작을 고른다 — 두 곳을 하는 날(상체 날의 가슴 · 등)은 갈래마다 하나, 한 곳만 하는 날(가슴 날)은
 * 그 부위를 다른 각도 · 다른 동작으로 둘. 초보 60분은 하나 더(두 곳이면 첫째 갈래 둘째 동작, 한 곳이면 맞서지 않는 곳).
 * 기구 · 아픈 곳 · 단계로 그 부위 동작이 없으면 맞서지 않는 다른 자리로 채운다. 본 운동에 이미 있는 동작(avoid)은
 * 다른 것이 있으면 피한다.
 */
function focusLifts(tier: Tier, pool: Pool, areas: readonly CircuitArea[], want: number, avoid: ReadonlySet<string>): StrengthPick[] {
  const picks: (StrengthPick & { area?: CircuitArea })[] = [];
  const listOf = (list: StrengthList, pattern: StrengthPattern): StrengthPick[] =>
    (tier === 'beginner' ? list.beginner : list.all)
      .filter((id) => pool.ok(id) && !picks.some((pick) => pick.id === id))
      .map((id) => ({ id, pattern }));
  // 본 운동에 있는 동작은 피하되, 피해서 고른 것이 같은 동작의 쉬운 판이면(푸시업 대신 무릎 푸시업) 겹쳐도 원래 것 —
  // 근력 파트는 그 부위를 제대로 하는 자리다
  const take = (list: readonly StrengthPick[]): StrengthPick | undefined => {
    for (const [at, pick] of list.entries()) {
      if (avoid.has(pick.id)) continue;
      const harder = list.slice(0, at).find((other) => EASIER[other.id]?.includes(pick.id));
      return harder ?? pick;
    }
    return list[0];
  };
  const addArea = (area: CircuitArea): void => {
    const spec = AREA_STRENGTH[area];
    const mine = picks.filter((pick) => pick.area === area).map((pick) => pick.id);
    const ordered = mine.length === 0
      ? [...listOf(spec.first, spec.patterns[0]), ...listOf(spec.second, spec.patterns[1])]
      : [...listOf(spec.second, spec.patterns[1]), ...listOf(spec.first, spec.patterns[0])];
    const fresh = ordered.filter((pick, at) => ordered.findIndex((other) => other.id === pick.id) === at);
    // 같은 부위 둘째 동작은 다른 각도 · 다른 동작부터, 없으면 같은 묶음이라도(같은 동작을 무게만 바꾼 것은 빼고)
    const other = fresh.filter((pick) => mine.every((id) => familyOf(id) !== familyOf(pick.id)));
    const allowed = fresh.filter((pick) => mine.every((id) => !(familyOf(id) === familyOf(pick.id) && SAME_MOVE_FAMILIES.has(familyOf(id)))));
    const pick = take(other) ?? take(allowed);
    if (pick) picks.push({ ...pick, area });
  };
  const plan = areas.length >= 2 ? [areas[0]!, areas[1]!, areas[0]!] : [areas[0]!, areas[0]!];
  for (const area of plan) {
    if (picks.length >= want) break;
    addArea(area);
  }
  for (const pattern of AREA_COMPLEMENT[areas[0]!]) {
    if (picks.length >= want) break;
    if (picks.some((pick) => pick.pattern === pattern)) continue;
    const pick = take(listOf(STRENGTH_MOVES[pattern], pattern));
    if (pick) picks.push(pick);
  }
  return picks.map(({ id, pattern }) => ({ id, pattern }));
}

/**
 * 근력 파트를 짠다. 오늘 근력 운동 대신이면(오늘 부위가 있으면) 그 부위로(focusLifts), 아니면 자리 차례(strengthTurn ·
 * seed)대로(turnLifts). 본 운동에 이미 있는 동작(avoid)은 다른 것이 있으면 피한다. 세트 수는 정해진 길이에
 * 들어오게 줄인다(2세트 밑으로는 안 내린다). 쓸 동작이 하나도 없으면 null.
 */
function planStrength(input: CircuitInput, pool: Pool, layout: StrengthLayout, avoid: ReadonlySet<string>, zone: CircuitZone | null = null): CircuitStrength | null {
  const tier = tierOf(input.level);
  const dose = STRENGTH_DOSE[tier];
  // 75분은 세 동작(한자리에서 번갈아), 60분 초보도 세 동작
  const want = layout === 'xlong' || (layout === 'long' && tier === 'beginner') ? 3 : 2;
  const areas = circuitFocusAreas(input);
  // 오늘 근력 운동 대신이면 오늘 부위로, 서킷 날(계획)이면 한 주 차례대로 — 헬스장이면 같은 자리 둘을 번갈아
  const raw = areas.length ? focusLifts(tier, pool, areas, want, avoid) : turnLifts(input, tier, pool, want, avoid);
  const picks = pairStations(raw, tier, pool, zone, avoid);
  // 강도 단계 +2부터는 한 개 덜 남긴다 — 큰 동작이라 1개 밑으로는 내리지 않는다(실패까지 가지 않는다)
  const rir = clamp(dose.targetRir - ((input.intensityStep ?? 0) >= 2 ? 1 : 0), 1, dose.targetRir);
  const lifts: CircuitLift[] = picks.map(({ id, pattern }) => {
    const exercise = pool.get(id)!;
    return {
      exerciseId: id, name: exercise.name, pattern, sets: dose.sets,
      repRange: { ...dose.repRange }, targetRir: rir,
      note: exercise.unilateral ? '한쪽씩' : undefined,
    };
  });
  if (lifts.length === 0) return null;
  const [low, high] = STRENGTH_WINDOW[layout];
  const perRound = lifts.reduce((sum, lift) => sum + liftSetSeconds(lift) + STRENGTH_REST_SECONDS, 0);
  // 60분은 세트를 하나 더(초보는 동작이 하나 더) — 그래도 길이를 넘으면 줄인다
  let sets = layout !== 'mid' && tier !== 'beginner' ? 5 : dose.sets;
  while (sets > 2 && sets * perRound > high * 60) sets -= 1;
  for (const lift of lifts) lift.sets = sets;
  const order: [number, number][] = [];
  for (let set = 0; set < sets; set += 1) for (let at = 0; at < lifts.length; at += 1) order.push([at, set]);
  const minutes = clamp(Math.ceil((sets * perRound) / 60), low, high);
  return {
    title: '근력 파트',
    minutes,
    lifts,
    restSeconds: STRENGTH_REST_SECONDS,
    order,
    how: `${lifts.length === 2 ? '두' : lifts.length === 3 ? '세' : '한'} 동작을 번갈아 한 세트씩 합니다. 세트 사이 1분 쉽니다. 무게는 지난 기록으로 정합니다.`,
  };
}

/** 시간이 남으면 근력 파트에 세트를 하나씩 더한다(5세트 · 정한 길이까지). 늘어난 분을 돌려준다 */
function growStrength(strength: CircuitStrength, layout: StrengthLayout, spare: number): CircuitStrength {
  const [low, high] = STRENGTH_WINDOW[layout];
  const perRound = strength.lifts.reduce((sum, lift) => sum + liftSetSeconds(lift) + strength.restSeconds, 0);
  let sets = strength.lifts[0]?.sets ?? 0;
  let minutes = strength.minutes;
  while (sets < 5) {
    const next = clamp(Math.ceil(((sets + 1) * perRound) / 60), low, high);
    if (next - strength.minutes > spare || (sets + 1) * perRound > high * 60) break;
    sets += 1;
    minutes = next;
  }
  if (sets === strength.lifts[0]?.sets) return strength;
  const order: [number, number][] = [];
  for (let set = 0; set < sets; set += 1) for (let at = 0; at < strength.lifts.length; at += 1) order.push([at, set]);
  return { ...strength, minutes, order, lifts: strength.lifts.map((lift) => ({ ...lift, sets })) };
}

/* ── 몸 풀기 · 두 번째 블록 ─────────────────────────── */

/** 몸 풀기 첫머리의 유산소 기계(있으면) — 긴 날은 이걸 늘려 몸 풀기 길이를 채운다 */
const OPENER_IDS = new Set(['treadmill-walk', 'bike-easy', 'row-easy', 'stairs-easy']);

/** 긴 날(45 · 60분)의 몸 풀기 — 처음 유산소 기계를 늘려(최대 5분) 정한 길이에 가깝게. 기계가 없으면 그대로 */
function stretchOpener(steps: MobilityStep[], budgetSeconds: number): MobilityStep[] {
  const first = steps[0];
  const used = steps.reduce((sum, step) => sum + step.seconds, 0);
  if (!first || !OPENER_IDS.has(first.id) || used >= budgetSeconds - 30) return steps;
  const seconds = Math.min(300, Math.floor((first.seconds + budgetSeconds - used) / 30) * 30);
  return seconds > first.seconds ? [{ ...first, seconds }, ...steps.slice(1)] : steps;
}

/**
 * 60 · 75분의 두 번째 블록(6~12분) — 등록한 유산소 기계가 있으면 하루씩 번갈아 꾸준한 유산소(대화가 되는 세기),
 * 아니면 두 번째 짧은 서킷(하고 쉬기 — 숨차기 하나 · 하체 맨몸 하나 · 몸통 하나). 초보의 처음 두 주는 기계가
 * 있으면 꾸준한 유산소. 헬스장(한자리)이면 기계가 있는 한 늘 꾸준한 유산소 — 기계까지 한 번 걷고 그 자리에서 끝낸다.
 * 짧은 서킷도 한 구역 안의 동작으로(유산소 기계를 바퀴마다 오가지 않는다).
 */
function secondBlock(input: CircuitInput, pool: Pool, cardio: readonly CircuitCardio[], avoid: ReadonlySet<string>, minutes: number, week: number, zone: CircuitZone | null = null, step = 0): CircuitExtra | null {
  const seed = Math.abs(Math.trunc(input.seed ?? 0));
  const machines = cardio.filter((item) => item.equipmentId && !item.impact);
  const early = input.level === 'beginner' && week < 2;
  if (machines.length > 0 && (seed % 2 === 1 || early || zone)) {
    const item = machines[Math.floor(seed / 2) % machines.length]!;
    return {
      kind: 'cardio', title: '꾸준한 유산소', minutes, rounds: 1, workSeconds: minutes * 60, restSeconds: 0,
      moves: [{
        exerciseId: CARDIO_PREFIX + item.id, name: item.name, amount: minutes, unit: 'minutes', display: `${minutes}분`,
        note: '대화할 수 있는 빠르기로', cardio: item.id,
      }],
    };
  }
  const timing = intervalTiming(input.level, week, Math.min(step, 1));
  const inZone = zone ? zonePool(pool, zone) : pool;
  // 한자리면 유산소 기계 대신 그 자리의 숨차기(맨몸 유산소가 있으면 그것)
  const usable = zone ? cardio.filter((item) => !item.equipmentId) : cardio;
  const fresh = usable.filter((item) => !avoid.has(CARDIO_PREFIX + item.id));
  const list = fresh.length ? fresh : usable;
  const pickCardio = list[seed % Math.max(1, list.length)];
  const engine = ['mountain-climber', 'step-back-burpee', 'bear-crawl', 'jumping-jack'].filter((id) => inZone.ok(id));
  const lower = ['bodyweight-reverse-lunge', 'bodyweight-squat', 'kettlebell-swing', 'glute-bridge', 'step-up'].filter((id) => inZone.ok(id));
  const core = ['dead-bug', 'plank', 'bird-dog', 'reverse-crunch', 'crunch', 'side-plank'].filter((id) => inZone.ok(id));
  const pickOf = (ids: readonly string[]) => ids.find((id) => !avoid.has(id)) ?? ids[0];
  const work = timing.workSeconds;
  // 근력 · 맨몸 동작은 구간 안 개수(강도 단계 · 빡세게 배수까지), 유산소 · 버티는 동작은 시간
  const factor = (1 + STEP_SHARE * step) * (input.mode === 'hard' ? HARD_SHARE : 1);
  const moves: CircuitMove[] = [];
  if (pickCardio) moves.push({ ...cardioMove(pickCardio, work), amount: work, unit: 'seconds', display: `${work}초 동안`, note: undefined });
  for (const [id, slot] of [[pickCardio ? undefined : pickOf(engine), 'engine'], [pickOf(lower), 'squat'], [pickOf(core), 'core']] as const) {
    if (!id) continue;
    moves.push(blockMove(pool.get(id)!, work, input.level, factor, slot));
  }
  if (moves.length < 2) return null;
  const cycle = timing.workSeconds + timing.restSeconds;
  return {
    kind: 'piece', title: '두 번째 짧은 서킷', minutes,
    rounds: Math.max(1, Math.round((minutes * 60) / (cycle * moves.length))),
    ...timing, moves,
  };
}

/** 전력 마무리 동작 — 한자리에서, 기술 · 무거운 동작 없이(케틀벨 스윙 같은 엉덩이 접기도 지친 채로는 넣지 않는다) */
const SPRINT_MOVES = ['step-back-burpee', 'mountain-climber', 'squat-jump', 'jumping-jack', 'bodyweight-squat', 'bear-crawl', 'knee-push-up'];

export const SPRINT_TITLE_KO = '전력 마무리';

/**
 * 빡세게 — 본 운동 바로 뒤 4~6분 전력 마무리(60 · 75분). 짧고 세게(중급부터 20초/10초, 초보는 30초/30초) 두 동작을 번갈아.
 * 뛰는 동작은 넣어도 되는 날만(pool이 거른다). 본 운동에 있던 동작은 다른 것이 있으면 피한다.
 */
function sprintBlock(input: CircuitInput, pool: Pool, avoid: ReadonlySet<string>, minutes: number, factor = 1): CircuitExtra | null {
  const timing = input.level === 'beginner' ? { workSeconds: 30, restSeconds: 30 } : { workSeconds: 20, restSeconds: 10 };
  const usable = SPRINT_MOVES.filter((id) => pool.ok(id));
  const ids = [...usable.filter((id) => !avoid.has(id)), ...usable.filter((id) => avoid.has(id))].slice(0, 2);
  if (ids.length < 2) return null;
  const work = timing.workSeconds;
  const cycle = timing.workSeconds + timing.restSeconds;
  return {
    kind: 'sprint', title: SPRINT_TITLE_KO, minutes,
    rounds: Math.max(1, Math.round((minutes * 60) / (cycle * ids.length))),
    ...timing,
    // 구간 안 개수(빡세게 · 강도 단계 배수까지) — 베어 크롤처럼 시간으로 세는 동작만 "20초 동안"
    moves: ids.map((id) => blockMove(pool.get(id)!, work, input.level, factor, 'engine')),
  };
}

/** 두 번째 블록 길이를 바꾼다 — 하고 쉬기는 바퀴 수, 꾸준한 유산소는 분량도 같이 */
function lengthenExtra(extra: CircuitExtra, minutes: number): CircuitExtra {
  if (extra.kind === 'cardio') {
    return {
      ...extra, minutes, workSeconds: minutes * 60,
      moves: extra.moves.map((move) => ({ ...move, amount: minutes, display: `${minutes}분` })),
    };
  }
  const cycle = extra.workSeconds + extra.restSeconds;
  return { ...extra, minutes, rounds: Math.max(1, Math.round((minutes * 60) / (cycle * Math.max(1, extra.moves.length)))) };
}

/** 이 동작들 중 유산소가 차지하는 분(어림) */
function cardioShare(moves: readonly CircuitMove[], minutes: number): number {
  const count = moves.filter((move) => move.cardio).length;
  return moves.length ? (minutes * count) / moves.length : 0;
}

/* ── 동작 연습 ─────────────────────────────────── */

/**
 * 동작 연습 길이(분) — 하루 길이에 맞춰 30분 2 · 45분 3 · 60분 4. 20분 밑이면 없다(그럴 시간이 없다).
 * 다른 블록에서 시간을 떼어 온다 — 전체 길이는 그대로이고, 본 운동을 늘리지 않는다.
 */
export function practiceMinutesFor(budget: number): number {
  if (budget >= 53) return 4;
  if (budget >= 38) return 3;
  if (budget >= 20) return 2;
  return 0;
}

/** 유산소 연습의 자세 한 줄 — 기계는 기계에 익숙해지기, 맨몸은 가볍게 */
const PRACTICE_CARDIO_CUE = { machine: '편한 빠르기로 기계에 익숙해집니다', body: '편한 빠르기로 가볍게 해 봅니다' } as const;

/** 연습 무게 — 오늘 그 동작을 할 무게의 절반쯤(앱이 그 헬스장 무게로 맞춘다. 그보다 가벼운 것이 없으면 가장 가벼운 것) */
export const PRACTICE_LOAD_SHARE = 0.5;

/**
 * 동작 연습을 짠다 — 크로스핏 수업의 "그날 동작 연습"과 같은 자리(본 운동 바로 앞)다. 오늘 할 그 동작을 그대로 연습한다
 * (케틀벨 스윙이면 케틀벨 스윙). 더 쉬운 동작으로 바꾸지 않는다.
 *   · 무게가 있는 동작: 3~5회(길이에 따라), 오늘 무게의 절반쯤(loadShare — 앱이 무게를 정한다)
 *   · 맨몸 동작: 같은 동작을 3~5회 천천히. 버티는 동작(플랭크)은 10~15초 편하게
 *   · 유산소 기계: 그 기계 그대로 15~20초 천천히
 *   · 쉽게 쪽으로 바꾸는 것은 뛰는 동작인데 초보이거나 아픈 날, 숨찬 채 어려운 동작인데 초보일 때뿐이다(그런 날은
 *     원래 그런 동작이 본 운동에 안 나온다 — 안전망이다)
 *   · 쉬는 시계는 없다. 스스로 "다음 동작"을 누르고, 안 누르면 seconds 뒤에 넘어간다(기구를 챙길 시간까지).
 * 길이는 동작 하나에 1분까지만 잡는다(동작이 둘이면 2분) — 남는 시간은 다른 블록이 쓴다.
 */
function planPractice(movements: readonly CircuitMovement[], target: number, input: Pick<CircuitInput, 'level' | 'pain'>, scale: CircuitScale = 'base'): CircuitPractice | null {
  if (target <= 0 || movements.length === 0) return null;
  const reps = target >= 4 ? 5 : target >= 3 ? 4 : 3;
  const hold = target >= 3 ? 15 : 10;
  const cardioSeconds = target >= 3 ? 20 : 15;
  // 초보 · 아픈 날에는 뛰는 · 어려운 동작을 연습하지 않는다 — 그때만 쉽게 쪽으로
  const careful = !jumpsAllowed(input.level, input.pain ?? []);
  const steps: CircuitPracticeStep[] = [];
  for (const item of movements) {
    // 연습은 처음 눌린 강도의 동작으로(단계 +2 · 빡세게면 어렵게) — 열쇠는 늘 기본 동작 id
    const base = item.scales[scale];
    const key = item.scales.base.exerciseId;
    const baseCardio = base.cardio ? circuitCardioById(base.cardio) : undefined;
    const easyCardio = item.scales.easy.cardio ? circuitCardioById(item.scales.easy.cardio) : undefined;
    const cardio = baseCardio && careful && baseCardio.impact && easyCardio ? easyCardio : baseCardio;
    if (cardio) {
      if (steps.some((step) => step.move.cardio === cardio.id)) continue;
      steps.push({
        key,
        move: {
          exerciseId: CARDIO_PREFIX + cardio.id, name: cardio.name, amount: cardioSeconds, unit: 'seconds',
          display: unitDisplay(cardioSeconds, 'seconds'), note: '천천히', cardio: cardio.id,
        },
        cue: cardio.equipmentId ? PRACTICE_CARDIO_CUE.machine : PRACTICE_CARDIO_CUE.body,
        seconds: 0,
      });
      continue;
    }
    // 뛰는 동작은 초보 · 아픈 날, 숨찬 채 어려운 동작은 초보만 — 본 운동에 원래 안 나오는 조합이라 거의 일어나지 않는다
    const tricky = (careful && JUMP_MOVES.has(base.exerciseId)) || (input.level === 'beginner' && HARD_FOR_BEGINNER.has(base.exerciseId));
    const exercise = (tricky ? exerciseById(item.scales.easy.exerciseId) : undefined) ?? exerciseById(base.exerciseId);
    if (!exercise || steps.some((step) => step.move.exerciseId === exercise.id)) continue;
    const timed = TIMED.has(exercise.id);
    const loaded = !timed && !isUnloaded(exercise);
    const light = timed ? '편하게' : loaded ? '가벼운 무게로' : '천천히';
    const move = makeMove(exercise, timed ? hold : reps, light);
    steps.push({
      key, move, cue: demoFor(exercise).cues[0] ?? '', seconds: 0,
      ...(loaded ? { loadShare: PRACTICE_LOAD_SHARE, workReps: base.unit === 'reps' && !base.within && base.amount >= 3 ? base.amount : 10 } : {}),
    });
  }
  if (steps.length === 0) return null;
  const minutes = Math.min(target, Math.max(2, steps.length));
  // 저절로 넘어가는 초 — 길이를 동작 수로 나눠, 너무 짧거나(20초) 길지(60초) 않게
  const seconds = clamp(Math.round((minutes * 60) / steps.length / 5) * 5, 20, 60);
  for (const step of steps) step.seconds = seconds;
  return {
    title: '동작 연습',
    minutes,
    steps,
    how: '본 운동 전에 오늘 동작을 가볍게 한 번씩 해 봅니다. 쉬는 시간 없이, 다 하면 "다음 동작"을 누릅니다.',
  };
}

/**
 * 하루 서킷을 만든다.
 *
 * 시간: 길이를 고르면(length) 그 길이, 아니면 쓸 수 있는 시간(minutes)을 넘지 않게 블록을 놓는다.
 *   · 38분 밑(30분): 몸 풀기(2~5분) + 동작 연습 2 + 본 운동(단계마다 8~25분) + 몸통 마무리(남으면 4~6분) + 스트레칭(2~3분)
 *   · 38~52분(45분): 몸 풀기 8 + 근력 파트 12~15 + 동작 연습 3 + 본 운동 + (남으면) 몸통 마무리 + 스트레칭 4
 *   · 53분부터(60분): 몸 풀기 10 + 근력 파트 15~20 + 동작 연습 4 + 본 운동 12~20 + 두 번째 블록 6~10 + 스트레칭 5
 * 동작 연습은 다른 블록에서 시간을 떼어 온다(60분은 두 번째 블록을 먼저 줄인다) — 본 운동을 늘리지 않는다.
 * 본 운동은 단계 상한(초보 15 · 중급 20 · 고급 25분)을 넘지 않는다 — 길게 하는 것은 블록을 더해서다. 쓸 수 있는
 * 시간이 너무 짧으면 본 운동을 단계의 최소 길이로 두고 그렇다고 알린다.
 */
export function buildCircuit(input: CircuitInput): CircuitSession {
  const first = buildOnce(input);
  // 기본 서킷(본 운동 길이가 정해져 있다)과 길이를 고르지 않은 짧은 서킷(예전 방식)은 한 번으로 끝
  if (first.benchmark || (!first.length && !first.strength)) return first;
  // 몸 풀기 · 스트레칭이 정한 것보다 짧게 나왔으면(유산소 기계 · 폼롤러가 없는 곳) 남은 시간을 본 운동 · 두 번째에 준다
  const second = buildOnce(input, first.warmupMinutes + first.cooldownMinutes);
  const budget = first.length ?? Math.max(10, Math.round(input.minutes ?? DEFAULT_CIRCUIT_MINUTES[input.level]));
  return second.totalMinutes <= budget && second.totalMinutes >= first.totalMinutes ? second : first;
}

/** 강도 단계 범위 — 처음은 0 */
export const MIN_INTENSITY_STEP = -2;
export const MAX_INTENSITY_STEP = 3;

/** 단계 하나에 분량 10%. 빡세게는 거기에 20% 더 */
export const STEP_SHARE = 0.1;
export const HARD_SHARE = 1.2;

/** 그날 동작마다 처음 눌려 있는 강도 — 단계 +2 · 빡세게는 어렵게, -2는 쉽게 */
export function defaultScaleFor(step: number, mode: CircuitMode = 'base'): CircuitScale {
  if (mode === 'hard' || step >= 2) return 'hard';
  return step <= -2 ? 'easy' : 'base';
}

/** 1분마다 — 한 동작이 1분 안에 끝나게(45초쯤). 늘린 분량이 이 선을 넘지 않게 한다 */
function minuteLimit(move: CircuitMove, slot: CircuitSlot): number {
  const cardio = move.cardio ? circuitCardioById(move.cardio) : undefined;
  if (cardio) return Math.max(cardio.step, Math.floor(45 / cardio.secondsPer / cardio.step) * cardio.step);
  if (move.unit === 'seconds') return 45;
  const sides = move.note?.includes('한쪽씩') ? 2 : 1;
  return Math.max(4, Math.floor(45 / ((slot === 'engine' ? 4 : 3) * sides)));
}

function buildOnce(input: CircuitInput, warmCool?: number): CircuitSession {
  const level = input.level;
  const week = Math.max(0, Math.trunc(input.weekIndex ?? 0));
  const pool = poolFor(input);
  const length = input.length ? circuitLengthOf(input.length, level) : undefined;
  const budget = Math.max(10, Math.round(length ?? input.minutes ?? DEFAULT_CIRCUIT_MINUTES[level]));
  const layout: 'short' | 'mid' | 'long' | 'xlong' = budget >= 68 && level !== 'beginner' ? 'xlong' : budget >= 53 ? 'long' : budget >= 38 ? 'mid' : 'short';
  const longish = layout === 'long' || layout === 'xlong';
  const [mainMin, mainMax] = MAIN_MINUTES[level];
  const benchmark = input.benchmark ?? null;
  // 같은 서킷 다시 하기 — 본 운동은 지난 기록 그대로(새로 짜지 않는다)
  const retry = input.retry && input.retry.main && Array.isArray(input.retry.main.movements) && input.retry.main.movements.length > 0 ? input.retry : null;
  const spec = benchmark && !retry ? benchmarkSpec(level, benchmark) : null;
  const advanced = level === 'advanced' || level === 'expert';
  const longChipper = Boolean(input.longChipper) && advanced && layout === 'long' && !benchmark && !retry;
  const hard = input.mode === 'hard';
  // 강도 단계 — 기본 서킷(4주마다 견주는 잣대)에는 쓰지 않는다. 빡세게는 기본 서킷에도 쓰고, 견줄 때 그렇다고 말한다
  const step = benchmark ? 0 : clamp(Math.round(input.intensityStep ?? 0), MIN_INTENSITY_STEP, MAX_INTENSITY_STEP);
  const seed = Math.abs(Math.trunc(input.seed ?? 0));
  // 한자리 — 헬스장이면 본 운동을 한 구역에서(집이면 null)
  const zone = circuitZone(input);
  const mainPool = zonePool(pool, zone);
  // 기본 서킷은 유산소 없이 — 늘 같은 동작이라야 지난번과 견준다
  const cardio = benchmark ? [] : circuitCardioOptions(input);
  // 한자리면 본 운동에 유산소 기계를 넣지 않는다 — 몸 풀기 · 두 번째 블록 · 빨리 끝내기의 시작과 끝으로 뺀다
  const mainCardio = zone ? cardio.filter((item) => !item.equipmentId) : cardio;

  const warmBudget = longish ? 600 : layout === 'mid' ? 480 : budget >= 30 ? 300 : budget >= 20 ? 180 : 120;
  const coolBudget = longish ? 300 : layout === 'mid' ? 240 : budget >= 25 ? 180 : 120;

  // 근력 파트 길이를 먼저 — 본 운동이 남은 시간을 쓴다
  // 하루 두 번째 서킷(restMuscles)에는 근력 파트가 없다 — 오늘 근력 운동은 이미 했다
  const strengthLayout: StrengthLayout | null = layout === 'short' || (input.restMuscles?.length ?? 0) > 0 ? null : layout;
  const strengthPool = strengthLayout ? poolFor(input, STRENGTH_CEILING) : null;
  const provisional = strengthPool && strengthLayout ? planStrength(input, strengthPool, strengthLayout, new Set(), zone) : null;
  const strengthPlan = provisional?.minutes ?? 0;

  const wanted = retry
    ? { format: retry.main.format, shape: retry.main.shape }
    : longChipper
      ? { format: 'forTime' as const, shape: 'chipper' as const }
      : spec ?? allowedFormat(level, week, input.format ?? circuitFormatsFor(level, week, step)[0]!.format, input.shape ?? 'rounds');
  const fixed = retry ? wanted : allowedFormat(level, week, wanted.format, wanted.shape);
  const format = fixed.format;
  const shape = fixed.shape;
  // 하고 쉬기 — 단계 · 빡세게로 운동이 길고 쉬기가 짧아진다(기본 서킷은 늘 같은 시간, 다시 하기는 지난번 시간)
  const timing = format !== 'intervals' ? null
    : retry ? { workSeconds: retry.main.workSeconds ?? 30, restSeconds: retry.main.restSeconds ?? 30 }
      : spec ? intervalTiming(level, week) : intervalTiming(level, week, step, hard);

  // 본 운동 길이 — 기본 서킷은 늘 같은 길이(견줄 수 있게)
  const warmMinutesPlan = Math.ceil(warmBudget / 60);
  const coolMinutesPlan = Math.ceil(coolBudget / 60);
  // 동작 연습(30분 2 · 45분 3 · 60 · 75분 4) — 60분은 두 번째 블록을 8분에서 6분으로 줄여 먼저 내준다
  const practicePlan = practiceMinutesFor(budget);
  // 빡세게 — 60 · 75분은 본 운동 뒤 4~6분 전력 마무리(60분은 그 자리를 두 번째 블록보다 먼저 쓴다)
  const finisherOn = hard && longish && !longChipper;
  const finisherPlan = finisherOn ? 4 : 0;
  // 75분 — 두 번째 블록 12분 뒤에 몸통 블록 5분
  const closerPlan = layout === 'xlong' && !longChipper ? 5 : 0;
  const secondPlan = !longish || longChipper ? 0 : layout === 'xlong' ? 12 : finisherOn ? 0 : practicePlan > 0 ? 6 : 8;
  const rest = budget - (warmCool ?? warmMinutesPlan + coolMinutesPlan) - strengthPlan - secondPlan - practicePlan - finisherPlan - closerPlan;
  const low = longish ? Math.max(mainMin, 12) : mainMin;
  // 75분의 본 운동은 20분(단계 상한 안) — 길이는 블록을 더해서 채운다
  const top = layout === 'xlong' ? Math.min(mainMax, 20) : mainMax;
  let minutes = retry
    ? retry.main.minutes
    : spec
      ? spec.minutes
      : longChipper ? clamp(rest, 25, 35) : clamp(rest, low, top);
  const plainMinutes = minutes;
  if (!spec && !longChipper && !retry) {
    // 강도 — 단계 +1 · +2는 본 운동 1 · 2분 더, 빡세게는 단계 상한까지(그날 길이 안에서 — 동작 연습 · 75분 두 번째 블록을 조금 줄여서)
    const room = rest + Math.max(0, practicePlan - 2) + (layout === 'xlong' ? secondPlan - 8 : 0);
    if (hard) minutes = Math.max(minutes, Math.min(mainMax, room));
    else if (step > 0) minutes = Math.max(minutes, Math.min(mainMax, minutes + Math.min(2, step), room));
    else if (step < 0) minutes = Math.max(low, minutes - Math.min(2, -step));
  }
  if (!spec && !longChipper && !retry && format === 'emom') {
    // 1분마다는 동작 수의 배수로 — 동작마다 같은 바퀴 수. 단계를 올렸는데 배수로 맞추다 오히려 짧아지면 원래 길이로
    const fit = (value: number) => {
      const n = value >= 12 && value % 4 === 0 ? 4 : 3;
      const out = Math.max(mainMin, value - (value % n));
      return out > mainMax ? out - n : out;
    };
    const plain = fit(plainMinutes);
    minutes = fit(hard || step <= 0 ? minutes : Math.min(minutes, plain + 2));
    if (step > 0 || hard) minutes = Math.max(minutes, plain);
    if (step < 0) minutes = Math.min(minutes, plain);
  }

  const count = longChipper ? 6 : moveCount({ format, shape, minutes });
  const pickInput = { ...input, focus: input.focus ?? 'full', focusMuscles: benchmark ? [] : input.focusMuscles };
  let picks = retry ? retryPicks(retry.main) : pickMovements(pickInput, mainPool, count, mainCardio);
  if (!retry && zone && picks.length < Math.min(3, count)) {
    // 한 구역 동작이 모자라면(케이블 하나뿐인데 아픈 곳이 많다 등) 밖의 동작으로 채운다 — 근력 기계는 그래도 넣지 않는다.
    // 그만큼 바퀴마다 걷는 시간을 더한다(transitionSeconds)
    const noMachines: Pool = { ok: (id) => pool.ok(id) && exerciseById(id)?.equipment !== 'machine', get: pool.get };
    const more = pickMovements(pickInput, noMachines, count, mainCardio).filter((pick) => !picks.some((other) => pickedId(other) === pickedId(pick)));
    picks = [...picks, ...more].slice(0, count);
  }
  // 오늘 근력 운동 대신이면 오늘 부위 갈래 — 근력 파트 · 본 운동 앞자리 · 카드의 "오늘 부위"
  const areas = circuitFocusAreas({ ...input, benchmark });
  if (longChipper) {
    // 긴 목록은 유산소로 시작한다(기계가 있으면 기계) — 목록 안에 한 번뿐이라 기계까지 걷는 것은 처음 한 번이다
    const taken = new Set(picks.map(pickedId));
    const first = [...cardio].sort((a, b) => Number(Boolean(b.equipmentId)) - Number(Boolean(a.equipmentId)))
      .find((item) => !taken.has(CARDIO_PREFIX + item.id));
    if (first) picks.unshift({ slot: 'engine', cardio: first });
  }
  // 분량 — 방식 배수 × 강도 단계(단계마다 10%) × 빡세게(20%)
  const adapt = (1 + STEP_SHARE * step) * (hard ? HARD_SHARE : 1);
  const factor = (longChipper ? 3 : shape === 'chipper' ? 2.5 : format === 'emom' ? 0.9 : 1) * adapt;
  const cardioFactor = (shape === 'chipper' ? 2 : format === 'emom' ? 0.6 : 1) * adapt;
  const mainShape = { format, shape, workSeconds: timing?.workSeconds, adapt, level };
  let movements: CircuitMovement[] = retry ? retryMovements(retry.main, mainPool) : picks.map((pick) => {
    const moveFactor = pick.role === 'light' && !pick.cardio ? factor * LIGHT_FACTOR : factor;
    const scales = pick.cardio
      ? cardioScales(pick.cardio, level, cardioFactor, cardio)
      : scalesFor(pick.exercise!, pick.slot, level, mainPool, moveFactor);
    if (pick.role === 'light' && !pick.cardio) {
      // 다른 부위 가볍게 — 화면에 "가볍게"를 붙인다(기본 · 쉽게만. 어렵게는 스스로 고른 것이다)
      for (const scale of ['easy', 'base'] as const) {
        const move = scales[scale];
        scales[scale] = { ...move, note: [move.note, LIGHT_NOTE_KO].filter(Boolean).join(' · ') };
      }
    }
    const own = pick.cardio ? cardioFactor : moveFactor;
    return { slot: pick.slot, scales: shapeScales(scales, pick.slot, { ...mainShape, factor: own }), factor: own };
  });

  let ladderStep: number | undefined;
  if (shape === 'ladder') ladderStep = retry?.main.ladderStep ?? 2;

  // 빨리 끝내기의 시작과 끝 — 헬스장에서 유산소 기계를 바퀴마다 오가지 않고 시작과 끝에 한 번씩(이틀에 한 번쯤)
  const machines = zone && !benchmark && !retry ? cardio.filter((item) => item.equipmentId) : [];
  let bookend: CircuitMove | undefined = retry?.main.bookend ? { ...retry.main.bookend } : undefined;
  if (format === 'forTime' && shape === 'rounds' && machines.length > 0 && seed % 2 === 0) {
    const item = machines[Math.floor(seed / 2) % machines.length]!;
    bookend = cardioMove(item, cardioAmount(item, level, 2 * adapt), BOOKEND_NOTE_KO);
  }
  // 한 구역 밖 동작이 바퀴 안에 남았으면 한 바퀴에 20초씩 걷는다고 본다(다시 하기는 지난번 그대로)
  const outside = zone && !retry ? movements.some((item) => !inCircuitZone(item.scales.base.exerciseId, zone)) : false;
  const transitionSeconds = retry ? Math.max(0, retry.main.transitionSeconds ?? 0) : outside ? TRANSITION_SECONDS : 0;
  const mainAdapt = retry ? retry.main.adapt ?? 1 : adapt;

  const draft: CircuitMain = {
    format, shape, minutes, movements, ladderStep, title: '', how: '',
    ...(timing ?? {}),
    ...(bookend ? { bookend } : {}),
    ...(transitionSeconds ? { transitionSeconds } : {}),
    ...(mainAdapt !== 1 ? { adapt: mainAdapt } : {}),
  };
  if (format === 'forTime') {
    if (shape === 'chipper') draft.rounds = 1;
    else if (retry) draft.rounds = retry.main.rounds ?? 3;
    else {
      const each = roundSeconds(movements) + transitionSeconds;
      const bookendSeconds = bookend ? 2 * (bookend.amount * (circuitCardioById(bookend.cardio!)?.secondsPer ?? 1) + TRANSITION_SECONDS) : 0;
      draft.rounds = spec?.rounds ?? clamp(Math.floor((minutes * 60 * 0.8 - bookendSeconds) / Math.max(60, each)), 2, 6);
    }
  }
  draft.title = formatTitle(draft);
  draft.how = longChipper
    ? `긴 목록을 위에서부터 한 번에 끝냅니다. 숨이 너무 차지 않게 꾸준한 빠르기로 갑니다. ${minutes}분이 지나면 멈춥니다.`
    : formatHow(draft);

  // 근력 파트 — 본 운동에 있는 동작은 피해서(다른 것이 있으면)
  const mainIds = new Set(picks.map(pickedId));
  const final = strengthPool && provisional && strengthLayout ? planStrength(input, strengthPool, strengthLayout, mainIds, zone) : null;
  // 바꾼 동작이 더 오래 걸리면(한쪽씩) 처음 고른 것 — 본 운동 길이가 이미 그 길이로 정해졌다
  let strength = final && provisional && final.lifts.length === provisional.lifts.length && final.minutes <= provisional.minutes ? final : provisional;

  // 몸 풀기 · 스트레칭 — 오늘 쓰는 부위로(근력 파트 동작까지)
  const exercises = [
    ...picks.flatMap((item) => (item.exercise ? [item.exercise] : [])),
    ...(strength?.lifts.map((lift) => exerciseById(lift.exerciseId)!).filter(Boolean) ?? []),
  ];
  const targetMuscles = MUSCLE_GROUPS.filter((muscle) => exercises.some((exercise) => (exercise.contribution[muscle] ?? 0) >= 0.5));
  const trained = [...targetMuscles].sort((a, b) =>
    exercises.reduce((sum, item) => sum + (item.contribution[b] ?? 0), 0) - exercises.reduce((sum, item) => sum + (item.contribution[a] ?? 0), 0));
  // 긴 날은 오늘 쓰는 부위 다음에 나머지 부위까지 — 몸 풀기 · 스트레칭이 정한 길이를 채우게
  const wide = layout === 'short' ? trained : [...trained, ...MUSCLE_GROUPS.filter((muscle) => !trained.includes(muscle))];
  const gear = input.equipmentIds ? [...input.equipmentIds] : layout === 'short' ? undefined : [...COMMON_EQUIPMENT_IDS];
  const mobility = mobilityFor(wide, { equipment: gear, budgetSeconds: warmBudget });
  const warmup = layout === 'short' ? mobility : stretchOpener(mobility, warmBudget);
  const cooldown = cooldownFor(wide, coolBudget);
  const warmupMinutes = Math.max(1, Math.round(warmup.reduce((sum, item) => sum + item.seconds, 0) / 60));
  const cooldownMinutes = Math.max(1, Math.round(cooldown.reduce((sum, item) => sum + item.seconds, 0) / 60));
  // 동작 연습 — 남은 자리 안에서(긴 목록은 본 운동이 25분 밑으로 안 내려가 자리가 좁다). 자리가 없으면 뺀다.
  // 뒤에 꼭 와야 하는 블록(60분 두 번째 6 · 75분 두 번째 8 · 빡세게 전력 마무리 4)의 자리는 남긴다
  const practiceRoom = budget - warmupMinutes - (strength?.minutes ?? 0) - cooldownMinutes - minutes;
  const mustAfter = (finisherOn ? 4 : 0) + (longChipper ? 0 : layout === 'xlong' ? 8 : layout === 'long' && !finisherOn ? 6 : 0);
  const practiceTarget = mustAfter > 0 && practiceRoom - mustAfter >= 1 ? Math.min(practicePlan, practiceRoom - mustAfter) : Math.min(practicePlan, practiceRoom);
  const defaultScale = defaultScaleFor(step, hard ? 'hard' : 'base');
  const practice = practiceTarget >= 1 ? planPractice(movements, practiceTarget, input, defaultScale) : null;
  const practiceMinutes = practice?.minutes ?? 0;
  let left = practiceRoom - practiceMinutes;
  // 빡세게 전력 마무리(4~6분) — 75분은 두 번째 블록 8분을 남기고, 60분은 10분 넘게 남으면 4분만 쓰고 두 번째 블록에 준다
  let finisher: CircuitExtra | null = null;
  if (finisherOn) {
    const room = left - (layout === 'xlong' ? 8 : 0);
    const take = layout === 'long' && room >= 10 ? 4 : clamp(room, 4, layout === 'xlong' ? 5 : 6);
    if (room >= 4) finisher = sprintBlock(input, mainPool, mainIds, take, adapt);
    left -= finisher?.minutes ?? 0;
  }
  let extra: CircuitExtra | null = null;
  if (longish && !longChipper) {
    const [least, most] = layout === 'xlong' ? [8, 12] : [6, 10];
    // 75분은 몸통 블록 자리(5분)를 먼저 남긴다 — 두 번째 블록이 8분 밑으로 내려가지 않는 한
    const want = layout === 'xlong' && left - closerPlan >= least ? left - closerPlan : left;
    if (left >= least) extra = secondBlock(input, pool, cardio, mainIds, clamp(want, least, most), week, zone, step);
  } else if (!longChipper && left >= 4 && (length || !(level === 'beginner' && week < 2))) {
    // 초보의 처음 두 주는 몸통 마무리를 붙이지 않았다 — 길이를 직접 골랐으면 그 길이를 채운다(시계가 정하는 하고 쉬기다)
    extra = coreExtra(input, pool, new Set(exercises.map((item) => item.id)), left >= 8 ? 6 : 4, adapt);
  }
  left -= extra?.minutes ?? 0;
  // 75분 — 두 번째 블록 뒤 몸통 블록 5분(자리가 4분 넘게 남으면)
  let closer = closerPlan && left >= 4 ? coreExtra(input, pool, new Set(exercises.map((item) => item.id)), Math.min(5, left), adapt) : null;
  // 그래도 시간이 남으면(본 운동이 상한에 닿았다) 근력 파트에 세트를 더한다 — 숨찬 운동은 늘리지 않는다
  const spare = left - (closer?.minutes ?? 0);
  if (strength && strengthLayout && spare >= 2) strength = growStrength(strength, strengthLayout, spare);
  const blockMinutes = () => warmupMinutes + (strength?.minutes ?? 0) + practiceMinutes + minutes + (finisher?.minutes ?? 0) + (extra?.minutes ?? 0) + (closer?.minutes ?? 0) + cooldownMinutes;
  // 60 · 75분인데 아직 남으면(유산소 기계 · 폼롤러가 없어 몸 풀기가 짧다) 두 번째 블록을 12분까지, 빡세게면 전력 마무리를 6분까지
  if (extra && longish && budget - blockMinutes() >= 1 && extra.minutes < 12) extra = lengthenExtra(extra, Math.min(12, extra.minutes + budget - blockMinutes()));
  if (finisher && budget - blockMinutes() >= 1 && finisher.minutes < 6) finisher = lengthenExtra(finisher, Math.min(6, finisher.minutes + budget - blockMinutes()));
  // 75분인데 아직 남으면(매트뿐이라 근력 동작 · 몸 풀기가 짧다) 몸통 블록을 8분까지 — 숨찬 운동은 늘리지 않는다
  if (closer && budget - blockMinutes() >= 1 && closer.minutes < 8) closer = lengthenExtra(closer, Math.min(8, closer.minutes + budget - blockMinutes()));
  const strengthMinutes = strength?.minutes ?? 0;
  const totalMinutes = blockMinutes();

  // 유산소 — 한 주 유산소 분 · 피로에 더할 몫(어림)
  const mainMoves = movements.map((item) => item.scales.base);
  const bookendMinutes = bookend ? (2 * bookend.amount * (circuitCardioById(bookend.cardio!)?.secondsPer ?? 1)) / 60 : 0;
  const mainCardioMinutes = cardioShare(mainMoves, minutes);
  const extraCardio = extra?.kind === 'cardio' ? extra.minutes : extra ? cardioShare(extra.moves, extra.minutes) : 0;
  const cardioLogs: CircuitCardioLog[] = [];
  const logCardio = (moves: readonly CircuitMove[], share: number, zoneName: CircuitCardioLog['zone'], block: CircuitCardioLog['block']) => {
    const withCardio = moves.filter((move) => move.cardio);
    for (const move of withCardio) {
      const mode = circuitCardioById(move.cardio!)?.cardioMode;
      const each = Math.round(share / withCardio.length);
      if (!mode || each < 1) continue;
      const same = cardioLogs.find((log) => log.exerciseId === mode && log.zone === zoneName && log.block === block);
      if (same) same.minutes += each;
      else cardioLogs.push({ exerciseId: mode, minutes: each, zone: zoneName, block });
    }
  };
  logCardio(mainMoves, mainCardioMinutes, 'hard', 'main');
  if (bookend) logCardio([bookend], bookendMinutes, 'hard', 'main');
  if (extra?.kind === 'cardio') logCardio(extra.moves, extra.minutes, 'steady', 'extra');
  else if (extra) logCardio(extra.moves, extraCardio, 'hard', 'extra');

  const notes: string[] = ['근육 키우는 세트 수에는 들어가지 않고 피로에만 더합니다. 한 주 약속에는 운동한 날로 셉니다.'];
  if (movements.length < 3) {
    notes.push(movements.length === 0
      ? '조건에 맞는 동작을 찾지 못했습니다. 기구를 더 등록하거나 아픈 곳 설정을 확인해 주세요.'
      : `쓸 수 있는 동작이 ${movements.length}개뿐입니다. 기구를 더 등록하면 구성이 다양해집니다.`);
  }
  if (strength) notes.push('근력 파트는 진짜 세트로 기록합니다. 다음에 무게를 정하는 데 씁니다.');
  if (level === 'beginner') notes.push('처음에는 횟수보다 자세가 먼저입니다. 힘들면 동작을 "쉽게"로 바꾸세요.');
  if ((input.pain ?? []).some((report) => report.score >= 1)) notes.push('아프다고 하신 곳에 부담이 큰 동작과 뛰는 동작은 뺐습니다.');
  if (format === 'forTime') notes.push('자세가 무너지면 잠깐 쉬었다 하세요. 빨리보다 끝까지가 먼저입니다.');
  if (hard) notes.push(HARD_NOTE_KO);
  if (totalMinutes > budget) notes.push(`시간이 짧아 본 운동을 가장 짧은 ${minutes}분으로 잡았습니다.`);

  const extraFatigue = (block: CircuitExtra | null) => !block ? 0 : block.kind === 'cardio' ? block.minutes * 0.15 : block.kind === 'sprint' ? block.minutes * 0.5 : block.kind === 'piece' ? block.minutes * 0.3 : block.minutes * 0.2;
  // 카드의 "오늘 부위"는 그 부위 동작이 실제로 있는 갈래만 — 기구 · 아픈 곳으로 하나도 없으면 말하지 않는다
  const inStrength = (area: CircuitArea) => (strength?.lifts ?? []).some((lift) => AREA_STRENGTH[area].patterns.includes(lift.pattern));
  const covered = areas.filter((area) => inStrength(area) || picks.some((pick) => pick.role === 'lead' && AREA_SLOTS[area].includes(pick.slot)));
  const coveredByStrength = covered.length > 0 && covered.every(inStrength);
  // 준비물 · 자리 만들기 — 한자리(헬스장)일 때만. 처음 눌린 강도의 동작(빡세게 전력 마무리까지)
  const kit = zone ? kitFor(zone, [...movements.map((item) => item.scales[defaultScale]), ...(finisher?.moves ?? [])]) : null;
  const session: CircuitSession = {
    name: benchmark ? benchmarkName(benchmark) : longChipper ? '오늘의 긴 서킷' : '오늘의 서킷',
    benchmark,
    date: input.date,
    focus: input.focus ?? 'full',
    warmup,
    warmupMinutes,
    main: draft,
    extra,
    cooldown,
    cooldownMinutes,
    totalMinutes,
    ...(length ? { length } : {}),
    strength,
    practice,
    longChipper,
    ...(finisher ? { finisher } : {}),
    ...(closer ? { closer } : {}),
    ...(hard ? { mode: 'hard' as const } : {}),
    ...(step ? { intensityStep: step } : {}),
    ...(defaultScale !== 'base' ? { defaultScale } : {}),
    readySeconds: hard ? 5 : 10,
    ...(zone ? { zone: zone.kind, kit, setupSeconds: setupSecondsFor(kit) } : {}),
    ...(areas.length ? { focusAreas: areas } : {}),
    ...(covered.length ? {
      focusLabel: circuitFocusLabel(covered),
      focusNote: focusNoteFor(covered, coveredByStrength, picks.some((pick) => pick.role === 'lead'), picks.some((pick) => pick.role === 'light'), avoidOf(input, areas)),
    } : {}),
    targetMuscles,
    // 긴 목록은 너무 숨차지 않게 하는 것이라 분당 피로를 조금 낮게 본다
    fatigueLoad: Math.round((minutes * (longChipper ? 0.3 : 0.4) + extraFatigue(extra) + extraFatigue(finisher) + extraFatigue(closer)) * 10) / 10,
    cardioMinutes: Math.round(mainCardioMinutes + bookendMinutes + extraCardio),
    cardioLogs,
    notes,
    signature: '',
  };
  // 다시 하기는 지난 기록의 열쇠 그대로 — 같은 구성이라 견준다(그때 바꾼 동작이 있으면 견줄 때 그렇다고 말한다)
  session.signature = retry ? retry.signature : signatureOf(session);
  return session;
}

/** 다시 하기 — 지난 본 운동의 동작 자리(근력 파트 · 몸 풀기가 같은 동작을 피하고 같은 부위를 데우게) */
function retryPicks(main: CircuitMain): Picked[] {
  const out: Picked[] = [];
  for (const item of main.movements) {
    const base = item.scales.base;
    if (base.cardio) {
      const cardio = circuitCardioById(base.cardio);
      if (cardio) out.push({ slot: item.slot, cardio });
      continue;
    }
    const exercise = exerciseById(base.exerciseId);
    if (exercise) out.push({ slot: item.slot, exercise });
  }
  return out;
}

/**
 * 다시 하기 — 지난 본 운동의 동작 그대로(분량까지). 쉽게 · 어렵게 동작을 오늘 못 하면(아픈 곳 · 기구) 그 칸은 기본 동작으로 둔다.
 */
function retryMovements(main: CircuitMain, pool: Pool): CircuitMovement[] {
  return main.movements.map((item) => {
    const base = { ...item.scales.base };
    const keep = (move: CircuitMove) => (move.cardio || pool.ok(move.exerciseId) ? { ...move } : { ...base });
    return {
      slot: item.slot,
      scales: { easy: keep(item.scales.easy ?? base), base, hard: keep(item.scales.hard ?? base) },
      ...(item.factor !== undefined ? { factor: item.factor } : {}),
    };
  });
}

/** 빨리 끝내기 시작과 끝 덧붙임 */
export const BOOKEND_NOTE_KO = '시작과 끝에 한 번씩';
/** 한 구역 밖 동작이 바퀴 안에 있을 때 한 바퀴에 더하는 걷는 초 */
export const TRANSITION_SECONDS = 20;
/** 빡세게 날 카드의 한 줄 */
export const HARD_NOTE_KO = '빡세게 하는 날입니다. 자세가 무너지면 바로 쉽게로 바꾸세요. 물을 챙기세요.';

/**
 * 방식에 맞게 분량을 다듬는다 — 1분마다는 늘린 분량이 1분을 넘지 않게, 긴 목록은 5회 단위, 하고 쉬기는 구간 안 개수로
 * (버티는 동작 · 유산소는 시간), 사다리는 바퀴마다 늘리는 횟수로. 본 운동을 만들 때와 "다른 동작으로 바꾸기"로 바꿀 때 같이 쓴다.
 */
function shapeScales(input: Record<CircuitScale, CircuitMove>, slot: CircuitSlot, main: { format: CircuitFormat; shape: CircuitShape; workSeconds?: number; adapt?: number; level?: TrainingLevel; factor?: number }): Record<CircuitScale, CircuitMove> {
  let scales = { ...input };
  if (main.format === 'emom' && (main.adapt ?? 1) > 1) {
    for (const scale of CIRCUIT_SCALES) {
      const move = scales[scale];
      const amount = Math.min(move.amount, Math.max(minuteLimit(move, slot), Math.round(move.amount / main.adapt!)));
      if (amount !== move.amount) scales[scale] = { ...move, amount, display: unitDisplay(amount, move.unit) };
    }
  }
  if (main.shape === 'chipper') {
    for (const scale of CIRCUIT_SCALES) {
      const move = scales[scale];
      if (move.unit === 'reps' && !move.cardio) {
        const amount = Math.max(5, Math.round(move.amount / 5) * 5);
        scales[scale] = { ...move, amount, display: `${amount}회` };
      }
    }
  }
  if (main.format === 'intervals' && main.workSeconds) scales = windowScales(scales, main.workSeconds, main.level ?? 'intermediate', main.factor ?? main.adapt ?? 1, slot);
  if (main.shape === 'ladder') {
    for (const scale of CIRCUIT_SCALES) {
      const move = scales[scale];
      if (move.unit !== 'reps' || move.cardio) continue;
      const each = scale === 'easy' ? 1 : scale === 'hard' ? 3 : 2;
      scales[scale] = { ...move, amount: each, display: `${each}회부터 바퀴마다 +${each}` };
    }
  }
  return scales;
}

/**
 * 오늘 근력 운동 대신 — 같은 부위를 쓰는 비슷한 길이의 서킷. 방식은 날마다 돌고, 고르면(format · shape — 카드의 "방식 고르기")
 * 그것으로. turn을 주면 방식과 함께 동작도 한 번 돈다(같은 동작만 계속 나오지 않게 — 앱은 지금 0만 쓴다).
 * 오늘 부위(focusMuscles · focusWeights)를 주면 근력 파트가 그 부위 동작이고, 본 운동은 그 부위 동작 1~2개로 시작해
 * 숨차기 · 몸통 · 다른 부위 가볍게로 채운다(circuitFocusAreas · focusSlots). 다음 운동 날 부위(avoidMuscles)는 가볍게도 피한다.
 */
export function swapCircuit(input: Omit<CircuitInput, 'benchmark'> & { turn?: number }): CircuitSession {
  const list = circuitFormatsFor(input.level, input.weekIndex ?? 0, input.intensityStep ?? 0);
  const seed = Math.abs(Math.trunc(input.seed ?? 0));
  const turn = Math.abs(Math.trunc(input.turn ?? 0));
  const pick = list[(seed + turn) % list.length]!;
  return buildCircuit({
    ...input, benchmark: null, seed: seed + turn * 5,
    format: input.format ?? pick.format, shape: input.format ? input.shape : pick.shape,
  });
}

/* ── 한 주 ─────────────────────────────────────── */

export interface CircuitWeekDay {
  kind: 'circuit' | 'strength';
  format?: CircuitFormat;
  shape?: CircuitShape;
  focus?: CircuitFocus;
  benchmark?: 1 | 2 | 3 | null;
  /** 서킷 날의 길이(고른 것) */
  length?: CircuitLength;
  /** 근력 파트 자리 차례 — 한 주 안에서 돈다 */
  strengthTurn?: number;
  /** 고급 60분 — 2주에 한 번, 본 운동 + 두 번째 대신 긴 목록 */
  longChipper?: boolean;
}

export interface CircuitWeekPlan {
  days: CircuitWeekDay[];
  strengthDays: number;
  circuitDays: number;
  summary: string;
}

/** 서킷 위주일 때 한 주의 근력 날 수 — 1~2번. 하루만 하면 그날은 서킷이다. */
export function strengthDaysFor(daysPerWeek: number): number {
  if (daysPerWeek <= 1) return 0;
  return daysPerWeek >= 5 ? 2 : 1;
}

/** 근력 날을 둘 자리 — 서킷 사이에 끼워 같은 날 두 번 몰리지 않게 */
const STRENGTH_AT: Readonly<Record<number, readonly number[]>> = {
  1: [], 2: [1], 3: [1], 4: [1], 5: [1, 3], 6: [1, 4], 7: [1, 4],
};

const FOCUS_TURN: readonly CircuitFocus[] = ['full', 'lower', 'upper'];

/**
 * 한 주 — 몇 번째 운동이 서킷이고 몇 번째가 근력인지, 서킷마다 방식 · 쓰는 곳.
 * 'mixed'(지금 방식)는 모두 근력 날이다(서킷은 근력 운동 뒤 마무리로 붙는다).
 * 서킷 날마다 방식과 쓰는 곳을 돌리고, 주마다 시작 자리를 바꾼다. 그 주 첫 서킷은 기본 서킷(4주에 세 번).
 */
export function circuitWeekPlan(input: { daysPerWeek: number; level: TrainingLevel; weekIndex: number; style: CircuitStyle; length?: CircuitLength; intensityStep?: number }): CircuitWeekPlan {
  const days = clamp(Math.round(input.daysPerWeek), 1, 7);
  if (input.style !== 'circuit') {
    return {
      days: Array.from({ length: days }, () => ({ kind: 'strength' as const })),
      strengthDays: days, circuitDays: 0,
      summary: '근력 운동을 짧게 하고 끝에 서킷을 붙입니다.',
    };
  }
  const week = Math.max(0, Math.trunc(input.weekIndex));
  const strengthAt = new Set(STRENGTH_AT[days] ?? [1]);
  const formats = circuitFormatsFor(input.level, week, input.intensityStep ?? 0);
  const benchmark = benchmarkForWeek(week);
  // 75분은 중급부터 — 서킷 위주 주에도 다른 길이와 같이 센다(초보가 고른 75분은 60분)
  const length = input.length ? circuitLengthOf(input.length, input.level) : undefined;
  let circuitNo = 0;
  const plan: CircuitWeekDay[] = [];
  for (let at = 0; at < days; at += 1) {
    if (strengthAt.has(at)) { plan.push({ kind: 'strength' }); continue; }
    // 근력 파트 자리는 서킷 날마다 하나씩 돈다(주마다 시작 자리도) — 세 번이면 여섯 자리를 다 한다
    const extras = { ...(length ? { length } : {}), strengthTurn: week + circuitNo };
    if (circuitNo === 0 && benchmark) {
      plan.push({ kind: 'circuit', benchmark, focus: 'full', ...extras });
    } else {
      const pick = formats[(week + circuitNo) % formats.length]!;
      plan.push({ kind: 'circuit', format: pick.format, shape: pick.shape, focus: FOCUS_TURN[(week + circuitNo) % FOCUS_TURN.length], benchmark: null, ...extras });
    }
    circuitNo += 1;
  }
  // 고급 60분 — 홀수 주의 마지막 서킷(기본 서킷이 아닌 날)을 긴 목록으로. 2주에 한 번쯤이다
  const advanced = input.level === 'advanced' || input.level === 'expert';
  if (advanced && length === 60 && week % 2 === 1) {
    const last = [...plan].reverse().find((day) => day.kind === 'circuit' && !day.benchmark);
    if (last) Object.assign(last, { longChipper: true, format: 'forTime', shape: 'chipper' });
  }
  const strengthDays = plan.filter((day) => day.kind === 'strength').length;
  return {
    days: plan,
    strengthDays,
    circuitDays: plan.length - strengthDays,
    summary: strengthDays > 0
      ? `한 주 ${days}번 중 ${plan.length - strengthDays}번은 서킷, ${strengthDays}번은 짧은 근력 운동입니다.`
      : `한 주 ${days}번 모두 서킷입니다.`,
  };
}

/* ── 시계 ─────────────────────────────────────── */

/** 본 운동 전체 초 — 하고 쉬기는 마지막 쉬기를 뺀다. */
export function circuitSeconds(main: Pick<CircuitMain, 'format' | 'minutes' | 'workSeconds' | 'restSeconds'>): number {
  if (main.format === 'intervals') {
    const cycle = (main.workSeconds ?? 30) + (main.restSeconds ?? 30);
    const rounds = Math.max(1, Math.floor((main.minutes * 60) / cycle));
    return rounds * cycle - (main.restSeconds ?? 30);
  }
  return Math.max(60, Math.round(main.minutes * 60));
}

/** 하고 쉬기의 운동 구간 수 */
export function intervalCount(main: Pick<CircuitMain, 'minutes' | 'workSeconds' | 'restSeconds'>): number {
  const cycle = (main.workSeconds ?? 30) + (main.restSeconds ?? 30);
  return Math.max(1, Math.floor((main.minutes * 60) / cycle));
}

export interface CircuitClock {
  elapsed: number;
  total: number;
  /** 남은 초(빨리 끝내기는 제한까지) */
  left: number;
  over: boolean;
  /** 1분마다 · 하고 쉬기 — 지금 몇 번째 구간인가(0부터) */
  segment: number;
  /** 하고 쉬기 — 지금 운동 중인가(쉬는 중이면 false) */
  working: boolean;
  /** 이 구간이 끝나기까지 초 */
  segmentLeft: number;
  /** 지금(쉬는 중이면 다음) 할 동작 — 1분마다 · 하고 쉬기 */
  movementIndex: number;
}

/** 시작한 뒤 지난 초로 지금 자리를 계산한다. 시계가 들고 있는 것은 시작한 시각뿐이다 — 화면이 꺼졌다 켜져도 맞다. */
export function circuitClock(main: CircuitMain, elapsedSeconds: number): CircuitClock {
  const total = circuitSeconds(main);
  const elapsed = Math.max(0, elapsedSeconds);
  const over = elapsed >= total;
  const at = Math.min(elapsed, total);
  const count = Math.max(1, main.movements.length);
  const out: CircuitClock = {
    elapsed, total, left: Math.max(0, total - elapsed), over,
    segment: 0, working: true, segmentLeft: Math.max(0, total - at), movementIndex: 0,
  };
  if (main.format === 'emom') {
    const segment = Math.min(Math.floor(at / 60), Math.max(0, main.minutes - 1));
    out.segment = segment;
    out.segmentLeft = over ? 0 : 60 - (at - segment * 60);
    out.movementIndex = segment % count;
  } else if (main.format === 'intervals') {
    const work = main.workSeconds ?? 30;
    const cycle = work + (main.restSeconds ?? 30);
    const segment = Math.min(Math.floor(at / cycle), intervalCount(main) - 1);
    const within = at - segment * cycle;
    out.segment = segment;
    out.working = over || within < work;
    out.segmentLeft = over ? 0 : out.working ? work - within : cycle - within;
    out.movementIndex = (out.working ? segment : segment + 1) % count;
  }
  return out;
}

/* ── 속도 ─────────────────────────────────────── */

/**
 * 본 운동을 어떤 속도로 할지 — 늘 전력이 아니다. 처음 하는 사람은 처음에 달려 나갔다가 멈춰 서기 쉽다.
 *   · 'sprint'(처음부터 세게): 7분 이하, 또는 20초/10초처럼 짧고 센 하고 쉬기
 *   · 'hard-steady'(힘들지만 쉬지 않고 갈 속도): 8~20분 — 대부분이 여기다
 *   · 'steady'(꾸준히): 20분 넘게 — 긴 목록(25~35분), 60분의 꾸준한 유산소
 */
export type CircuitPace = 'sprint' | 'hard-steady' | 'steady';

/** 속도를 정하는 데 보는 것 — 본 운동(CircuitMain), 두 번째 블록(CircuitExtra), 앱이 만든 꾸준한 유산소 시계(steady) */
export interface CircuitPaceInput {
  minutes: number;
  format?: CircuitFormat;
  shape?: CircuitShape;
  workSeconds?: number;
  restSeconds?: number;
  kind?: CircuitExtraKind;
  steady?: boolean;
}

export function paceFor(main: CircuitPaceInput): CircuitPace {
  if (main.steady || main.kind === 'cardio') return 'steady';
  // 20초/10초 — 한 번이 짧고 세다(길이와 상관없이)
  if (main.format === 'intervals' && (main.workSeconds ?? 30) <= 20 && (main.restSeconds ?? 30) <= 10) return 'sprint';
  if (main.minutes > 20) return 'steady';
  if (main.minutes <= 7) return 'sprint';
  return 'hard-steady';
}

/** 화면에 쓰는 속도 한 줄 — 서킷 카드의 본 운동 제목 밑 · 본 운동 시작 자막 */
export const PACE_TEXT_KO: Readonly<Record<CircuitPace, string>> = {
  sprint: '짧으니 처음부터 세게 — 끝까지 버팁니다',
  'hard-steady': '힘들지만 쉬지 않고 계속 갈 수 있는 속도로. 처음 2분에 너무 달리지 마세요',
  steady: '말은 힘들어도 숨이 넘어가지 않는 꾸준한 속도로',
};

/** 초보의 힘든 두 갈래(처음부터 세게 · 힘들지만 쉬지 않고)에 붙는 안전 한 줄 */
export const PACE_SAFETY_KO = '자세가 무너지면 쉽게로 바꾸세요';

/** 안전 한 줄을 붙이는가 — 초보이고 꾸준히가 아닐 때 */
export function paceNeedsSafety(pace: CircuitPace, level: TrainingLevel): boolean {
  return level === 'beginner' && pace !== 'steady';
}

/** 빡세게 날의 "힘들지만 쉬지 않고" — 세게 쪽으로 */
export const PACE_HARD_TEXT_KO = '숨이 차도 멈추지 않을 만큼 세게';

/** 화면 한 줄 — 초보면 안전 한 줄까지. 빡세게면 힘들지만 쉬지 않고 갈 속도가 "숨이 차도 멈추지 않을 만큼 세게"(처음부터 세게 · 꾸준히는 그대로) */
export function paceText(pace: CircuitPace, level: TrainingLevel, mode: CircuitMode = 'base'): string {
  const head = mode === 'hard' && pace === 'hard-steady' ? PACE_HARD_TEXT_KO : PACE_TEXT_KO[pace];
  return paceNeedsSafety(pace, level) ? `${head}. ${PACE_SAFETY_KO}` : head;
}

/** "속도 유지"를 3분의 1 자리에서 얼마나 옮겨도 되는가(초) · 다른 말과 떨어져야 하는 초 */
export const PACE_REMINDER_SHIFT = 30;
export const PACE_REMINDER_GAP = 10;

/**
 * "속도 유지" 한마디를 언제 할지(본 운동 시작부터 초) — 힘들지만 쉬지 않고 갈 속도일 때만, 3분의 1쯤에서.
 * 그 자리 앞뒤 10초 안에 다른 말 · 삑이 있으면(겹치면 둘 다 안 들린다) 앞뒤 30초 안에서 가장 가까운 빈자리로
 * 옮긴다(같은 거리면 뒤쪽). 빈자리가 없으면 null — 1분마다처럼 이미 말이 잦으면 하지 않는다.
 */
export function paceReminderAt(main: CircuitPaceInput & Pick<CircuitMain, 'format'>, scheduled: readonly Pick<CircuitCue, 'at'>[]): number | null {
  if (paceFor(main) !== 'hard-steady') return null;
  const total = circuitSeconds(main);
  const target = Math.round(total / 3);
  const free = (at: number) => at > PACE_REMINDER_GAP && at < total - PACE_REMINDER_GAP &&
    !scheduled.some((cue) => Math.abs(cue.at - at) <= PACE_REMINDER_GAP);
  for (let shift = 0; shift <= PACE_REMINDER_SHIFT; shift += 1) {
    if (free(target + shift)) return target + shift;
    if (shift > 0 && free(target - shift)) return target - shift;
  }
  return null;
}

export type CircuitCueKind = 'start' | 'beep' | 'go' | 'next' | 'rest' | 'half' | 'oneMinute' | 'thirtySec' | 'last' | 'last10' | 'done' | 'pace';

export interface CircuitCue {
  /** 본 운동을 시작한 때부터 초 */
  at: number;
  kind: CircuitCueKind;
  /** next · rest · go — 그때 할 동작 */
  movementIndex?: number;
}

/**
 * 언제 무엇을 알릴지 — 화면이 켜져 있을 때 말하는 것과, 화면이 꺼질 때 미리 만드는 소리 파일이 같은 표를 쓴다.
 *   · 시작 · 끝(끝 3 · 2 · 1초 전 삑)
 *   · 1분마다: 바뀌기 3 · 2 · 1초 전 삑, 바뀌는 순간 다음 동작 이름, 마지막 1분에 "마지막"
 *   · 하고 쉬기: 쉬기 시작에 다음 동작 이름, 운동 3 · 2 · 1초 전 삑, 운동 시작, 마지막 구간에 "마지막"
 *   · 시간 안에 최대한 · 빨리 끝내기: 절반 · 1분 남음 · 30초 남음 · 10초
 *   · 본 운동이 "힘들지만 쉬지 않고 갈 속도"면 3분의 1쯤에 "속도 유지" 한마디(다른 말과 10초 넘게 떨어진 자리 —
 *     3분의 1에서 30초 안, 없으면 하지 않는다).
 *     두 번째 블록 · 몸통 마무리에는 없다 — 앱이 { pace: false }로 부른다
 * 짧은 운동에서는 겹치는 말을 뺀다.
 */
export function circuitCues(main: CircuitMain, options: { pace?: boolean } = {}): CircuitCue[] {
  const total = circuitSeconds(main);
  const out: CircuitCue[] = [{ at: 0, kind: 'start', movementIndex: 0 }];
  const count = Math.max(1, main.movements.length);
  const beeps = (at: number) => { for (const back of [3, 2, 1]) if (at - back > 0) out.push({ at: at - back, kind: 'beep' }); };
  if (main.format === 'emom') {
    for (let minute = 1; minute < main.minutes; minute += 1) {
      beeps(minute * 60);
      out.push({ at: minute * 60, kind: 'next', movementIndex: minute % count });
      if (minute === main.minutes - 1 && main.minutes >= 3) out.push({ at: minute * 60 + 4, kind: 'last' });
    }
    if (total >= 120) out.push({ at: total - 30, kind: 'thirtySec' });
  } else if (main.format === 'intervals') {
    const work = main.workSeconds ?? 30;
    const cycle = work + (main.restSeconds ?? 30);
    const rounds = intervalCount(main);
    for (let segment = 0; segment < rounds; segment += 1) {
      const start = segment * cycle;
      if (segment > 0) {
        beeps(start);
        out.push({ at: start, kind: 'go', movementIndex: segment % count });
      }
      if (segment === rounds - 1 && rounds >= 3) out.push({ at: start + 1, kind: 'last' });
      if (segment < rounds - 1) out.push({ at: start + work, kind: 'rest', movementIndex: (segment + 1) % count });
    }
  } else {
    if (total >= 120) out.push({ at: Math.round(total / 2), kind: 'half' });
    if (total >= 180) out.push({ at: total - 60, kind: 'oneMinute' });
    if (total >= 90) out.push({ at: total - 30, kind: 'thirtySec' });
    if (total >= 30) out.push({ at: total - 10, kind: 'last10' });
  }
  beeps(total);
  out.push({ at: total, kind: 'done' });
  const pace = options.pace === false ? null : paceReminderAt(main, out);
  if (pace !== null) out.push({ at: pace, kind: 'pace' });
  return out.sort((a, b) => a.at - b.at);
}

/** 사다리 — 이 바퀴(0부터)에 할 분량. 시간으로 세는 동작은 그대로. */
export function moveForRound(main: Pick<CircuitMain, 'shape'>, move: CircuitMove, round: number): CircuitMove {
  if (main.shape !== 'ladder' || move.unit !== 'reps' || move.cardio) return move;
  const amount = move.amount * (Math.max(0, Math.trunc(round)) + 1);
  return { ...move, amount, display: `${amount}회` };
}

/* ── 기록 ─────────────────────────────────────── */

export interface CircuitResult {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  name: string;
  benchmark: number | null;
  signature: string;
  format: CircuitFormat;
  shape: CircuitShape;
  minutes: number;
  /** 시간 안에 최대한 · 빨리 끝내기 — 마친 바퀴, 남은 반복 */
  rounds?: number;
  extraReps?: number;
  /** 빨리 끝내기 — 끝낸 초. 제한 시간에 닿았으면 capped */
  seconds?: number;
  capped?: boolean;
  /** 1분마다 · 하고 쉬기 — 끝까지 했는가, 아니면 몇 초에서 멈췄는가 */
  completed?: boolean;
  stoppedAtSecond?: number;
  /** 동작마다 고른 강도(기본 동작 id → 쉽게 · 기본 · 어렵게) */
  scales: Record<string, CircuitScale>;
  /** 실제로 한 동작 한 줄씩 — "고블릿 스쿼트 12회" */
  moves: string[];
  fatigueLoad: number;
  /** 고른 길이(30 · 45 · 60분) · 계획한 전체 분 — 예전 기록에는 없다 */
  length?: number;
  totalMinutes?: number;
  /** 근력 파트에서 한 세트(진짜 세트로도 그날 기록에 들어간다) */
  strength?: CircuitStrengthLog[];
  /** 본 운동 뒤 블록 — 무엇을 몇 분, 끝까지 했는가 */
  extra?: CircuitBlockRecord;
  /** 동작 연습 — 했는가 건너뛰었는가만(피로 · 세트 · 견주기에는 들어가지 않는다). 예전 기록에는 없다 */
  practice?: { minutes: number; done: boolean };
  /** 유산소 동작에 쓴 어림 분 */
  cardioMinutes?: number;
  /** 본 운동 전에 그만뒀다 — 근력 파트만 했다(견주는 기록에서 빠진다) */
  strengthOnly?: boolean;
  /** 빡세게 전력 마무리 · 75분 몸통 블록 — 무엇을 몇 분, 끝까지 했는가 */
  finisher?: CircuitBlockRecord;
  closer?: CircuitBlockRecord;
  /** 끝나고 고른 강도(오늘 강도는 어땠나요?) — 다음 서킷의 강도 단계가 이것을 본다. 이 폰의 기록에만 */
  intensity?: CircuitIntensity;
  /** 빡세게로 했다(기본이면 없다) */
  mode?: 'hard';
  /** 이 서킷을 짠 강도 단계 · 처음 눌린 강도(0 · 기본이면 없다) */
  step?: number;
  defaultScale?: CircuitScale;
  /** 그날 아프다고 적었다 — 강도 단계를 올리지 않는다 */
  painDay?: boolean;
  /** "다른 동작으로 바꾸기" · "이 기구가 없어요"로 바꾼 동작(기본 동작 id → 바꾼 동작 id) */
  swaps?: { from: string; to: string }[];
}

/** 본 운동 뒤 블록 한 줄 기록 */
export interface CircuitBlockRecord {
  kind: CircuitExtraKind;
  title: string;
  minutes: number;
  done: boolean;
  moves: string[];
}

/** 근력 파트 한 동작의 세트 — 화면 · 기록에 그대로 */
export interface CircuitStrengthLog {
  exerciseId: string;
  name: string;
  sets: { weightKg: number; reps: number }[];
}

/** 결과에 같이 남기는 블록 — 근력 파트 세트 · 두 번째 블록을 마쳤는가 · 근력 파트만 하고 그만뒀는가 */
export interface CircuitBlocks {
  strength?: readonly CircuitStrengthLog[];
  extraDone?: boolean;
  strengthOnly?: boolean;
  /** 동작 연습을 끝까지 했는가(건너뛰었으면 false) */
  practiceDone?: boolean;
  /** 빡세게 전력 마무리 · 75분 몸통 블록을 끝까지 했는가 */
  finisherDone?: boolean;
  closerDone?: boolean;
  /** 그날 아프다고 적었는가 */
  painDay?: boolean;
  /** "다른 동작으로 바꾸기" · "이 기구가 없어요"로 바꾼 동작 */
  swaps?: readonly { from: string; to: string }[];
}

export interface CircuitScore {
  rounds?: number;
  extraReps?: number;
  seconds?: number;
  capped?: boolean;
  completed?: boolean;
  stoppedAtSecond?: number;
}

/** 강도를 고른 결과를 기록으로 남긴다. 방식에 맞지 않는 칸은 담지 않는다. */
export function recordCircuit(session: CircuitSession, score: CircuitScore, scales: Readonly<Record<string, CircuitScale>> = {}, id?: string, blocks: CircuitBlocks = {}): CircuitResult {
  const main = session.main;
  const picked: Record<string, CircuitScale> = {};
  const moves = main.movements.map((item) => {
    const key = item.scales.base.exerciseId;
    const scale = scales[key] ?? session.defaultScale ?? 'base';
    picked[key] = scale;
    const move = item.scales[scale];
    return `${move.name} ${move.display}`;
  });
  const base: CircuitResult = {
    id: id ?? `circuit-${session.date}-${Date.now().toString(36)}`,
    date: session.date,
    name: session.name,
    benchmark: session.benchmark,
    signature: session.signature,
    format: main.format,
    shape: main.shape,
    minutes: main.minutes,
    scales: picked,
    moves,
    fatigueLoad: session.fatigueLoad,
    ...circuitBlockFields(session, blocks),
  };
  if (blocks.strengthOnly) return { ...base, strengthOnly: true, completed: false, stoppedAtSecond: 0 };
  const whole = (value: number | undefined, max: number) =>
    value === undefined || !Number.isFinite(value) ? undefined : Math.max(0, Math.min(max, Math.round(value)));
  const total = circuitSeconds(main);
  // 중간에 그만둔 때(초) — 어느 방식이든 그만둔 자리까지가 기록이다
  const stopped = whole(score.stoppedAtSecond, total);
  const rounds = { rounds: whole(score.rounds, 999) ?? 0, extraReps: whole(score.extraReps, 999) ?? 0 };
  if (main.format === 'amrap') {
    return { ...base, ...rounds, ...(stopped !== undefined ? { stoppedAtSecond: stopped } : {}) };
  }
  if (main.format === 'forTime') {
    const cap = main.minutes * 60;
    if (stopped !== undefined) return { ...base, seconds: stopped, capped: true, stoppedAtSecond: stopped, ...rounds };
    const seconds = whole(score.seconds, cap) ?? cap;
    const capped = Boolean(score.capped) || seconds >= cap;
    return { ...base, seconds, capped, ...(capped ? rounds : {}) };
  }
  const completed = score.completed !== false && stopped === undefined;
  return { ...base, completed, ...(completed ? {} : { stoppedAtSecond: stopped ?? 0 }) };
}

/** 결과에 붙는 길이 · 근력 파트 · 두 번째 블록 · 유산소 분 — 길이를 고른 서킷만(예전 모양은 그대로) */
function circuitBlockFields(session: CircuitSession, blocks: CircuitBlocks): Partial<CircuitResult> {
  const out: Partial<CircuitResult> = {};
  if (session.length) out.length = session.length;
  if (session.length || session.strength) out.totalMinutes = session.totalMinutes;
  const strength = (blocks.strength ?? [])
    .filter((lift) => lift.sets.length > 0)
    .map((lift) => ({ exerciseId: lift.exerciseId, name: lift.name, sets: lift.sets.map((set) => ({ weightKg: set.weightKg, reps: set.reps })) }));
  if (strength.length > 0) out.strength = strength;
  if (session.extra && (session.length || session.extra.kind !== 'core')) {
    out.extra = {
      kind: session.extra.kind ?? 'core', title: session.extra.title, minutes: session.extra.minutes,
      done: Boolean(blocks.extraDone), moves: session.extra.moves.map((move) => `${move.name} ${move.display}`),
    };
  }
  if (session.cardioMinutes > 0) out.cardioMinutes = session.cardioMinutes;
  if (session.practice && (session.length || session.strength)) out.practice = { minutes: session.practice.minutes, done: Boolean(blocks.practiceDone) };
  const record = (block: CircuitExtra, done: boolean): CircuitBlockRecord => ({
    kind: block.kind ?? 'core', title: block.title, minutes: block.minutes, done, moves: block.moves.map((move) => `${move.name} ${move.display}`),
  });
  if (session.finisher) out.finisher = record(session.finisher, Boolean(blocks.finisherDone));
  if (session.closer) out.closer = record(session.closer, Boolean(blocks.closerDone));
  if (session.mode === 'hard') out.mode = 'hard';
  if (session.intensityStep) out.step = session.intensityStep;
  if (session.defaultScale && session.defaultScale !== 'base') out.defaultScale = session.defaultScale;
  if (blocks.painDay) out.painDay = true;
  if (blocks.swaps?.length) out.swaps = blocks.swaps.map((swap) => ({ from: swap.from, to: swap.to }));
  return out;
}

/** 무게 글 — 맨몸이면 "맨몸" */
function weightText(weightKg: number): string {
  return weightKg > 0 ? `${Math.round(weightKg * 100) / 100}kg` : '맨몸';
}

/** 근력 파트 한 동작 한 줄 — "고블릿 스쿼트 16kg × 8 · 8 · 8회" (무게가 바뀌었으면 세트마다 "16kg×8") */
export function strengthLogText(lift: CircuitStrengthLog): string {
  if (lift.sets.length === 0) return lift.name;
  const same = lift.sets.every((set) => set.weightKg === lift.sets[0]!.weightKg);
  if (same) return `${lift.name} ${weightText(lift.sets[0]!.weightKg)} × ${lift.sets.map((set) => set.reps).join(' · ')}회`;
  return `${lift.name} ${lift.sets.map((set) => `${weightText(set.weightKg)}×${set.reps}`).join(' · ')}`;
}

/**
 * 결과 화면 · 기록에 쓰는 블록 줄 — 길이, 근력 파트(동작마다), 동작 연습(했는가), 본 운동(방식 · 결과), 두 번째 블록.
 * 예전 기록(길이 없음)은 본 운동 한 줄만.
 */
export function circuitBlockLines(result: CircuitResult): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  for (const lift of result.strength ?? []) out.push({ label: '근력 파트', text: strengthLogText(lift) });
  if (result.practice) out.push({ label: '동작 연습', text: `${result.practice.minutes}분 · ${result.practice.done ? '끝까지' : '건너뜀'}` });
  const mainName = result.shape === 'chipper' ? CIRCUIT_SHAPE_NAMES_KO.chipper : CIRCUIT_FORMAT_NAMES_KO[result.format];
  out.push({ label: '본 운동', text: result.strengthOnly ? '하지 않음' : `${mainName} ${result.minutes}분 · ${circuitResultText(result)}` });
  for (const block of [result.finisher, result.extra, result.closer]) {
    if (block) out.push({ label: block.title, text: `${block.minutes}분 · ${block.done ? '끝까지' : '건너뜀'}` });
  }
  return out;
}

/** 기록 한 줄 — "7바퀴 + 12개" · "12분 34초" · "12분 끝까지"(결과 화면의 큰 숫자와 같은 말 — circuitScoreText) */
export function circuitResultText(result: Pick<CircuitResult, 'format' | 'rounds' | 'extraReps' | 'seconds' | 'capped' | 'completed' | 'stoppedAtSecond' | 'minutes'> & Partial<Pick<CircuitResult, 'strengthOnly' | 'strength'>>): string {
  if (result.strengthOnly) {
    const sets = (result.strength ?? []).reduce((sum, lift) => sum + lift.sets.length, 0);
    return `근력 파트만 · ${sets}세트`;
  }
  const rounds = (r: number | undefined, extra: number | undefined) => roundsText(r, extra);
  const stoppedAt = result.stoppedAtSecond === undefined ? '' : `${Math.max(1, Math.floor(result.stoppedAtSecond / 60))}분에서 멈춤`;
  if (result.format === 'amrap') return rounds(result.rounds, result.extraReps) + (stoppedAt ? ` · ${stoppedAt}` : '');
  if (result.format === 'forTime') {
    if (stoppedAt) return `${rounds(result.rounds, result.extraReps)} · ${stoppedAt}`;
    if (result.capped) return `제한 ${result.minutes}분 · ${rounds(result.rounds, result.extraReps)}`;
    return minutesSecondsText(result.seconds ?? 0);
  }
  if (result.completed === false) return stoppedAt || '1분에서 멈춤';
  return `${result.minutes}분 끝까지`;
}

/** 견줄 수 있는 숫자 하나 — 빨리 끝내기는 작을수록(제한에 닿으면 크게), 나머지는 클수록 좋다. */
function scoreOf(result: CircuitResult): number {
  if (result.format === 'amrap') return (result.rounds ?? 0) + (result.extraReps ?? 0) / 1000;
  if (result.format === 'forTime') return result.capped ? 100000 - (result.rounds ?? 0) * 100 - (result.extraReps ?? 0) / 10 : (result.seconds ?? 0);
  return result.completed === false ? (result.stoppedAtSecond ?? 0) : 100000;
}

export interface CircuitComparison {
  previous?: CircuitResult;
  trend?: 'better' | 'same' | 'worse';
  /** 지난번과 강도(쉽게 · 어렵게)가 다르다 */
  scaleChanged?: boolean;
  /** 같은 기본 서킷인데 지난번과 그날 강도(기본 · 빡세게)가 달라 견주지 않았다 */
  modeChanged?: boolean;
  /** 오늘이나 지난번에 다른 동작으로 바꾼 것이 있다 — 견주되 그렇다고 말한다 */
  swapped?: boolean;
  text: string;
}

/** 그날 강도 — 예전 기록은 기본 */
export function circuitResultMode(result: Pick<CircuitResult, 'mode'>): CircuitMode {
  return result.mode === 'hard' ? 'hard' : 'base';
}

/** 기록에 붙는 딱지 — "빡세게" */
export function circuitResultTags(result: Pick<CircuitResult, 'mode'>): string[] {
  return result.mode === 'hard' ? [CIRCUIT_MODE_LABELS_KO.hard] : [];
}

/** 견줄 때 붙는 덧말 */
export const SWAP_COMPARE_NOTE_KO = '다른 동작으로 바꾼 것이 있습니다';

/**
 * 같은 구성(기본 서킷 · 같은 동작 · 같은 길이)의 지난 기록과 견준다. 구성이 다르면 견주지 않는다 — 동작이 다르면
 * 바퀴 수를 견줘도 거짓말이 된다. 강도를 바꿨으면 숫자는 보여 주되 그렇다고 말한다.
 */
export function compareCircuit(current: CircuitResult, history: readonly CircuitResult[]): CircuitComparison {
  if (current.strengthOnly) return { text: '' };
  const mode = circuitResultMode(current);
  const earlier = history
    .filter((item) => item.id !== current.id && item.date <= current.date && !item.strengthOnly)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // 같은 것끼리만 — 같은 구성(동작 · 분량 · 방식)이고 그날 강도(기본 · 빡세게)도 같아야 한다
  const previous = earlier.find((item) => item.signature === current.signature && circuitResultMode(item) === mode);
  if (!previous) {
    const other = current.benchmark ? earlier.find((item) => item.benchmark === current.benchmark && circuitResultMode(item) !== mode) : undefined;
    if (other) {
      return {
        modeChanged: true,
        text: `지난번 ${withParticle(current.name, '은/는')} ${withParticle(CIRCUIT_MODE_LABELS_KO[circuitResultMode(other)], '으로/로')} 해서 오늘(${CIRCUIT_MODE_LABELS_KO[mode]})과 견주지 않습니다.`,
      };
    }
    return { text: current.benchmark ? `${current.name}는 4주 뒤에 다시 합니다. 그때 오늘과 견줘 드립니다.` : '' };
  }
  const now = scoreOf(current);
  const then = scoreOf(previous);
  const lower = current.format === 'forTime';
  const trend: CircuitComparison['trend'] = now === then ? 'same' : (lower ? now < then : now > then) ? 'better' : 'worse';
  const scaleChanged = Object.keys(current.scales).some((key) => (previous.scales[key] ?? 'base') !== current.scales[key]);
  const verdict = trend === 'better' ? '나아졌습니다' : trend === 'worse' ? '지난번보다 조금 못했습니다' : '같습니다';
  const swapped = Boolean(current.swaps?.length || previous.swaps?.length);
  return {
    previous, trend, scaleChanged, ...(swapped ? { swapped } : {}),
    text: `지난번 ${circuitResultText(previous)} → 오늘 ${circuitResultText(current)} — ${verdict}` +
      (scaleChanged ? ' (강도가 지난번과 다릅니다)' : '') + (swapped ? ` (${SWAP_COMPARE_NOTE_KO})` : ''),
  };
}

/** 기본 서킷 하나의 지난 기록 — 최근 것부터. */
export function benchmarkHistory(history: readonly CircuitResult[], number: number): CircuitResult[] {
  return history
    .filter((item) => item.benchmark === number && !item.strengthOnly)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/* ── 기록 숫자 · 견주는 한 줄 ─────────────────────────
   시간 안에 최대한은 바퀴 수, 빨리 끝내기는 걸린 시간이 그날의 기록이다. 결과 화면에 크게("7바퀴 + 5개" · "12분 40초"),
   같은 구성 · 같은 그날 강도의 지난 기록이 있으면 한 줄로 견준다("지난번보다 1바퀴 더" · "48초 빨라졌습니다"). */

/** 분 · 초 — "12분 40초" · "48초" · "13분" */
export function minutesSecondsText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r}초`;
  return r === 0 ? `${m}분` : `${m}분 ${r}초`;
}

/** 바퀴 · 개 — "7바퀴 + 5개" · "7바퀴" */
function roundsText(rounds: number | undefined, extra: number | undefined): string {
  return `${rounds ?? 0}바퀴${extra ? ` + ${extra}개` : ''}`;
}

/**
 * 결과 화면의 큰 숫자 — 시간 안에 최대한은 "7바퀴 + 5개", 빨리 끝내기는 "12분 40초"(제한 시간에 닿았으면 그때까지 한
 * "2바퀴 + 5개"). 1분마다 · 하고 쉬기 · 근력 파트만 한 날은 기록 숫자가 없다(null).
 */
export function circuitScoreText(result: Pick<CircuitResult, 'format' | 'rounds' | 'extraReps' | 'seconds' | 'capped'> & Partial<Pick<CircuitResult, 'strengthOnly'>>): string | null {
  if (result.strengthOnly) return null;
  if (result.format === 'amrap') return roundsText(result.rounds, result.extraReps);
  if (result.format === 'forTime') return result.capped ? roundsText(result.rounds, result.extraReps) : minutesSecondsText(result.seconds ?? 0);
  return null;
}

/**
 * 같은 구성의 지난 기록과 견주는 한 줄 — "지난번보다 1바퀴 더" · "지난번보다 3개 덜" · "48초 빨라졌습니다" · "12초 느려졌습니다" ·
 * "이번에는 제한 시간 안에 끝냈습니다" · "지난번과 같습니다". 기록 숫자가 없는 방식이면 null. previous는 compareCircuit이 고른 것.
 */
export function circuitScoreDelta(current: CircuitResult, previous: CircuitResult | undefined): string | null {
  if (!previous || current.strengthOnly || previous.strengthOnly || current.format !== previous.format) return null;
  const byRounds = (a: CircuitResult, b: CircuitResult): string => {
    const rounds = (a.rounds ?? 0) - (b.rounds ?? 0);
    if (rounds !== 0) return `지난번보다 ${Math.abs(rounds)}바퀴 ${rounds > 0 ? '더' : '덜'}`;
    const reps = (a.extraReps ?? 0) - (b.extraReps ?? 0);
    if (reps !== 0) return `지난번보다 ${Math.abs(reps)}개 ${reps > 0 ? '더' : '덜'}`;
    return '지난번과 같습니다';
  };
  if (current.format === 'amrap') return byRounds(current, previous);
  if (current.format !== 'forTime') return null;
  if (current.capped && previous.capped) return byRounds(current, previous);
  if (!current.capped && previous.capped) return '이번에는 제한 시간 안에 끝냈습니다';
  if (current.capped && !previous.capped) return '지난번에는 제한 시간 안에 끝냈습니다';
  const diff = (previous.seconds ?? 0) - (current.seconds ?? 0);
  if (diff === 0) return '지난번과 같습니다';
  return `${minutesSecondsText(Math.abs(diff))} ${diff > 0 ? '빨라졌습니다' : '느려졌습니다'}`;
}

/** 둘 중 더 나은 기록인가 — 빨리 끝내기는 작을수록, 나머지는 클수록 */
function beats(a: CircuitResult, b: CircuitResult): boolean {
  return a.format === 'forTime' ? scoreOf(a) < scoreOf(b) : scoreOf(a) > scoreOf(b);
}

export interface CircuitRecordBook {
  /** 기본 서킷마다 — 지난번 · 같은 구성(같은 그날 강도) 중 가장 좋은 것 · 한 번 수 */
  benchmarks: { number: 1 | 2 | 3; last: CircuitResult; best: CircuitResult; count: number }[];
  /** 최근 기록이 남는 서킷(시간 안에 최대한 · 빨리 끝내기, 기본 서킷 빼고) — 최근 것부터 */
  recent: CircuitResult[];
}

/**
 * 서킷 기록 한 곳 — 기본 서킷 1 · 2 · 3의 지난번과 최고, 최근 바퀴 수 · 걸린 시간 기록. 최고는 지난번과 같은 구성 ·
 * 같은 그날 강도끼리만 고른다(동작이 다르면 숫자를 견줘도 거짓말이다).
 */
export function circuitRecordBook(history: readonly CircuitResult[], recentLimit = 5): CircuitRecordBook {
  const benchmarks: CircuitRecordBook['benchmarks'] = [];
  for (const number of [1, 2, 3] as const) {
    const list = benchmarkHistory(history, number);
    if (list.length === 0) continue;
    const last = list[0]!;
    const mode = circuitResultMode(last);
    const best = list
      .filter((item) => item.signature === last.signature && circuitResultMode(item) === mode)
      .reduce((top, item) => (beats(item, top) ? item : top), last);
    benchmarks.push({ number, last, best, count: list.length });
  }
  const recent = history
    .filter((item) => !item.benchmark && !item.strengthOnly && (item.format === 'amrap' || item.format === 'forTime'))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .slice(0, Math.max(0, recentLimit));
  return { benchmarks, recent };
}

/* ── 같은 서킷 다시 하기(다시 도전) ─────────────────────
   시간 안에 최대한 · 빨리 끝내기를 한 뒤 다른 날 같은 본 운동을 그대로 다시 해서 숫자를 견준다. 기록(CircuitResult)만으로는
   본 운동을 되살릴 수 없어(동작 한 줄 글뿐이다) 마친 서킷의 본 운동을 이 폰에 따로 남긴다(앱의 circuitSpecs — 서버 설정
   묶음에 싣지 않는다). 남긴 것이 있는 기록에만 "같은 서킷 다시 하기"가 뜬다. */

export interface CircuitRetrySpec extends CircuitRetry {
  /** 기본 서킷이면 그 번호 — 다시 해도 같은 기본 서킷 기록으로 남는다 */
  benchmark: 1 | 2 | 3 | null;
  /** 그때 고른 길이(30 · 45 · 60 · 75분) */
  length?: CircuitLength;
  /** 그날 강도 — 빡세게로 했으면 오늘도 빡세게를 고를 수 있을 때만 다시 한다 */
  mode: CircuitMode;
  /** 그때 강도 단계(근력 파트 · 뒤 블록의 분량) */
  step: number;
}

/** 마친 서킷에서 다시 하기에 남길 것 — 시간 안에 최대한 · 빨리 끝내기(근력 파트만 한 날 빼고)만. 아니면 null */
export function circuitRetrySpec(session: Pick<CircuitSession, 'main' | 'benchmark' | 'length' | 'mode' | 'intensityStep'>, result: Pick<CircuitResult, 'format' | 'signature' | 'strengthOnly'>): CircuitRetrySpec | null {
  if (result.strengthOnly || (result.format !== 'amrap' && result.format !== 'forTime')) return null;
  if (!session.main || session.main.format !== result.format || !session.main.movements.length) return null;
  return {
    main: JSON.parse(JSON.stringify(session.main)) as CircuitMain,
    signature: result.signature,
    benchmark: session.benchmark ?? null,
    ...(session.length ? { length: session.length } : {}),
    mode: circuitModeOf(session.mode),
    step: Math.round(session.intensityStep ?? 0),
  };
}

const MOVE_UNITS: readonly string[] = ['reps', 'seconds', 'meters', 'calories', 'minutes'];
const SLOTS: readonly string[] = ['squat', 'lunge', 'hinge', 'push', 'press', 'pull', 'core', 'engine'];

function readMove(raw: unknown): CircuitMove | null {
  if (!raw || typeof raw !== 'object') return null;
  const move = raw as Record<string, unknown>;
  if (typeof move.exerciseId !== 'string' || typeof move.name !== 'string' || typeof move.display !== 'string') return null;
  if (typeof move.amount !== 'number' || !Number.isFinite(move.amount) || move.amount < 0 || move.amount > 10000) return null;
  if (!MOVE_UNITS.includes(move.unit as string)) return null;
  if (move.cardio !== undefined && !circuitCardioById(String(move.cardio))) return null;
  if (!move.cardio && !exerciseById(move.exerciseId)) return null;
  return move as unknown as CircuitMove;
}

/** 이 폰에 남긴 다시 하기를 믿을 수 있는 모양으로 읽는다 — 틀리면 null(그 기록에는 다시 하기가 뜨지 않는다) */
export function readCircuitRetrySpec(value: unknown): CircuitRetrySpec | null {
  if (!value || typeof value !== 'object') return null;
  const spec = value as Record<string, unknown>;
  const main = spec.main as Record<string, unknown> | undefined;
  if (!main || typeof main !== 'object' || typeof spec.signature !== 'string') return null;
  if (main.format !== 'amrap' && main.format !== 'forTime') return null;
  if (!['rounds', 'ladder', 'chipper'].includes(main.shape as string)) return null;
  if (typeof main.minutes !== 'number' || !(main.minutes > 0) || main.minutes > 120) return null;
  if (!Array.isArray(main.movements) || main.movements.length === 0 || main.movements.length > 12) return null;
  for (const raw of main.movements) {
    const item = raw as Record<string, unknown> | null;
    const scales = item && (item.scales as Record<string, unknown> | undefined);
    if (!item || !SLOTS.includes(item.slot as string) || !scales || !readMove(scales.base)) return null;
    if ((scales.easy !== undefined && !readMove(scales.easy)) || (scales.hard !== undefined && !readMove(scales.hard))) return null;
  }
  if (main.bookend !== undefined && !readMove(main.bookend)) return null;
  const benchmark = spec.benchmark === 1 || spec.benchmark === 2 || spec.benchmark === 3 ? spec.benchmark : null;
  return {
    main: main as unknown as CircuitMain,
    signature: spec.signature,
    benchmark,
    ...(CIRCUIT_LENGTHS.includes(spec.length as CircuitLength) ? { length: spec.length as CircuitLength } : {}),
    mode: circuitModeOf(spec.mode),
    step: typeof spec.step === 'number' && Number.isFinite(spec.step) ? clamp(Math.round(spec.step), MIN_INTENSITY_STEP, MAX_INTENSITY_STEP) : 0,
  };
}

/**
 * 오늘 그 본 운동을 그대로 할 수 있는가 — 단계 규칙이 그 방식을 허락하고, 동작마다 오늘 기구 · 아픈 곳 · 단계로 할 수 있고
 * (유산소 동작은 그 기구가 있고), 풀업은 할 수 있다고 보였을 때. 아니면 다시 하기를 내놓지 않는다.
 */
export function circuitRetryOk(input: CircuitInput, main: CircuitMain): boolean {
  if (!main || !Array.isArray(main.movements) || main.movements.length === 0) return false;
  const fixed = allowedFormat(input.level, Math.max(0, Math.trunc(input.weekIndex ?? 0)), main.format, main.shape);
  if (fixed.format !== main.format || fixed.shape !== main.shape) return false;
  const pool = poolFor(input);
  const cardio = new Set<string>(circuitCardioOptions(input).map((item) => item.id));
  const moves = [...main.movements.map((item) => item.scales?.base), ...(main.bookend ? [main.bookend] : [])];
  return moves.every((move) => Boolean(move) && (move!.cardio ? cardio.has(move!.cardio) : pool.ok(move!.exerciseId)));
}

/** 저장소에서 읽은 기록이 모양이 맞는가 — 백업 · 동기화로 들어온 것을 믿지 않는다. */
export function isCircuitResult(value: unknown): value is CircuitResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
    typeof item.name === 'string' && typeof item.signature === 'string' &&
    ['amrap', 'emom', 'forTime', 'intervals'].includes(item.format as string) &&
    typeof item.minutes === 'number' && item.minutes > 0 && item.minutes <= 120;
}

/* ── 강도 단계 — 사람마다 ─────────────────────────
   "엄청 힘들지는 않던데" — 같은 서킷이 누구에게는 쉽다. 끝에 한 번 묻는 답(쉬웠어요 · 적당했어요 · 힘들었어요 · 너무 힘들었어요)과
   기록(지난번보다 바퀴가 훨씬 많다 · 제한 시간보다 훨씬 빨리 끝냈다 · 동작 대부분을 어렵게로 했다)으로 다음 서킷의 강도 단계를
   정한다. -2~+3, 처음은 0. 천천히 오른다(적당했어요 세 번이면 한 칸 — 횟수를 다 채우면 무게를 올리는 것과 같은 방식).
   아픈 날 · 중간에 그만둔 날은 올리지 않는다. 초보는 처음 4주 동안 +1까지. 이 폰의 기록으로만 계산한다. */

export type CircuitIntensityReason = 'easy' | 'record' | 'steady' | 'tooHard';

export interface CircuitIntensityState {
  step: number;
  /** 지금 단계의 상한(단계 · 주) */
  cap: number;
  /** 마지막으로 센 기록이 단계를 바꿨으면 — 바꾸기 전 단계 · 까닭 · 그 기록 */
  changed?: { from: number; reason: CircuitIntensityReason; date: string; id: string };
}

export interface CircuitIntensityOptions {
  level: TrainingLevel;
  /** 시작한 날 — 초보의 처음 4주. 없으면 첫 서킷 날 */
  startedOn?: string;
  /** 오늘 — 오늘 상한으로 한 번 더 자른다 */
  today?: string;
  /** "강도 되돌리기" — 이 날(그날의 ids까지) 이전 기록은 세지 않는다 */
  reset?: { date: string; ids?: readonly string[] } | null;
}

/** 단계 상한 — 초보는 처음 4주 +1, 그 뒤 +2. 중급부터 +3 */
export function intensityCap(level: TrainingLevel, weekIndex: number): number {
  if (level === 'beginner') return weekIndex < 4 ? 1 : 2;
  return MAX_INTENSITY_STEP;
}

/** 적당했어요가 이만큼 이어지면 한 칸 */
export const STEADY_RUN = 3;

const SCALE_RANK: Readonly<Record<CircuitScale, number>> = { easy: 0, base: 1, hard: 2 };

/** 본 운동을 끝까지 하지 않았다 — 근력 파트만 · 그만하기 */
function stoppedEarly(result: CircuitResult): boolean {
  return Boolean(result.strengthOnly) || result.stoppedAtSecond !== undefined || result.completed === false;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

/**
 * 기록이 "쉬웠다"고 말하는가 — 시간 안에 최대한은 같은 구성(같은 그날 강도) 지난번보다 바퀴가 25% 이상(1바퀴 이상) 많다,
 * 빨리 끝내기는 제한 시간의 65% 안에 끝냈다, 또는 동작 대부분(절반 넘게)을 처음 눌린 강도보다 어렵게 했다.
 */
export function circuitBeatSignal(result: CircuitResult, earlier: readonly CircuitResult[]): boolean {
  if (stoppedEarly(result)) return false;
  const keys = Object.keys(result.scales);
  const start = SCALE_RANK[result.defaultScale ?? 'base'];
  if (keys.length > 0 && keys.filter((key) => SCALE_RANK[result.scales[key]!] > start).length * 2 > keys.length) return true;
  if (result.format === 'forTime') return !result.capped && result.seconds !== undefined && result.seconds <= result.minutes * 60 * 0.65;
  if (result.format === 'amrap') {
    const previous = [...earlier].reverse().find((item) => item.signature === result.signature && item.format === 'amrap' &&
      circuitResultMode(item) === circuitResultMode(result) && !stoppedEarly(item) && item.id !== result.id);
    if (!previous) return false;
    const now = result.rounds ?? 0;
    const then = previous.rounds ?? 0;
    return now >= then + 1 && now >= then * 1.25;
  }
  return false;
}

/**
 * 다음 서킷의 강도 단계(-2~+3)와 마지막 기록이 그것을 바꿨는지.
 *   · 쉬웠어요 +1 · 적당했어요는 그대로(이 단계에서 세 번 이어지면 +1) · 힘들었어요 그대로 · 너무 힘들었어요 -1 · 안 고름은 그대로
 *   · 기록이 쉬웠다고 말하면(circuitBeatSignal) 쉬웠어요처럼 센다 — 한 번에 +1까지. 힘들었어요 · 너무 힘들었어요라고 했으면 답이 먼저다
 *   · 아픈 날 · 중간에 그만둔 날은 올리지 않는다(너무 힘들었어요의 -1은 그대로)
 *   · 상한: 초보는 처음 4주 +1(그 뒤 +2), 중급부터 +3
 */
export function circuitIntensity(history: readonly CircuitResult[], options: CircuitIntensityOptions): CircuitIntensityState {
  const all = history.filter(isCircuitResult).map((item, at) => ({ item, at }))
    .sort((a, b) => (a.item.date < b.item.date ? -1 : a.item.date > b.item.date ? 1 : a.at - b.at))
    .map(({ item }) => item);
  const reset = options.reset;
  const counted = reset ? all.filter((item) => item.date > reset.date || (item.date === reset.date && !(reset.ids ?? []).includes(item.id))) : all;
  const start = options.startedOn ?? all[0]?.date ?? options.today;
  const weekOf = (date: string) => (start ? Math.max(0, Math.floor(daysBetween(start, date) / 7)) : 99);
  let step = 0;
  let steady = 0;
  let changed: CircuitIntensityState['changed'];
  const seen: CircuitResult[] = [];
  for (const result of counted) {
    const answer = result.intensity;
    const blocked = Boolean(result.painDay) || stoppedEarly(result);
    let delta = 0;
    let reason: CircuitIntensityReason | null = null;
    if (answer === 'tooHard') { delta = -1; reason = 'tooHard'; steady = 0; }
    else if (blocked || answer === 'hard') steady = 0;
    else if (answer === 'easy') { delta = 1; reason = 'easy'; }
    else if (circuitBeatSignal(result, [...all.filter((item) => item.date < result.date), ...seen])) { delta = 1; reason = 'record'; }
    else if (answer === 'right') {
      steady += 1;
      if (steady >= STEADY_RUN) { delta = 1; reason = 'steady'; }
    }
    const cap = intensityCap(options.level, weekOf(result.date));
    // 상한 위에 있으면(단계를 바꿨다) 더 오르지만 않는다 — 내리는 것은 그대로
    const next = clamp(step + delta, MIN_INTENSITY_STEP, Math.max(cap, step));
    changed = next !== step && reason ? { from: step, reason, date: result.date, id: result.id } : undefined;
    if (next !== step) steady = 0;
    step = next;
    seen.push(result);
  }
  const cap = intensityCap(options.level, weekOf(options.today ?? all[all.length - 1]?.date ?? start ?? '2000-01-01'));
  const capped = Math.min(step, cap);
  if (changed && capped === changed.from) changed = undefined;
  return { step: capped, cap, ...(changed ? { changed } : {}) };
}

/** 다음 서킷의 강도 단계(-2~+3) */
export function circuitIntensityLevel(history: readonly CircuitResult[], options: CircuitIntensityOptions): number {
  return circuitIntensity(history, options).step;
}

/** 카드의 한 줄 — 지난번 기록이 단계를 바꿨을 때만 */
export const INTENSITY_LINES_KO: Readonly<Record<CircuitIntensityReason, string>> = {
  easy: '지난번 쉬웠다고 하셔서 오늘은 조금 더 세게 짰습니다',
  record: '지난번 기록이 좋아서 오늘은 조금 더 세게 짰습니다',
  steady: '세 번 이어서 적당했다고 하셔서 오늘은 조금 더 세게 짰습니다',
  tooHard: '지난번 많이 힘드셨다고 하셔서 오늘은 조금 가볍게 짰습니다',
};

/** 오늘 카드에 쓸 한 줄 — 단계를 바꾼 기록이 오늘보다 앞일 때(오늘 이미 했으면 그 다음 서킷 이야기라 쓰지 않는다) */
export function circuitIntensityLine(state: CircuitIntensityState, today?: string): string | null {
  if (!state.changed || state.changed.from === state.step) return null;
  if (today && state.changed.date >= today) return null;
  return INTENSITY_LINES_KO[state.changed.reason];
}

/** 끝나고 고른 강도를 기록에 — 다시 고르면 바꾼다 */
export function withCircuitIntensity(result: CircuitResult, answer: CircuitIntensity): CircuitResult {
  return { ...result, intensity: answer };
}

/* ── 빡세게 — 고른 사람만, 안전장치를 지키며 ───────────
   크로스핏도 잘하는 곳은 사람마다 세기를 맞춘다. 날마다 실패까지 밀면 처음 하는 사람이 다친다(횡문근융해증까지). 그래서:
   · 중급부터, 또는 서킷을 6번 마치고 최근 2주에 아픈 날이 없을 때만 고를 수 있다
   · 지난번이 "너무 힘들었어요"였거나 오늘 아프다고 적었으면 그날은 기본으로(왜 그런지 한 줄)
   · 7일에 3번까지 — 넘으면 기본
   · 기술 · 무거운 동작을 실패까지 하지 않고, 지친 채 무겁게 엉덩이를 접지 않는 원래 규칙은 그대로다 */

export const HARD_MIN_CIRCUITS = 6;
/** 하루 두 번째 서킷(오늘 근력 운동을 한 날) — 빡세게를 못 고르는 까닭 한 줄 */
export const SECOND_CIRCUIT_BASE_KO = '오늘 근력 운동을 해서 기본 강도로 합니다';
export const HARD_PAIN_FREE_DAYS = 14;
export const HARD_PER_WEEK = 3;

export interface CircuitHardGate {
  /** 고를 수 있는가(끄면 화면에 흐리게 + why) */
  available: boolean;
  why?: string;
  /** 오늘 실제로 하는 강도 — 골랐어도 안전장치에 걸리면 기본 */
  mode: CircuitMode;
  /** 골랐는데 기본으로 돌린 까닭 한 줄 */
  note?: string;
  /** 최근 7일 빡세게 횟수 */
  recent: number;
}

export function circuitHardGate(input: {
  level: TrainingLevel;
  history: readonly CircuitResult[];
  /** 아프다고 적은 날(점수 1 이상) — 이 폰의 체크인 */
  painDays: readonly string[];
  today: string;
  painToday: boolean;
  wanted: CircuitMode;
  /** 오늘 근력 운동을 이미 했다 — 하루 두 번째 운동으로 하는 서킷(dayParts.ts). 빡세게는 없다 */
  strengthToday?: boolean;
}): CircuitHardGate {
  const done = input.history.filter((item) => isCircuitResult(item) && !stoppedEarly(item)).length;
  const sorePast = input.painDays.some((date) => date <= input.today && daysBetween(date, input.today) < HARD_PAIN_FREE_DAYS);
  const available = !input.strengthToday && (input.level !== 'beginner' || (done >= HARD_MIN_CIRCUITS && !sorePast && !input.painToday));
  const why = available ? undefined
    : input.strengthToday ? SECOND_CIRCUIT_BASE_KO
      : done < HARD_MIN_CIRCUITS ? `서킷을 ${HARD_MIN_CIRCUITS}번 마치면 고를 수 있습니다 (지금 ${done}번)`
        : '최근 2주 안에 아픈 날이 있어 아직 고를 수 없습니다';
  const recent = input.history.filter((item) => item.mode === 'hard' && item.date <= input.today && daysBetween(item.date, input.today) < 7).length;
  const base = { available, ...(why ? { why } : {}), recent };
  if (input.wanted !== 'hard' || !available) return { ...base, mode: 'base' };
  const last = [...input.history].filter(isCircuitResult).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).pop();
  if (input.painToday) return { ...base, mode: 'base', note: '오늘 아픈 곳이 있어 기본으로 합니다' };
  if (last?.intensity === 'tooHard') return { ...base, mode: 'base', note: '지난번 너무 힘드셨다고 하셔서 오늘은 기본으로 합니다' };
  if (recent >= HARD_PER_WEEK) return { ...base, mode: 'base', note: `최근 7일에 빡세게를 ${recent}번 했습니다. 오늘은 기본으로 합니다` };
  return { ...base, mode: 'hard' };
}

/* ── 다른 동작으로 바꾸기 ─────────────────────────
   동작이 아프거나 맞지 않으면(운동 중 ⋯) 같은 자리(무릎 굽히기 · 밀기 · 당기기 …)의 다른 동작으로 그 자리에서 바꾼다 —
   한 구역 안에서, 단계 · 아픈 곳 · 뛰기 규칙을 지키며, 같은 배수로. 바꾼 것은 기록에 남는다. 한자리 서킷은 준비물을 이미
   모아 두고 시작해서 "기구가 차 있어요"는 따로 두지 않는다 — 기구가 아예 없으면 "이 기구가 없어요"(circuitRefit). */

/**
 * 이 동작 대신 할 것 — 같은 자리의 한 구역 안 동작(본 운동에 없는 것). 없으면 null.
 * loose: 기구가 없어 바꿀 때(circuitRefit) — 같은 자리에 다른 동작이 없으면 그 동작의 쉬운 · 어려운 판(케틀벨 스윙 → 덤벨 힙 쓰러스트 ·
 * 글루트 브릿지)도 받는다. 다른 동작 자리에 이미 있는 것만 피한다.
 */
export function circuitSwapOption(input: CircuitInput, session: Pick<CircuitSession, 'main'>, key: string, skip: readonly string[] = [], loose = false): CircuitMovement | null {
  const main = session.main;
  const item = main.movements.find((movement) => movement.scales.base.exerciseId === key);
  if (!item) return null;
  const pool = zonePool(poolFor(input), circuitZone(input));
  const others = loose ? main.movements.filter((movement) => movement !== item) : main.movements;
  const used = new Set(others.flatMap((movement) => (loose ? [movement.scales.base.exerciseId] : CIRCUIT_SCALES.map((scale) => movement.scales[scale].exerciseId))));
  const list = loose ? [...new Set([...(EASIER[key] ?? []), ...SLOT_MOVES[item.slot], ...(HARDER[key] ?? [])])] : SLOT_MOVES[item.slot];
  const candidates = list.filter((id) => id !== key && !used.has(id) && !skip.includes(id) && (loose || !sameMove(id, key)) && pool.ok(id));
  const id = candidates[0];
  if (!id) return null;
  const exercise = pool.get(id)!;
  const scales = scalesFor(exercise, item.slot, input.level, pool, item.factor ?? 1);
  return {
    slot: item.slot,
    scales: shapeScales(scales, item.slot, { format: main.format, shape: main.shape, workSeconds: main.workSeconds, adapt: main.adapt, level: input.level, factor: item.factor }),
    factor: item.factor,
  };
}

/** 본 운동의 한 동작을 바꾼 서킷 — 이름 · 방식 · 견주는 열쇠(signature)는 그대로(견줄 때 바꿨다고 말한다) */
export function circuitWithSwap(session: CircuitSession, key: string, movement: CircuitMovement): CircuitSession {
  const movements = session.main.movements.map((item) => (item.scales.base.exerciseId === key ? movement : item));
  return { ...session, main: { ...session.main, movements } };
}

/* ── 없는 기구가 있어요 ─────────────────────────────
   "서킷에서 케틀벨 이런 게 없을 수 있잖아" — 등록할 때 고른 유형(대형 · 프랜차이즈는 기구 전부)이 실제와 다를 수 있다.
   서킷이 쓰는 기구를 한 장에 보여 주고(본 운동 준비물 + 본 운동 밖의 기계), 없다고 누른 것은 앱이 내 헬스장 기구에서
   빼고(근력 운동도 같이 바뀐다) 다시 짠다. 본 운동 중이면 그 자리에서 동작만 바꾼다(circuitRefit). */

export interface CircuitGearItem {
  /** 기구 목록 id — "없어요"를 누르면 이것을 뺀다 */
  id: string;
  /** 짧은 이름 — "케틀벨" · "벤치" · "러닝머신" */
  name: string;
  /** 어디에 쓰는가 — "본 운동" · "몸 풀기" · "근력 파트" · "시작과 끝" · 블록 이름(쓰는 차례로) */
  where: string[];
  /** 본 운동 준비물(한자리에 모아 둘 것)인가 */
  kit: boolean;
}

/** 서킷 화면의 짧은 기구 이름 — 준비물 줄과 같은 말(덤벨 · 케틀벨 · 벤치 · 케이블 · 밴드 · 앱 휠). 없으면 기구 목록 이름 */
const GEAR_NAMES_KO: Readonly<Record<string, string>> = {
  dumbbells: '덤벨', kettlebells: '케틀벨', 'bench-flat': '벤치', 'bench-incline': '조절식 벤치', 'cable-station': '케이블',
  'resistance-bands': '밴드', 'ab-wheel': '앱 휠', 'suspension-trainer': 'TRX', 'plyo-box': '스텝 박스', 'power-rack': '파워랙',
  'pull-up-bar': '풀업 바', 'captains-chair': '니 레이즈대', 'foam-roller': '폼롤러',
  treadmill: '러닝머신', 'stair-climber': '천국의 계단', 'rowing-machine': '로잉머신', 'stationary-bike': '실내 자전거', 'elliptical-machine': '일립티컬',
  'air-bike-machine': '에어바이크',
};

/** 준비물 차례 — 카드의 준비물 줄과 같은 차례로 먼저 */
const GEAR_KIT_ORDER: readonly string[] = ['dumbbells', 'kettlebells', 'bench-flat', 'bench-incline', 'cable-station', 'resistance-bands', 'ab-wheel', 'pull-up-bar'];

export function circuitGearName(id: string): string {
  return GEAR_NAMES_KO[id] ?? equipmentItem(id)?.name ?? id;
}

/** 시작과 끝(빨리 끝내기) — 어디에 쓰는지 줄에 */
const BOOKEND_WHERE_KO = '시작과 끝';

/**
 * 오늘 서킷이 쓰는 기구 — 본 운동(처음 눌린 강도의 동작) · 전력 마무리의 준비물을 먼저(덤벨 · 케틀벨 · 벤치 · 케이블 ·
 * 밴드 · 앱 휠 차례), 그다음 본 운동 밖에서 쓰는 것(근력 파트의 덤벨 · 기계, 몸 풀기의 러닝머신, 시작과 끝, 두 번째 블록의 유산소 기계).
 * 매트(맨몸 공간)는 늘 있다고 보고 넣지 않는다. equipmentIds는 지금 내 헬스장 기구 — 그중 그 동작을 열어 주는 기구를 센다.
 */
export function circuitGear(session: CircuitSession, equipmentIds: readonly string[]): CircuitGearItem[] {
  const owned = [...equipmentIds];
  const has = new Set(owned);
  const rows = new Map<string, CircuitGearItem>();
  const add = (id: string, where: string, kit: boolean) => {
    if (id === 'floor' || !has.has(id)) return;
    const row = rows.get(id) ?? { id, name: circuitGearName(id), where: [], kit: false };
    if (!row.where.includes(where)) row.where.push(where);
    if (kit) row.kit = true;
    rows.set(id, row);
  };
  const addMove = (move: Pick<CircuitMove, 'exerciseId' | 'cardio'>, where: string, kit = false) => {
    if (move.cardio) {
      const item = circuitCardioById(move.cardio);
      if (item?.equipmentId) add(item.equipmentId, where, false);
      return;
    }
    for (const id of satisfyingEquipment(move.exerciseId, owned)) add(id, where, kit);
  };
  // 몸 풀기 — 기계로 시작 · 폼롤러(그 동작이 필요로 하는 것 중 내 헬스장에 있는 첫 번째)
  for (const step of session.warmup as readonly MobilityStep[]) {
    const need = (step.needs ?? []).find((id) => has.has(id));
    if (need) add(need, '몸 풀기', false);
  }
  for (const lift of session.strength?.lifts ?? []) addMove({ exerciseId: lift.exerciseId }, '근력 파트');
  const scale = session.defaultScale ?? 'base';
  const zoned = Boolean(session.zone);
  for (const item of session.main.movements) addMove(item.scales[scale] ?? item.scales.base, '본 운동', zoned);
  if (session.main.bookend) addMove(session.main.bookend, BOOKEND_WHERE_KO);
  for (const block of [session.finisher, session.extra, session.closer]) {
    for (const move of block?.moves ?? []) addMove(move, block!.title, zoned && block === session.finisher);
  }
  // 본 운동 준비물이 먼저(준비물 줄 차례), 그다음 나머지 — 덤벨 · 벤치 같은 작은 기구가 앞, 기계는 쓰는 차례로
  const rank = (row: CircuitGearItem) => (row.kit ? 0 : 100) + (GEAR_KIT_ORDER.includes(row.id) ? GEAR_KIT_ORDER.indexOf(row.id) : GEAR_KIT_ORDER.length);
  const list = [...rows.values()];
  return list.map((row, at) => ({ row, at })).sort((a, b) => rank(a.row) - rank(b.row) || a.at - b.at).map(({ row }) => row);
}

/** 이 동작에 쓰는 기구(매트 빼고) — 지금 기구 중 그 동작을 열어 주는 것. 맨몸 동작 · 맨몸 유산소는 빈 목록 */
export function circuitMoveGear(move: Pick<CircuitMove, 'exerciseId' | 'cardio'>, equipmentIds: readonly string[]): string[] {
  if (move.cardio) {
    const item = circuitCardioById(move.cardio);
    return item?.equipmentId && equipmentIds.includes(item.equipmentId) ? [item.equipmentId] : [];
  }
  return satisfyingEquipment(move.exerciseId, equipmentIds).filter((id) => id !== 'floor');
}

/** 이 동작을 지금 기구로 할 수 있는가 — 기구만 본다(아픈 곳 · 단계는 짤 때 이미 봤다) */
function gearOk(move: Pick<CircuitMove, 'exerciseId' | 'cardio'>, owned: ReadonlySet<string>): boolean {
  if (move.cardio) {
    const item = circuitCardioById(move.cardio);
    return !item?.equipmentId || owned.has(item.equipmentId);
  }
  return requirementsMet(move.exerciseId, owned);
}

/**
 * 기구를 뺀 뒤(이 기구가 없어요) 이미 시작한 서킷을 그 자리에서 고친다 — 시계 · 방식 · 이름 · 견주는 열쇠는 그대로.
 *   · 본 운동: 이제 못 하는 동작은 같은 자리의 다른 동작으로(circuitSwapOption — 새 기구의 한 구역 안), 동작은 되는데
 *     쉽게 · 어렵게만 못 하면 그 동작의 강도 셋을 다시 짠다. 바꿀 것이 없으면 그대로 둔다.
 *   · 시작과 끝의 유산소 기계가 빠졌으면 뺀다.
 *   · 아직 안 한 뒤 블록(전력 마무리 · 두 번째 · 몸통)이 빠진 기구를 쓰면 새로 짠 것(fresh)의 같은 블록으로.
 *   · 준비물 · 한자리 종류도 새 기구로.
 * input은 기구를 뺀 새 목록으로 만든 것이다. 바꾼 동작(기본 동작 id → 새 동작 id)을 같이 돌려준다 — 기록의 swaps.
 */
export function circuitRefit(input: CircuitInput, session: CircuitSession, fresh?: CircuitSession | null): { session: CircuitSession; swaps: { from: string; to: string }[] } {
  const owned = new Set(input.equipmentIds ?? COMMON_EQUIPMENT_IDS);
  const zone = circuitZone(input);
  const pool = zonePool(poolFor(input), zone);
  const swaps: { from: string; to: string }[] = [];
  let current = session;
  for (const item of session.main.movements) {
    const key = item.scales.base.exerciseId;
    if (!gearOk(item.scales.base, owned)) {
      const skip = swaps.map((swap) => swap.from);
      const other = circuitSwapOption(input, current, key, skip) ?? circuitSwapOption(input, current, key, skip, true);
      if (!other) continue;
      current = circuitWithSwap(current, key, other);
      swaps.push({ from: key, to: other.scales.base.exerciseId });
      continue;
    }
    if (CIRCUIT_SCALES.every((scale) => gearOk(item.scales[scale], owned))) continue;
    // 기본 동작은 되고 쉽게 · 어렵게만 안 된다 — 그 동작의 강도 셋을 새 기구로 다시(가볍게 덧붙임은 지킨다)
    const exercise = exerciseById(key);
    if (!exercise) continue;
    const main = current.main;
    const scales = scalesFor(exercise, item.slot, input.level, pool, item.factor ?? 1);
    if ((item.scales.base.note ?? '').includes(LIGHT_NOTE_KO)) {
      for (const scale of ['easy', 'base'] as const) scales[scale] = { ...scales[scale], note: [scales[scale].note, LIGHT_NOTE_KO].filter(Boolean).join(' · ') };
    }
    const shaped = shapeScales(scales, item.slot, { format: main.format, shape: main.shape, workSeconds: main.workSeconds, adapt: main.adapt, level: input.level, factor: item.factor });
    if (!CIRCUIT_SCALES.every((scale) => gearOk(shaped[scale], owned))) continue;
    current = circuitWithSwap(current, key, { ...item, scales: shaped });
  }
  const main = { ...current.main };
  if (main.bookend && !gearOk(main.bookend, owned)) delete main.bookend;
  const blockOk = (block: CircuitExtra | null | undefined) => !block || block.moves.every((move) => gearOk(move, owned));
  const blocks: Partial<CircuitSession> = {};
  if (fresh) {
    if (!blockOk(current.finisher)) blocks.finisher = fresh.finisher ?? null;
    if (!blockOk(current.extra)) blocks.extra = fresh.extra ?? null;
    if (!blockOk(current.closer)) blocks.closer = fresh.closer ?? null;
  }
  const next: CircuitSession = { ...current, ...blocks, main };
  if (zone) {
    const scale = next.defaultScale ?? 'base';
    const kit = kitFor(zone, [...main.movements.map((item) => item.scales[scale]), ...(next.finisher?.moves ?? [])]);
    Object.assign(next, { zone: zone.kind, kit, setupSeconds: setupSecondsFor(kit) });
  }
  return { session: next, swaps };
}

/* ── 코치 말 ─────────────────────────────────────── */

/*
 * 서킷에서 새로 하는 말은 몇 가지뿐이다. 시작 · 절반 · 1분 남음 · 10초는 마무리 운동 말(ptSession의
 * finisherCueLine)을, 몸 풀기 · 스트레칭은 PT 말을, 동작 이름 · 숫자는 있는 조각을 그대로 쓴다.
 * 본 운동 시작은 속도 한마디(circuitPaceLine)가 "시작" 말을 대신한다 — 처음부터 세게인 날에 "처음에는 편하게"가
 * 나오지 않게.
 */
type ByStyle<T> = Readonly<Record<CoachStyle, T>>;

/** 방식을 말로 — 마무리 운동 소개(finisherIntroLine)와 같은 말이라 조각이 이미 있다 */
const FORMAT_SAID: Readonly<Record<CircuitFormat, string>> = {
  amrap: '시간 안에 최대한 많이',
  emom: '매 분 정해진 만큼',
  forTime: '빨리 끝내기',
  intervals: '하고 쉬기 반복',
};

const INTRO_HEAD: ByStyle<string> = {
  tough: '본 운동이다.',
  energetic: '이제 본 운동이에요!',
  gentle: '이제 본 운동입니다.',
  fun: '이제 본 게임이에요!',
};

const NEXT_HEAD: ByStyle<string> = {
  tough: '다음 동작.',
  energetic: '다음 동작이에요!',
  gentle: '다음 동작입니다.',
  fun: '다음 타자 나와요!',
};

export type CircuitMoment = 'thirtySec' | 'last' | 'done' | 'round';

const CIRCUIT_CUES: Readonly<Record<CircuitMoment, ByStyle<string>>> = {
  thirtySec: {
    tough: '30초 남았다. 끝까지 밀어.',
    energetic: '30초 남았어요! 힘내요!',
    gentle: '30초 남았습니다. 자세를 지키며 가세요.',
    fun: '30초 남았어요. 노래 한 소절이면 끝나요.',
  },
  last: {
    tough: '마지막이다. 다 쏟아.',
    energetic: '마지막이에요! 끝까지 가요!',
    gentle: '마지막입니다. 끝까지 차분하게 가세요.',
    fun: '마지막 판이에요! 박수 받을 준비 하세요.',
  },
  done: {
    tough: '끝! 잘 버텼다. 숨 골라.',
    energetic: '끝! 정말 잘했어요! 숨 고르세요.',
    gentle: '끝났습니다. 천천히 걸으며 숨을 고르세요.',
    fun: '끝! 살아남으셨어요. 숨 고르고 물 한 모금 해요.',
  },
  round: {
    tough: '좋아, 한 바퀴 더.',
    energetic: '한 바퀴 끝! 좋아요!',
    gentle: '한 바퀴 하셨습니다. 좋습니다.',
    fun: '한 바퀴 클리어! 다음 판 가요.',
  },
};

/** 본 운동 소개 — "이제 본 운동입니다. 시간 안에 최대한 많이, 12분." */
export function circuitIntroLine(style: CoachStyle, format: CircuitFormat, minutes: number): string {
  return `${INTRO_HEAD[style]} ${FORMAT_SAID[format]}, ${Math.max(1, Math.round(minutes))}분.`;
}

/** 말로 하는 단위 — 회 · 초 · 미터 · 칼로리 · 분 (화면은 "250m"이지만 말은 "250미터") */
const UNIT_SAID: Readonly<Record<CircuitUnit, string>> = { reps: '회', seconds: '초', meters: '미터', calories: '칼로리', minutes: '분' };

/** 말할 분량 — 이름 · 숫자 · 단위. 구간 안 개수(within)는 화면처럼 "개"("푸시업 8개" — 숫자 조각 "여덟 개"가 이미 있다) */
type SaidMove = Pick<CircuitMove, 'name' | 'amount' | 'unit'> & Partial<Pick<CircuitMove, 'within'>>;

function amountSaid(move: SaidMove): string {
  const unit = move.within && move.unit === 'reps' ? '개' : UNIT_SAID[move.unit] ?? '회';
  return `${move.name} ${Math.max(1, Math.round(move.amount))}${unit}`;
}

/**
 * 다음 동작 — "다음 동작입니다. 고블릿 스쿼트 12회." · "다음 동작입니다. 로잉 250미터." · 하고 쉬기의 개수는
 * "다음 동작입니다. 푸시업 8개." ("한쪽씩" · "20초 안에"는 화면에)
 */
export function circuitNextLine(style: CoachStyle, move: SaidMove): string {
  return `${NEXT_HEAD[style]} ${amountSaid(move)}.`;
}

const STRENGTH_HEAD: ByStyle<string> = {
  tough: '근력 파트다. 무게를 제대로 들어.',
  energetic: '근력 파트예요! 정확하게 들어 봐요!',
  gentle: '근력 파트입니다. 쉬면서 정확하게 드세요.',
  fun: '근력 파트예요. 오늘의 힘자랑 시간이에요.',
};

const FIRST_HEAD: ByStyle<string> = {
  tough: '첫 동작.',
  energetic: '첫 동작이에요!',
  gentle: '첫 동작입니다.',
  fun: '첫 타자 나와요!',
};

/** 근력 파트 시작 — "근력 파트입니다. 쉬면서 정확하게 드세요. 첫 동작입니다. 고블릿 스쿼트 8회." */
export function circuitStrengthIntroLine(style: CoachStyle, first: Pick<CircuitMove, 'name' | 'amount' | 'unit'>): string {
  return `${STRENGTH_HEAD[style]} ${FIRST_HEAD[style]} ${amountSaid(first)}.`;
}

const CARDIO_HEAD: ByStyle<string> = {
  tough: '유산소다.',
  energetic: '유산소 시간이에요!',
  gentle: '유산소입니다.',
  fun: '유산소 시간이에요.',
};

const CARDIO_TAIL: ByStyle<string> = {
  tough: '대화가 될 만큼만 꾸준히.',
  energetic: '대화가 될 만큼 꾸준히 가요!',
  gentle: '대화가 될 만큼 편하게 이어 가세요.',
  fun: '수다 떨 수 있는 빠르기로 가요.',
};

/** 꾸준한 유산소 시작 — "유산소입니다. 자전거 10분. 대화가 될 만큼 편하게 이어 가세요." */
export function circuitCardioIntroLine(style: CoachStyle, move: Pick<CircuitMove, 'name' | 'amount' | 'unit'>): string {
  return `${CARDIO_HEAD[style]} ${amountSaid(move)}. ${CARDIO_TAIL[style]}`;
}

export function circuitCueLine(style: CoachStyle, moment: CircuitMoment): string {
  return CIRCUIT_CUES[moment][style];
}

/* 동작 연습 — 소개 한 줄만 새 말이다. "첫 동작입니다." · "다음 동작입니다." · 이름 · 숫자는 있는 조각 */
const PRACTICE_HEAD: ByStyle<string> = {
  tough: '동작 연습이다. 오늘 동작을 가볍게 한 번씩.',
  energetic: '동작 연습이에요! 오늘 동작을 가볍게 한 번씩 해 봐요!',
  gentle: '본 운동 전에 오늘 동작을 가볍게 한 번씩 해 봅니다.',
  fun: '본 게임 전에 맛보기예요. 오늘 동작을 가볍게 한 번씩 해 봐요.',
};

/** 동작 연습 시작 — "본 운동 전에 오늘 동작을 가볍게 한 번씩 해 봅니다. 첫 동작입니다. 맨몸 스쿼트 4회." */
export function circuitPracticeIntroLine(style: CoachStyle, first: Pick<CircuitMove, 'name' | 'amount' | 'unit'>): string {
  return `${PRACTICE_HEAD[style]} ${FIRST_HEAD[style]} ${amountSaid(first)}.`;
}

/* 속도 — 본 운동 시작에 "시작" 대신. 앞의 시작 한마디는 마무리 운동 시작 말의 첫 문장(조각이 이미 있다) */
const PACE_START: ByStyle<string> = {
  tough: '가자, 시작!',
  energetic: '시작해요!',
  gentle: '시작하겠습니다.',
  fun: '출발!',
};

const PACE_SAID: Readonly<Record<CircuitPace, ByStyle<string>>> = {
  sprint: {
    tough: '짧다. 처음부터 세게, 끝까지 버텨.',
    energetic: '짧으니까 처음부터 세게, 끝까지 버텨요!',
    gentle: '짧으니 처음부터 세게 갑니다. 끝까지 버팁니다.',
    fun: '짧고 굵게 가요. 처음부터 세게, 끝까지 버텨요.',
  },
  'hard-steady': {
    tough: '힘들어도 쉬지 않을 속도로. 초반에 달리지 마.',
    energetic: '힘들어도 쉬지 않고 갈 속도로 가요! 초반에 너무 달리지 말고요!',
    gentle: '힘들지만 쉬지 않고 계속 갈 수 있는 속도로 가세요. 초반에 너무 달리지 마세요.',
    fun: '힘들어도 멈추지 않을 속도로 가요. 초반에 다 쓰면 뒤가 길어요.',
  },
  steady: {
    tough: '길다. 숨 넘어가지 않게 꾸준히.',
    energetic: '숨이 넘어가지 않게 꾸준히 가요!',
    gentle: '말은 힘들어도 숨이 넘어가지 않는 꾸준한 속도로 가세요.',
    fun: '긴 여행이에요. 숨이 넘어가지 않게 꾸준히 가요.',
  },
};

/** 초보 — 힘든 두 갈래에 한마디 더 */
const PACE_SAFETY_SAID: ByStyle<string> = {
  tough: '자세 무너지면 쉽게로 바꿔.',
  energetic: '자세가 무너지면 쉽게로 바꿔요!',
  gentle: '자세가 무너지면 쉽게로 바꾸세요.',
  fun: '자세가 흔들리면 쉽게로 바꿔요.',
};

/** 3분의 1쯤 — 힘들지만 쉬지 않고 갈 속도일 때만 */
const PACE_KEEP_SAID: ByStyle<string> = {
  tough: '속도 유지. 그대로 가.',
  energetic: '속도 유지! 지금 좋아요!',
  gentle: '지금 속도를 그대로 유지하세요.',
  fun: '속도 유지! 순항 중이에요.',
};

/** 빡세게 날의 힘들지만 쉬지 않고 갈 속도 — 새 말 */
const PACE_HARD_SAID: ByStyle<string> = {
  tough: '숨이 차도 멈추지 않을 만큼 세게 가.',
  energetic: '숨이 차도 멈추지 않을 만큼 세게 가요!',
  gentle: '숨이 차도 멈추지 않을 만큼 세게 가세요.',
  fun: '오늘은 빡센 날이에요. 숨이 차도 멈추지 않을 만큼 세게 가요.',
};

/** 본 운동 시작 — "시작하겠습니다. 힘들지만 쉬지 않고 계속 갈 수 있는 속도로 가세요. …" (초보는 안전 한마디까지, 빡세게는 세게 쪽으로) */
export function circuitPaceLine(style: CoachStyle, pace: CircuitPace, level: TrainingLevel, mode: CircuitMode = 'base'): string {
  const safety = paceNeedsSafety(pace, level) ? ` ${PACE_SAFETY_SAID[style]}` : '';
  const said = mode === 'hard' && pace === 'hard-steady' ? PACE_HARD_SAID[style] : PACE_SAID[pace][style];
  return `${PACE_START[style]} ${said}${safety}`;
}

/* 빡세게 전력 마무리 — 소개 한 줄만 새 말이다. "첫 동작입니다." · 이름 · 숫자는 있는 조각 */
const SPRINT_HEAD: ByStyle<string> = {
  tough: '전력 마무리다. 짧다, 있는 힘을 다 써.',
  energetic: '전력 마무리예요! 짧으니까 있는 힘을 다 써요!',
  gentle: '전력 마무리입니다. 짧으니 있는 힘을 다해 갑니다.',
  fun: '마지막 전력 질주예요. 짧으니 있는 힘을 다 써요.',
};

/** 전력 마무리 시작 — "전력 마무리입니다. 짧으니 있는 힘을 다해 갑니다. 첫 동작입니다. 마운틴 클라이머 20초." */
export function circuitSprintIntroLine(style: CoachStyle, first: SaidMove): string {
  return `${SPRINT_HEAD[style]} ${FIRST_HEAD[style]} ${amountSaid(first)}.`;
}

/** 본 운동 3분의 1쯤 — "속도 유지" */
export function circuitPaceKeepLine(style: CoachStyle): string {
  return PACE_KEEP_SAID[style];
}

/** 새로 생긴 말 전부 — 목소리 조각 목록(speechCorpus)과 보고에 쓴다 */
export function circuitSpeechSamples(style: CoachStyle): string[] {
  const out: string[] = [];
  for (const format of Object.keys(FORMAT_SAID) as CircuitFormat[]) {
    for (const minutes of [8, 9, 10, 12, 14, 15, 16, 18, 20, 24, 25]) out.push(circuitIntroLine(style, format, minutes));
  }
  for (const moment of Object.keys(CIRCUIT_CUES) as CircuitMoment[]) out.push(circuitCueLine(style, moment));
  // 긴 목록(25~35분)
  for (const minutes of [25, 28, 30, 32, 35]) out.push(circuitIntroLine(style, 'forTime', minutes));
  // 근력 파트 · 꾸준한 유산소 소개 — 동작 이름 · 숫자는 조각이 따로 있다
  out.push(circuitStrengthIntroLine(style, { name: '고블릿 스쿼트', amount: 8, unit: 'reps' }));
  for (const item of CIRCUIT_CARDIO) out.push(circuitCardioIntroLine(style, { name: item.name, amount: 10, unit: 'minutes' }));
  // 동작 연습 소개(첫 동작 — 종목 · 유산소 기계) · 본 운동 속도(갈래마다, 초보 안전 한마디까지) · 속도 유지
  out.push(circuitPracticeIntroLine(style, { name: '맨몸 스쿼트', amount: 4, unit: 'reps' }));
  for (const item of CIRCUIT_CARDIO) out.push(circuitPracticeIntroLine(style, { name: item.name, amount: 20, unit: 'seconds' }));
  for (const pace of Object.keys(PACE_SAID) as CircuitPace[]) {
    for (const level of ['beginner', 'intermediate'] as const) {
      out.push(circuitPaceLine(style, pace, level));
      // 빡세게 — 힘들지만 쉬지 않고 갈 속도만 바뀐다(초보는 서킷 6번 · 아픈 날 없이 2주 뒤에야 고를 수 있다)
      out.push(circuitPaceLine(style, pace, level, 'hard'));
    }
  }
  out.push(circuitPaceKeepLine(style));
  // 빡세게 전력 마무리 소개(첫 동작 — 맨몸 숨차기 20 · 30초)
  for (const id of SPRINT_MOVES) {
    const exercise = exerciseById(id);
    if (!exercise) continue;
    for (const seconds of [20, 30]) out.push(circuitSprintIntroLine(style, { name: exercise.name, amount: seconds, unit: 'seconds' }));
  }
  return out;
}

/** 서킷 유산소 동작의 말 — 단위마다 나올 수 있는 분량(사다리 · 1분마다 · 긴 목록까지) */
export function circuitCardioSpeechSamples(style: CoachStyle): string[] {
  const out: string[] = [];
  for (const item of CIRCUIT_CARDIO) {
    const amounts = new Set<number>();
    for (const tier of ['beginner', 'intermediate', 'advanced'] as const) {
      const base = item.amount[tier];
      if (base <= 0) continue;
      for (const factor of [0.6, 0.7, 1, 1.3, 2, 2.6]) amounts.add(Math.max(item.step, Math.round((base * factor) / item.step) * item.step));
    }
    for (const amount of amounts) out.push(circuitNextLine(style, { name: item.name, amount, unit: item.unit }));
    for (const seconds of [20, 30, 40]) out.push(circuitNextLine(style, { name: item.name, amount: seconds, unit: 'seconds' }));
    for (const minutes of [6, 7, 8, 9, 10, 11, 12]) out.push(circuitNextLine(style, { name: item.name, amount: minutes, unit: 'minutes' }));
  }
  return out;
}

/** 서킷에 나올 수 있는 동작 전부 — 다음 동작 말에 이름이 들어간다 */
export const CIRCUIT_MOVE_IDS: readonly string[] = [
  ...new Set([...Object.values(SLOT_MOVES).flat(), ...Object.values(EASIER).flat(), ...Object.values(HARDER).flat(),
    'plank', 'dead-bug', 'side-plank', 'bird-dog', 'reverse-crunch', 'crunch']),
];
