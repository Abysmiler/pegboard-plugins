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
