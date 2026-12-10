# Pegboard 插件

Pegboard 是一个 Windows 个人工作台，功能都做成插件。这个仓库放我们自己写的插件，以及写插件要用的东西：接入约定、开发说明、开发工具包和模板。

还没有能安装的发行版。

## 目录

| 路径 | 放什么 |
|---|---|
| `docs/contract.md` | [接入约定](docs/contract.md)：插件包的规则，以及插件页面和 Pegboard 之间的消息 |
| `docs/develop.md` | [开发说明](docs/develop.md)：新建、边改边看、打包和发布 |
| `kit/` | 开发工具包：页面里用的 `pegboard.js` 和 `pegboard.css`，打包用的 `pack.mjs`，和 Pegboard 一致的检查规则 `rules.mjs` |
| `template/` | 新插件从这里复制 |
| `plugins/todo/` | 待办，设计见 [DESIGN.md](plugins/todo/DESIGN.md) |

## 标识和发布

一个插件一个文件夹，文件夹名就是插件标识。每个插件单独发布：标签 `<标识>-v<版本>`，附件 `<标识>-<版本>.zip`。这些规则在第一次发布后不改，详见接入约定的“标识和发布”。
