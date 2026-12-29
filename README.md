# PMLLM

PMLLM 将 GitHub Copilot SDK 暴露为本地的 OpenAI Compatible API。

## 启动

要求 Node.js 22.12+、pnpm。

```powershell
pnpm install
pnpm run copilot:login
pnpm start
```

使用 mise 管理环境时：

```powershell
mise install
mise exec -- pnpm install
mise exec -- pnpm run copilot:login
mise exec -- pnpm start
```

`pnpm start` 会生成本机唯一的本地 API Key、编译项目并启动代理。

首次启动后，终端会显示：

```text
Base URL: http://127.0.0.1:3000/v1
API Key: sk-local-...
Model: copilot-proxy
```

本地 API Key 保存在 `.env` 中，请勿公开或提交到版本库。

重新生成 Key：

```powershell
Remove-Item .env
pnpm start
```

开发模式：

```powershell
pnpm run dev
```

服务默认仅监听 `127.0.0.1`。

## 调用 API

查看模型：

```powershell
curl.exe -H "Authorization: Bearer sk-local-123456" `
  http://127.0.0.1:3000/v1/models
```

发送聊天请求：

```powershell
$body = @{
  model = "copilot-proxy"
  messages = @(
    @{ role = "user"; content = "Hello" }
  )
} | ConvertTo-Json -Depth 5

curl.exe -H "Authorization: Bearer sk-local-123456" `
  -H "Content-Type: application/json" `
  -d $body `
  http://127.0.0.1:3000/v1/chat/completions
```

流式请求只需设置 `"stream": true`；响应使用 SSE 格式。

## 其他命令

```powershell
# 编译
pnpm run build

# 登录/登出 Copilot
pnpm run copilot:login
pnpm run copilot:logout

# 撤销指定的本地 API Key
curl.exe -X POST `
  -H "Authorization: Bearer sk-local-123456" `
  http://127.0.0.1:3000/v1/logout

# 打包
pnpm run pack
```

撤销后，该 Key 对代理接口立即失效；代理重启会清除撤销记录。

可在 `.env` 中配置多个本地 Key：

```dotenv
LOCAL_API_KEYS=sk-local-key-a,sk-local-key-b
```

配置 `LOCAL_API_KEYS` 时优先使用该列表。

## 分发和打包

每台机器需要自行安装依赖并登录自己的 GitHub Copilot 账户：

```powershell
pnpm install
pnpm run copilot:login
pnpm start
```

`pnpm run pack` 会在项目根目录生成 `pmllm-日期-时间.zip`。压缩包排除：

- `node_modules`
- `dist`
- `.git`
- `.github`
- `.copilot`
- `.env`
- 日志和 ZIP 文件

接收方首次启动时会在本机生成新的 `.env` 和 API Key。

## 许可证

本项目采用 [ISC License](LICENSE)。
