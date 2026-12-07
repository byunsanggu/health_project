import { weightHistoryFor, type HistoryScope } from './gymWeight.ts';
import type { Exercise, SessionLog, SetLog } from './types.ts';

/**
 * 지난번에 든 무게 · 횟수 — 세트마다.
 *
 * "전에 들었던 무게 횟수도 있으면 좋겠어. 근력 증진을 위해서는 필요하다고 봄." — 맞다. 조금씩 더 드는 것(점진적 과부하)은
 * 지난번 숫자를 알아야 할 수 있다. 앱은 이미 그 숫자로 오늘 무게를 정하지만(load.ts), 화면에는 "8회 → 9회 도전!"처럼
 * 오르는 것만 말했다. 그래서 세트마다 지난번 같은 세트의 숫자를 한 줄로 보여 준다.
 *
 *   · 오늘 전에 그 종목을 마지막으로 한 날 하나 — 오늘 이미 한 세트는 "지난번"이 아니다(오늘은 화면에 따로 있다).
 *   · 머신 · 케이블 · 스미스는 같은 헬스장 · 같은 기계 기록만(weightHistoryFor) — 다른 헬스장 레그프레스 숫자는 오늘 기계
 *     앞에서 거짓말이다. 코치가 말하는 "지난번"(coach.ts lastTimeFor)과 같은 범위다.
 *   · 본세트만(워밍업 · 0회 세트는 뺀다). 순서는 한 순서 그대로 — 1세트는 1세트끼리 견준다.
 *   · 격주로 번갈아 하는 종목(variety.ts)은 2주 전이 지난번이다 — 날짜를 같이 보여 주면 헷갈리지 않는다.
 */
export interface LastSession {
  /** 그날(YYYY-MM-DD) */
  date: string;
  /** 그날 그 종목의 본세트, 한 순서대로 */
  sets: SetLog[];
}

export function lastSessionFor(
  sessions: readonly SessionLog[],
  exercise: Exercise,
  today: string,
  scope: HistoryScope = {},
): LastSession | null {
  let best: LastSession | null = null;
  for (const session of weightHistoryFor(sessions, exercise, scope)) {
    if (!session || session.deleted || !(session.date < today)) continue;
    if (best && session.date <= best.date) continue;
    const sets = (session.sets ?? []).filter((set) => set.exerciseId === exercise.id && !set.warmup && set.reps > 0);
    if (sets.length > 0) best = { date: session.date, sets };
  }
  return best;
}

/**
 * 오늘 n번째 세트(0부터)와 견줄 지난번 세트 — 같은 번호가 있으면 그것, 지난번 세트가 더 적었으면 마지막 세트.
 * 지난번이 없으면 null.
 */
export function lastSetFor(last: LastSession | null, setIndex: number): SetLog | null {
  if (!last || last.sets.length === 0) return null;
  const at = Math.max(0, Math.min(Math.trunc(setIndex), last.sets.length - 1));
  return last.sets[at] ?? null;
}
