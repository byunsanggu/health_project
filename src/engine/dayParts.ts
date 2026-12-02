/**
 * 하루 두 번 운동 — 아침 · 저녁.
 *
 * "하루 운동은 한 번밖에 못 해? 아침 저녁 운동할 수도 있잖아." 할 수 있다. 다만 아무렇게나가 아니다.
 *
 *   · 날짜 하나에 기록 하나(SessionLog)는 그대로 두고, 그 안에서 운동을 둘(part 1 · 2)로 가른다. 세트 · 서킷 결과 ·
 *     유산소는 자기 part 칸을 들고, 예전 기록(칸이 없다)은 첫 번째로 읽는다. 다음 무게 · 한 주 세트는 그날 세트를
 *     둘 다 읽으므로 잃는 것이 없다.
 *   · 두 번째로 프로그램 다음 날을 미리 할 수 있다 — 앞 운동에서 쓴 주 근육과 겹치면(전신 · 상체 또 하기) 막지 않고
 *     한 줄로 알린다("오전에 한 부위와 겹칩니다 · 회복이 덜 돼 무게가 덜 나올 수 있습니다"). 차례가 넘어가고 약속에 하나 더 센다.
 *     "하체 말고도 그냥 상체 또 할 수도 있는 거고." 초보의 처음 4주는 하루 한 번이다.
 *   · 프로그램의 다른 날을 골라 "보충 운동"으로 할 수도 있다(다른 날 고르기) — 가볍게(4종목까지 · 앞 운동에서 한 종목은 빼고 ·
 *     2세트씩), 차례는 그대로 두고 약속 · 시즌에도 세지 않는다(parts[1].extra). 세트는 진짜 세트라 한 주 세트 · 다음 무게가 읽는다.
 *   · 서킷 · 유산소는 두 번째로 해도 되지만 그날을 두 번 세지 않는다(streak.ts workoutCount). 근력 날에는 빡세게 서킷이 없다.
 *   · 하루 두 번까지. 세 번째는 없다("운동 더 하기"로 지금 운동에 몇 세트 더 붙이는 것은 그대로).
 *
 * 순수 함수만 — 시각은 앱이 시(hour)로 바꿔 넘긴다.
 */
import { dayShortName } from './korean.ts';
import { MUSCLE_GROUPS } from './muscles.ts';
import type { CardioEntry, MuscleGroup, SessionLog, SetLog, TrainingLevel, WorkoutPart, WorkoutPartKind } from './types.ts';

/** 하루에 할 수 있는 운동 수 */
export const MAX_PARTS = 2;

/** 초보는 시작하고 이만큼(주) 근력 운동을 하루 한 번만 한다 — 몸이 익숙해지는 때다 */
export const BEGINNER_SOLO_WEEKS = 4;

/** 몇 번째 운동인가 — part 칸이 2면 두 번째, 없거나 다른 값이면 첫 번째(예전 기록). */
export function partOf(item: unknown): 1 | 2 {
  return item && typeof item === 'object' && (item as { part?: unknown }).part === 2 ? 2 : 1;
}

/* ── 아침 · 낮 · 저녁 ─────────────────────────────── */

export type PartTime = 'morning' | 'midday' | 'evening';

export const PART_TIME_KO: Readonly<Record<PartTime, string>> = { morning: '아침', midday: '낮', evening: '저녁' };

/** 시작한 시(0~23)로 — 12시 전 아침, 12~17시 낮, 17시부터 저녁. */
export function partTimeOf(hour: number): PartTime {
  const h = Number.isFinite(hour) ? hour : 12;
  return h < 12 ? 'morning' : h < 17 ? 'midday' : 'evening';
}

/** 운동 분 — 시작과 끝이 다 있을 때만(1분 아래는 1분). */
export function partMinutes(part: Pick<WorkoutPart, 'startedAt' | 'endedAt'> | null | undefined): number | null {
  if (!part || typeof part.startedAt !== 'number' || typeof part.endedAt !== 'number') return null;
  if (!(part.endedAt > part.startedAt)) return null;
  return Math.max(1, Math.round((part.endedAt - part.startedAt) / 60000));
}

/** 보충 운동(다른 날 고르기)의 덧붙임 — "상체 ② 보충" */
export const EXTRA_PART_KO = '보충';

/** 운동 이름 — 근력은 쉬운 날 이름("상체 ①", 보충이면 "상체 ② 보충"), 서킷 · 유산소는 그 말. */
export function partName(kind: WorkoutPartKind, name?: string, extra?: boolean): string {
  if (kind === 'circuit') return '서킷';
  if (kind === 'cardio') return '유산소';
  return (name ? dayShortName(name) : '근력 운동') + (extra ? ` ${EXTRA_PART_KO}` : '');
}

/**
 * 기록의 한 줄 — "아침 · 상체 ① 48분", "저녁 · 서킷 30분". 시각을 모르면 이름만, 분을 모르면 분 없이.
 * hour는 시작 시각의 시(그 기기의 시계) — 앱이 바꿔 넘긴다.
 */
export function partTitle(input: { hour: number | null | undefined; kind: WorkoutPartKind; name?: string; minutes?: number | null; extra?: boolean }): string {
  const time = typeof input.hour === 'number' ? PART_TIME_KO[partTimeOf(input.hour)] : '';
  const name = partName(input.kind, input.name, input.extra);
  const minutes = input.minutes && input.minutes > 0 ? ` ${Math.round(input.minutes)}분` : '';
  return (time ? `${time} · ` : '') + name + minutes;
}

/* ── 기록을 운동마다 가르기 ─────────────────────────── */

export interface PartView {
  part: 1 | 2;
  kind: WorkoutPartKind;
  startedAt?: number;
  endedAt?: number;
  name?: string;
  /** 보충 운동(다른 날 고르기) — 차례 · 약속에 세지 않는다 */
  extra?: boolean;
  sets: SetLog[];
  circuit: unknown[];
  cardio: CardioEntry[];
}

/** 그날 운동이 둘인가 — parts 칸에 두 번째가 있을 때만. */
export function hasTwoParts(session: Pick<SessionLog, 'parts'> | null | undefined): boolean {
  return Boolean(session && Array.isArray(session.parts) && session.parts.some((part) => part && part.part === 2));
}

/**
 * 하루 기록을 운동마다 — 운동이 하나(예전 기록 · parts 없음)면 통째로 하나. 둘이면 part 칸으로 갈라 첫 번째 · 두 번째.
 * 첫 번째의 종류를 모르면 세트가 있으면 근력, 없고 서킷이 있으면 서킷으로 본다.
 */
export function splitParts(session: Pick<SessionLog, 'sets' | 'circuit' | 'cardio' | 'parts'>): PartView[] {
  const sets = session.sets ?? [];
  const circuit = Array.isArray(session.circuit) ? session.circuit : [];
  const cardio = session.cardio ?? [];
  const meta = (n: 1 | 2): WorkoutPart | undefined => (session.parts ?? []).find((part) => part && part.part === n);
  const guess = (list: SetLog[], circuits: unknown[]): WorkoutPartKind =>
    list.some((set) => !set.warmup && !set.circuit) ? 'strength' : circuits.length ? 'circuit' : list.length ? 'strength' : 'cardio';
  if (!hasTwoParts(session)) {
    const one = meta(1);
    return [{ part: 1, kind: one?.kind ?? guess(sets, circuit), startedAt: one?.startedAt, endedAt: one?.endedAt, name: one?.name, sets: [...sets], circuit: [...circuit], cardio: [...cardio] }];
  }
  return ([1, 2] as const).map((n) => {
    const own = meta(n);
    const mySets = sets.filter((set) => partOf(set) === n);
    const myCircuit = circuit.filter((item) => partOf(item) === n);
    return {
      part: n,
      kind: own?.kind ?? guess(mySets, myCircuit),
      startedAt: own?.startedAt,
      endedAt: own?.endedAt,
      name: own?.name,
      ...(own?.extra ? { extra: true } : {}),
      sets: mySets,
      circuit: myCircuit,
      cardio: cardio.filter((entry) => partOf(entry) === n),
    };
  });
}

/* ── 부위가 겹치는가 ───────────────────────────────── */

export type MuscleWeights = Partial<Record<MuscleGroup, number>>;

interface Contributes {
  contribution: Partial<Record<MuscleGroup, number>>;
}

/**
 * 부위마다 얼마나 쓰는가 — 종목마다 세트 × 기여도(절반 넘게 쓰는 부위만). 오늘 화면의 서킷 부위와 같은 셈이다.
 */
export function muscleWeights(items: readonly { exercise: Contributes | null | undefined; sets: number }[]): MuscleWeights {
  const weight: MuscleWeights = {};
  for (const item of items) {
    const share = item.exercise?.contribution ?? {};
    for (const muscle of MUSCLE_GROUPS) {
      const value = share[muscle] ?? 0;
      if (value >= 0.5) weight[muscle] = (weight[muscle] ?? 0) + value * Math.max(0, item.sets);
    }
  }
  return weight;
}

/** 한 세트들이 쓴 부위 — 본세트(워밍업 · 0회 빼고)를 종목마다 센다. */
export function setsMuscleWeights(sets: readonly SetLog[], exerciseById: (id: string) => Contributes | null | undefined): MuscleWeights {
  const count = new Map<string, number>();
  for (const set of sets) {
    if (set.warmup || !(set.reps > 0)) continue;
    count.set(set.exerciseId, (count.get(set.exerciseId) ?? 0) + 1);
  }
  return muscleWeights([...count.entries()].map(([id, sets]) => ({ exercise: exerciseById(id), sets })));
}

/**
 * 서킷이 쓴 부위 — 본 운동 동작마다 두 세트쯤(바퀴를 돈다), 근력 파트는 한 세트씩. 유산소 동작은 근육으로 세지 않는다.
 * results는 circuit.ts의 CircuitResult(scales의 열쇠가 기본 동작 id, strength가 근력 파트 세트).
 */
export function circuitMuscleWeights(results: readonly unknown[], exerciseById: (id: string) => Contributes | null | undefined): MuscleWeights {
  const items: { exercise: Contributes | null | undefined; sets: number }[] = [];
  for (const raw of results) {
    if (!raw || typeof raw !== 'object') continue;
    const result = raw as { scales?: Record<string, unknown>; strength?: { exerciseId?: string; sets?: unknown[] }[] };
    for (const id of Object.keys(result.scales ?? {})) items.push({ exercise: exerciseById(id), sets: 2 });
    for (const lift of result.strength ?? []) {
      if (lift && typeof lift.exerciseId === 'string') items.push({ exercise: exerciseById(lift.exerciseId), sets: Array.isArray(lift.sets) ? lift.sets.length : 0 });
    }
  }
  return muscleWeights(items);
}

/** 주로 쓰는 부위 — 가장 많이 쓰는 부위의 절반 넘게 쓰는 곳, 많은 차례. */
export function mainMuscles(weights: MuscleWeights): MuscleGroup[] {
  const top = Math.max(0, ...MUSCLE_GROUPS.map((muscle) => weights[muscle] ?? 0));
  if (top <= 0) return [];
  return MUSCLE_GROUPS
    .filter((muscle) => (weights[muscle] ?? 0) >= top * 0.5)
    .sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0));
}

/** 두 운동이 같이 주로 쓰는 부위 — 비면 겹치지 않는다. */
export function sharedMainMuscles(earlier: MuscleWeights, later: MuscleWeights): MuscleGroup[] {
  const late = new Set(mainMuscles(later));
  return mainMuscles(earlier).filter((muscle) => late.has(muscle));
}

/* ── 두 번째 운동으로 무엇을 고를 수 있나 ─────────────── */

export interface SecondWorkoutInput {
  /** 오늘 마친 운동 수 — 1이면 두 번째를 고를 수 있다 */
  partsDone: number;
  /** 첫 운동의 종류 */
  first: WorkoutPartKind;
  level: TrainingLevel;
  /** 시작한 주부터 몇째 주인가(0부터) */
  programWeek: number;
  /** 첫 운동이 쓴 부위 */
  earlier: MuscleWeights;
  /** 프로그램 다음 날이 쓸 부위. 다음 날이 없으면(내 루틴의 날 하나 · 서킷 위주의 다음이 서킷) null */
  next: MuscleWeights | null;
}

/** 다음 날을 못 미리 하는 까닭 — 초보의 처음 4주 · 다음 날이 없다. 겹치는 것은 막지 않는다(overlap · 한 줄로 알린다) */
export type SecondDayWhy = 'beginner' | 'none';

export interface SecondWorkoutPlan {
  /** 두 번째 운동을 고를 수 있는가 — 하루 두 번까지 */
  open: boolean;
  /** 프로그램 다음 날(근력)을 미리 할 수 있는가 — 겹쳐도 된다(overlap이면 한 줄로 알린다) */
  nextDay: boolean;
  /** 못 하는 까닭 — 초보의 처음 4주 · 다음 날이 없다 */
  why: SecondDayWhy | null;
  /** 다음 날이 앞 운동과 주 근육이 겹친다 — 고를 수 있고, 겹친다는 한 줄을 붙인다 */
  overlap: boolean;
  /** 겹치는 부위(주로 쓰는 것) */
  shared: MuscleGroup[];
  /** 프로그램의 다른 날을 보충 운동으로 할 수 있는가(다른 날 고르기) — 초보의 처음 4주는 아니다 */
  extraDay: boolean;
  /** 서킷 — 첫 운동이 근력일 때(서킷 뒤에 또 서킷은 없다) */
  circuit: boolean;
  /** 유산소만 — 첫 운동이 근력일 때 */
  cardio: boolean;
}

/**
 * 두 번째 운동 고르기 — 첫 운동이 근력이면 다음 날 미리 하기 · 다른 날 고르기(보충) · 서킷 · 유산소, 서킷이면 근력(다음 날 ·
 * 다른 날)만. 다음 날은 겹쳐도 고를 수 있고(겹친다는 한 줄), 초보는 처음 4주에는 근력을 두 번 하지 않는다.
 */
export function secondWorkoutPlan(input: SecondWorkoutInput): SecondWorkoutPlan {
  const open = input.partsDone >= 1 && input.partsDone < MAX_PARTS;
  const shared = input.next ? sharedMainMuscles(input.earlier, input.next) : [];
  const early = input.level === 'beginner' && input.programWeek < BEGINNER_SOLO_WEEKS;
  const why: SecondDayWhy | null = !input.next ? 'none' : early ? 'beginner' : null;
  const strengthFirst = input.first === 'strength';
  return {
    open,
    nextDay: open && why === null,
    why,
    overlap: why === null && shared.length > 0,
    shared,
    extraDay: open && !early,
    circuit: open && strengthFirst,
    cardio: open && strengthFirst,
  };
}

/** 겹칠 때 한 줄 — 앞 운동이 아침이었으면 "오전에", 아니면 "아까". 막지 않고 알린다 */
export function secondOverlapLine(firstTime: PartTime | null): string {
  return (firstTime === 'morning' ? '오전에' : '아까') + ' 한 부위와 겹칩니다 · 회복이 덜 돼 무게가 덜 나올 수 있습니다';
}

/* ── 다른 날 고르기(보충 운동) ───────────────────────── */

/** 보충 운동 — 종목 수 · 종목마다 세트 */
export const EXTRA_MAX_LIFTS = 4;
export const EXTRA_SETS = 2;

/** 보충 운동 줄의 한 줄 */
export const EXTRA_DAY_LINE_KO = '가볍게 · 차례는 그대로';

/**
 * 다른 날 고르기에 내놓을 프로그램 날 — 앞 운동의 날 · 차례상 다음 날(다음 운동 미리 하기가 맡는다)을 뺀 나머지, 프로그램 차례로.
 * 앞 운동의 날을 모르면(서킷 위주의 서킷 날) 다음 날만 뺀다.
 */
export function otherDayIndexes(count: number, firstIndex: number | null, nextIndex: number | null): number[] {
  const out: number[] = [];
  for (let at = 0; at < Math.max(0, Math.trunc(count)); at += 1) {
    if (at === firstIndex || at === nextIndex) continue;
    out.push(at);
  }
  return out;
}

/**
 * 보충 운동으로 줄인다 — 앞 운동에서 한 종목은 빼고, 4종목까지, 2세트씩. 반복 목표 · 무게는 그대로(처방 엔진이 정한 것).
 * items는 짜 놓은 하루의 종목(exercise.id · sets). doneIds는 앞 운동에서 본세트를 한 종목.
 */
export function extraPartItems<T extends { exercise: { id: string }; sets: readonly unknown[] }>(items: readonly T[], doneIds: Iterable<string>): T[] {
  const done = new Set(doneIds);
  return items
    .filter((item) => !done.has(item.exercise.id))
    .slice(0, EXTRA_MAX_LIFTS)
    .map((item) => ({ ...item, sets: item.sets.slice(0, EXTRA_SETS) }));
}

/** 초보의 처음 4주 — 한 줄 */
export const SECOND_BEGINNER_KO = '처음 4주는 근력 운동을 하루 한 번만 합니다. 몸이 익숙해지는 때입니다.';
