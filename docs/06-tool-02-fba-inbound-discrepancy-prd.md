# 05 · 第二款工具需求与容错内核设计文档（PRD）：FBA 入仓短少 & Inventory Ledger 索赔快检器

* **英文正式名称**：`FBA Inbound Discrepancy Checker`
* **页面副标题**：`Compare what you shipped with Amazon’s Inventory Ledger receipts and prior reimbursements.`
* **路由路径**：`/tools/fba-inbound-discrepancy-checker`（文章内嵌：`/tools/fba-inbound-discrepancy-checker?embed=1`）
* **目标精准搜索词（低 KD 高付费意图）**：
  * `fba inventory ledger reconciliation excel`
  * `amazon fba inbound shipment discrepancy checker`
  * `fba negative receipt inventory ledger`
  * `fba missing units closed shipment claim template`
  * `fba reimbursement audit without sp-api`
  * `reconcile 3pl bol with amazon fba inbound`

---

## 1. 业务背景、核心痛点与产品边界

### 1.1 解决的真实痛点
美区亚马逊 FBA 卖家与电商跟单员每发一票货进入亚马逊仓库（如 `ONT8`、`FTW1`、`SMF3`），在入仓签收与跨仓调拨（FC Transfer）环节都会面临三大痛点：
1. **台账正负冲抵迷雾**：亚马逊强制分仓调拨后，官方唯一认账的 `Inventory Ledger (Detailed View)` 中同一票货会被拆成数十行流水——今天在 `ONT8` 记 `Receipts +120`，一周后在 `SMF3` 突然记一笔负数反冲 `Receipts -24`，中间还混杂大量 `WhseTransfers`、`Adjustments` 与销售出库行，普通 Excel `VLOOKUP` 完全算不清真实净入库量。
2. **索赔窗口两头踩雷**：货件还在转运观察期就急着开 Case 会遭客服秒拒并留“已核查”案底（早产开 Case）；而一旦超过亚马逊主动入仓索赔窗口期（目前已缩短至约 **60 天**），几千美金漏收货款直接作废。
3. **本地核查**：多店铺卖家与代运营人员希望直接核对导出的报表，无需登录或授权 API，文件留在浏览器内处理。

### 1.2 小工具与 `dutifly` 主产品的能力分水岭
* **免费网页小工具（本工具）**：用户手动导出发货单与亚马逊 `Inventory Ledger CSV` 拖入浏览器 → 3 秒本地算出净漏收件数、扣除已赔偿额、识别错扫对冲与 60 天过期倒计时 → 一键复制开 Case 标准英文申诉信及下载索赔核对表。
* **`dutifly` 桌面工作台（转化目标）**：按周核查各店台账与 3PL 签收单，在设定的复核日前提醒运营人员整理 `BOL / 采购发票` 等证据，经人工确认后处理。

---

## 2. 输入槽位设计与全别名表头映射规范

完全复用独立工具站现有的 **3 槽位极简上传架构（2 必填 + 1 选填）**，支持 `.csv`、`.tsv`、`.txt`、`.xlsx`、`.xls`：

| 槽位 | 界面显示标题 | 是否必填 | 支持的真实业务文件来源 |
| :--- | :--- | :---: | :--- |
| **Slot 1** | **Shipped FBA Shipments**<br>*(What you / 3PL shipped)* | **必填** | ① Seller Central 货件页导出的单货件/多货件 `.tsv / .csv / .txt`（支持一次拖入多个单货件文件自动合并）；<br>② 3PL 仓库发货台账 / ERP 装箱单（Packing List / BOL Log）；<br>③ Send to Amazon 分箱明细表（Box Content Excel）。 |
| **Slot 2** | **Inventory Ledger (Detailed)**<br>*(What Amazon recorded)* | **必填** | ① Seller Central → `Reports → Fulfillment → Inventory Ledger → Detailed View (.csv)`（主推标准源）；<br>② 向下兼容旧版 `Received Inventory Report (.csv / .txt)`。 |
| **Slot 3** | **Reimbursements Report**<br>*(Already paid by Amazon)* | **选填** | Seller Central → `Reports → Fulfillment → Reimbursements (.csv / .txt)`。上传后自动核减亚马逊已赔付件数，防止重复开 Case；未上传时按毛短少件数运行。 |

### 2.1 三表标准字段字典与自动映射别名（Auto-Mapper）

#### 表 1：Shipped FBA Shipments（发货基准表）
| 内部字段 | 必填 | 自动识别列名别名（忽略大小写、空格、点号、下划线） | 说明与降级规则 |
| :--- | :---: | :--- | :--- |
| `shipment_id` | 是* | `Shipment ID`, `FBA Shipment ID`, `Shipment #`, `Reference ID`, `Shipment` | *注：若导出表正文无此列，自动从文件顶部元数据区提取 `Shipment ID` 回填 |
| `fnsku` | 三选一 | `FNSKU`, `Fulfillment Network SKU`, `Amazon Barcode` | `fnsku` / `msku` / `asin` 至少命中一列即可关联 |
| `msku` | 三选一 | `Merchant SKU`, `MSKU`, `Seller SKU`, `SKU`, `Item`, `Part Number` | 3PL 与 ERP 装箱单最常用的商品编码列 |
| `asin` | 三选一 | `ASIN`, `Amazon ASIN` | 制造商条码混储（Commingled）货件常与 FNSKU 相同 |
| `shipped_qty` | 是 | `Shipped`, `Shipped Qty`, `Qty Shipped`, `Units Shipped`, `Quantity Shipped`, `Packed Qty` | 注意：当表内同时存在 `Shipped` 与 `Received` 列时，严禁把模糊词 `Quantity` 错绑到 `Received` |
| `unit_value` | 否 | `Unit Cost`, `COGS`, `Sourcing Cost`, `Unit Value`, `Cost`, `Unit Price`, `Net Proceeds` | 用于估算可索赔金额；缺失时使用 `Rules ▾` 中的默认单件成本（默认 `$15.00`，支持行内改价） |
| `shipment_status` | 否 | `Status`, `Shipment Status` | 如 `CLOSED`, `RECEIVING`, `DELIVERED`, `IN_TRANSIT`, `WORKING` |
| `ship_date` | 否 | `Ship Date`, `Created Date`, `Date Shipped`, `Delivery Date`, `BOL Date` | 用于计算在途冷却期与 60 天索赔截止倒计时 |
| `destination_fc` | 否 | `Destination FC`, `Ship To`, `Fulfillment Center`, `FC`, `Destination` | 如 `ONT8`, `FTW1`（亦可从顶部元数据提取） |
| `bol_tracking` | 否 | `BOL #`, `BOL`, `PRO #`, `Tracking #`, `Tracking ID`, `ISA #` | 开 Case 必填签收凭证号，原样带入申诉模板 |
| `title` | 否 | `Title`, `Product Name`, `Item Description`, `Description` | 供界面与导出报表可读展示 |

#### 表 2：Inventory Ledger — Detailed View（亚马逊库存分类账明细）
| 内部字段 | 必填 | 自动识别列名别名 | 处理规范 |
| :--- | :---: | :--- | :--- |
| `event_date` | 是 | `Date`, `Date and Time`, `Snapshot Date`, `Received Date` | 解析并归一化为 `YYYY-MM-DD`，保留最晚收货日算账龄 |
| `reference_id` | 是 | `Reference ID`, `FBA Shipment ID`, `fba-shipment-id`, `Shipment ID` | 关联表 1 的 `shipment_id` |
| `event_type` | 否* | `Event Type`, `Transaction Type` | *`Inventory Ledger` 必填，仅取 `Receipts` 类事件；若为旧版 `Received Inventory` 无此列则全表视为 `Receipts` |
| `fnsku` | 三选一 | `FNSKU`, `fnsku` | 同时用于构建内存 `(FNSKU ↔ MSKU ↔ ASIN)` 全局桥接字典 |
| `msku` | 三选一 | `MSKU`, `Merchant SKU`, `sku`, `Seller SKU` | 同上 |
| `asin` | 三选一 | `ASIN`, `asin` | 同上 |
| `quantity` | 是 | `Quantity`, `quantity`, `Received Qty` | **必须允许负数**（盘点反冲扣减行如 `-24`）并做代数求和 |
| `fc` | 否 | `Fulfillment Center`, `fulfillment-center-id`, `FC`, `Warehouse` | 记录实际扫描仓（常与目的仓不同，如发 `ONT8` 却在 `SMF3` 反冲） |
| `disposition` | 否 | `Disposition`, `Condition` | 区分 `SELLABLE` 与入仓即损 `WAREHOUSE_DAMAGED / CARRIER_DAMAGED` |

#### 表 3：FBA Reimbursements Report（已赔偿报告，选填）
| 内部字段 | 必填 | 自动识别列名别名 | 处理规范 |
| :--- | :---: | :--- | :--- |
| `reimb_date` | 否 | `approval-date`, `Approval Date`, `Date` | 赔偿批准日期 |
| `reimb_id` | 否 | `reimbursement-id`, `Reimbursement ID` | 赔偿流水号 |
| `case_or_ship_id` | 否 | `fba-shipment-id`, `Shipment ID`, `case-id`, `Case ID` | 若无 Shipment ID 列，支持从备注或按同窗口期同 SKU 入仓丢失原因归因 |
| `reason` | 否 | `reason`, `Reason` | 仅统计入仓相关赔偿（`Lost_Inbound`, `Damaged_Inbound`, `Lost:Inbound`） |
| `fnsku` / `msku` / `asin` | 三选一 | `fnsku`, `sku`, `asin` | 通过全局桥接字典对齐商品 |
| `reimb_qty` | 是 | `quantity-reimbursed-total`, `Quantity Reimbursed Total`, `Reimbursed Qty` | 若无总数列，自动取 `quantity-reimbursed-cash + quantity-reimbursed-inventory`（含负数赔偿撤回） |
| `reimb_amount` | 否 | `amount-total`, `Amount Total` | 已获赔现金金额 |

---

## 3. 真实表格脏数据与亚马逊业务陷阱：9 层内核防御规范

以下 9 类场景均为真实卖家导表时最高频触发程序崩溃或算错钱的暗坑，必须在解析与匹配内核中**预先静默消化**，绝不抛给用户手工修表：

### 3.1 Seller Central 货件导出表的「顶部键值元数据头（Preamble Block）」提取与多文件合并
* **现实数据长相**：卖家在 Seller Central 货件页点击 `Download SKU list (.tsv/.csv)` 得到的文件，前 7–10 行根本不是表格，而是两列键值对：
  ```text
  Shipment ID    FBA1892K4L1P
  Name           STA (11/10/2026)-ONT8
  Ship To        ONT8 - Moreno Valley, CA
  Status         CLOSED
  Total Units    480
  （空行）
  Merchant SKU   Title   ASIN   FNSKU   Condition   Shipped   Received
  ```
  且下方的明细表里**根本没有 `Shipment ID` 这一列**！
* **内核预先处理**：
  1. 扫描文件前 20 行：在找到命中 `≥ 3` 个商品表头词（如 `Merchant SKU + FNSKU + Shipped`）的真实表头行之前，逐行提取上方的键值对（匹配 `Shipment ID` → 提取 `FBA[A-Z0-9]{6,14}`；匹配 `Ship To` → 提取仓库码 `ONT8`；匹配 `Status` → 提取货件状态）。
  2. 若下方数据表缺少 `Shipment ID` 列，自动将提取到的 `FBA1892K4L1P` 注入该文件每一条明细行。
  3. **Slot 1 支持一次框选拖入 `1~50` 个单货件导出文件**，内核自动逐个提取头部 `Shipment ID` 后合并为一张统一发货总表。

### 3.2 伪装成 `.csv / .txt` 的 `TSV` 制表符文件与未闭合引号吞行防御
* **现实数据长相**：亚马逊一半以上的后台下载文件后缀是 `.txt` 或 `.csv`，但内部实际用 `\t`（Tab）分隔；同时商品标题常含英寸符号 `"` 与逗号，如 `Heavy-Duty 24" Silicone Mat, Black (2-Pack)`。标准 CSV 解析器一旦按双引号配对，会把 `24"` 当作引号起点，一口气吞掉后面几百行数据导致全表行数丢失！
* **内核预先处理**：
  1. **分隔符嗅探**：对比前 15 行非空行中 `\t`、`,`、`;` 的每行计数方差；若真实表头行含 `≥ 3` 个 `\t`，强制切换为 TSV 解析模式。
  2. **TSV 引号安全模式**：在 TSV 模式下，若某个 `\t` 后的字段首字符不是 `"`，则该字段内部的 `"`（如 `24"`）一律视为普通英寸字符，严禁跨行吞并；仅当字段首尾均为 `"` 时才剥离外层引号。
  3. 自动剥离 UTF-8 BOM（`\uFEFF`）、不间断空格（`\u00A0`）及零宽字符。

### 3.3 报表错传与槽位拖反的「智能嗅探自愈（Report Signature Sniffer）」
* **现实数据长相**：
  * 情况 A：卖家下载 `Inventory Ledger` 时忘了切 `Detailed View`，传了默认的 **`Summary View`（汇总视图）**——表里只有按月/按日汇总的 `Starting Warehouse Balance, Receipts, Ending Warehouse Balance`，完全没有 `Reference ID`（货件号），无法定位哪票货丢了。
  * 情况 B：卖家顺手把 `Inventory Ledger` 拖进了 Slot 1，把 `Packing List` 拖进了 Slot 2。
* **内核预先处理**：
  * 检测到 `Starting Warehouse Balance` + `Ending Warehouse Balance` 签名时，拦截并弹出极简友好指引：*“You uploaded Inventory Ledger (Summary View), which hides FBA Shipment IDs. In Seller Central → Inventory Ledger, click **Detailed View** before downloading CSV.”*
  * 若 Slot 1 文件包含 `Event Type` + `Disposition` 而 Slot 2 文件包含 `Shipped Qty`，内核**自动互换两槽位解析结果**并轻提示 `Swapped file slots automatically`，零报错继续运行。

### 3.4 条码前导零截断与 Excel 科学计数法损坏检测
* **现实数据长相**：卖家用 Excel 打开过 CSV 又点保存，导致纯数字 `MSKU`（如 `004820` → `4820`、形如 `3E04` 的型号变成 `30000`）或 18 位 UPS/BOL 单号变成 `1.23457E+17`。
* **内核预先处理**：
  * 读取 `.xlsx` 或 `.csv` 时，所有 ID 列（`Shipment ID`, `FNSKU`, `MSKU`, `ASIN`, `Reference ID`, `BOL/Tracking`）一律禁用数值推断，强制读取原始文本（`raw: false / formatted text` 或原始字节串）。
  * 正则扫描 ID 列：若发现 `/^\d+\.\d+E\+\d+$/i`，在结果页顶部提示黄色数据质量警告：*“Some IDs (e.g. `1.23E+11`) were corrupted by Excel scientific notation. Export fresh CSV from Seller Central without saving in Excel.”*
  * 货件号归一化：去首尾空格并转大写；若某行 `Reference ID` 带有前缀备注（如 `"Shipment FBA1892K4L1P - Box 2"`），正则提取标准 FBA 货件号 `/\b(FBA[A-Z0-9]{6,14})\b/i` 作为关联主键。

### 3.5 跨表编码不一致的「三级级联 + 台账自建桥接图谱」（`FNSKU ↔ MSKU ↔ ASIN`）
* **现实数据长相**：
  * 3PL 仓库发货单只记卖家内部编码 `MSKU`（如 `KB-881-BLK`），而赔偿表或部分报表只认 `FNSKU`（`X002A9B1C2`）；
  * 卖家采用制造商条码混储（Commingled Inventory），此时亚马逊生成的 `FNSKU` 直接等于 `ASIN`（`B09X...`）；
  * 卖家后台 `MSKU` 大小写不一致（`kb-881-blk` vs `KB-881-BLK`）。
* **内核预先处理**：
  1. **构建全局商品桥接图谱**：扫描 `Inventory Ledger` 全表（该表每一行天然同时携带 `FNSKU + MSKU + ASIN`），在内存中建立双向映射表 `msku_norm -> fnsku` 与 `asin_norm -> Set<fnsku>`。
  2. **统一主键归一**：表 1 某行若缺 `FNSKU`，先用 `msku_norm` 查桥接表补齐 `FNSKU`；若仍缺且该货件内该 `ASIN` 唯一对应 1 个 SKU，则用 `ASIN` 补齐。
  3. **同 ASIN 多 MSKU 防串行**：若同一货件内有两个不同状态的 `MSKU`（如新品与翻新品）共用同一 `ASIN` 且均缺 `FNSKU`，按 `Shipment ID + ASIN` 合并核对总量并标注 `Merged 2 MSKUs sharing ASIN`，绝不把后一行覆盖前一行。

### 3.6 分箱装箱单（Box-Level Rows）同 SKU 累加与尾部 `Total` 汇总行剥离
* **现实数据长相**：3PL 装箱单或 Send to Amazon 分箱表里，同一票 `FBA1892K4L1P` 的 `X002A9B1C2` 分装在 8 个纸箱里，表里就有 **8 行相同的 `Shipment ID + FNSKU`**（每行 `60` 件，底部还有第 9 行写着 `Total | 480`）。
* **内核预先处理**：
  * **剥离汇总行**：首列/标题列命中 `/^(grand\s+)?total(s)?$|^total\s+(skus|units)$/i` 或无商品码仅有总数的尾部汇总行自动丢弃，防发货量翻倍。
  * **复合键累加**：表 1 严格按 `(Normalized_Shipment_ID, Canonical_Item_Key)` **累加 `Shipped Qty`**（`60 × 8 = 480`），同时保留箱数计数（`8 rows aggregated`）供详情抽屉核查。

### 3.7 `Inventory Ledger` 事件严格过滤与「负数盘点反冲行（Negative Receipts）」代数求和
* **现实数据长相**：`Inventory Ledger` 中同一个 `FNSKU` 混有 `Receipts`、`Shipments`（销售出库 `-1`）、`WhseTransfers`（跨仓调拨 `-48 / +48`）、`Adjustments`、`CustomerReturns`。而在 `Receipts` 事件内部，经常出现先在初收仓 `+120`、两周后在目的仓出现一行 **`Receipts | -24`** 的负数冲减！
* **内核预先处理**：
  1. **事件白名单隔离**：计算入仓实收量时，**严格只纳入 `Event Type` 归一化后等于 `receipts` 的行**（忽略 `Shipments`、`CustomerReturns`、`WhseTransfers` 等非入仓签收行，防止把正常卖出的货误算成入仓丢货）。
  2. **放行并累加所有负数 `Receipts`**：上传校验器对 `Quantity` 使用 `Number.isFinite(qty)`（**严禁拦截负数**！）。同一 `(Shipment_ID, Item_Key)` 下所有正负 `Receipts` 行做精确整数累加（`+120 + (-24) = 净实收 96`），并在详情抽屉完整展示每一次正负扫描的日期与仓库轨迹（`11/14 ONT8 +120` → `11/23 SMF3 -24`），直接作为向亚马逊申诉“仓库先收后扣”的铁证。

### 3.8 同货件跨 SKU「串货错扫对冲（Cross-SKU Switcheroo）」与「入仓即损（Damaged Disposition）」
* **现实数据长相**：
  * **串货错扫**：同箱发了 `50` 件黑色、`50` 件白色；仓库工人拿黑色条码扫了整箱，台账变成黑色实收 `100`（超收 `+50`）、白色实收 `0`（少收 `-50`）。卖家若只拿白色去索赔 50 件，客服必以“同货件黑色多收 50 件相抵”驳回！
  * **入仓即损**：台账 `Receipts` 数量虽是 `+50`，但 `Disposition` 列写的是 `WAREHOUSE_DAMAGED` 或 `CARRIER_DAMAGED`（货在入仓或合作承运商运输时被亚马逊搞坏了，没进可售库存）。
* **内核预先处理**：
  1. **同单错扫雷达**：在同一 `Shipment ID` 内，若同时存在 `Shortage (<0)` 的 SKU 与 `Overage (>0)` 的兄弟 SKU，自动给短少项挂载黄色关联提示 **`🔄 Sibling SKU overage (+X units on SKU-BLK) — likely FC barcode mis-scan`**，在详情中展示对冲后净差额，指导卖家在 Case 中一并说明（或核查自己是否贴错标）。
  2. **不可售状态拆解**：将 `Receipts` 按 `Disposition` 拆分为 `Sellable Received` 与 `Damaged at Inbound`：
     * `WAREHOUSE_DAMAGED` / `CARRIER_DAMAGED` → 单独计入可向亚马逊索赔的 **`Inbound Damaged`** 异常项；
     * `DEFECTIVE` / `DISTRIBUTOR_DAMAGED` / `EXPIRED` → 标为卖家侧不可售提醒（不计入亚马逊应赔金额，防虚报）。

### 3.9 在途冷却期（防早产开 Case）与 60 天索赔死线倒计时状态机
* **现实数据长相**：卖家导出的最近 90 天货件表里，混杂着昨天刚发出的在途货件、刚签收 5 天还在跨仓转运的货件、已 `CLOSED` 可立即索赔的货件，以及再过 4 天就满 60 天即将作废的老货件。
* **内核预先处理**（以当前系统日期或表内最新流水日期为基准，索赔窗口默认 **60 天**，可在 `Rules ▾` 切换 `60 / 90 / 180` 天）：
  1. **仍在途 / 转运冷却期（`⏳ Cooling / In Receiving`）**：`Shipment Status` 为 `WORKING / IN_TRANSIT / DELIVERED / RECEIVING`，或未提供状态但距离首次收货/发货日 `< 14` 天 → **归入 `Wait / In-Transit` 观察列表，不计入立即可索赔总额**，明确提示 `Wait until shipment closes to avoid premature case rejection`。
  2. **黄金索赔期（`🔴 Claim Ready`）**：状态为 `CLOSED`（或距最后一次收货变动 `≥ 14` 天且总账龄 `≤ 60` 天）且存在净短少 → 归入主异常表可立即开 Case；若剩余窗口 **`≤ 14` 天**，高亮紧急徽章 **`🔥 {N}d left before 60-day cutoff`** 并排在全表最顶端！
  3. **疑似超期（`⚠️ Past 60d Cutoff`）**：账龄 `> 60` 天（默认窗口）仍未索赔的短少单 → 标橙色 `Past 60-day window (verify eligibility date)`，金额单独统计不混入稳拿金额，提醒卖家立刻去后台确认该单具体的 `Eligibility / Cutoff Date`。

---

## 4. 核心异常判定矩阵与可索赔金额计算公式

系统以 **`Shipment ID`（货件）为主视图分组（支持一键切换按 `SKU` 视图）**，下钻到每个异常 SKU，按正交公式计算净可索赔件数与金额（杜绝重复累加）：

`Net Claimable Units = max(0, (Shipped Qty - Net Sellable Receipts) - Already Reimbursed Units)`

| 规则码 | 异常类型 | 严重级 | 触发条件 | 净可索赔金额（`Est. Reimbursable $`） |
| :--- | :--- | :---: | :--- | :--- |
| **`F01`** | **货件已完结净漏收（含负数反冲）**<br>*(Closed Shipment Net Shortage)* | 🔴 `CRITICAL` | 货件已过冷却期/已 `CLOSED`，`Net Receipts < Shipped Qty` 且扣减表 3 已赔偿件数后仍 `> 0`（若含负数 `Receipts` 行，额外高亮 `Negative Receipt Reversal`） | `Net Claimable Units × Unit Value` |
| **`F02`** | **索赔窗口临近关闭（≤14天）**<br>*(60-Day Window Expiring Soon)* | 🔴 `URGENT` | 满足 `F01`，且距首次收货/签收日已达 `46 ~ 60` 天（剩余 `1 ~ 14` 天） | 同 `F01`（全表置顶优先处理） |
| **`F03`** | **整票零入库 / 签收后整单失踪**<br>*(Zero-Receipt Lost Shipment)* | 🔴 `CRITICAL` | `Shipped Qty > 0`，状态为 `CLOSED`（或发货 `≥ 21` 天），但 `Inventory Ledger` 中该货件 `Receipts` 记录为 `0` | `Shipped Qty × Unit Value`（提示附签收 `BOL / POD`） |
| **`F04`** | **入仓即被仓库/合作承运商损坏**<br>*(Inbound FC / Carrier Damaged)* | 🔴 `CRITICAL` | `Receipts` 中存在 `Disposition ∈ {WAREHOUSE_DAMAGED, CARRIER_DAMAGED}` 且未在表 3 获赔 | `Unreimbursed Damaged Units × Unit Value` |
| **`F05`** | **同货件跨 SKU 错扫对冲短少**<br>*(Cross-SKU Mis-scan Offset)* | 🟡 `WARNING` | 某 SKU 短少 `-X` 件，但同 `Shipment ID` 下另一 SKU 超收 `+Y` 件 | 主列显示短少 SKU 索赔额，括号注记 `(Net after +Y sibling overage: $...)` |
| **`F06`** | **超出默认 60 天索赔窗口**<br>*(Likely Past Claim Window)* | 🟡 `WARNING` | 存在未赔短少，但距收货日已超 `Rules` 设定的窗口天数（默认 `60` 天） | 标记为 `Check Eligibility`（不计入顶部稳拿可索赔总额，防误导） |
| **`F07`** | **收货转运中（防早产开 Case）**<br>*(In-Transit / Receiving Hold)* | 🔵 `COOLING` | 当前 `Net Receipts < Shipped`，但状态仍为 `RECEIVING / IN_TRANSIT` 或收货未满 `14` 天 | 归入 `In-Transit` 标签页观察，暂缓开 Case |

*(注：若某短少 SKU 在 Slot 3 `Reimbursements Report` 中已 100% 获赔，自动归入 `Matched & Clean` 标签页并标注 `✓ Reimbursed (ID: ...)`。)*

---

## 5. UI / UX 设计（100% 对齐独立站 v2 极简浅色 / 跟随系统规范）

严格沿用 `03-ui-ux-design-spec.md` 的**浅色纸面优先 + `prefers-color-scheme` 跟随系统 + 两阶段折叠视图**，与第 1 款三方匹配工具保持家族化一致体验：

### 5.1 阶段 1：初始进入态（单卡片居中，两份必填文件就绪后自动核对）
```text
dutifly tools                                                        [Theme: Auto]

           02 / AMAZON FBA
           FBA Inbound Discrepancy Checker
           Compare what you shipped with Amazon’s Inventory Ledger receipts and prior reimbursements.

           +-----------------------+  +-----------------------+  +-----------------------+
           | 1. Shipped Shipments  |  | 2. Inventory Ledger   |  | 3. Reimbursements     |
           | Packing list / TSV    |  | Detailed View (.csv)  |  | Optional (dedup paid) |
           +-----------------------+  +-----------------------+  +-----------------------+

                    [ Try sample data → ]
         🔒 Processed in your browser · 0 bytes uploaded
```

### 5.2 阶段 2：审计结果态（含一键复制亚马逊开 Case 申诉文案）
```text
✓ Your files · 8 shipments & 46 ledger events loaded          [Change files] [Start over]
-----------------------------------------------------------------------------------------
02 / REVIEW RESULTS
4 shipments with discrepancies · 79 missing + 6 inbound-damaged · $1,826.00 estimated   [Rules ▾] [Export ▾]
8 shipments audited · 85 ready for a case · 15 overage units to review

Claim candidates (4)    In receiving / Wait (1)    Needs review (1)    Matched & reimbursed (3)
-----------------------------------------------------------------------------------------
SHIPMENT / FC        FINDING                                        REIMBURSABLE   ACTION
-----------------------------------------------------------------------------------------
▼ FBA1889M2Q4K       ● 🔥 5d left! 120 shipped; 96 net received         $528.00   [📋 Copy Case]
  ONT8 -> SMF3         (includes -24 negative receipt on Nov 21)
  .......................................................................................
  FNSKU X003B8K19A · Insulated Tumbler 32oz (COGS $22.00) · BOL #PRO-884920
  Ledger trail:  2026-10-16 ONT8 +120 (Receipts)  ->  2026-10-24 SMF3 -24 (Receipts reversal)
  120 shipped − 96 received (120 − 24) = 24 missing
  .......................................................................................
▶ FBA1891P7X2A       ● 200 shipped; 0 received (CLOSED 28d · BOL)       $920.00   [📋 Copy Case]
▶ FBA1894T3C9L       ● 6 units WAREHOUSE_DAMAGED at CLT2 inbound        $108.00   [📋 Copy Case]
▶ FBA1895W8N1D       ● -15 on WHT; +15 overage on sibling BLK (Net $92)  $92.00   [📋 Copy Case]
-----------------------------------------------------------------------------------------
79 missing + 6 inbound-damaged units ($1,826.00). Run this check every week with dutifly. →
🔒 Processed in your browser · 0 bytes uploaded
```

### 5.3 杀手级微交互：一键复制 Seller Central 开 Case 标准英文模板（`[📋 Copy Case]`）
点击任意异常行的 **`[📋 Copy Case]`**，直接在本地剪贴板生成符合亚马逊客服审核规范、零废话的纯英文申诉文本（卖家直接粘贴到 Seller Central 开 Case 窗口即可）：
```text
Subject: Inbound Shipment Discrepancy - FBA1889M2Q4K (24 Units Missing)

Hello Seller Support,

Please investigate and reimburse the missing inbound units for closed shipment FBA1889M2Q4K:
- Shipment ID: FBA1889M2Q4K (Carrier / BOL: PRO-884920)
- FNSKU / MSKU: X003B8K19A / TUM-32OZ-NVY
- Units Shipped: 120
- Net Units Received per Inventory Ledger: 96
  * 2026-10-16 at ONT8: +120 units (Receipts)
  * 2026-10-24 at SMF3: -24 units (Negative receipt adjustment)
- Reimbursed to Date: 0 units
- Net Missing Units Requested for Reimbursement: 24 units

Attached: Signed carrier BOL/POD and supplier purchase invoice. Thank you.
```

---

## 6. 内置一键试玩真实数据集设计（`sampleData.ts`）

点击首屏 **`[⚡ Try with realistic multi-FC sample data]`** 时，载入一家美国户外家居卖家（8 票 FBA 货件、46 条 `Inventory Ledger` 跨仓流水、3 条 `Reimbursements` 已赔记录），完整覆盖所有真实场景：
1. **`FBA1889M2Q4K`（`F01 + F02` 负数反冲 + 剩 5 天满 60 天死线）**：发往 `ONT8` 120 件保温杯，`ONT8` 初扫 `+120`，8 天后转运至 `SMF3` 被记 `-24` 负数反冲，净收 96 件，差 24 件（`$528`），距离 60 天窗口关闭仅剩 **5 天**，置顶高亮！
2. **`FBA1891P7X2A`（`F03` 卡车已签收但整单 0 入库 `CLOSED`）**：发往 `FTW1` 40 件露营椅（`$920`，附 `BOL #EST-774109` 已签收 28 天），台账 `0` 记录。
3. **`FBA1893K5D8V`（部分已赔偿自动抵扣）**：发 100 件少收 18 件，但表 3 `Reimbursements` 显示亚马逊已自动赔了 `18` 件 → 自动核销归入 **`Matched & reimbursed`**，演示防重复开 Case 能力！
4. **`FBA1894T3C9L`（`F04` 入仓即被仓库砸坏 `WAREHOUSE_DAMAGED`）**：发 80 件全扫入库，但其中 `6` 件 `Disposition = WAREHOUSE_DAMAGED` 且未赔偿（`$108`）。
5. **`FBA1895W8N1D`（`F05` 同箱黑白两色串货错扫 + 单价差）**：同货件白色款少收 `-15` 件（成本 `$18`），黑色款超收 `+15` 件（成本 `$11.87`）→ 精准提示同箱错扫对冲及净差额。
6. **`FBA1898R2Y7Z`（`F07` 刚送达 6 天仍在 `RECEIVING` 转运中）**：发 150 件目前扫了 90 件 → 自动关进 **`In receiving / Wait`** 标签页，提示切勿早产开 Case。
7. **其余 2 票完全分仓收齐的干净货件**（如发 200 件拆成 `ONT8 +80 / ABE8 +70 / TEB9 +50` 合计 200 件 0 误差）→ 演示跨 3 仓分拨自动拼合归入干净队列。

---

## 7. 程序内部 20 条自动化验收断言清单（供编码自测）

1. [ ] **顶部元数据提取**：传入带 8 行 `Shipment ID \t FBA18...` 抬头且正文无 `Shipment ID` 列的官方 TSV 文件，能准确提取 `Shipment ID` 并绑定所有明细行。
2. [ ] **Slot 1 多文件合并**：一次拖入 3 个不同单货件 `.tsv` 文件，能自动合并成 3 票货件总表不覆盖。
3. [ ] **TSV 英寸引号防吞行**：TSV 明细含 `24" Heavy Strap, Black`（单侧双引号+逗号），解析行数 100% 完整，不吞并后续行。
4. [ ] **错传 Summary View 友好拦截**：将 `Inventory Ledger (Summary View)` 拖入 Slot 2，不报乱码错，准确提示切换 `Detailed View`。
5. [ ] **槽位拖反自愈**：把 `Inventory Ledger` 拖入 Slot 1、发货单拖入 Slot 2，能自动识别互换或一键互换。
6. [ ] **前导零与科学计数法检测**：`MSKU = "00391"` 前导零完整保留；含 `"1.23457E+17"` 时触发科学计数法损坏黄字警告。
7. [ ] **分箱多行累加**：发货表同一 `Shipment ID + FNSKU` 分 6 个箱号写 6 行（每行 25 件），发货总数正确算为 `150` 件（不被最后一行 `25` 覆盖）。
8. [ ] **尾部 Total 行剥离**：发货表底部带 `Total Units | 480` 汇总行，自动剥离不计为商品。
9. [ ] **跨码桥接（MSKU 对 FNSKU）**：发货表只填 `MSKU`，赔偿表只填 `FNSKU`，通过 `Inventory Ledger` 三元组桥接后 100% 准确关联。
10. [ ] **制造商条码混储（FNSKU = ASIN）**：当 `FNSKU` 以 `B0` 开头等于 `ASIN` 时，正常完成匹配。
11. [ ] **非入仓事件严格隔离**：`Inventory Ledger` 中含 `Shipments (-50)`、`WhseTransfers (-30 / +30)`、`CustomerReturns (+2)`，均不计入货件 `Receipts` 实收数。
12. [ ] **负数 `Receipts` 反冲放行与累加**：`ONT8 +120` 与 `SMF3 -24` 两条 `Receipts` 流水，上传不报非负数错误，净实收准确算为 `96` 件（短少 `24` 件）。
13. [ ] **多仓分拨拼合**：同一货件拆往 4 个亚马逊仓分别 `Receipts +50`，累计实收 `200` 与发货 `200` 精准判为 `Matched & clean`。
14. [ ] **入仓残损拆解**：`Receipts +50` 中有 `6` 件 `Disposition = WAREHOUSE_DAMAGED`，准确揪出 `6` 件入仓残损索赔项。
15. [ ] **同单错扫对冲识别**：同货件内 `SKU-A` 少 `15` 件、`SKU-B` 多 `15` 件，准确触发 `Cross-SKU Mis-scan` 标签。
16. [ ] **已赔偿件数核减**：短少 `20` 件，Slot 3 `Reimbursements` 已赔 `12` 件（`Lost_Inbound`），净可索赔准确算为 `8` 件；若已赔 `20` 件则归入 `Matched & reimbursed`。
17. [ ] **在途冷却期防早产**：状态为 `RECEIVING`（或发货仅 6 天）的未收齐货件，归入 `In receiving / Wait` 页签，不计入顶部立即可索赔金额。
18. [ ] **60 天窗口紧急置顶与超期分离**：账龄 55 天短少单置顶标 `🔥 5d left`；账龄 75 天短少单标 `Past 60d window` 并与稳拿索赔额分离统计。
19. [ ] **无单价表平滑降级**：当发货表无 `Unit Cost` 列时，上传不报错，自动按默认单件成本估算并支持在 `Rules ▾` 或行内修改单价实时重算，结果摘要及底部金额同步更新。
20. [ ] **零外传铁律与开 Case 复制**：全程 `F12 -> Network` 外部请求为 `0 Bytes`；点击 `[📋 Copy Case]` 生成包含真实正负流水日期轨迹与仓库代码的英文申诉信。
