/**
 * 주간 리그 — 같은 단계 사람 열다섯이 한 조, 한 주 점수로 순위를 매기고 다음 주 단계를 정한다.
 *
 * 주인 결정(2026-12-08): 꾸준히 하게 만드는 경쟁. 큰 무대는 보디빌딩 대회처럼 지어낸 이름이고, 무대마다 브론즈 · 실버 ·
 * 골드 세 칸이 있다("전국 대회 · 골드"). 매주 조에서 1~3위는 금 · 은 · 동메달을 받고 한 칸 오르고, 4~10위는 그대로,
 * 11~15위는 한 칸 내려간다 — 다만 그 주 약속을 지켰거나, 내려가지 않는 주(가볍게 하는 주 · 아픈 주 · 처음 참여한 주)이거나,
 * 이미 맨 아래면 내려가지 않는다.
 *
 * 원칙 넷.
 *
 *   1. **무게가 아니라 노력과 꾸준함을 센다.** 점수에 드는 무게는 없다 — 약속한 운동을 한 날, 마친 세트 수, 지난번
 *      같은 세트보다 나아진 세트 수뿐이다. 100kg을 드는 사람과 오늘 시작한 사람이 같은 조에서 겨룰 수 있어야 한다.
 *   2. **모든 칸에 상한이 있다.** 약속 점수는 약속 횟수까지(한 주 400점), 세트 점수는 하루 40점, 늘어난 세트는 한 주
 *      60점. 한 주 만점은 740점이다. 더 하라고 끝없이 미는 점수는 다치게 만든다.
 *   3. **점수는 이 폰에서 계산한다.** 서버로 가는 것은 주 · 점수 · 약속을 지켰는지 · 내려가지 않는 주인지 넷뿐이다.
 *      운동 기록(종목 · 무게 · 횟수) · 통증 · 체중은 이 폰을 떠나지 않는다.
 *   4. **이름은 지어낸 일반 이름이다.** 실제 대회 · 단체 이름(상표)은 쓰지 않는다. 브론즈 · 실버 · 골드 같은 일반 말은 된다.
 *      약속 등급(tier.ts)은 새싹 · 묘목 · 나무 · 큰 나무 · 숲이라 이름이 겹치지 않는다.
 *
 * 판정 규칙은 서버(server/schema.league.sql의 league_outcome)와 같아야 한다. 같은 사례 표로 둘 다 시험한다
 * (server/schema.league.test.sql의 사례 표를 엔진 시험이 그대로 읽는다).
 */
import { buildStreak } from './streak.ts';
import { exerciseById, isAssisted, isTimed, liftedKg } from './exercises.ts';
import { lastSessionFor } from './lastTime.ts';
import { machineOf } from './gymWeight.ts';
import { oneRepMax } from './repmax.ts';
import { addDays, weekStart as mondayOf } from './volume.ts';
import { withParticle } from './korean.ts';
import type { Exercise, SessionLog, SetLog } from './types.ts';

/* ── 사다리 ─────────────────────────────────────── */

/** 큰 무대 여덟 — 아래에서 위로. 이름은 이 표 하나에만 둔다(바꿀 때 여기만 고친다). */
export const LEAGUE_STAGES: readonly string[] = [
  '동네 대회',
  '지역 대회',
  '전국 대회',
  '아마추어 리그',
  '프로 리그',
  '프로 챔피언십',
  '월드 챔피언십',
  '레전드',
];

/** 무대 안의 세 칸 — 아래에서 위로. */
export const LEAGUE_DIVISIONS: readonly string[] = ['브론즈', '실버', '골드'];

/** 한 칸(한 단계)이 한 걸음 — 8 × 3 = 24걸음. 0이 동네 대회 · 브론즈, 23이 레전드 · 골드. */
export const LEAGUE_STEP_COUNT = LEAGUE_STAGES.length * LEAGUE_DIVISIONS.length;
export const LEAGUE_TOP_STEP = LEAGUE_STEP_COUNT - 1;
/** 처음 참여하면 여기서 시작한다 */
export const LEAGUE_START_STEP = 0;

export function clampLeagueStep(step: number): number {
  return Math.max(0, Math.min(LEAGUE_TOP_STEP, Math.floor(Number.isFinite(step) ? step : 0)));
}

/** 걸음 → 무대 · 칸 */
export function leagueStepParts(step: number): { stage: number; division: number } {
  const at = clampLeagueStep(step);
  return { stage: Math.floor(at / LEAGUE_DIVISIONS.length), division: at % LEAGUE_DIVISIONS.length };
}

/** 무대 · 칸 → 걸음 */
export function leagueStepOf(stage: number, division: number): number {
  return clampLeagueStep(stage * LEAGUE_DIVISIONS.length + division);
}

/** "전국 대회 · 골드" — 문장 안에서는 sep을 ' '로("전국 대회 골드로 올라갑니다") */
export function leagueLabel(step: number, sep = ' · '): string {
  const { stage, division } = leagueStepParts(step);
  return `${LEAGUE_STAGES[stage]}${sep}${LEAGUE_DIVISIONS[division]}`;
}

/* ── 한 주 점수 ─────────────────────────────────── */

/** 약속 점수 — 약속한 횟수를 다 채우면 이만큼(주 3회면 한 번에 133점, 주 4회면 100점). 약속을 넘은 날은 0점 */
export const LEAGUE_PROMISE_POINTS = 400;
/** 마친 본세트 하나 */
export const LEAGUE_SET_POINTS = 2;
/** 세트 점수의 하루 상한 — 본세트 스무 개 */
export const LEAGUE_SET_DAY_CAP = 40;
/** 지난번 같은 번호 세트보다 나아진 세트 하나 */
export const LEAGUE_PROGRESS_POINTS = 15;
/** 늘어난 세트 점수의 한 주 상한 — 네 세트 */
export const LEAGUE_PROGRESS_WEEK_CAP = 60;
/** 한 주 만점 = 400 + 40 × 7 + 60 = 740. 서버 표의 check(points between 0 and 740)와 같다 */
export const LEAGUE_MAX_POINTS = LEAGUE_PROMISE_POINTS + LEAGUE_SET_DAY_CAP * 7 + LEAGUE_PROGRESS_WEEK_CAP;

/* ── 그날까지 올릴 수 있는 점수 ───────────────────── */

/**
 * 한 주는 서울 시각으로 센다 — 서버의 league_current_week와 같다. 한국은 서머타임이 없어 늘 UTC+9다.
 */
export const LEAGUE_UTC_OFFSET_HOURS = 9;

function timeOf(at: string | number | Date): number {
  return at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
}

/** 그 시각의 서울 날짜(YYYY-MM-DD) */
export function leagueSeoulDate(at: string | number | Date): string {
  const time = timeOf(at);
  if (!Number.isFinite(time)) return '';
  return new Date(time + LEAGUE_UTC_OFFSET_HOURS * 3_600_000).toISOString().slice(0, 10);
}

/**
 * 그 주의 며칠째인가 — 서울 날짜로 월요일이 1, 일요일이 7. 주가 오기 전이면 1, 지난 주면 7로 붙든다.
 * 서버의 league_points_ceiling과 같은 셈이다.
 */
export function leagueWeekDay(weekStart: string, at: string | number | Date): number {
  const monday = Date.parse(mondayOf(weekStart) + 'T00:00:00Z');
  const today = Date.parse(leagueSeoulDate(at) + 'T00:00:00Z');
  if (!Number.isFinite(monday) || !Number.isFinite(today)) return 7;
  const day = Math.round((today - monday) / 86_400_000) + 1;
  return Math.max(1, Math.min(7, day));
}

/**
 * 그 주 그 시각까지 올릴 수 있는 점수 — min(740, 400 + 40 × 며칠째 + 60).
 *
 * 약속 400은 통째로 둔다. 하루 두 번 운동한 날은 약속을 하루에 두 번 셀 수 있고(streak.ts workoutCount), 하루치 약속
 * 점수는 약속 횟수(400 ÷ 주 몇 회)에 달렸는데 서버는 그 횟수를 모른다 — 횟수를 새로 보내지 않는다(폰을 떠나는 것을 늘리지
 * 않는다). 세트는 하루 40점이라 지난 날만큼, 늘어난 세트 60점은 하루에 다 받을 수 있어 통째로. 그래서 월요일 500 · 화요일
 * 540 · … · 일요일 740이다.
 *
 * 이것이 막는 것은 "월요일 아침에 740점"뿐이다. 고친 앱은 여전히 그날의 상한까지는 올릴 수 있다.
 */
export function leaguePointsCeiling(weekStart: string, at: string | number | Date): number {
  const day = leagueWeekDay(weekStart, at);
  return Math.min(LEAGUE_MAX_POINTS, LEAGUE_PROMISE_POINTS + LEAGUE_SET_DAY_CAP * day + LEAGUE_PROGRESS_WEEK_CAP);
}

export interface LeagueWeekInput {
  /** 지금까지의 운동 기록(오늘 한 것 포함). 지난번 세트를 찾을 때도 쓴다 */
  sessions: readonly SessionLog[];
  /** 그 주의 월요일 */
  weekStart: string;
  /** 주 몇 회 하기로 했는가 */
  target: number;
  /** 오늘 — 이번 주가 끝났는지 본다 */
  today: string;
  /** 덜어내는 주였던 월요일들 — 그 주의 약속은 절반(최소 2회, streak.ts deloadTarget) */
  deloadWeeks?: readonly string[];
  /** 앱을 시작한 날 — 그 주는 남은 날만큼만 약속한다(streak.ts proratedTarget) */
  startDate?: string;
  /** 그 주만 맞춘 약속(밀린 주를 고른 날로 마무리하기로 한 주, streak.ts weekTargets) */
  weekTargets?: Readonly<Record<string, number>>;
  /** 종목 표 — 없으면 기본 종목 표(머신 · 케이블 기록을 같은 헬스장끼리만 견줄 때 쓴다) */
  exercises?: ReadonlyMap<string, Exercise>;
  /**
   * 지금 시각(ISO 또는 ms). 주면 합계를 그 주 그 시각까지의 상한(leaguePointsCeiling)으로 자른다 — 서버가 같은 상한으로
   * 자르므로, 폰이 먼저 맞춰 두면 정직한 폰은 서버에서 잘리는 일이 없다(폰 날짜와 서울 날짜가 어긋난 때도).
   */
  at?: string | number;
}

export interface LeaguePoints {
  weekStart: string;
  total: number;
  max: number;
  /** 그 시각까지 올릴 수 있는 점수(at을 안 줬으면 max) — total은 이것을 넘지 않는다 */
  ceiling: number;
  promise: {
    points: number;
    /** 그 주 운동 횟수(하루 두 번 운동한 날의 두 번째 프로그램 날까지, streak.ts workoutCount) */
    workouts: number;
    /** 점수에 넣은 운동 — 약속 횟수까지 */
    credited: number;
    /** 그 주 약속 횟수(덜어내는 주 · 시작한 주 · 맞춘 주를 반영한 것) */
    target: number;
  };
  sets: { points: number; count: number };
  progress: { points: number; count: number };
  /** 그 주 약속을 지켰는가 */
  promiseKept: boolean;
}

/** 마친 본세트 — 워밍업 · 0회는 뺀다. 서킷의 근력 파트 세트도 진짜 세트라 센다 */
function workingSet(set: SetLog): boolean {
  return !set.warmup && set.reps > 0;
}

/** 날짜마다 기록 하나 — 같은 날짜가 둘이면(오늘 것을 붙였을 때) 본세트가 많은 쪽 */
function sessionsByDate(sessions: readonly SessionLog[], from: string, to: string): Map<string, SessionLog> {
  const out = new Map<string, SessionLog>();
  for (const session of sessions) {
    if (!session || session.deleted || session.date < from || session.date > to) continue;
    const had = out.get(session.date);
    const count = (session.sets ?? []).filter(workingSet).length;
    if (!had || count > (had.sets ?? []).filter(workingSet).length) out.set(session.date, session);
  }
  return out;
}

/** 견줄 때 쓰는 무게 — 도와주는 기계는 체중 − 도움(보통 체중으로 친다. 같은 사람끼리 빼는 값이라 차이만 본다) */
const NOMINAL_BODYWEIGHT_KG = 70;

/**
 * 지난번 같은 번호 세트보다 나아졌는가 — 같은 무게로 더 했거나, 추정 1회 최대(repmax.ts oneRepMax, 남은 힘 포함)가 올랐다.
 * 버티는 종목은 같은 무게로 더 버틴 것만 센다(초를 1회 최대로 바꾸면 뜻이 없다).
 */
export function beatsLastSet(today: SetLog, last: SetLog | null | undefined): boolean {
  if (!last || !workingSet(today) || !workingSet(last)) return false;
  const sameWeight = Math.abs(today.weightKg - last.weightKg) < 0.01;
  if (sameWeight && today.reps > last.reps) return true;
  if (isTimed(today.exerciseId)) return false;
  const nowKg = liftedKg(today, NOMINAL_BODYWEIGHT_KG) ?? today.weightKg;
  const thenKg = liftedKg(last, NOMINAL_BODYWEIGHT_KG) ?? last.weightKg;
  if (nowKg <= 0 || thenKg <= 0) return false;
  const rir = (set: SetLog) => Math.min(5, Math.max(0, Number.isFinite(set.rir) ? set.rir : 0));
  const now = Math.round(oneRepMax({ weightKg: nowKg, reps: today.reps, rir: rir(today) }) * 10) / 10;
  const then = Math.round(oneRepMax({ weightKg: thenKg, reps: last.reps, rir: rir(last) }) * 10) / 10;
  return now > then;
}

function exerciseFor(id: string, index?: ReadonlyMap<string, Exercise>): Exercise {
  // 모르는 종목(직접 만든 것)은 헬스장을 가리지 않는 종목으로 본다 — 지난번 찾기에 쓰는 것은 id · 기구뿐이다
  return index?.get(id) ?? exerciseById(id) ?? ({ id, equipment: isAssisted(id) ? 'machine' : 'barbell' } as Exercise);
}

/**
 * 한 주 점수 — 이 폰에서만 계산한다.
 *
 *   약속   운동 한 번에 400 / 약속 횟수, 약속 횟수까지(최대 400). 세는 법은 약속 카드와 같다(streak.ts) — 서킷만 한 날도
 *          운동한 날, 하루 두 번 운동한 날의 두 번째가 프로그램 다음 날이면 한 번 더, 덜어내는 주 · 시작한 주 · 밀린 주를
 *          맞춘 주는 그 주의 약속 횟수로.
 *   세트   마친 본세트 하나에 2점, 하루 40점까지(일곱 날이면 280).
 *   늘어난 세트  지난번 같은 종목 같은 번호 세트보다 나아진 세트 하나에 15점, 한 주 60점까지. 지난번은 운동 화면의
 *          "지난번" 줄과 같은 범위(lastTime.ts lastSessionFor — 머신 · 케이블은 같은 헬스장 · 같은 기계끼리).
 *
 * 만점 740점. 점수에 무게 자체는 들어가지 않는다.
 */
export function leagueWeekPoints(input: LeagueWeekInput): LeaguePoints {
  const monday = mondayOf(input.weekStart);
  const sunday = addDays(monday, 6);
  const streak = buildStreak({
    sessions: input.sessions,
    thisMonday: monday,
    target: Math.max(1, Math.round(input.target) || 1),
    deloadWeeks: input.deloadWeeks,
    lookbackWeeks: 1,
    today: input.today,
    startDate: input.startDate,
    weekTargets: input.weekTargets,
  });
  const week = streak.thisWeek;
  const target = Math.max(1, week.target);
  const credited = Math.min(week.days, target);
  const promisePoints = Math.round((LEAGUE_PROMISE_POINTS * credited) / target);

  const days = [...sessionsByDate(input.sessions, monday, sunday).values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  let setCount = 0;
  let setPoints = 0;
  let progressCount = 0;
  for (const session of days) {
    const sets = (session.sets ?? []).filter(workingSet);
    setCount += sets.length;
    setPoints += Math.min(LEAGUE_SET_DAY_CAP, sets.length * LEAGUE_SET_POINTS);

    // 종목 · 기계마다 오늘 몇 번째 세트인가 — 지난번 같은 번호 세트와 견준다(지난번 세트가 더 적었으면 넘는 세트는 견주지 않는다)
    const order = new Map<string, number>();
    const lastCache = new Map<string, SetLog[]>();
    for (const set of sets) {
      const key = set.exerciseId + '|' + machineOf(set);
      const at = order.get(key) ?? 0;
      order.set(key, at + 1);
      let previous = lastCache.get(key);
      if (!previous) {
        const last = lastSessionFor(input.sessions, exerciseFor(set.exerciseId, input.exercises), session.date, {
          gymId: session.gymId, machine: set.machine,
        });
        previous = last ? last.sets : [];
        lastCache.set(key, previous);
      }
      if (beatsLastSet(set, previous[at])) progressCount += 1;
    }
  }
  const progressPoints = Math.min(LEAGUE_PROGRESS_WEEK_CAP, progressCount * LEAGUE_PROGRESS_POINTS);
  const ceiling = input.at === undefined ? LEAGUE_MAX_POINTS : leaguePointsCeiling(monday, input.at);
  const total = Math.min(ceiling, promisePoints + setPoints + progressPoints);

  return {
    weekStart: monday,
    total,
    max: LEAGUE_MAX_POINTS,
    ceiling,
    promise: { points: promisePoints, workouts: week.days, credited, target },
    sets: { points: setPoints, count: setCount },
    progress: { points: progressPoints, count: progressCount },
    promiseKept: week.kept,
  };
}

/** 점수 내역 — 화면의 "약속 · 세트 · 늘어난 세트" 세 줄 */
export function leaguePointsBreakdown(points: LeaguePoints): { key: 'promise' | 'sets' | 'progress'; label: string; points: number; max: number; note: string }[] {
  return [
    { key: 'promise', label: '약속', points: points.promise.points, max: LEAGUE_PROMISE_POINTS, note: `${points.promise.credited} / ${points.promise.target}번` },
    { key: 'sets', label: '세트', points: points.sets.points, max: LEAGUE_SET_DAY_CAP * 7, note: `${points.sets.count}세트 · 하루 ${LEAGUE_SET_DAY_CAP}점까지` },
    { key: 'progress', label: '늘어난 세트', points: points.progress.points, max: LEAGUE_PROGRESS_WEEK_CAP, note: `${points.progress.count}세트 · 한 주 ${LEAGUE_PROGRESS_WEEK_CAP}점까지` },
  ];
}

/* ── 조 순위 ─────────────────────────────────────── */

/** 한 조의 사람 수 */
export const LEAGUE_GROUP_MAX = 15;
/** 이 순위까지 오른다(메달) */
export const LEAGUE_PROMOTE_RANKS = 3;
/** 이 순위부터 내려간다 */
export const LEAGUE_DEMOTE_FROM = 11;
/** 조가 이보다 작으면 1위만 오르고 아무도 내려가지 않는다 */
export const LEAGUE_SMALL_GROUP = 5;

export interface LeagueRankRow {
  id: string;
  points: number;
  /** 그 점수에 닿은 때(ISO). 아직 안 올렸으면 없음 — 맨 뒤로 */
  updatedAt?: string | null;
}

/**
 * 순위 — 점수가 높은 순, 같으면 그 점수에 먼저 닿은 사람(updatedAt), 그래도 같으면 id. 서버의 league_my_week ·
 * league_rollover와 같은 순서다(order by points desc, updated_at asc nulls last, user_id).
 */
export function rankLeagueGroup<T extends LeagueRankRow>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = rows.slice().sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const ta = a.updatedAt ? Date.parse(a.updatedAt) : Number.POSITIVE_INFINITY;
    const tb = b.updatedAt ? Date.parse(b.updatedAt) : Number.POSITIVE_INFINITY;
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return sorted.map((row, at) => ({ ...row, rank: at + 1 }));
}

/**
 * 방금 오른 내 점수로 몇 위쯤인가 — 서버에서 새로 받기 전에 운동 끝 한 줄에 쓴다. 같은 점수인 사람은 먼저 닿았으니 앞에 둔다.
 */
export function estimateLeagueRank(myPoints: number, others: readonly number[]): number {
  return 1 + others.filter((points) => points >= myPoints).length;
}

/* ── 한 주 판정 ─────────────────────────────────── */

export type LeagueMedal = 'gold' | 'silver' | 'bronze';
export type LeagueMove = 'up' | 'stay' | 'down';
/**
 * 그대로 남은 까닭 — 내려갈 자리였는데 안 내려갔거나(kept · protected · bottom), 오를 자리였는데 못 올랐다(top · noPoints).
 */
export type LeagueHeld = 'kept' | 'protected' | 'bottom' | 'top' | 'noPoints';

export const LEAGUE_MEDALS: readonly LeagueMedal[] = ['gold', 'silver', 'bronze'];
export const LEAGUE_MEDAL_LABELS_KO: Record<LeagueMedal, string> = { gold: '금메달', silver: '은메달', bronze: '동메달' };

export interface LeagueOutcomeInput {
  /** 조에서 몇 위(1부터) */
  rank: number;
  /** 조 사람 수(1..15) */
  groupSize: number;
  /** 그 주의 걸음 */
  step: number;
  /** 그 주 점수 — 0점이면 오르지 않고 메달도 없다(아무도 안 한 조에서 메달이 나오지 않게) */
  points: number;
  /** 그 주 약속을 지켰는가 */
  promiseKept: boolean;
  /** 내려가지 않는 주인가 — 가볍게 하는 주 · 아픈 주(통증 5점 이상을 적은 주) · 처음 참여한 주 */
  protectedWeek: boolean;
}

export interface LeagueOutcome {
  move: LeagueMove;
  stepAfter: number;
  medal: LeagueMedal | null;
  held: LeagueHeld | null;
}

/** 이 조에서 몇 위까지 오르는가 — 다섯 명 이상이면 3위까지, 그보다 작으면 1위만 */
export function leaguePromoteRanks(groupSize: number): number {
  return groupSize >= LEAGUE_SMALL_GROUP ? LEAGUE_PROMOTE_RANKS : 1;
}

/** 이 조에서 내려갈 수 있는 자리가 있는가 — 다섯 명 이상이고 11위가 있을 때 */
export function leagueDemoteFrom(groupSize: number): number | null {
  return groupSize >= LEAGUE_SMALL_GROUP && groupSize >= LEAGUE_DEMOTE_FROM ? LEAGUE_DEMOTE_FROM : null;
}

/**
 * 한 주 판정 — 서버의 league_outcome과 똑같다.
 *
 *   1~3위(조가 다섯 명보다 작으면 1위만) — 금 · 은 · 동메달, 한 칸 오른다. 맨 위(레전드 · 골드)면 메달만. 0점이면 둘 다 없다.
 *   4~10위 — 그대로.
 *   11~15위 — 한 칸 내려간다. 다만 약속을 지켰으면 · 내려가지 않는 주면 · 이미 맨 아래면 그대로.
 *   조가 다섯 명보다 작으면 아무도 내려가지 않는다.
 */
export function leagueOutcome(input: LeagueOutcomeInput): LeagueOutcome {
  const size = Math.max(1, Math.min(LEAGUE_GROUP_MAX, Math.floor(input.groupSize) || 1));
  const rank = Math.max(1, Math.min(size, Math.floor(input.rank) || 1));
  const step = clampLeagueStep(input.step);
  if (rank <= leaguePromoteRanks(size)) {
    if (!(input.points > 0)) return { move: 'stay', stepAfter: step, medal: null, held: 'noPoints' };
    const medal = LEAGUE_MEDALS[rank - 1]!;
    if (step >= LEAGUE_TOP_STEP) return { move: 'stay', stepAfter: step, medal, held: 'top' };
    return { move: 'up', stepAfter: step + 1, medal, held: null };
  }
  const demoteFrom = leagueDemoteFrom(size);
  if (demoteFrom !== null && rank >= demoteFrom) {
    if (input.promiseKept) return { move: 'stay', stepAfter: step, medal: null, held: 'kept' };
    if (input.protectedWeek) return { move: 'stay', stepAfter: step, medal: null, held: 'protected' };
    if (step <= 0) return { move: 'stay', stepAfter: step, medal: null, held: 'bottom' };
    return { move: 'down', stepAfter: step - 1, medal: null, held: null };
  }
  return { move: 'stay', stepAfter: step, medal: null, held: null };
}

export interface LeagueMedals {
  gold: number;
  silver: number;
  bronze: number;
}

/** 메달은 사람마다 쌓인다 */
export function addLeagueMedal(medals: LeagueMedals, medal: LeagueMedal | null | undefined): LeagueMedals {
  const base = { gold: Math.max(0, medals.gold | 0), silver: Math.max(0, medals.silver | 0), bronze: Math.max(0, medals.bronze | 0) };
  if (!medal) return base;
  return { ...base, [medal]: base[medal] + 1 };
}

/* ── 화면 문장 ───────────────────────────────────── */

/** "15명 중 4위" */
export function leagueRankLine(rank: number, groupSize: number): string {
  return `${groupSize}명 중 ${rank}위`;
}

/**
 * 내 자리에서 볼 한 줄 — 오르는 자리면 "3위까지 올라갑니다", 내려가는 자리면 "11위부터 내려갑니다 · 약속을 지키면 그대로".
 * 내려가는 자리여도 이미 약속을 지켰거나 내려가지 않는 주면 그렇다고 말한다. 조가 작으면 "1위만 올라갑니다 · 내려가는 사람은 없습니다".
 */
export function leagueZoneLine(rank: number, groupSize: number, safe: { kept?: boolean; protectedWeek?: boolean } = {}): string {
  const promote = leaguePromoteRanks(groupSize);
  if (promote === 1) return '1위만 올라갑니다 · 내려가는 사람은 없습니다';
  const demote = leagueDemoteFrom(groupSize);
  if (demote !== null && rank >= demote) {
    if (safe.kept) return `${demote}위부터 내려갑니다 · 약속을 지켜서 이번 주는 그대로`;
    if (safe.protectedWeek) return `${demote}위부터 내려갑니다 · 이번 주는 내려가지 않는 주입니다`;
    return `${demote}위부터 내려갑니다 · 약속을 지키면 그대로`;
  }
  return `${promote}위까지 올라갑니다`;
}

/** "이번 주 끝까지 3일" · 일요일이면 "오늘이 이번 주 마지막 날입니다" */
export function leagueDaysLeftLine(today: string): string {
  const sunday = addDays(mondayOf(today), 6);
  const left = Math.round((Date.parse(sunday + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
  return left > 0 ? `이번 주 끝까지 ${left}일` : '오늘이 이번 주 마지막 날입니다';
}

/** 운동 끝 한 줄 — "리그 +38점 · 15명 중 4위". 오른 점수가 없으면 "리그 15명 중 4위 · 이번 주 320점" */
export function leagueDoneLine(gained: number, total: number, rank: number | null, groupSize: number | null): string {
  const where = rank && groupSize ? leagueRankLine(rank, groupSize) : null;
  if (gained > 0) return where ? `리그 +${gained}점 · ${where}` : `리그 +${gained}점`;
  return where ? `리그 ${where} · 이번 주 ${total}점` : `리그 이번 주 ${total}점`;
}

export interface LeagueResult {
  weekStart: string;
  stepBefore: number;
  stepAfter: number;
  rank: number;
  groupSize: number;
  medal: LeagueMedal | null;
  held: LeagueHeld | null;
}

/**
 * 월요일 결과 카드 — 제목 한 줄과 덧붙임 한 줄.
 *   "지난주 2위 · 은메달 · 전국 대회 실버로 올라갑니다"
 *   "지난주 6위 · 그대로 전국 대회 · 실버입니다"
 *   "지난주 13위 · 약속을 지켜서 그대로 전국 대회 · 실버입니다"
 *   "지난주 14위 · 한 단계 내려갑니다" + "지역 대회 · 골드에서 다시 합니다 — 약속을 지키면 내려가지 않습니다"
 */
export function leagueResultLines(result: LeagueResult): { title: string; sub: string } {
  const head = `지난주 ${result.rank}위`;
  const after = leagueLabel(result.stepAfter);
  if (result.medal) {
    const medal = LEAGUE_MEDAL_LABELS_KO[result.medal];
    if (result.stepAfter > result.stepBefore) {
      return { title: `${head} · ${medal} · ${withParticle(leagueLabel(result.stepAfter, ' '), '으로/로')} 올라갑니다`, sub: '이번 주는 새 조에서 시작합니다.' };
    }
    return { title: `${head} · ${medal} · ${withParticle(after, '을/를')} 지켰습니다`, sub: '가장 높은 단계입니다.' };
  }
  if (result.stepAfter < result.stepBefore) {
    return { title: `${head} · 한 단계 내려갑니다`, sub: `${after}에서 다시 합니다 — 약속을 지키면 내려가지 않습니다.` };
  }
  if (result.held === 'kept') return { title: `${head} · 약속을 지켜서 그대로 ${after}입니다`, sub: '약속을 지킨 주는 내려가지 않습니다.' };
  if (result.held === 'protected') return { title: `${head} · 내려가지 않는 주라 그대로 ${after}입니다`, sub: '가볍게 하는 주 · 아픈 주 · 처음 참여한 주는 내려가지 않습니다.' };
  if (result.held === 'noPoints') return { title: `${head} · 그대로 ${after}입니다`, sub: '점수가 있어야 올라갑니다.' };
  return { title: `${head} · 그대로 ${after}입니다`, sub: '이번 주는 새 조에서 시작합니다.' };
}

/* ── 참여 권하기 ─────────────────────────────────── */

/**
 * 첫날부터 경쟁을 들이밀면 처음 온 사람이 겁먹고 떠난다. 그래서 리그는 **두 주 연속 약속을 지킨 뒤에** 한 번만 권한다 —
 * 운동 끝 카드에 조용한 한 줄("2주 연속 약속을 지켰습니다 · 주간 리그 참여해 보기 ›")과 "괜찮습니다". 오늘 화면의 운동
 * 전에는 아무것도 띄우지 않는다.
 */
export const LEAGUE_INVITE_WEEKS = 2;
export const LEAGUE_INVITE_LINE_KO = `${LEAGUE_INVITE_WEEKS}주 연속 약속을 지켰습니다`;
export const LEAGUE_INVITE_LINK_KO = '주간 리그 참여해 보기 ›';
export const LEAGUE_INVITE_DISMISS_KO = '괜찮습니다';

export interface LeagueInviteInput {
  /** 약속 주 결과(streak.ts buildStreak().weeks) — 어느 순서든 */
  weeks: readonly { weekStart: string; kept: boolean }[];
  /** 이번 주 월요일 */
  thisMonday: string;
  /** 오늘 */
  today: string;
  /** 서버에 연결된 앱인가(빌드에 서버가 없으면 권하지 않는다 — 참여할 수 없다) */
  server: boolean;
  /** 이미 참여했는가 */
  joined: boolean;
  /** "괜찮습니다"를 눌렀거나 한 번 참여했는가 — 그러면 다시는 권하지 않는다 */
  dismissed: boolean;
  /** 권한 날(처음 운동 끝 카드에 띄운 날) — 그날만 띄운다. 한 번 권하면 다음 날부터는 안 띄운다 */
  offeredOn?: string | null;
}

/**
 * 지금 리그를 권할 때인가 — 리그 밖 사람이 끝난 지난 두 주에 모두 약속을 지켰으면(약속 카드와 같은 셈: 가볍게 하는 주는
 * 그 주의 줄인 약속을 지켰으면 지킨 주, 쉼표로 살린 주는 지킨 주가 아니다) 한 번. 권하는 것은 한 날뿐이다.
 */
export function leagueInviteDue(input: LeagueInviteInput): boolean {
  if (!input.server || input.joined || input.dismissed) return false;
  if (input.offeredOn && input.offeredOn !== input.today) return false;
  const monday = mondayOf(input.thisMonday);
  for (let back = 1; back <= LEAGUE_INVITE_WEEKS; back += 1) {
    const start = addDays(monday, -7 * back);
    const week = input.weeks.find((item) => item.weekStart === start);
    if (!week || !week.kept) return false;
  }
  return true;
}

export interface LeagueJoinCardInput extends LeagueInviteInput {
  /** 이 폰에 리그 상태가 남아 있다(참여했는데 로그아웃한 사람) — "로그인하면 리그가 다시 보입니다" */
  member?: boolean;
}

/**
 * 기록 탭에 리그 참여 안내 카드를 둘 때인가. 첫날부터 내 선수(시즌) 카드 옆에 리그 카드를 두면 처음 온 사람이 사다리 둘을
 * 한꺼번에 본다. 그래서 권할 때가 된 뒤(leagueInviteDue — 끝난 지난 두 주 약속을 지켰다)나, 권하는 한 줄을 한 번 보았거나
 * "괜찮습니다"를 누른 뒤(한 번 참여했다가 그만둔 사람도)에만 둔다. 그 전에는 내 정보 › 코치 · 알림의 조용한 한 줄
 * "주간 리그 참여하기"로만 참여한다. 참여한 사람은 리그 카드를 보므로 여기서는 늘 아니다.
 */
export function leagueJoinCardDue(input: LeagueJoinCardInput): boolean {
  if (input.joined) return false;
  if (input.member || input.dismissed || input.offeredOn) return true;
  return leagueInviteDue(input);
}
