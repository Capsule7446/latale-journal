---
status: accepted
---

# 外观手写，交互用无样式原件

2026-12-08 用户定：手札不引入带样式的组件库。外观（颜色、间距、圆角、深浅两套配色、密度）全部手写 CSS，贴合 pen 原型；有交互行为的控件（按钮、链接、对话框、下拉、单选、复选、标签页、输入框）用 [React Aria Components](https://react-spectrum.adobe.com/react-aria/components.html)，它只给行为、键盘与读屏语义，不带样式；长列表用 `@tanstack/react-virtual` 做窗口化。

原因：原型的版式和配色已定稿，带样式的库要逐处覆盖；触控 ≥ 44px、焦点回到触发按钮、Esc／遮罩关闭这类要求，自己逐个写容易漏键盘和读屏细节，原件已处理。代价是多两个运行时依赖，并要遵守原件的组合方式（如 `Link` 配 `RouterProvider`）。

做法：

1. 站内链接用 `Link`，由外壳的 `RouterProvider` 走 `pushState`；Ctrl／Cmd／中键仍由浏览器新开标签。
2. 样式用普通 CSS 类名；原件暴露的状态用 `data-*` 属性选择。
3. 不用带样式的组件库，不用 CSS-in-JS。
4. 超过一屏、条数不定的列表用 `useVirtualizer`；分页列表不需要。

首次用在外壳与首页（`src/shell/`、`src/HomePage.tsx`）。约定见 [开发约定](../development.md)的“界面外壳与组件”。
