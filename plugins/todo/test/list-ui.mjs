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
  page.setDefaultTimeout(5000);
  const button = name => page.getByRole('button', { name, exact: true });
  const addButton = button('添加任务'), searchButton = button('搜索任务');
  const add = page.getByRole('textbox', { name: '添加任务' });
  const search = page.getByRole('searchbox', { name: '搜索任务' });
  const focused = el => el.and(page.locator(':focus')).waitFor();
  const row = page.getByRole('row').filter({ hasText: '归还图书' });
  const tag = page.locator('.add .tag');
  const paint = el => el.evaluate(n => [getComputedStyle(n).backgroundColor, getComputedStyle(n).boxShadow]);
  const nav = page.getByRole('navigation', { name: '列表' });
  const view = name => nav.getByRole('button', { name: new RegExp('^' + name) }).click();
  const close = button('关闭详情');

  await addButton.waitFor();
  assert.ok(!await add.isVisible() && !await search.isVisible());
  await addButton.click();
  await focused(add);
  await add.fill('归还图书');
  for (const key of ['Enter', 'Escape']) await add.dispatchEvent('keydown', { key, keyCode: 229, isComposing: true });
  assert.equal(await add.inputValue(), '归还图书');
  assert.equal(await row.count(), 0);
  await add.press('Enter');
  await row.waitFor();
  assert.equal(await tag.count(), 0);
  assert.deepEqual(await paint(row), ['rgba(0, 0, 0, 0)', 'none']);
  await add.press('Tab');
  await row.and(page.locator('[data-focus-visible]')).waitFor();
  assert.equal(await row.evaluate(n => getComputedStyle(n).outlineStyle), 'solid');
  await close.click();

  // The empty input must not collapse and move the row between mouse down and up.
  await page.keyboard.press('Control+n');
  await focused(add);
  await row.hover();
  await row.and(page.locator('[data-hovered]')).waitFor();
  const hover = await paint(row);
  assert.notEqual(hover[0], 'rgba(0, 0, 0, 0)');
  await row.getByText('归还图书').click();
  await close.waitFor();
  await page.mouse.move(0, 0);
  await row.and(page.locator('[data-selected]:not([data-hovered])')).waitFor();
  assert.notEqual((await paint(row))[0], hover[0]);
  await close.click();

  await page.keyboard.press('Control+n');
  await focused(add);
  await add.fill('还没写完');
  await add.press('Control+f');
  await focused(search);
  assert.ok(!await add.isVisible());
  await search.fill('找不到的内容');
  await page.getByText('没有找到', { exact: true }).waitFor();
  await search.press('Escape');
  await focused(searchButton);
  await row.waitFor();
  await addButton.click();
  await focused(add);
  assert.equal(await add.inputValue(), '还没写完');
  await add.fill('');
  await add.press('Escape');
  await focused(addButton);
  assert.ok(!await add.isVisible());

  for (const [name, hint] of [['计划', '今天'], ['重要', '重要']]) {
    await view(name);
    assert.ok(!await add.isVisible());
    await addButton.click();
    await focused(add);
    assert.equal(await tag.innerText(), hint);
    await add.press('Escape');
    await focused(addButton);
  }
  await view('已完成');
  assert.equal(await addButton.count(), 0);
  await view('今天');
  // Extra space belongs after the list and details, not before the sidebar or heading.
  async function checkLayout(width, open) {
    const layout = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const side = rect('.side'), head = rect('.head'), main = rect('.main');
      const detail = document.querySelector('.detail')?.getBoundingClientRect();
      return { left: side.left, gap: head.left - side.right, listGap: rect('.rows').left - side.right,
        line: head.width, end: main.right, detail: detail?.left };
    });
    assert.equal(layout.left, 0, `sidebar at ${width}`);
    assert.ok(layout.gap >= 32 && layout.gap <= 48, `heading gap at ${width}: ${layout.gap}`);
    assert.equal(layout.listGap, layout.gap);
    assert.ok(layout.line <= 788, `reading width at ${width}`);
    if (!open) assert.equal(layout.detail, undefined);
    else if (width >= 1200) assert.equal(layout.detail, layout.end);
    else assert.ok(layout.detail < layout.end);
    return layout.gap;
  }
  for (const width of [2560, 1920, 1200, 1199, 960]) {
    await page.setViewportSize({ width, height: 800 });
    const gap = await checkLayout(width, false);
    await row.getByText('归还图书').click();
    await close.waitFor();
    assert.equal(await checkLayout(width, true), gap);
    await close.click();
    assert.equal(await checkLayout(width, false), gap);
  }
  await page.setViewportSize({ width: 380, height: 420 });
  const drawer = button('列表');
  await drawer.focus();
  await drawer.press('Shift+Tab');
  assert.ok(!await page.evaluate(() => document.activeElement?.closest('.side') != null));
  await drawer.click();
  await nav.locator(':focus').waitFor();
  await page.keyboard.press('Escape');
  await focused(drawer);
  assert.ok(!await nav.isVisible());
  await drawer.click();
  await view('计划');
  await focused(drawer);
  await drawer.click();
  await nav.locator(':focus').waitFor();
  await page.setViewportSize({ width: 960, height: 660 });
  await addButton.click();
  await focused(add);
  await add.fill('长标题'.repeat(80));
  await add.press('Enter');
  await add.press('Escape');
  await focused(addButton);
  await page.setViewportSize({ width: 380, height: 420 });
  await page.getByText('长标题'.repeat(80)).waitFor();
  assert.ok(await page.locator('.scroll').evaluate(n => n.scrollWidth <= n.clientWidth));
  console.log('PASS todo: row states, first click after adding, shortcuts, drafts, IME, add hints, drawer and wrapping');
} finally { await browser.close(); }
