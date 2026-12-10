// pegboard.js 的类型。接入约定见 docs/contract.md。

/** Pegboard 回的错误码：`busy` 稍后可以重试，`too-large` 超过 1 MiB，`invalid` 请求不对，`storage` 本机读写失败。 */
export class PegboardError extends Error {
  readonly code: 'busy' | 'too-large' | 'invalid' | 'storage' | string;
  constructor(code: string, message: string);
}

/** 开始任务时说明的事。 */
export interface TaskInit {
  /** 任务名，1～40 个字符，比如“导出视频”。 */
  title: string;
  /** true：离开页面、窗口收进托盘时照常进行。false：要留在页面上，用户离开时 Pegboard 先请他等。 */
  background: boolean;
  /** true：Pegboard 可以请插件取消，收到时调用 `oncancel`。 */
  cancellable: boolean;
  /** 开始时的进度 0～100；不写表示不知道。 */
  percent?: number | null;
}

/** 一个耗时任务。结束只算第一次。 */
export interface Task {
  readonly id: number;
  readonly running: boolean;
  /** 用户在 Pegboard 里点了取消。收到后尽快停下，再调用 `cancelled()`。 */
  oncancel: (() => void) | null;
  /** 进度 0～100；null 表示不知道。 */
  progress(value: number | null): void;
  /** 改任务名。 */
  rename(title: string): void;
  /** 做完了，可以附一句话（1～80 个字符），比如“已导出 3 个文件”。 */
  done(note?: string): void;
  /** 失败了，可以附上原因。 */
  fail(note?: string): void;
  /** 按用户的要求停下了。 */
  cancelled(note?: string): void;
}

export interface Pegboard {
  /** 每个插件一份文本，最多 1 MiB。格式由插件定，比如 JSON。 */
  data: {
    /** 读出保存的文本；从没保存过是 null。 */
    read(): Promise<string | null>;
    /** 整份替换保存的文本。写进磁盘后才完成；失败时抛出 PegboardError，不要显示成已保存。 */
    write(value: string): Promise<void>;
  };
  /** 开始一个要 Pegboard 知道的耗时任务。一个页面同时最多 8 个运行中的任务。 */
  task(init: TaskInit): Task;
}

/**
 * 连上 Pegboard。在 Pegboard 里得到一个连接；不在 Pegboard 里（浏览器直接打开）或 `timeout` 毫秒（默认 5000）内没等到，
 * 得到 null。多次调用得到同一个连接。
 */
export function connect(options?: { timeout?: number }): Promise<Pegboard | null>;
