/**
 * 올해 돌아보기 · 지난달 돌아보기.
 *
 * 한 해(또는 한 달)가 끝날 때 손에 남는 한 장이다. 주간 리포트(weeklyReport.ts)와 같은 태도로 — 잘한 때만 예쁘게 뽑지
 * 않는다. 적게 한 해는 적게 했다고 쓴다("올해 12일 운동했습니다"). 칭찬하는 말을 지어내지 않는다.
 *
 * 줄은 이것뿐이다(없으면 그 줄을 뺀다).
 *
 *   운동한 날        약속 카드와 같은 셈(streak.ts hasWorkout) — 서킷만 한 날도 센다. 하루 두 번 운동한 날은 하루로.
 *   약속을 지킨 주   약속 카드의 주 결과(streak.ts buildStreak) — 그 기간 안에 통째로 든 끝난 주만, 시작한 주부터.
 *   가장 많이 는 종목  기록 탭의 "한 번에 들 힘(짐작)"(repmax.ts oneRepMax, progress.ts liftProgress와 같은 셈)이 그 기간
 *                   처음 한 달(한 달 돌아보기는 처음 한 주)과 마지막 한 달 사이에 가장 많이 오른 종목. 그 기간에 세 번
 *                   넘게 한 종목만. 머신 · 케이블 · 스미스 · 밴드는 같은 헬스장 · 같은 기계끼리만 견준다(gymWeight.ts
 *                   weightHistoryFor와 같은 범위). 2.5kg보다 작게 오른 것은 짐작의 흔들림이라 늘었다고 하지 않는다.
 *   새 최고 기록     운동 끝 창의 "오늘 세운 신기록"과 같은 셈(summary.ts findRecords — progress.ts personalRecords로
 *                   견주고, 전에 한 적 없는 종목은 빼는 앱의 doneBefore)을 그 기간의 날마다 더한 것.
 *   리그             리그에 참여했을 때만 — 그 기간에 받은 메달과 가장 높이 간 단계.
 *
 * 체중 · 통증 · 식단은 넣지 않는다. 이 폰에서만 계산하고, 공유는 사람이 직접 누를 때만 한다.
 *
 * 언제 보이는가(recapWindow): 올해 돌아보기는 12월 26일부터 다음 해 1월 7일까지(끝나 가는 해 · 막 끝난 해), 지난달
 * 돌아보기는 2월~12월의 1일부터 7일까지(바로 앞 달). 1월 1~7일에는 올해 돌아보기만 — 12월 돌아보기는 없다.
 * 운동한 날이 한 해 4일보다 적거나 한 달 2일보다 적으면 아예 안 보인다(돌아볼 것이 없다).
 */
import { buildStreak, hasWorkout } from './streak.ts';
import { oneRepMax } from './repmax.ts';
import { exerciseById, exerciseLabel, isAssisted, isTimed } from './exercises.ts';
import { isGymSpecific, machineOf } from './gymWeight.ts';
import { MEANINGFUL_KG } from './comparison.ts';
import { addDays, weekStart } from './volume.ts';
import { leagueLabel, type LeagueResult } from './league.ts';
import type { Exercise, SessionLog, SetLog } from './types.ts';

export type RecapKind = 'year' | 'month';

export interface RecapWindow {
  kind: RecapKind;
  year: number;
  /** 한 달 돌아보기의 달(1~12) */
  month?: number;
  /** 이 돌아보기를 가리키는 열쇠 — 'year:2026' · 'month:2026-11'(본 것을 적어 둘 때) */
  key: string;
}

/** 이보다 적게 운동한 기간은 돌아보지 않는다 */
export const RECAP_MIN_DAYS: Record<RecapKind, number> = { year: 4, month: 2 };
/** 가장 많이 는 종목 — 그 기간에 이만큼은 해야 견준다 */
export const RECAP_MIN_SESSIONS = 3;
/** 올해 돌아보기가 뜨는 날 — 12월 이날부터 다음 해 1월 RECAP_LAST_DAY일까지 */
export const RECAP_YEAR_FROM_DAY = 26;
/** 한 달 돌아보기가 뜨는 날 — 1일부터 이날까지 */
export const RECAP_LAST_DAY = 7;

function pad(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

function parts(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map((part) => Number(part));
  return { year: year || 0, month: month || 0, day: day || 0 };
}

function lastDayOf(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function recapKey(kind: RecapKind, year: number, month?: number): string {
  return kind === 'year' ? `year:${year}` : `month:${year}-${pad(month ?? 1)}`;
}

/**
 * 오늘 보일 돌아보기 — 없으면 null.
 *   12월 26~31일   → 올해 돌아보기(그해)
 *   1월 1~7일      → 올해 돌아보기(막 끝난 해) — 12월 돌아보기는 없다
 *   2~12월 1~7일   → 바로 앞 달 돌아보기
 */
export function recapWindow(today: string): RecapWindow | null {
  const { year, month, day } = parts(today);
  if (!year || !month || !day) return null;
  if (month === 12 && day >= RECAP_YEAR_FROM_DAY) return { kind: 'year', year, key: recapKey('year', year) };
  if (month === 1 && day <= RECAP_LAST_DAY) return { kind: 'year', year: year - 1, key: recapKey('year', year - 1) };
  if (day <= RECAP_LAST_DAY) return { kind: 'month', year, month: month - 1, key: recapKey('month', year, month - 1) };
  return null;
}

/** 그 기간의 첫날 · 끝날 */
export function recapPeriod(window: Pick<RecapWindow, 'kind' | 'year' | 'month'>): { from: string; to: string } {
  if (window.kind === 'year') return { from: `${window.year}-01-01`, to: `${window.year}-12-31` };
  const month = window.month ?? 1;
  return { from: `${window.year}-${pad(month)}-01`, to: `${window.year}-${pad(month)}-${pad(lastDayOf(window.year, month))}` };
}

export interface RecapOptions {
  /** 오늘(YYYY-MM-DD) — 끝난 주만 세고, "올해"라고 부를지 정한다 */
  today: string;
  /** 주 몇 회 하기로 했는가(약속 카드와 같은 값) */
  target: number;
  /** 시작한 날 — 그 주부터 센다(없으면 첫 운동 날, streak.ts와 같다) */
  startDate?: string;
  /** 덜어내는 주였던 월요일들 */
  deloadWeeks?: readonly string[];
  /** 그 주만 맞춘 약속(streak.ts weekTargets) */
  weekTargets?: Readonly<Record<string, number>>;
  /** 종목 표 — 이름 · 기구(머신인지)를 본다. 없으면 기본 종목 표 */
  index?: ReadonlyMap<string, Exercise>;
  /** 남은 힘 신고 보정(기록 탭 그래프와 같은 값) */
  rirOffset?: number;
  /** 리그에 참여했으면 그동안의 결과 — 참여 안 했으면 넘기지 않는다(리그 줄이 없다) */
  leagueResults?: readonly LeagueResult[] | null;
}

export type RecapLineKey = 'weeks' | 'improved' | 'records' | 'league';

export interface RecapLine {
  key: RecapLineKey;
  /** "약속을 지킨 주" */
  label: string;
  /** "48주 중 40주" */
  value: string;
  /** 작은 덧말 — 화면에만(공유 이미지 · 글에는 넣지 않는다) */
  note?: string;
}

export interface RecapImproved {
  exerciseId: string;
  name: string;
  /** 오른 만큼(kg, 0.5 단위) */
  gainKg: number;
  /** 그 기간에 한 횟수(같은 헬스장 · 기계 범위) */
  sessions: number;
}

export interface Recap extends RecapWindow {
  from: string;
  to: string;
  /** "2026년 돌아보기" · "11월 돌아보기" */
  title: string;
  /** 운동한 날 한 줄 — "올해 156일 운동했습니다" · "11월에 12일 운동했습니다" */
  headline: string;
  workoutDays: number;
  keptWeeks: number;
  /** 그 기간 안에 통째로 든 끝난 주(시작한 주부터) */
  weeks: number;
  improved: RecapImproved | null;
  /** 새 최고 기록 수 */
  records: number;
  league: { gold: number; silver: number; bronze: number; topStep: number } | null;
  lines: RecapLine[];
}

/* ── 운동한 날 ─────────────────────────────────── */

function liveSessions(history: readonly SessionLog[]): SessionLog[] {
  return history.filter((session) => session && !session.deleted && typeof session.date === 'string');
}

/** 그 기간에 운동한 날 수 — 서킷만 한 날도, 하루 두 번 운동한 날은 하루로 */
export function recapWorkoutDays(history: readonly SessionLog[], from: string, to: string): number {
  const days = new Set<string>();
  for (const session of liveSessions(history)) {
    if (session.date < from || session.date > to) continue;
    if (hasWorkout(session)) days.add(session.date);
  }
  return days.size;
}

/* ── 약속을 지킨 주 ──────────────────────────────── */

/** 그 기간 안에 통째로 든 끝난 주 중 약속을 지킨 주 — 시작한 주부터(그 전 주는 "없는 주"다) */
export function recapKeptWeeks(history: readonly SessionLog[], from: string, to: string, options: RecapOptions): { kept: number; weeks: number } {
  const sessions = liveSessions(history);
  const thisMonday = weekStart(options.today);
  const firstMonday = weekStart(from);
  const span = Math.round((Date.parse(thisMonday + 'T00:00:00Z') - Date.parse(firstMonday + 'T00:00:00Z')) / (7 * 86_400_000));
  if (!Number.isFinite(span) || span < 0) return { kept: 0, weeks: 0 };
  const streak = buildStreak({
    sessions,
    thisMonday,
    target: Math.max(1, Math.round(options.target) || 1),
    deloadWeeks: options.deloadWeeks,
    lookbackWeeks: span + 1,
    today: options.today,
    startDate: options.startDate,
    weekTargets: options.weekTargets,
  });
  // 시작한 날 — streak.ts와 같은 셈(가입한 날을 알면 그날, 그보다 앞선 운동이 있으면 첫 운동 날)
  const firstDay = sessions.filter(hasWorkout).map((session) => session.date).sort()[0];
  const start = options.startDate && (!firstDay || options.startDate <= firstDay) ? options.startDate : firstDay;
  let kept = 0;
  let weeks = 0;
  for (const week of streak.weeks) {
    const sunday = addDays(week.weekStart, 6);
    if (week.weekStart < from || sunday > to || sunday >= options.today) continue;
    if (!start || sunday < start) continue;
    weeks += 1;
    if (week.kept) kept += 1;
  }
  return { kept, weeks };
}

/* ── 가장 많이 는 종목 ───────────────────────────── */

function exerciseOf(id: string, index?: ReadonlyMap<string, Exercise>): Exercise | null {
  return index?.get(id) ?? exerciseById(id) ?? null;
}

/** 한 번에 들 힘(짐작) — 기록 탭 그래프 · 종목별 최고 기록(progress.ts)과 같은 셈 */
function strengthOf(set: SetLog, rirOffset: number): number {
  return oneRepMax({ ...set, rir: Math.min(5, Math.max(0, set.rir + rirOffset)) });
}

/** 힘을 견주는 세트인가 — 무게를 실은 본세트. 도와주는 기계(도움이 클수록 쉽다) · 버티는 종목(초)은 뺀다 */
function strengthSet(set: SetLog): boolean {
  return !set.warmup && set.reps > 0 && set.weightKg > 0 && !isAssisted(set.exerciseId) && !isTimed(set.exerciseId);
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * 그 기간에 가장 많이 는 종목 — 처음 묶음(한 해면 처음 한 달, 한 달이면 처음 한 주)의 가장 센 세트와 마지막 묶음의
 * 가장 센 세트의 차이. 머신 · 케이블 · 스미스 · 밴드는 헬스장 · 기계마다 따로 견준다(숫자가 기계마다 다르다).
 * 그 범위에서 세 번 넘게 한 종목만, 2.5kg 넘게 오른 것만. 없으면 null.
 */
export function recapMostImproved(
  history: readonly SessionLog[], from: string, to: string, kind: RecapKind,
  options: Pick<RecapOptions, 'index' | 'rirOffset'> = {},
): RecapImproved | null {
  const offset = options.rirOffset ?? 0;
  const bucketOf = (date: string) => (kind === 'year' ? date.slice(0, 7) : weekStart(date));
  /** 범위 열쇠 → { 종목, 날짜 → 그날 가장 센 값 } */
  const scopes = new Map<string, { exerciseId: string; byDate: Map<string, number> }>();
  for (const session of liveSessions(history)) {
    if (session.date < from || session.date > to) continue;
    for (const set of session.sets ?? []) {
      if (!strengthSet(set)) continue;
      const exercise = exerciseOf(set.exerciseId, options.index);
      const key = exercise && isGymSpecific(exercise)
        ? `${set.exerciseId}|${session.gymId ?? ''}|${machineOf(set)}`
        : set.exerciseId;
      let scope = scopes.get(key);
      if (!scope) {
        scope = { exerciseId: set.exerciseId, byDate: new Map() };
        scopes.set(key, scope);
      }
      const value = strengthOf(set, offset);
      const had = scope.byDate.get(session.date);
      if (had === undefined || value > had) scope.byDate.set(session.date, value);
    }
  }

  let best: (RecapImproved & { raw: number }) | null = null;
  for (const scope of scopes.values()) {
    if (scope.byDate.size < RECAP_MIN_SESSIONS) continue;
    const dates = [...scope.byDate.keys()].sort();
    const firstBucket = bucketOf(dates[0]!);
    const lastBucket = bucketOf(dates[dates.length - 1]!);
    if (firstBucket === lastBucket) continue;
    let first = 0;
    let last = 0;
    for (const [date, value] of scope.byDate) {
      if (bucketOf(date) === firstBucket) first = Math.max(first, value);
      if (bucketOf(date) === lastBucket) last = Math.max(last, value);
    }
    const raw = last - first;
    if (raw < MEANINGFUL_KG) continue;
    const name = exerciseLabel(scope.exerciseId, options.index);
    if (!best || raw > best.raw || (raw === best.raw && scope.byDate.size > best.sessions)) {
      best = { exerciseId: scope.exerciseId, name, gainKg: roundHalf(raw), sessions: scope.byDate.size, raw };
    }
  }
  if (!best) return null;
  return { exerciseId: best.exerciseId, name: best.name, gainKg: best.gainKg, sessions: best.sessions };
}

/* ── 새 최고 기록 ─────────────────────────────────── */

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * 그 기간의 새 최고 기록 수 — 운동 끝 창의 "오늘 세운 신기록"을 날마다 센 것과 같다.
 *
 *   그날 그 종목의 가장 센 세트(한 번에 들 힘, 소수 첫째 자리)가 그 전 모든 날의 최고보다 크면 신기록
 *   (summary.ts findRecords · progress.ts personalRecords). 전에 한 번도 안 한 종목은 무엇을 해도 기록이 되므로 뺀다
 *   (앱의 doneBefore — 무게 없이라도 그 전에 한 적이 있어야 한다). 도와주는 기계 · 무게 없는 세트는 견주지 않는다.
 *
 * 기간 앞의 기록도 "그 전"으로 본다 — 올해 신기록은 지금까지의 나보다 나은 것이다.
 */
export function recapNewRecords(history: readonly SessionLog[], from: string, to: string, options: Pick<RecapOptions, 'rirOffset'> = {}): number {
  const offset = options.rirOffset ?? 0;
  const byDate = new Map<string, SetLog[]>();
  for (const session of liveSessions(history)) {
    const list = byDate.get(session.date) ?? [];
    for (const set of session.sets ?? []) list.push(set);
    byDate.set(session.date, list);
  }
  const best = new Map<string, number>();
  const done = new Set<string>();
  let count = 0;
  for (const date of [...byDate.keys()].sort()) {
    const working = byDate.get(date)!.filter((set) => !set.warmup && set.reps > 0);
    const today = new Map<string, number>();
    for (const set of working) {
      if (set.weightKg <= 0 || isAssisted(set.exerciseId)) continue;
      const value = strengthOf(set, offset);
      const had = today.get(set.exerciseId);
      if (had === undefined || value > had) today.set(set.exerciseId, value);
    }
    if (date >= from && date <= to) {
      for (const [exerciseId, value] of today) {
        if (!done.has(exerciseId)) continue;
        const before = best.get(exerciseId);
        if (before === undefined || round1(value) > round1(before)) count += 1;
      }
    }
    for (const [exerciseId, value] of today) best.set(exerciseId, Math.max(best.get(exerciseId) ?? 0, value));
    for (const set of working) done.add(set.exerciseId);
  }
  return count;
}

/* ── 리그 ─────────────────────────────────────── */

/** 그 기간에 끝난 리그 주(일요일이 그 기간 안)의 메달과 가장 높이 간 단계. 결과가 없으면 null */
export function recapLeague(results: readonly LeagueResult[] | null | undefined, from: string, to: string): Recap['league'] {
  if (!results || results.length === 0) return null;
  const inside = results.filter((result) => {
    const sunday = addDays(weekStart(result.weekStart), 6);
    return sunday >= from && sunday <= to;
  });
  if (inside.length === 0) return null;
  const out = { gold: 0, silver: 0, bronze: 0, topStep: 0 };
  for (const result of inside) {
    if (result.medal === 'gold' || result.medal === 'silver' || result.medal === 'bronze') out[result.medal] += 1;
    out.topStep = Math.max(out.topStep, result.stepBefore | 0, result.stepAfter | 0);
  }
  return out;
}

/* ── 한 장으로 ─────────────────────────────────── */

function kgText(kg: number): string {
  return Number.isInteger(kg) ? String(kg) : kg.toFixed(1);
}

function buildRecap(history: readonly SessionLog[], window: RecapWindow, options: RecapOptions): Recap | null {
  const { from, to } = recapPeriod(window);
  const workoutDays = recapWorkoutDays(history, from, to);
  if (workoutDays < RECAP_MIN_DAYS[window.kind]) return null;

  const { kept, weeks } = recapKeptWeeks(history, from, to, options);
  const improved = recapMostImproved(history, from, to, window.kind, options);
  const records = recapNewRecords(history, from, to, options);
  const league = recapLeague(options.leagueResults, from, to);

  const lines: RecapLine[] = [];
  if (weeks > 0) lines.push({ key: 'weeks', label: '약속을 지킨 주', value: `${weeks}주 중 ${kept}주` });
  if (improved) {
    lines.push({
      key: 'improved', label: '가장 많이 는 종목', value: `${improved.name} +${kgText(improved.gainKg)}kg`,
      note: `한 번에 들 힘(짐작) · ${window.kind === 'year' ? '처음 한 달과 마지막 한 달' : '첫 주와 마지막 주'}`,
    });
  }
  if (records > 0) lines.push({ key: 'records', label: '새 최고 기록', value: `${records}번` });
  if (league) {
    const medals = league.gold + league.silver + league.bronze;
    lines.push({
      key: 'league', label: '리그',
      value: medals > 0 ? `금 ${league.gold} · 은 ${league.silver} · 동 ${league.bronze}` : '메달 없음',
      note: `가장 높이 간 단계 · ${leagueLabel(league.topStep)}`,
    });
  }

  const sameYear = parts(options.today).year === window.year;
  const title = window.kind === 'year' ? `${window.year}년 돌아보기` : `${window.month}월 돌아보기`;
  // 세는 것은 운동한 날이다(하루 두 번 운동한 날도 하루) — "28번"이라고 하면 운동 횟수로 읽힌다
  const headline = window.kind === 'year'
    ? `${sameYear ? '올해' : `${window.year}년에`} ${workoutDays}일 운동했습니다`
    : `${window.month}월에 ${workoutDays}일 운동했습니다`;

  return {
    ...window, from, to, title, headline, workoutDays, keptWeeks: kept, weeks, improved, records, league, lines,
  };
}

/** 한 해 돌아보기 — 운동한 날이 4일보다 적으면 null */
export function yearRecap(history: readonly SessionLog[], year: number, options: RecapOptions): Recap | null {
  return buildRecap(history, { kind: 'year', year, key: recapKey('year', year) }, options);
}

/** 한 달 돌아보기(month 1~12) — 운동한 날이 2일보다 적으면 null */
export function monthRecap(history: readonly SessionLog[], year: number, month: number, options: RecapOptions): Recap | null {
  return buildRecap(history, { kind: 'month', year, month, key: recapKey('month', year, month) }, options);
}

/** 오늘 보일 돌아보기 — 기간이 아니거나 돌아볼 것이 없으면 null */
export function recapToday(history: readonly SessionLog[], options: RecapOptions): Recap | null {
  const window = recapWindow(options.today);
  if (!window) return null;
  return window.kind === 'year'
    ? yearRecap(history, window.year, options)
    : monthRecap(history, window.year, window.month ?? 1, options);
}

/** 카톡에 붙여 넣는 글 — 공유 이미지와 같은 줄들(덧말은 빼고) */
export function recapText(recap: Recap): string {
  const out = [`[볼륨 코치] ${recap.title}`, recap.headline];
  if (recap.lines.length > 0) {
    out.push('');
    for (const line of recap.lines) out.push(`· ${line.label} ${line.value}`);
  }
  return out.join('\n');
}
