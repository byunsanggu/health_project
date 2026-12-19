import { exerciseById } from './exercises.ts';
import type { SessionTemplate } from './session.ts';

/**
 * 메인 종목도 지루하지 않게 — 두 과정마다 비슷한 종목으로 바꿨다가 다시 돌아온다.
 *
 * "지루해지면 안 되게 해야 돼. 반복적인 운동만 하면 지루할 수밖에 없지 않나." 보조 · 작은 운동은 격주로 번갈아 하고 과정마다
 * 새로 고르지만(variety.ts), 메인(role 'primary')은 몇 달이 지나도 같은 벤치 · 스쿼트 · 데드리프트였다. 그래서
 *   · 1~2번째 과정은 원래 메인(A), 3~4번째는 같은 근육을 비슷한 동작으로 쓰는 짝(B), 5~6번째는 다시 A … 두 과정(2~3달)씩.
 *   · 바꾸는 때는 짝 과정이 시작될 때(3 · 5 · 7번째 과정으로 넘어갈 때)뿐이다 — 과정 한가운데서 바꾸지 않는다. 이 기능 전에 짠
 *     프로그램은 다음 짝 과정이 시작될 때 처음 바뀐다.
 *   · 종목마다 기록은 따로 쌓인다. 돌아온 A는 지난번 A 기록에서 이어 가고("지난번 55kg → 오늘 60kg"), 처음 하는 B는 A의 최근
 *     기록으로 낮게 잡는다(strength.ts suggestStartingLoad의 related).
 * 어느 메인을 바꾸지 않는지(초보 · 직접 고른 메인 · 근력 목표 · 아직 안 배운 바벨 종목 · 없는 기구 · 아픈 곳)는
 * onboarding.ts planMainSwaps가 정한다.
 */

/**
 * 메인의 짝 — 같은 근육을 비슷한 동작으로 쓰는 종목, 먼저 줄 것부터. 그 헬스장에 없거나 아픈 곳에 더 부담이 가거나 그 주에 이미
 * 메인인 종목이면 다음 것으로, 다 안 되면 원래 메인 그대로 간다.
 *   · 스쿼트 — 백 ↔ 프론트(안 되면 핵 스쿼트), 기계 스쿼트끼리, 덤벨 스쿼트끼리, 한 발 스쿼트 · 런지끼리
 *   · 힌지 — 컨벤셔널 ↔ 트랩바(없으면 루마니안 데드리프트), 루마니안 ↔ 스티프 레그, 힙 쓰러스트 판끼리
 *   · 가슴 — 플랫 ↔ 인클라인(바벨 · 덤벨 · 머신 · 스미스 각각), 바벨 벤치는 덤벨 벤치도
 *   · 어깨 — 바벨 오버헤드 ↔ 시티드 덤벨, 머신 ↔ 덤벨 · 스미스
 *   · 로우 — 바벨 · T바 ↔ 체스트 서포티드, 원암 ↔ 체스트 서포티드 · 케이블
 *   · 세로 당기기 — 랫 풀다운 ↔ 중립그립 풀다운(풀업은 할 수 있다고 보인 사람만 — planMainSwaps)
 * 맨몸 메인(푸시업 · 파이크 푸시업 · 맨몸 스쿼트)과 아픈 사람을 위한 메인(스텝업 · 플로어 프레스 · 랜드마인 프레스)은 짝이 없다.
 */
export const MAIN_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  // 스쿼트
  'back-squat': ['front-squat', 'hack-squat'],
  'front-squat': ['back-squat', 'hack-squat'],
  'hack-squat': ['pendulum-squat', 'v-squat', 'belt-squat'],
  'smith-squat': ['hack-squat', 'leg-press'],
  'leg-press': ['hack-squat', 'v-squat', 'belt-squat', 'smith-squat'],
  'belt-squat': ['hack-squat', 'leg-press'],
  'goblet-squat': ['dumbbell-sumo-squat'],
  'dumbbell-sumo-squat': ['goblet-squat'],
  'bulgarian-split-squat': ['walking-lunge'],
  'walking-lunge': ['bulgarian-split-squat', 'dumbbell-reverse-lunge'],
  'dumbbell-reverse-lunge': ['bulgarian-split-squat', 'walking-lunge'],
  // 힌지
  'conventional-deadlift': ['trap-bar-deadlift', 'romanian-deadlift'],
  'trap-bar-deadlift': ['conventional-deadlift', 'romanian-deadlift'],
  'sumo-deadlift': ['conventional-deadlift', 'trap-bar-deadlift'],
  'romanian-deadlift': ['stiff-leg-deadlift', 'dumbbell-romanian-deadlift'],
  'hip-thrust': ['machine-hip-thrust', 'smith-hip-thrust'],
  'dumbbell-hip-thrust': ['machine-hip-thrust', 'smith-hip-thrust', 'hip-thrust'],
  // 가슴
  'barbell-bench-press': ['incline-barbell-press', 'dumbbell-bench-press'],
  'incline-barbell-press': ['barbell-bench-press', 'incline-dumbbell-press'],
  'dumbbell-bench-press': ['incline-dumbbell-press'],
  'incline-dumbbell-press': ['dumbbell-bench-press'],
  'machine-chest-press': ['machine-incline-chest-press', 'smith-bench-press'],
  'machine-incline-chest-press': ['machine-chest-press'],
  'smith-bench-press': ['smith-incline-press', 'machine-chest-press'],
  'smith-incline-press': ['smith-bench-press'],
  // 어깨
  'barbell-overhead-press': ['seated-dumbbell-press', 'arnold-press'],
  'seated-dumbbell-press': ['barbell-overhead-press', 'arnold-press'],
  'standing-dumbbell-press': ['arnold-press', 'seated-dumbbell-press'],
  'arnold-press': ['seated-dumbbell-press'],
  'machine-shoulder-press': ['seated-dumbbell-press', 'smith-shoulder-press'],
  'smith-shoulder-press': ['machine-shoulder-press', 'seated-dumbbell-press'],
  // 로우
  'barbell-row': ['chest-supported-row', 't-bar-row'],
  'pendlay-row': ['chest-supported-row', 'barbell-row'],
  't-bar-row': ['chest-supported-row', 'barbell-row'],
  'one-arm-dumbbell-row': ['chest-supported-row', 'seated-cable-row'],
  'chest-supported-row': ['seated-cable-row', 'one-arm-dumbbell-row'],
  'seated-cable-row': ['chest-supported-row', 'one-arm-dumbbell-row'],
  'dumbbell-bent-over-row': ['one-arm-dumbbell-row'],
  // 세로 당기기
  'lat-pulldown': ['neutral-grip-pulldown', 'pull-up'],
  'neutral-grip-pulldown': ['lat-pulldown', 'pull-up'],
  'assisted-pull-up': ['neutral-grip-pulldown', 'lat-pulldown'],
  'pull-up': ['chin-up'],
  'chin-up': ['pull-up'],
};

/**
 * 윗가슴 쪽으로 미는 프레스 — 한 주의 가슴 메인이 둘 다 인클라인이 되지 않게(바벨 벤치 → 인클라인 바벨프레스면 덤벨 벤치는
 * 그대로 플랫으로 둔다).
 */
export const INCLINE_PRESSES: ReadonlySet<string> = new Set([
  'incline-barbell-press', 'incline-dumbbell-press', 'smith-incline-press', 'machine-incline-chest-press',
]);

/** 메인 하나를 몇 과정 동안 하는가 — 그다음 과정 둘은 짝으로. */
export const MAIN_ROTATION_BLOCKS = 2;

/** 이 번호의 과정으로 넘어갈 때 메인을 바꾸거나 되돌리는가 — 3 · 5 · 7 … 번째(짝 과정의 첫 과정). */
export function mainPairStarts(blockNumber: number): boolean {
  return Number.isInteger(blockNumber) && blockNumber > MAIN_ROTATION_BLOCKS &&
    (blockNumber - 1) % MAIN_ROTATION_BLOCKS === 0;
}

/** 그 메인과 짝으로 오가는 종목 — 그 종목의 짝, 그 종목을 짝으로 두는 메인. 처음 하는 짝의 무게를 이 종목들 기록으로 짐작한다. */
export function mainSiblings(exerciseId: string): string[] {
  const out = [...(MAIN_FAMILIES[exerciseId] ?? [])];
  for (const [home, family] of Object.entries(MAIN_FAMILIES)) {
    if (home !== exerciseId && family.includes(exerciseId) && !out.includes(home)) out.push(home);
  }
  return out.filter((id) => id !== exerciseId);
}

/** 메인 하나가 바뀌는 것 — 짝으로 가거나(back: false) 원래 메인으로 돌아온다(back: true). 종목 id. */
export interface MainSwap {
  from: string;
  to: string;
  back: boolean;
}

/** 화면에 쓰는 같은 것 — 종목 이름. */
export interface MainSwapNames {
  from: string;
  to: string;
  back: boolean;
}

interface ProgramLike {
  templates: readonly SessionTemplate[];
  /** { 지금 하는 짝: 원래 메인 } (onboarding.ts TrainingProgram.mainHomes) */
  mainHomes?: Readonly<Record<string, string>>;
}

/** 프로그램의 메인 종목 — 나오는 순서대로, 한 번씩. 내 루틴의 날(fixed)은 보지 않는다. */
export function primaryIds(templates: readonly SessionTemplate[]): string[] {
  const out: string[] = [];
  for (const template of templates) {
    if (template.fixed) continue;
    for (const slot of template.slots) {
      if (slot.role === 'primary' && !out.includes(slot.exerciseId)) out.push(slot.exerciseId);
    }
  }
  return out;
}

/**
 * 두 프로그램 사이에 바뀐 메인 — 새 과정 카드가 "메인 종목도 바꿉니다: 바벨 벤치프레스 → 인클라인 바벨프레스"로 쓴다.
 * 짝으로 간 것은 after.mainHomes로, 돌아온 것은 before.mainHomes로 안다(기록을 이어 볼 종목이 무엇인지). 그 밖에 메인이 달라진
 * 것(새로 배우는 바벨 종목 · 직접 고른 메인)은 여기 들지 않는다.
 */
export function mainSwapsBetween(before: ProgramLike, after: ProgramLike): MainSwap[] {
  const was = new Set(primaryIds(before.templates));
  const now = primaryIds(after.templates);
  const out: MainSwap[] = [];
  for (const id of now) {
    const home = after.mainHomes?.[id];
    if (home && was.has(home) && !was.has(id)) {
      out.push({ from: home, to: id, back: false });
      continue;
    }
    for (const [variant, original] of Object.entries(before.mainHomes ?? {})) {
      if (original === id && was.has(variant) && !now.includes(variant) && !was.has(id)) out.push({ from: variant, to: id, back: true });
    }
  }
  return out;
}

/** 종목 id → 화면 이름. */
export function mainSwapNames(swaps: readonly MainSwap[]): MainSwapNames[] {
  const name = (id: string) => exerciseById(id)?.name ?? id;
  return swaps.map((swap) => ({ from: name(swap.from), to: name(swap.to), back: swap.back }));
}

/**
 * 새 과정 카드의 메인 이야기 — 짝으로 가는 것 · 돌아오는 것을 따로 묶어, 묶음마다 제목 · 줄 · 한 줄 설명.
 *   짝으로  "메인 종목도 바꿉니다" · 바벨 벤치프레스 → 인클라인 바벨프레스 · "두 과정 뒤 다시 돌아옵니다. …"
 *   돌아옴  "메인 종목은 처음 종목으로 돌아옵니다" · 인클라인 바벨프레스 → 바벨 벤치프레스 · "지난번 이 종목 기록에서 이어 갑니다. …"
 */
export function mainSwapNews(swaps: readonly MainSwapNames[]): { title: string; rows: MainSwapNames[]; note: string }[] {
  const out: { title: string; rows: MainSwapNames[]; note: string }[] = [];
  const away = swaps.filter((swap) => !swap.back);
  const back = swaps.filter((swap) => swap.back);
  if (away.length) {
    out.push({
      title: '먼저 하는 큰 운동도 바꿉니다',
      rows: away,
      note: '같은 근육을 비슷한 동작으로 씁니다. 두 과정 뒤 다시 돌아옵니다. 처음 하는 종목은 하던 종목 기록으로 무게를 가볍게 잡았습니다.',
    });
  }
  if (back.length) {
    out.push({
      title: '먼저 하는 큰 운동은 처음 종목으로 돌아옵니다',
      rows: back,
      note: '지난번 이 종목 기록에서 이어 갑니다. 두 과정 뒤 다시 비슷한 종목으로 바꿉니다.',
    });
  }
  return out;
}

/**
 * 가볍게 하는 주(과정이 바뀌기 바로 전 주) 오늘 화면 한 줄 — 그날 메인이 다음 과정에 바뀌면 한 번, 짧게.
 *   "다음 주부터 보조 종목을 새로 고르고 메인도 바꿉니다 · 바벨 벤치프레스 → 인클라인 바벨프레스 등"
 *   "다음 주부터 보조 종목을 새로 고르고 메인은 처음 종목으로 돌아갑니다 · 인클라인 바벨프레스 → 바벨 벤치프레스"
 * 보조 종목이 바뀌지 않으면(rotates가 false) 메인 이야기만.
 */
export function mainSwapHint(swaps: readonly MainSwapNames[], rotates: boolean): string | null {
  const first = swaps[0];
  if (!first) return null;
  const lead = rotates ? '다음 주부터 보조 종목을 새로 고르고 ' : '다음 주부터 ';
  const what = first.back ? '먼저 하는 큰 운동은 처음 종목으로 돌아갑니다' : '먼저 하는 큰 운동도 바꿉니다';
  return `${lead}${what} · ${first.from} → ${first.to}${swaps.length > 1 ? ' 등' : ''}`;
}

/**
 * 내 프로그램(기록 › 자세히)의 "다음" 줄에 넣는 메인 이야기 — 다음 과정에 메인이 바뀌면.
 *   "메인 종목도 비슷한 종목으로 바꿉니다(바벨 벤치프레스 → 인클라인 바벨프레스 등)."
 */
export function mainSwapNextLine(swaps: readonly MainSwapNames[]): string | null {
  const first = swaps[0];
  if (!first) return null;
  const pair = `${first.from} → ${first.to}${swaps.length > 1 ? ' 등' : ''}`;
  return first.back ? `먼저 하는 큰 운동은 처음 종목으로 돌아갑니다(${pair}).` : `먼저 하는 큰 운동도 비슷한 종목으로 바꿉니다(${pair}).`;
}
