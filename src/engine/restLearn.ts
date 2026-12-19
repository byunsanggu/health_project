import { particle } from './korean.ts';
import { formatDurationKo, restKind, type RestKind } from './rest.ts';
import type { Exercise } from './types.ts';

/*
 * 쉬는 시간을 사람에게서 배운다.
 *
 * 정해 준 휴식은 연구 평균이다. 실제로는 2분을 다 쉬지 않아도 숨이 돌아오는 사람이 있고, 그 사람은 세트마다
 * "바로 다음 세트"를 누른다. 앱이 그걸 못 알아들으면 세트마다 같은 버튼을 누르게 된다 — 그건 앱이 할 일이다.
 * 그래서 종목마다 실제로 쉰 시간을 적어 두고, 두 번 연달아 확실히 덜 쉬었으면 그 종목 휴식을 실제로 쉰 만큼으로
 * 줄인다. 덜 쉬어도 다음 세트가 같은 횟수로 나오면 회복된 것이다.
 *
 * 다만 무거운 큰 운동은 숨이 돌아온 것과 힘이 돌아온 것이 다르다. 너무 짧게 쉬면 다음 세트 횟수가 떨어지고,
 * 그만큼 운동한 양이 줄어든다. 그래서 종목 종류마다 내려가지 않는 바닥이 있고, 줄인 뒤에 다음 세트 횟수가
 * 떨어지면 줄인 것을 되돌린다.
 *
 * 반대로 +30초를 자주 누르는 사람은 정해 준 휴식이 모자란 것이다 — 30초씩 늘린다(정해 준 휴식의 1.5배까지).
 *
 * 직접 정한 휴식("휴식 직접 정하기")이 있으면 배우지도, 바꾸지도 않는다. 정한 사람이 더 잘 안다.
 * 휴식 띠 · 과정(근력 · 고밀도) 배수는 그대로 먼저 계산되고, 배운 값은 그 위에 얹는 차이(초)로 둔다 — 띠나
 * 과정을 바꾸면 배운 휴식도 같이 따라 움직인다.
 *
 * 이 폰에만 둔다(서버 설정 묶음에 안 올린다 · 백업에는 싣는다). 이 파일은 계산만 한다 — 화면 · 저장은 앱이 한다.
 */

/**
 * 배운 휴식이 내려가지 않는 바닥 — 종목 종류(rest.ts restKind)마다 한 표.
 *
 *   무거운 큰 운동(6회 이하 · 근력 과정)  2분   — 이보다 짧으면 다음 세트 횟수가 확실히 떨어진다
 *   큰 운동                              1분 15초
 *   한 근육만 쓰는 작은 운동               45초
 *   몸통 · 버티기                         30초
 */
export const REST_FLOOR_SECONDS: Readonly<Record<RestKind, number>> = {
  heavyCompound: 120,
  compound: 75,
  isolation: 45,
  core: 30,
};

/** 몇 번(날)을 보고 정하는가 — 한 번은 그날 컨디션일 수 있다. 두 번 연달아면 그 사람의 습관이다. */
export const REST_LEARN_SESSIONS = 2;
/** 실제로 쉰 시간(가운데 값)이 정해 준 휴식의 이만큼 이하면 줄인다 — 조금 덜 쉰 것은 그냥 둔다 */
export const REST_SHORTEN_RATIO = 0.75;
/** +30초를 이만큼의 휴식에서 눌렀으면 늘린다 */
export const REST_LENGTHEN_SHARE = 0.5;
export const REST_LENGTHEN_STEP = 30;
/** 늘리는 것은 계산한 휴식의 1.5배까지 */
export const REST_LENGTHEN_CAP = 1.5;
/** 다음 세트 횟수가 이만큼 이상 떨어지면(같은 무게에서) 짧게 쉰 탓으로 본다 */
export const REST_DROP_REPS = 2;
/**
 * 이보다 짧은 휴식은 쉰 시간으로 치지 않는다 — 세트를 다 하고 나서 몰아 적으면(완료를 연달아 누르면) 휴식이 몇 초로
 * 찍힌다. 그건 덜 쉰 게 아니라 나중에 적은 것이다. 이런 기록이 섞이면 가운데 값이 내려가 휴식이 잘못 줄어든다.
 */
export const REST_MIN_LEARN_SECONDS = 15;
/** 종목마다 남겨 두는 날 수 — 판단에는 최근 것만 쓴다 */
const KEEP_SESSIONS = 6;
const KEEP_RESTS = 24;

/** 휴식 한 번 — 정해 준 초(p) · 배우기 전 계산한 초(c) · 바닥(f) · 실제로 쉰 초(a) · 누가 끝냈는가 · ±30초 누른 수 · 앞뒤 세트 */
export interface RestRecord {
  /** 타이머에 넣은 초(배운 값이 있으면 그 값) */
  p: number;
  /** 배운 것 없이 계산한 초 — 띠 · 과정 배수까지 */
  c: number;
  /** 이 종목의 바닥 */
  f: number;
  /** 실제로 쉰 초 */
  a: number;
  /** 'person' — 사람이 끝냈다(바로 다음 세트 · −30초 · 먼저 시작) · 'timer' — 시간이 다 됐다 */
  by: 'person' | 'timer';
  plus: number;
  minus: number;
  /** 휴식 앞 세트 */
  prevReps: number;
  prevKg: number;
  /** 휴식 뒤 세트(끝냈을 때 채운다) */
  nextReps?: number;
  nextKg?: number;
}

export interface RestSession {
  date: string;
  rests: RestRecord[];
}

/** 알려 줄 한 줄 — 바뀔 때마다 한 번(다음 그 종목 휴식이나 끝 카드) */
export interface RestNews {
  kind: 'shorter' | 'longer' | 'undone';
  /** 바뀐 뒤의 휴식(초) */
  seconds: number;
  /** 바꾼 날 */
  at: string;
  seen: boolean;
  /** 끝 카드에서 보여 준 날 — 그날은 카드에 그대로 둔다 */
  shownOn?: string | null;
}

export interface RestLearnEntry {
  sessions: RestSession[];
  /** 계산한 휴식에 얹는 초. 0이면 배운 것이 없다 */
  deltaSeconds: number;
  /** 지금 값이 쓰이기 시작한 날 — 그 전 날들은 다음 판단에 쓰지 않는다(그때는 다른 휴식이었다) */
  since: string | null;
  /** 줄였다가 다음 세트 횟수가 떨어져 되돌렸다 — 다시 줄이지 않는다(늘리는 것은 된다) */
  noShorten?: boolean;
  /** 사람이 "되돌리기"를 눌렀다 — 이 종목은 배우지 않는다 */
  off?: boolean;
  news?: RestNews | null;
}

export type RestLearnState = Record<string, RestLearnEntry>;

export function emptyRestLearn(): RestLearnEntry {
  return { sessions: [], deltaSeconds: 0, since: null, news: null };
}

/** 이 종목의 바닥(초). */
export function restLearnFloor(exercise: Pick<Exercise, 'pattern' | 'measure'>, reps: number, multiplier?: number): number {
  return REST_FLOOR_SECONDS[restKind(exercise, reps, multiplier)];
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round15 = (seconds: number) => Math.round(seconds / 15) * 15;
const round5 = (seconds: number) => Math.round(seconds / 5) * 5;

/**
 * 배운 것을 얹은 휴식(초). 배운 것이 없거나 그만 배우기로 했으면 null.
 * 바닥 아래로는 안 내려간다(계산한 휴식이 이미 바닥보다 짧으면 — 짧게 잡은 띠 — 그보다 줄이지 않는다).
 * 늘린 것은 계산한 휴식의 1.5배에서 멈춘다.
 */
export function applyRestLearn(computedSeconds: number, entry: RestLearnEntry | null | undefined, floorSeconds: number): number | null {
  if (!entry || entry.off || !entry.deltaSeconds) return null;
  const low = Math.min(floorSeconds, computedSeconds);
  const high = Math.round(computedSeconds * REST_LENGTHEN_CAP);
  const seconds = round5(Math.min(high, Math.max(low, computedSeconds + entry.deltaSeconds)));
  return seconds === computedSeconds ? null : seconds;
}

/**
 * 쉬는 시간을 배우지 않는 주인가 — 가볍게 하는 주(무게 90% · 세트 절반)와 돌아오는 주(쉬다 와서 무게 · 세트를 줄인 주).
 * 무게를 덜 든 주라 덜 쉬어도 되는 게 당연하다. 그걸 평소 휴식으로 배우면 원래 무게로 돌아간 주의 휴식이 모자란다.
 */
export function restLearnPaused(week: { deload?: boolean; comeback?: boolean }): boolean {
  return Boolean(week.deload || week.comeback);
}

/**
 * 휴식 한 번을 적는다 — 그 종목 그날 기록에 더한다. 그만 배우기로 한 종목 · 15초 밑의 휴식(나중에 몰아 적은 세트) ·
 * 배우지 않는 주(가볍게 하는 주 · 돌아오는 주 — week를 주면)는 적지 않는다(받은 state를 그대로 돌려준다).
 */
export function noteRest(
  state: RestLearnState, exerciseId: string, date: string, record: RestRecord,
  week?: { deload?: boolean; comeback?: boolean },
): RestLearnState {
  const entry = state[exerciseId] ?? emptyRestLearn();
  if (entry.off) return state;
  if (record.a < REST_MIN_LEARN_SECONDS) return state;
  if (week && restLearnPaused(week)) return state;
  const sessions = entry.sessions.slice();
  const last = sessions[sessions.length - 1];
  if (last && last.date === date) sessions[sessions.length - 1] = { date, rests: last.rests.concat([record]).slice(-KEEP_RESTS) };
  else sessions.push({ date, rests: [record] });
  return { ...state, [exerciseId]: { ...entry, sessions: sessions.slice(-KEEP_SESSIONS) } };
}

/** 휴식 뒤 세트를 끝냈다 — 그날 마지막 휴식에 그 세트(횟수 · 무게)를 붙인다(줄인 휴식 뒤 횟수가 떨어졌는지 보려고). */
export function noteRestNext(state: RestLearnState, exerciseId: string, date: string, reps: number, kg: number): RestLearnState {
  const entry = state[exerciseId];
  const last = entry?.sessions[entry.sessions.length - 1];
  const rest = last && last.date === date ? last.rests[last.rests.length - 1] : undefined;
  if (!entry || !last || !rest || rest.nextReps !== undefined) return state;
  const rests = last.rests.slice(0, -1).concat([{ ...rest, nextReps: reps, nextKg: kg }]);
  const sessions = entry.sessions.slice(0, -1).concat([{ date, rests }]);
  return { ...state, [exerciseId]: { ...entry, sessions } };
}

/** 그 날 휴식 뒤 다음 세트가 같은 무게에서 2회 이상 떨어진 적이 있는가 */
function repsDropped(session: RestSession): boolean {
  return session.rests.some((rest) => rest.nextReps !== undefined && rest.nextKg === rest.prevKg &&
    rest.nextReps <= rest.prevReps - REST_DROP_REPS);
}

/** 그 날 +30초를 누른 휴식의 몫 */
function plusShare(session: RestSession): number {
  return session.rests.filter((rest) => rest.plus > 0).length / Math.max(1, session.rests.length);
}

/** 그 날 실제로 쉰 시간(가운데 값)이 정해 준 휴식의 75% 이하인가 */
function restedShort(session: RestSession): boolean {
  return median(session.rests.map((rest) => rest.a)) <= REST_SHORTEN_RATIO * median(session.rests.map((rest) => rest.p));
}

export interface RestReview {
  entry: RestLearnEntry;
  /** 바뀐 것 — 없으면 null */
  change: RestNews | null;
}

/**
 * 오늘 전까지의 기록을 보고 이 종목 휴식을 바꿀지 정한다 — 하루를 시작할 때 한 번(같은 날 다시 불러도 같다).
 * 지금 값이 쓰이기 시작한 날(since) 뒤의 날들만 본다. 차례:
 *   1. 줄인 휴식 뒤 다음 세트 횟수가 같은 무게에서 2회 이상 떨어진 날이 두 번 → 줄인 것을 되돌린다(다시 줄이지 않는다)
 *   2. 최근 두 번 다 +30초를 절반 이상의 휴식에서 눌렀다 → 30초 늘린다(계산한 휴식의 1.5배까지)
 *   3. 최근 두 번 다 실제로 쉰 시간이 정해 준 휴식의 75% 이하 → 두 날 실제로 쉰 시간의 가운데 값(15초 단위)으로 줄인다(바닥까지)
 */
export function reviewRestLearn(entry: RestLearnEntry, today: string): RestReview {
  const none = { entry, change: null };
  if (entry.off) return none;
  // 15초 밑의 휴식(나중에 몰아 적은 세트)은 예전 기록에 남아 있어도 보지 않는다
  const days = entry.sessions
    .map((session) => ({ ...session, rests: session.rests.filter((rest) => rest.a >= REST_MIN_LEARN_SECONDS) }))
    .filter((session) => session.date < today && (!entry.since || session.date >= entry.since) && session.rests.length > 0);
  if (days.length < REST_LEARN_SESSIONS) return none;
  const latest = days[days.length - 1]!;
  const lastRest = latest.rests[latest.rests.length - 1]!;
  const computed = lastRest.c;
  const floor = lastRest.f;
  const now = applyRestLearn(computed, entry, floor) ?? computed;
  const change = (kind: RestNews['kind'], deltaSeconds: number, seconds: number, extra: Partial<RestLearnEntry> = {}): RestReview => {
    const news: RestNews = { kind, seconds, at: today, seen: false, shownOn: null };
    return { entry: { ...entry, ...extra, deltaSeconds, since: today, news }, change: news };
  };

  // 1. 줄였더니 다음 세트가 무너졌다 — 숨은 돌아와도 힘은 덜 돌아온 것이다
  if (entry.deltaSeconds < 0 && days.filter(repsDropped).length >= REST_LEARN_SESSIONS) {
    return change('undone', 0, computed, { noShorten: true });
  }
  const recent = days.slice(-REST_LEARN_SESSIONS);
  // 2. 더 쉬고 싶어 한다
  if (recent.every((session) => plusShare(session) >= REST_LENGTHEN_SHARE)) {
    const most = Math.round(computed * REST_LENGTHEN_CAP) - computed;
    const delta = Math.min(entry.deltaSeconds + REST_LENGTHEN_STEP, most);
    if (delta > entry.deltaSeconds && computed + delta > now) return change('longer', delta, round5(computed + delta));
    return none;
  }
  // 3. 덜 쉬어도 된다 — 실제로 쉰 만큼으로(바닥 아래로는 안 간다). 15초도 안 줄면 그냥 둔다
  if (!entry.noShorten && recent.every(restedShort)) {
    const actual = round15(median(recent.flatMap((session) => session.rests.map((rest) => rest.a))));
    const target = Math.max(floor, actual);
    if (target <= now - 15) return change('shorter', target - computed, target);
  }
  return none;
}

/** 종목마다 다시 본다. 바뀐 것은 changes에(종목 id와 함께). */
export function reviewAllRestLearn(state: RestLearnState, today: string): { state: RestLearnState; changes: { exerciseId: string; news: RestNews }[] } {
  const out: RestLearnState = {};
  const changes: { exerciseId: string; news: RestNews }[] = [];
  for (const [id, entry] of Object.entries(state)) {
    const review = reviewRestLearn(entry, today);
    out[id] = review.entry;
    if (review.change) changes.push({ exerciseId: id, news: review.change });
  }
  return { state: changes.length ? out : state, changes };
}

/** "되돌리기" — 배운 값을 지우고 이 종목은 더 배우지 않는다. */
export function stopRestLearn(entry: RestLearnEntry | null | undefined): RestLearnEntry {
  return { ...(entry ?? emptyRestLearn()), sessions: [], deltaSeconds: 0, since: null, off: true, news: null };
}

/** 알린 한 줄 — "레그 프레스는 쉬는 시간을 1분 30초로 줄였습니다". */
export function restLearnLine(name: string, news: Pick<RestNews, 'kind' | 'seconds'>): string {
  const subject = name + particle(name, '은/는');
  const time = formatDurationKo(news.seconds);
  const to = time + particle(time, '으로/로');
  if (news.kind === 'undone') return `${subject} 다음 세트 횟수가 떨어져서 쉬는 시간을 ${to} 되돌렸습니다`;
  return `${subject} 쉬는 시간을 ${to} ${news.kind === 'shorter' ? '줄였습니다' : '늘렸습니다'}`;
}

/* ── 저장된 것 · 백업 읽기 ─────────────────────────── */

const isNum = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

function readRecord(raw: unknown): RestRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isNum(r.p, 0, 3600) || !isNum(r.c, 0, 3600) || !isNum(r.f, 0, 3600) || !isNum(r.a, 0, 24 * 3600)) return null;
  if (r.by !== 'person' && r.by !== 'timer') return null;
  const record: RestRecord = {
    p: r.p, c: r.c, f: r.f, a: r.a, by: r.by,
    plus: isNum(r.plus, 0, 100) ? Math.round(r.plus) : 0,
    minus: isNum(r.minus, 0, 100) ? Math.round(r.minus) : 0,
    prevReps: isNum(r.prevReps, 0, 1000) ? r.prevReps : 0,
    prevKg: isNum(r.prevKg, 0, 2000) ? r.prevKg : 0,
  };
  if (isNum(r.nextReps, 0, 1000) && isNum(r.nextKg, 0, 2000)) { record.nextReps = r.nextReps; record.nextKg = r.nextKg; }
  return record;
}

function readNews(raw: unknown): RestNews | null {
  if (!raw || typeof raw !== 'object') return null;
  const n = raw as Record<string, unknown>;
  if ((n.kind !== 'shorter' && n.kind !== 'longer' && n.kind !== 'undone') || !isNum(n.seconds, 0, 3600) || !isDate(n.at)) return null;
  return { kind: n.kind, seconds: n.seconds, at: n.at, seen: n.seen === true, shownOn: isDate(n.shownOn) ? n.shownOn : null };
}

/** 저장된 값 · 백업 — 모양이 맞는 것만. 깨진 종목은 버린다. */
export function sanitizeRestLearn(raw: unknown): RestLearnState {
  const out: RestLearnState = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || id.length > 120 || !value || typeof value !== 'object') continue;
    const e = value as Record<string, unknown>;
    const sessions = (Array.isArray(e.sessions) ? e.sessions : []).map((session): RestSession | null => {
      if (!session || typeof session !== 'object') return null;
      const s = session as Record<string, unknown>;
      if (!isDate(s.date) || !Array.isArray(s.rests)) return null;
      return { date: s.date, rests: s.rests.map(readRecord).filter((rest): rest is RestRecord => rest !== null).slice(-KEEP_RESTS) };
    }).filter((session): session is RestSession => session !== null).slice(-KEEP_SESSIONS);
    out[id] = {
      sessions,
      deltaSeconds: isNum(e.deltaSeconds, -3600, 3600) ? Math.round(e.deltaSeconds) : 0,
      since: isDate(e.since) ? e.since : null,
      news: readNews(e.news),
    };
    if (e.noShorten === true) out[id]!.noShorten = true;
    if (e.off === true) out[id]!.off = true;
  }
  return out;
}

/** 백업 검사용 — 종목마다 상자 모양이면 된다(자세한 것은 앱이 sanitizeRestLearn으로 다시 고른다). */
export function isRestLearnShape(raw: unknown): boolean {
  return Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw) &&
    Object.values(raw as Record<string, unknown>).every((entry) => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry));
}
