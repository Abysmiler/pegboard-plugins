# Pegboard 插件

Pegboard 是一个 Windows 个人工作台，功能都做成插件。这个仓库放我们自己写的插件，以及写插件要用的东西：接入约定、开发说明、开发工具包和模板。

## 安装

Pegboard 0.0.11 起可在“工具 › 安装插件 › 官方插件…”中按需安装或手动检查更新。目录不可用或使用旧版时，仍能从 GitHub 或本地 ZIP 安装。

第一个发行版是待办 0.0.1。在 Pegboard 的“工具 › 安装插件 › 从 GitHub 安装…”里，填发行版的链接 `https://github.com/Abysmiler/pegboard-plugins/releases/tag/todo-v0.0.1`。只填仓库链接时，Pegboard 取整个仓库最新的发行版，以后可能是别的插件。

用 Pegboard 0.0.9 或更新的版本。更早的版本也能装，但拖不动任务，页面不跟着深浅色变，关标签前刚改的内容可能没存上。

## 目录

| 路径 | 放什么 |
|---|---|
| `catalog.json` | 官方目录：已发布版本、接入范围和 ZIP 的 SHA-256 |
| `docs/contract.md` | [接入约定](docs/contract.md)：插件包的规则，以及插件页面和 Pegboard 之间的消息 |
| `docs/develop.md` | [开发说明](docs/develop.md)：新建、边改边看、打包和发布 |
| `kit/` | 开发工具包：页面里用的 `pegboard.js` 和 `pegboard.css`，打包用的 `pack.mjs`，和 Pegboard 一致的检查规则 `rules.mjs` |
| `template/` | 新插件从这里复制 |
| `plugins/todo/` | 待办，设计见 [DESIGN.md](plugins/todo/DESIGN.md) |
| `plugins/collection/` | [收藏](plugins/collection/README.md)：离线书单、片单和游戏目录，可随工作台预装，也可单独安装或卸载 |

## 标识和发布

一个插件一个文件夹，文件夹名就是插件标识。每个插件单独发布：标签 `<标识>-v<版本>`，附件 `<标识>-<版本>.zip`。这些规则在第一次发布后不改，详见接入约定的“标识和发布”。

## 许可证

本仓库按 [GNU 通用公共许可证第 3 版](LICENSE)（`GPL-3.0-only`）发布，包括接入约定、开发工具包、模板和插件。工具包和模板也是 GPL-3.0：用它们写的插件，发布时同样要用 GPL-3.0。

第三方的部分按各自的许可证使用，都和 GPL-3.0 兼容：

- 待办的图标来自 [Remix Icon](https://remixicon.com) 4.8.0，按 Apache-2.0 使用，许可证见 [`plugins/todo/public/remixicon-license.txt`](plugins/todo/public/remixicon-license.txt)。Remix Icon 从 4.9.0 起改用自己的许可证，它的限制和 GPL-3.0 不兼容，所以不要从 4.9.0 及以后的版本拷图标。
- 插件打包时，Vite 把打进页面的第三方库（比如 React 和 React Aria）的许可证写进 `licenses.md`，随 ZIP 一起发布。ZIP 里还有 GPL-3.0 的全文 `LICENSE`。待办 0.0.1 发布在加许可证之前，它的 ZIP 里没有这些文件，从下一版起都有。
