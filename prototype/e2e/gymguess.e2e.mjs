// 둘째 헬스장을 검색으로 등록 — 그곳 기구 정보가 없으면 흔한 기구로 시작한다는 것을 말하고(등록 직후 기구 체크 ·
// 헬스장 칸의 한 줄), 고치면 그 줄이 사라진다. "초기 설정 다시 하기"는 화면 맨 아래 조용한 한 줄이다(떠 있지 않다).
import { check, gymTab, onboard } from './lib.mjs';

export default async function ({ page, url, shot }) {
  await page.clock.install({ time: new Date('2026-10-22T18:00:00+09:00') });
  await page.addInitScript(() => {
    localStorage.setItem('volume-coach.gymsearch', JSON.stringify({ kakaoKey: 'test-key-0123456789abcdef0123456789ab' }));
  });
  await page.route('https://dapi.kakao.com/**', (route) => {
    const q = decodeURIComponent(new URL(route.request().url()).searchParams.get('query') || '');
    const second = q.includes('둘째');
    return route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ documents: [{ id: second ? '888' : '777', place_name: second ? '둘째짐 선릉점' : '테스트피트니스 역삼점', category_name: '스포츠,레저 > 피트니스,헬스클럽', address_name: '서울 강남구 역삼동 ' + (second ? 2 : 1), road_address_name: '서울 강남구 테헤란로 ' + (second ? 2 : 1), x: '127.03', y: '37.50', distance: '' }] }),
    });
  });
  await page.goto(url);
  await onboard(page);
  await gymTab(page);
  const boxes = await page.locator('input[type="search"]').count();
  check(boxes > 0, '검색 칸이 없습니다');
  await page.locator('input[type="search"]').last().fill('테스트피트니스');
  await page.locator('.search-row', { hasText: '테스트피트니스' }).first().waitFor({ timeout: 5000 });
  await page.locator('.search-row', { hasText: '테스트피트니스' }).first().locator('button.pick').click();
  await page.waitForTimeout(300);
  await page.locator('dialog button.finish', { hasText: '등록하기' }).click();
  await page.waitForTimeout(300);
  if (await page.locator('dialog[open]').count()) await page.locator('dialog .modal-close').click();
  await page.waitForTimeout(200);
  // 둘째 헬스장 — 정보가 없으니 흔한 기구로 시작한다
  await page.locator('input[type="search"]').last().fill('둘째짐');
  await page.locator('.search-row', { hasText: '둘째짐' }).first().waitFor({ timeout: 5000 });
  await page.locator('.search-row', { hasText: '둘째짐' }).first().locator('button.pick').click();
  await page.waitForTimeout(300);
  await page.locator('dialog button.finish', { hasText: '등록하기' }).click();
  await page.waitForTimeout(300);
  await shot('1-notice');
  const notice = await page.locator('dialog .notice').first().textContent();
  check(notice.includes('흔한 기구'), '등록 직후 안내가 흔한 기구로 시작했다고 말하지 않습니다: ' + notice);
  await page.locator('dialog .modal-close').click();
  await page.waitForTimeout(200);
  check(await page.locator('.gym-guess').count() === 1, '흔한 기구로 시작했다는 줄이 헬스장 칸에 없습니다');
  // 기구를 하나라도 고치면 짐작이 아니다 — 그 줄이 사라진다
  await page.locator('.gym-here-actions button', { hasText: '기구 고치기' }).click();
  await page.locator('dialog .equip-group-all').first().click();
  await page.locator('dialog .modal-close').click();
  await page.waitForTimeout(200);
  check(await page.locator('.gym-guess').count() === 0, '기구를 고쳤는데 짐작 줄이 남아 있습니다');
  await shot('2-card');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const scr = page.locator('#screen');
  await scr.evaluate((n) => { n.scrollTop = n.scrollHeight; });
  await page.waitForTimeout(200);
  await shot('3-bottom');
  check(await page.locator('.settings-foot .settings-redo').count() === 1, '맨 아래 초기 설정 다시 하기가 없습니다');
  check(await page.locator('.wizard-nav').count() === 0, '헬스장 탭에 떠 있는 아래 띠가 남아 있습니다');
}
