/**
 * 다시 부르기.
 *
 * 습관 앱의 알림은 대개 죄책감으로 굴러간다 — "연속 기록이 사라집니다".
 * 공부 앱에서는 그게 통하지만, 여기서 통하면 **아픈 사람이 헬스장에 간다.**
 * 트레이너가 20년 동안 말려 온 그 행동을 알림이 시키는 꼴이다.
 *
 * 그래서 여기는 "무엇을 보낼까"를 정하는 곳이 아니라 **"언제 입을 다물까"**
 * 를 정하는 곳이다. 보내지 않을 이유를 먼저 본다.
 */
import { withParticle } from './korean.ts';

/** 한 주에 몇 번까지 부를 것인가. */
export const MAX_PER_WEEK = 2;

/** 마지막으로 부른 뒤 적어도 이만큼은 둔다. */
export const MIN_GAP_HOURS = 40;

/**
 * 이 점수 이상이면 부르지 않는다. 체크인과 같은 0~10점이다.
 *
 * 숫자를 새로 정하지 않고 **앱이 이미 쓰는 선**을 가져온다(pain.ts).
 *
 *   7점 이상 → 그 관절에 부하가 실리는 동작을 중단하고 전문의를 권한다
 *   3~6점    → 종목을 대체하거나 중량을 낮춘다
 *
 * 3~6점은 부른다. 앱이 세션을 알아서 바꿔 주므로 나와도 되는 상태다.
 * 7점부터는 앱 스스로 "하지 마세요"라고 말하는 상태이고, 그 사람을
 * 헬스장으로 부르는 것은 다치라는 말이다.
 *
 * 두 곳이 갈리면 앱이 한 입으로 두말하게 된다 — 화면에서는 오늘 쉬라고
 * 하면서 알림으로는 나오라고 한다.
 */
export const PAIN_QUIET_SCORE = 7;

/** 주가 끝나기 이만큼 전부터는 "한 번만 더"가 거짓말이 된다. */
export const LAST_CALL_HOURS = 30;

export interface NudgeInput {
  /** 이번 주에 나온 날 수 */
  daysThisWeek: number;
  /** 이번 주에 하기로 한 횟수 */
  target: number;
  /** 이번 주 남은 날 (오늘 포함) */
  daysLeftInWeek: number;
  /** 지금 아픈 곳 중 제일 높은 점수 (0~5) */
  worstPain: number;
  /** 연속으로 지킨 주 */
  streakWeeks: number;
  /** 이번 주에 이미 몇 번 불렀나 */
  sentThisWeek: number;
  /** 마지막으로 부른 뒤 지난 시간 (시간 단위). 한 번도 안 불렀으면 undefined */
  hoursSinceLast?: number;
  /** 오늘 이미 운동했는가 */
  trainedToday: boolean;
}

export type NudgeSkip =
  | 'done'
  | 'trainedToday'
  | 'pain'
  | 'quota'
  | 'tooSoon'
  | 'weekOver';

export interface NudgeDecision {
  send: boolean;
  /** 안 보내는 이유 — 기록해 두면 "왜 안 왔지"를 나중에 설명할 수 있다 */
  skip?: NudgeSkip;
  title?: string;
  body?: string;
}

/**
 * 부를 것인가.
 *
 * 순서가 뜻을 담고 있다. **아프면 다른 어떤 이유보다 먼저 입을 다문다** —
 * 횟수가 남았든, 연속이 걸렸든 상관없다.
 */
export function decideNudge(input: NudgeInput): NudgeDecision {
  if (input.worstPain >= PAIN_QUIET_SCORE) return { send: false, skip: 'pain' };
  if (input.daysThisWeek >= input.target) return { send: false, skip: 'done' };
  if (input.trainedToday) return { send: false, skip: 'trainedToday' };
  if (input.daysLeftInWeek <= 0) return { send: false, skip: 'weekOver' };
  if (input.sentThisWeek >= MAX_PER_WEEK) return { send: false, skip: 'quota' };
  if (input.hoursSinceLast !== undefined && input.hoursSinceLast < MIN_GAP_HOURS) {
    return { send: false, skip: 'tooSoon' };
  }

  const left = input.target - input.daysThisWeek;

  /*
   * 할 수 있는 말만 한다.
   *
   * 남은 날보다 남은 횟수가 많으면 "이번 주도 지킬 수 있습니다"는 거짓말이다.
   * 그때는 약속을 들먹이지 않고 그냥 한 번 나오라고 한다 — 못 지킬 약속을
   * 흔들면 그 주를 통째로 포기한다.
   */
  const reachable = left <= input.daysLeftInWeek;

  if (!reachable) {
    return {
      send: true,
      title: '오늘 한 번 어떠세요',
      body: '이번 주가 빡빡하더라도 한 번 나온 주와 아예 안 나온 주는 다릅니다. ' +
        '15분짜리도 됩니다.',
    };
  }

  if (left === 1) {
    return {
      send: true,
      title: '한 번만 더',
      body: input.streakWeeks > 0
        ? `오늘 나오시면 ${input.streakWeeks + 1}주 연속입니다.`
        : '오늘 나오시면 이번 주 약속을 지킵니다.',
    };
  }

  return {
    send: true,
    title: `이번 주 ${withParticle(String(left) + '번', '이/가')} 남았습니다`,
    body: `${input.daysLeftInWeek}일 안에 ${left}번입니다. 오늘 한 번 빼 두면 주말이 편합니다.`,
  };
}

/**
 * 언제 보낼 것인가 — 그 사람이 여는 시간에.
 *
 * 일괄로 아침 8시에 쏘면 그 시간에 헬스장 가는 사람은 없다. 지금까지
 * **운동을 시작한 시각의 중앙값** 한 시간 전이 그 사람의 시간이다.
 *
 * 기록이 적으면 짐작하지 않고 저녁 6시를 쓴다. 평일 퇴근 뒤가 제일 흔하다.
 */
export const DEFAULT_HOUR = 18;
export const MIN_SAMPLES = 3;
export const LEAD_HOURS = 1;

export function nudgeHour(startHours: readonly number[]): number {
  if (startHours.length < MIN_SAMPLES) return DEFAULT_HOUR;
  const sorted = [...startHours].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)]!;
  const hour = middle - LEAD_HOURS;
  /*
   * 밤중에 깨우지 않는다. 새벽 운동을 하는 사람이라도 다섯 시 전에 울리는
   * 알림은 도움이 아니라 사고다.
   */
  return Math.min(21, Math.max(6, hour));
}

/* ── 월요일 리그 결과 알림 ─────────────────────────── */

/**
 * 주간 리그(league.ts)의 지난주 결과는 월요일 0시 5분(서울)에 나온다. 알림을 이미 켠 리그 참가자에게만, 이 한 줄을 보낸다.
 * 점수 · 순위 · 단계 · 메달은 싣지 않는다 — 잠금 화면은 옆 사람도 본다. 몸통에도 숫자가 없다.
 */
export const LEAGUE_NOTICE_TITLE = '지난주 리그 결과가 나왔습니다';
export const LEAGUE_NOTICE_BODY = '기록 탭에서 볼 수 있습니다.';

export interface LeagueNoticeInput {
  /** 리그에 참여했는가 */
  joined: boolean;
  /**
   * 이번에 예약할 운동 알림이 있는가(decideNudge가 보내기로 한 날이 있다). 한 기기에 다음 알림은 하나뿐이라(push_queue),
   * 운동 알림이 있으면 그것이 먼저다 — 리그 알림은 건너뛴다. 운동 알림으로 앱을 열면 결과 카드도 보인다.
   */
  reminder: boolean;
  /** 아파서 알림을 쉬는 중인가(decideNudge의 skip 'pain') — 그때는 리그 알림도 보내지 않는다 */
  painQuiet: boolean;
  /** 오늘(YYYY-MM-DD, 그 기기 달력) */
  today: string;
  /** 그 사람이 늘 알림을 받는 시각(nudgeHour) */
  hour: number;
}

export type LeagueNoticeDecision =
  | { send: true; date: string; hour: number; title: string; body: string }
  | { send: false; skip: 'notJoined' | 'reminder' | 'pain' };

function nextMonday(today: string): string {
  const time = Date.parse(today + 'T00:00:00Z');
  if (Number.isNaN(time)) return today;
  const weekday = (new Date(time).getUTCDay() + 6) % 7;
  return new Date(time + (7 - weekday) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 리그 결과 알림을 걸 것인가 — 운동 알림을 밀어내지 않는다.
 *
 * 앱은 이번 주 안에서만 운동 알림을 고른다(다음 주가 되면 횟수 · 남은 날이 달라진다). 그래서 이번 주에 부를 날이 남아
 * 있으면 그 알림을 걸고 리그 알림은 건너뛴다. 이번 주에 부를 날이 없을 때만(약속을 이미 지켰거나 남은 날이 없다) 다음
 * 월요일, 그 사람의 늘 받던 시각에 이 한 줄을 건다. 다음 주 운동 알림은 그 주에 앱을 열면 다시 고른다 — 그 전에 미리 걸린
 * 운동 알림은 없으니 밀어낼 것도 없다.
 */
export function leagueNotice(input: LeagueNoticeInput): LeagueNoticeDecision {
  if (!input.joined) return { send: false, skip: 'notJoined' };
  if (input.painQuiet) return { send: false, skip: 'pain' };
  if (input.reminder) return { send: false, skip: 'reminder' };
  return {
    send: true,
    date: nextMonday(input.today),
    hour: Math.min(21, Math.max(6, Math.round(input.hour))),
    title: LEAGUE_NOTICE_TITLE,
    body: LEAGUE_NOTICE_BODY,
  };
}
