# 贡献指南

欢迎通过 Issue 或 Pull Request 参与改进。

## 开发环境

要求 Node.js 22.12+ 和 pnpm。

```powershell
pnpm install
pnpm test
```

本地开发：

```powershell
pnpm run dev
```

## 修改要求

- 保持改动小而完整，不包含无关修改。
- 为行为变更补充测试。
- 提交前运行 `pnpm test`。
- 不提交 `.env`、API Key、登录凭证、日志、压缩包或构建产物。
- 不要公开监听地址或敏感配置信息。

## 提交规范

提交信息应简洁说明改动目的，例如：

```text
fix: 限制默认监听地址为本机
docs: 补充开源许可证
test: 覆盖登录状态检查
```
