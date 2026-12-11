# Pegboard 插件接入约定

Pegboard 是一个 Windows 个人工作台，功能都做成插件。插件是构建好的静态网页，装进 Pegboard 后在一个标签页里运行，通过消息和 Pegboard 打交道。本文写给插件作者：包怎么组成、Pegboard 怎么检查和安装它，以及页面能用哪些消息。

接入约定有自己的版本号，和 Pegboard 的版本分开编。现在是约定 1。文中括号里的版本号是 Pegboard 开始支持这一项的版本，比如“（0.0.5）”。写插件时可以直接从 [template](../template) 开始，[开发说明](develop.md)讲了从新建到发布的步骤。

## 一个插件包里有什么

Pegboard 运行构建好的静态页面，不编译源码，也不要求插件用哪种框架。插件包是一个 ZIP，根目录放 `pegboard.json`（清单），再加上它指向的 HTML 页面和页面要用的文件。清单是 UTF-8 编码的 JSON：

~~~json
{
  "id": "my-plugin",
  "name": "我的插件",
  "version": "0.1.0",
  "category": "工具",
  "contract": {
    "min": 1,
    "max": 1
  },
  "entry": "index.html"
}
~~~

| 字段 | 约束 |
|---|---|
| `id` | 插件的标识。以小写英文字母开头，只用小写字母、数字和短横线，最长 64 字节。它不是文件名，也不是显示名。固定到 Dock 的位置和保存的数据都按它存，所以装上后不要改。 |
| `name`、`category` | 名称和默认分类，支持中文。名称最多 80 个字符，分类最多 40 个字符，不能为空，首尾不留空格。 |
| `version` | 给用户核对的版本，最多 32 字节，只用英文字母、数字和 `.-+`。Pegboard 不用它判断兼容。 |
| `contract` | 插件支持的接入约定范围，`min`、`max` 都含在内，是非负整数。要和 Pegboard 支持的范围有重合，插件才能运行。 |
| `entry` | 入口页面在包里的相对路径，以小写 `.html` 结尾，大小写和包里的文件名一致。不接受网址或磁盘路径。 |

清单只能有上面这几个字段，多了少了都不行。新字段只会随新的约定版本一起加，见后面的“兼容”。

**包的限制。** 压缩方式用 Store 或 Deflate，不加密，不带符号链接。整个 ZIP 不超过 16 MiB，最多 512 个文件；单个文件不超过 8 MiB，解压后合计不超过 32 MiB，清单不超过 16 KiB。包里的路径用正斜杠分隔，每一段最多 100 字节，整个路径最多 240 字节。文件名只用英文字母、数字、点、下划线和短横线，不能用 Windows 的保留名（`CON`、`NUL`、`COM1` 等），不能以点结尾，不能有 `.` 或 `..` 段，也不能有只差大小写的两个名字。显示的文字不受这些限制。

**页面。** HTML 用相对路径加载包里的文件，路径不能以 `/` 开头。脚本放在单独的 `.js` 或 `.mjs` 文件里，比如 `<script type="module" src="./app.js">`，页面里不能写内联脚本。样式可以内联。页面能用相对路径读包里的文件（比如一个 JSON），但不能访问网络、别的插件或 Pegboard 自己的文件。页面在一个隔离的框架里运行，没有自己的来源，`localStorage`、IndexedDB 和 Cookie 都用不了，要保存的内容用下面的“保存数据”。表单不会提交（框架没有 `allow-forms`），`submit` 事件也不会触发，回车之类的操作在 `keydown` 里自己处理。输入中文时，确认候选词的那次回车 `isComposing` 为真，不要当成提交。页面里可以用 HTML5 拖放（0.0.9 起；更早的 Pegboard 里拖动开始不了）。用户把文件拖进页面时，插件能读到文件的名字和内容，拿不到它在电脑上的路径；没有处理拖放的地方，拖进来的文件什么也不会发生。从页面往外拖，可以拖出文字，拖不出文件。

**打包。** 在本仓库里用工具包打包：

~~~powershell
node kit/pack.mjs plugins/my-plugin/dist
~~~

它先按上面的规则检查文件夹，再写出 `out/<标识>-<版本>.zip`，最后打出文件大小和 SHA-256。同一份文件打出来的 ZIP 字节完全相同。也可以用 Windows 自带的 `tar.exe -acf` 打包，它写的路径是正斜杠；有些旧版 PowerShell 的压缩命令写的是反斜杠，Pegboard 会拒绝。只打包构建好的文件，不要把源码工程一起打进去。

## 用户怎么安装

用户在 Pegboard 的“工具”页点“安装插件”，选“从 ZIP 文件安装…”或“从 GitHub 安装…”。

- 安装前先显示名称、版本、来源、分类和标识，这时不运行包里的任何代码。用户确认后，才装上刚才检查的那份字节。
- 标识已经装过的，进入替换：确认前能看到已装和待装的版本，以及两边的来源。来源变了（本机 ZIP 和 GitHub 之间，或换了仓库）会单独提醒。替换不改固定位置，也不动保存的数据。
- 包有问题、和当前 Pegboard 不兼容或用户取消时，原来的安装不变。

**从 GitHub 安装（0.0.4）。** 把打好的 ZIP 作为附件上传到公开仓库的发行版（Release）。用户贴仓库链接时，Pegboard 取最新的正式发行版；贴发行版链接（`…/releases/tag/<标签>`）或附件的下载链接时，只取那一个版本。只认 `.zip` 附件，GitHub 自动生成的源码压缩包不算。一个发行版有多个 ZIP 时让用户选，超过 16 MiB 的不能选。所以一个发行版只放一个插件 ZIP。一个仓库发布多个插件时，仓库链接取到的可能是别的插件，要贴发行版链接。

Pegboard 匿名访问 GitHub，不支持私有仓库，不保存令牌，受 GitHub 的访问频率限制。它默认走 Windows 的系统代理，用户也可以在“设置”里填一个代理。

## 保存数据（0.0.3，可选）

每个插件有一份 UTF-8 文本，最多 1 MiB，按标识保存。存什么格式、什么时候存、新版本怎么读旧数据，都由插件决定；Pegboard 不解析内容。卸载插件不删这份数据，兼容的版本装回来还能读到；只有用户明确选“清除本地数据”时才删。

页面加载完时，Pegboard 给页面发一条 `{type:'pegboard:connect'}` 消息，消息带一个私有的 MessagePort。之后的保存和任务都走这个端口。用工具包的话：

~~~js
import { connect } from '@pegboard/kit';

const pegboard = await connect();      // 不在 Pegboard 里时是 null
const text = await pegboard.data.read(); // 从没保存过是 null
await pegboard.data.write(JSON.stringify({ version: 1, items: [] }));
~~~

`connect()` 要在入口模块里尽早调用，或者至少尽早引入工具包：连接消息只发一次，工具包一加载就开始等。不用工具包时，直接收发这些消息：

| 通过端口发送 | 回复 |
|---|---|
| `{type:'pegboard:data', request:1, op:'read'}` | `{type:'pegboard:data-result', request:1, ok:true, value}`。从没保存过时 `value` 是 `null`，保存过空字符串时是 `''`。 |
| `{type:'pegboard:data', request:2, op:'write', value:'…'}` | 写进磁盘后才回 `ok:true`。失败时 `ok:false` 加错误码，页面不要显示成已保存。 |

请求号是正的安全整数，每次换一个新的。等上一条回复到了再发下一条。错误码有四种：`busy` 表示稍后可以重试，`too-large` 表示超过 1 MiB，`invalid` 表示请求格式不对，`storage` 表示本机读写没有成功。工具包会排队发送，遇到 `busy` 稍等再试。

同一个标识在同一台电脑上一次只有一个页面在运行。页面随时可能被隐藏、关闭或重新创建：用户替换、更新、清除或卸载插件时，Pegboard 会先关掉它的页面。所以内容一改就存，不要等停顿，也不要等页面关闭时才存。页面关闭前已经发出的写入，Pegboard 会先写完，再关页面、换新版本或让新页面读取（0.0.9）。工具包收到写入请求时，如果前面没有请求在等，当场就发出去。

## 任务报告（0.0.5，可选）

只有需要 Pegboard 知道的耗时工作才报告，比如导出、下载、批量处理。Pegboard 会做这几件事：
- 在任务列表里显示进度和结果，结束时发通知；
- 用户离开页面、关窗或退出时先看有没有任务；
- 有任务在运行时，不让替换、更新、清除或卸载这个插件。

不需要后台工作的插件不用报告。用工具包：

~~~js
const task = pegboard.task({ title: '导出视频', background: true, cancellable: true, percent: 0 });
task.progress(40);
task.oncancel = () => { stop(); task.cancelled(); };
task.done('已导出 3 个文件');
~~~

对应的消息走同一个端口。一个任务先发一条 `running`，进度变了可以再发，结束时发一次结果：

~~~js
port.postMessage({ type: 'pegboard:task', task: 1, state: 'running', title: '导出视频', background: true, cancellable: true, percent: 0 });
port.postMessage({ type: 'pegboard:task', task: 1, state: 'running', percent: 40 });
port.postMessage({ type: 'pegboard:task', task: 1, state: 'done', note: '已导出 3 个文件' });
~~~

| 字段 | 约束 |
|---|---|
| `task` | 正的安全整数。同一个页面里，新任务的编号要比之前的都大。页面重新打开后可以从 1 开始。 |
| `state` | `running`、`done`、`failed` 或 `cancelled`。任务从 `running` 开始；结束只算第一次，之后这个编号的消息都被忽略。 |
| `title` | 第一条 `running` 必填，1～40 个字符，不能有换行等控制字符。之后的 `running` 可以改它。 |
| `background` | 第一条必填。`true`：离开页面、窗口收进托盘时任务照常进行。`false`：任务要留在页面上，用户离开这个插件或关窗时，Pegboard 请他先等任务结束。 |
| `cancellable` | 第一条必填。是 `true` 时，Pegboard 才会发取消请求。 |
| `percent` | 可选，0～100，显示时取整数。不带表示不知道进度；之后的 `running` 不带就沿用上次的，发 `null` 清掉。 |
| `note` | 可选，只在结束时有效，1～80 个字符，比如“已导出 3 个文件”或失败原因。Pegboard 原样显示，不要放用户内容、文件路径或凭据。 |

一个页面同时最多 8 个运行中的任务，多出来的被忽略。格式不对的消息整条忽略，Pegboard 不回错误，开发时对着任务列表核对。页面自己导航走了，或者被 Pegboard 关掉时，还没结束的任务记为“已中断”。

**取消。** Pegboard 发 `{type:'pegboard:cancel', task: 1}`，只发给声明了可以取消、还在运行的任务，而且一定是用户自己选的：在任务列表点“取消任务”，在离开提示里选取消，或者确认退出。收到后尽快停下，再发 `state:'cancelled'`。来不及停、已经做完的，照实发 `done` 或 `failed`。收到结束消息之前，Pegboard 一直显示“正在取消…”。用户确认退出 Pegboard 时，最多等 3 秒，之后不管插件有没有回应都会退出。

## 浅色和深色（0.0.9，可选）

插件页面的 `prefers-color-scheme` 和 Pegboard 的主题一致：用户在“设置 › 通用”的主题里选浅色或深色，插件页面就是浅色或深色；选“跟随系统”时和 Windows 一致。要跟着变，用这个媒体查询写两套颜色，并声明 `color-scheme: light dark`，让滚动条和表单控件也跟着变。工具包的 `pegboard.css` 已经这样做了，变量的颜色和 Pegboard 一致，见“Pegboard 提供的样式”。不用这个媒体查询的插件保持自己的配色。更早的 Pegboard 里，这个媒体查询跟的是 Windows。

## Pegboard 提供的样式（0.0.10，可选）

Pegboard 给插件页面提供一份共享样式：`http://pegboard-plugin.localhost/shared/pegboard.css`。引用以后，页面的字体、颜色、阴影、圆角和动效都和 Pegboard 一致，插件不用自己带字体。这个做法和 VS Code 一样：VS Code 把主题颜色和编辑器字体做成 CSS 变量交给扩展的网页。

这份样式里有：
- **字体**：Pegboard 界面用的 Inter（拉丁字母和数字）。中文用 Windows 自带的 Noto Sans SC 或微软雅黑。字体文件在同一目录的 `inter.woff2`，样式表自己会引用它。
- **变量**：见下表。
- **主题**：浅色和深色两套，跟着 `prefers-color-scheme` 切换，见“浅色和深色”。系统要求高对比度（`prefers-contrast: more`）时，只有滚动条变深，其他颜色不变，插件要自己适配高对比度。

| 变量 | 用途 |
|---|---|
| `--pb-font`、`--pb-mono` | 正文字体和等宽字体 |
| `--pb-bg`、`--pb-surface`、`--pb-tile` | 页面底色、卡片、图块 |
| `--pb-ink`、`--pb-ink2`、`--pb-ink3`、`--pb-sub`、`--pb-faint` | 文字，从深到浅 |
| `--pb-line`、`--pb-hover`、`--pb-press`、`--pb-edge` | 分隔线、悬停、按下、描边 |
| `--pb-blue`、`--pb-blue-soft`、`--pb-dot` | 强调色、浅强调色、提醒用的小红点 |
| `--pb-pri`、`--pb-pri-ink`、`--pb-scrim` | 深色按钮的底色和文字、遮罩 |
| `--pb-scroll`、`--pb-scroll-hover` | 滚动条 |
| `--pb-lift`、`--pb-float`、`--pb-button-shadow` | 卡片、浮层和按钮的阴影 |
| `--pb-radius-card`、`--pb-radius-control` | 卡片和控件的圆角 |
| `--pb-dur-*`、`--pb-ease-*` | 动效的时长和曲线，有 `pop`（出现）、`smooth`（较大的移动）、`quick`（短的移动和消失）和 `tint`（颜色）四种，比如 `transition: opacity var(--pb-dur-pop) var(--pb-ease-pop)` |

用工具包时什么都不用做：`pegboard.css` 第一行就引用了这份样式。不用工具包时，把它放在第一个样式表的位置：

~~~html
<link rel="stylesheet" href="http://pegboard-plugin.localhost/shared/pegboard.css">
~~~

页面能从 Pegboard 加载的只有这两个文件，Pegboard 的其他文件照样加载不了。更早的 Pegboard 没有这份样式，引用会失败，开发者工具里会有一条报错。页面在那种情况下也要能正常显示，所以变量要有备用值；工具包的 `pegboard.css` 已经写好了。

在接入约定 1 里，这些变量只会增加，不会改名或删除。它们的值跟着 Pegboard 走，比如以后加了字体设置，变的就是 `--pb-font`。所以引用变量，不要把具体的颜色值抄进插件。

## 被 Pegboard 占用的组合键（0.0.6，0.0.8 增加三个）

不管焦点在哪个页面，下面这些组合键都先由 Pegboard 处理，插件页面收不到，和浏览器里一样：

- 重新加载和前进后退：F5、Ctrl+R、Ctrl+Shift+R、Alt+←、Alt+→。
- 标签：Ctrl+Tab、Ctrl+Shift+Tab、Ctrl+PgDn、Ctrl+PgUp、Ctrl+W、Ctrl+F4、Ctrl+1。
- 0.0.8 起：Ctrl+P 和 Ctrl+T 打开命令面板，Ctrl+, 打开设置。

别的按键照常交给插件。

## 兼容

Pegboard 升级时继续支持旧的约定。必须中断兼容时，升级前会列出受影响的插件，用户可以留在当前版本。

**怎么判断能不能运行（0.0.7）。** 清单里的 `contract` 是插件支持的约定范围，每个 Pegboard 也声明自己支持的范围。两个范围有重合，插件就能运行。用户升级 Pegboard 前，Pegboard 会对照已装的插件，列出升级后打不开的。升级后范围不重合的插件仍然留着，标成“不兼容”，不能打开，数据和固定位置都保留，装上支持新范围的版本就能恢复。所以 `max` 写到你实际验证过的最高版本。

**要更新的 Pegboard（0.0.9）。** 清单要的约定比当前 Pegboard 新（`min` 大于它支持的最高版本）时，安装和打开都提示“这个插件需要更新版本的 Pegboard”，不说清单无效。Pegboard 先只读 `contract`，所以新约定在清单里加的字段，旧 Pegboard 读不懂也没关系。反过来，只支持旧约定的插件会提示“需要插件作者出新版”。范围和当前 Pegboard 重合时，清单不能有它不认识的字段：用到新字段的插件，把 `min` 写成引入这个字段的约定版本。

## 标识和发布

本仓库的插件按下面的规则发布，别的插件作者也可以照着做。这几条在第一次发布后不改，改了，已经装上的插件或旧版 Pegboard 会出问题。

- 一个插件一个文件夹：`plugins/<标识>/`，文件夹名就是清单里的 `id`。标识装上后不能改：待办是 `todo`，写作是 `writing`。
- 每个插件单独发布。发行版的标签是 `<标识>-v<版本>`，附件只放一个 `<标识>-<版本>.zip`，比如 `todo-v0.0.1` 和 `todo-0.0.1.zip`。版本和清单里的 `version` 一致。
- 本仓库根目录的 `catalog.json` 是官方插件目录，只收本仓库的插件。Pegboard 0.0.11 起读它：列出官方插件，安装和检查更新，下载后核对目录里记的 SHA-256。目录带格式版本号，Pegboard 读的时候跳过不认识的字段。格式见下节。官方插件没有额外权限，和别的插件走同一套检查和确认。

## 官方目录格式 1（0.0.11）

见根目录的 [catalog.json](../catalog.json)。顶层是 `format: 1` 和数组 `plugins`。每项有唯一的 `id`、一句 `summary`（1～160 个字符）和非空的 `releases`。标识沿用清单的规则。每个字段只声明一次；格式号和接入约定范围写整数，不用小数点或科学记数法。目录不超过 256 KiB，最多 64 个插件、每个最多 64 个版本。目录中不认识的字段不影响读取；这不改变插件清单的检查规则。

每个发行版本写以下信息：

- `name`、`category`：**这个版本发布时**清单里的名称和分类，沿用清单的字段规则。以后改名或改分类，只改新条目，不追改旧记录。

- `version`：三段点分隔的十进制非负整数（每段不超过 4294967295，不加前导零、前后缀），与标签、附件名和清单一致。同一插件的版本不重复。
- `contract`：与该版包内清单相同的 `min` 和 `max`。Pegboard 取与自身范围重叠的数值最高版本，不看数组顺序。
- `sha256`：**已发布 ZIP 原始字节**的 SHA-256，用 64 个小写十六进制字符，不得重复。保留旧版本，不能用重打的包覆盖旧指纹。

目录不指定下载网址；Pegboard 按本仓库约定组成发行版附件地址。安装时核对完整包字节和清单的标识、名称、分类、版本、接入范围，再显示确认。相同发行包即使经 ZIP 或 GitHub 安装，也能在检查目录后认出。标识相同或仓库名相同，都不足以标成“官方”。“官方”不是代码签名，也没有额外权限。
