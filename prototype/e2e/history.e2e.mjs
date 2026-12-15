// 방금 적은 세트 되돌리기(쉬는 동안 "‹ 이전") · 진행 탭의 운동 기록(누르면 그날 세트 · 지난날은 지우기)
import { check, onboard, startWorkout, tab, doneSet, openDetail, skipRest, stageMenu } from './lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  await startWorkout(page);

  // 잘못 누른 세트 — 쉬는 동안 이름 왼쪽 "‹ 이전"으로 그 세트로 바로 돌아간다(기록은 빠지고 휴식은 지운다)
  await doneSet(page);
  const prev = page.locator('#solo-stage .stage-prev');
  check((await prev.getAttribute('aria-label')) === '1세트로 돌아가기', '쉬는 중 "‹ 이전": ' + await prev.getAttribute('aria-label'));
  await shot('1-undo');
  await prev.click();
  check((await page.locator('.now-done').textContent()).includes('1세트'), '되돌렸는데 1세트가 아닙니다');
  check(await page.locator('#solo-stage .rest-now').count() === 0 && await page.locator('#rest-host').isHidden(), '되돌렸는데 휴식이 돕니다');

  // 다시 적으면 — "방금 기록 되돌리기" 글자 링크는 따로 없다("‹ 이전"이 같은 일을 한다)
  await doneSet(page);
  check(await page.locator('#solo-stage .undo-link').count() === 0, '"방금 기록 되돌리기"가 남아 있습니다');
  await page.clock.runFor(5500);
  await skipRest(page);
  await doneSet(page);

  // 오늘 기록이 진행 탭 맨 위에
  await tab(page, '기록');
  check((await page.locator('.history-row').first().textContent()).includes('오늘'), '진행 탭에 오늘 기록이 없습니다');
  check((await page.locator('.history-row').first().textContent()).includes('2세트'), '오늘 세트 수가 다릅니다');
  await tab(page, '오늘');
  await stageMenu(page, '운동 끝내기');
  await page.locator('dialog').getByRole('button', { name: '오늘 마치기' }).click();

  // 다음 날 — 어제 기록을 열고 지운다
  await page.clock.setSystemTime(new Date('2026-10-23T18:00:00+09:00'));
  await page.reload();
  await tab(page, '기록');
  const row = page.locator('.history-row').first();
  check((await row.textContent()).includes('10월 22일 (목)'), '어제 기록이 없습니다: ' + await row.textContent());
  await row.click();
  check(await page.locator('dialog .history-set').count() === 2, '그날 세트가 다 안 보입니다');
  await shot('2-day');
  await page.locator('dialog .history-delete').click();
  await page.locator('dialog').getByRole('button', { name: '지우기' }).click();
  check(await page.locator('.history-row').count() === 0, '지웠는데 기록이 남았습니다');
  await page.reload();
  await tab(page, '기록');
  check(await page.locator('.history-row').count() === 0, '다시 켰더니 지운 기록이 돌아왔습니다');
}
