import { dayShortName } from './korean.ts';
import { MUSCLE_GROUPS } from './muscles.ts';
import { addDays } from './volume.ts';
import type { SessionTemplate } from './session.ts';
import type { Exercise, MuscleGroup, SessionLog, TrainingLevel } from './types.ts';

/**
 * 이번 주가 밀렸을 때 — 남은 날에 다 못 하면, 할 수 있는 만큼만 덜 한 부위부터.
 *
 * 차례는 이번 주에 몇 번 했는지로 정한다(앱의 scheduledTemplateIndex). 화요일을 놓친 주 4회짜리가 금요일에 열면
 * 하체 ① → 상체 ② → 하체 ②가 그대로 남아, 금 · 토 · 일 사흘을 내리 하거나 하루에 두 번 해야 "다 하는" 셈이 된다.
 * 현장 트레이너는 몰아서 채우게 하지 않는다 — "이번 주는 둘만 하죠. 다리를 아직 안 했으니 하체부터."
 *
 *   · 남은 날 — 오늘(아직 안 했으면)부터 일요일까지. 하루에 한 번만 놓는다(하루 두 번은 누구에게도 — 처음 하는 사람에게는
 *     더더욱 — 권하지 않는다).
 *   · 붙여 하는 날 — 이 프로그램이 원래 붙여 하는 만큼까지(주 2~4회 2일 · 주 5회 3일 · 주 6회 6일).
 *     어제까지 이어서 한 날도 센다. 같은 부위를 크게 쓰는 날(전신 · 전신)은 이틀 연속 두지 않는다(schedule.ts와 같은 기준).
 *   · 이렇게 놓아서 약속까지 남은 횟수를 다 놓을 수 있으면 아무것도 말하지 않는다. 못 놓을 때만 놓을 수 있는 만큼을
 *     고른다 — 이번 주에 덜 한 부위(이번 주 몫 대비 한 세트가 적은 부위)를 먼저 채우는 날들, 원래 차례대로 하는 것과 비슷하면
 *     (10% 안) 원래 차례대로.
 *
 * 받아들이면 이번 주 약속을 할 수 있는 만큼으로 맞춘다(catchUpTarget) — 이미 한 만큼 + 고른 날 수, 평소 약속의 절반(올림)
 * 아래로는 내리지 않는다. 그래야 연속 카드("2번 중 1번")와 이 카드가 같은 말을 한다. 맞춘 횟수는 그 주에만 쓴다(streak.ts
 * weekTargets — 시즌 점수도 같은 셈). 자주 줄이면 약속이 약속이 아니게 되니 4주에 한 번만(catchUpAllowed) — 그 밖의 주는
 * 고른 날만 알려 주고 약속 횟수는 그대로 두고 한 만큼 센다고 말한다.
 * 가볍게 하는 주 · 시작한 주는 받은 target(이미 줄어든 횟수)을 그대로 쓴다. 내 루틴의 날도 고치지 않고 고르기만 한다.
 */

export interface CatchUpInput {
  /** 이번 주 템플릿(프로그램 순서 · 번갈아 할 종목을 끼운 것) */
  templates: readonly SessionTemplate[];
  index: ReadonlyMap<string, Exercise>;
  /** 이번 주 월요일 (YYYY-MM-DD) */
  monday: string;
  today: string;
  /** 이번 주에 한 운동 수 — 약속과 같은 셈(하루 두 번 운동한 날의 두 번째 프로그램 날은 둘) */
  done: number;
  /** 이번 주 약속 횟수 — 가볍게 하는 주 · 시작한 주면 이미 줄어든 것 */
  target: number;
  /** 오늘 운동했는가 — 했으면 내일부터 센다 */
  trainedToday?: boolean;
  /** 기록 — 이번 주 부위별 세트와, 남은 날 바로 앞에 이어서 운동한 날을 본다 */
  history: readonly SessionLog[];
  /** 운동하러 가는 요일(월=0) — 이 프로그램이 며칠까지 붙여 하는지 */
  plannedWeekdays: readonly number[];
  /** 운동 단계 — 지금은 셈을 바꾸지 않는다(하루 두 번은 누구에게도 권하지 않고, 붙여 하는 한도는 프로그램을 따른다) */
  level?: TrainingLevel;
  /** 평소 약속 횟수(프로그램의 주 횟수) — 맞춘 약속이 이것의 절반(올림) 아래로 내려가지 않는다. 없으면 target */
  normal?: number;
  /** 이번 주 약속을 줄여도 되는가(catchUpAllowed — 4주에 한 번). 없으면 줄이지 않고 한 만큼 센다고만 말한다 */
  lowerable?: boolean;
}

export interface CatchUpPlan {
  /** 남은 날 수 — 오늘(안 했으면)부터 일요일까지 */
  daysLeft: number;
  /** 약속까지 남은 횟수 */
  sessionsLeft: number;
  /** 고른 날(템플릿 번호) — 할 순서대로 */
  days: number[];
  /** 고른 날을 놓을 수 있는 날짜 — days와 같은 순서 */
  dates: string[];
  /** 고른 날 짧은 이름 — "하체 ①" */
  names: string[];
  /** "이번 주 남은 3일에 2번만 해도 됩니다" */
  title: string;
  /** "하체 ① · 상체 ②" */
  daysLine: string;
  /** 왜 이 날인지 · 약속은 어떻게 되는지 */
  note: string;
  /** 받아들이면 이번 주 약속 횟수 — 줄이지 않으면 받은 target 그대로 */
  target: number;
  /** 받아들이면 이번 주 약속을 줄이는가 */
  lowered: boolean;
  /** 4주 안에 이미 줄인 적이 있어 이번에는 줄이지 않는가 */
  limited: boolean;
}

/** 이번 주 약속을 줄여 줄 수 있는 간격 — 4주에 한 번 */
export const CATCH_UP_EVERY_WEEKS = 4;

/**
 * 받아들였을 때 이번 주 약속 — 이미 한 만큼 + 고른 날 수. 평소 약속의 절반(올림) 아래로는 내리지 않고, 원래 이번 주 약속보다
 * 올리지도 않는다(가볍게 하는 주 · 시작한 주는 이미 줄어든 target이 위 끝이다).
 */
export function catchUpTarget(input: { target: number; normal?: number; done: number; chosen: number }): number {
  const target = Math.max(0, Math.round(input.target));
  const floor = Math.ceil(Math.max(1, Math.round(input.normal ?? input.target)) / 2);
  const realistic = Math.max(0, Math.round(input.done)) + Math.max(0, Math.round(input.chosen));
  return Math.min(target, Math.max(floor, realistic));
}

/**
 * 이번 주 약속을 줄여도 되는가 — 이번 주를 넣은 4주 안(지난 3주)에 줄인 주가 없을 때만. adjusted는 약속을 줄인 주의 월요일들.
 */
export function catchUpAllowed(monday: string, adjusted: readonly string[]): boolean {
  const from = addDays(monday, -7 * (CATCH_UP_EVERY_WEEKS - 1));
  return !adjusted.some((week) => week >= from && week < monday);
}

/** 받아들인 뒤 한 번 조용히 — "이번 주는 2번으로 맞췄습니다" */
export function catchUpDoneLine(target: number): string {
  return `이번 주는 ${Math.max(0, Math.round(target))}번으로 맞췄습니다`;
}

/** 붙여 하는 날의 기본 한도 — 원래 하루씩 띄우는 프로그램(주 2 · 3회)도 이틀까지는 붙여 해도 된다. */
const BASE_RUN = 2;
/** 이틀 연속 두지 않는 날 — 크게 쓰는 부위(기여 0.85 이상)의 세트가 이만큼 겹치면(schedule.ts와 같은 기준) */
const OVERLAP_SETS = 4;
/** 원래 차례대로 하는 묶음이 가장 좋은 묶음과 이만큼(10%) 안이면 원래 차례대로 */
const NEAR_SCORE = 0.1;
/** 부위 몫을 셀 때 보는 기여 — 스치는 정도는 그 부위 세트가 아니다 */
const COVER_CONTRIBUTION = 0.5;
const DIRECT_CONTRIBUTION = 0.85;

type Profile = Map<MuscleGroup, number>;

function profileOf(
  sets: readonly { exerciseId: string; count: number }[],
  index: ReadonlyMap<string, Exercise>,
  floor: number,
): Profile {
  const out: Profile = new Map();
  for (const item of sets) {
    const exercise = index.get(item.exerciseId);
    if (!exercise) continue;
    for (const muscle of MUSCLE_GROUPS) {
      const share = exercise.contribution[muscle] ?? 0;
      if (share < floor) continue;
      // 부위 몫은 기여만큼, 겹침은 세트 그대로(schedule.ts muscleProfile)
      out.set(muscle, (out.get(muscle) ?? 0) + item.count * (floor >= DIRECT_CONTRIBUTION ? 1 : share));
    }
  }
  return out;
}

function templateSets(template: SessionTemplate): { exerciseId: string; count: number }[] {
  return template.slots.map((slot) => ({ exerciseId: slot.exerciseId, count: Math.max(0, slot.sets || 0) }));
}

function loggedSets(sessions: readonly SessionLog[]): { exerciseId: string; count: number }[] {
  return sessions.flatMap((session) => session.sets
    .filter((set) => !set.warmup && set.reps > 0)
    .map((set) => ({ exerciseId: set.exerciseId, count: 1 })));
}

function overlap(a: Profile | null, b: Profile): number {
  if (!a) return 0;
  let total = 0;
  for (const [muscle, sets] of a) total += Math.min(sets, b.get(muscle) ?? 0);
  return total;
}

/** 이 프로그램이 원래 며칠까지 붙여 하는가 — 운동하러 가는 요일에서. */
function plannedRun(weekdays: readonly number[]): number {
  const days = [...new Set(weekdays)].filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let last = -2;
  for (const day of days) {
    run = day === last + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return best;
}

function hasWorkoutOn(sessions: readonly SessionLog[], date: string): SessionLog[] {
  return sessions.filter((session) => session.date === date &&
    ((session.sets ?? []).some((set) => !set.warmup && set.reps > 0) || (Array.isArray(session.circuit) && session.circuit.length > 0)));
}

function* combinations(items: readonly number[], size: number): Generator<number[]> {
  if (size === 0) { yield []; return; }
  for (let i = 0; i <= items.length - size; i += 1) {
    for (const rest of combinations(items.slice(i + 1), size - 1)) yield [items[i]!, ...rest];
  }
}

function* permutations(items: readonly number[]): Generator<number[]> {
  if (items.length <= 1) { yield [...items]; return; }
  for (let i = 0; i < items.length; i += 1) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutations(rest)) yield [items[i]!, ...tail];
  }
}

/**
 * 이번 주 남은 날에 다 못 하면 — 놓을 수 있는 만큼, 덜 한 부위부터 고른 날들. 다 할 수 있거나 남은 날이 없으면 null.
 */
export function weekCatchUp(input: CatchUpInput): CatchUpPlan | null {
  const templates = input.templates;
  const len = templates.length;
  const sessionsLeft = Math.max(0, Math.round(input.target) - Math.max(0, Math.round(input.done)));
  if (len === 0 || sessionsLeft <= 0) return null;
  const sunday = addDays(input.monday, 6);
  const first = input.trainedToday ? addDays(input.today, 1) : input.today;
  if (first > sunday || input.today < input.monday) return null;
  const dates: string[] = [];
  for (let at = first; at <= sunday; at = addDays(at, 1)) dates.push(at);
  const daysLeft = dates.length;

  // 남은 차례 — 이번 주에 아직 안 한 프로그램 날, 약속까지 남은 만큼(차례 번호 → 템플릿 번호)
  const done = Math.max(0, Math.round(input.done));
  const positions = Array.from({ length: sessionsLeft }, (_, i) => done + i);
  const templateAt = (position: number) => position % len;

  const cover = templates.map((template) => profileOf(templateSets(template), input.index, COVER_CONTRIBUTION));
  const direct = templates.map((template) => profileOf(templateSets(template), input.index, DIRECT_CONTRIBUTION));

  // 이번 주 몫(약속한 횟수만큼의 날) · 이미 한 세트
  const want: Profile = new Map();
  for (let p = 0; p < Math.max(input.target, done + sessionsLeft); p += 1) {
    for (const [muscle, sets] of cover[templateAt(p)]!) want.set(muscle, (want.get(muscle) ?? 0) + sets);
  }
  const week = input.history.filter((session) => session.date >= input.monday && session.date <= sunday);
  const got: Profile = profileOf(loggedSets(week), input.index, COVER_CONTRIBUTION);

  // 붙여 하는 한도 · 남은 날 바로 앞에 이어서 한 날 · 그 전날 쓴 부위
  // 프로그램이 원래 붙여 하는 만큼은 된다(주 6회는 6일) — 처음 하는 사람도 그 프로그램을 받았으면 그 계획대로다
  const maxRun = Math.max(BASE_RUN, plannedRun(input.plannedWeekdays));
  let priorRun = 0;
  for (let at = addDays(first, -1); hasWorkoutOn(input.history, at).length > 0; at = addDays(at, -1)) priorRun += 1;
  const before = priorRun > 0
    ? profileOf(loggedSets(hasWorkoutOn(input.history, addDays(first, -1))), input.index, DIRECT_CONTRIBUTION) : null;

  /** 이 순서로 하루에 하나씩, 되는 가장 이른 날에 놓는다(이른 날에 놓을수록 뒤가 넓다). 안 되면 null. */
  const place = (order: readonly number[]): number[] | null => {
    const at: number[] = [];
    let lastDay = priorRun > 0 ? -1 : -2;
    let run = priorRun;
    let lastProfile: Profile | null = before;
    let cursor = 0;
    for (const position of order) {
      const profile = direct[templateAt(position)]!;
      let found = -1;
      for (let day = cursor; day < dates.length; day += 1) {
        const next = day === lastDay + 1;
        if (next && run + 1 > maxRun) continue;
        if (next && overlap(lastProfile, profile) >= OVERLAP_SETS) continue;
        found = day;
        break;
      }
      if (found < 0) return null;
      run = found === lastDay + 1 ? run + 1 : 1;
      lastDay = found;
      lastProfile = profile;
      cursor = found + 1;
      at.push(found);
    }
    return at;
  };

  /*
   * 덜 한 부위를 채우는 묶음 — 부위마다 이번 주 몫의 몇 %를 하게 되는지(100%에서 멈춘다)의 제곱근을 그 부위 몫(세트)만큼 더한다.
   * 제곱근이라 한 번도 안 한 부위를 채우는 것이 반쯤 한 부위를 더 채우는 것보다 크다(하체를 안 한 주는 하체 날이 든다).
   * 세트로 무게를 주니 아래팔처럼 몫이 작은 부위가 날을 가르지 않는다. 다음 날부터 차례대로 하는 묶음이 가장 좋은 묶음과 비슷하면
   * (10% 안) 그대로 — 상체 ①만 한 주 4회짜리 금요일은 하체 ① · 상체 ②.
   */
  const score = (set: readonly number[]): number => {
    const add: Profile = new Map();
    for (const position of set) {
      for (const [muscle, sets] of cover[templateAt(position)]!) add.set(muscle, (add.get(muscle) ?? 0) + sets);
    }
    let total = 0;
    for (const [muscle, target] of want) {
      if (target <= 0) continue;
      total += target * Math.sqrt(Math.min(1, ((got.get(muscle) ?? 0) + (add.get(muscle) ?? 0)) / target));
    }
    return total;
  };

  for (let size = Math.min(sessionsLeft, daysLeft); size >= 1; size -= 1) {
    const placed: { order: number[]; at: number[]; score: number }[] = [];
    for (const set of combinations(positions, size)) {
      // 원래 차례대로 먼저, 안 되면 다른 순서
      for (const order of permutations(set)) {
        const at = place(order);
        if (!at) continue;
        // 다 놓을 수 있으면 밀린 것이 아니다
        if (size === sessionsLeft) return null;
        placed.push({ order, at, score: score(set) });
        break;
      }
    }
    if (placed.length === 0) continue;
    const top = placed.reduce((best, item) => (item.score > best.score + 1e-9 ? item : best), placed[0]!);
    // 원래 차례 그대로인 묶음(다음 날부터 차례로)이 가장 좋은 묶음과 비슷하면 그것 — 이유 없이 순서를 흔들지 않는다
    const natural = placed.find((item) => [...item.order].sort((a, b) => a - b).every((position, i) => position === done + i));
    const pick = natural && natural.score >= top.score * (1 - NEAR_SCORE) - 1e-9 ? natural : top;
    const days = pick.order.map(templateAt);
    const names = days.map((day) => dayShortName(templates[day]!.name));
    const target = Math.round(input.target);
    const fitted = catchUpTarget({ target, normal: input.normal, done, chosen: size });
    const lowered = input.lowerable === true && fitted < target;
    const limited = input.lowerable === false && fitted < target;
    // "N번만 해도 됩니다"는 고른 날을 다 하면 이번 주 약속을 지키는 때만 — 아니면 할 수 있는 만큼이라고만
    const enough = lowered && done + size >= fitted;
    const lead = daysLeft === 1 ? '이번 주는 하루 남았습니다 · ' : `이번 주 남은 ${daysLeft}일에 `;
    return {
      daysLeft,
      sessionsLeft,
      days,
      dates: pick.at.map((day) => dates[day]!),
      names,
      title: lead + (enough ? `${size}번만 해도 됩니다` : `${size}번 할 수 있습니다`),
      daysLine: names.join(' · '),
      note: lowered
        ? `이번 주에 덜 한 부위부터 골랐습니다. 이렇게 하면 이번 주 약속을 ${fitted}번으로 맞춥니다(4주에 한 번). 다음 주는 평소대로 합니다.`
        : limited
          ? `이번 주에 덜 한 부위부터 골랐습니다. 약속을 줄이는 것은 4주에 한 번이라, 이번 주 약속 ${target}번은 그대로 두고 한 만큼 셉니다.`
          : '이번 주에 덜 한 부위부터 골랐습니다. 약속 횟수는 그대로 두고 한 만큼 셉니다. 다음 주는 평소 순서대로 합니다.',
      target: lowered ? fitted : target,
      lowered,
      limited,
    };
  }
  return null;
}

/**
 * 오늘이 계획상 쉬는 날인가 — 운동하러 가는 요일이 아니고, 오늘 쉬어도 이번 주 남은 횟수를 남은 운동 요일에 다 할 수 있다.
 * 약속을 이미 채운 날은 앱이 따로 본다(todayRestDay). 밀린 주(남은 요일이 모자라다)는 쉬는 날이 아니다.
 * 이번 주를 고른 날로 마무리하는 중이면(weekCatchUp을 적용했다) 요일 대신 그 날짜들로 보고, 고른 날을 다 했으면 쉬는 날이다.
 */
export function plannedRestDay(input: {
  monday: string;
  today: string;
  /** 운동하러 가는 요일(월=0) */
  plannedWeekdays: readonly number[];
  /** 이번 주에 한 운동 수 */
  done: number;
  /** 이번 주에 하기로 한 횟수 — 고른 날로 마무리하는 중이면 그 횟수까지 */
  target: number;
  /** 고른 날로 마무리하는 중이면 그 날짜들 */
  plannedDates?: readonly string[];
}): boolean {
  const weekday = Math.round((Date.parse(`${input.today}T00:00:00Z`) - Date.parse(`${input.monday}T00:00:00Z`)) / 86_400_000);
  if (!(weekday >= 0 && weekday <= 6)) return false;
  const left = Math.max(0, Math.round(input.target) - Math.max(0, Math.round(input.done)));
  if (input.plannedDates) {
    if (left <= 0) return true;
    const ahead = input.plannedDates.filter((date) => date > input.today && date <= addDays(input.monday, 6));
    return !input.plannedDates.includes(input.today) && ahead.length >= left;
  }
  if (left <= 0) return false;
  if (input.plannedWeekdays.includes(weekday)) return false;
  const ahead = input.plannedWeekdays.filter((day) => day > weekday && day <= 6);
  return ahead.length >= left;
}
