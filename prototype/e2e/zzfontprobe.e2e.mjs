// 임시 — 고정폭 글꼴로 그린 한글 라벨 모으기(끝나면 지운다)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { begin, check, choosePt, doneSet, onboard, runUntil, skipRest, stageMenu, tab, todayDetail, focusPhase, ptMenu } from './lib.mjs';

const found = {};
async function collect(page, where) {
  const got = await page.evaluate(() => {
    const out = {};
    const nodes = document.querySelectorAll('body *');
    for (const node of nodes) {
      if (node.closest('script,style,svg,canvas')) continue;
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = node.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const first = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (!/Mono|monospace/i.test(first)) continue;
      let own = '';
      for (const c of node.childNodes) if (c.nodeType === 3) own += c.textContent;
      own = own.replace(/\s+/g, ' ').trim();
      if (!own) continue;
      const stripped = own.replace(/kg|lb|kcal|cm/gi, '').replace(/세트|회|분|초|번|개|주차|주|일|바퀴|점|칸|명|톤|년|월|시간|시/g, '').replace(/[0-9.,:×x\/~+\-–%()·\s→←›‹✓]/g, '');
      if (!/[가-힣]/.test(stripped)) continue;
      const cls = typeof node.className === 'string' && node.className ? node.tagName.toLowerCase() + '.' + node.className.trim().split(/\s+/).join('.') : node.tagName.toLowerCase();
      const parent = node.parentElement && typeof node.parentElement.className === 'string' ? node.parentElement.className.split(/\s+/)[0] : '';
      const key = cls + ' < ' + parent;
      if (!out[key]) out[key] = own.slice(0, 50);
    }
    return out;
  });
  for (const [k, v] of Object.entries(got)) if (!found[k]) found[k] = where + ' :: ' + v;
}

export default async function ({ page, url, shot, out }) {
  const save = () => writeFileSync(join(out, 'fontprobe.json'), JSON.stringify(found, null, 1));
  await page.clock.install({ time: new Date('2026-12-07T18:00:00+09:00') });
  await page.goto(url);
  await onboard(page, { days: 4 });
  await collect(page, 'today');
  await todayDetail(page);
  await collect(page, 'today-detail');
  await page.locator('.today-more').click();
  await page.locator('.start-cta').click();
  await page.waitForSelector('dialog[open]');
  await collect(page, 'start-sheet');
  await page.locator('dialog[open] .modal-close').first().click();
  await begin(page);
  if (await page.locator('.warm-skip').count()) { await collect(page, 'warm'); await page.locator('.warm-skip').click(); }
  await collect(page, 'stage');
  await doneSet(page);
  await collect(page, 'rest');
  await stageMenu(page, '다른 운동으로 바꾸기').catch(() => {});
  await collect(page, 'swap-sheet');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  await page.locator('#solo-stage .lift-more').click().catch(() => {});
  await collect(page, 'stage-menu');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  save();
  for (let guard = 0; guard < 80; guard += 1) {
    if (await page.locator('dialog[open]').count()) { await page.locator('dialog[open] .modal-close').first().click(); continue; }
    await skipRest(page);
    const done = page.locator('#solo-stage .now-done');
    const next = page.locator('#solo-stage .now-next');
    if (await done.count()) await done.click();
    else if (await next.count()) await next.click();
    else break;
  }
  await collect(page, 'stage-last');
  await page.locator('#screen button.finish', { hasText: '요약' }).first().click().catch(() => {});
  await page.waitForSelector('dialog[open]').catch(() => {});
  await collect(page, 'summary');
  await page.locator('dialog[open]').getByRole('button', { name: '오늘 마치기' }).click().catch(() => {});
  for (let i = 0; i < 3 && await page.locator('dialog[open]').count(); i += 1) await page.locator('dialog[open] .modal-close').first().click();
  await collect(page, 'done');
  save();
  await tab(page, '기록');
  await collect(page, 'records');
  if (await page.locator('.record-more').count()) { await page.locator('.record-more').click(); await collect(page, 'records-more'); }
  await page.locator('.history-row').first().click().catch(() => {});
  await collect(page, 'history-day');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  if (await page.locator('.season-card').count()) { await page.locator('.season-card').click(); await collect(page, 'season-sheet'); await page.locator('dialog[open] .modal-close').first().click(); }
  if (await page.locator('.report-cta').count()) { await page.locator('.report-cta').click(); await collect(page, 'report'); await page.locator('dialog[open] .modal-close').first().click().catch(() => {}); }
  save();
  await tab(page, '식단');
  await collect(page, 'diet');
  await tab(page, '내 정보');
  await collect(page, 'me');
  await page.locator('.program-basics').click();
  await collect(page, 'goal-sheet');
  await page.locator('dialog[open] .modal-close').first().click();
  await page.locator('.program-view').click().catch(() => {});
  await collect(page, 'program-view');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  await page.locator('.me-sections button', { hasText: '헬스장' }).click();
  await collect(page, 'gym');
  save();
  // 다음 날 PT
  await page.clock.setSystemTime(new Date('2026-12-08T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await choosePt(page);
  await collect(page, 'today2');
  await begin(page);
  await runUntil(page, 'prep', { maxMs: 10000, stepMs: 500 }).catch(() => {});
  await collect(page, 'pt-prep');
  await ptMenu(page, '몸 풀기 건너뛰기').catch(() => {});
  await runUntil(page, ['warm', 'count', 'ready'], { maxMs: 60000, stepMs: 1000 }).catch(() => {});
  await collect(page, 'pt-' + await focusPhase(page));
  for (let i = 0; i < 30 && await focusPhase(page) !== 'count'; i += 1) {
    const phase = await focusPhase(page);
    if (phase === 'warm' || phase === 'ready') await page.locator('#focus .focus-go').click().catch(() => {});
    await page.clock.runFor(1000);
  }
  await collect(page, 'pt-count');
  await page.locator('#focus .focus-go').click().catch(() => {});
  await runUntil(page, 'rest', { maxMs: 60000, stepMs: 500 }).catch(() => {});
  await collect(page, 'pt-rest');
  await page.locator('#focus .focus-progress').click().catch(() => {});
  await collect(page, 'pt-list');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  await page.locator('#focus .focus-more, #focus .lift-more').first().click().catch(() => {});
  await collect(page, 'pt-menu');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  save();
  // 서킷
  await page.locator('#focus .focus-back').click().catch(() => {});
  await page.clock.setSystemTime(new Date('2026-12-09T18:00:00+09:00'));
  await page.reload();
  await page.waitForSelector('.tabbar [role="tab"]');
  await tab(page, '내 정보');
  await page.locator('.coach-settings .coach-mode', { hasText: '혼자' }).click();
  await tab(page, '오늘');
  if (await page.locator('.start-cta', { hasText: '이어서' }).count()) { save(); return; }
  await page.locator('.circuit-swap-link').click().catch(() => {});
  await page.locator('.circuit-card').waitFor().catch(() => {});
  await collect(page, 'circuit-card');
  await page.locator('.circuit-choices-toggle').click().catch(() => {});
  await collect(page, 'circuit-card-open');
  await page.locator('.circuit-pick-open').click().catch(() => {});
  await collect(page, 'circuit-formats');
  await page.locator('dialog[open] .modal-close').first().click().catch(() => {});
  await page.locator('.circuit-start').click().catch(() => {});
  await page.waitForSelector('#focus:not([hidden])[data-phase="circuit-warm"]').catch(() => {});
  await collect(page, 'circuit-warm');
  await page.locator('.circuit-skip').click().catch(() => {});
  await page.waitForTimeout(300);
  await collect(page, 'circuit-next');
  save();
}
