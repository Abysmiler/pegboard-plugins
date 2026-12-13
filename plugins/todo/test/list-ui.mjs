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
  await page.setViewportSize({ width: 2560, height: 1392 });
  const message = await page.locator('.empty p').boundingBox();
  assert.ok(Math.abs(message.x + message.width / 2 - 1248) < 1);
  await page.setViewportSize({ width: 1280, height: 800 });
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
  await focused(row);
  await row.dispatchEvent('keydown', { key: 'Escape', keyCode: 229, isComposing: true });
  assert.ok(await close.isVisible(), 'composing Esc leaves the selected task alone');
  await page.keyboard.press('Escape');
  await close.waitFor({ state: 'detached' });
  await focused(row);
  assert.equal(await row.getAttribute('data-selected'), null);
  await row.getByText('归还图书').click();
  await close.waitFor();
  await row.getByText('归还图书').click();
  assert.ok(await close.isVisible(), 'a second click does not deselect the task');
  const title = page.getByRole('textbox', { name: '任务名', exact: true });
  await title.fill('归还图书草稿');
  await title.dispatchEvent('keydown', { key: 'Escape', keyCode: 229, isComposing: true });
  assert.equal(await title.inputValue(), '归还图书草稿');
  await title.press('Escape');
  assert.equal(await title.inputValue(), '归还图书');
  assert.ok(await close.isVisible(), 'cancelling an edit is not closing a task');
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
  // The header and detail panel share the same outer edges on wide screens.
  async function layout() {
    return page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const side = rect('.side'), head = rect('.head'), list = rect('.rows'), task = rect('.row');
      const detail = document.querySelector('.detail')?.getBoundingClientRect();
      const title = rect('.row-title'), facts = rect('.facts');
      return { side: [side.x, side.width], starts: [head.x, list.x, rect('.check').x, title.x],
        width: head.width, listWidth: list.width, rowWidth: task.width, end: head.right,
        detail: detail && [detail.x, detail.width], factsGap: facts.x - title.right };
    });
  }
  for (const [width, x, span, pane] of [[2560, 400, 1696, 432], [2240, 360, 1508, 408],
    [1920, 320, 1320, 384], [1200, 232, 788, 372], [1199, 232, 788, 372], [960, 232, 696, 372]]) {
    await page.setViewportSize({ width, height: 800 });
    const closed = await layout();
    assert.deepEqual(closed.side, [0, 200]);
    assert.deepEqual(closed.starts.slice(0, 2), [x, x]);
    assert.equal(closed.width, span);
    await row.getByText('归还图书').click();
    await close.waitFor();
    const open = await layout();
    assert.deepEqual(open.starts, closed.starts);
    for (const state of [closed, open]) {
      assert.equal(state.listWidth, state.width);
      assert.ok(state.rowWidth >= state.width);
      if (width >= 1920) assert.ok(state.factsGap >= 8 && state.factsGap <= 24);
    }
    if (width >= 1920) assert.deepEqual(open.detail, [closed.end - pane, pane]);
    if (width >= 1200) assert.equal(open.detail[0] - open.end, 32);
    else assert.deepEqual(open.detail, [width - pane, pane]);
    await close.click();
    assert.deepEqual(await layout(), closed);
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
  await page.setViewportSize({ width: 1920, height: 1032 });
  const long = page.getByText('长标题'.repeat(80));
  const box = await long.boundingBox();
  assert.ok(box.width <= 760 && box.height > 22);
  assert.ok(await long.evaluate(n => n.scrollWidth <= n.clientWidth && n.scrollHeight <= n.clientHeight));
  await page.setViewportSize({ width: 380, height: 420 });
  await long.waitFor();
  assert.ok(await page.locator('.scroll').evaluate(n => n.scrollWidth <= n.clientWidth));
  await page.setViewportSize({ width: 1280, height: 800 });
  await button('新建清单').click();
  const listName = page.getByRole('textbox', { name: '清单名称' });
  await listName.fill('中文草稿');
  await listName.dispatchEvent('keydown', { key: 'Escape', keyCode: 229 });
  assert.ok(await listName.isVisible());
  await listName.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  assert.equal(await listName.inputValue(), '中文草稿');
  await listName.press('Escape');
  await listName.waitFor({ state: 'detached' });
  await view('今天');
  await addButton.click();
  await add.fill('任务乙');
  await add.press('Enter');
  await add.press('Escape');
  const other = page.locator('.row').filter({ hasText: '任务乙' });
  const menu = page.getByRole('menu', { name: '任务：任务乙' });
  const context = () => other.locator('.row-title').click({ button: 'right' });
  await context();
  await menu.waitFor();
  assert.ok(!await close.isVisible(), 'right click must not open details');
  await page.keyboard.press('Escape');
  await row.locator('.row-title').click();
  const focusedRow = page.locator('.row[aria-selected=true]');
  const original = await focusedRow.getAttribute('data-key');
  const edit = async (field, input) => {
    await field.fill(input);
    await field.evaluate(el => el.setSelectionRange(1, 3, 'backward'));
    await context();
    await menu.waitFor();
    assert.equal(await field.inputValue(), input);
    await other.and(page.locator('[data-context]')).waitFor();
    assert.equal(await focusedRow.getAttribute('data-key'), original);
    await page.keyboard.press('Escape');
    await focused(field);
    assert.deepEqual(await field.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]), [1, 3, 'backward']);
  };
  await edit(title, '归还图书  新');
  assert.equal(await focusedRow.locator('.row-title').textContent(), '归还图书 新');
  await page.keyboard.type('X');
  assert.equal(await title.inputValue(), '归X书  新');
  await title.press('Escape');
  assert.equal(await title.inputValue(), '归还图书 新', 'field Escape returns to the menu save');
  const addStep = page.getByRole('textbox', { name: '添加步骤' });
  const step = page.getByRole('textbox', { name: '步骤', exact: true });
  await edit(addStep, '未添加步骤');
  assert.equal(await step.count(), 0);
  await addStep.press('Enter');
  await edit(step, '保存  步骤');
  await page.keyboard.type('X');
  assert.equal(await step.inputValue(), '保X 步骤');
  await step.press('Escape');
  assert.equal(await step.inputValue(), '保存 步骤');
  for (const field of [title, step]) {
    const saved = await field.inputValue();
    await edit(field, '    ');
    await field.press('Escape');
    assert.equal(await field.inputValue(), saved);
    await field.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
    await edit(field, '组词中');
    await field.evaluate(el => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await field.press('Escape');
    assert.equal(await field.inputValue(), saved);
    await field.press('Control+d');
    await field.press('Delete');
    assert.equal(await focusedRow.getAttribute('data-key'), original);
    assert.equal(await focusedRow.and(page.locator('.done')).count(), 0);
    await field.fill(saved);
  }
  await title.focus();
  await context();
  await menu.getByText('标为重要').click();
  await menu.waitFor({ state: 'hidden' });
  await button('取消重要：任务乙').waitFor();
  assert.equal(await title.inputValue(), '归还图书 新');
  await context();
  await menu.getByText('选择日期…').click();
  const picker = page.getByRole('dialog', { name: '选择日期' });
  await picker.waitFor();
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden' });
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  await focused(title);
  await close.click();
  await context();
  await menu.waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await menu.waitFor({state:'detached'});
  await context();
  await menu.getByText('删除').click();
  await other.waitFor({state:'detached'});
  await button('撤销').click();
  await other.waitFor();
  console.log('PASS todo: row states, first click after adding, shortcuts, drafts, IME, add hints, drawer, wide layout and wrapping');
} finally { await browser.close(); }
