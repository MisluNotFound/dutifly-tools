# QuickBooks 银行流水查重查漏 · 系统设计与验收

面向每月关账、银行重连补录、接手历史账的 QuickBooks Online 记账员。一次核对一个银行或信用卡账户的一种币种，输入同一期间的两份交易明细。网页英文，独立入口 `/tools/quickbooks-bank-reconciliation-checker/`，文章内嵌追加 `?embed=1`。

## 用户需要当场解决什么

依据 2026-12-14 团队看板统计的 10 个银行核对讨论，其中 6 个直接涉及 QuickBooks 账簿核查。

| 用户情境 | 页面要给出的答案 | 复核动作 |
|---|---|---|
| [#70](https://www.reddit.com/r/Bookkeeping/comments/1xkkjni/) 已对平仍有错账 | 净额差为零时仍列出重复与漏项，各自列金额 | 从原行号回到两边查参考号、商户，逐组勾选 |
| [#42](https://www.reddit.com/r/Bookkeeping/comments/1xswlwc/) 断连或重连、[#249](https://www.reddit.com/r/quickbooksonline/comments/1yedm1c/) 每月手补 | 哪些银行记录在账里找不到，缺在哪几天 | 先查待审核区、相邻月份和其他账户，再决定是否补录 |
| [#98](https://www.reddit.com/r/Bookkeeping/comments/1xlawm7/) 多卡同步、[#56](https://www.reddit.com/r/Bookkeeping/comments/1xsvxtw/) 多账户记混 | 选择账户，校准正负方向，按组给出多出的笔数 | 检查子卡、重复导入和转账对端 |
| [#181](https://www.reddit.com/r/Bookkeeping/comments/1y0tz1k/) 打印勾选、[#322](https://www.reddit.com/r/taxpros/comments/1yf8vqm/) 未清项堆积 | 哪些已配对，哪些只有账簿有，哪些证据不足 | 查未达支票、在途存款、拆分和冲销，在网页勾选并导出复核底稿 |

## 从文件到结果

1. 在浏览器拖入两份导出，或用 One Excel with two sheets 一次选入含双方明细的底稿。两侧兼容 CSV、制表符文本、XLSX、XLS、XLSM。银行侧还可读 OFX、QFX 和 QBO 银行文件。推荐银行已过账交易与 QBO 单账户交易明细，保留日期、金额、商户/摘要、共同参考号。工具只看到文件中的记录。待审核区、错户原因、PDF、支付平台多笔净额结算需要额外资料。
2. 输入层识别标题行、工作表、日期、收支分列或带符号金额。保留源文件、工作表、原行号和单元格。展示方向、日期跨度与预览，支持重映射。同一张公司账单的多张卡可一次确认合并，其他多账户先选择，币种冲突拦截。无账户或币种字段时由使用者按同一账户与币种备表。
3. 两侧可用明细到齐后自动核对。使用整数分与日历日。默认允许前后 3 天入账延迟。相同方向和金额内，先保留同商户一对多重复候选，再检查共同参考号。缺少编号时只自动接受唯一且有商户或摘要证据的配对。日期、金额相同但证据不足、候选不唯一时进入人工复核。每条原行只进一个结果组。
4. 先看待查组数、双方笔数、净额和差额，再按疑似重复、银行单边、账簿单边、匹配冲突及输入问题分组复核。每组展示双方证据、判断原因和下一步。标记已查保留原判断。重新配置会重算，下载 Excel 留底。重复组金额按多出的笔数计算，两边异常金额不相加为损失。
5. 纯前端 React + TypeScript，解析使用 PapaParse 与 SheetJS，业务数据只留页面内存。导出在本机生成，不调用银行、Intuit 或后端接口。生产页沿用站点 CSP，内嵌时向父页面仅发送高度。

## 核心验收

虚构案例，银行两笔各 120 美元，分别付给两家商户，账簿把第一家记了两遍。两边净额均为 -240，差额 0。点一次示例，定位一笔疑似多记和一笔银行单边，保留全部四行。去掉可区分的证据后须提示整组复核。

参考 [Intuit 三列和四列 CSV](https://quickbooks.intuit.com/learn-support/en-us/help-article/bank-transactions/format-csv-files-excel-bank-transactions-quickbooks/L4BjLWckq_US_en_US)、[账户登记簿](https://quickbooks.intuit.com/learn-support/en-us/help-article/bank-registers/find-review-edit-transactions-account-registers/L2zTRtQRZ_US_en_US)、[常规报表导出 Excel](https://quickbooks.intuit.com/learn-support/en-us/help-article/report-management/export-reports-excel-quickbooks-online/L7iAoP97n_US_en_US)。

## 内网验收记录 · 2026-12-14

[验收站](http://192.168.1.69:8080/tools/quickbooks-bank-reconciliation-checker/)首页点击 **Try the $240 example**。银行第 2 行对应账簿第 6、7 行，编号均为 ACH-401。银行第 3 行 ACH-402 缺少对应记录。点击行可展开源字段。可在上传区的 Download sample files 下载两份样表复现。

另备一组可上传的虚构月度明细，模拟重连补录和断连缺口。

1. 下载或直接选择 [银行 250 笔 CSV](../scenarios/quickbooks-bank-2026-11/bank-november.csv) 和 [账簿 237 笔 Excel](../scenarios/quickbooks-bank-2026-11/quickbooks-november.xlsx)。Excel 的 Cover 为封面，Checking 为明细，标题行在第 5 行。银行账户名为 `*45`，QBO 为 `Checking 45`。确认两个名称指向同一虚构账户。
2. 预期 233 对匹配、17 组待查。其中 ACH-61021 对应银行第 23 行、QBO 第 27、28 行。ACH-61193 对应银行第 195 行、QBO 第 185、186 行。另有 ACH-61108 到 ACH-61122 共 15 笔银行单边。两份文件的净发生额分别为 30,507.35 和 27,995.58 美元，银行减账簿为 2,511.77 美元。
3. [内网实际下载的复核工作簿](../scenarios/quickbooks-bank-2026-11/review-november.xlsx)中，Review 每组一行，Evidence 列组内明细，Summary 保留范围、金额、列映射和规则，Input issues 收录解析失败行，Matched 收录正常配对。两个 source 页保留本次选中账户的有效明细。打开原文件按行号定位。关闭页面或更换文件前先保存勾选与备注。
4. 该轮运行全站 93 项测试、生产构建和内网 Chrome 验收。浏览器脚本覆盖示例、下载后重传、拖放、多账户选择、方向翻转、跨月日期窗口、非标准表头重映射、异常行、搜索、分页、复核备注回读和 375px 嵌入。检查与下载阶段观察到 0 个 HTTP 请求。

## 暖通公司月结复测 · 2026-12-14

[四表模拟底稿](../tests/fixtures/cedar-vale-november.xlsx)包含人工对照、月结汇总、银行流水、QBO 明细。[新版内网导出的结果](../scenarios/quickbooks-bank-2026-11/cedar-review.xlsx)使用默认 3 天窗口。人工勾对号只用于独立验收。将它从两张源表删除之后，69 组的分类和成员完全相同。

| 实际问题 | 改动和验收结果 |
|---|---|
| 同一个 Excel 选两次，两边都选到 QBO | 按表名、表头和交易字段区分用途，避开汇总、封面和复核表。此底稿一次识别两张明细表。存在多个候选时先核实表名。 |
| 原先只配对 5 对，57 组正常交易待查 | 银行流水号与内部记账号可以不同。结合支票号、发票号、商户名及缩写等证据，默认 33 对自动匹配，29 对单列为 Likely matches。后者支持查看后按当前页确认和撤销。金额日期吻合但无其他证据或明确编号冲突时仍需核实。 |
| 原先共 68 组待查，真正问题被淹没 | Review 现有 7 组，其中优先查 120 美元设备租赁疑似重复、120 美元许可费银行单边、18 美元未匹配手续费。待确认的 29 对另列。全量 137 行核对人工底稿，均在各自业务组，未重复占用。 |
| 延迟支票及净额结算被拆成多组单边，异常金额被放大 | 支票号与有符号金额唯一对应时，最多额外检查 31 天的兑现延迟。1043 超出 3 天窗口，合成一组待确认。1044 与 1,480 美元存款待查次月流水。批次 CB7632 的 825 + 1,120 − 57.10 = 1,887.90 单列为合并到账。只根据批次线索、时间、精确净额提出建议。开放异常金额按绝对值分项显示，净差额仍为 −717.50 美元。 |
| 改规则后丢失进度 | 同一来源、组别、行号、日期、账户和金额保持一致时保留勾选和备注。1044 的备注在改为 5 天后保留。1043 变成匹配后，旧备注另存 Prior review，不套用到新结果。 |
| Chrome 拦截内网 HTTP 下载 | 内网 Chrome 自动化实际回读 Excel、验证复制文本。用户浏览器仍可能受 HTTP 下载限制。可用 Copy to Excel 按页签复制。独立 HTML 在断网 Chrome 打开并导出成功，回读 7 组待查和 29 对待确认。 |

### 文件选择和人工复核

- 常见银行导出含入账日与交易日时优先入账日。可单独调整日期顺序、贷记与借记方向。中文表头、收支分列、日期在首列的部分无表头格式及 Excel 数字日期均有测试。多币种请先分开导出。QBO 账簿优先选择单账户已入账的 Register 或 Transaction Detail by Account。
- 扩展名为 .qbo 的 Web Connect 文件放在银行侧。OFX 等按已入账记录顺序编号，多账户文件选择对应账户。出现更正指令需改用银行最新 CSV。PDF、截图、对账汇总、只有余额的报表不能提供完整交易明细。
- 复核记录仅保存在当前页面。更换文件或清空前会提示。Excel 的 Review 为待查组，Likely matches 为候选配对，Evidence 和 Matched 可按组号追溯双方原行，Prior review 只在有旧组记录时出现。

## 公司主副卡月结与文章入口 · 2026-12-14

[内网文章预览](http://192.168.1.69:8080/previews/company-card.html)使用[嵌入模板](../public/previews/company-card.html)和站点的 `/dutifly-embed.js`。文章中传入 `?embed=1&example=cards&utm_source=article&utm_medium=embed`，打开即展示虚构的 8 笔银行、9 笔账簿缩略案例。先看三个问题，点一项展开源行，点 Use my files 清空示例上传自己的文件。单独使用 `?embed=1` 直接进入上传。官网文章应使用已上线的 HTTPS 工具和嵌入脚本地址。浏览器可能阻止公网文章加载内网资源。父页面只接收来源和窗口均匹配的高度消息。

用 [Larkspur 模拟银行 CSV](../tests/fixtures/larkspur/Business_Card_Activity_Nov2026.csv) 和 [QBO 信用卡登记簿 Excel](../tests/fixtures/larkspur/QBO_Business_Card_Register_Nov2026.xlsx) 复测完整流程。

1. 两份一起上传，支持颠倒次序。按工作表名、表头、文件名识别来源，角色不确定时先核实。卡号 31010 和 31028 各 24 笔，QuickBooks 登记簿共 49 笔。单列带符号的银行金额与账簿 Charge / Payment 分列比较，3 天窗口下有 46 笔同额反向，0 笔同向。反向笔数超过同向且达到较小一侧有效行数的一半时，先给出方向建议与实例，确认前不显示差额。多卡范围和方向可一起确认。若仅选一张卡，会明确提示排除 24 笔。
2. 默认确认同一账单两张卡、正数消费。97 条源行各出现一次，4 对自动匹配、38 对可能匹配、6 组待查。银行减账簿净差额为 663.86 美元。旧版单卡误选和错误方向产生的 6,850.32 美元、只修方向后的 2,909.60 美元均加入回归测试。
3. River Rentals 银行第 9 行对账簿第 13、14 行，疑似多记 842.75 美元。印刷费银行第 21 行 218.64 美元待查。New Seasons Market 银行第 23 行 154.28 美元对账簿第 27 行 145.28 美元，差 9 美元。其余三组为月末快递费、两笔同额停车和自动还款。机票消费与退款各自单独配对。
4. 核对商户时处理常见支付前缀、公司后缀、门店号、城市州名及缩写。账簿同商户同额有多条、银行仅一条时优先保留疑似重复组。两边同商户笔数一致、收据号重复使用时保留人工核验。等额证据处理完再找金额差异，要求双方互为唯一候选、方向相同、商户一致，日期间隔不超过 2 天和所选窗口，绝对差额不超过较大金额的 20% 且不超过 100 个货币单位。差额单列，避免把整笔算入疑似漏记。
5. [内网 Chrome 实际下载的复核工作簿](../scenarios/quickbooks-bank-2026-11/larkspur-review.xlsx)保留测试备注 Check receipt。HTTP 下可直接用 Copy to Excel 复制复核清单及备注，也可选其他工作表。若浏览器禁止复制，提供可手动选取的制表符文本。支持的安全环境中可另存为。内网 HTTP 下载仍受浏览器策略影响。
6. 全站 97 项测试、生产构建、内网独立页和 375 像素宽的同源及跨源文章框架、离线 HTML 均已验收。浏览器检查包含展开源行、保留或放弃示例备注、重新上传、复制后粘贴，以及从下载文件重新读取复核组和源行。文件处理期间未发出 HTTP 请求。

## 核对限制

- 每份文件上限 15 MB，最多 50,000 行、256 列，Excel 每张表的读取范围最多 200 万格。支持带表头的常见导出以及部分日期在首列的无表头银行 CSV。日期顺序无明确证据时默认美式月/日，币种无标识时默认 USD。每个文件单独检查方向，信用卡可翻转正负。无日期、零金额、超过分精度的非零尾数、收支同时有金额的行列入输入问题。
- 单号前导零保留。两个系统的编号体系不同仍建议保留原列。即使手动停用参考号配对，仍检查原列中重复的共有编号。同一金额窗口有多笔时，只有不同商户能完整且唯一对应、日期与编号无冲突，才按商户分开。无充分证据的重复商户组显示重复提示及整组原行。多笔拆分、资金在途、跨期与冲销由记账员判断。
- 验收采用合成数据。尚未取得成对的真实脱敏银行和 QBO 导出，也未连接真实账套。真实用户验收需重点记录表头识别、卡账正负号、共同参考号覆盖率，以及进入人工复核的比例。

```sh
npm test
npm run build
TEST_URL=http://192.168.1.69:8080 npm run test:browser:bank
TEST_URL=http://192.168.1.69:8080 npm run test:browser:cards
node tests/cards-embed.mjs
npm run build:bank:offline
node tests/bank-offline.mjs
TEST_URL="file://$PWD/dist-offline/quickbooks-bank-reconciliation-checker.html" npm run test:browser:cards
```
