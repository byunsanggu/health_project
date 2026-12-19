import { addDays } from './volume.ts';
import { blockStatus, type BlockStatus, type TrainingBlock } from './blocks.ts';
import { exerciseById } from './exercises.ts';
import { dayShortName, withParticle } from './korean.ts';
import { mainSwapHint, type MainSwapNames } from './mainVariants.ts';
import type { SessionSlot, SessionTemplate } from './session.ts';

/**
 * 운동이 지루하지 않게 — 다음 주에는 같은 부위를 다른 종목으로.
 *
 * "다음 주에 또 하체 A면 또 똑같은 운동 아니야?" → "그냥 다음 주에는 똑같은 부위 운동인데 다른 운동 하는 건 어때?"
 *
 *   · 메인(role 'primary') — 과정 내내 그대로. 근력은 그 종목에 붙고, 무게가 늘었는지 거기서 본다. 두 과정마다 비슷한 종목으로
 *     바꿨다가 돌아오는 것은 과정이 바뀔 때만 한다(mainVariants.ts).
 *   · 보조 · 고립 — 홀수 주는 그 자리 종목, 짝수 주는 번갈아 할 종목(slot.alternate, onboarding.ts가 고른다 — 보조 자리는
 *     같은 동작 갈래 안에서). 둘 다 2주에 한 번씩 돌아오니 종목마다 기록으로 무게를 올리는 셈은 그대로다.
 *   · 가볍게 하는 주는 원래 종목 — 무게를 덜어 내는 주에 처음 보는 종목을 주지 않는다. 쌓는 주가 홀수(5주)든 짝수(4 · 6주)든
 *     같은 규칙이다.
 *   · 과정(4~6주)이 바뀌면 두 종목을 다 새로 고른다(blocks.ts · onboarding.ts) — 두 달이면 보조 종목을 네 벌쯤 본다.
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
 * 그 주에 할 템플릿 — 번갈아 할 주면 보조 · 고립 자리를 번갈아 할 종목으로 바꿔 끼운다(메인은 그대로). 바꾼 자리의
 * alternate에는 원래 종목이 들어가(서로 자리를 바꾼다) 화면이 어느 주든 "격주로 ○○와 번갈아 합니다"를 같은 식으로 읽는다.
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
      if (!other || (slot.role !== 'isolation' && slot.role !== 'accessory') || other.exerciseId === slot.exerciseId) return false;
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

/** 오늘 화면 한 줄에 필요한 그날 모습 — varietyDayOf가 그 주 템플릿(templatesForWeek를 거친 날)에서 만든다. */
export interface VarietyDay {
  /** 프로그램 안의 날 이름("상체 A") — 화면에는 짧은 이름("상체 ①")으로 */
  name: string;
  /** 그날 메인 종목 이름 — 주마다 · 과정마다 그대로 */
  primaries: string[];
  /** 메인이 아닌데 번갈아 하지 않는 종목 이름(짝이 없는 자리 · 플랭크) — 다음 주에도 그대로 */
  steady: string[];
  /** 그날 번갈아 하는 자리가 하나라도 있는가 */
  alternates: boolean;
}

export function varietyDayOf(template: SessionTemplate | undefined): VarietyDay | null {
  if (!template || template.fixed) return null;
  const name = (slot: SessionSlot) => exerciseById(slot.exerciseId)?.name;
  const primaries: string[] = [];
  const steady: string[] = [];
  let alternates = false;
  for (const slot of template.slots) {
    const label = name(slot);
    if (!label) continue;
    if (slot.role === 'primary' || !slot.role) primaries.push(label);
    else if (slot.alternate && exerciseById(slot.alternate.exerciseId)) alternates = true;
    else steady.push(label);
  }
  return { name: template.name, primaries, steady, alternates };
}

/**
 * "바벨 벤치프레스 · 랫 풀다운은 그대로" — 넷 이상이면 셋까지와 "외 N개". 없으면 빈 글.
 * ("· 등은 그대로"라고 하면 "등(부위)은 그대로"로도 읽혀서 "외 N개"로 센다.)
 */
function staysLine(names: readonly string[]): string {
  if (names.length === 0) return '';
  if (names.length > 3) return ` · ${names.slice(0, 3).join(' · ')} 외 ${names.length - 3}개는 그대로`;
  const shown = [...names];
  const last = shown.pop()!;
  return ` · ${[...shown, withParticle(last, '은/는')].join(' · ')} 그대로`;
}

/**
 * 오늘 화면 한 줄 — 날짜 말고 사람이 궁금한 것(다음 주에도 똑같은 운동인가?). 시작 전에만 보인다.
 *   홀수 주(다음 주가 번갈아 하는 주) "다음 주 상체 ①은 같은 부위를 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로"
 *   짝수 주                       "지난주와 다른 종목으로 합니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로"
 *   다음 주가 가볍게 하는 주         "가볍게 하는 주를 지나면 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로"
 *   가볍게 하는 주                  "다음 주부터 보조 종목을 새로 고릅니다 · 바벨 벤치프레스 · 랫 풀다운은 그대로"
 * "그대로"는 메인과, 번갈아 하지 않는 자리(짝이 없는 자리 · 플랭크)까지 — 바꾸지 않는 것을 바꾼다고 하지 않는다. 새로 고르는
 * 줄은 메인만(과정이 바뀌면 보조는 다 바뀐다).
 * 그날 번갈아 하는 자리가 없으면(매트뿐인 집) 번갈아 하는 말은 하지 않는다. 새로 고르는 말은 다시 짜면 실제로 바뀌는 종목이
 * 있을 때만(rotates) — 바꿀 게 없는 기구에서 "바뀝니다"라고 하면 거짓말이 된다. 과정이 끝난 뒤(다음 과정으로 넘어가기 전)에는
 * 말하지 않는다.
 */
export function varietyHint(
  block: TrainingBlock,
  today: string,
  day: VarietyDay | null,
  rotates: () => boolean = () => true,
  mainSwaps: () => readonly MainSwapNames[] = () => [],
): string | null {
  if (!day) return null;
  const status = blockStatus(block, today);
  const rotateLine = (lead: string) => (rotates() ? lead + staysLine(day.primaries) : null);
  if (status.stage === 'deload') {
    /*
     * 다음 과정에 그날 메인이 짝으로 바뀌거나 돌아오면(mainVariants.ts) "그대로" 대신 그 이야기를 한 번 —
     * "다음 주부터 보조 종목을 새로 고르고 메인도 바꿉니다 · 바벨 벤치프레스 → 인클라인 바벨프레스"
     */
    const swaps = mainSwaps().filter((swap) => day.primaries.includes(swap.from));
    if (swaps.length > 0) return mainSwapHint(swaps, rotates());
    return rotateLine('다음 주부터 보조 종목을 새로 고릅니다');
  }
  if (status.stage !== 'accumulation') return null;
  const stays = staysLine([...day.primaries, ...day.steady]);
  if (alternateWeek(status)) return day.alternates ? `지난주와 다른 종목으로 합니다${stays}` : null;
  const next = blockStatus(block, addDays(today, 7));
  if (!alternateWeek(next)) return next.stage === 'deload' ? rotateLine('가볍게 하는 주를 지나면 보조 종목을 새로 고릅니다') : null;
  if (!day.alternates) return null;
  return `다음 주 ${withParticle(dayShortName(day.name), '은/는')} 같은 부위를 다른 종목으로 합니다${stays}`;
}

/**
 * 프로그램 칸의 규칙 — 무엇이 언제 바뀌고 무엇이 그대로인지, 두 문장.
 * 번갈아 하는 자리가 없으면(매트뿐인 집) 과정마다 새로 고르는 것만 말한다. 메인이 두 과정마다 짝으로 바뀌는 프로그램이면
 * (mainsRotate — 초보 · 내 루틴 · 바꿀 짝이 없는 기구는 아니다) 둘째 문장에 그 말을 한 마디 더한다.
 */
export function varietyRuleLine(alternates: boolean, mainsRotate = false): string {
  return (alternates
    ? '같은 부위를 주마다 다른 종목으로 번갈아 하고, 몇 주마다 종목을 새로 고릅니다. '
    : '몇 주마다 보조 종목을 새로 고릅니다. ') +
    (mainsRotate
      ? '먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 보고, 두 과정마다 비슷한 종목으로 바꿨다가 다시 돌아옵니다.'
      : '먼저 하는 큰 운동은 그대로 둬서 무게가 늘었는지 봅니다.');
}
