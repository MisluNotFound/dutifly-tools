# 03 · UI / UX 视觉与交互设计规范（极简浅色 / 跟随系统版）

## 1. 核心设计原则：克制、留白、一次只呈现一件事

针对首版原型“同屏框线与卡片过多”的问题，UI 严格执行**渐进式呈现（Progressive Disclosure）**与**减法设计**：

1. **主题策略：浅色优先 + 跟随系统（Light-First & System Adaptive）**
   * 默认读取系统 `prefers-color-scheme`（右上角保留极简 `Auto / Light / Dark` 切换图标）；当通过 `?embed=1` 嵌入官网博客文章时，默认锁定清爽浅色纸张主题（可通过 `&theme=auto|light|dark` 覆盖），与阅读环境融为一体。
   * **95% 中性色 + 5% 信号色**：全界面仅使用纯白、极浅灰与深炭黑文字；取消大面积彩色胶囊和多重嵌套红框，**仅用一个小圆点（`●`）和异常金额本身的颜色**传达风险，杜绝“满屏红绿灯”。
2. **两阶段视图折叠（不同屏堆叠上传框与大表格）**
   * **阶段 1（未传表时）**：页面只展示**一张干净的上传卡片**（标题 + 3 个极简文件格 + 一键加载示例链接）。不提前渲染空表格、KPI 卡或转化横幅，保持充足留白。
   * **阶段 2（出结果后）**：上传区自动收起为顶部一行单行状态条（`3 files loaded · [Change]`），把整屏空间 100% 让给一张干净的异常核对表。
3. **砍掉独立 KPI 大卡片阵列与高级参数噪音**
   * 取消占屏幕 1/4 高度的“4 张独立指标大卡片”，合并为表格标题栏左侧**一句话结论**（如 `5 exceptions · $10,715.00 at risk`）。
   * 容差设置（单价容差 `$0.02 / 0.5%`）默认隐藏在轻量 `Rules` 下拉浮层内，不常驻主界面抢视线。

---

## 2. 色彩与排版规范（Light Default + System Dark Tokens）

### 2.1 色彩语义 Token

| 语义角色 | 浅色模式（Light · 基准） | 深色模式（System Dark 跟随） | 使用克制约束 |
| :--- | :--- | :--- | :--- |
| **Page Canvas** | `#F9FAFB`（极浅冷灰纸面） | `#0B0F17` | 官网 `?embed=1` 模式下设为透明以融入文章底色 |
| **Card Surface** | `#FFFFFF`（纯白主表） | `#111827` | 整页主视觉不超过 **2 个**带边框容器 |
| **Hairline Border** | `#E5E7EB`（1px 极淡灰线） | `#1F2937` | 表格行间仅用水平细分割线，不使用竖线网格 |
| **Text Primary / Muted** | `#111827` / `#6B7280` | `#F9FAFB` / `#9CA3AF` | 次要说明统一用 `12px–13px` 浅灰字降噪 |
| **Primary Button** | `#111827`（深炭黑底白字） | `#F9FAFB`（白底深字） | 全屏同一时刻只有 **1 个**实心主按钮 |
| **Critical Accent** | 文字 `#DC2626` · 浅底 `#FEF2F2` | 文字 `#F87171` · 浅底 `rgba(239,68,68,0.12)` | 仅用于 `●` 圆点与风险金额数字，不画粗红框 |
| **Warning Accent** | 文字 `#D97706` · 浅底 `#FFFBEB` | 文字 `#FBBF24` · 浅底 `rgba(245,158,11,0.12)` | 仅用于需人工确认的合并行或孤儿单提示 |

### 2.2 字体与财务数字规范
* **正文与标题**：系统原生无衬线字体栈（`Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`），干净耐看且零字体下载阻塞。
* **金额与单号**：`ui-monospace, "JetBrains Mono", SFMono-Regular, monospace` + `font-variant-numeric: tabular-nums`，金额列统一右对齐。

---

## 3. 精简后的两阶段页面线框

### 阶段 1：初始进入态（极简留白，仅 1 张居中卡片）

```text
dutifly tools                                                        [Theme: Auto]

              3-Way Match Exception Checker
              Compare POs, receipts, and vendor bills locally in your browser.

              +------------------+  +------------------+  +------------------+
              | Purchase Orders  |  | Goods Receipts   |  | Vendor Bills     |
              | Drop CSV / XLSX  |  | Optional (3-Way) |  | Drop CSV / XLSX  |
              +------------------+  +------------------+  +------------------+

                     [ Try with realistic sample data -> ]
                  🔒 Processed locally · 0 bytes uploaded
```

### 阶段 2：核对结果态（上传框自动收起，仅 1 张主表 + 1 行底部轻引导）

```text
3-Way Match Checker    sample_pos.csv · sample_grn.csv · sample_bills.csv  [Reset]
----------------------------------------------------------------------------------

5 Exceptions ($10,715.00 at risk)   2 Clean              Rules ▾   [Export CSV ▾]

+--------------------------------------------------------------------------------+
| INVOICE / VENDOR         ISSUE                               AT RISK    STATUS |
|--------------------------------------------------------------------------------|
| ▼ INV-9012 · Apex        ● Billed 100 EA, only 60 received   $740.00    [Hold] |
|   PO-2041                                                                      |
|   ............................................................................ |
|   SKU FLG-304-M8   |  PO: 100 @ $18.50  |  Rec'd: 60 EA  |  Bill: 100 EA       |
|   ............................................................................ |
| ▶ INV-7731 · Precision   ● Unit price $42.50 vs PO $4.25   $7,650.00    [Hold] |
| ▶ INV-4410 · Midwest     ● 3 lines merged + $145 freight     $145.00    [Hold] |
| ▶ INV-3308-R · Omega     ● Duplicate of INV-3308 (Nov 28)  $1,560.00    [Hold] |
| ▶ PO-2045 · Delta        ● PO # entered in Invoice # col     $620.00  [Review] |
+--------------------------------------------------------------------------------+

Automate weekly 3-way checks from email to QBO/NetSuite ->  Try dutifly (3 free)
```

---

## 4. 关键精简对比（v2 vs v1）

| 界面模块 | v1（偏重、元素多） | v2（精简后定稿） |
| :--- | :--- | :--- |
| **主题底色** | 偏暗黑控制台风 | **浅色纸面优先 + 自动跟随系统 `prefers-color-scheme`** |
| **顶部上传区** | 出结果后仍常驻 3 个大虚线框 + 多个按钮 | 出结果后**自动折叠为 1 行轻量文件状态条** |
| **汇总指标区** | 4 张独立大边框 KPI 卡片并排 | 浓缩进表格左上角 **1 行文字标题**（省去 4 个框） |
| **表格列数与标签** | 6 列 + 多色描边胶囊贴纸堆叠 | **精简为 4 列** + 无边框单色小圆点 `●` + 一句话清晰描述 |
| **行内证据展开** | 框内再套 3 张带边框卡片 + 粗红框 | **无外框浅底单行三方对照条**，仅异常数字标红加粗 |
| **导出与参数按钮** | 容差按钮 + 2 个导出按钮全部平铺展开 | 容差收进 `Rules ▾`，双导出合并入 `[Export CSV ▾]` 主菜单 |
| **底部转化区** | 独立高亮边框大横幅 + 多行小字 | 融入底部的**单行轻量提示条**，克制不打扰 |
