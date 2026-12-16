# Shopify Inventory CSV Checker｜设计与验收

## 页面与分发

- 独立页：`/tools/shopify-inventory-csv-checker/`。标题和内容覆盖 `Shopify inventory CSV checker`、`Shopify inventory CSV imported but not updating`。一个入口服务“手工编辑后确认”和“仓库表批量生成”两类用户。
- 嵌入：`/tools/shopify-inventory-csv-checker/?embed=1&utm_source=site&utm_medium=article`，沿用站点 `public/dutifly-embed.js`，只上报 iframe 高度。CTA 继承 source/medium，设置 `utm_campaign=micro_tool` / `utm_content=shopify-inventory-csv-checker`。
- 无账号、后端、业务 API、埋点请求和文件上传。内置样例、解析和下载在浏览器完成。XLSX 解析器按需加载同源静态 JS，载入不包含业务数据。站点生产构建约束 `connect-src 'none'`。

## 三个使用步骤

| 步骤 | 输入 | 输出及防错 |
|---|---|---|
| 1. 检查已有 CSV | Shopify `Products → Inventory → Export → All states` | 检查变体/地点重复、缺键、非整数、缺原始库存快照。缺 `On hand (new)` 表头提示重导；表头存在且字段为空时表示不修改。全量视图可以直接编辑新库存。 |
| 2. 从库表生成，可选 | 上述 Shopify CSV 加一份 CSV/XLSX；支持工作表、列名和仓库到 Shopify 地点的映射 | 先确认源列是实物在手量，按 SKU 对唯一变体后按地点更新。同一变体可跨地点；同一地点多行须有互不相同的库位号才能相加。缺失行不生成零。手填目标与仓库表冲突则拦截。 |
| 3. 导入后核对，可选 | Shopify 完成导入后重新下载的 All states CSV | 只比较当前计划中准备更新的行，输出一致、差异、缺行、无法读。数量仍等于原始库存会单独提示。数量符合仅表明两次快照的观察值，需结合 Shopify 导入邮件和库存历史判断原因。 |

Shopify 更新 CSV 只含 `Handle`、`Option1 Value`、`Option2 Value`、`Option3 Value`、`Location`、`On hand (current)`、`On hand (new)`；不修改 Bin name、HS Code、COO 等列。`On hand (current)` 不可由工具清空以绕过 Shopify 覆盖保护。数量按整数处理，允许 `0` 和负数；`Not stocked` 支持作为原始快照。修正文件只含准备更新的行，检查报告同时含异常和未改动行。单表检查使用文件中的快照，实时库存和实际地点有效性由 Shopify 处理。两个 Shopify 文件都只支持官方库存 CSV 形状；仓库输入最多 15 MB / 120,000 数据行。

## 内网验收

1. 首页点 **Shopify Inventory CSV Checker**。点 **Try sample data**，看到 3 条拦截、4 条可更新、5 条不变；其中两条不同库位合计成同一仓库存，另有一个明确置零。
2. 下载 Shopify 更新 CSV，确认只有 4 行；下载检查报告，能定位到错误地点、重复 SKU 和缺失 SKU。站点 Network 不发传文件内容的请求。
3. 点 **Try post-import sample**，看到 3 个吻合、1 个待核，待核行读到原值。这一页也能下载核验报告。
4. 路由支持 `?embed=1`。用授权测试店对真实样本执行 Shopify 导入，验收时确认目标量和并发校验行为；内网浏览器脚本使用模拟样本，不接触店铺。

```sh
npm test
npm run build
TEST_URL=http://192.168.1.69:8080 npm run test:browser:shopify
```

字段依据：[Shopify 官方库存 CSV 指南](https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv)。
