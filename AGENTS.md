# Dutifly 工具站约定

- 工具功能更新和新增工具先发布到内网验收站 `192.168.1.69:8080`；从仓库根目录运行 `npm run deploy:lan`。
- 新工具须在工具首页和 Vite 构建入口注册。发布后验证其内网页面和关键操作。
- 如需切回上一版，运行 `npm run deploy:lan -- --rollback`。
