# pegboard-plugins 项目约定

- 这是 Pegboard 官方插件的公开仓库，开始前先读 [README](README.md) 和[接入约定](docs/contract.md)。Pegboard 本体在私有仓库，这里的代码和文档不链接、不复制它。
- 接入约定在这里，Pegboard 实现它。改约定时两个仓库一起改：先改 Pegboard 的实现和测试，再改 `docs/contract.md` 和 `kit/rules.mjs`，两边的检查规则保持一致。
- 插件是离线的静态页面，只按接入约定和 Pegboard 互发消息，不依赖 Pegboard 的 React 版本或组件库。
- 一个插件一个文件夹：`plugins/<标识>/`。标识和发布命名的规则见接入约定，第一次发布后不改。
- 界面文字用中文，产品名写 Pegboard。
- 本仓库是 `GPL-3.0-only`。拷进来的第三方代码、图标和字体，许可证要和 GPL-3.0 兼容，并把许可证放进插件的 `public/`。Remix Icon 只用 4.8.0 及更早的版本（Apache-2.0），4.9.0 起的许可证不兼容。
- 推到 GitHub、发布和加依赖，先问用户。
