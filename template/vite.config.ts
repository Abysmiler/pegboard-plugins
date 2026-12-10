import { defineConfig } from 'vite';

// Pegboard 把插件页面放在 /installed/<标识>/ 或 /dev/<标识>/ 下面，所以资源都用相对路径（base: './'）。
// 内容安全策略只放行插件自己的文件，字体不能是 data: 地址，所以不把小文件内联（assetsInlineLimit: 0）。
// public/ 里的 pegboard.json 原样复制到 dist 的根目录。
// 打进包的第三方库的许可证写进 dist/licenses.md，随插件一起打包（license）。
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    target: 'es2023',
    license: { fileName: 'licenses.md' },
  },
});
