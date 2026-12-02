import { addDays } from './volume.ts';
import { blockStatus, type BlockStatus, type TrainingBlock } from './blocks.ts';
import { exerciseById } from './exercises.ts';
import { withParticle } from './korean.ts';
import type { SessionSlot, SessionTemplate } from './session.ts';

/**
 * 운동이 지루하지 않게 — 무엇이 언제 바뀌는지 보이게, 작은 운동은 격주로 번갈아.
 *
 * "다음 주에 또 하체 A면 또 똑같은 운동 아니야? 한두 달 하면 지루하지 않아?" 엔진은 이미 과정(블록)마다 보조 종목을 바꾸고
 * 메인은 둔다. 그런데 바뀌기 전에는 어디에도 안 보여서, 같은 운동을 끝없이 하는 줄 알았다. 그리고 한 과정 안에서는 A 날이
 * 4~6주 내내 똑같았다.
 *
 *   · 메인 · 보조 — 과정 내내 그대로. 무게가 늘었는지 보는 기준이다.
 *   · 고립(레터럴 레이즈 · 푸시다운 · 카프레이즈 …) — 홀수 주는 그 자리 종목, 짝수 주는 번갈아 할 종목(slot.alternate,
 *     onboarding.ts가 고른다). 둘 다 2주에 한 번씩 돌아오니 종목마다 기록으로 무게를 올리는 셈은 그대로다.
 *   · 가볍게 하는 주는 원래 종목 — 무게를 덜어 내는 주에 처음 보는 종목을 주지 않는다. 쌓는 주가 홀수(5주)든 짝수(4 · 6주)든
 *     같은 규칙이다.
 */

/** 과정의 이 주에 번갈아 할 종목을 하는가 — 쌓는 주 중 짝수 주만. */
export function alternateWeek(status: Pick<BlockStatus, 'stage' | 'weekInBlock'>): boolean {
  return status.stage === 'accumulation' && status.weekInBlock % 2 === 0;
}

function withoutAlternate(slot: SessionSlot): SessionSlot {
  const { alternate: _drop, ...rest } = slot;
  return rest;
}

/**
 * 그 주에 할 템플릿 — 번갈아 할 주면 고립 자리를 번갈아 할 종목으로 바꿔 끼운다. 바꾼 자리의 alternate에는 원래 종목이 들어가
 * (서로 자리를 바꾼다) 화면이 어느 주든 "격주로 ○○와 번갈아 합니다"를 같은 식으로 읽는다.
 *
 * allow(원래 종목, 번갈아 할 종목)가 false면 그 자리는 이번 주에도 원래 종목이고 alternate를 지운다 — 뺀 종목 · 그 헬스장에 없는
 * 기구 · 오늘 아픈 관절 · 멈춘 종목 처방으로 바꾼 자리. 사람이 뺀 종목은 어느 주에도 나오지 않는다(원래 종목을 뺐으면 그 자리는
 * 아예 빠진다 — 번갈아 할 종목을 대신 넣지 않는다).
 *
 * 내 루틴의 날(fixed)은 그대로다. 같은 날 같은 종목이 두 번 나오게 되면(그 사이 다른 자리를 바꿨다) 원래 종목으로 둔다.
 */
export function templatesForWeek(
  templates: readonly SessionTemplate[],
  alternate: boolean,
  allow?: (mainId: string, alternateId: string) => boolean,
): SessionTemplate[] {
  return templates.map((template) => {
    if (template.fixed || !template.slots.some((slot) => slot.alternate)) return template;
    const usable = (slot: SessionSlot): boolean => {
      const other = slot.alternate;
      if (!other || slot.role !== 'isolation' || other.exerciseId === slot.exerciseId) return false;
      if (!exerciseById(other.exerciseId) || !other.repRange || !(other.repRange.min > 0)) return false;
      return !allow || allow(slot.exerciseId, other.exerciseId);
    };
    const decided = template.slots.map((slot): SessionSlot => {
      if (!slot.alternate) return slot;
      if (!usable(slot)) return withoutAlternate(slot);
      if (!alternate) return slot;
      return {
        ...slot,
        exerciseId: slot.alternate.exerciseId,
        repRange: slot.alternate.repRange,
        alternate: { exerciseId: slot.exerciseId, repRange: slot.repRange },
      };
    });
    const slots = decided.map((slot, i) => {
      const original = template.slots[i]!;
      if (slot.exerciseId === original.exerciseId) return slot;
      const twice = decided.some((other, j) => j !== i && other.exerciseId === slot.exerciseId);
      return twice ? withoutAlternate(original) : slot;
    });
    return { ...template, slots };
  });
}

/** 그날 번갈아 하는 짝 — { 지금 종목: 짝 종목 }. templatesForWeek를 거친 날을 준다. */
export function alternatePartners(template: SessionTemplate | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const slot of template?.slots ?? []) {
    if (slot.alternate && exerciseById(slot.alternate.exerciseId)) out[slot.exerciseId] = slot.alternate.exerciseId;
  }
  return out;
}

/** 종목 줄 아래 조용한 한 줄 — "격주로 덤벨 레터럴 레이즈와 번갈아 합니다". */
export function alternationLine(partnerName: string): string {
  return `격주로 ${withParticle(partnerName, '과/와')} 번갈아 합니다`;
}

/** 프로그램에 번갈아 하는 자리가 하나라도 있는가. */
export function hasAlternates(templates: readonly SessionTemplate[]): boolean {
  return templates.some((template) => !template.fixed && template.slots.some((slot) => slot.alternate));
}

function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}

/**
 * 오늘 화면 한 줄 — 지금 종목이 언제까지인지. 바뀌는 날은 다음 과정의 첫날(이번 과정의 가볍게 하는 주 다음 월요일).
 *   쌓는 주      "이번 과정 3주째 · 가볍게 하는 주를 지나 12월 29일부터 보조 종목이 바뀝니다"
 *   가볍게 하는 주 "다음 주 새 과정 — 보조 종목이 바뀝니다"
 * 과정이 끝난 뒤(다음 과정으로 넘어가기 전 하루)에는 말하지 않는다.
 */
export function varietyHint(block: TrainingBlock, today: string): string | null {
  const status = blockStatus(block, today);
  if (status.stage === 'deload') return '다음 주 새 과정 — 보조 종목이 바뀝니다';
  if (status.stage !== 'accumulation') return null;
  const next = addDays(block.startedOn, 7 * (status.accumulationWeeks + 1));
  return `이번 과정 ${status.weekInBlock}주째 · 가볍게 하는 주를 지나 ${monthDay(next)}부터 보조 종목이 바뀝니다`;
}

/**
 * 프로그램 칸의 규칙 한 줄 — 무엇이 언제 바뀌고 무엇이 그대로인지.
 * 번갈아 하는 자리가 있으면 그것도 같이 말한다.
 */
export function varietyRuleLine(accumulationWeeks: number, alternates: boolean): string {
  return `과정마다(${accumulationWeeks}주) 보조 종목을 ` +
    (alternates ? '바꾸고, 작은 운동 몇 개는 격주로 번갈아 합니다. ' : '바꿉니다. ') +
    '메인 종목은 그대로 둬서 무게가 늘었는지 봅니다.';
}
