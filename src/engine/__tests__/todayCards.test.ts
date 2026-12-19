import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TODAY_CARD_ORDER, TODAY_CARD_TO_DETAIL, pickTodayCard, type TodayCardKind } from '../todayCards.ts';

describe('오늘 화면 — 시작 버튼 위 고를 카드는 한 장', () => {
  it('아무것도 없으면 빈 자리', () => {
    assert.deepEqual(pickTodayCard([]), { above: null, detail: [], waiting: [] });
  });

  it('하나뿐이면 그것', () => {
    assert.deepEqual(pickTodayCard(['equipment']), { above: 'equipment', detail: [], waiting: [] });
    assert.deepEqual(pickTodayCard(['blockNews']), { above: 'blockNews', detail: [], waiting: [] });
  });

  it('가장 바쁜 날 — 통증 질문이 먼저, 알려 주기만 하는 것은 자세히 안으로, 질문 · 확인 카드는 기다린다', () => {
    const busy: TodayCardKind[] = ['equipment', 'recap', 'blockNews', 'planNote', 'catchUp', 'comebackAsk', 'painAsk', 'painChange', 'comebackOn'];
    const pick = pickTodayCard(busy);
    assert.equal(pick.above, 'painAsk');
    assert.deepEqual(pick.detail, ['painChange', 'planNote', 'comebackOn', 'equipment']);
    assert.deepEqual(pick.waiting, ['comebackAsk', 'catchUp', 'blockNews', 'recap']);
  });

  it('통증 질문에 답하면 같은 날 다음 차례(쉬다 온 날 질문 → 따라잡기 → 새 과정)가 그 자리로', () => {
    let left: TodayCardKind[] = ['painAsk', 'comebackAsk', 'catchUp', 'blockNews', 'equipment'];
    const seen: (TodayCardKind | null)[] = [];
    for (let i = 0; i < 6; i += 1) {
      const pick = pickTodayCard(left);
      seen.push(pick.above);
      left = left.filter((kind) => kind !== pick.above);
    }
    assert.deepEqual(seen, ['painAsk', 'comebackAsk', 'catchUp', 'blockNews', 'equipment', null]);
  });

  it('안전에 필요한 것(통증 · 쉬다 온 날)과 오늘 할 날을 바꾸는 것이 알림보다 먼저', () => {
    const first = (kinds: TodayCardKind[]) => pickTodayCard(kinds).above;
    assert.equal(first(['blockNews', 'comebackAsk']), 'comebackAsk');
    assert.equal(first(['equipment', 'catchUp']), 'catchUp');
    assert.equal(first(['planNote', 'blockNews']), 'blockNews');
    assert.equal(first(['recap', 'equipment']), 'equipment');
  });

  it('표에 모든 카드가 한 번씩 · 자세히로 가는 것은 표 안의 것', () => {
    assert.equal(new Set(TODAY_CARD_ORDER).size, TODAY_CARD_ORDER.length);
    for (const kind of TODAY_CARD_TO_DETAIL) assert.ok(TODAY_CARD_ORDER.includes(kind), kind);
  });

  it('같은 카드가 두 번 들어와도 한 번 · 모르는 이름은 버린다', () => {
    const pick = pickTodayCard(['equipment', 'equipment', 'nope' as TodayCardKind]);
    assert.deepEqual(pick, { above: 'equipment', detail: [], waiting: [] });
  });
});
