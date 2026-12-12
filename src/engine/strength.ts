import { estimate1RM } from './load.ts';
import { catalogExerciseById, exerciseById, isAssisted, isTimed } from './exercises.ts';
import { workingWeight } from './repmax.ts';
import { nearestLoadable, type LoadingSpec } from './gym.ts';
import { LEVEL_LABELS_KO } from './levels.ts';
import type { Exercise, SessionLog, TrainingLevel } from './types.ts';

export interface LifterProfile {
  bodyweightKg: number;
  level: TrainingLevel;
  sex?: 'male' | 'female' | 'unspecified';
}

/** 환산의 기준이 되는 다섯 종목. 나머지는 전부 여기에 묶인다. */
export type Anchor = 'bench' | 'squat' | 'deadlift' | 'overheadPress' | 'row';

export interface AnchorFactor {
  anchor: Anchor;
  /** 이 종목의 추정 1RM ÷ 앵커 1RM */
  factor: number;
  /** 한쪽 무게로 기록하는 종목(덤벨·편측 케이블) */
  perHand?: boolean;
}

/**
 * 종목 간 환산 계수.
 *
 * 개인차와 기구 편차가 커서 정밀한 값이 아니다 — 첫 중량을 "완전히 모름"에서
 * "대충 이 근처"로 옮기는 용도이고, 탐색 세트 한 번이면 바로 실측으로 대체된다.
 * 그래서 어느 경로로 나온 값이든 needsCalibration 을 붙여 내보낸다.
 */
export const ANCHOR_FACTORS: Record<string, AnchorFactor> = {
  // 가슴
  'barbell-bench-press': { anchor: 'bench', factor: 1 },
  'dumbbell-bench-press': { anchor: 'bench', factor: 0.37, perHand: true },
  'incline-dumbbell-press': { anchor: 'bench', factor: 0.32, perHand: true },
  'machine-chest-press': { anchor: 'bench', factor: 0.8 },
  'pec-deck': { anchor: 'bench', factor: 0.45 },
  'cable-fly': { anchor: 'bench', factor: 0.22, perHand: true },
  // 어깨
  'barbell-overhead-press': { anchor: 'overheadPress', factor: 1 },
  'seated-dumbbell-press': { anchor: 'overheadPress', factor: 0.42, perHand: true },
  'machine-shoulder-press': { anchor: 'overheadPress', factor: 0.85 },
  'landmine-press': { anchor: 'overheadPress', factor: 0.75 },
  'lateral-raise': { anchor: 'overheadPress', factor: 0.13, perHand: true },
  'cable-lateral-raise': { anchor: 'overheadPress', factor: 0.12, perHand: true },
  // 등
  'barbell-row': { anchor: 'row', factor: 1 },
  // 가슴을 대고 반동 없이 당긴다 — 바벨 로우보다 확실히 가볍다(0.9로 두면 바벨 로우 기록에서 한 칸 무겁게 나왔다)
  'chest-supported-row': { anchor: 'row', factor: 0.8 },
  'seated-cable-row': { anchor: 'row', factor: 0.95 },
  'lat-pulldown': { anchor: 'row', factor: 0.9 },
  'neutral-grip-pulldown': { anchor: 'row', factor: 0.9 },
  'face-pull': { anchor: 'row', factor: 0.25 },
  'reverse-pec-deck': { anchor: 'row', factor: 0.3 },
  // 하체
  'back-squat': { anchor: 'squat', factor: 1 },
  // 기계마다 썰매 무게가 달라 숫자가 크게 갈린다 — 바벨과 기계 사이는 한 번 더 낮춘다(crossImplement)
  'hack-squat': { anchor: 'squat', factor: 1.05 },
  'leg-press': { anchor: 'squat', factor: 2.0 },
  'goblet-squat': { anchor: 'squat', factor: 0.25 },
  'walking-lunge': { anchor: 'squat', factor: 0.22, perHand: true },
  'leg-extension': { anchor: 'squat', factor: 0.45 },
  'standing-calf-raise': { anchor: 'squat', factor: 0.7 },
  // 힌지
  'conventional-deadlift': { anchor: 'deadlift', factor: 1 },
  'romanian-deadlift': { anchor: 'deadlift', factor: 0.75 },
  'hip-thrust': { anchor: 'deadlift', factor: 1.0 },
  'lying-leg-curl': { anchor: 'deadlift', factor: 0.3 },
  // 팔·코어
  'barbell-curl': { anchor: 'bench', factor: 0.35 },
  'incline-dumbbell-curl': { anchor: 'bench', factor: 0.13, perHand: true },
  'hammer-curl': { anchor: 'bench', factor: 0.16, perHand: true },
  'triceps-pushdown': { anchor: 'bench', factor: 0.42 },
  'overhead-cable-extension': { anchor: 'bench', factor: 0.3 },
  'cable-crunch': { anchor: 'bench', factor: 0.45 },

  // 확장 (2차)
  'incline-barbell-press': { anchor: 'bench', factor: 0.8 },
  'decline-barbell-press': { anchor: 'bench', factor: 1.05 },
  // 바가 레일에 걸려 덜 흔들리지만 기계마다 바 무게가 다르다 — 바벨보다 조금 낮게
  'smith-bench-press': { anchor: 'bench', factor: 0.95 },
  'floor-press': { anchor: 'bench', factor: 0.9 },
  'low-to-high-cable-fly': { anchor: 'bench', factor: 0.2, perHand: true },
  'close-grip-bench-press': { anchor: 'bench', factor: 0.85 },
  'skull-crusher': { anchor: 'bench', factor: 0.3 },
  'triceps-kickback': { anchor: 'bench', factor: 0.1, perHand: true },
  'preacher-curl': { anchor: 'bench', factor: 0.28 },
  'cable-curl': { anchor: 'bench', factor: 0.35 },
  'concentration-curl': { anchor: 'bench', factor: 0.12, perHand: true },
  'wrist-curl': { anchor: 'bench', factor: 0.12, perHand: true },

  'arnold-press': { anchor: 'overheadPress', factor: 0.36, perHand: true },
  'machine-lateral-raise': { anchor: 'overheadPress', factor: 0.35 },
  'front-raise': { anchor: 'overheadPress', factor: 0.14, perHand: true },
  'cable-rear-delt-fly': { anchor: 'overheadPress', factor: 0.12, perHand: true },

  // 무릎과 한 손을 벤치에 대고 당겨 몸이 받쳐 준다 — 한쪽 덤벨로 바벨 로우의 절반 가까이 든다(0.4로 두면 원암 32kg이 체스트 서포티드 63kg이 됐다)
  'one-arm-dumbbell-row': { anchor: 'row', factor: 0.45, perHand: true },
  't-bar-row': { anchor: 'row', factor: 1.0 },
  'pendlay-row': { anchor: 'row', factor: 0.95 },
  'straight-arm-pulldown': { anchor: 'row', factor: 0.3 },
  'assisted-pull-up': { anchor: 'row', factor: 0.6 },
  'barbell-shrug': { anchor: 'row', factor: 1.2 },
  'dumbbell-shrug': { anchor: 'row', factor: 0.45, perHand: true },
  'farmers-walk': { anchor: 'row', factor: 0.5, perHand: true },

  'front-squat': { anchor: 'squat', factor: 0.82 },
  'smith-squat': { anchor: 'squat', factor: 1.0 },
  'bulgarian-split-squat': { anchor: 'squat', factor: 0.2, perHand: true },
  'step-up': { anchor: 'squat', factor: 0.18, perHand: true },
  'seated-calf-raise': { anchor: 'squat', factor: 0.45 },
  'leg-press-calf-raise': { anchor: 'squat', factor: 1.2 },

  'sumo-deadlift': { anchor: 'deadlift', factor: 1.0 },
  // 손잡이가 몸 옆이라 컨벤셔널보다 조금 더 드는 사람이 많다(1.05). 같게 두면 트랩바 기록에서 컨벤셔널이 한 칸 무겁게 나왔다
  'trap-bar-deadlift': { anchor: 'deadlift', factor: 1.05 },
  'stiff-leg-deadlift': { anchor: 'deadlift', factor: 0.7 },
  'good-morning': { anchor: 'deadlift', factor: 0.45 },
  'cable-pull-through': { anchor: 'deadlift', factor: 0.35 },
  'seated-leg-curl': { anchor: 'deadlift', factor: 0.3 },
  'machine-hip-thrust': { anchor: 'deadlift', factor: 0.95 },

  // 덤벨만 있는 곳
  'dumbbell-romanian-deadlift': { anchor: 'deadlift', factor: 0.33, perHand: true },
  'dumbbell-bent-over-row': { anchor: 'row', factor: 0.38, perHand: true },
  'dumbbell-calf-raise': { anchor: 'squat', factor: 0.15, perHand: true },
  'dumbbell-rear-delt-fly': { anchor: 'overheadPress', factor: 0.1, perHand: true },
  'dumbbell-floor-press': { anchor: 'bench', factor: 0.32, perHand: true },
  'standing-dumbbell-press': { anchor: 'overheadPress', factor: 0.38, perHand: true },
  'dumbbell-overhead-extension': { anchor: 'bench', factor: 0.25 },
  // 6차 — 스미스는 바 무게가 가벼운 만큼 바벨판보다 조금 낮게, 풀오버는 덤벨 하나(두 손)
  'smith-hip-thrust': { anchor: 'deadlift', factor: 0.92 },
  'smith-split-squat': { anchor: 'squat', factor: 0.38 },
  'dumbbell-pullover': { anchor: 'bench', factor: 0.22 },
  /*
   * 격주로 번갈아 하는 짝으로 처음 하게 되는 종목 — 짝수 주 첫날에 "무게를 짐작할 수 없습니다"만 나오지 않게, 비슷한 종목보다
   * 조금 낮게 잡는다(첫 세트를 보고 올리면 된다). 기계 스쿼트 셋은 핵 스쿼트(1.0)보다 조금, 스미스판은 바벨판보다 낮게,
   * 덤벨 하나를 드는 종목(덤벨 스모 스쿼트 · 덤벨 힙 쓰러스트)은 덤벨 하나 기준.
   */
  'v-squat': { anchor: 'squat', factor: 0.95 },
  'pendulum-squat': { anchor: 'squat', factor: 0.9 },
  'belt-squat': { anchor: 'squat', factor: 0.95 },
  'dumbbell-sumo-squat': { anchor: 'squat', factor: 0.27 },
  'dumbbell-reverse-lunge': { anchor: 'squat', factor: 0.22, perHand: true },
  'dumbbell-hip-thrust': { anchor: 'deadlift', factor: 0.4 },
  'machine-incline-chest-press': { anchor: 'bench', factor: 0.7 },
  'smith-incline-press': { anchor: 'bench', factor: 0.8 },
  'smith-shoulder-press': { anchor: 'overheadPress', factor: 0.95 },
  'machine-high-row': { anchor: 'row', factor: 0.85 },
  'dumbbell-fly': { anchor: 'bench', factor: 0.18, perHand: true },
  'dumbbell-curl': { anchor: 'bench', factor: 0.14, perHand: true },
  'machine-preacher-curl': { anchor: 'bench', factor: 0.28 },
  'machine-triceps-extension': { anchor: 'bench', factor: 0.35 },
  'machine-rear-delt-raise': { anchor: 'row', factor: 0.28 },
  'machine-crunch': { anchor: 'bench', factor: 0.4 },
  // 7차 — 푸시프레스는 다리가 도와 스탠딩 덤벨 프레스보다 조금 더, 케틀벨 데드리프트는 케틀벨 하나(두 손)
  'dumbbell-push-press': { anchor: 'overheadPress', factor: 0.46, perHand: true },
  'kettlebell-deadlift': { anchor: 'deadlift', factor: 0.37 },
  // 보조 딥스 — 무게로 쓰지 않는다. 밀 수 있는 힘(벤치 1RM × 1.1, 체중 포함)을 짐작해 도움을 정한다(ASSIST_STRENGTH)
  'assisted-dip': { anchor: 'bench', factor: 1.1 },
};

/**
 * 경력·체중 대비 1RM 기준선 (남성 기준, 체중 배수).
 * 널리 통용되는 근력 기준표의 보수적인 쪽 값을 썼다.
 */
const BODYWEIGHT_RATIO: Record<Anchor, Record<TrainingLevel, number>> = {
  bench: { beginner: 0.75, intermediate: 1.0, advanced: 1.35, expert: 1.6 },
  squat: { beginner: 1.0, intermediate: 1.4, advanced: 1.85, expert: 2.25 },
  deadlift: { beginner: 1.25, intermediate: 1.75, advanced: 2.2, expert: 2.75 },
  overheadPress: { beginner: 0.45, intermediate: 0.6, advanced: 0.8, expert: 1.0 },
  row: { beginner: 0.65, intermediate: 0.9, advanced: 1.15, expert: 1.4 },
};

/** 여성은 상체에서 격차가 더 크고 하체는 상대적으로 가깝다. 단계를 근력으로 볼 때도 같은 비율. */
export const SEX_SCALE: Record<Anchor, number> = {
  bench: 0.6,
  overheadPress: 0.6,
  row: 0.65,
  squat: 0.72,
  deadlift: 0.72,
};

/** asked — 직접 만든 운동을 만들 때 물어서 정한 처음 무게 */
export type StartingMethod = 'related-lift' | 'bodyweight-ratio' | 'asked' | 'unknown';

export interface StartingLoad {
  exerciseId: string;
  /** 첫 세트에 올릴 중량. 추정할 근거가 전혀 없으면 null */
  weightKg: number | null;
  method: StartingMethod;
  confidence: 'medium' | 'low';
  /** 사용자에게 그대로 보여줄 한 줄 */
  rationale: string;
  /** 탐색 세트로 확인해야 하는가 — 추정으로 나온 값은 항상 true */
  needsCalibration: boolean;
}

export interface StartingLoadInput {
  exercise: Exercise;
  repRange: { min: number; max: number };
  targetRir: number;
  profile?: LifterProfile;
  /** 다른 종목 기록에서 앵커를 역산하기 위한 이력 */
  history?: readonly SessionLog[];
  index?: ReadonlyMap<string, Exercise>;
  /** 그 헬스장에서 만들 수 있는 중량으로 맞춘다 */
  loading?: LoadingSpec | null;
  /**
   * 가까운 종목 — 메인을 비슷한 종목으로 바꿨을 때 원래 메인 · 다른 짝(mainVariants.ts mainSiblings). 이 중 최근에 한 종목의
   * 기록이 있으면 그 기록으로 짐작한다(relatedStart).
   */
  related?: readonly string[];
}

/** 가까운 종목 기록으로 짐작할 때 — 그 종목을 마지막으로 한 날, 그날 가장 잘한 세트의 추정 1RM. */
interface RecentRelated {
  exerciseId: string;
  label: string;
  date: string;
  /** 그 종목의 추정 1RM(kg, 덤벨이면 한쪽) */
  oneRepMax: number;
  factor: number;
}

/**
 * 가까운 종목 중 가장 최근에 한 것 — 같은 앵커로 환산할 수 있는 종목만(ANCHOR_FACTORS), 그 종목을 마지막으로 한 날의 가장 잘한
 * 본세트로. 주 1회 무거운 세트 · 아파서 낮춘 세트 · 도와주는 기계는 뺀다. 같은 날이면 앵커에 가까운(계수가 큰) 종목.
 */
function recentRelated(
  anchor: Anchor,
  related: readonly string[],
  history: readonly SessionLog[],
  index?: ReadonlyMap<string, Exercise>,
): RecentRelated | null {
  let best: RecentRelated | null = null;
  for (const exerciseId of related) {
    const mapping = ANCHOR_FACTORS[exerciseId];
    if (!mapping || mapping.anchor !== anchor || isAssisted(exerciseId)) continue;
    let date: string | null = null;
    let top = 0;
    for (const session of history) {
      if (date !== null && session.date < date) continue;
      let dayTop = 0;
      for (const set of session.sets) {
        if (set.exerciseId !== exerciseId || set.warmup || set.top || set.painCut || set.reps <= 0 || set.weightKg <= 0) continue;
        dayTop = Math.max(dayTop, estimate1RM(set));
      }
      if (dayTop <= 0) continue;
      if (date === null || session.date > date) { date = session.date; top = dayTop; } else top = Math.max(top, dayTop);
    }
    if (date === null) continue;
    if (!best || date > best.date || (date === best.date && mapping.factor > best.factor)) {
      best = { exerciseId, label: index?.get(exerciseId)?.name ?? exerciseId, date, oneRepMax: top, factor: mapping.factor };
    }
  }
  return best;
}

/**
 * 직접 만든 운동의 처음 무게 — 자기 기록이 없을 때(있으면 처방이 그 기록으로 정한다).
 *
 *   1. 비슷한 운동(baseId)의 최근 기록이 있으면 그날 가장 센 본세트의 한 번에 들 힘에서 작업 무게를 짐작하고, 다른 종목 기록에서
 *      옮길 때처럼 85%(FIRST_FROM_RECORD)에 기구가 다를 때의 85%(CROSS_IMPLEMENT)를 한 번 더 곱한다 — 같은 갈래 기구여도
 *      기계마다 숫자가 다르다(그래서 직접 만든 운동이 생긴다).
 *   2. 그것도 없으면 만들 때 물어 둔 처음 무게(startKg).
 *   3. 아무것도 없으면 null — 체중 비율로 짐작하지 않는다(무슨 기계인지 모른다). 앱이 가볍게 한 세트 해 보라고 한다.
 * 도와주는 기계 · 버티는 종목을 따라 하는 운동은 기록을 옮기지 않는다(숫자 뜻이 다르다).
 */
function customStartingLoad(input: StartingLoadInput): StartingLoad {
  const base = { exerciseId: input.exercise.id, needsCalibration: true };
  const similarId = input.exercise.baseId;
  const similar = similarId ? catalogExerciseById(similarId) : undefined;
  if (similar && !isAssisted(input.exercise) && !isTimed(similar)) {
    let date: string | null = null;
    let top = 0;
    for (const session of input.history ?? []) {
      let dayTop = 0;
      for (const set of session.sets) {
        if (set.exerciseId !== similar.id || set.warmup || set.top || set.painCut || set.reps <= 0 || set.weightKg <= 0) continue;
        dayTop = Math.max(dayTop, estimate1RM(set));
      }
      if (dayTop <= 0) continue;
      if (date === null || session.date > date) { date = session.date; top = dayTop; } else if (session.date === date) top = Math.max(top, dayTop);
    }
    if (date !== null) {
      const working = workingWeightFor(top, input.repRange.max, input.targetRir) * FIRST_FROM_RECORD * CROSS_IMPLEMENT;
      const weightKg = input.loading
        ? nearestLoadable(working, input.loading, 'down')
        : Math.floor(working / 0.5 + 1e-9) * 0.5;
      return {
        ...base,
        weightKg,
        method: 'related-lift',
        confidence: 'medium',
        rationale: `비슷한 운동(${similar.name}) 최근 기록으로 짐작한 무게입니다. 기계가 달라 숫자가 다를 수 있어 가볍게 잡았습니다 — ` +
          '가벼우면 숫자를 눌러 올리세요.',
      };
    }
  }
  const asked = (input.exercise as Exercise & { startKg?: number }).startKg;
  if (typeof asked === 'number' && asked > 0) {
    return {
      ...base,
      weightKg: input.loading ? nearestLoadable(asked, input.loading, 'nearest') : round(asked, 0.5),
      method: 'asked',
      confidence: 'low',
      rationale: '처음 무게는 운동을 만들 때 정한 값입니다. 해 보고 가볍거나 무거우면 숫자를 눌러 고치세요.',
    };
  }
  return {
    ...base,
    weightKg: null,
    method: 'unknown',
    confidence: 'low',
    rationale: '처음 하는 운동이라 무게를 짐작할 수 없습니다. 가볍게 한 세트 해 보고, 숫자를 눌러 무게를 고치세요.',
  };
}

/** 첫 수행 종목의 중량을 제안한다. */
export function suggestStartingLoad(input: StartingLoadInput): StartingLoad {
  if (input.exercise.custom) return customStartingLoad(input);
  const mapping = ANCHOR_FACTORS[input.exercise.id];
  const base = {
    exerciseId: input.exercise.id,
    needsCalibration: true,
  };

  if (!mapping) {
    return {
      ...base,
      weightKg: null,
      method: 'unknown',
      confidence: 'low',
      rationale: '처음 하는 종목이라 무게를 짐작할 수 없습니다. 가볍게 한 세트 해 보고, 숫자를 눌러 무게를 고치세요.',
    };
  }

  /*
   * 메인을 비슷한 종목으로 바꾼 첫날(인클라인 바벨프레스) — 원래 메인(바벨 벤치프레스)의 최근 기록으로. 앵커 하나로 뭉뚱그린
   * 아래 길은 그 앵커에 가장 가까운 종목의 가장 오래된 기록을 쓰기도 해서(몇 달 전 벤치), 바꾼 짝은 가까운 종목의 최근 기록을 먼저 본다.
   * 계수 비로 옮기고, 처음이라 아래와 같이 90%로 낮춰 그 기구로 들 수 있는 무게로 내린다.
   */
  const sibling = input.related?.length && !isAssisted(input.exercise)
    ? recentRelated(mapping.anchor, input.related, input.history ?? [], input.index) : null;
  if (sibling) {
    const target1RM = (sibling.oneRepMax / sibling.factor) * mapping.factor * crossImplement(sibling.exerciseId, input.exercise.id);
    const working = workingWeightFor(target1RM, input.repRange.max, input.targetRir) * FIRST_FROM_RECORD;
    const weightKg = input.loading
      ? nearestLoadable(working, input.loading, 'down')
      : Math.floor(working / 0.5 + 1e-9) * 0.5;
    return {
      ...base,
      weightKg,
      method: 'related-lift',
      confidence: 'medium',
      rationale: `${sibling.label} 최근 기록(한 번에 들 힘 약 ${round(sibling.oneRepMax, 0.5)}kg)으로 짐작한 무게입니다. ` +
        `처음 하는 종목이라 ${input.repRange.max}회를 하고도 ${input.targetRir}개쯤 남게 가볍게 잡았습니다. 가벼우면 숫자를 눌러 올리세요.`,
    };
  }

  let fromHistory = anchorFromHistory(mapping.anchor, input.history ?? [], input.index);
  const fromProfile = anchorFromProfile(mapping.anchor, input.profile);
  /*
   * 레터럴 레이즈 · 페이스 풀처럼 계수가 작은 고립 종목 기록으로 큰 종목을 키우지 않는다. 기계 최소 무게(5kg)로
   * 여유 있게 한 기록도 계수로 나누면 8배가 되어, 초보 여성에게 덤벨 숄더프레스 14kg이 나왔다.
   * 그런 기록은 체중 기준보다 무겁게 잡을 때는 쓰지 않는다.
   */
  if (fromHistory && fromHistory.factor < SMALL_ANCHOR_FACTOR && mapping.factor >= SMALL_ANCHOR_FACTOR &&
    (fromProfile === null || fromHistory.value > fromProfile)) fromHistory = null;
  const anchor1RM = fromHistory?.value ?? fromProfile;

  if (anchor1RM === null) {
    return {
      ...base,
      weightKg: null,
      method: 'unknown',
      confidence: 'low',
      rationale: '체중도 기록도 없어 무게를 짐작할 수 없습니다. 가볍게 한 세트 해 보고, 숫자를 눌러 무게를 고치세요.',
    };
  }

  // 다른 기구(한쪽 덤벨 ↔ 바벨 · 기계) 기록에서 옮길 때는 한 번 더 낮게
  const target1RM = anchor1RM * mapping.factor * (fromHistory ? crossImplement(fromHistory.exerciseId, input.exercise.id) : 1);
  const working = workingWeightFor(target1RM, input.repRange.max, input.targetRir);

  /*
   * 도와주는 기계(어시스트 풀업) — 숫자는 기계가 들어 주는 몫이다. 당길 수 있는 무게(랫풀다운으로 짐작)만큼만 내가 들고
   * 나머지(체중 − 그 무게)를 기계가 든다. 처음에는 넉넉하게(당길 무게를 90%로 잡고 칸은 위로) — 도움이 많으면 쉽고
   * 안전하고, 첫 세트를 보고 줄이면 된다. 계수(0.6)를 곱해 무게처럼 쓰면 힘이 셀수록 도움이 커지는 거꾸로가 됐다.
   */
  if (isAssisted(input.exercise)) {
    const bodyweight = input.profile?.bodyweightKg;
    if (!bodyweight) {
      return {
        ...base, weightKg: null, method: 'unknown', confidence: 'low',
        rationale: '체중을 몰라 도움을 짐작할 수 없습니다. 넉넉한 도움으로 한 세트 해 보고, 숫자를 눌러 고치세요. 숫자가 작을수록 어렵습니다.',
      };
    }
    const strength = ASSIST_STRENGTH[input.exercise.id] ?? { factor: PULLDOWN_FACTOR, verb: '당길' };
    const pull = workingWeightFor(anchor1RM * strength.factor, input.repRange.max, input.targetRir) * 0.9;
    const wanted = Math.min(bodyweight * MAX_ASSIST_SHARE, Math.max(0, bodyweight - pull));
    const assist = input.loading ? nearestLoadable(wanted, input.loading, 'up') : round(wanted, 2.5);
    return {
      ...base,
      weightKg: assist,
      method: fromHistory ? 'related-lift' : 'bodyweight-ratio',
      confidence: 'low',
      rationale: `체중 ${bodyweight}kg에서 ${strength.verb} 수 있을 만큼을 빼고 기계가 도와줄 몫(도움 ${assist}kg)을 짐작했습니다. ` +
        '숫자가 작을수록 어렵습니다 — 쉬우면 도움을 줄이세요.',
    };
  }

  // 첫 수행은 보수적으로. 가벼우면 세트 중에 올리면 되지만 무거우면 다칠 수 있다. 다른 종목 기록에서 옮긴 무게는 더 낮게
  const conservative = working * (fromHistory ? FIRST_FROM_RECORD : 0.9);
  const weightKg = input.loading
    ? nearestLoadable(conservative, input.loading, 'down')
    : round(conservative, 0.5);

  const rationale = fromHistory
    ? `${fromHistory.label} 기록으로 짐작한 무게입니다. ${input.repRange.max}회를 하고도 ${input.targetRir}개쯤 더 할 수 있게 가볍게 잡았습니다. ` +
      '너무 가볍거나 무거우면 숫자를 눌러 바꾸세요.'
    : `체중 ${input.profile?.bodyweightKg}kg · ${levelLabel(input.profile?.level)}에 맞춰 짐작한 무게입니다. ` +
      '가볍게 해 보고, 너무 가볍거나 무거우면 숫자를 눌러 바꾸세요.';

  return {
    ...base,
    weightKg,
    method: fromHistory ? 'related-lift' : 'bodyweight-ratio',
    confidence: fromHistory ? 'medium' : 'low',
    rationale,
  };
}

/** 어시스트 풀업의 당기는 힘은 랫풀다운과 같은 계수로 본다(로우 1RM 기준). */
const PULLDOWN_FACTOR = 0.9;
/**
 * 도와주는 기계마다 내가 낼 수 있는 힘 — 앵커 1RM × factor(체중을 포함한 무게). 어시스트 풀업은 당기는 힘(랫풀다운과 같게),
 * 보조 딥스는 미는 힘(벤치 1RM의 1.1배 — 벤치를 체중만큼 드는 사람이 딥스를 열 번쯤 한다)
 */
const ASSIST_STRENGTH: Readonly<Record<string, { factor: number; verb: string }>> = {
  'assisted-pull-up': { factor: PULLDOWN_FACTOR, verb: '당길' },
  'assisted-dip': { factor: 1.1, verb: '밀' },
};

/**
 * 다른 종목 기록에서 옮긴 첫 무게는 그 기록으로 짐작한 작업 무게의 85% — 계수 자체가 사람마다 10~15%씩 틀리므로,
 * 바른 계수여도 첫날 무게가 할 수 있는 무게의 85%를 넘지 않게. (체중으로 짐작할 때는 아래처럼 90%)
 */
const FIRST_FROM_RECORD = 0.85;

/**
 * 기구 갈래 — 한쪽 덤벨(한 손에 하나) · 두 손에 하나(덤벨 · 케틀벨) · 바벨 · 스미스 · 기계 · 케이블.
 * 갈래가 다른 종목 사이를 옮길 때는 계수가 더 크게 틀린다(원암 덤벨 로우는 무릎과 손을 벤치에 대고 들어 사람마다 바벨 로우의
 * 40~55%, 기계는 브랜드마다 같은 숫자의 무게가 다르다). 그래서 한 번 더 낮춘다 — 원암 덤벨 로우 32kg × 10회에서 체스트 서포티드
 * 로우가 63kg으로 나오던 것.
 */
const CROSS_IMPLEMENT = 0.85;

type ImplementKind = 'perHand' | 'single' | 'free' | 'machine';

/** 한쪽 덤벨 · 두 손에 하나(덤벨 · 케틀벨) · 바벨 · 스미스(곧은 봉) · 기계 · 케이블(브랜드마다 숫자가 다르다) */
function implementKind(exerciseId: string): ImplementKind {
  if (ANCHOR_FACTORS[exerciseId]?.perHand) return 'perHand';
  const equipment = exerciseById(exerciseId)?.equipment;
  if (equipment === 'dumbbell') return 'single';
  return equipment === 'machine' || equipment === 'cable' ? 'machine' : 'free';
}

/** 기록한 종목 → 처음 하는 종목, 기구 갈래가 다르면 CROSS_IMPLEMENT */
function crossImplement(fromId: string, toId: string): number {
  return implementKind(fromId) === implementKind(toId) ? 1 : CROSS_IMPLEMENT;
}

/** 다른 종목 기록으로 첫 무게를 짐작할 때 짐작한 작업 무게에 곱하는 값 — 85%, 기구 갈래가 다르면 그 85% */
export function firstFromRecordFactor(fromId: string, toId: string): number {
  return FIRST_FROM_RECORD * crossImplement(fromId, toId);
}
/** 처음 도움은 체중의 이만큼을 넘지 않는다 — 그보다 많이 들어 주면 발판에 서 있는 것과 같다. */
const MAX_ASSIST_SHARE = 0.75;

/** 이 계수보다 작은 종목(고립)의 기록은 큰 종목 시작 무게를 체중 기준보다 높이는 데 쓰지 않는다. */
const SMALL_ANCHOR_FACTOR = 0.3;

/** 이력에 있는 종목들로 앵커 1RM을 역산한다. 앵커에 가까운 종목일수록 신뢰한다. */
function anchorFromHistory(
  anchor: Anchor,
  history: readonly SessionLog[],
  index?: ReadonlyMap<string, Exercise>,
): { value: number; label: string; factor: number; exerciseId: string } | null {
  let best: { value: number; factor: number; exerciseId: string } | null = null;

  for (const session of history) {
    for (const set of session.sets) {
      // 도와주는 기계의 숫자는 든 무게가 아니다 — 힘 짐작의 근거로 쓰지 않는다
      if (set.warmup || set.reps <= 0 || isAssisted(set.exerciseId)) continue;
      const mapping = ANCHOR_FACTORS[set.exerciseId];
      if (!mapping || mapping.anchor !== anchor) continue;

      // 덤벨 종목의 계수는 이미 '한쪽 무게' 기준이라 따로 보정하지 않는다.
      const estimated = estimate1RM(set) / mapping.factor;
      if (!best || mapping.factor > best.factor) {
        best = { value: estimated, factor: mapping.factor, exerciseId: set.exerciseId };
      }
    }
  }

  if (!best) return null;
  return {
    value: best.value,
    label: index?.get(best.exerciseId)?.name ?? best.exerciseId,
    factor: best.factor,
    exerciseId: best.exerciseId,
  };
}

function anchorFromProfile(anchor: Anchor, profile?: LifterProfile): number | null {
  if (!profile || !profile.bodyweightKg) return null;
  const ratio = BODYWEIGHT_RATIO[anchor][profile.level];
  const scale = profile.sex === 'female' ? SEX_SCALE[anchor] : 1;
  return profile.bodyweightKg * ratio * scale;
}

/** 1RM에서 목표 반복·RIR에 맞는 작업 중량을 역산한다 (Epley 역식). */
export function workingWeightFor(oneRepMax: number, reps: number, rir: number): number {
  const totalReps = reps + Math.max(0, rir);
  return oneRepMax / (1 + totalReps / 30);
}

export interface CalibrationResult {
  weightKg: number;
  estimated1RM: number;
  rationale: string;
}

/**
 * 탐색 세트 한 번으로 작업 중량을 확정한다.
 *
 * 추정표보다 이게 항상 정확하다. 가볍다고 느끼는 무게로 한 세트 하고
 * RIR만 알려주면, 그 사람의 실제 능력에서 역산한 값이 나온다.
 */
export function calibrateFromSet(
  probe: { weightKg: number; reps: number; rir: number },
  target: { repRange: { min: number; max: number }; targetRir: number },
  loading?: LoadingSpec | null,
): CalibrationResult {
  const estimated = estimate1RM(probe);
  const working = workingWeightFor(estimated, target.repRange.max, target.targetRir);
  const weightKg = loading ? nearestLoadable(working, loading, 'down') : round(working, 0.5);

  return {
    weightKg,
    estimated1RM: round(estimated, 0.5),
    rationale: `${probe.weightKg}kg × ${probe.reps}회 (여유 ${probe.rir}개) → 한 번에 들 힘 약 ${round(estimated, 0.5)}kg. ` +
      `${target.repRange.max}회에 여유 ${target.targetRir}개 남기는 무게는 ${weightKg}kg입니다.`,
  };
}

function round(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function levelLabel(level?: TrainingLevel): string {
  return LEVEL_LABELS_KO[level ?? 'beginner'];
}
