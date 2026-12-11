# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Countdown Timer
**Generated:** 2026-10-19 09:14:12
**Category:** Timer & Pomodoro
**Design Dials:** Variance 2/10 (Centered / Minimal) | Motion 3/10 (Subtle) | Density 5/10 (Standard)

---

## 项目适配（优先级高于下文自动生成的内容）

下文由 `search.py --design-system` 自动生成，面向网页落地页。本项目是 Windows 桌面小工具，
以下决定覆盖生成结果；实际取值以 `src/styles/base.css` 中的令牌为准。

| 主题 | 生成结果 | 本项目采用 | 原因 |
| --- | --- | --- | --- |
| 主色 | 红 `#DC2626`（番茄钟） | 靛蓝：浅色 `#4F46E5` / 深色 `#818CF8`（取自 skill 的 "Fasting & Intermittent Timer" 配色） | 通用倒计时不是番茄钟；红色保留给"时间到"这一警示状态，避免与破坏性操作混淆 |
| 警示色 | — | 浅色 `#DC2626`（文字 `#B91C1C`）/ 深色 `#F87171` | 只用于"时间到"状态，并始终配合文字与图标 |
| 休息色 | 绿 `#059669`（"break green"） | `--color-rest`：浅色 `#047857` / 深色 `#34D399`；`--color-rest-soft` 作图标底色 | 只用于 20-20-20 模式的远眺休息段（进度环、状态文字、弹窗眼睛图标与倒计时），配合「远眺休息中」文字；生成值 `#059669` 在浅色背景上只有 3.6:1，故加深 |
| 主题 | 仅深色 | 跟随系统浅色 / 深色，两套令牌分别校验对比度 | WinUI 栈指南：尊重系统主题，不硬编码颜色 |
| 字体 | Inter（Google Fonts） | `Segoe UI Variable` → `Segoe UI` → `Microsoft YaHei UI` | 离线、零体积、Windows 原生观感；数字使用 `tabular-nums` 防止跳动 |
| 动效 | GSAP 滚动揭示 | 纯 CSS 过渡：进度环 250ms 线性、面板进入 260ms / 退出 180ms、时间到时环脉冲 | 单窗口无滚动，不引入 GSAP；全部遵守 `prefers-reduced-motion` |
| 页面结构 | 落地页（Hero / 卖点 / CTA） | 单列：顶栏 → 模式切换 → 表盘（时长编辑 / 剩余时间）→ 常用时长（护眼模式为说明卡片，叠放在同一位置）→ 主操作 | 工具类界面，每屏只有一个主操作 |
| 模式切换 | — | 分段控件：原生 `radio` 组（方向键切换、读屏可识别），选中项用 `--color-primary-soft` 底 + 1px 主色描边 + 正文色加粗文字；计时中禁用，保留选中项、淡化另一项 | 与常用时长按钮的选中样式一致；不只靠颜色区分（字重也变化） |
| 更新提示 | — | 主窗口底部与托盘提示叠放的胶囊按钮（`--color-primary-soft` 底、主色 12px 粗体、圆形上箭头图标）；不可操作时（计时中 / 下载中）去掉底色、改为次要色说明文字，不用降低透明度 | 不打断计时、不弹窗；不可操作时仍保持 ≥ 4.5:1 的可读性并说明原因 |
| 悬浮窗 | — | 48×48 圆形徽章（Windows 会把窗口撑宽到约 136px：徽章贴右侧，窗口被裁成圆形区域；徽章与裁剪直径都取窗口高度，任何缩放比例下圆形都完整，中央图标为直径的 1/3，底盘外缘离边缘留 1 个单位防止锯齿切断描边）；计时中关闭 / 最小化主窗口也缩回悬浮窗，主窗口底部提示随之说明；默认位于工作区右下角、距边缘 24px：`--color-surface` 底盘 + 1px `--color-border-strong` 描边（悬停变主色）+ 5px 进度环（1s 线性过渡，每秒推进）；不显示数字；暂停 / 休息 / 时间到在中央显示 16px 静态图标；整个徽章是一个按钮，`aria-label` / `title` 为粗略剩余时间与「点击展开」 | 用户反馈跳动的数字分散注意力、240×64 太占地方；状态不只靠颜色区分 |
| 设置卡片 | — | 上下内边距 8px、左右 14px、间距 6px（7 张卡片与退出按钮在 600px 高度内完整显示，无滚动条，含「强制护眼模式」） | 设置项增多后避免设置页需要滚动 |
| 强制护眼全屏锁屏 | — | 覆盖所有显示器的无边框置顶遮罩（`lock.html`）：`--color-bg` 铺底叠加柔和径向高光（休息中 `--color-rest-soft`，结束确认 `--color-primary-soft`），居中 `--color-surface` 卡片（圆角 20px、最大宽 460px）；20 秒休息中展示 220px `--color-rest` 进度环 + 52px 等宽数字，底部放置「长按 2 秒紧急解锁」防误触按钮（实时水平填充 `--color-primary-soft` + 剩余秒数，支持指针与键盘 `Space`/`Enter` 长按）；20 秒结束后平滑切换为铃铛图标与「开始下一轮」/「关闭强制模式」双按钮，主按钮自动聚焦；主窗口开启强制模式时顶栏展示 `--color-rest-soft` / `--color-rest` 胶囊徽章并在面板区说明规则（零布局跳动） | 柔和护眼而不显得像恶意锁屏；所有文字和按钮在深浅两套主题下对比度均 ≥ 4.5:1，遵循 `prefers-reduced-motion` |
| 响应式 | 375–1440px 断点 | 固定 380×600 窗口，提醒弹窗 360×320；屏幕工作区放不下时窗口缩进工作区，页面整体 `zoom` 等比缩小（下限 0.8，再小可滚动） | 桌面窗口尺寸固定，不可缩放；弹窗高度容纳休息倒计时数字；高缩放比例屏幕上保证主操作始终可见 |
| 图标 | Heroicons / Lucide | Phosphor（skill 图标库推荐的主库），内联 SVG sprite | 无运行时依赖 |

已核对的对比度（WCAG AA）：浅色正文 17.1、次要文字 7.2、主按钮 6.3、警示按钮 4.8；
深色正文 17.1、次要文字 7.0、主按钮 6.0、警示按钮 6.5；控件边框 ≥ 3.7。
休息色：浅色在背景 / 卡片 / 图标底色上 5.2 / 5.5 / 5.2，深色 9.3 / 8.4 / 7.1。
模式切换未选中文字（次要色 on `--color-surface-2`）：浅色 6.9、深色 5.7；选中文字用正文色（主色文字在深色下只有 3.9，不采用）。

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#DC2626` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#EF4444` | `--color-secondary` |
| On Secondary | `#000000` | `--color-on-secondary` |
| Accent/CTA | `#059669` | `--color-accent` |
| On Accent/CTA | `#000000` | `--color-on-accent` |
| Background | `#0F172A` | `--color-background` |
| Foreground | `#FFFFFF` | `--color-foreground` |
| Card | `#192134` | `--color-card` |
| Card Foreground | `#FFFFFF` | `--color-card-foreground` |
| Muted | `#1F1829` | `--color-muted` |
| Muted Foreground | `#94A3B8` | `--color-muted-foreground` |
| Border | `rgba(255,255,255,0.08)` | `--color-border` |
| Destructive | `#DC2626` | `--color-destructive` |
| On Destructive | `#FFFFFF` | `--color-on-destructive` |
| Ring | `#DC2626` | `--color-ring` |

**Color Notes:** Focus red on dark + break green

### Typography

- **Heading Font:** Inter
- **Body Font:** Inter
- **Mood:** dark, cinematic, technical, precision, clean, premium, developer, professional, high-end utility
- **Google Fonts:** [Inter + Inter](https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
```

### Spacing Variables

*Density: 5/10 — Standard*

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #059669;
  color: #000000;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #FFFFFF;
  border: 2px solid #DC2626;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #0F172A;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #DC2626;
  outline: none;
  box-shadow: 0 0 0 3px #DC262620;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Minimalism & Swiss Style

**Keywords:** Clean, simple, spacious, functional, white space, high contrast, geometric, sans-serif, grid-based, essential

**Best For:** Enterprise apps, dashboards, documentation sites, SaaS platforms, professional tools

**Key Effects:** Subtle hover (200-250ms), smooth transitions, sharp shadows if any, clear type hierarchy, fast loading

### Page Pattern

**Pattern Name:** Minimal Single Column

- **Conversion Strategy:** Single CTA focus. Large typography. Lots of whitespace. No nav clutter. Mobile-first.
- **CTA Placement:** Center, large CTA button
- **Section Order:** Hero headline > Short description > Benefit bullets (3 max) > CTA > Footer

---

## Motion

**Scroll Reveal** (Subtle) — Trigger: scroll (viewport enter) | Duration: 300-400ms | Easing: `power1.out`

```js
gsap.from(el, { opacity: 0, y: 12, duration: 0.35, ease: 'power1.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' } });
```

**Framework notes:** Requires the ScrollTrigger plugin registered once via gsap.registerPlugin(ScrollTrigger); Use matchMedia('(prefers-reduced-motion: reduce)') to skip non-essential motion and render the final state immediately

- ✅ Keep the y offset small (8-16px) so it reads as a fade, not a slide
- ❌ Don't reveal below-the-fold content needed for SEO/crawlers as invisible-by-default without a no-JS fallback
- ⚡ toggleActions 'play none none reverse' avoids re-triggering on every scroll direction change

---

## Anti-Patterns (Do NOT Use)

- ❌ Excessive decoration

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
