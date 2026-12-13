import { connect } from '@pegboard/kit';
import '@pegboard/kit/pegboard.css';
import '../../../shared/context.ts';
import { createRoot } from 'react-dom/client';
import { Collection } from './Collection.tsx';
import { CollectionStore } from './storage.ts';
import './style.css';

const root = createRoot(document.getElementById('root')!);
async function load() {
  root.render(null); // Clear a previous error on retry. The empty mount already has a loading view.
  try {
    const host = await connect();
    if (!host) {
      root.render(<main className="notice" role="alert">未连接 Pegboard。请在工作台里关闭并重新打开收藏标签。</main>);
      return;
    }
    const store = await CollectionStore.open(host.data);
    root.render(<Collection store={store} />);
  } catch (e) {
    root.render(<main className="notice"><p role="alert">{e instanceof Error ? e.message : '未能读取收藏，原资料未改动。'}</p><button type="button" onClick={load}>重试</button></main>);
  }
}
void load();
