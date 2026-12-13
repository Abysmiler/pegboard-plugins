# 开发插件

从新建一个插件写起，到在 Pegboard 里边改边看、打包和发布。插件要遵守的规则见[接入约定](contract.md)。

## 准备

- 装 Node.js 22.2 或更新的版本，在仓库根目录运行 `npm install`。
- 从文件夹加载插件要用 Pegboard 的隔离试用版。没有隔离试用版时，每次改完打包，再用“从 ZIP 文件替换…”装上试。

## 新建一个插件

1. 复制 `template` 文件夹到 `plugins/<标识>`。标识按约定的规则起：小写字母开头，只用小写字母、数字和短横线。装上后不能改。
2. 改 `package.json` 里的 `name`，和 `public/pegboard.json` 里的 `id`、`name`、`category`。`id` 就是标识。
3. 在仓库根目录再运行一次 `npm install`，新文件夹就加入了工作区。

模板是一个不用框架的 TypeScript 页面，用 Vite 构建：一个能保存的便笺，一个演示任务的按钮。用 React 等框架的，参照 `plugins/todo`。

## 边写边看

1. 在仓库根目录运行 `npm run dev -w plugins/<标识>`。它构建到 `plugins/<标识>/dist`，代码改了自动重新构建。
2. 在 Pegboard 隔离试用版的“工具”页，点“安装插件 › 从文件夹加载…”，填 `dist` 文件夹的完整路径，比如 `C:\code\pegboard-plugins\plugins\my-plugin\dist`。Pegboard 直接运行这个文件夹，不复制文件，重启后还在。
3. 改完代码，等构建结束，在插件标签的“更多选项”里选“重新加载”。保存的数据不受影响。
4. 看报错：“更多选项 › 开发者工具”。控制台顶部的下拉框里，选地址以 `pegboard-plugin.localhost/dev/<标识>/` 开头的框架。
5. 在 Pegboard 的“设置 › 通用”里切换主题，看插件页面跟着变。
6. 不用了，在插件的“更多选项”里选“从列表移除”。文件夹和保存的数据都留着。

文件夹的检查和装好的包一样，只是不检查文件总数和总大小，打包时才查。页面只能读到 `dist` 里的文件，读不到它外面的，经过链接和联接点的也不行。

## 和 Pegboard 打交道

插件只通过消息和 Pegboard 打交道。工具包 `@pegboard/kit` 把这些消息包成了几个函数，类型见 `kit/pegboard.d.ts`：

~~~ts
import { connect } from '@pegboard/kit';
import '@pegboard/kit/pegboard.css';

const pegboard = await connect();             // 浏览器直接打开时是 null
const saved = await pegboard?.data.read();    // 这个插件保存的文本，最多 1 MiB
await pegboard?.data.write(JSON.stringify({ version: 1 }));
const task = pegboard?.task({ title: '导出', background: true, cancellable: false });
task?.done('已导出');
~~~

在入口模块里先引入工具包：Pegboard 在页面加载完时只发一次连接消息，工具包一加载就开始等。

`pegboard.css` 先引用 Pegboard 提供的共享样式（Pegboard 0.0.10 起），所以页面用的就是 Pegboard 界面的 Inter 字体，颜色、阴影、圆角和动效也和 Pegboard 一致，浅色和深色跟着 Pegboard 变。插件不用自己带字体。在更早的 Pegboard 里，或者用浏览器直接打开时，用工具包自带的备用值，字体是 Windows 的 Segoe UI。插件自己的样式用这些 `--pb-` 变量就行，变量表见接入约定的“Pegboard 提供的样式”。

几条限制：页面不能联网，不能读写电脑上的文件，`localStorage` 用不了，脚本不能内联，表单不会提交。回车要在 `keydown` 里自己处理，并跳过输入法确认候选词的那次（`isComposing`）。资源用相对路径，Vite 的 `base` 要设成 `'./'`（模板已经设好）。

## 连续操作和布局

这些是模板和本仓插件采用的页面做法，不是安装条件。旧插件可以保持原样，第三方插件也可以只选需要的部分。样例见 [模板](../template/index.html)。

- **首次读取只留一处提示。** 如果首屏依赖异步数据，可以像收藏和待办一样写 `<div id="root"></div><div class="pb-opening" role="status"><span>正在打开…</span></div>`。两个元素相邻，挂载点里面连空白也不要留。引入 `pegboard.css` 后，挂载点为空时显示三个静点；超过 250 毫秒才补文字，不延迟读取或展示。正文或错误直接填入挂载点，提示随即退出。不要再渲染“正在读取”或拿空页面当完成状态。能直接显示的页面不必用这套样式。
- **直接显示内容。** 打开页面、换分类、回到列表时，首帧就能读字、能输入。不要在父页和子列表叠加淡入、模糊或位移。保留选中、按下、键盘焦点和拖放位置。真正的浮层才给最外层加 `pb-layer`：原生 popover 打开或组件带 `data-entering` 时仅淡入 120 毫秒；关闭立即交还操作，减弱动效时直接显示。不要等动画结束再聚焦。
- **只续写还在编辑的字段。** 引入工具包前在 `<html>` 加 `data-pb-resume`，给需要续写的 `textarea`、文本或搜索输入框加 `data-pb-edit`。切回可见页面或焦点回到插件时，若没有新的焦点，工具包尝试聚焦仍在原处、可见且可编辑的字段，不滚动页面。字段必须与视口和各层滚动或裁剪区域都有共同可见部分；完全滚出后不再接焦，草稿留在原地，滚回后点击再写。不要给确认按钮或失焦即提交并销毁的控件加标记。工具包不复制文本、不恢复已销毁的页面，提交、取消、草稿和保存仍由插件决定。
- **留好滚动空间。** `pb-page` 给页面提供随可用宽度变化的 `--gutter` 和键盘焦点样式。把 `pb-scroll` 放在真正滚动的区域，预留滚动条位置；切换标签不要重建列表。让长标题用 `pb-copy` 换行，文字的阅读宽度单独限制，不缩短整行的点击、选中或拖放范围。
- **按插件得到的宽度排版。** 有侧栏时让它贴边。并排放得下时，详情从列表右侧分得空间，不要把标题和列表左边一起推走；放不下时让详情覆盖内容，关闭后回到原位置。断点和列宽按各自内容定，待办的尺寸不是通用要求。

在仓库根目录运行 `npm run build` 后，依次运行 `node kit/test/page-ui.mjs` 和 `node plugins/todo/test/list-ui.mjs`。两项可选实页测试使用已安装的 Edge 和 Playwright Core（可用 `PEGBOARD_PLAYWRIGHT_CORE` 指定模块路径）。前者断开共享样式，检查模板、收藏和待办的回退、宽窄窗、减弱动效、续写和不抢焦点，以及两插件的首屏提示和读完后的交接；后者检查待办的详情、长标题、输入和操作。打包后再实际切换标签、操作另一个插件、回到原插入点续写，检查滚动位置和提交结果。

## 检查和打包

- `npm run build -w plugins/<标识>`：类型检查，然后构建到 `dist`。
- `npm run pack -w plugins/<标识>`：构建后按 Pegboard 的规则检查 `dist`，写出 `plugins/<标识>/out/<标识>-<版本>.zip`，打出大小和 SHA-256。同一份文件打出来的 ZIP 字节完全相同。

构建时，Vite 把打进页面的第三方库的许可证写进 `dist/licenses.md`（模板已经设好 `build.license`），它会跟着进 ZIP。`public/` 里的 `LICENSE` 是 GPL-3.0 的全文，也跟着进 ZIP。从别处拷进源码的代码或图标不算依赖，不会写进 `licenses.md`：把它们的许可证放进 `public/`，并确认和本仓库的 GPL-3.0 兼容。

打好的 ZIP 在 Pegboard 里用“从 ZIP 文件安装…”装上，再试一遍。

## 发布

发布规则见接入约定的“标识和发布”。

1. 改 `public/pegboard.json` 里的 `version`，打包。
2. 在本仓库的 GitHub 发行版里发布：标签 `<标识>-v<版本>`，附件只放 `<标识>-<版本>.zip`。
3. 核对已上传附件的 SHA-256（Windows 可用 `Get-FileHash -Algorithm SHA256 -LiteralPath <附件>`）。按[接入约定](contract.md)的“官方目录格式 1”向 `catalog.json` 追加一条发行记录：名称、分类、版本和接入范围照抄这个 ZIP 里的清单，指纹用小写。即使新版改名，也保留旧记录，不用新构建的同名包代替已发布的附件。
4. 在仓库根目录跑 `npm test` 检查目录；发行版和目录都上线后，再在隔离版的“官方插件…”里试真实安装。

## 仓库里的命令

| 命令 | 做什么 |
|---|---|
| `npm install` | 装依赖，把 `kit`、`template` 和 `plugins/*` 连成一个工作区 |
| `npm test` | 工具包的测试：检查规则、打包、和 Pegboard 的消息往来 |
| `npm run build` | 构建全部插件 |
| `node kit/pack.mjs <文件夹>` | 检查并打包任意一个构建好的插件文件夹 |
