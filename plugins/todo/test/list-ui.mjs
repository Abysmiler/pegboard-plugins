// Optional browser check: node plugins/todo/test/list-ui.mjs [built-plugin-directory].
// Uses an existing Playwright Core installation (PEGBOARD_PLAYWRIGHT_CORE) and Edge.
// Serve only the local build; standalone mode keeps these tasks in memory.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const build = process.argv[2] ? path.resolve(process.argv[2]) : fileURLToPath(new URL('../dist/', import.meta.url));
const { chromium } = createRequire(import.meta.url)(process.env.PEGBOARD_PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://todo.invalid' || !/^\/(?:index\.html|assets\/[\w.-]+)$/.test(pathname)) return route.abort();
    return route.fulfill({ path: path.join(build, pathname.slice(1)) });
  });
  await page.goto('http://todo.invalid/index.html');
  const add = page.getByRole('textbox', { name: '添加任务' });
  const row = page.getByRole('row').filter({ hasText: '归还图书' });
  const tag = page.locator('.add .tag');
  const paint = el => el.evaluate(n => [getComputedStyle(n).backgroundColor, getComputedStyle(n).boxShadow]);
  await add.fill('归还图书');
  await add.press('Enter');
  await row.waitFor();
  assert.equal(await tag.count(), 0);
  assert.deepEqual(await paint(row), ['rgba(0, 0, 0, 0)', 'none']);
  await add.press('Tab');
  await row.and(page.locator('[data-focus-visible]')).waitFor();
  assert.notEqual((await paint(row))[1], 'none');
  await page.getByRole('button', { name: '关闭详情' }).click();
  await add.click();
  await row.hover();
  await row.and(page.locator('[data-hovered]')).waitFor();
  assert.notEqual((await paint(row))[0], 'rgba(0, 0, 0, 0)');
  await row.getByText('归还图书').click();
  await page.mouse.move(0, 0);
  await row.and(page.locator('[data-selected]:not([data-hovered])')).waitFor();
  assert.notEqual((await paint(row))[1], 'none');
  await page.getByRole('button', { name: '关闭详情' }).click();
  const nav = page.getByRole('navigation', { name: '列表' });
  for (const [view, hint] of [['计划', '今天'], ['重要', '重要']]) {
    await nav.getByRole('button', { name: new RegExp('^' + view) }).click();
    assert.equal(await tag.innerText(), hint);
  }
  console.log('PASS todo: plain rows, keyboard focus, hover, selection and contextual add hints');
} finally { await browser.close(); }
