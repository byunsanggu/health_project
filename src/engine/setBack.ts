/*
 * "‹ 이전"이 갈 곳 — PT 화면과 혼자 운동 화면이 같이 쓴다(이름 왼쪽의 같은 글자 버튼).
 *
 * 전에는 방금 건너뛴 세트를 되살리거나 앞 운동으로만 갔다. 같은 운동의 앞 세트로 돌아가는 길이 없어서, 숫자를
 * 잘못 누르고 "완료"를 눌렀거나 한 세트를 다시 하고 싶은 사람이 세트 표를 찾아 들어가야 했다. 차례:
 *   1. 방금 건너뛴 세트가 있으면 그것을 되살린다(전과 같다)
 *   2. 지금 운동에 끝낸 세트가 있으면 그 운동의 마지막으로 끝낸 세트로 — 그 세트가 다시 지금 세트가 되고 기록은 빠진다.
 *      쉬는 중이면 그 휴식을 부른 세트(방금 끝낸 세트)로. 슈퍼세트 · 묶음이면 묶음 안에서 가장 최근에 끝낸 세트로
 *   3. 아니면 앞 운동으로(전과 같다)
 * 세는 중에는 없다. 워밍업은 본세트가 아니라 세트 목록에 없다 — "앞 세트"로 세지 않는다.
 * 무엇을 할지만 정한다. 기록을 빼고 다시 넣는 일은 앱이 한다.
 */

export interface BackSet {
  done: boolean;
  /** 끝낸 순서 — 오늘 기록 목록에서 이 세트 기록의 자리. 기록이 없으면 -1(돌아갈 수 없다) */
  order: number;
}

export interface BackLift {
  exerciseId: string;
  sets: readonly BackSet[];
}

export interface BackInput {
  lifts: readonly BackLift[];
  /** 지금 화면에 뜬 운동(자리) */
  current: number;
  /** 쉬는 중이면 그 휴식을 부른 운동(방금 세트를 끝낸 운동)의 자리 */
  restingFrom?: number | null;
  /** 슈퍼세트 · 묶음(종목 id 목록들) */
  groups?: readonly (readonly string[])[];
  /** 방금 건너뛴 세트를 되살릴 수 있는가 */
  skipPending?: boolean;
  /** 세는 중(준비 초가 아니라 개수 · 버틴 초를 세는 중) */
  counting?: boolean;
}

export type BackTarget =
  | { kind: 'skip' }
  | { kind: 'set'; liftIndex: number; setIndex: number }
  | { kind: 'lift'; liftIndex: number };

export function backTarget(input: BackInput): BackTarget | null {
  if (input.counting) return null;
  if (input.skipPending) return { kind: 'skip' };
  const { lifts } = input;
  const resting = input.restingFrom !== undefined && input.restingFrom !== null && lifts[input.restingFrom] ? input.restingFrom : null;
  const anchor = resting ?? input.current;
  const anchorLift = lifts[anchor];
  if (anchorLift) {
    // 묶음이면 묶음 안의 운동 전부, 아니면 그 운동 하나
    const group = (input.groups ?? []).find((ids) => ids.includes(anchorLift.exerciseId));
    const members = lifts.map((lift, at) => ({ lift, at }))
      .filter(({ lift, at }) => at === anchor || Boolean(group && group.includes(lift.exerciseId)));
    let best: { liftIndex: number; setIndex: number; order: number } | null = null;
    for (const { lift, at } of members) {
      lift.sets.forEach((set, k) => {
        if (set.done && set.order >= 0 && (!best || set.order > best.order)) best = { liftIndex: at, setIndex: k, order: set.order };
      });
    }
    if (best) {
      const found = best as { liftIndex: number; setIndex: number };
      return { kind: 'set', liftIndex: found.liftIndex, setIndex: found.setIndex };
    }
  }
  const prev = input.current - 1;
  return prev >= 0 && lifts[prev] ? { kind: 'lift', liftIndex: prev } : null;
}
