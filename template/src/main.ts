// 先引入工具包：Pegboard 在页面加载完时只发一次连接消息，pegboard.js 一加载就开始等。
import { connect } from '@pegboard/kit';
import '@pegboard/kit/pegboard.css';
import './style.css';

const note = document.querySelector('textarea')!;
const status = document.querySelector('#status')!;
const button = document.querySelector<HTMLButtonElement>('#task')!;

const pegboard = await connect();
if (!pegboard) {
  // 浏览器直接打开时没有 Pegboard：页面照样能看，只是不能保存。
  status.textContent = '不在 Pegboard 里，不能保存。';
} else {
  // 保存的格式由插件自己定。这里只存一段文字；内容多了可以存 JSON，带上版本号，以后的版本负责读懂旧格式。
  note.value = (await pegboard.data.read()) ?? '';
  note.disabled = false;
  status.textContent = '';
  let timer = 0;
  note.addEventListener('input', () => {
    status.textContent = '';
    clearTimeout(timer);
    // 停顿一下再存。页面随时可能被关掉，不要等到关闭时才存。
    timer = window.setTimeout(async () => {
      try {
        await pegboard.data.write(note.value);
        status.textContent = '已保存';
      } catch (e) {
        status.textContent = `没有保存：${(e as Error).message}`;
      }
    }, 400);
  });

  // 耗时的工作报告给 Pegboard：它显示在任务列表里，用户离开页面或关窗时 Pegboard 会先看它。
  button.disabled = false;
  button.addEventListener('click', () => {
    button.disabled = true;
    const task = pegboard.task({ title: '演示任务', background: true, cancellable: true, percent: 0 });
    let percent = 0;
    const tick = window.setInterval(() => {
      percent += 20;
      if (percent < 100) return task.progress(percent);
      window.clearInterval(tick);
      task.done('演示完成');
      button.disabled = false;
    }, 600);
    task.oncancel = () => {
      window.clearInterval(tick);
      task.cancelled();
      button.disabled = false;
    };
  });
}
