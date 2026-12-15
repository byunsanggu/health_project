// 종목 빼기 — "오늘만 빼기"는 이유를 안 묻고 오늘만, 되돌릴 수 있다. 빼면 그 자리에 다른 종목이 생기지 않는다.
// 운동 중 종목 이름은 머리띠 한 곳만. 같은 브랜드의 다른 곳(바우짐 · 바우짐 여성점)은 따로 등록되고 구분 표시가 붙는다.
import { check, gymTab, onboard, startWorkout, tab, todayDetail } from './lib.mjs';

const names = async (page) => (await page.locator('.plan-row .name > span:first-child').allTextContents()).map((t) => t.trim());

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page);
  const before = await names(page);

  // 오늘만 빼기 — 두 번째 종목
  await todayDetail(page); // 세트 · ⋯ · 편집은 오늘 › 자세히 보기 안에
  await page.locator('.plan-row .row-menu').nth(1).click();
  await page.locator('dialog .menu-row', { hasText: '이 운동 빼기' }).click();
  await shot('1-exclude');
  await page.locator('dialog .skip-today').click();
  const afterSkip = await names(page);
  check(!afterSkip.includes(before[1]), '오늘만 뺐는데 목록에 있습니다');
  check(afterSkip.length === before.length - 1, `다른 종목이 대신 들어왔습니다: ${afterSkip.join(', ')}`);
  check((await page.locator('.skip-today-line').textContent()).includes(before[1]), '오늘만 뺀 종목이 안 보입니다');
  await shot('2-skipped');
  await page.locator('.skip-undo').click();
  check((await names(page)).includes(before[1]), '되돌리기가 안 됩니다');

  // 앞으로도 빼기(하기 싫어요) — 대신 들어오는 종목이 없다
  await page.locator('.plan-row .row-menu').nth(1).click();
  await page.locator('dialog .menu-row', { hasText: '이 운동 빼기' }).click();
  await page.locator('dialog .menu-row', { hasText: '그냥 하기 싫어요' }).click();
  check((await page.locator('dialog').textContent()).includes('비워 둡니다'), '빈자리를 채운다고 합니다');
  // 기간은 고를 수 있다 — 기본 4주, 1·2·8주도 있다
  const spans = await page.locator('dialog .exclude-spans .pick').allTextContents();
  check(['1주', '2주', '4주', '8주'].every((label) => spans.includes(label)), '빼는 기간을 고를 수 없습니다: ' + spans.join(', '));
  check((await page.locator('dialog .exclude-spans .pick[aria-checked="true"]').textContent()).trim() === '4주', '기본이 4주가 아닙니다');
  await page.locator('dialog .exclude-spans .pick', { hasText: '2주' }).click();
  check((await page.locator('dialog .exclude-go').textContent()).trim() === '2주 빼기', '고른 기간이 버튼에 안 보입니다');
  await shot('2b-span');
  await page.locator('dialog .exclude-go').click();
  const stored = await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      try {
        const saved = JSON.parse(localStorage.getItem(key));
        const list = saved?.exclusions ?? saved?.settings?.exclusions;
        if (Array.isArray(list) && list.length) return list;
      } catch { /* 다음 */ }
    }
    return null;
  });
  check(stored?.some((item) => item.days === 14), '2주로 저장되지 않았습니다: ' + JSON.stringify(stored));
  // 앱을 다시 열어도 뺀 종목은 빠져 있다
  await page.reload();
  await page.waitForSelector('.today-more');
  // 다시 켜면 오늘 화면은 간단히 보기부터 — 자세히 안의 것을 보려면 연다
  await todayDetail(page);
  check(!(await names(page)).includes(before[1]), '다시 여니 뺀 종목이 돌아왔습니다');
  const afterExclude = await names(page);
  check(afterExclude.length === before.length - 1 && !afterExclude.includes(before[1]), `뺐는데 다른 종목이 생겼습니다: ${afterExclude.join(', ')}`);
  check(afterExclude.every((name) => before.includes(name)), '목록에 없던 종목이 생겼습니다: ' + afterExclude.join(', '));

  // 운동 중 — 종목 이름은 머리띠에만
  await startWorkout(page);
  const visible = await page.locator('.lift-name > span:not(.sr-only)').allTextContents();
  check(!visible.some((text) => text.trim() === before[0]), '카드에도 종목 이름이 또 있습니다');
  check((await page.locator('.stage-name').textContent()).trim() === before[0], '머리띠에 이름이 없습니다');
  await shot('3-one-name');
  await page.locator('#solo-stage .stage-back', { hasText: '목록' }).click();

  // 바우짐 · 바우짐 여성점 — 따로 등록, 구분 표시
  await gymTab(page);
  const register = async (name) => {
    if (!await page.locator('dialog #gym-reg-name').count()) await page.locator('.register-open').first().click();
    const dialog = page.locator('dialog');
    await dialog.locator('#gym-reg-name').fill(name);
    await dialog.locator('.gym-kind .pick', { hasText: '일반 헬스장' }).click();
    await dialog.locator('.gym-reg-submit').click();
    await dialog.locator('.equip-done').click();
    await page.waitForFunction(() => !document.querySelector('dialog')?.open);
  };
  await page.locator('.gym-link').click();
  await register('바우짐');
  await register('바우짐 여성점');
  const rows = await page.locator('.gym-row .gym-name').allTextContents();
  check(rows.length === 2, '두 곳이 따로 등록되지 않았습니다: ' + rows.join(' / '));
  check(rows.some((text) => text.includes('바우짐 여성점') && text.includes('여성 전용')), '여성점 표시가 없습니다: ' + rows.join(' / '));
  check((await page.locator('.gym-here-name').textContent()).includes('여성 전용'), '지금 다니는 곳에 구분 표시가 없습니다');
  await shot('4-branches');
}
