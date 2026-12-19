/*
 * 오늘 화면 — 시작 버튼 위에 두는 고를 카드는 한 장만.
 *
 * 오늘 화면은 할 일(오늘 운동)이 먼저다. 그런데 알림 · 질문 카드가 저마다 "오늘 화면 위에" 자리를 잡아, 많은 날에는
 * 새 과정 카드 · 쉬다 온 날 질문 · 지난번 통증 질문 · 이번 주 따라잡기 · 가볍게 하는 주 안내 · 없는 기구 알림이 한꺼번에
 * 쌓여 오늘 운동과 시작 버튼이 화면 밖으로 밀렸다. 그래서 규칙 하나:
 *
 *   시작 버튼 위에는 고를 카드를 한 장만 둔다. 차례는 아래 표(TODAY_CARD_ORDER) — 안전하게 운동하는 데 필요한 것
 *   (지난번 통증 · 쉬다 온 날의 무게)과 오늘 할 운동을 바꾸는 것이 먼저, 알려 주기만 하는 것이 뒤다.
 *   나머지는 기다린다:
 *     · 답하면 사라지는 카드(질문 · 확인)는 앞 카드를 처리하면 그 자리에 다음 카드가 뜬다(같은 날에도).
 *     · 알려 주기만 하는 카드(이번 주 안내 · 아픈 곳 때문에 바꾼 것 · 돌아오는 중 · 없는 기구)는 오늘 "자세히 보기" 안에 둔다.
 *     · 돌아보기 줄은 기록 탭 맨 위 카드에도 있다.
 *
 * 운동을 멈추라는 알림(medical — 의학적으로 멈출 일)은 고를 카드가 아니다. 이 규칙과 상관없이 늘 맨 위에 둔다.
 * 운동 뒤의 이야기(리그 한 줄 · 리그 권하기 · 바꾼 휴식 · 다음 도전)는 끝 카드에, 리그 월요일 결과 · 약속 시각 정하기 ·
 * 멈춘 종목은 기록 탭에 있다 — 운동 전 오늘 화면에는 오지 않는다.
 *
 * 이 파일은 고르기만 한다 — 어떤 카드가 오늘 있는지는 앱이 보고, 그리는 것도 앱이 한다.
 */

/** 시작 버튼 위에 올 수 있는 고를 카드 */
export type TodayCardKind =
  /** 지난번 통증을 오늘 묻는다 — 답에 따라 오늘 종목이 바뀐다 */
  | 'painAsk'
  /** 오래 쉬다 온 날 — 왜 쉬었는지 묻고 오늘 무게를 내린다 */
  | 'comebackAsk'
  /** 이번 주가 밀렸다 — 남은 날에 할 수 있는 만큼으로(오늘 할 날이 바뀐다) */
  | 'catchUp'
  /** 새 과정 시작 카드 — 바뀐 메인 · 보조 종목("확인"으로 닫는다) */
  | 'blockNews'
  /** 아픈 곳 때문에 오늘 종목을 바꿨다는 알림 */
  | 'painChange'
  /** 이번 주 안내(가볍게 하는 주 등) */
  | 'planNote'
  /** 쉬다 돌아와 무게를 낮춰 가는 중(몇 주차) */
  | 'comebackOn'
  /** 이 헬스장(집)에 없는 기구라 바꾼 · 건너뛴 종목 */
  | 'equipment'
  /** 올해 · 지난달 돌아보기가 나왔다(쉬는 날에만 오늘 화면에 온다) */
  | 'recap';

/** 차례 — 앞에 있는 것이 시작 버튼 위 한 자리를 먼저 갖는다 */
export const TODAY_CARD_ORDER: readonly TodayCardKind[] = [
  'painAsk', 'comebackAsk', 'catchUp', 'blockNews', 'painChange', 'planNote', 'comebackOn', 'equipment', 'recap',
];

/** 자리를 못 받으면 오늘 "자세히 보기" 안으로 가는 카드(알려 주기만 하는 것) — 나머지는 앞 카드를 처리할 때까지 기다린다 */
export const TODAY_CARD_TO_DETAIL: readonly TodayCardKind[] = ['painChange', 'planNote', 'comebackOn', 'equipment'];

export interface TodayCardPick {
  /** 시작 버튼 위에 둘 한 장 — 없으면 null */
  above: TodayCardKind | null;
  /** 오늘 "자세히 보기" 안에 둘 것(차례대로) */
  detail: TodayCardKind[];
  /** 앞 카드를 처리하면 나올 것(차례대로) — 오늘은 안 그린다 */
  waiting: TodayCardKind[];
}

/** 오늘 있는 카드들 중 시작 버튼 위에 둘 한 장과, 자세히 안에 둘 것 · 기다릴 것. 모르는 이름은 버린다. */
export function pickTodayCard(available: Iterable<TodayCardKind>): TodayCardPick {
  const have = new Set(available);
  const ordered = TODAY_CARD_ORDER.filter((kind) => have.has(kind));
  const [above = null, ...rest] = ordered;
  return {
    above,
    detail: rest.filter((kind) => TODAY_CARD_TO_DETAIL.includes(kind)),
    waiting: rest.filter((kind) => !TODAY_CARD_TO_DETAIL.includes(kind)),
  };
}
