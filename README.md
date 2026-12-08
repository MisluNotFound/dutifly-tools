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
5. **[scenarios/hartland-ap-run-2026-12-08/](./scenarios/hartland-ap-run-2026-12-08/SCENARIO_WALKTHROUGH.md)**
   首款工具真实业务场景包（Hartland 机电分销公司 12 月首周应付账款核单批次）：含 3 份来自不同角色/系统的原始导出 CSV、1 份合并三页签 `.xlsx` 工作簿及经办人视角核对底稿。

---

## 首期规划工具矩阵（基于团队调研看板 326 条真帖筛选）

| 优先级 | 工具代号（Slug） | 工具名称 | 覆盖业务线 | 看板真帖依据 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P0（首款）** | `3-way-match-checker` | 采购单 · 收货单 · 发票 三方匹配异常快检器 | 财务记账（QBO）+ 制造/分销采购（ERP） | `#251`, `#254`, `#269`, `#270` | 设计完成，待开发 |
| **P1** | `multi-channel-stock-deductor` | 多平台（Shopify/Amazon/eBay）每日订单扣库存与超卖预警器 | 本土电商 + 3PL 仓储 | `#52`, `#297`, `#302` | 规划中 |
| **P1** | `payout-1099k-reconciler` | Etsy / Shopify 月度账单 CSV vs 1099-K / QBO 差额与重复存款快检器 | 独立代账会计 + 电商财务 | `#200`, `#162` | 规划中 |
| **P2** | `supplier-price-hike-auditor` | 供应商涨价表防错核查（料号映射与小数点漂移）& ERP 导入预检器 | 制造采购（Epicor/NetSuite）+ QBO | `#151`, `#139` | 规划中 |
| **P2** | `multi-lot-fulfillment-builder` | 无 WMS 多批次 / 按箱拆单校验 & NetSuite / Epicor 发货导入生成器 | ERP 仓储跟单 | `#187`, `#307` | 规划中 |
