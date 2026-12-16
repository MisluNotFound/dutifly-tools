# 首款工具 · 交付与推广素材

## 试用与发布

本地构建由 `npm ci && npm run build` 生成，静态发布目录为 `dist/`。本地执行 `npm run preview` 后打开 `/tools/3-way-match-checker`。开发模式请用 `npm run dev`。Node.js 22.12+。工具箱入口为 `/`。

独立站可直接发布整个目录。若由官网网关代理，工具路由（含尾斜杠）应返回 `dist/tools/3-way-match-checker/index.html`，同时映射产物的 `/assets/`、`/mark.svg` 与 `/dutifly-embed.js`；不要用官网首页做工具路由的 fallback。已有 CMS 使用 `/assets/` 时按构建文件名分流或用独立工具子域名。嵌入时允许文章域名 iframe 加载该页面。独立页含静态 FAQ、`FAQPage` 和 `SoftwareApplication` 元数据。

文章内嵌示例（同源挂载；跨域时将 src 换成发布后的完整地址）：

```html
<script src="/dutifly-embed.js" defer></script>
<iframe data-dutifly-tool title="Check purchase orders against receipts and bills"
  src="/tools/3-way-match-checker/?embed=1&utm_source=blog&utm_medium=article&utm_content=partial-receipts"
  width="100%" height="720" style="border:0;display:block"></iframe>
```

嵌入默认浅色，可用 `&theme=auto` 或 `&theme=dark` 调整。父页脚本仅接收来自对应 iframe 的内容高度。工具本身不埋点、不保存文件或裁决；可在文章侧查看页面的访问与停留指标。下载入口在异常结果下方，跳转到 Dutifly 英文官网的下载区，继承 `utm_source/utm_medium` 并附加 `utm_campaign=micro_tool&utm_content=3-way-match-checker`。若有专门落地页，构建时设置 `VITE_DOWNLOAD_URL`。

## 样表、截图与实操路径

- 首屏点 **Try sample data**。示例是虚构业务数据：7 张不同 PO、8 张发票，其中 5 张异常，合计 **$10,715**；正常组有 3 张，含 Omega 原始账单。三张 CSV 和一份含三个工作表的 Excel 样表均可从 **Download sample files** 下载。该工作簿只需选一次，工具会按表名和必填列填入三个槽位，再点 **View results**。
- **INV-9012**：100 件已开票，实收 60 件，40 × $18.50 = **$740**。展开后截图三单依据；可录入 `Waiting for the remaining 40 pieces` 并导出争议单。
- **INV-4410**：3 条纸箱明细合并为 $2,400，另收 $145 运费。对比两条独立解释，适合展示 consolidated lines / freight variance（看板 #251）。
- **INV-7731**：200 件，$4.25 被录成 $42.50，差额 **$7,650**。适合做 10 秒“发现小数点错位”录屏。
- **INV-3308-R**：改号重发，重复嫌疑金额 $1,560；**PO-2045**：PO 号疑似填进发票号列，$620 待查。原始痛点和 #251 的原话见 `02-tool-01-3way-match-prd.md` 第 1 节。
- 可转发素材在 `docs/media/`（英文界面的首屏、三单展开截图和示例工作簿）。原始 CSV 位于 `src/tools/three-way-match/samples/`。

## 社区应邀回复（草稿）

把下面的占位符替换成发布后的真实工具地址，附 `?utm_source=reddit&utm_medium=comment`；也可只应邀提供 Excel 样表。按具体社区规则和发布审批操作。

> I built a free checker for this: [tool link]. You can try the sample first, or drop in your PO, receipts and bills to see which lines need a second look; the files stay in your browser.

中文：我做了个免费小工具处理这种对账。可以先点示例，也可以放入自己的采购单、收货单和账单，看看哪些行需要再核一下；文件留在浏览器里。

## 核验口径

- `npm test`：覆盖规则 E01–E07、跨票累计、重复金额去重、容差、人工裁决与分流、脏 CSV、Excel 两种格式、前导零以及 5,000 张发票。
- `npm run build` 后另启 `npm run preview -- --port 4173 --strictPort`，再运行 `npm run test:browser`。使用本机 Chrome，可用 `CHROME_PATH` 或 `TEST_URL` 覆盖。浏览器测试记录示例耗时、LCP 和网络请求，验证无斜杠直链、内嵌移动视图、映射、报表内容及 CTA 参数。线上域名发布后需用实际 URL 重测。
- 一次核对用同一币种、非负数量/价格，支持最多四位小数，界面按美元展示；不处理贷项、税务归类或汇率折算。批准表为标准账单行，导入目标会计系统时选择相应列映射。导出后离开页面，数据不会保留。
