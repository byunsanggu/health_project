import {
  CONDITIONING_ONLY, CUSTOM_ID_PREFIX, EXERCISES, catalogExerciseById, exerciseNameKeys, exerciseSearchKey, isCustomId,
} from './exercises.ts';
import type { Exercise, MovementPattern } from './types.ts';

/**
 * 직접 만든 운동 — "운동 명도 직접 입력하는 건 어때?"
 *
 * 헬스장마다 카탈로그에 없는 기계가 있고, 같은 운동을 다르게 부르기도 한다. 한 것을 적을 데가 없으면 기록에 구멍이
 * 나고, 구멍 난 기록은 안 쓰게 된다. 그래서 이름만 적고 "가장 비슷한 운동"을 하나 고르면 운동이 생긴다.
 *
 *   · 해부학을 묻지 않는다. 고른 비슷한 운동(baseId)에서 기여도 · 관절 부담 · 동작 갈래 · 기구 · 무게 칸 · 한쪽씩 ·
 *     세는 단위를 물려받는다 — "기록 · 무게 계산은 ‘그 운동’처럼". 비슷한 운동을 모르면 부위 · 기구만 고르고, 그 둘로
 *     정해 둔 대표 종목(CUSTOM_TEMPLATES)을 따른다.
 *   · id는 'custom-'로 시작한다. exercises.ts의 등록(setCustomExercises)에 걸면 엔진 어디서 id로 찾든 나온다.
 *   · 프로그램이 저절로 고르지 않는다 — 오늘 넣거나 내 루틴에 넣을 때만 쓴다. 대체 후보 · 서킷에도 안 든다.
 *   · 녹음된 이름이 없다. 코치는 이름을 소리로 부르지 않는다(화면에만) — coach.ts screenOnly.
 *   · 건강 기록이다 — 이 폰과 내 계정(설정 동기화 · 백업)에만. 헬스장 · 친구 · 리그 같은 함께 보는 표에는 안 간다.
 */

export interface CustomExercise extends Exercise {
  custom: true;
  baseId: string;
  /** "잘 모르겠습니다"로 부위 · 기구만 골랐다 — 비슷한 동작 그림은 보여 주지 않는다(모르는 동작이다) */
  generic?: boolean;
  /** 지웠지만 기록이 있어 남겨 둔 것 — 고르는 목록(종목 추가 · 바꾸기 · 내 루틴)에서 뺀다. 기록은 이 이름으로 보인다 */
  hidden?: boolean;
  /** 자기 기록도 비슷한 운동 기록도 없을 때 한 번 물어 정한 처음 무게(kg) */
  startKg?: number;
  /** 만든 날 (YYYY-MM-DD) */
  createdAt?: string;
}

/** 이름 최대 글자 수 */
export const CUSTOM_NAME_MAX = 30;

/** 직접 만든 운동 최대 개수 — 이보다 많으면 고르는 목록이 카탈로그보다 길어진다 */
export const CUSTOM_EXERCISE_MAX = 60;

/* ── 이름 ──────────────────────────────────────────── */

/**
 * 이름을 다듬는다 — 앞뒤 빈칸을 떼고 사이 빈칸은 하나로, 보이지 않는 글자(제어 · 방향 표시 U+2066~2069 · 폭 없는
 * 빈칸)는 지운다. 화면에만 보이는 말 표시(coach.ts screenOnly)를 이름으로 흉내 내지 못하게. 30자에서 자른다.
 */
export function cleanCustomName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const text = raw
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  return Array.from(text).slice(0, CUSTOM_NAME_MAX).join('').trim();
}

export type CustomNameProblem =
  | { kind: 'empty'; message: string }
  | { kind: 'long'; message: string }
  /** 카탈로그 종목 이름과 같다 — 그 종목을 쓰면 된다 */
  | { kind: 'catalog'; message: string; exercise: Exercise }
  /** 이미 만든 운동과 같다 */
  | { kind: 'custom'; message: string; exercise: CustomExercise }
  /** 지운(기록만 남은) 운동과 같다 — 다시 꺼내 쓰면 된다 */
  | { kind: 'hidden'; message: string; exercise: CustomExercise };

/**
 * 이 이름으로 만들 수 없는 까닭 — 없으면 null. 띄어쓰기 · 대소문자만 다른 이름은 같은 이름이다("바벨벤치프레스").
 * 다른 이름(EXERCISE_AKA, "사레레")과 같은 것은 막지 않는다 — 그건 "혹시 이 운동인가요?"(similarExercises)가 먼저 묻는다.
 * exceptId — 이름을 바꿀 때 자기 자신은 빼고 본다.
 */
export function customNameProblem(
  raw: unknown,
  existing: readonly CustomExercise[] = [],
  exceptId?: string,
): CustomNameProblem | null {
  const typed = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (Array.from(typed).length > CUSTOM_NAME_MAX) return { kind: 'long', message: `${CUSTOM_NAME_MAX}자까지 적을 수 있습니다.` };
  const name = cleanCustomName(raw);
  if (!name) return { kind: 'empty', message: '이름을 적어 주세요.' };
  const key = exerciseSearchKey(name);
  if (!key) return { kind: 'empty', message: '이름을 적어 주세요.' };
  for (const exercise of EXERCISES) {
    if (exerciseNameKeys(exercise).some((item) => !item.alias && item.key === key)) {
      return { kind: 'catalog', message: `이미 있는 운동입니다 — ‘${exercise.name}’`, exercise };
    }
  }
  for (const exercise of existing) {
    if (exercise.id === exceptId || exerciseSearchKey(exercise.name) !== key) continue;
    return exercise.hidden
      ? { kind: 'hidden', message: '지운 운동 중에 같은 이름이 있습니다.', exercise }
      : { kind: 'custom', message: '이미 만든 운동입니다.', exercise };
  }
  return null;
}

/* ── 혹시 이 운동인가요? ────────────────────────────── */

/** 글자 단위 편집 거리 */
function editDistance(a: readonly string[], b: readonly string[]): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const keep = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length]!;
}

/** 두 이름 열쇠가 얼마나 가까운가(0~1). 같으면 1. */
function closeness(typed: string, known: string, tokens: readonly string[]): number {
  if (!typed || !known) return 0;
  if (typed === known) return 1;
  const a = Array.from(typed);
  const b = Array.from(known);
  let score = 0;
  // 한쪽이 다른 쪽 안에 들어 있다 — "벤치프레스" ⊂ "바벨벤치프레스", "랫풀다운머신" ⊃ "랫풀다운"
  const [short, long] = a.length <= b.length ? [typed, known] : [known, typed];
  const shortLen = Math.min(a.length, b.length);
  if (shortLen >= 2 && long.includes(short)) {
    const ratio = shortLen / Math.max(a.length, b.length);
    if (ratio >= 0.5) score = Math.max(score, 0.6 + 0.4 * ratio);
  }
  // 한두 글자 틀림 — "렉프레스" · "레그익스텐숀"
  if (Math.min(a.length, b.length) >= 3) {
    score = Math.max(score, 1 - editDistance(a, b) / Math.max(a.length, b.length));
  }
  // 띄어 쓴 말이 둘 이상이고 다 들어 있다 — "케이블 로우 와이드" ↔ 시티드 케이블 로우
  if (tokens.length >= 2 && tokens.every((token) => known.includes(token))) score = Math.max(score, 0.8);
  return score;
}

/** "혹시 이 운동인가요?"로 보여 줄 만큼 가까운가 */
const SIMILAR_MIN = 0.75;

/**
 * 친 이름과 아주 가까운 운동 — 셋까지, 가까운 것부터. 직접 만들기 전에 "혹시 이 운동인가요?"로 묻는다(같은 운동을
 * 이름만 다르게 또 만들지 않게). 카탈로그 종목(마무리 운동 전용은 뺀다)과 지우지 않은 직접 만든 운동을 본다.
 * 다른 이름(EXERCISE_AKA)도 본다 — "벤치"는 바벨 벤치프레스다.
 */
export function similarExercises(
  query: string,
  custom: readonly CustomExercise[] = [],
  limit = 3,
): Exercise[] {
  const name = cleanCustomName(query);
  const typed = exerciseSearchKey(name);
  if (!typed) return [];
  const tokens = name.split(' ').map(exerciseSearchKey).filter((token) => Array.from(token).length >= 2);
  const pool: Exercise[] = [
    ...EXERCISES.filter((exercise) => !CONDITIONING_ONLY.has(exercise.id)),
    ...custom.filter((exercise) => !exercise.hidden),
  ];
  return pool
    .map((exercise, order) => {
      const keys = exercise.custom ? [{ key: exerciseSearchKey(exercise.name), alias: false }] : exerciseNameKeys(exercise);
      const score = Math.max(0, ...keys.map((item) => closeness(typed, item.key, tokens)));
      return { exercise, score, order };
    })
    .filter((entry) => entry.score >= SIMILAR_MIN)
    .sort((a, b) => b.score - a.score || a.exercise.name.length - b.exercise.name.length || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.exercise);
}

/* ── 잘 모르겠습니다 — 부위 × 기구 → 대표 종목 ─────────────── */

export type CustomRegion = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs' | 'core';
export type CustomImplement = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight';

/** "잘 모르겠습니다"에서 고르는 부위 — 화면 말 그대로(복근은 코어라 하지 않는다) */
export const CUSTOM_REGIONS: readonly { id: CustomRegion; label: string }[] = [
  { id: 'chest', label: '가슴' },
  { id: 'back', label: '등' },
  { id: 'shoulders', label: '어깨' },
  { id: 'arms', label: '팔' },
  { id: 'legs', label: '하체' },
  { id: 'core', label: '복근' },
];

export const CUSTOM_IMPLEMENTS: readonly { id: CustomImplement; label: string }[] = [
  { id: 'barbell', label: '바벨' },
  { id: 'dumbbell', label: '덤벨' },
  { id: 'machine', label: '머신' },
  { id: 'cable', label: '케이블' },
  { id: 'bodyweight', label: '맨몸' },
];

/**
 * 부위 × 기구 → 따라 할 대표 종목. 그 부위를 그 기구로 하는 가장 흔한 운동이다(가슴 · 머신 → 머신 체스트프레스).
 * 팔은 앞(이두)이 더 흔해 컬로, 맨몸만 딥스(팔 뒤). 복근을 바벨 · 덤벨로 하는 대표 종목은 없어 그 칸은 비워 둔다 —
 * 억지로 채우면 맨몸 크런치에 덤벨 무게를 적게 된다(화면은 고를 수 있는 기구만 보인다).
 */
export const CUSTOM_TEMPLATES: Readonly<Record<CustomRegion, Partial<Record<CustomImplement, string>>>> = {
  chest: { barbell: 'barbell-bench-press', dumbbell: 'dumbbell-bench-press', machine: 'machine-chest-press', cable: 'cable-fly', bodyweight: 'push-up' },
  back: { barbell: 'barbell-row', dumbbell: 'one-arm-dumbbell-row', machine: 'machine-high-row', cable: 'seated-cable-row', bodyweight: 'inverted-row' },
  shoulders: { barbell: 'barbell-overhead-press', dumbbell: 'seated-dumbbell-press', machine: 'machine-shoulder-press', cable: 'cable-lateral-raise', bodyweight: 'pike-push-up' },
  arms: { barbell: 'barbell-curl', dumbbell: 'dumbbell-curl', machine: 'machine-preacher-curl', cable: 'cable-curl', bodyweight: 'triceps-dip' },
  legs: { barbell: 'back-squat', dumbbell: 'goblet-squat', machine: 'leg-press', cable: 'cable-pull-through', bodyweight: 'bodyweight-squat' },
  core: { machine: 'machine-crunch', cable: 'cable-crunch', bodyweight: 'crunch' },
};

/** 부위 · 기구로 정한 대표 종목 id — 그 칸이 비었으면 null */
export function customTemplateId(region: CustomRegion, implement: CustomImplement): string | null {
  return CUSTOM_TEMPLATES[region]?.[implement] ?? null;
}

/** 그 부위에서 고를 수 있는 기구 */
export function customImplementsFor(region: CustomRegion): CustomImplement[] {
  return CUSTOM_IMPLEMENTS.map((item) => item.id).filter((id) => Boolean(CUSTOM_TEMPLATES[region]?.[id]));
}

/** 비슷한 운동으로 고를 수 있는 종목 — 카탈로그(마무리 운동 전용은 빼고) */
export function customBaseChoices(): Exercise[] {
  return EXERCISES.filter((exercise) => !CONDITIONING_ONLY.has(exercise.id));
}

/* ── 만들기 ────────────────────────────────────────── */

/** 비슷한 운동에서 물려받는 것 — 기록 · 무게 계산이 그 운동처럼 된다 */
function inherit(base: Exercise): Pick<Exercise, 'equipment' | 'pattern' | 'increment' | 'contribution' | 'jointStress' | 'unilateral' | 'measure'> {
  const out: Pick<Exercise, 'equipment' | 'pattern' | 'increment' | 'contribution' | 'jointStress' | 'unilateral' | 'measure'> = {
    equipment: base.equipment,
    pattern: base.pattern,
    increment: base.increment,
    contribution: { ...base.contribution },
    jointStress: { ...base.jointStress },
  };
  if (base.unilateral) out.unilateral = true;
  if (base.measure) out.measure = base.measure;
  return out;
}

/** 짧은 무작위 꼬리(a-z0-9 여섯 자) */
function randomTail(random: () => number): string {
  let out = '';
  for (let i = 0; i < 6; i += 1) out += '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(random() * 36) % 36];
  return out;
}

export interface CreateCustomOptions {
  /** "잘 모르겠습니다"로 부위 · 기구만 골랐다 */
  generic?: boolean;
  /** 물어서 정한 처음 무게(kg) */
  startKg?: number | null;
  /** 만든 날 (YYYY-MM-DD) */
  today?: string;
  /** 시험용 — id 꼬리를 만드는 난수 */
  random?: () => number;
}

/**
 * 직접 만든 운동 하나 — id는 'custom-' + 짧은 무작위 꼬리(이미 있는 id와 겹치면 다시). 이름이 안 되거나(customNameProblem)
 * 비슷한 운동이 카탈로그 종목이 아니면 던진다 — 화면이 먼저 막는다.
 */
export function createCustomExercise(
  name: string,
  baseId: string,
  existing: readonly CustomExercise[] = [],
  options: CreateCustomOptions = {},
): CustomExercise {
  const problem = customNameProblem(name, existing);
  if (problem) throw new Error(problem.message);
  const base = catalogExerciseById(baseId);
  if (!base || CONDITIONING_ONLY.has(base.id)) throw new Error('비슷한 운동을 카탈로그에서 골라 주세요.');
  const taken = new Set(existing.map((exercise) => exercise.id));
  const random = options.random ?? Math.random;
  let id = '';
  for (let guard = 0; guard < 50; guard += 1) {
    id = CUSTOM_ID_PREFIX + randomTail(random);
    if (!taken.has(id)) break;
  }
  // 난수가 계속 겹치면(시험용 고정 난수) 번호를 붙인다
  for (let n = 2; taken.has(id); n += 1) id = `${CUSTOM_ID_PREFIX}${randomTail(random)}-${n}`;
  const exercise: CustomExercise = {
    id,
    name: cleanCustomName(name),
    nameEn: '',
    ...inherit(base),
    custom: true,
    baseId: base.id,
  };
  if (options.generic) exercise.generic = true;
  const startKg = cleanStartKg(options.startKg);
  if (startKg !== null) exercise.startKg = startKg;
  if (options.today && /^\d{4}-\d{2}-\d{2}$/.test(options.today)) exercise.createdAt = options.today;
  return exercise;
}

function cleanStartKg(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 500 ? Math.round(value * 4) / 4 : null;
}

/** 이름을 바꾼다 — 기록은 id를 가지고 있어서 지난 기록도 새 이름으로 보인다. 안 되는 이름이면 던진다. */
export function renameCustomExercise(list: readonly CustomExercise[], id: string, name: string): CustomExercise[] {
  const problem = customNameProblem(name, list, id);
  if (problem) throw new Error(problem.message);
  return list.map((exercise) => (exercise.id === id ? { ...exercise, name: cleanCustomName(name) } : exercise));
}

/**
 * 지운다 — 기록이 있으면 목록에서만 빼고(hidden) 정의는 남긴다. 기록이 그 이름으로 계속 보인다. 기록이 없으면 정말 지운다.
 */
export function removeCustomExercise(list: readonly CustomExercise[], id: string, hasRecords: boolean): CustomExercise[] {
  if (!hasRecords) return list.filter((exercise) => exercise.id !== id);
  return list.map((exercise) => (exercise.id === id ? { ...exercise, hidden: true } : exercise));
}

/** 지운 운동을 다시 꺼낸다 */
export function restoreCustomExercise(list: readonly CustomExercise[], id: string): CustomExercise[] {
  return list.map((exercise) => {
    if (exercise.id !== id || !exercise.hidden) return exercise;
    const { hidden: _hidden, ...rest } = exercise;
    return rest as CustomExercise;
  });
}

/** 고르는 목록에 보일 것 — 지운 것은 뺀다 */
export function visibleCustomExercises(list: readonly CustomExercise[] | null | undefined): CustomExercise[] {
  return (list ?? []).filter((exercise) => !exercise.hidden);
}

/* ── 읽기 (저장 · 동기화 · 백업) ─────────────────────── */

const PATTERNS: readonly MovementPattern[] = [
  'horizontalPush', 'verticalPush', 'horizontalPull', 'verticalPull', 'squat', 'hinge', 'lunge', 'carry', 'isolation', 'core',
];
const EQUIPMENTS: readonly Exercise['equipment'][] = ['barbell', 'dumbbell', 'machine', 'cable', 'smith', 'bodyweight', 'band'];

function isPlain(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isWeights(value: unknown): value is Record<string, number> {
  return isPlain(value) && Object.values(value).every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1);
}

/**
 * 저장된 · 받은 · 백업 파일의 목록을 믿을 수 있는 모양으로. 모양이 틀린 것은 버린다(같은 id는 처음 것만).
 * 숫자(기여도 · 관절 부담 …)는 비슷한 운동에서 다시 물려받는다 — 파일에 적힌 숫자보다 지금 앱의 카탈로그가 맞다.
 * 비슷한 운동이 지금 카탈로그에 없으면(예전 판 종목) 적혀 있던 숫자를 모양이 맞을 때만 쓴다.
 */
export function sanitizeCustomExercises(raw: unknown): CustomExercise[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomExercise[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isPlain(item)) continue;
    const id = item.id;
    if (!isCustomId(id) || id.length > 48 || !/^custom-[a-z0-9-]+$/.test(id) || seen.has(id)) continue;
    const name = cleanCustomName(item.name);
    if (!name) continue;
    const baseId = typeof item.baseId === 'string' ? item.baseId : '';
    const base = catalogExerciseById(baseId);
    let body: ReturnType<typeof inherit>;
    if (base) {
      body = inherit(base);
    } else {
      if (!PATTERNS.includes(item.pattern as MovementPattern) || !EQUIPMENTS.includes(item.equipment as Exercise['equipment'])) continue;
      if (!isWeights(item.contribution) || !isWeights(item.jointStress)) continue;
      body = {
        equipment: item.equipment as Exercise['equipment'],
        pattern: item.pattern as MovementPattern,
        increment: typeof item.increment === 'number' && item.increment >= 0 && item.increment <= 50 ? item.increment : 2.5,
        contribution: { ...(item.contribution as Exercise['contribution']) },
        jointStress: { ...(item.jointStress as Exercise['jointStress']) },
      };
      if (item.unilateral === true) body.unilateral = true;
      if (item.measure === 'seconds') body.measure = 'seconds';
    }
    const exercise: CustomExercise = { id, name, nameEn: '', ...body, custom: true, baseId };
    if (item.generic === true) exercise.generic = true;
    if (item.hidden === true) exercise.hidden = true;
    const startKg = cleanStartKg(item.startKg);
    if (startKg !== null) exercise.startKg = startKg;
    if (typeof item.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.createdAt)) exercise.createdAt = item.createdAt;
    seen.add(id);
    out.push(exercise);
    if (out.length >= CUSTOM_EXERCISE_MAX * 2) break;
  }
  return out;
}

/**
 * 두 목록을 합친다(백업 불러오기 · 다른 폰에서 받은 설정) — 같은 id는 mine을 둔다. 이 폰에 없던 것만 더한다.
 * 들어온 기록이 그 정의를 찾아야 하므로, 기록을 합치는 불러오기에서도 정의는 늘 합친다.
 */
export function mergeCustomExercises(mine: readonly CustomExercise[], incoming: readonly CustomExercise[]): CustomExercise[] {
  const have = new Set(mine.map((exercise) => exercise.id));
  return [...mine, ...incoming.filter((exercise) => !have.has(exercise.id))];
}

/** 기록(세션의 세트)에 그 운동 세트가 있는가 — 지울 때 "기록은 남기고 목록에서만 뺍니다"를 물을지 */
export function customHasRecords(
  sessions: readonly { sets?: readonly { exerciseId: string; warmup?: boolean }[] }[],
  id: string,
): boolean {
  return sessions.some((session) => (session.sets ?? []).some((set) => set.exerciseId === id));
}
