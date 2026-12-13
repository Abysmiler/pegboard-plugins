// Optional, offline: npm run build, then node kit/test/page-ui.mjs. Uses installed Playwright Core and Edge.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.PEGBOARD_PLAYWRIGHT_CORE || 'playwright-core');
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const p = await browser.newPage({ locale: 'zh-CN' });
  p.setDefaultTimeout(5000);
  // Only built files. Block the shared CSS URL too: kit fallbacks must work on their own.
  await p.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://localhost') return route.abort();
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<button>切换</button><style>iframe {display:block;border:0;width:100%;height:400px} iframe[hidden]{display:none}</style>' });
    if (!/^\/(template|plugins\/(collection|todo))\/dist\/(index\.html|assets\/[\w.-]+)$/.test(pathname)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL('../..' + pathname, import.meta.url)), headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const narrow = reducedMotion === 'reduce';
    await p.emulateMedia({ reducedMotion, colorScheme: narrow ? 'dark' : 'light' });
    await p.setViewportSize({ width: narrow ? 396 : 1296, height: 540 });
    for (const [dir, open, field] of [
      ['template', null, 'textarea'], ['plugins/todo', '.new-task', '.add input'], ['plugins/collection', '#find', '.query'],
    ]) {
      await p.goto('http://localhost/');
      await p.evaluate(dir => {
        const frame = document.createElement('iframe');
        frame.sandbox = 'allow-scripts';
        frame.src = `/${dir}/dist/index.html`;
        frame.onload = () => {
          const { port1, port2 } = new MessageChannel();
          let value = null;
          port1.onmessage = ({ data }) => {
            if (data.type !== 'pegboard:data') return;
            if (data.op === 'write') value = data.value;
            const reply = () => port1.postMessage({ type: 'pegboard:data-result', request: data.request, ok: true, value });
            if (dir !== 'template' && data.op === 'read') window.respond = reply;
            else reply();
          };
          frame.contentWindow.postMessage({ type: 'pegboard:connect' }, '*', [port2]);
        };
        document.body.append(frame);
      }, dir);
      const f = p.frameLocator('iframe');
      const input = f.locator(field);
      if (open) {
        await p.waitForFunction(() => window.respond !== undefined);
        const pending = f.getByRole('status');
        await pending.waitFor();
        assert.equal(await f.getByText(/^正在读取/).count(), 0, 'do not flash a second, tool-specific loading page');
        const caption = pending.getByText('正在打开…', { exact: true });
        assert.deepEqual(await caption.evaluate(el => {
          // Seek the CSS timeline, not the test runner's wall clock.
          const [animation] = el.getAnimations();
          animation.pause();
          return [0, 249, 250, 251].map(ms => {
            animation.currentTime = ms;
            return getComputedStyle(el).visibility;
          });
        }), ['hidden', 'hidden', 'visible', 'visible']);
        for (const forcedColors of ['none', 'active']) {
          await p.emulateMedia({ forcedColors });
          const [fill, shadow, forced] = await pending.evaluate(el => {
            const s = getComputedStyle(el, '::before');
            return [s.backgroundColor, s.boxShadow, matchMedia('(forced-colors: active)').matches];
          });
          assert.equal(forced, forcedColors === 'active');
          assert.equal(fill, forced ? (narrow ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)')
            : (narrow ? 'rgb(161, 161, 166)' : 'rgb(115, 115, 115)'));
          assert.match(shadow, /-12px .* 12px /);
        }
        await p.emulateMedia({ forcedColors: 'none' });
        await caption.waitFor();
        assert.equal(await f.locator('button:visible, input:visible').count(), 0);
        await p.evaluate(() => window.respond());
        await f.locator(open).waitFor();
        await pending.waitFor({ state: 'hidden' });
      }
      // A parent frame tick does not prove the sandbox was painted. Observe a full visibility cycle
      // from inside the frame so a very fast test cannot collapse the two switches into one paint.
      const page = f.locator('html');
      await page.evaluate(el => new IntersectionObserver(([entry]) => {
        el.dataset.visible = String(entry.isIntersecting);
      }).observe(el));
      const visible = on => f.locator(`html[data-visible=${on}]`).waitFor({ state: 'attached' });
      await visible(true);
      async function toggle(hidden) {
        await p.evaluate(hidden => {
          document.querySelector('button').focus();
          document.querySelector('iframe').hidden = hidden;
        }, hidden);
        await visible(!hidden);
      }
      if (open) await f.locator(open).click();
      await input.fill('ac');
      await input.press('ArrowLeft');
      assert.ok(await input.evaluate(el => {
        for (let n = el; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.opacity !== '1' || s.filter !== 'none' || s.animationName !== 'none' || s.transform !== 'none') return false;
        }
        return document.documentElement.scrollWidth <= innerWidth;
      }), 'opening the field does not animate the page or add horizontal overflow');
      await toggle(true); await toggle(false);
      await input.and(f.locator(':focus')).waitFor();
      await p.keyboard.press('b');
      assert.equal(await input.inputValue(), 'abc', 'resume at the caret, without clicking');
      await p.locator('button').focus();
      await p.locator('iframe').focus();
      await p.keyboard.press('d');
      assert.equal(await input.inputValue(), 'abdc', 'returning from a modal without hiding the frame');
      // Exercise the real built field in a controlled clip. In the second case it is entirely
      // inside the viewport but outside a scrollport, so checking only the viewport is not enough.
      for (const [mode, top] of [['viewport', '-200vh'], ['clipped', '60px'], ['partial', '24px']]) {
        const styles = await input.evaluate((el, top) => {
          const parent = el.parentElement;
          const saved = [parent.style.cssText, el.style.cssText];
          parent.style.cssText = 'position:fixed;left:20px;top:20px;width:240px;height:40px;overflow:clip;padding:0';
          if (top === '-200vh') parent.style.overflow = 'visible';
          el.style.cssText = `position:absolute;top:${top};left:8px;width:120px;height:30px;margin:0`;
          el.focus({ preventScroll: true });
          el.setSelectionRange(1, 1);
          return saved;
        }, top);
        const geometry = await input.evaluate(el => {
          const box = el.getBoundingClientRect(), clip = el.parentElement.getBoundingClientRect();
          return { active: document.activeElement === el, inView: box.top >= 0 && box.bottom <= innerHeight,
            overlap: box.bottom > clip.top && box.top < clip.bottom };
        });
        assert.deepEqual(geometry, { active: true, inView: mode !== 'viewport', overlap: mode === 'partial' });
        await toggle(true); await toggle(false);
        if (mode === 'partial') {
          await input.and(f.locator(':focus')).waitFor();
          await p.keyboard.press('e');
          assert.equal(await input.inputValue(), 'aebdc');
        } else {
          assert.ok(await p.locator('button').evaluate(el => el === document.activeElement), `${dir} ${mode} must not take focus`);
          await p.keyboard.press('x');
          await p.keyboard.press('Enter');
          assert.equal(await input.inputValue(), 'abdc');
        }
        await input.evaluate((el, [parent, field]) => {
          el.parentElement.style.cssText = parent;
          el.style.cssText = field;
        }, styles);
      }
      const other = f.locator('button:visible').first();
      await other.focus();
      await toggle(true); await toggle(false);
      assert.ok(await p.locator('button').evaluate(el => el === document.activeElement), 'do not refocus buttons');
      for (const state of ['disabled', 'readOnly', 'hidden', 'inert', 'remove']) {
        await input.focus();
        await toggle(true);
        await input.evaluate((el, state) => { if (state === 'remove') el.remove(); else el[state] = true; }, state);
        await toggle(false);
        assert.ok(await p.locator('button').evaluate(el => el === document.activeElement), state);
        if (state !== 'remove') await input.evaluate((el, state) => { el[state] = false; }, state);
      }
      if (dir === 'template') {
        const help = f.locator('#help');
        await f.locator('[popovertarget]').focus();
        await p.keyboard.press('Enter');
        await help.waitFor();
        assert.equal(await help.evaluate(el => getComputedStyle(el).animationDuration), narrow ? '0s' : '0.12s');
        await p.keyboard.press('Escape');
        await help.waitFor({ state: 'hidden' });
      }
      console.log('PASS', dir, reducedMotion, 'fallback, caret, focus boundaries and layout');
    }
  }
} finally { await browser.close(); }
