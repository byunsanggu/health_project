import { freshPick, screenOnly, type CoachStyle, type FreshLines } from './coach.ts';
import { weightLabelIn } from './units.ts';
import { holdFeedbackLine } from './hold.ts';
import type { MuscleGroup } from './types.ts';
import type { CardioZone } from './cardio.ts';
import type { ConditioningFormat } from './conditioning.ts';

/**
 * PT 세션 — 세트가 아니라 50분을 이끈다.
 *
 * 세트 하나를 잘 세어 주는 것과 PT는 다르다. 트레이너는 들어오면 워밍업을
 * 시키고, 종목이 끝나면 다음 기구로 데려가고, 시간이 밀리면 뒤를 줄이고,
 * 끝나면 스트레칭까지 시킨다. 여기서는 그 사이사이에 하는 말과 판단만
 * 만든다. 무게와 횟수는 여기서 정하지 않는다.
 *
 * PT를 받기 싫은 사람은 혼자 모드를 쓴다. 여기 있는 것은 PT 모드에서만 돈다.
 */

/*
 * 종목 이름 · 숫자 뒤에는 조사를 붙이지 않는다("레그프레스예요" 대신 "다음 종목, 레그프레스").
 * 코치 목소리는 미리 만든 조각을 이어 붙여서, 이름 · 숫자는 따로 떨어져 있어야 자연스럽다.
 */
type ByStyle<T> = Readonly<Record<CoachStyle, T>>;

function load(weightKg: number, pounds?: boolean): string {
  return weightKg > 0 ? weightLabelIn(weightKg, Boolean(pounds)) : '맨몸';
}

/* ── 워밍업 ─────────────────────────────────────── */

export interface PtWarmupStep {
  weightKg: number;
  reps: number;
  restSeconds: number;
}

/**
 * 워밍업 세트 하나 전에 하는 말. 첫 세트면 몇 세트인지도 말한다.
 * named: false — 바로 앞에서 종목 이름을 이미 불렀을 때(처음 하는 종목의 세팅 설명 뒤). 이름을 또 말하지 않는다.
 */
export function warmupSetLine(
  style: CoachStyle,
  exerciseName: string,
  index: number,
  steps: readonly PtWarmupStep[],
  pounds?: boolean,
  options: { named?: boolean } = {},
): string {
  const step = steps[index]!;
  const what = `${load(step.weightKg, pounds)}, ${step.reps}개`;
  if (index === 0) {
    const name = options.named === false ? '' : exerciseName;
    const first: ByStyle<string> = {
      tough: `${name ? name + '. ' : ''}워밍업부터 간다. ${steps.length}세트. 첫 번째, ${what}!`,
      energetic: `${name ? name + '! ' : ''}워밍업부터 가요! ${steps.length}세트. 첫 번째, ${what}!`,
      gentle: `${name ? name + '. ' : ''}워밍업 ${steps.length}세트 하겠습니다. 첫 번째, ${what}.`,
      fun: `${name ? name + '. ' : ''}워밍업 ${steps.length}세트! 몸한테 예고편 보여 줘요. 첫 번째, ${what}.`,
    };
    return first[style];
  }
  const last = index === steps.length - 1;
  const next: ByStyle<string> = {
    tough: last ? `마지막 워밍업, ${what}!` : `다음, ${what}!`,
    energetic: last ? `마지막 워밍업! ${what}!` : `다음! ${what}!`,
    gentle: last ? `마지막 워밍업입니다. ${what}.` : `다음은, ${what}.`,
    fun: last ? `마지막 워밍업! ${what}.` : `다음 예고편, ${what}.`,
  };
  return next[style];
}

/** 워밍업 사이 쉬는 말. */
export function warmupRestLine(style: CoachStyle, seconds: number): string {
  const lines: ByStyle<string> = {
    tough: `좋아. ${seconds}초 쉬고 올린다.`,
    energetic: `좋아요! ${seconds}초 쉬고 올려요!`,
    gentle: `좋습니다. ${seconds}초 쉬고, 조금 올리겠습니다.`,
    fun: `좋아요. ${seconds}초 쉬고, 살짝 올려 볼게요.`,
  };
  return lines[style];
}

/** 워밍업이 끝나고 정한 무게의 세트로. 이 말은 화면 자막에도 뜬다 — "본세트" 같은 말은 쓰지 않는다. */
export function warmupDoneLine(style: CoachStyle): string {
  const lines: ByStyle<string> = {
    tough: '몸 다 풀렸다. 이제 진짜 세트 간다!',
    energetic: '워밍업 끝! 이제 진짜 세트 가요!',
    gentle: '워밍업 끝났습니다. 이제 정한 무게로 하겠습니다.',
    fun: '예고편 끝! 이제 본편 시작합니다.',
  };
  return lines[style];
}

/**
 * PT로 처음 세는 본세트 앞에서 한 번 — 다 못 하면 화면의 "세트 완료"를 누르라고(PT 화면 아래의 채운 버튼).
 *
 * PT는 세트가 끝나면 묻지 않고 센 개수를 바로 적는다. 일곱 개에서 멈추고 바를 내려놓았는데
 * 누르지 않으면 열 개가 적히고, 다음 무게가 그걸로 오른다. 처음에 한 번은 알려 줘야 한다.
 */
export function stopHintLine(style: CoachStyle): string {
  const lines: ByStyle<string> = {
    tough: '다 못 하겠으면 화면에서 세트 완료 눌러. 센 데까지 적는다.',
    energetic: '다 못 하겠으면 화면에서 세트 완료를 눌러요! 센 데까지 적어요!',
    gentle: '다 못 하시겠으면 화면에서 세트 완료를 누르세요. 센 데까지 적습니다.',
    fun: '다 못 하겠으면 화면에서 세트 완료! 센 데까지만 적어요. 부풀리기 없어요.',
  };
  return lines[style];
}

/**
 * PT 화면의 "다음 ›"으로 이번 세트를 건너뛰었을 때 — 짧게 한마디. 바로 뒤에 다음 세트 · 다음 운동의 말이 이어지니
 * 숫자 · 이름은 넣지 않는다(그건 다음 말이 한다). 건너뛴 세트는 적지 않는다.
 */
export function skipSetLine(style: CoachStyle): string {
  const lines: ByStyle<string> = {
    tough: '이번 세트는 넘어간다.',
    energetic: '이번 세트는 넘어갈게요!',
    gentle: '이번 세트는 넘어가겠습니다.',
    fun: '이번 세트는 패스할게요.',
  };
  return lines[style];
}

/** 쉬는 동안 "다음 운동 ›"으로 이 운동의 남은 세트를 건너뛰었을 때 — 뒤에 다음 종목 이동 안내가 이어진다. */
export function skipLiftLine(style: CoachStyle): string {
  const lines: ByStyle<string> = {
    tough: '이 운동은 여기서 넘어간다.',
    energetic: '이 운동은 넘어갈게요!',
    gentle: '이 운동은 여기서 넘어가겠습니다.',
    fun: '이 운동은 다음 기회에! 넘어갈게요.',
  };
  return lines[style];
}

/* ── 세트 사이 휴식 ─────────────────────────────── */

/** "40초" / "1분" / "1분 30초" — 트레이너가 말하는 대로. */
export function restSpoken(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 5) * 5);
  if (total < 60) return `${total}초`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${minutes}분` : `${minutes}분 ${rest}초`;
}

/**
 * 세트가 끝나고 얼마나 쉬는지 먼저 말한다.
 *
 * 쉬는 시간을 모르고 쉬면 계속 화면을 보게 된다. "1분 30초 쉬고 3세트"를
 * 듣고 나면 물 마시러 가도 된다. 처음 한 번은 더 쉬는 법도 같이 알려 준다
 * — PT는 시간이 되면 알아서 시작하니까, 더 쉬고 싶은 사람이 멈출 줄 알아야 한다.
 * PT 화면에서 +30초는 그림 위 휴식 숫자 옆에 붙은 작은 단추다 — 그 자리를 말한다.
 */
export function restAnnounceLine(
  style: CoachStyle,
  input: { seconds: number; nextSet: number; firstTime?: boolean; nextName?: string },
): string {
  const time = restSpoken(input.seconds);
  // 슈퍼세트면 다음이 짝 종목이다 — "2세트"만 말하면 같은 종목을 또 하는 줄 안다
  const what = input.nextName ? `${input.nextName}, ${input.nextSet}세트` : `${input.nextSet}세트`;
  const lines: ByStyle<string> = {
    tough: `${time} 쉬고, ${what}. 올린다!`,
    energetic: `${time} 쉬고, ${what}! 가 봐요!`,
    gentle: `${time} 쉬고, ${what} 가겠습니다.`,
    fun: `${time} 쉬고, ${what}. 쉬는 시간은 소중하니까요.`,
  };
  if (!input.firstTime) return lines[style];
  const more: ByStyle<string> = {
    tough: '더 쉬고 싶으면, 휴식 시간 옆에 30초 눌러.',
    energetic: '더 쉬고 싶으면, 휴식 시간 옆에 30초를 눌러요!',
    gentle: '더 쉬고 싶으시면, 휴식 시간 옆의 30초를 누르세요.',
    fun: '더 쉬고 싶으면, 휴식 시간 옆에 30초! 몰래 눌러도 돼요.',
  };
  return `${lines[style]} ${more[style]}`;
}

/* ── 쉬는 동안 코치 말 ───────────────────────────── */

/*
 * 쉬는 동안 트레이너는 가만히 있지 않는다 — 방금 세트가 어땠는지, 다음 세트에 하나만 생각할 것,
 * 힘내라는 말, 숨 고르는 법. 다만 한 번에 몰아 말하지 않고 휴식 사이사이에 하나씩(앱이 시간을 나눈다).
 * 같은 자리에서 같은 말이 연달아 나오지 않게 순번(at)으로 돌려 쓴다.
 */

function pickAt<T>(lines: readonly T[], at: number): T {
  return lines[Math.abs(Math.round(at)) % lines.length] as T;
}

/** 0.5kg 단위로 — 1.25kg 같은 작은 원판 차이는 말로 하면 알아듣기 어렵고, 소리 조각도 없다. */
function kgWords(value: number): string {
  return `${Math.round(value * 2) / 2}kg`;
}

export interface RestFeedbackInput {
  /** 방금 한 개수 */
  reps: number;
  repsMin: number;
  repsMax: number;
  /** 이번 무게와 지난번 같은 종목 최고 무게 — 더 들었으면 그걸 말한다(종목마다 한 번, 앱이 정한다) */
  weightKg?: number;
  lastWeightKg?: number | null;
  at?: number;
  /** 버티는 종목(플랭크) — reps · repsMin · repsMax가 초 */
  seconds?: boolean;
  /** 들은 말 기록 — 있으면 방금 세트 이야기를 아직 안 들은 말에서 고른다(freshPick) */
  fresh?: FreshLines | null;
}

/*
 * 방금 세트 이야기 — PT 한 번에 세트가 열셋 · 열다섯이라 세트마다 나온다. 한두 줄이면 같은 말을 서너 번씩 듣는다.
 * 그래서 줄을 넉넉히 두고 들은 말 기록으로 돌려 쓴다. 숫자(개수)는 앞 문장에, 바뀌는 말은 뒤 문장에 — 숫자는 숫자 조각,
 * 뒤 문장은 통째 조각이라 녹음이 적게 는다.
 *   위쪽을 채웠다(TOP) — "깔끔 · 다 채웠다"는 여기서만 · 목표 안(IN) — "마지막 두 개"는 여기서만 · 목표 아래(SHORT) — 자세 이야기
 */
export const FEEDBACK_TOP: ByStyle<readonly ((reps: number, max: number) => string)[]> = {
  tough: [
    (r, m) => `목표 ${m}개 중 ${r}개. 깔끔했어.`, (r) => `${r}개, 다 채웠다. 좋아.`, (r) => `${r}개. 끝까지 다 채웠다.`,
    (r) => `${r}개. 목표 그대로 해냈어.`, (r, m) => `목표 ${m}개 중 ${r}개. 이게 실력이야.`, (r) => `${r}개. 마지막까지 자세 좋았다.`,
    (r) => `${r}개. 이 무게, 이제 네 거다.`,
  ],
  energetic: [
    (r, m) => `목표 ${m}개 중 ${r}개! 완전 깔끔했어요!`, (r) => `${r}개 다 채웠어요! 좋아요!`, (r) => `${r}개! 끝까지 다 채웠어요!`,
    (r, m) => `목표 ${m}개 중 ${r}개! 오늘 컨디션 최고예요!`, (r) => `${r}개! 마지막까지 자세 좋았어요!`, (r) => `${r}개! 이 무게, 이제 내 거예요!`,
    (r) => `${r}개! 목표 달성이에요, 멋져요!`,
  ],
  gentle: [
    (r, m) => `목표 ${m}개 중 ${r}개, 깔끔했습니다.`, (r) => `${r}개 다 채우셨습니다. 아주 좋았습니다.`, (r) => `${r}개. 끝까지 다 채우셨습니다.`,
    (r, m) => `목표 ${m}개 중 ${r}개. 목표대로 잘하셨습니다.`, (r) => `${r}개. 마지막까지 자세가 좋았습니다.`,
    (r) => `${r}개. 이 무게가 이제 몸에 익어 가고 있습니다.`, (r) => `${r}개. 차분하게 잘 해내셨습니다.`,
  ],
  fun: [
    (r, m) => `목표 ${m}개 중 ${r}개! 만점이에요.`, (r) => `${r}개 다 채웠어요. 오늘 근육이 일 잘하네요.`, (r) => `${r}개! 목표 개수, 배달 완료예요.`,
    (r, m) => `목표 ${m}개 중 ${r}개. 근육한테 칭찬 스티커 붙여 드릴게요.`, (r) => `${r}개! 마지막까지 자세가 화보였어요.`,
    (r) => `${r}개. 기구가 지금 살짝 긴장했어요.`, (r) => `${r}개 다 채웠어요. 오늘 컨디션 무슨 일이에요?`,
  ],
};
export const FEEDBACK_IN: ByStyle<readonly ((reps: number) => string)[]> = {
  tough: [
    (r) => `${r}개. 마지막 두 개 힘들었는데 잘 버텼어.`, (r) => `${r}개, 목표 안이다. 잘했어.`, (r) => `${r}개. 목표 안에 들었다. 충분해.`,
    (r) => `${r}개. 좋아, 다음엔 하나 더 간다.`, (r) => `${r}개. 버틴 만큼 강해진다.`, (r) => `${r}개. 무게 잘 다뤘어.`,
    (r) => `${r}개. 이 페이스 그대로 간다.`,
  ],
  energetic: [
    (r) => `${r}개! 마지막 두 개 힘들었는데 잘 버텼어요!`, (r) => `${r}개, 목표 안에 들어왔어요!`, (r) => `${r}개! 목표 안이에요, 잘했어요!`,
    (r) => `${r}개! 좋아요, 다음엔 하나 더 가 봐요!`, (r) => `${r}개! 버틴 만큼 강해져요!`, (r) => `${r}개! 무게 잘 다뤘어요!`,
    (r) => `${r}개! 이 페이스 그대로 가요!`,
  ],
  gentle: [
    (r) => `${r}개. 마지막 두 개 힘들어 보였는데 잘 버티셨습니다.`, (r) => `${r}개, 목표 안에 잘 들어왔습니다.`, (r) => `${r}개. 목표 안입니다. 충분합니다.`,
    (r) => `${r}개. 좋습니다. 다음에는 하나 더 해 보시죠.`, (r) => `${r}개. 버티신 만큼 힘이 붙습니다.`, (r) => `${r}개. 무게를 잘 다루셨습니다.`,
    (r) => `${r}개. 지금 흐름 그대로 가시면 됩니다.`,
  ],
  fun: [
    (r) => `${r}개. 마지막 두 개, 표정은 힘들었는데 몸은 버텼어요.`, (r) => `${r}개, 목표 안이에요. 합격!`, (r) => `${r}개! 목표 안에 쏙 들어왔어요.`,
    (r) => `${r}개. 다음엔 하나 더! 근육이 벌써 기대 중이에요.`, (r) => `${r}개. 버틴 만큼 근육 통장에 적립됐어요.`,
    (r) => `${r}개. 무게랑 사이좋게 잘 지냈네요.`, (r) => `${r}개. 이 리듬 그대로 가요. 박자 좋아요.`,
  ],
};
export const FEEDBACK_SHORT: ByStyle<readonly ((reps: number) => string)[]> = {
  tough: [
    (r) => `${r}개. 오늘 무게가 셌다. 다음은 자세만 지켜.`, (r) => `${r}개. 괜찮아. 다음 세트는 자세부터.`,
    (r) => `${r}개. 무거웠지. 개수보다 자세가 먼저다.`, (r) => `${r}개. 괜찮다. 한 개씩 정확하게 다시 간다.`,
    (r) => `${r}개. 오늘은 무게가 이겼다. 다음엔 네가 이긴다.`, (r) => `${r}개. 흔들리지 마. 다음 세트도 정확하게.`,
  ],
  energetic: [
    (r) => `${r}개! 오늘 무게가 셌어요. 다음 세트는 자세만 지켜요!`, (r) => `${r}개! 괜찮아요. 다음 세트는 자세부터 가요!`,
    (r) => `${r}개! 무거웠죠? 개수보다 자세가 먼저예요!`, (r) => `${r}개! 괜찮아요, 한 개씩 정확하게 다시 가요!`,
    (r) => `${r}개! 오늘은 무게가 이겼네요. 다음엔 우리가 이겨요!`, (r) => `${r}개! 숨 고르고, 다음 세트도 정확하게 가요!`,
  ],
  gentle: [
    (r) => `${r}개. 오늘 무게가 조금 무거웠습니다. 다음 세트는 자세만 지키시면 됩니다.`, (r) => `${r}개. 괜찮습니다. 다음 세트는 자세부터 보겠습니다.`,
    (r) => `${r}개. 무거우셨죠. 개수보다 자세가 먼저입니다.`, (r) => `${r}개. 괜찮습니다. 한 개씩 정확하게 다시 가 보시죠.`,
    (r) => `${r}개. 이런 날도 있습니다. 숨을 천천히 고르세요.`, (r) => `${r}개. 무리하지 않으셔도 됩니다. 다음 세트도 정확하게만 하시죠.`,
  ],
  fun: [
    (r) => `${r}개. 오늘은 무게가 좀 셌어요. 다음 세트는 자세만 챙겨요.`, (r) => `${r}개. 괜찮아요. 무게가 오늘 좀 텃세를 부리네요.`,
    (r) => `${r}개. 무거웠죠? 개수보다 자세가 먼저예요.`, (r) => `${r}개. 오늘은 무게가 한 판 이겼어요. 다음 판은 우리 거예요.`,
    (r) => `${r}개. 숨 고르고, 다음 세트는 자세 예쁘게만 가요.`, (r) => `${r}개. 괜찮아요. 근육은 지금 메모하는 중이에요.`,
  ],
};
const HEAVIER: ByStyle<(kg: string) => string> = {
  tough: (kg) => `지난번보다 ${kg} 더 들었다.`,
  energetic: (kg) => `지난번보다 ${kg} 더 들었어요!`,
  gentle: (kg) => `지난번보다 ${kg} 더 드셨습니다.`,
  fun: (kg) => `지난번보다 ${kg} 더 들었어요. 몰래 강해지는 중!`,
};

/**
 * 방금 세트에 대한 한마디 — 목표 대비 개수, 지난번보다 더 들었으면 그것.
 * "마지막 두 개 힘들어 보였는데"는 목표 위쪽을 못 채웠을 때만. 목표 아래면 "깔끔"이라고 하지 않는다.
 */
export function restFeedbackLine(style: CoachStyle, input: RestFeedbackInput): string {
  const at = input.at ?? 0;
  if (input.seconds) return holdFeedbackLine(style, { seconds: input.reps, min: input.repsMin, max: input.repsMax });
  const lines: string[] = [];
  if (input.reps >= input.repsMax) lines.push(freshPick(`fb:top:${style}`, FEEDBACK_TOP[style], input.fresh, at)(input.reps, input.repsMax));
  else if (input.reps >= input.repsMin) lines.push(freshPick(`fb:in:${style}`, FEEDBACK_IN[style], input.fresh, at)(input.reps));
  else lines.push(freshPick(`fb:short:${style}`, FEEDBACK_SHORT[style], input.fresh, at)(input.reps));
  const diff = input.lastWeightKg && input.weightKg ? input.weightKg - input.lastWeightKg : 0;
  if (Math.round(diff * 2) / 2 > 0) lines.push(HEAVIER[style](kgWords(diff)));
  return lines.join(' ');
}

const CUE_HEAD: ByStyle<readonly string[]> = {
  tough: ['다음 세트, 이것만 생각해.', '다음 세트 포인트.'],
  energetic: ['다음 세트 포인트 하나!', '다음 세트는 이것만 기억해요!'],
  gentle: ['다음 세트에서는 이것 하나만 생각하세요.', '다음 세트 포인트 하나만 말씀드리겠습니다.'],
  fun: ['다음 세트 필기 하나만 해요.', '다음 세트 비밀 하나 알려 드릴게요.'],
};

/**
 * 다음 세트에 생각할 것 하나. cue는 그 종목의 고치는 말(존댓말 문장) — 빡센 코치는 반말이라
 * 짧은 말(short, "어깨는 내리고")을 준다. 앱이 오늘 아직 안 한 것을 고른다.
 */
export function restCueLine(style: CoachStyle, cue: string, at = 0): string {
  const text = cue.trim().replace(/[.!?]+$/, '');
  return `${pickAt(CUE_HEAD[style], at)} ${text}${style === 'gentle' ? '.' : '!'}`;
}

export type RestCheer = 'lastSet' | 'half' | 'general';

const CHEER: ByStyle<Record<RestCheer, readonly string[]>> = {
  tough: {
    lastSet: ['다음이 이 종목 마지막이다. 하나만 더 쏟아.'],
    half: ['벌써 반 왔다. 여기서부터 차이가 난다.'],
    general: ['좋아. 이 페이스 그대로 간다.', '잘 버티고 있어. 계속 가.', '오늘 몸 잘 쓰고 있다.'],
  },
  energetic: {
    lastSet: ['다음이 이 종목 마지막 세트예요! 한 세트만 더 힘내요!'],
    half: ['벌써 반 왔어요! 너무 잘하고 있어요!'],
    general: ['지금 페이스 최고예요!', '진짜 잘하고 있어요! 그대로 가요!', '자세 점점 좋아지고 있어요!'],
  },
  gentle: {
    lastSet: ['다음이 이 종목 마지막 세트입니다. 한 세트만 더 힘내시죠.'],
    half: ['벌써 오늘 운동 반 오셨습니다.'],
    general: ['지금 페이스 아주 좋습니다.', '꾸준히 잘하고 계십니다. 그대로만 가시죠.', '자세가 점점 안정되고 있습니다.'],
  },
  fun: {
    lastSet: ['다음이 이 종목 마지막 세트예요. 끝이 보여요!'],
    half: ['벌써 반 왔어요. 이제 내리막이에요.'],
    general: ['지금 페이스면 헬스장 에이스예요.', '잘하고 있어요. 거울이 감탄 중이에요.', '근육이 지금 출석 체크 완료했어요.'],
  },
};

/** 힘내라는 말 — 이 종목 마지막 세트 앞, 오늘 절반, 그 밖에는 돌려 쓰는 격려. */
export function restCheerLine(style: CoachStyle, kind: RestCheer, at = 0): string {
  return pickAt(CHEER[style][kind], at);
}

const BREATHE: ByStyle<readonly string[]> = {
  tough: ['코로 4초 마시고, 입으로 6초 내쉬어.', '어깨 힘 빼고 숨 길게.', '물 한 모금. 심박 내리고 간다.'],
  energetic: ['코로 4초 들이쉬고, 입으로 6초 내쉬어요!', '어깨 힘 빼고 숨 길게 쉬어요!', '물 한 모금 마시고 심박 내려요!'],
  gentle: ['코로 4초 들이마시고, 입으로 6초 길게 내쉬어 보세요.', '어깨 힘 빼고, 숨을 천천히 길게 쉬세요.', '물 한 모금 드시고, 심박을 천천히 내려 보세요.'],
  fun: ['코로 4초 들이쉬고, 입으로 6초 내쉬어요. 명상 타임이에요.', '어깨 힘 빼요. 지금은 쉬는 게 일이에요.', '물 한 모금! 심박한테도 쉬는 시간 줘요.'],
};

/** 긴 휴식의 숨 · 회복 한마디. */
export function restBreathLine(style: CoachStyle, at = 0): string {
  return pickAt(BREATHE[style], at);
}

/** 쉬는 동안 코치 말의 양 — 내 정보에서 고른다. 적게는 예전처럼 중간에 한마디만. */
export type RestTalk = 'more' | 'normal' | 'less';

export type RestTalkKind = 'feedback' | 'cue' | 'cheer' | 'breath' | 'tip';

/**
 * 쉬는 동안 무엇을 어느 순서로 말할지 — 휴식 길이와 말의 양으로.
 *   · 45초 밑: 한마디만(보통 · 많이는 방금 세트 이야기, 적게는 없음).
 *   · 적게: 중간에 한마디(조언 · 격려).
 *   · 보통: 세트 직후 방금 세트 이야기 → 중간에 자세 하나(없으면 격려).
 *   · 많이: 방금 세트 → 자세 하나 → 격려 → (90초 넘으면) 숨 고르기.
 * at은 휴식의 몇 % 지점에서 하는지(0이면 세트 뒤 말이 끝나자마자). 끝에는 다음 세트 전 말이 따로 있다.
 */
export function restTalkPlan(level: RestTalk, restSeconds: number): { kind: RestTalkKind; at: number }[] {
  if (restSeconds < 45) return level === 'less' ? [] : [{ kind: 'feedback', at: 0 }];
  if (level === 'less') return restSeconds >= 60 ? [{ kind: 'tip', at: 0.5 }] : [];
  if (level === 'normal') return [{ kind: 'feedback', at: 0 }, { kind: 'cue', at: 0.45 }];
  const plan: { kind: RestTalkKind; at: number }[] = [{ kind: 'feedback', at: 0 }, { kind: 'cue', at: 0.3 }, { kind: 'cheer', at: 0.5 }];
  if (restSeconds >= 90) plan.push({ kind: 'breath', at: 0.65 });
  return plan;
}

/** PT 화면에서 무게를 바꿨을 때 — 세트 전 말을 이미 했으면 바뀐 무게를 짧게 다시 말한다. */
export function weightChangedLine(style: CoachStyle, weightKg: number, pounds?: boolean): string {
  const w = load(weightKg, pounds);
  const lines: ByStyle<string> = {
    tough: `무게 바꾼다. ${w}.`,
    energetic: `무게 바꿨어요! ${w}!`,
    gentle: `무게를 바꾸겠습니다. ${w}.`,
    fun: `무게 변경! ${w}.`,
  };
  return lines[style];
}

/**
 * PT 화면에서 세트 수를 바꿨을 때 — 한 세트 더 · 한 세트 덜 · 이 종목은 여기까지.
 * totalSets는 바꾼 뒤 이 종목의 세트 수(한 세트 포함).
 */
export function setsChangedLine(style: CoachStyle, change: 'more' | 'less' | 'end', totalSets: number): string {
  const n = Math.max(1, Math.round(totalSets));
  const lines: Record<'more' | 'less' | 'end', ByStyle<string>> = {
    more: {
      tough: `한 세트 더 간다. 모두 ${n}세트.`,
      energetic: `한 세트 더 가요! 모두 ${n}세트!`,
      gentle: `세트 하나 더 하겠습니다. 모두 ${n}세트입니다.`,
      fun: `한 세트 추가요! 모두 ${n}세트.`,
    },
    less: {
      tough: `한 세트 뺀다. 모두 ${n}세트.`,
      energetic: `한 세트 줄여요! 모두 ${n}세트!`,
      gentle: `한 세트 줄이겠습니다. 모두 ${n}세트입니다.`,
      fun: `한 세트 덜어 드려요. 모두 ${n}세트.`,
    },
    end: {
      tough: '이 종목은 여기까지.',
      energetic: '이번 종목은 여기까지예요!',
      gentle: '이번 종목은 여기까지 하겠습니다.',
      fun: '이번 종목은 여기서 마감!',
    },
  };
  return lines[change][style];
}

/** PT 화면에서 다음 세트 목표 개수를 바꿨을 때. */
export function repsChangedLine(style: CoachStyle, reps: number): string {
  const n = Math.max(1, Math.round(reps));
  const lines: ByStyle<string> = {
    tough: `목표 ${n}개로 간다.`,
    energetic: `목표 ${n}개로 바꿨어요!`,
    gentle: `목표를 ${n}개로 바꾸겠습니다.`,
    fun: `목표 ${n}개로 변경!`,
  };
  return lines[style];
}

/* ── 종목 이동 ─────────────────────────────────── */

/** 다음 기구로 걸어가서 자리 잡는 데 주는 최소 시간. */
export const TRANSITION_REST_SECONDS = 75;

export function transitionLines(style: CoachStyle, input: {
  nextName: string;
  /**
   * false — 이름을 소리로 부를 수 없는 운동(직접 만든 운동: 녹음이 없다). 이름 없는 말(NEXT_MOVE_LINE, "다음 동작입니다.")을
   * 하고 이름은 화면에만 붙인다. "다음 종목은, (이름)"에서 이름만 빼면 말이 끊긴다.
   */
  named?: boolean;
  /** 지난번에 적어 둔 기계 세팅 — 사람이 적은 글이라 화면에만 */
  machineSetting?: string | null;
  /** 처음 하는 종목이면 세팅을 같이 보자고 한다 */
  firstTime?: boolean;
  seconds: number;
  /** 들은 말 기록 · 순번 — 자리 잡으라는 끝말을 돌려 쓴다(TRANSITION_SETTLE · freshPick) */
  fresh?: FreshLines | null;
  at?: number;
}): string[] {
  const time = restSpoken(input.seconds);
  const lines: string[] = [];
  const next: ByStyle<string> = {
    tough: `다음 종목, ${input.nextName}!`,
    energetic: `다음 종목은, ${input.nextName}!`,
    gentle: `다음 종목은, ${input.nextName}.`,
    fun: `다음 손님, ${input.nextName}!`,
  };
  lines.push(input.named === false ? NEXT_MOVE_LINE[style] + screenOnly(` ${input.nextName}`) : next[style]);
  if (input.machineSetting) {
    const saved: ByStyle<string> = {
      tough: '세팅은 화면에 있어.',
      energetic: '세팅은 화면에 띄워 뒀어요!',
      gentle: '세팅은 화면에 적어 두었습니다.',
      fun: '세팅은 화면에! 제가 다 외워 뒀어요.',
    };
    lines.push(saved[style] + screenOnly(` (${input.machineSetting})`));
  } else if (input.firstTime) {
    const first: ByStyle<string> = {
      tough: '처음 하는 기구다. 가서 세팅부터 본다.',
      energetic: '처음 하는 기구예요! 가서 세팅부터 같이 봐요!',
      gentle: '처음 하시는 기구라, 가서 세팅부터 같이 보겠습니다.',
      fun: '처음 만나는 기구예요. 가서 인사하고 세팅부터 봐요.',
    };
    lines.push(first[style]);
  }
  const go: ByStyle<string> = {
    tough: `${time} 준다.`,
    energetic: `${time} 줄게요!`,
    gentle: `${time} 드리겠습니다.`,
    fun: `${time} 드릴게요.`,
  };
  lines.push(`${go[style]} ${freshPick(`settle:${style}`, TRANSITION_SETTLE[style], input.fresh, input.at ?? 0)}`);
  return lines;
}

/**
 * 종목을 옮길 때 끝말 — 다음 자리로 가서 자리 잡으라는 말. PT 한 번에 종목이 대여섯 번 바뀌어 한 줄이면 같은 말을 대여섯 번
 * 듣는다. 들은 말 기록으로 돌려 쓴다. 앞에 붙는 "1분 15초 드리겠습니다."(숫자)는 그대로다.
 */
export const TRANSITION_SETTLE: ByStyle<readonly string[]> = {
  tough: ['물 마시고 자리 잡아.', '숨 고르고 다음 자리로 가.', '물 한 모금 하고 자리 잡아.', '천천히 걸어가서 자리 잡아.', '가서 자리부터 맞춰.', '어깨 풀면서 자리 잡아.'],
  energetic: ['물 한 모금 하고 자리 잡아요!', '숨 고르고 다음 자리로 가 봐요!', '천천히 걸어가서 자리 잡아요!', '가서 자리부터 맞춰 봐요!', '어깨 풀면서 자리 잡아요!', '물 마시고 다음 종목 준비해요!'],
  gentle: [
    '물 한 모금 하시고 자리 잡으세요.', '숨 고르시면서 천천히 다음 자리로 가세요.', '천천히 걸어가셔서 자리 잡으세요.',
    '가셔서 자리부터 편하게 맞추세요.', '어깨를 가볍게 푸시면서 자리 잡으세요.', '물 드시고 다음 종목을 준비하세요.',
  ],
  fun: [
    '물 마시고, 기구 뺏기기 전에 자리 잡아요.', '숨 고르면서 다음 자리로 산책 가요.', '물 한 모금! 다음 기구가 기다리고 있어요.',
    '천천히 걸어가요. 뛰면 반칙이에요.', '어깨 한 번 털고, 다음 자리로 가요.', '가서 자리부터 맞춰요. 좋은 자리로요.',
  ],
};

/**
 * 이름 없이 다음 운동으로 넘어가는 말 — 서킷의 "다음 동작"과 같은 말이라 소리 조각이 이미 있다(circuit.ts NEXT_HEAD).
 * 이름을 소리로 부를 수 없는 운동(직접 만든 운동)에서 "다음 종목은, (이름)" 대신 쓴다. 이름은 화면에 붙는다.
 */
export const NEXT_MOVE_LINE: ByStyle<string> = {
  tough: '다음 동작.',
  energetic: '다음 동작이에요!',
  gentle: '다음 동작입니다.',
  fun: '다음 타자 나와요!',
};

/* ── 시간 관리 ─────────────────────────────────── */

export interface PaceLift {
  name: string;
  /** 고립 종목인가 — 줄일 때 먼저 줄인다 */
  isolation: boolean;
  /** 아직 안 한 세트 수 */
  remainingSets: number;
  /** 세트 하나에 드는 시간(수행 + 휴식, 초) */
  secondsPerSet: number;
  /** 이 아래로는 줄이지 않는다. 지금 하고 있는 종목은 남은 세트 그대로 둔다 */
  minSets?: number;
}

export interface PaceCheck {
  /** 이대로 가면 정한 시간보다 몇 초 넘는가 (음수면 여유) */
  overSeconds: number;
  /** 종목별로 뺄 세트 수 — 줄일 게 없으면 빈 배열 */
  trims: { index: number; removeSets: number }[];
}

/** 이만큼은 넘어도 그냥 간다. 1~2분 때문에 세트를 빼면 오히려 손해다. */
export const PACE_TOLERANCE_SECONDS = 4 * 60;

/**
 * 정한 시간 안에 끝나는가. 아니면 무엇을 줄이나.
 *
 * 뒤 종목부터, 고립 종목부터 한 세트씩 뺀다. 남은 종목은 지우지 않는다 —
 * 고립은 1세트, 복합은 2세트까지는 남긴다. 트레이너도 시간이 밀리면
 * 뒤를 줄이지 종목을 통째로 날리지는 않는다.
 */
export function paceCheck(input: {
  elapsedSeconds: number;
  plannedSeconds: number;
  lifts: readonly PaceLift[];
}): PaceCheck {
  const remaining = input.lifts.reduce((sum, lift) => sum + lift.remainingSets * lift.secondsPerSet, 0);
  const overSeconds = Math.round(input.elapsedSeconds + remaining - input.plannedSeconds);
  if (overSeconds <= PACE_TOLERANCE_SECONDS) return { overSeconds, trims: [] };

  const left = input.lifts.map((lift) => lift.remainingSets);
  const floor = (lift: PaceLift) => lift.minSets ?? (lift.isolation ? 1 : 2);
  let toCut = overSeconds;
  for (const isolationPass of [true, false]) {
    for (let i = input.lifts.length - 1; i >= 0 && toCut > 0; i -= 1) {
      const lift = input.lifts[i]!;
      if (lift.isolation !== isolationPass) continue;
      while (toCut > 0 && left[i]! > floor(lift)) {
        left[i]! -= 1;
        toCut -= lift.secondsPerSet;
      }
    }
  }
  const trims = input.lifts
    .map((lift, index) => ({ index, removeSets: lift.remainingSets - left[index]! }))
    .filter((trim) => trim.removeSets > 0);
  return { overSeconds, trims };
}

/** 줄였을 때 하는 말. */
export function trimLine(style: CoachStyle, trimmed: readonly { name: string; sets: number; spoken?: boolean }[]): string {
  // 이름을 소리로 못 부르는 운동(spoken: false — 직접 만든 운동)은 "이름, N세트"를 통째로 화면에만 — 이름 없이 "2세트"만 들리면 무슨 말인지 모른다
  const what = trimmed.map((item) => (item.spoken === false ? screenOnly(`${item.name}, ${item.sets}세트`) : `${item.name}, ${item.sets}세트`)).join('. ');
  const lines: ByStyle<string> = {
    tough: `시간이 좀 밀렸다. ${what}. 줄이고 그만큼 집중한다.`,
    energetic: `시간이 조금 밀렸어요! ${what}. 대신 집중해서 가요!`,
    gentle: `시간이 조금 밀렸습니다. ${what}. 이만큼만 하겠습니다.`,
    fun: `시간이 좀 밀렸어요. ${what}. 짧고 굵게 갑니다.`,
  };
  return lines[style];
}

/** 중간 점검. 이미 한 말은 다시 하지 않도록 열쇠를 같이 돌려준다. */
export function timeCheck(style: CoachStyle, input: {
  elapsedSeconds: number;
  plannedSeconds: number;
  said: readonly string[];
}): { key: string; line: string } | null {
  const elapsedMin = Math.floor(input.elapsedSeconds / 60);
  const leftMin = Math.round((input.plannedSeconds - input.elapsedSeconds) / 60);
  if (!input.said.includes('half') && input.elapsedSeconds >= input.plannedSeconds / 2) {
    const half: ByStyle<string> = {
      tough: `${elapsedMin}분 지났다. 절반 왔어. 여기서부터 차이가 난다!`,
      energetic: `${elapsedMin}분 지났어요! 벌써 절반이에요!`,
      gentle: `${elapsedMin}분 지났습니다. 절반 오셨습니다.`,
      fun: `${elapsedMin}분 지났어요. 절반! 이제 내리막이에요.`,
    };
    return { key: 'half', line: half[style] };
  }
  if (!input.said.includes('last10') && leftMin <= 10 && leftMin > 2 && input.said.includes('half')) {
    const last: ByStyle<string> = {
      tough: `${leftMin}분 남았다. 다 쏟고 간다!`,
      energetic: `${leftMin}분 남았어요! 조금만 더 힘내요!`,
      gentle: `${leftMin}분 남았습니다. 조금만 더 힘내시죠.`,
      fun: `${leftMin}분 남았어요. 광고 한 편 보는 시간이에요.`,
    };
    return { key: 'last10', line: last[style] };
  }
  return null;
}

/* ── 몸 풀기 (운동 시작) ───────────────────────── */

/*
 * 종목마다 워밍업 세트를 네 개씩 밟는 대신, 시작에 5분 몸을 푼다.
 *
 * **움직이는 스트레칭(동적)이다.** 30초씩 가만히 늘리는 스트레칭은 근육을
 * 잠깐 느슨하게 만들어 첫 세트 힘이 빠진다 — 그건 끝나고 하는 것이다.
 * 시작에는 관절을 끝까지 움직여 체온을 올리고, 오늘 쓸 부위를 깨운다.
 * 그 뒤 종목 워밍업은 오늘 처음 하는 복합 동작에만 두세 세트.
 */
export interface MobilityStep extends CooldownStep {
  /** 이 기구가 있어야 하는 동작 (헬스장 기구 id). 하나라도 있으면 된다 */
  needs?: readonly string[];
  /** 바닥(매트)에서 하는 동작 */
  floor?: boolean;
  /** 이 동작을 못 할 때만 쓰는 대신 동작 (매트가 없을 때 서서 하는 것) */
  insteadOf?: string;
}

/*
 * 시작 — 체온부터. 헬스장 한가운데서 제자리 걷기는 어색하다. 유산소 기구가
 * 있으면 그걸로 2분, 없으면 바로 관절 동작으로 들어간다.
 */
const OPENERS: readonly MobilityStep[] = [
  { id: 'treadmill-walk', name: '러닝머신 빠르게 걷기', seconds: 120, cue: '경사를 3에서 5에 맞추고, 숨이 살짝 찰 정도로 걸으세요', muscles: [], needs: ['treadmill'] },
  { id: 'bike-easy', name: '실내 자전거', seconds: 120, cue: '가볍게 밟다가 마지막 30초만 조금 빠르게', muscles: [], needs: ['stationary-bike'] },
  { id: 'row-easy', name: '로잉머신', seconds: 120, cue: '다리로 밀고 팔은 마지막에. 가볍게, 숨이 살짝 찰 정도로', muscles: [], needs: ['rowing-machine'] },
  { id: 'stairs-easy', name: '천국의 계단', seconds: 90, cue: '제일 느린 속도로. 손잡이에 기대지 말고', muscles: [], needs: ['stair-climber'] },
];

/** 폼롤러 — 있으면 오늘 제일 많이 쓸 부위 한두 곳만. 오래 굴리는 건 끝나고. */
const ROLLS: readonly MobilityStep[] = [
  { id: 'roll-upper-back', name: '폼롤러 등 위쪽', seconds: 40, cue: '날개뼈 아래에 롤러를 두고 엉덩이를 들어 위아래로 천천히', muscles: ['back', 'traps', 'rearDelt'], needs: ['foam-roller'], floor: true },
  { id: 'roll-lats', name: '폼롤러 옆구리', seconds: 40, cue: '옆으로 누워 겨드랑이 아래를 굴리세요. 아픈 곳에서 잠깐 멈추고', muscles: ['back'], sides: true, needs: ['foam-roller'], floor: true },
  { id: 'roll-quads', name: '폼롤러 앞허벅지', seconds: 40, cue: '엎드려 허벅지 앞을 무릎 위부터 골반까지 굴리세요', muscles: ['quads'], needs: ['foam-roller'], floor: true },
  { id: 'roll-glutes', name: '폼롤러 엉덩이', seconds: 40, cue: '롤러에 앉아 한쪽 발목을 반대 무릎에 올리고 굴리세요', muscles: ['glutes'], sides: true, needs: ['foam-roller'], floor: true },
  { id: 'roll-hams-calves', name: '폼롤러 뒤허벅지 · 종아리', seconds: 40, cue: '앉아서 다리 뒤쪽을 종아리부터 허벅지까지 굴리세요', muscles: ['hamstrings', 'calves'], needs: ['foam-roller'], floor: true },
  { id: 'roll-chest', name: '폼롤러 가슴 · 어깨 앞', seconds: 30, cue: '엎드려 롤러를 가슴 옆에 대고 팔을 벌린 채 좌우로 굴리세요', muscles: ['chest', 'frontDelt'], sides: true, needs: ['foam-roller'], floor: true },
];

/** 움직이는 스트레칭. 바닥 동작은 매트가 없으면 서서 하는 동작으로 바꾼다. */
const MOVES: readonly MobilityStep[] = [
  { id: 'arm-circle', name: '팔 크게 돌리기', seconds: 30, cue: '팔을 쭉 펴고 앞으로 열 번, 뒤로 열 번 크게 돌리세요', muscles: ['frontDelt', 'sideDelt', 'chest'] },
  { id: 'band-pull-apart', name: '밴드 벌리기', seconds: 30, cue: '밴드를 어깨너비로 잡고 가슴 앞에서 양옆으로 벌리세요. 날개뼈를 모으면서', muscles: ['rearDelt', 'traps', 'back'], needs: ['resistance-bands'] },
  { id: 'wy-raise', name: 'W-Y 올리기', seconds: 30, cue: '팔을 W 모양으로 당겼다가 Y 모양으로 머리 위까지 뻗으세요. 날개뼈를 모으면서', muscles: ['rearDelt', 'traps', 'back'] },
  { id: 'thoracic', name: '등 회전', seconds: 40, cue: '네발 자세에서 한 손을 머리에 대고 팔꿈치를 천장 쪽으로 돌려 여세요', sides: true, muscles: ['back', 'chest'], floor: true },
  { id: 'standing-rotation', name: '서서 몸통 돌리기', seconds: 30, insteadOf: 'thoracic', cue: '무릎을 살짝 굽히고 팔을 가슴 앞에 모아 좌우로 천천히 돌리세요. 골반은 앞을 보게', muscles: ['back', 'chest', 'abs'] },
  { id: 'cat-cow', name: '고양이 · 소 자세', seconds: 30, cue: '네발 자세에서 등을 둥글게 말았다가 천천히 내리세요. 숨과 같이', muscles: ['back', 'abs'], floor: true },
  { id: 'pushup-dog', name: '푸시업 · 다운독', seconds: 30, cue: '푸시업 자세에서 엉덩이를 높이 들었다가 다시 내려오세요', muscles: ['chest', 'triceps', 'frontDelt'], floor: true },
  { id: 'wall-pushup', name: '벽 푸시업', seconds: 30, insteadOf: 'pushup-dog', cue: '벽에 손을 짚고 가슴이 닿을 듯 천천히 열 번', muscles: ['chest', 'triceps', 'frontDelt'] },
  { id: 'wrist-elbow', name: '손목 · 팔꿈치 돌리기', seconds: 20, cue: '주먹을 쥐고 손목을 돌리고, 팔꿈치를 굽혔다 폈다 하세요', muscles: ['biceps', 'triceps', 'forearms'] },
  { id: 'bw-squat', name: '맨몸 스쿼트', seconds: 40, cue: '천천히 앉았다 일어나세요. 바닥에서 무릎을 바깥으로 밀면서', muscles: ['quads', 'glutes'] },
  { id: 'worlds-greatest', name: '런지 + 몸통 돌리기', seconds: 40, cue: '크게 런지로 앉아 앞발 쪽 팔을 하늘로 뻗으며 몸통을 여세요', sides: true, muscles: ['glutes', 'hamstrings', 'quads', 'back'] },
  { id: 'leg-swing', name: '다리 앞뒤 흔들기', seconds: 30, cue: '기둥을 잡고 다리를 앞뒤로 크게 흔드세요. 허리는 세운 채', sides: true, muscles: ['hamstrings', 'glutes'] },
  { id: 'glute-bridge', name: '힙 브릿지', seconds: 30, cue: '누워서 무릎을 세우고 엉덩이를 들어 1초 조이고 내리세요', muscles: ['glutes', 'hamstrings'], floor: true },
  { id: 'hip-hinge', name: '맨몸 힙 힌지', seconds: 30, insteadOf: 'glute-bridge', cue: '손을 골반에 두고 엉덩이를 뒤로 빼며 숙였다 일어나세요. 등은 곧게', muscles: ['glutes', 'hamstrings'] },
  { id: 'ankle-rock', name: '발목 앞뒤로 밀기', seconds: 20, cue: '벽 앞에서 무릎을 벽 쪽으로 밀었다 빼세요', sides: true, muscles: ['calves'] },
  { id: 'dead-bug', name: '데드버그', seconds: 30, cue: '누워서 팔다리를 들고, 반대쪽 팔과 다리를 천천히 뻗으세요. 허리는 바닥에', muscles: ['abs'], floor: true },
  { id: 'standing-knee', name: '서서 무릎 · 팔꿈치 닿기', seconds: 30, insteadOf: 'dead-bug', cue: '무릎을 들어 반대 팔꿈치에 닿게, 배에 힘을 주고 천천히', muscles: ['abs'] },
];

/** 몸 풀기 동작 전부 — 코치 목소리 조각을 만들 때 이름 · 설명을 모은다. */
export const MOBILITY_STEPS: readonly MobilityStep[] = [...OPENERS, ...ROLLS, ...MOVES];

/** 몸 풀기에 쓰는 시간. */
export const MOBILITY_SECONDS = 5 * 60;

/** 시간이 없는 날(25분 밑)의 몸 풀기 — 20분 중 5분을 몸 풀기에 쓰면 운동이 반으로 준다. */
export const SHORT_MOBILITY_SECONDS = 2 * 60;

export interface MobilityOptions {
  /** 이 헬스장에 있는 기구 id. 없으면 맨몸 · 서서 하는 동작만 */
  equipment?: readonly string[];
  budgetSeconds?: number;
}

/**
 * 오늘 쓸 부위와 이 헬스장 기구로 5분을 짠다.
 *
 * 순서: 유산소 기구 2분(있으면) → 폼롤러로 제일 많이 쓸 부위 한두 곳(있으면)
 * → 움직이는 스트레칭으로 남은 시간. 매트 공간이 없으면 바닥 동작은 빼고
 * 서서 하는 동작으로 대신한다.
 */
export function mobilityFor(
  muscles: readonly MuscleGroup[],
  options: MobilityOptions | number = {},
): MobilityStep[] {
  const opts: MobilityOptions = typeof options === 'number' ? { budgetSeconds: options } : options;
  const budget = opts.budgetSeconds ?? MOBILITY_SECONDS;
  const have = new Set(opts.equipment ?? []);
  const possible = (step: MobilityStep) =>
    (!step.needs || step.needs.some((id) => have.has(id))) && (!step.floor || have.has('floor'));
  // 대신 동작은 원래 동작을 못 할 때만 — 둘 다 넣으면 같은 걸 두 번 한다
  const usable = (step: MobilityStep): boolean => {
    if (!possible(step)) return false;
    const original = step.insteadOf ? MOVES.find((move) => move.id === step.insteadOf) : undefined;
    return !original || !possible(original);
  };

  const steps: MobilityStep[] = [];
  let used = 0;
  const add = (step: MobilityStep | undefined, cap = budget) => {
    if (!step || steps.includes(step) || !usable(step) || used + step.seconds > cap) return false;
    steps.push(step);
    used += step.seconds;
    return true;
  };

  add(OPENERS.find(usable));
  // 폼롤러는 두 곳까지, 1분 20초를 넘기지 않는다
  let rolls = 0;
  for (const muscle of muscles) {
    if (rolls >= 2) break;
    if (add(ROLLS.find((roll) => roll.muscles.includes(muscle) && !steps.includes(roll)), used + 80)) rolls += 1;
  }
  for (const muscle of muscles) add(MOVES.find((move) => move.muscles.includes(muscle) && usable(move) && !steps.includes(move)));
  for (const muscle of muscles) for (const move of MOVES) if (move.muscles.includes(muscle)) add(move);
  // 기구가 없어 3분도 안 되면 몸 전체 동작으로 채운다
  for (const move of MOVES) if (used < 180) add(move);
  return steps;
}

/** 몸 풀기 전체 길이(분) — 화면과 첫마디가 같은 숫자를 말하게. */
export function mobilityMinutes(steps: readonly MobilityStep[]): number {
  return Math.max(1, Math.round(steps.reduce((sum, step) => sum + step.seconds, 0) / 60));
}

export function mobilityLine(style: CoachStyle, step: MobilityStep, index: number, total: number, minutes = 5): string {
  void total;
  const head: ByStyle<string> = {
    tough: `몸부터 푼다. ${minutes}분! `,
    energetic: `몸부터 풀어요! ${minutes}분! `,
    gentle: `몸부터 풀겠습니다. ${minutes}분입니다. `,
    fun: `몸부터 풀어요. ${minutes}분! 기지개 켜는 시간이에요. `,
  };
  // "120초"가 아니라 "2분" — 트레이너가 말하는 대로
  const time = restSpoken(step.seconds);
  const sides: ByStyle<string> = { tough: ' 반쯤 지나면 반대쪽.', energetic: ' 반쯤 지나면 반대쪽이요!', gentle: ' 반쯤 지나면 반대쪽입니다.', fun: ' 반쯤 지나면 반대쪽이요.' };
  return `${index === 0 ? head[style] : ''}${step.name}, ${time}. ${step.cue}.${step.sides ? sides[style] : ''}`;
}

export function mobilityDoneLine(style: CoachStyle): string {
  const lines: ByStyle<string> = {
    tough: '몸 다 풀렸다. 이제 간다!',
    energetic: '몸 다 풀렸어요! 이제 운동 시작해요!',
    gentle: '몸 다 풀렸습니다. 이제 운동 시작하겠습니다.',
    fun: '몸 다 풀렸어요. 이제 본격적으로 땀 흘려 봐요.',
  };
  return lines[style];
}

/* ── 마무리 스트레칭 ───────────────────────────── */

export interface CooldownStep {
  id: string;
  name: string;
  seconds: number;
  cue: string;
  /** 한쪽씩 하는 스트레칭이면 반쯤에서 바꾸라고 말한다 */
  sides?: boolean;
  muscles: readonly MuscleGroup[];
}

const STRETCHES: readonly CooldownStep[] = [
  { id: 'chest-doorway', name: '가슴 스트레칭', seconds: 40, cue: '팔을 벽이나 기둥에 대고 몸을 반대로 돌리세요', sides: true, muscles: ['chest', 'frontDelt'] },
  { id: 'lat-hang', name: '옆구리 · 등 스트레칭', seconds: 40, cue: '기둥을 잡고 엉덩이를 뒤로 빼며 옆구리를 늘리세요', sides: true, muscles: ['back'] },
  { id: 'cross-arm', name: '어깨 뒤쪽 스트레칭', seconds: 30, cue: '한 팔을 가슴 앞으로 당겨 반대 팔로 누르세요', sides: true, muscles: ['rearDelt', 'sideDelt', 'traps'] },
  { id: 'triceps-overhead', name: '팔 뒤쪽 스트레칭', seconds: 30, cue: '팔꿈치를 머리 뒤로 접고 반대 손으로 지그시 누르세요', sides: true, muscles: ['triceps'] },
  { id: 'biceps-wall', name: '팔 앞쪽 스트레칭', seconds: 30, cue: '손바닥을 벽에 대고 몸을 천천히 반대로 돌리세요', sides: true, muscles: ['biceps', 'forearms'] },
  { id: 'quad-stand', name: '앞허벅지 스트레칭', seconds: 40, cue: '발목을 잡아 뒤꿈치를 엉덩이 쪽으로, 무릎은 아래를 보게 하세요', sides: true, muscles: ['quads'] },
  { id: 'hamstring-reach', name: '뒤허벅지 스트레칭', seconds: 40, cue: '다리를 펴고 등을 편 채 엉덩이부터 숙이세요', sides: true, muscles: ['hamstrings'] },
  { id: 'figure-four', name: '엉덩이 스트레칭', seconds: 40, cue: '누워서 발목을 반대 무릎에 올리고 다리를 당기세요', sides: true, muscles: ['glutes'] },
  { id: 'calf-wall', name: '종아리 스트레칭', seconds: 30, cue: '벽을 밀고 뒤꿈치를 바닥에 붙인 채 몸을 앞으로 기울이세요', sides: true, muscles: ['calves'] },
  { id: 'cobra', name: '복부 스트레칭', seconds: 30, cue: '엎드려 팔로 상체를 천천히 밀어 올리세요', muscles: ['abs'] },
];

const BREATH: CooldownStep = {
  id: 'breath', name: '호흡 정리', seconds: 30,
  cue: '코로 4초 들이쉬고 입으로 6초 내쉬세요', muscles: [],
};

/** 마무리 스트레칭 전부 (호흡 포함). */
export const COOLDOWN_STEPS: readonly CooldownStep[] = [...STRETCHES, BREATH];

/** 마무리 스트레칭에 쓰는 시간. 이보다 길면 안 하고 간다. */
export const COOLDOWN_SECONDS = 4 * 60;

/**
 * 오늘 쓴 부위 위주로 4분.
 *
 * 많이 쓴 부위부터 고르고, 같은 스트레칭은 한 번만. 마지막은 호흡 30초 —
 * 심박을 내리고 끝내야 "다 했다"는 느낌으로 나간다.
 */
export function cooldownFor(
  trained: readonly MuscleGroup[],
  budgetSeconds = COOLDOWN_SECONDS,
): CooldownStep[] {
  const steps: CooldownStep[] = [];
  let used = BREATH.seconds;
  for (const muscle of trained) {
    const stretch = STRETCHES.find((item) => item.muscles.includes(muscle) && !steps.includes(item));
    if (!stretch || used + stretch.seconds > budgetSeconds) continue;
    steps.push(stretch);
    used += stretch.seconds;
  }
  return [...steps, BREATH];
}

export function cooldownLine(style: CoachStyle, step: CooldownStep, index: number, total: number): string {
  void total;
  const head: ByStyle<string> = {
    tough: '수고했어. 마무리 스트레칭 간다. ',
    energetic: '수고했어요! 마무리 스트레칭 해요! ',
    gentle: '고생하셨습니다. 마무리 스트레칭 하겠습니다. ',
    fun: '수고했어요! 마무리 스트레칭, 근육한테 마사지 해 줘요. ',
  };
  const sides: ByStyle<string> = { tough: ' 반쯤 지나면 반대쪽.', energetic: ' 반쯤 지나면 반대쪽으로 바꿔요!', gentle: ' 반쯤 지나면 반대쪽으로 바꾸겠습니다.', fun: ' 반쯤 지나면 반대쪽이요.' };
  return `${index === 0 ? head[style] : ''}${step.name}, ${step.seconds}초. ${step.cue}.${step.sides ? sides[style] : ''}`;
}

export function cooldownSwitchLine(style: CoachStyle): string {
  const lines: ByStyle<string> = { tough: '반대쪽!', energetic: '반대쪽이요!', gentle: '반대쪽으로 바꾸겠습니다.', fun: '반대쪽! 공평하게 해 줘야죠.' };
  return lines[style];
}

/**
 * 스트레칭까지 끝났을 때 — 이 뒤에 오늘 정리(몇 세트 · 늘어난 종목 · 수고했다는 말)가 붙는다.
 * 인사는 그 정리 끝에 한 번만 한다. 여기서도 "수고 많으셨습니다"를 하면 인사를 두 번 듣는다.
 */
export function cooldownDoneLine(style: CoachStyle): string {
  const lines: ByStyle<string> = {
    tough: '오늘 PT 끝이다.',
    energetic: '오늘 PT 끝!',
    gentle: '오늘 PT 끝입니다.',
    fun: '오늘 PT 끝!',
  };
  return lines[style];
}

/* ── 마무리 운동(피니셔) ─────────────────────────── */

/*
 * PT가 이끄는 날, 근력 운동 뒤 마무리 운동 화면에서 코치가 하는 말 — 무엇을 몇 분 하는지 알려 주고,
 * 시계를 누르면 시작 · 절반 · 1분 전 · 10초 전 · 끝을 짚는다. 유산소면 어느 정도 세기로 할지도 한 번.
 */

/** 와드 진행 방식을 말로 — 화면 이름(FORMAT_LABELS_KO)의 영어 줄임말과 숫자는 뺀다 */
const FINISHER_FORMAT_SAID: Readonly<Record<ConditioningFormat, string>> = {
  amrap: '시간 안에 최대한 많이',
  emom: '매 분 정해진 만큼',
  forTime: '빨리 끝내기',
  intervals: '하고 쉬기 반복',
  circuit: '쉬지 않고 돌기',
};

/** 유산소 세기를 말로 */
const FINISHER_ZONE_SAID: Readonly<Record<CardioZone, string>> = {
  easy: '아주 편하게',
  steady: '대화되는 정도로',
  hard: '말이 짧아지는 정도로',
  interval: '1분 세게, 1분 천천히',
};

export interface FinisherTalk {
  kind: 'wod' | 'cardio';
  minutes: number;
  /** 와드 진행 방식 */
  format?: ConditioningFormat;
  /** 유산소 종목 이름(cardio.ts) — 괄호 속 설명은 읽지 않는다 */
  name?: string;
  zone?: CardioZone;
}

/** 마무리 운동 화면이 뜰 때 — 이름(진행 방식 · 유산소 종목), 몇 분, 어떻게. 시계를 눌러 시작한다는 것까지 */
export function finisherIntroLine(style: CoachStyle, talk: FinisherTalk): string {
  const minutes = Math.max(1, Math.round(talk.minutes));
  if (talk.kind === 'cardio') {
    const name = (talk.name ?? '유산소').replace(/\s*\([^)]*\)/g, '').trim();
    const how = FINISHER_ZONE_SAID[talk.zone ?? 'steady'];
    const lines: ByStyle<string> = {
      tough: `마무리 유산소다. ${name} ${minutes}분, ${how}. 준비되면 시계 눌러.`,
      energetic: `마지막으로 유산소예요! ${name} ${minutes}분, ${how}. 준비되면 시계 시작을 눌러 주세요.`,
      gentle: `마무리 유산소입니다. ${name} ${minutes}분, ${how}. 준비되시면 시계 시작을 눌러 주세요.`,
      fun: `마지막 코스는 유산소예요! ${name} ${minutes}분, ${how}. 준비되면 시계 시작 눌러 주세요.`,
    };
    return lines[style];
  }
  const how = FINISHER_FORMAT_SAID[talk.format ?? 'circuit'];
  const lines: ByStyle<string> = {
    tough: `마무리 운동이다. ${how}, ${minutes}분. 준비되면 시계 눌러.`,
    energetic: `마지막으로 마무리 운동이에요! ${how}, ${minutes}분 동안 해요. 준비되면 시계 시작을 눌러 주세요.`,
    gentle: `마무리 운동입니다. ${how}, ${minutes}분 동안 하겠습니다. 준비되시면 시계 시작을 눌러 주세요.`,
    fun: `보너스 판이 열렸어요! ${how}, ${minutes}분 동안 해요. 준비되면 시계 시작 눌러 주세요.`,
  };
  return lines[style];
}

export type FinisherMoment = 'start' | 'zone' | 'half' | 'oneMinute' | 'last10' | 'done';

const FINISHER_CUES: Readonly<Record<Exclude<FinisherMoment, 'zone'>, ByStyle<string>>> = {
  start: {
    tough: '가자, 시작!',
    energetic: '시작해요! 화이팅!',
    gentle: '시작하겠습니다. 처음에는 편하게 들어가세요.',
    fun: '출발! 마지막 판 즐겨 봐요.',
  },
  half: {
    tough: '절반 왔다. 속도 유지해.',
    energetic: '절반 왔어요! 이대로만 가요!',
    gentle: '절반 지났습니다. 지금 속도 그대로 가세요.',
    fun: '반 왔어요. 남은 반은 기분상 더 짧아요.',
  },
  oneMinute: {
    tough: '1분 남았다. 다 쏟아.',
    energetic: '1분 남았어요! 조금만 더!',
    gentle: '1분 남았습니다. 끝까지 차분하게 가세요.',
    fun: '1분 남았어요. 광고 한 편 길이예요.',
  },
  last10: {
    tough: '10초! 끝까지!',
    energetic: '마지막 10초! 끝까지 가요!',
    gentle: '마지막 10초입니다.',
    fun: '10초! 진짜 끝이 보여요.',
  },
  done: {
    tough: '끝! 잘 버텼다. 숨 고르고 기록 눌러.',
    energetic: '끝! 정말 잘했어요! 숨 고르고 기록 눌러 주세요.',
    gentle: '끝났습니다. 숨을 고르고 기록을 남겨 주세요.',
    fun: '끝! 살아남으셨어요. 숨 고르고 기록 눌러 주세요.',
  },
};

/** 유산소 마무리의 세기 한마디 — 시작하고 조금 뒤에 */
const FINISHER_ZONE_CUES: Readonly<Record<CardioZone, ByStyle<string>>> = {
  easy: {
    tough: '숨 안 차게, 편하게 가.',
    energetic: '숨 안 차게 편하게요!',
    gentle: '숨이 차지 않게 편하게 하세요.',
    fun: '노래 한 소절 부를 수 있을 만큼 편하게요.',
  },
  steady: {
    tough: '숨이 살짝 찰 정도로. 말은 할 수 있게.',
    energetic: '숨이 살짝 찰 정도로요! 말은 할 수 있게요.',
    gentle: '숨이 살짝 찰 정도로 하세요. 말은 할 수 있을 만큼입니다.',
    fun: '숨이 살짝 찰 정도로요. 수다는 떨 수 있게요.',
  },
  hard: {
    tough: '말이 짧아질 만큼 세게.',
    energetic: '말이 짧아질 만큼 세게 가요!',
    gentle: '말이 짧아질 정도로 조금 세게 하세요.',
    fun: '말이 단어로만 나올 만큼요. 문장은 사치예요.',
  },
  interval: {
    tough: '1분 세게, 1분 천천히. 번갈아 가.',
    energetic: '1분은 세게, 1분은 천천히! 번갈아 가요!',
    gentle: '1분은 세게, 1분은 천천히 번갈아 하세요.',
    fun: '1분은 세게, 1분은 천천히! 롤러코스터처럼 번갈아 가요.',
  },
};

/** 시계가 도는 동안의 한마디. zone은 유산소 세기(없으면 대화되는 정도) */
export function finisherCueLine(style: CoachStyle, moment: FinisherMoment, zone: CardioZone = 'steady'): string {
  if (moment === 'zone') return FINISHER_ZONE_CUES[zone][style];
  return FINISHER_CUES[moment][style];
}

/**
 * 언제 무엇을 말할지 — 시계를 누른 때부터 지난 초. 짧은 마무리에서는 말이 겹치지 않게 뺀다:
 * 1분 전은 3분 넘을 때만(2분짜리면 절반과 같은 때다), 세기 한마디는 유산소이고 2분 넘을 때만(20초쯤).
 * 빨리 끝내기(기록이 지난 시간)도 정해진 시간을 끝으로 보고 같은 때에 말한다.
 */
export function finisherCueTimes(minutes: number, kind: 'wod' | 'cardio'): { at: number; moment: FinisherMoment }[] {
  const total = Math.max(1, Math.round(minutes * 60));
  const out: { at: number; moment: FinisherMoment }[] = [{ at: 0, moment: 'start' }];
  if (kind === 'cardio' && total >= 120) out.push({ at: 20, moment: 'zone' });
  if (total >= 60) out.push({ at: Math.round(total / 2), moment: 'half' });
  if (total >= 180) out.push({ at: total - 60, moment: 'oneMinute' });
  if (total >= 30) out.push({ at: total - 10, moment: 'last10' });
  out.push({ at: total, moment: 'done' });
  return out;
}

/** 말에 쓰는 진행 방식 · 세기 이름 전부 — 목소리 조각 목록(speechCorpus)이 돌려 본다 */
export const FINISHER_FORMATS = Object.keys(FINISHER_FORMAT_SAID) as ConditioningFormat[];
export const FINISHER_ZONES = Object.keys(FINISHER_ZONE_SAID) as CardioZone[];

