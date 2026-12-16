# 第二款工具 · FBA 入仓短少快检器内网验收

- 原始需求：[`06-tool-02-fba-inbound-discrepancy-prd.md`](06-tool-02-fba-inbound-discrepancy-prd.md)
- 入口：`http://192.168.1.69:8080/tools/fba-inbound-discrepancy-checker/`；内嵌：同一路由追加 `?embed=1`。
- 数据：同一店铺、同一市场的发货明细和 Inventory Ledger **Detailed View**，已赔偿报告选填。发货槽支持最多 50 个文件；可选 Excel 工作表。支持 CSV、TSV、TXT、XLSX、XLS。

## 推荐验收路径

1. 点 **Try sample data**：载入 8 票、46 条台账事件、3 条赔偿记录；示例日期固定为 `2026-12-10`。
2. `FBA1889M2Q4K` 打开可见 `ONT8 +120`、`SMF3 -24`，净收 96、短少 24，距内部复核日 5 天。点 **Copy Case**，草稿应同时包含两条流水和 BOL。
3. `FBA1891P7X2A` 发货 40、零收货；`FBA1894T3C9L` 实收 80，其中 6 件入仓损坏；`FBA1895W8N1D` 白款短少 15、黑款多收 15，在白款详情显示可能错扫，示例对冲后估算为 $91.95。全表候选估算为 $1,826.00（85 件），可能对冲后的全表估算为 $1,647.95。
4. 在途队列可见 `FBA1898R2Y7Z`；已匹配队列可见 `FBA1893K5D8V` 及其两条入仓赔偿。更改 **Rules** 或行内 USD 单价，金额和优先级实时重算。
5. 在 **Export** 菜单分别下载 **Full reconciliation** 和 **Claim candidates only**（Excel / CSV），有待核行时另提供 **Needs review only**（CSV）。核对每项的去重票数和件数，切换页签不改变导出范围。Excel 另带对应的收货流水和赔付证据，检查现金、库存件数。
6. 上传实际格式的测试文件，检查 Summary View 拦截、发货/台账槽互换、TSV 表头元数据和前导零。页面加载完毕后，在浏览器 Network 清空请求再执行导入、核对、导出和复制，这些动作应产生 0 条 HTTP 请求。
7. 非标装箱表可在文件下方打开 **Columns**，选择表头行并按文件映射。`Carton Qty`、`Box Qty`、`Case Qty`、`Qty`、`Units` 不自动当作实际发货件数；只有确认该列记录单件数量时才映射为 **Units shipped (individual pieces)**。发货和台账两槽反放且可识别时自动互换。两份必填文件有效后自动出结果，点 **Change files** 补传赔付表后点 **View results** 复核差额。
8. 已关闭且零入库的货件，Seller Central TSV 的 `Created`、`Created Date`、`Shipped` 与符合格式的 `STA (...)` 名称可提供日期线索。没有可用日期时保留在 **Needs review**，可复制调查草稿，全量核对表保留该行，候选包排除。

### 3PL 离线场景回归

使用 `tests/fixtures/fba-inbound-offline/` 的两份虚构业务样本（3PL 出库及台账明细），固定核对日期为 `2026-12-10`。应读入 67 条流水，结果为整票 **500 件实发 / 452 件净收**，人工复核队列覆盖两款 **400 件实发 / 352 件净收**。顶部应直接显示 1 票人工复核、48 件短少；填入 $32.50、$27.90 后，估算从 $720.00 更新为 $1,468.00。缺参考号的 `2026-12-02 · SBD1 · +3` 只在对应 SKU 展示，并继续排除；全量 CSV 应含三款、BOL 和 Carrier PRO，并标明未导入赔付表。

## 计算与政策口径

- `Receipts` 按货件和 SKU 跨仓做正负净额。缺件与入仓残损分别扣同类型已赔件数，整票零收货作为缺件类型标记；卖家侧不可售件不计入估算。可疑 SKU 对冲分别展示原始金额和对冲参考金额。
- 先使用报告里的送达日期，其次首笔正向收货日、发货日，最后才用创建日期。`60 / 90 / 180` 天是本工具的**内部复核阈值**，不是亚马逊截止日。Amazon 美国站的 [Shipment to Amazon claims](https://sellercentral.amazon.com/help/hub/reference/external/GEYPWTSQRTXXXMVB) 说明：货件须出现可调查状态，申诉最晚在经核实送达后九个月内。提交前复核后台该票状态、日期和证明材料。
- 赔偿优先关联明确货件、备注货件号或可追溯的原赔偿；仅 SKU 与日期窗口唯一匹配时做推定并标注。归属不清或无法可靠关联的记录留待复核。未导入赔偿表时显示毛估算。当前验收使用合成样例和人工构造的边界文件，后续可用真实卖家脱敏导出补验。

## 自动验收

```sh
npm test
npm run build
npm run preview
# 另开终端
npm run test:browser:fba
TEST_URL=http://192.168.1.69:8080 npm run test:browser:fba
```
