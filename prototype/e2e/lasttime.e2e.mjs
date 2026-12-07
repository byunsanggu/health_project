// 세트마다 지난번 무게 · 횟수 · 위 막대의 운동한 시간 — "전에 들었던 무게 횟수도 있으면 좋겠어. 근력 증진을 위해서는 필요하다고 봄."
//   혼자 운동 화면: 큰 숫자 아래 "지난번 45kg × 8회 · 11월 27일"(같은 번호 세트). PT 집중 화면: 세트 준비 · 쉬는 동안 같은 줄,
//   자세히에는 그날 세트 전부. 처음 하는 종목에는 줄이 없다.
import { check, choosePt, focusPhase, onboard, runUntil, startWorkout } from './lib.mjs';

const KEY = 'volume-coach.proto.state';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  // 오늘 첫 종목의 id를 앱에서 읽어 지난번 기록(11월 27일)을 넣는다 — 2세트 45 × 8, 45 × 7
  const first = await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    const program = saved.program;
    const slot = program.templates[0].slots[0];
    saved.sessions = (saved.sessions || []).concat([{
      id: 'last-1127', date: '2026-11-27', updatedAt: '2026-11-27T10:00:00Z',
      sets: [
        { exerciseId: slot.exerciseId, weightKg: 20, reps: 8, rir: 4, warmup: true },
        { exerciseId: slot.exerciseId, weightKg: 45, reps: 8, rir: 2 },
        { exerciseId: slot.exerciseId, weightKg: 45, reps: 7, rir: 1 },
      ],
    }]);
    localStorage.setItem(key, JSON.stringify(saved));
    return slot.exerciseId;
  }, KEY);
  check(Boolean(first), '첫 종목 id를 못 읽었습니다');
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');

  // 혼자 운동 — 1세트 큰 숫자 아래 지난번 1세트
  await startWorkout(page);
  const solo = page.locator('#solo-stage .last-time');
  check(await solo.count() === 1, '혼자 운동 화면에 지난번 줄이 없습니다');
  const soloText = (await solo.textContent()).trim();
  check(/^지난번 45kg × 8회 · 11월 27일$/.test(soloText), '지난번 줄: ' + soloText);
  // 운동한 시간 — 위 막대 가운데 "운동 0:00"이 늘 보이고 시간이 가면 늘어난다
  const soloClock = page.locator('#solo-stage .progress-elapsed b');
  check(await soloClock.count() === 1, '혼자 운동 화면에 운동한 시간이 없습니다');
  const before = (await soloClock.textContent()).trim();
  await page.clock.runFor(65000);
  check((await soloClock.textContent()).trim() !== before, '운동한 시간이 안 늘어납니다: ' + before);
  await shot('1-solo');

  // PT — 세트 준비 화면에 같은 줄, 자세히에는 그날 세트 전부
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await choosePt(page);
  const phase = await focusPhase(page);
  if (!phase) {
    if (await page.locator('.resume-cta, .start-cta').count()) await page.locator('.resume-cta, .start-cta').first().click();
  }
  await runUntil(page, ['count', 'warm', 'prep', 'ready', 'paused']);
  for (let i = 0; i < 40 && (await focusPhase(page)) !== 'count'; i += 1) {
    const skip = page.locator('#focus .focus-skip');
    if (await skip.count()) await skip.click(); else await page.clock.runFor(1000);
  }
  const last = page.locator('#focus .focus-last');
  check(await last.count() === 1, 'PT 세트 준비 화면에 지난번 줄이 없습니다: ' + await focusPhase(page));
  check(/^지난번 45kg × \d회 · 11월 27일$/.test((await last.textContent()).trim()), 'PT 지난번 줄: ' + await last.textContent());
  check(await page.locator('#focus .progress-elapsed b').count() === 1, 'PT 화면에 운동한 시간이 없습니다');
  await shot('2-pt');
}
