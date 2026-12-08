# Dutifly Micro-Tools（引流网页快检器矩阵）

面向海外一线财务记账、电商运营与制造业采购跟单人群的**纯前端、免登录、零数据上传（0-Byte Upload）**业务表格异常快检与格式转换工具站。

本项目在工程与部署上与 `dutifly` 桌面客户端核心仓库完全解耦，服务于三大增长目标：
1. **SEO / GEO 冲榜**：支持以独立页面访问或通过 `?embed=1` 无缝内嵌至官网长尾文章页，将单页有效交互停留时长拉升至 **4 分钟以上**，带动新域名核心词冲入 Google 前 3 名及 AI 搜索引用位。
2. **零信任破冰**：100% 浏览器本地内存计算（`F12 Network` 外部上传强制为 `0 Bytes`），配一键真实行业示例数据（Sample CSV），打消陌生访客对财务/供应链敏感数据的泄露顾虑。
3. **社区二楼安全互助与客户端转化**：在 Reddit 等严管社区充当二楼应邀回复的纯互助工具直链；在用户查出单次静态表格异常后，顺势引导下载 `dutifly` 桌面工作台，承接「跨系统自动取数 + 写操作预览审批确认 + 定时自动执行」的完整闭环。

---

## 文档目录

1. **[01-project-architecture-and-standards.md](./docs/01-project-architecture-and-standards.md)**
   项目背景、立项 5 条准入铁尺、技术架构、双形态部署（独立站 + 官网内嵌）、隐私安全硬门禁与通用用户体验标准。
2. **[02-tool-01-3way-match-prd.md](./docs/02-tool-01-3way-match-prd.md)**
   首款工具详细需求设计（PRD）：**《采购单 · 收货单 · 供应商发票 三方匹配异常快检器（3-Way Match Exception Checker）》**，含看板真帖溯源、输入表结构、智能列名别名映射、6 大异常检测算法、内置示例数据集与双导出规格。
3. **[03-ui-ux-design-spec.md](./docs/03-ui-ux-design-spec.md)**
   UI / UX 视觉与交互设计规范：审美定位、色彩与字体系统、首屏工作台线框布局、组件状态机、独立站与 `?embed=1` 内嵌模式适配、移动端降级策略。
4. **[04-roadmap-and-collaboration-sop.md](./docs/04-roadmap-and-collaboration-sop.md)**
   Top 1–Top 5 工具排期路线图、跨岗协作 SOP（对接写文/视频/社区同事的素材包交付清单）、出厂验收门禁（DoD）与漏斗指标归因。

---

## 首期规划工具矩阵（基于团队调研看板 326 条真帖筛选）

| 优先级 | 工具代号（Slug） | 工具名称 | 覆盖业务线 | 看板真帖依据 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P0（首款）** | `3-way-match-checker` | 采购单 · 收货单 · 发票 三方匹配异常快检器 | 财务记账（QBO）+ 制造/分销采购（ERP） | `#251`, `#254`, `#269`, `#270` | 设计完成，待开发 |
| **P1** | `multi-channel-stock-deductor` | 多平台（Shopify/Amazon/eBay）每日订单扣库存与超卖预警器 | 本土电商 + 3PL 仓储 | `#52`, `#297`, `#302` | 规划中 |
| **P1** | `payout-1099k-reconciler` | Etsy / Shopify 月度账单 CSV vs 1099-K / QBO 差额与重复存款快检器 | 独立代账会计 + 电商财务 | `#200`, `#162` | 规划中 |
| **P2** | `supplier-price-hike-auditor` | 供应商涨价表防错核查（料号映射与小数点漂移）& ERP 导入预检器 | 制造采购（Epicor/NetSuite）+ QBO | `#151`, `#139` | 规划中 |
| **P2** | `multi-lot-fulfillment-builder` | 无 WMS 多批次 / 按箱拆单校验 & NetSuite / Epicor 发货导入生成器 | ERP 仓储跟单 | `#187`, `#307` | 规划中 |

---

# 01 · 项目背景、整体架构、通用功能与用户体验标准

## 1. 项目背景与战略定位

### 1.1 为什么要做引流网页小工具矩阵？
在 `dutifly` 一期（美区社区引流 + Google SEO / AI 搜索 GEO）增长体系中，直接向冷流量推广桌面客户端面临三重客观阻力：
1. **新域名权重冷启动难**：纯文字博客缺乏高交互信号，难以在 60 天内突破 Google 考察期；将可交互的 CSV 快检工具嵌入官网文章，可把访客平均停留时长拉升至 **4 分钟以上**，显著提升核心痛点页冲入 Google 前 3 名的速度。
2. **陌生访客安装戒心重**：财务会计、电商卖家与工厂采购对本地凭证和业务数据极度敏感，在未获得即时价值前，95% 的冷访客不会直接下载安装 `.exe` / `.dmg`。纯浏览器本地运行的小工具以“零注册、零上传、3 秒抓出差额”建立第一层专业信任。
3. **严管社区防封号刚需**：Reddit 等高纯度从业者社区严禁硬广与视频贴链，但在同行求助帖二楼应邀递出“免注册、无后端上传的纯前端核对小工具”属于高赞互助行为，能长期留存并形成 Google 长尾搜索入口。

### 1.2 网页小工具与 `dutifly` 主产品的能力分水岭
为避免“免费工具做太重拖垮开发”或“免费工具把活全干完导致 0 转化”，全站所有小工具严格遵守以下边界划分：

| 维度 | 免费网页小工具（Micro-Tools） | `dutifly` 桌面自动化工作台（付费主产品） |
| :--- | :--- | :--- |
| **数据输入方式** | 用户**手动**从各系统导出 CSV / Excel 后拖拽或粘贴进浏览器 | **自动连接**业务系统（网页门户 / API / 数据库 / 账单邮箱）定时或按指令拉取 |
| **处理深度** | 单次、静态列表级确定性规则比对、异常标红与标准导入 CSV 转换 | 跨多系统自动关联、钻取二级详情页截取原始凭证快照、保留原表公式与格式 |
| **写操作与落地** | 仅在浏览器生成清洗后的 CSV / XLSX 供用户下载后手工导入系统 | **默认只读预检**，生成单元格/单据级修改预览，**经人工审批确认（Write-Confirmation）后自动写入目标系统** |
| **执行频次** | 每次发生业务时人工打开网页重复操作 | 支持配置**定时任务（每日/每周一早盘自动跑）**，沉淀为可复用的团队 Skill |

---

## 2. 小工具立项准入标准（防做偏铁尺）

后续从团队调研看板（`http://192.168.1.17:8766/team/`）挑选第 2～N 款小工具时，必须同时满足以下 **5 条准入铁尺**（缺一不可）：

1. **高频重复且上下游连着业务系统**：必须是经办人每周/每月/每批货重复执行的任务，用完单次工具后天然产生“不想每次手动导表重做”的自动化诉求。剔除“子公司建账一次性导入 700 个科目”等低频配置需求。
2. **100% 纯前端确定性规则可解（0 登录 · 0 后端 · 0 LLM API）**：输入为 CSV / XLSX / 粘贴文本，纯 JavaScript 在本地内存 1–3 秒内算完；绝不调用后端大模型 API（防 Token 刷爆与隐私顾虑）。
3. **直击“肉眼易漏、漏看必亏钱/挨罚/录错系统”的高危异常**：如超收货量开票、微调单号的重复发票、小数点 10 倍错位、平台暗扣费、负库存超卖。
4. **强绑定「具体系统/门户名 + 具体单据/报错词」**：不做《通用两表对比器》等无排名的泛工具，必须绑定具体生态（如 QBO、NetSuite、Epicor、Shopify、Amazon FBA、SPS Commerce）的真实导出表头。
5. **目标用户具备工具自主权**：瞄准独立记账员（ProAdvisor）、电商卖家/代运营 AM、中小制造与分销企业的采购/财务/运营骨干。

---

## 3. 技术与部署架构设计

### 3.1 核心技术栈
* **构建与框架**：`Vite` + `React 18` + `TypeScript`（强类型保障财务金额精度与字段映射安全）
* **样式与图标**：`Tailwind CSS` + `Lucide Icons`（零运行时样式开销，保证极速首屏）
* **本地表格引擎**：`SheetJS (xlsx)` / `PapaParse`（纯浏览器内存解析与导出 `.csv` / `.xlsx`，保留编号前导零、长单号及货币精度）
* **路由与多页面 SEO**：采用扁平独立路由结构（`/` 工具箱目录首页 + `/tools/<tool-slug>` 独立工具单页），构建期为每个工具路由预生成独立 HTML 入口、专属 `<title>`、`<meta description>` 及 `SoftwareApplication` + `FAQPage` JSON-LD 结构化数据。

### 3.2 目录与模块分层架构
采用**「1 个独立仓库 = 1 套共享核对底座 + N 个独立工具插件包」**的架构，确保第 2 个起每个新工具只需编写 150–250 行规则与样例数据即可在 1–2 小时内上线：

```text
dutifly-tools/
├── docs/                          # 项目架构、各工具 PRD、UI 规范与跨岗协作文档
├── public/                        # 静态图标、robots.txt、sitemap.xml
├── src/
│   ├── core/                      # 【公共计算与安全底座】
│   │   ├── fileParser.ts          # CSV/XLSX 本地读取（编码识别、前导零保护、空行清理）
│   │   ├── columnMapper.ts        # 智能表头别名模糊匹配器（自动识别不同 ERP 导出列名）
│   │   ├── moneyMath.ts           # 整数美分（Cents）高精度金额运算，彻底杜绝 JS 浮点误差
│   │   ├── csvExporter.ts         # 纯本地 Blob 导出 CSV / XLSX
│   │   ├── theme.ts               # 浅色优先 + prefers-color-scheme 系统主题自动跟随
│   │   └── zeroUploadGuard.ts     # 运行时零外传安全守卫（拦截并审计意外 fetch/XHR）
│   ├── components/                # 【极简公共 UI 组件（杜绝卡片堆叠）】
│   │   ├── ToolShell.tsx          # 极简外框、主题切换（Auto/Light/Dark）与 ?embed=1 内嵌适配
│   │   ├── CompactUploadStage.tsx # 初始居中上传卡，出结果后自动折叠为单行文件状态条
│   │   ├── ColumnMappingBar.tsx   # 按需滑出的单行字段映射修正条（自动匹配成功时完全隐藏）
│   │   └── SubtleCtaFooter.tsx    # 表格底部单行克制型 dutifly 自动化引导条（含 UTM 透传）
│   ├── tools/                     # 【各独立小工具业务包（互不耦合）】
│   │   └── three-way-match/       # Tool #1：三方匹配异常快检器
│   │       ├── schema.ts          # PO / Receipt / Invoice 字段定义与各系统别名词典
│   │       ├── engine.ts          # 6 类异常检测纯函数引擎
│   │       ├── sampleData.ts      # 真实工业/分销内置测试数据集（埋入 6 类典型暗坑）
│   │       ├── ThreeWayMatchPage.tsx # 工具专属视图与三单并排抽屉
│   │       └── seoMeta.ts         # 专属标题、FAQ 与 JSON-LD Schema
│   ├── pages/
│   │   └── HubHomePage.tsx        # 独立站首页（工具分类目录卡片）
│   └── main.tsx
└── package.json
```

### 3.3 双形态部署架构（独立站访问 + 官网无缝内嵌）
1. **独立工具单页模式（默认 `/tools/<slug>`）**：
   * 完整展示简洁顶栏、工具标题、一键示例与拖拽工作区、底部 `dutifly` 转化横幅、底部 4 列暗坑说明表与实操 FAQ。
   * 适用场景：Reddit / 论坛二楼直接发链接、X / LinkedIn 官号帖挂载链接、用户直接从 Google 搜索进入。
2. **官网文章内嵌模式（`/tools/<slug>?embed=1&utm_content=<article-slug>`）**：
   * 自动隐藏站点全局顶栏、页脚与底部长文 FAQ，仅保留**紧凑交互核对工作台 + 内嵌式轻量转化条**，并通过 `window.parent.postMessage` 自动上报内容高度，消除双重滚动条。
   * 适用场景：写文章同事在官网博客中通过一行 `<iframe src="https://dutifly.com/tools/3-way-match-checker?embed=1" ...>` 直接嵌入正文第 3 段，拉满页面 4 分钟交互停留。
3. **域名挂载策略**：
   * 构建产物为 100% 纯静态文件（`dist/`），首期可直接秒级托管至 Cloudflare Pages / Vercel（如 `tools.dutifly.com`），并由主站网关反向代理挂载至 `https://dutifly.com/tools/*`，将停留时长与外链权重集中沉淀至主域名。

---

## 4. 全局功能与用户体验（UX）硬标准

### 4.1 隐私与安全硬要求（Privacy-First）
* **Network = 0 Bytes 铁律**：所有文件读取基于浏览器 `FileReader` API 在本地内存完成。打包页面配置严格 Content-Security-Policy（CSP），文件解析与计算全过程**严禁发起任何外部网络请求**。
* **可验证隐私提示**：每个工具上传区旁固定展示绿盾徽章：`100% Local Browser Processing · 0 Bytes Uploaded (Open F12 → Network to verify)`——直接用极客可验证的事实打消财务与采购人员的数据顾虑。

### 4.2 3 秒见价值体验（3-Second Time-to-Value）
* **零注册零遮挡**：严禁进入页面先弹邮箱收集框、Cookie 遮罩或登录墙，首屏第一眼直接就是可操作的文件槽位与试玩按钮。
* **一键真实示例（1-Click Realistic Sample）**：考虑到 70% 从社区或搜索初次点进来的用户手头未必刚好打开了 CSV，首屏最醒目位置必须提供 **`[⚡ Load Sample Data (12 Realistic PO & Invoice Rows)]`** 按钮——点击后 **0.2 秒内直接渲染出完整的标红异常审计报告**，并允许用户下载这组示例源 CSV 查看格式。
* **智能表头宽容匹配（Zero-Friction Column Mapping）**：真实用户从 QuickBooks、NetSuite、Epicor 或手工 Excel 导出的列名千差万别（例如单价可能叫 `Unit Price`、`Rate`、`Unit Cost`、`Price`）。系统上传后自动按别名词典静默匹配；若全部命中则直接出结果（不打断用户），仅当某必填列无法识别时才自动展开轻量下拉框请用户指定一次。
* **异常置顶与正常行折叠（Exception-First Audit View）**：遵循真实财务核单习惯，默认选中 `Exceptions Only`（仅看异常与待核项），将 80%+ 完全匹配的正常行自动折叠在 `Matched & Clean` 标签页下，一眼聚焦问题金额。

### 4.3 金额计算精度与性能基线
* **零浮点误差**：所有单价、数量乘积、税费与运费汇总统一转换为**整数美分或 4 位定点小数（Micro-dollars）**运算，杜绝 `0.1 + 0.2 = 0.30000000000000004` 引发的误报。
* **大表流畅度与加载性能**：首屏 `LCP < 1.8s`；纯前端支持单次流畅核对 `5,000+` 行明细不卡顿。
* **UTM 归因闭环**：底部跳转 `dutifly` 下载/试用页的按钮自动继承当前 URL 的 `utm_source` / `utm_medium`，并自动追加 `utm_campaign=micro_tool` 与 `utm_content=<tool-slug>`，确保团队能精确追踪每款小工具贡献的客户端下载转化率（考核红线：`UV → 装端 ≥ 6%`）。

---

# 02 · 首款工具详细需求设计（PRD）：采购单 · 收货单 · 发票 三方匹配异常快检器

* **英文正式名称**：`3-Way Match Exception Checker (PO vs. Receipt vs. Vendor Invoice)`
* **路由路径**：`/tools/3-way-match-checker`（内嵌地址：`/tools/3-way-match-checker?embed=1`）
* **目标搜索词核**：
  * `3 way match excel template partial delivery`
  * `po receipt invoice reconciliation tool`
  * `catch duplicate vendor invoices quickbooks netsuite`

---

## 1. 真实痛点溯源与业务价值

本工具直接基于团队调研看板（`http://192.168.1.17:8766/team/`）跨财务记账与制造分销两条业务线独立采集到的 4 条高频一手痛点设计：

1. **看板 `#251`（`r/smallbusiness` · 小型分销与制造企业主）**：
   > *"The vendor sends an invoice, but they've combined 3 PO lines into 1. Then the Goods Receipt is partial, and the freight charge doesn't match what we agreed on. It takes my admin team hours to manually chase down every single exception."*
   * **核心痛点**：供应商把 PO 上的 3 条明细合并成 1 行开票（普通 Excel `XLOOKUP` 直接失效报错）、货物只部分到仓发票却全额收钱、夹带约定外运费。
2. **看板 `#254`（`r/Accounting` · 企业应付账款团队，QBO + Dext 用户）**：
   * **核心痛点**：300+ 张发票关联采购单且存在跨月分批发货，金额差异无人逐笔深查；此外 OCR 工具常把单据上的 **PO 号误识别成发票号**。
3. **看板 `#269` & `#270`（`X` · 工程制造企业经营者与 AP 自动化实操讨论）**：
   * **核心痛点**：重发账单时发票号微调（如末尾加 `-R` 或 `/2`），或供应商、金额、日期完全相同却换了新发票号引发重复付款；从业者明确要求**“正常匹配行自动折叠跳过，疑似重复与差异单绝不黑盒静默拒绝或批准，必须连同原单据依据交人工拍板”**。

### 跨团队复用收益
上线这一款工具，可同时供给**财经记账组（QBO / Xero / Dext 话题）**与**制造供应链组（NetSuite / Epicor / 分销采购话题）**嵌入官网文章及在社区二楼互助回帖使用。

---

## 2. 输入设计与系统表头自适应

### 2.1 三槽位输入与 2-Way 自动降级机制
工具提供 3 个文件上传槽位（均支持 `.csv`、`.xlsx`、`.xls` 拖拽上传，无文件大小服务限制）：

| 槽位 | 单据名称 | 是否必填 | 说明与优雅降级规则 |
| :--- | :--- | :--- | :--- |
| **Slot 1** | **Purchase Orders (PO 采购单明细)** | **必填** | 基准协议数据源（约定料号、订购数量、协议单价、约定运费上限） |
| **Slot 2** | **Goods Receipts (仓库收货记录)** | **选填（推荐）** | 仓库实收数量（支持同一 PO 行分多次收货自动累加）；**若未上传此表，工具自动平滑切换为 `2-Way Match (PO vs. Invoice)` 模式，绝不阻断无独立收货表的小微企业用户** |
| **Slot 3** | **Vendor Invoices / Bills (供应商账单明细)** | **必填** | 待审核的应付发票明细（支持多张发票、合并行发票及独立运费行） |

### 2.2 标准字段字典与智能列名别名映射（Auto-Mapper）
上传文件后，`columnMapper` 自动忽略大小写、空格及下划线，按以下别名优先级静默绑定字段（仅在无法识别必填列时弹出单行映射条）：

#### 表 1：Purchase Orders (`PO`)
| 内部字段 ID | 必填 | 自动识别列名别名（兼容 QBO / NetSuite / Epicor / 手工表） | 数据清洗规则 |
| :--- | :---: | :--- | :--- |
| `po_number` | 是 | `PO Number`, `PO #`, `PO_No`, `Document Number`, `Order #`, `Purchase Order` | 去首尾空格，保留前导零；建立去前缀索引（如 `PO-1042` 与 `1042` 可互认） |
| `vendor_name` | 是 | `Vendor`, `Vendor Name`, `Supplier`, `Company Name` | 标准化大小写与常见后缀（`Inc.`, `LLC`, `Co.`）用于跨单比对 |
| `sku` | 否* | `SKU`, `Item`, `Part Number`, `Part #`, `Item Code`, `Product` | 去空格大写；若为空则退化为按行号或整单金额匹配 |
| `description` | 否 | `Description`, `Memo`, `Item Description` | 保留原文供人工并排核对 |
| `ordered_qty` | 是 | `Ordered Qty`, `Qty`, `Quantity`, `PO Qty`, `Order Qty` | 解析千分位数字，支持小数数量 |
| `unit_price` | 是 | `Unit Price`, `Rate`, `Unit Cost`, `PO Price`, `Agreed Price` | 剥离 `$ / € / £ / ,`，转为 4 位定点整数运算 |
| `agreed_freight` | 否 | `Agreed Freight`, `Freight Cap`, `Shipping Allowance`, `Max Freight` | 缺省视为 `$0.00`（或以 PO 内 `FREIGHT` 明细行为准） |

#### 表 2：Goods Receipts (`Receipt`，选填)
| 内部字段 ID | 必填 | 自动识别列名别名 | 聚合规则 |
| :--- | :---: | :--- | :--- |
| `po_number` | 是 | `PO Number`, `PO #`, `Created From`, `Order Ref` | 关联至主 PO |
| `sku` | 是 | `SKU`, `Item`, `Part Number`, `Part #` | 按 `po_number + sku` 汇总**累计实收数量（Cumulative Received Qty）** |
| `received_qty` | 是 | `Received Qty`, `Qty Received`, `Accepted Qty`, `Quantity` | 多次分批收货自动求和，并在详情抽屉保留各批次收货日期与单号明细 |
| `receipt_id` | 否 | `Receipt #`, `GRN`, `Packing Slip #`, `BOL #` | 用于详情证据溯源展示 |
| `receipt_date` | 否 | `Receipt Date`, `Date Received`, `Date` | ISO 日期标准化 |

#### 表 3：Vendor Invoices / Bills (`Invoice`)
| 内部字段 ID | 必填 | 自动识别列名别名 | 数据清洗规则 |
| :--- | :---: | :--- | :--- |
| `invoice_number` | 是 | `Invoice Number`, `Invoice #`, `Bill #`, `Ref No`, `Doc #` | 保留原始值，同时生成去噪指纹（剥离 `-R`, `_REV`, `/1`, 空格）用于查重 |
| `invoice_date` | 否 | `Invoice Date`, `Bill Date`, `Date` | 用于 14 天窗口期换号重复账单判定 |
| `vendor_name` | 是 | `Vendor`, `Vendor Name`, `Supplier` | 用于同供应商查重及串单校验 |
| `po_number` | 否 | `PO Number`, `PO #`, `PO Ref`, `Customer PO` | 允许为空（为空时触发孤儿账单/OCR错位检测） |
| `sku` | 否 | `SKU`, `Item`, `Part Number`, `Part #` | 允许为空（供应商合并多行开一张总发票时常不填明细 SKU） |
| `description` | 否 | `Description`, `Line Memo` | 用于识别 `Freight / Shipping / Handling` 附加费行 |
| `billed_qty` | 是 | `Billed Qty`, `Qty`, `Quantity`, `Invoiced Qty` | 若合并开票无数量则默认按 `1` 计总额 |
| `unit_price` | 是 | `Unit Price`, `Rate`, `Billed Rate`, `Cost` | 4 位定点单价 |
| `line_total` | 否 | `Amount`, `Line Total`, `Extended Amount`, `Total` | 若提供则同时校验 `billed_qty × unit_price ≈ line_total`（防发票自身算术错） |

---

## 3. 核心匹配与 7 类异常检测算法规格

系统以**每张供应商发票（`Vendor + Invoice_Number`）为审核单元**，同时下钻到每一条明细行，按以下 7 条确定性规则打标并精确计算 **争议风险金额（At-Risk / Overbilled Amount `$`）**：

| 规则代码 | 异常名称 | 严重级 | 触发判定逻辑 | 风险金额计算公式 |
| :--- | :--- | :---: | :--- | :--- |
| **`E01`** | **分批收货却超额开票**<br>*(Partial Receipt Over-Billing)* | 🔴 `CRITICAL` | 3-Way 模式下，同一 `PO + SKU` 的累计开票数量 `> 累计实收数量 (Received Qty)`（含仓库尚未收货 `Received = 0` 却提前开票） | `(累计开票数 - 累计实收数) × 发票单价` |
| **`E02`** | **超出 PO 订购总量开票**<br>*(Over-Billed vs. PO Qty)* | 🔴 `CRITICAL` | 累计开票数量 `> PO 订购数量 (Ordered Qty)`（未触发 E01 或在 2-Way 模式下生效） | `(累计开票数 - PO订购数) × 发票单价` |
| **`E03`** | **单价超协议价 / 小数点漂移**<br>*(Unit Price Drift / 10x Decimal Error)* | 🔴 `CRITICAL` | `发票单价 - PO单价 > 单价容差`；若 `发票单价 / PO单价 ∈ [9.5, 10.5]`，额外高亮 **`10x Decimal Drift!`** 标签 | `(发票单价 - PO单价) × 本单有效可付数量` |
| **`E04`** | **多行合并开票核对**<br>*(Consolidated PO Lines)*<br>*(破 `#251` 痛点)* | 🟡 `WARNING` 或 🔴 `CRITICAL` | 发票关联了有效 `PO #`，但未填明细 SKU（或单行对应 PO 多条 SKU）：引擎自动汇总该 PO 下所有订购行总额与已收货总额进行整单比对：<br>• 若 `发票金额 ≤ 已收货应计总额 + 容差` → 标 🟡 `WARNING: Consolidated Lines (Total Matches, Verify Line Breakdown)`（风险额 `$0`）；<br>• 若 `发票金额 > 已收货应计总额 + 容差` → 标 🔴 `CRITICAL: Consolidated Invoice Exceeds Received Value` | `max(0, 发票商品总额 - 该PO已收货应计总额)` |
| **`E05`** | **约定外运费 / 附加费超标**<br>*(Unagreed Freight / Surcharge)*<br>*(破 `#251` 痛点)* | 🟡 `WARNING` 或 🔴 `CRITICAL` | 识别 `SKU` 或 `Description` 匹配 `/freight|shipping|handling|delivery|fuel surcharge/i` 的费用行，对比该 PO 的约定运费上限（默认 `$0` 或 PO 内运费行金额）；超出容差即触发（默认 `>$25` 标 🔴，`$0~$25` 标 🟡） | `发票运费金额 - PO约定运费金额` |
| **`E06`** | **疑似重复发票（含改号重发）**<br>*(Suspected Duplicate Bill)*<br>*(破 `#270` 痛点)* | 🔴 `CRITICAL` | 满足以下任一条件：<br>1. **变体单号重发**：同供应商下，发票号剥离 `-R / _REV / -COPY / 空格 / 前导零` 后完全相同（如 `INV-8821` 与 `INV-8821-R`）；<br>2. **换号重发暗雷**：同供应商下发票号不同，但**发票总金额相差 `≤ $0.01`** 且（开票日期相距 `≤ 14` 天 或 指向同一 `PO #` 导致累计开票超 100%） | 该疑似重复发票的**整单总金额** |
| **`E07`** | **无关联 PO 孤儿单 / OCR 单号填反**<br>*(Orphan Bill / PO-Invoice Swap)*<br>*(破 `#254` 痛点)* | 🟡 `WARNING` | 发票未填 `PO #` 或所填 `PO #` 在 PO 表中不存在。引擎额外交叉检索：**若该行的 `Invoice_Number` 恰好等于 PO 表中某张已知 `PO_Number`**，直接提示 `OCR Field Swap: PO # entered in Invoice # column!` | 该孤儿发票整单金额（列为待核实） |

---

## 4. 实时容差控制与人工裁决工作流

### 4.1 顶部实时容差调节条（无需重新传表，拖动即刻重算）
* **单价容差（Price Tolerance）**：默认 `$0.02` 或 `0.5%`（取较大值，自动过滤四舍五入分位毛刺；支持一键切换 `$0.00 严格匹配` / `1%` / `2%`）。
* **运费容差（Freight Allowance）**：默认 `$0.00`（任何 PO 外运费均提示），支持输入免审小额运费上限（如 `$25`）。

### 4.2 人工逐单裁决状态（Human-in-the-Loop Triage）
对应 `#269/#270`“系统只标异常，人来做决定”的核心诉求，每张发票在结果表中拥有状态切换按钮：
1. **`Auto-Matched`（完全匹配，绿标）**：0 异常行，默认归入“可安全导入付款队列”并在主视图折叠。
2. **`Hold / Dispute`（暂扣争议，红标，所有 `CRITICAL` 异常单的默认状态）**：不进入 ERP 付款导入文件，自动进入《供应商争议核实清单》。
3. **`Approve Variance`（人工特批放行，蓝标）**：用户核实了三单并排抽屉后，认为运费合理或合并开票无误，点一下 `[Approve]` 即可将其移入“可安全导入付款队列”。
4. **备注输入（Audit Note）**：支持在异常单上随手敲一行备注（如 `"Hold $1,200 - 40 pcs still in transit"`），导出时原样写入备注列。

---

## 5. 内置一键试玩数据集（1-Click Sample Dataset）设计

点击首屏 **`[⚡ Load Realistic Sample Data]`** 时，立即载入以下贴合美区制造与分销实操的 6 张 PO、5 条收货记录、8 张供应商账单，一次性完整演示全部核心能力：

1. **`PO-2041`（Apex Fasteners LLC）→ 演示 `E01 分批到货却全额开票`**：订购 `100 EA` 不锈钢法兰（`$18.50/EA`），仓库实收 `60 EA`，供应商发票 `INV-9012` 却按 `100 EA` 开出 `$1,850.00` → **标红拦截超开 `40 EA ($740.00)`**。
2. **`PO-2042`（Midwest Packaging Co.）→ 演示 `E04 供应商把 3 行 PO 合并成 1 行开票 + E05 夹带约定外运费`（1:1 还原看板 `#251`！）**：PO 含 3 种纸箱规格共 `$2,400.00`（全部收齐，约定免运费），发票 `INV-4410` 未填 SKU 直接写一行 `"Corrugated Boxes - Per PO-2042" $2,400.00` 外加一行 `"Freight & Fuel Surcharge" $145.00` → **商品行智能聚合通过并提示核对明细，运费行标红拦截 `$145.00`**。
3. **`PO-2043`（Precision Valve Corp）→ 演示 `E03 单价小数点错位 / 暗涨`**：协议单价 `$4.25/EA`（`200 EA`），发票 `INV-7731` 单价录成 `$42.50/EA` → **触发 `10x Decimal Drift!` 标深红拦截 `$7,650.00` 巨额错账**。
4. **`PO-2044`（Omega Bearings Inc）→ 演示 `E06 变体单号重复开票`（1:1 还原看板 `#270`！）**：同时存在 `INV-3308`（`$1,560.00`，11月28日）与催款重发的 `INV-3308-R`（`$1,560.00`，12月04日）→ **精准识别变体单号重发，整单标红拦截 `$1,560.00`**。
5. **`INV-5590`（Delta Industrial Supply）→ 演示 `E07 OCR 把 PO 号填进发票号栏位`（1:1 还原看板 `#254`！）**：发票的 `PO Number` 为空，但 `Invoice Number` 填成了 `PO-2045` → **智能交叉命中 `PO-2045`，提示 OCR 字段填反**。
6. **`PO-2046` & `PO-2047`（2 张完全无误的标准单据）→ 演示 `正常行自动通过并折叠`**，体现“90% 噪音折叠，人只盯异常”的清爽体验。

---

## 6. 输出交付物与 `dutifly` 转化闭环

### 6.1 双文件本地一键导出（0 字节走网络）
1. **`[📥 Export Exception & Dispute Report (.csv / .xlsx)]`（异常争议追查单）**
   * 仅导出状态为 `Hold / Dispute` 及未放行 `WARNING` 的记录，包含：`Vendor, Invoice #, Invoice Date, PO #, SKU, Ordered Qty, Received Qty, Billed Qty, PO Price, Billed Price, Exception Type, At-Risk Amount ($), Plain-English Explanation, Audit Note`——财务/采购下载后可直接贴进邮件发给供应商对质。
2. **`[✅ Export Approved Bills for QBO / ERP Import (.csv)]`（干净可入账应付导入表）**
   * 仅导出 `Auto-Matched` + 人工点击 `Approve Variance` 的安全账单，整理为兼容 QuickBooks Online / NetSuite Bill Import 的干净标准列结构。

### 6.2 底部动态数据驱动的 `dutifly` 转化钩子
当检测出异常后，工作台下方紧接非弹窗式的对比行动卡，文案随当前计算结果实时变化：
* **动态标题**：`Caught {exceptionCount} billing exceptions (${atRiskDollars} at risk) across {invoiceCount} invoices.`
* **痛点升维文案**：*"Tired of downloading PDFs from emails, exporting 3 CSVs from ERP, and running manual checks every week? Connect your AP inbox and QuickBooks / NetSuite in **dutifly** — automatically extract bills, run 3-way pre-checks on schedule, and review side-by-side diffs before approving a single write."*
* **双行动按钮**：`[Download dutifly for macOS / Windows (3 Free Runs)]`（自动识别访客系统） + `[See 15s Zero-Upload Workflow]`。

---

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

---

# 04 · 项目排期路线图、跨岗协作 SOP 与出厂验收门禁

## 1. 首款工具（MVP）今晚交付施工拆解

目标：一次性搭好 **「独立工具站公共底座 + 首款《三方匹配异常快检器》完整可上线版本」**。

| 阶段 | 模块任务 | 预计耗时 | 关键交付物 |
| :--- | :--- | :---: | :--- |
| **Step 1** | 初始化 Vite + React + TS + Tailwind + SheetJS 独立工程与零外传守卫 | 25 min | 可编译纯静态骨架、`zeroUploadGuard`、`moneyMath` 定点金额库 |
| **Step 2** | 开发通用上传解析器（`fileParser`）与智能表头映射器（`columnMapper`） | 35 min | 支持 `.csv / .xlsx` 拖拽解析、自动别名绑定与手动修正条 |
| **Step 3** | 实现三方匹配引擎（`engine.ts`）与真实工业/财务内置数据集（`sampleData.ts`） | 45 min | 7 类异常规则（含合并行聚合、部分收货、10x小数点错位、变体重复单、OCR填反） |
| **Step 4** | 构建高精度审计工作台 UI、三单并排证据抽屉、双 CSV 导出与 `?embed=1` 模式 | 45 min | 完整交互界面、人工 `Hold / Approve` 实时重算、动态 `dutifly` 转化横幅 |
| **Step 5** | 出厂门禁自测（F12 `0B` 外传核验、导出文件 Excel 打开核验、SEO Schema 注入） | 20 min | 生产级 `dist/` 静态包，随时可部署或截图喂给内容组 |

---

## 2. Top 1 – Top 5 滚动开发路线图与组件复用矩阵

首款工具建好底座后，后续每周按 2 款节奏推进全看板高优场景，公共 UI 与解析底座复用率达 **75%+**：

| 批次 | 工具名称 | 看板真帖锚点 | 直接复用的底座组件 | 仅需新增的独立逻辑 |
| :--- | :--- | :--- | :--- | :--- |
| **#1（今晚）** | **三方匹配异常快检器**<br>*(PO vs Receipt vs Invoice)* | `#251`, `#254`, `#269`, `#270` | 全套底座首次沉淀 | 3表聚合、合并开票识别、变体重复单号检测 |
| **#2（电商线首推）** | **多平台每日订单扣库存与超卖预警转换器**<br>*(Shopify / Amazon / eBay Stock Deductor)* | `#52`, `#297`, `#302` | `Dropzone`、`ColumnMapper`、`KpiCards`、`Exporter`、`CtaBanner` | 主库存表减去多渠道订单 SKU 汇总，生成 Shopify/eBay 库存导入 CSV |
| **#3（财务线王牌）** | **Etsy / Shopify 月度 CSV vs 1099-K / QBO 对冲快检器** | `#200`, `#162` + PPT首款点名 | 同上（支持一次拖入 12 个月 CSV 批量合并） | 剥离代缴税与 Deposit 行、拆解退款反冲/保留款/跨年时间差、查重复存款 |
| **#4（制造采购线）** | **供应商涨价表核查（料号映射+小数点防错）& ERP 导入预检器** | `#151 (R02)`, `#139` | 同上 + 复用 #1 的 `10x Decimal Drift` 算法 | 厂商料号映射内部 SKU、涨幅阈值滑块筛选、生成 Epicor/QBO 改价导入表 |
| **#5（仓储履约线）** | **无 WMS 多批次 / 按箱拆单校验 & NetSuite / Epicor 发货导入生成器** | `#187`, `#307` | 同上 | 批次数量求和校验 / 按箱自动拆行，输出 NetSuite Item Fulfillment 标准 CSV |

---

## 3. 跨岗协作 SOP：每上线 1 款工具向队友交付的「5 件套素材包」

根据团队最新分工（你负责**提炼痛点素材 + 开发网页小工具**，其他同事负责**养号回帖、写文章、做视频**），每上线一款小工具，同步向团队输出一份标准化**《工具与内容素材包》**：

1. **双形态访问地址**：
   * **社区二楼直发独立链接**：`https://.../tools/3-way-match-checker?utm_source=reddit&utm_medium=comment`
   * **官网文章一键内嵌代码**：`<iframe src="https://.../tools/3-way-match-checker?embed=1" width="100%" height="680" frameborder="0"></iframe>`
2. **现成“红框图”与录屏演示点位（免队友自己找系统造数据）**：
   * 告诉写文章/录视频同事：打开工具点一下 `[⚡ Load Realistic Sample Data]`，依次点开前 3 条标红异常行（分批收货超开 `$740`、3行合并开票夹带运费 `$145`、单价小数点错位 `$7,650`），三单并排抽屉里已经自带红色高亮框，直接截图/录 10 秒 GIF 即可嵌入文章和视频。
3. **看板一手痛点原话与行话清单**：
   * 附上该工具对应的看板原帖摘录（如 `#251` 原话、地道英文术语 `3-way match`, `consolidated lines`, `partial goods receipt`, `freight variance`），供写文章同事人工撰写开头前 120 词。
4. **配套样本 CSV 下载包**：
   * 工具内置一键导出 3 张原始示例 CSV，SEO 同事可直接打包成免费模板分发至 Notion / Gumroad / GitHub 铺高权重外链。
5. **社区二楼应邀回复标准英文话术（2 句免封号互助模板）**：
   * 供社区同事在真楼主追问“怎么快速查合并行和分批到货差异”时直接粘贴使用（强调 `runs 100% locally in browser, zero upload`）。

---

## 4. 出厂验收硬门禁清单（Definition of Done）

每款小工具上线移交前，必须逐项打勾通过以下 6 项自检：

- [ ] **门禁 1｜零数据上传铁证**：打开 Chrome DevTools `F12 -> Network`，执行“加载示例数据、上传本地 `.csv/.xlsx`、切换容差、导出两份报表”全流程，确认 **0 条外部网络请求（外部上传 = `0 Bytes`）**。
- [ ] **门禁 2｜3 秒一键试玩可用**：无痕窗口首次打开，点击 `[⚡ Load Realistic Sample Data]` 在 `< 300ms` 内完整渲染 KPI 风险金额与异常列表，0 控制台报错。
- [ ] **门禁 3｜真实脏数据容错**：测试带 `$1,250.50` 货币符号、带 BOM 头 UTF-8 CSV、末尾多余空行、前导零单号（`00482`）及大小写不一致表头，解析准确率 100%，导出 CSV 用 Excel 打开无乱码、无 `#REF!`。
- [ ] **门禁 4｜`?embed=1` 内嵌纯净度**：加上 `?embed=1` 参数访问时，顶栏与底部长 FAQ 自动隐藏，无横向滚动条，高度自适应正常。
- [ ] **门禁 5｜SEO 结构化元数据**：独立页面源码包含合法的 `SoftwareApplication` 与 `FAQPage` JSON-LD Schema，首屏 `LCP < 1.8s`。
- [ ] **门禁 6｜客户端转化钩子闭环**：底部 `dutifly` 下载引导横幅正确显示动态拦截金额，自动识别 macOS / Windows 系统并携带完整 UTM 归因参数。
