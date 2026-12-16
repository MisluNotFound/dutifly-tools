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
| `po_line` | 否 | `PO Line`, `PO Line No`, `Line` | 校验账单的采购行引用；同一 SKU 在多个采购行时支持分行核对 |
| `vendor_name` | 是 | `Vendor`, `Vendor Name`, `Supplier`, `Company Name` | 标准化大小写与常见后缀（`Inc.`, `LLC`, `Co.`）用于跨单比对 |
| `sku` | 否* | `SKU`, `Item`, `Part Number`, `Part #`, `Item Code`, `Product` | 去空格大写；若为空则退化为按行号或整单金额匹配 |
| `description` | 否 | `Description`, `Memo`, `Item Description` | 保留原文供人工并排核对 |
| `ordered_qty` | 是 | `Ordered Qty`, `Qty`, `Quantity`, `PO Qty`, `Order Qty` | 解析千分位数字，支持小数数量 |
| `unit_price` | 是 | `Unit Price`, `Rate`, `Unit Cost`, `PO Price`, `Agreed Price` | 剥离 `$ / € / £ / ,`，转为 4 位定点整数运算 |
| `agreed_freight` | 否 | `Agreed Freight`, `Freight Cap`, `Shipping Allowance`, `Max Freight` | 无明确文本条款时优先使用此数值；无此列时可用 PO 的运费明细金额 |
| `freight_terms` | 否 | `Freight Terms`, `Shipping Terms`, `Freight Allowance Terms` | 识别 `Cap $45` / `Max $45` / `Up to $45` 及 `FFA over $1,500` 等条款 |
| `uom` | 否 | `UOM`, `Unit of Measure`, `Unit` | 辅助区分无 SKU 的实物和运费行 |

#### 表 2：Goods Receipts (`Receipt`，选填)
| 内部字段 ID | 必填 | 自动识别列名别名 | 聚合规则 |
| :--- | :---: | :--- | :--- |
| `po_number` | 是 | `PO Number`, `PO #`, `Created From`, `Order Ref` | 关联至主 PO |
| `po_line` | 否 | `PO Line`, `PO Line No` | 有行号时保留分行收货余额；无行号时保留 SKU 汇总 |
| `sku` | 是 | `SKU`, `Item`, `Part Number`, `Part #` | 按 `po_number + sku` 汇总**累计实收数量（Cumulative Received Qty）** |
| `received_qty` | 是 | `Received Qty`, `Qty Received`, `Quantity Change`, `Accepted Qty`, `Quantity` | 允许正负冲销行，按 `PO + SKU` 汇总已过账数量；草稿状态不计入实收，净实收小于零时提示核查 |
| `receipt_id` | 否 | `Receipt #`, `GRN`, `Packing Slip #`, `BOL #` | 用于详情证据溯源展示 |
| `receipt_date` | 否 | `Receipt Date`, `Date Received`, `Date` | ISO 日期标准化 |

#### 表 3：Vendor Invoices / Bills (`Invoice`)
| 内部字段 ID | 必填 | 自动识别列名别名 | 数据清洗规则 |
| :--- | :---: | :--- | :--- |
| `invoice_number` | 是 | `Invoice Number`, `Invoice #`, `Bill #`, `Ref No`, `Doc #` | 保留原始值，同时生成去噪指纹（剥离 `-R`, `_REV`, `/1`, 空格）用于查重 |
| `voucher_number` | 否 | `AP Voucher No.`, `AP Voucher Number`, `Voucher No` | 内部应付凭证号；用于分组，供应商发票号仍用于查重 |
| `payment_status` | 否 | `Payment Status`, `Bill Payment Status` | 已付款凭证计入累计开票，单列为历史且不进入本批导出 |
| `invoice_date` | 否 | `Invoice Date`, `Bill Date`, `Date` | 用于 14 天窗口期换号重复账单判定 |
| `vendor_name` | 是 | `Vendor`, `Vendor Name`, `Supplier` | 用于同供应商查重及串单校验 |
| `po_number` | 否 | `PO Number`, `PO #`, `PO Ref`, `Customer PO` | 允许为空（为空时触发孤儿账单/OCR错位检测） |
| `po_line` | 否 | `PO Line`, `PO Line No` | 错行或引用了其它 SKU 的行时暂缓；重复 SKU 缺行号时提示分摊 |
| `sku` | 否 | `SKU`, `Item`, `Part Number`, `Part #` | 允许为空（供应商合并多行开一张总发票时常不填明细 SKU） |
| `description` | 否 | `Description`, `Line Memo` | 用于识别 `Freight / Shipping / Handling` 附加费行 |
| `billed_qty` | 是 | `Billed Qty`, `Qty`, `Quantity`, `Invoiced Qty` | 允许负数量贷项通知单并冲减累计开票数量；单纯负金额的贷项只冲金额。若合并开票无数量则默认按 `1` 计总额 |
| `unit_price` | 是 | `Unit Price`, `Rate`, `Billed Rate`, `Cost` | 4 位定点单价 |
| `line_total` | 否 | `Line Amount`, `Amount`, `Line Total`, `Extended Amount`, `Total` | 允许负金额贷项通知单；以原始金额入账，并校验数量与单价计算结果（贷项金额可单独带负号） |
| `uom` | 否 | `UOM`, `Unit of Measure`, `Unit` | 辅助区分无 SKU 的实物和运费行 |

---

## 3. 核心匹配与异常检测算法规格

有内部应付凭证号时，以同供应商的每张凭证为审核单元；没有时，按 `Vendor + Invoice_Number` 分组。结果按明细行标出异常和风险金额。同供应商的同一发票录入多个凭证时，相关未付凭证全部暂缓，重复付款金额按额外副本计一次。已过账收货而整张采购单在导出中无关联账单时，单列跟进，不进入付款队列。

| 规则代码 | 异常名称 | 严重级 | 触发判定逻辑 | 风险金额计算公式 |
| :--- | :--- | :---: | :--- | :--- |
| **`E01`** | **分批收货却超额开票**<br>*(Partial Receipt Over-Billing)* | 🔴 `CRITICAL` | 3-Way 模式下，同一 `PO + SKU` 的累计开票数量 `> 累计实收数量 (Received Qty)`（含仓库尚未收货 `Received = 0` 却提前开票） | `(累计开票数 - 累计实收数) × 发票单价` |
| **`E02`** | **超出 PO 订购总量开票**<br>*(Over-Billed vs. PO Qty)* | 🔴 `CRITICAL` | 累计开票数量 `> PO 订购数量 (Ordered Qty)`（未触发 E01 或在 2-Way 模式下生效） | `(累计开票数 - PO订购数) × 发票单价` |
| **`E03`** | **单价超协议价 / 小数点漂移**<br>*(Unit Price Drift / 10x Decimal Error)* | 🔴 `CRITICAL` | `发票单价 - PO单价 > 单价容差`；若 `发票单价 / PO单价 ∈ [9.5, 10.5]`，额外高亮 **`10x Decimal Drift!`** 标签 | `(发票单价 - PO单价) × 本单有效可付数量` |
| **`E04`** | **多行合并开票核对**<br>*(Consolidated PO Lines)*<br>*(破 `#251` 痛点)* | 🟡 `WARNING` 或 🔴 `CRITICAL` | 发票关联了有效 `PO #`，但未填明细 SKU（或单行对应 PO 多条 SKU）：引擎自动汇总该 PO 下所有订购行总额与已收货总额进行整单比对：<br>• 若 `发票金额 ≤ 已收货应计总额 + 容差` → 标 🟡 `WARNING: Consolidated Lines (Total Matches, Verify Line Breakdown)`（风险额 `$0`）；<br>• 若 `发票金额 > 已收货应计总额 + 容差` → 标 🔴 `CRITICAL: Consolidated Invoice Exceeds Received Value` | `max(0, 发票商品总额 - 该PO已收货应计总额)` |
| **`E05`** | **约定外运费 / 附加费超标**<br>*(Unagreed Freight / Surcharge)*<br>*(破 `#251` 痛点)* | 🟡 `WARNING` 或 🔴 `CRITICAL` | 已匹配商品和正常 SKU 优先保留为商品；运费通过费用码，或无 SKU、数量不超过 1、无实物单位且有明确费用描述识别。商品合并核对单独计算。费额与 PO 运费上限比对：满额包邮按商品订购额判断，达标后上限为 `$0`；否则使用明确的文本上限、数值或 PO 运费行。无条款及额度时默认 `$0`；有条款但额度不明时提示人工确认。 | `本单运费 - PO剩余运费额度` 的正差额 |
| **`E06`** | **疑似重复发票（含改号重发）**<br>*(Suspected Duplicate Bill)*<br>*(破 `#270` 痛点)* | 🔴 `CRITICAL` | 满足以下任一条件：<br>1. **变体单号重发**：同供应商下，发票号剥离 `-R / _REV / -COPY / 空格 / 前导零` 后完全相同（如 `INV-8821` 与 `INV-8821-R`）；<br>2. **换号重发暗雷**：同供应商下发票号不同，但**发票总金额相差 `≤ $0.01`** 且（开票日期相距 `≤ 14` 天 或 指向同一 `PO #` 导致累计开票超 100%） | 该疑似重复发票的**整单总金额** |
| **`E07`** | **无关联 PO 孤儿单 / OCR 单号填反**<br>*(Orphan Bill / PO-Invoice Swap)*<br>*(破 `#254` 痛点)* | 🟡 `WARNING` | 发票未填 `PO #` 或所填 `PO #` 在 PO 表中不存在。引擎额外交叉检索：**若该行的 `Invoice_Number` 恰好等于 PO 表中某张已知 `PO_Number`**，直接提示 `OCR Field Swap: PO # entered in Invoice # column!` | 该孤儿发票整单金额（列为待核实） |
| **`PO_LINE`** | **采购行引用错误** | 🔴 `CRITICAL` | 发票填了 `PO Line` 且采购单有行号，但被引用的行不存在或该行 SKU 不符。有效行号优先使用该行的价格和可分配收货量。`PO + SKU` 跨多行却缺少分行依据时，报 `E04` 人工分摊。 | 引用错误本身不计金额差额，独立计算数量及价格差异 |

---

## 4. 实时容差控制与人工裁决工作流

### 4.0 导入容错与复核金额

- CSV／Excel 在前 20 行寻找业务表头，保留前导零；忽略分节标题和汇总行。连续分组明细可继承同单主键，新的发票不会继承上一张发票的 PO。
- 金额用四位定点运算，支持会计括号、尾随负号和常见千分位格式。缺一项数量或单价可用行金额反推；重复整单金额可由行数量和单价还原。
- 同额、同供应商、近日期只作查重候选。有效 PO 不同或一张缺 PO 时，不会据此拦另一张；有部分收货额度可覆盖时，按真实短收差额报告。
- 退货冲减正式收货，待过账／待质检另列。贷项从付款队列排除，单独提供可冲销清单和引用原发票的欠冲差额。缺失 PO 或无效采购行的金额列为待核实敞口，和确认的风险分开。
- 税费、运费和折扣独立分类；明确的数字运费额度优先于文本条款。包装等价仅在单位、倍率、单价和行金额均有依据时提示确认。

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
