import { isAssisted, isTimed } from './exercises.ts';
import { estimate1RM } from './load.ts';
import { aggregateVolume, addDays, sessionsInWeek, weekStart } from './volume.ts';
import { MUSCLE_GROUPS, MUSCLE_LABELS_KO } from './muscles.ts';
import type {
  CheckIn,
  Exercise,
  LandmarksByMuscle,
  SessionLog,
} from './types.ts';

export interface FatigueSignal {
  id: string;
  /** 사용자에게 보여줄 한 줄. "왜 디로드를 권하는지"를 쉬운 말로 설명한다(가볍게 하는 주의 이유로 오늘 화면에 나간다). */
  label: string;
  /** 숫자로 본 근거 — 있으면 기록 탭 "자세히"의 피로 신호 카드에만 덧붙인다("세트마다 남은 여유 평균 1.8개 → 0.7개") */
  detail?: string;
  /** 판정 점수 기여분 */
  weight: number;
}

export interface FatigueAssessment {
  score: number;
  /** 점수가 이 값 이상이면 디로드를 권한다. */
  threshold: number;
  deloadRecommended: boolean;
  signals: FatigueSignal[];
}

export interface FatigueInput {
  sessions: readonly SessionLog[];
  checkIns?: readonly CheckIn[];
  index: ReadonlyMap<string, Exercise>;
  landmarks: LandmarksByMuscle;
  /** 판정 기준일 (보통 이번 주 마지막 훈련일) */
  asOf: string;
  /** 디로드 없이 지나온 축적 주차 수 (이번 주 포함) */
  weekInBlock: number;
  /** 계획된 축적 길이. 기본 5주. */
  accumulationWeeks?: number;
  /**
   * 방금 끝낸 주의 성격.
   * 디로드 주였다면 수행력·RIR 비교를 건너뛴다 — 볼륨을 절반으로 줄인 주의
   * 기록이 지난주보다 낮은 건 당연하고, 이걸 피로 신호로 읽으면
   * 디로드가 디로드를 부르는 무한 루프에 빠진다.
   */
  lastWeekPhase?: 'accumulation' | 'deload';
  /**
   * 방금 끝낸 주와 그 앞 주의 목표 RIR. 블록은 주마다 일부러 여유를 줄인다(3 → 2 → 1) —
   * 그만큼 줄어든 것은 계획대로 한 것이지 피로가 아니다. 주면 계획한 폭을 빼고 본다.
   */
  plannedRir?: { thisWeek: number; lastWeek: number };
}

const DELOAD_THRESHOLD = 5;

/**
 * 디로드 판정.
 *
 * 한 가지 신호로 결정하지 않는다. 컨디션 나쁜 하루, 잠 못 잔 하루로
 * 블록을 끊으면 진도가 안 나가고, 반대로 신호를 다 무시하면 6주차에 부상이 온다.
 * 그래서 신호마다 가중치를 주고 합산한다.
 */
export function assessFatigue(input: FatigueInput): FatigueAssessment {
  const signals: FatigueSignal[] = [];
  const accumulationWeeks = input.accumulationWeeks ?? 5;
  const index = input.index;

  const thisWeek = sessionsInWeek(input.sessions, input.asOf);
  const lastWeekDate = addDays(weekStart(input.asOf), -1);
  const lastWeek = sessionsInWeek(input.sessions, lastWeekDate);

  // 방금 끝낸 주가 디로드였다면 주간 비교 신호는 의미가 없다.
  const comparable = input.lastWeekPhase !== 'deload';

  // 1) 수행력 하락 — 같은 종목의 추정 1RM이 떨어졌는가
  const dropped = comparable ? droppedLifts(thisWeek, lastWeek, 0.02) : [];
  if (dropped.length >= 2) {
    signals.push({
      id: 'performanceDrop',
      label: `${dropped.length}개 종목에서 들 수 있는 무게가 지난주보다 줄었습니다 (${dropped
        .slice(0, 3)
        .map((id) => index.get(id)?.name ?? id)
        .join(', ')}${dropped.length > 3 ? ' 외' : ''})`,
      weight: 3,
    });
  }

  // 2) RIR 드리프트 — 같은 일을 하는데 더 힘들어졌는가. 계획대로 줄인 몫은 빼고 본다
  const thisRir = comparable ? averageRir(thisWeek) : null;
  const lastRir = comparable ? averageRir(lastWeek) : null;
  const plannedDrop = input.plannedRir ? Math.max(0, input.plannedRir.lastWeek - input.plannedRir.thisWeek) : 0;
  if (thisRir !== null && lastRir !== null && lastRir - thisRir - plannedDrop >= 1) {
    // 이유는 쉬운 말로(오늘 화면 "가볍게 하는 주입니다 … 이유:"에 나간다) — 평균 몇 개 → 몇 개는 자세히(detail)에만
    signals.push({
      id: 'rirDrift',
      label: plannedDrop > 0
        ? '같은 무게가 계획보다 더 무겁게 느껴졌습니다. 세트마다 남는 힘이 지난주보다 많이 줄었습니다'
        : '같은 무게가 지난주보다 더 무겁게 느껴졌습니다. 세트마다 남는 힘이 줄었습니다',
      detail: `세트마다 남은 여유 평균 ${lastRir.toFixed(1)}개 → ${thisRir.toFixed(1)}개` +
        (plannedDrop > 0 ? ` (계획은 ${plannedDrop}개 줄이기)` : ''),
      weight: 2,
    });
  }

  // 3) MRV 초과 부위
  const volume = aggregateVolume(thisWeek, input.index);
  const over = MUSCLE_GROUPS.filter(
    (muscle) => volume[muscle].effectiveSets > input.landmarks[muscle].mrv,
  );
  if (over.length > 0) {
    // 한 부위만 넘긴 것은 그 부위 볼륨을 되돌리면 되는 문제라 가중치를 낮게 준다.
    // 세 부위 이상이 동시에 넘어갔다면 국소 과부하가 아니라 전신 회복 능력을 초과한
    // 것이므로, 다른 신호가 없어도 그 자체로 디로드 사유가 된다.
    const worstRatio = Math.max(
      ...over.map((muscle) => volume[muscle].effectiveSets / input.landmarks[muscle].mrv),
    );
    signals.push({
      id: 'volumeOverMrv',
      label: `${over.map((m) => MUSCLE_LABELS_KO[m]).join(', ')} 세트 수가 한 주 최대를 넘었습니다`,
      weight:
        over.length >= 3
          ? DELOAD_THRESHOLD
          : over.length + (worstRatio >= 1.25 ? 1 : 0),
    });
  }

  // 4~6) 체크인 기반 신호
  const recent = recentCheckIns(input.checkIns ?? [], input.asOf, 7);
  const painDays = recent.filter((checkIn) =>
    (checkIn.pain ?? []).some((report) => report.score >= 3),
  );
  if (painDays.length >= 2) {
    signals.push({
      id: 'jointPain',
      label: `최근 7일 중 ${painDays.length}일에 관절 통증을 3점 이상으로 적었습니다`,
      weight: 3,
    });
  }

  const sleep = mean(recent.map((c) => c.sleepHours).filter(isNumber));
  const soreness = mean(recent.map((c) => c.soreness).filter(isNumber));
  if ((sleep !== null && sleep < 6) || (soreness !== null && soreness >= 7)) {
    signals.push({
      id: 'poorRecovery',
      label:
        sleep !== null && sleep < 6
          ? `최근 7일 평균 수면이 ${sleep.toFixed(1)}시간으로 회복에 부족합니다`
          : `근육통이 평균 ${soreness?.toFixed(1)}점으로 높게 유지되고 있습니다`,
      weight: 2,
    });
  }

  const motivation = mean(recent.map((c) => c.motivation).filter(isNumber));
  if (motivation !== null && motivation <= 3) {
    signals.push({
      id: 'lowMotivation',
      label: '운동하고 싶은 마음이 계속 낮습니다. 몸이 지쳤을 때 흔히 나타납니다',
      weight: 1,
    });
  }

  // 7) 블록 길이 — 신호가 없어도 계획된 주차를 채우면 한 주 비운다
  if (input.weekInBlock >= accumulationWeeks) {
    signals.push({
      id: 'blockComplete',
      label: `가볍게 하는 주 없이 ${input.weekInBlock}주째입니다. 계획한 ${accumulationWeeks}주를 다 채웠습니다`,
      weight: 2,
    });
  }

  const score = signals.reduce((sum, signal) => sum + signal.weight, 0);

  return {
    score,
    threshold: DELOAD_THRESHOLD,
    deloadRecommended: score >= DELOAD_THRESHOLD,
    signals,
  };
}

/** 두 주를 비교해 추정 1RM이 떨어진 종목 id를 돌려준다. */
export function droppedLifts(
  thisWeek: readonly SessionLog[],
  lastWeek: readonly SessionLog[],
  tolerance = 0.02,
): string[] {
  const now = bestE1rmByExercise(thisWeek);
  const before = bestE1rmByExercise(lastWeek);
  const dropped: string[] = [];

  for (const [exerciseId, previous] of before) {
    const current = now.get(exerciseId);
    if (current === undefined) continue;
    if (current < previous * (1 - tolerance)) dropped.push(exerciseId);
  }
  return dropped;
}

export function bestE1rmByExercise(sessions: readonly SessionLog[]): Map<string, number> {
  const best = new Map<string, number>();
  for (const session of sessions) {
    for (const set of session.sets) {
      // 버티는 종목(플랭크)의 reps는 초라 1회 최대로 바꿀 수 없다
      // 도와주는 기계(어시스트 풀업)의 숫자는 도움이라 클수록 쉽다 — 힘 추정에서 뺀다(도움을 줄인 주가 "기록이 떨어졌다"로 읽혔다)
      if (set.warmup || set.reps <= 0 || isTimed(set.exerciseId) || isAssisted(set.exerciseId)) continue;
      const value = estimate1RM(set);
      const previous = best.get(set.exerciseId);
      if (previous === undefined || value > previous) best.set(set.exerciseId, value);
    }
  }
  return best;
}

function averageRir(sessions: readonly SessionLog[]): number | null {
  const values: number[] = [];
  for (const session of sessions) {
    for (const set of session.sets) {
      if (!set.warmup && set.reps > 0 && !isTimed(set.exerciseId)) values.push(set.rir);
    }
  }
  return mean(values);
}

function recentCheckIns(
  checkIns: readonly CheckIn[],
  asOf: string,
  days: number,
): CheckIn[] {
  const from = addDays(asOf, -(days - 1));
  return checkIns.filter((checkIn) => checkIn.date >= from && checkIn.date <= asOf);
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function isNumber(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
