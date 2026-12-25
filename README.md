# PMLLM

本项目将 GitHub Copilot SDK 暴露为本地 OpenAI Compatible API。

## 启动

安装依赖并登录一次：

```powershell
npm install
npm run copilot:login
npm start
```

`npm start` 会自动执行：

1. `npm run setup`
2. 首次生成本机唯一的 `LOCAL_API_KEY`
3. `npm run build`
4. 启动代理

可分别执行命令：

```powershell
npm run setup
npm run build
npm start
```

重新生成或替换本地 Key：

```powershell
Remove-Item .env
npm run setup
npm start
```

首次启动会自动生成本机唯一的 `LOCAL_API_KEY`，并打印到终端。
将这个 Key 配置到同一台机器上的第二个 Agent：

```text
Base URL: http://127.0.0.1:3000/v1
API Key: 启动时生成的 sk-local-...
Model: copilot-proxy
```

该流程不会要求 Agent 登录 GitHub。用户的 Agent 只使用代理的本地 API Key。

开发模式：

```powershell
npm run dev
```

默认只监听本机 `127.0.0.1`。不要为普通分发版本公开监听局域网或公网。

## 通用接口

### 模型列表

```powershell
curl.exe -H "Authorization: Bearer sk-local-123456" `
  http://127.0.0.1:3000/v1/models
```

### 非流式聊天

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

### 流式聊天

```powershell
$body = @{
  model = "copilot-proxy"
  stream = $true
  messages = @(
    @{ role = "user"; content = "Hello" }
  )
} | ConvertTo-Json -Depth 5

curl.exe -N -H "Authorization: Bearer sk-local-123456" `
  -H "Content-Type: application/json" `
  -d $body `
  http://127.0.0.1:3000/v1/chat/completions
```

流式响应使用 `text/event-stream` 协议，末尾发送 `data: [DONE]`。

## 撤销本地 API Key

使用需要撤销的 Key 调用：

```powershell
curl.exe -X POST `
  -H "Authorization: Bearer sk-local-123456" `
  http://127.0.0.1:3000/v1/logout
```

撤销后，该 Key 对模型、聊天和鉴权接口立即失效；代理重启后撤销记录会清除。

多个 Key 可在 `.env` 中逗号分隔配置：

```dotenv
LOCAL_API_KEYS=sk-local-key-a,sk-local-key-b
```

设置 `LOCAL_API_KEYS` 时会优先使用该列表。

## GitHub Copilot 登出

执行：

```powershell
npm run copilot:logout
```

在交互式 Copilot 会话中输入：

```text
/logout
/exit
```

重新登录：

```powershell
npm run copilot:login
```

## 客户端配置

- Base URL：`http://127.0.0.1:3000/v1`
- API Key：`.env` 中的 `LOCAL_API_KEY`
- Model：`copilot-proxy`，或 `/v1/models` 中返回的模型 ID

当前实现支持文本消息、非流式响应和 SSE 流式响应。请将本地密钥保密，不要提交 `.env` 或把服务监听地址改为 `0.0.0.0`。

## 分发给其他用户

### 用户自己登录

每位用户拿到工程后，在自己的机器上登录自己的 GitHub Copilot 账户：

```powershell
npm run copilot:login
```

登录成功后，启动代理并生成本机本地 Key：

```powershell
npm install
npm start
```

`npm start` 会在 `.env` 不存在或没有有效本地 Key 时自动运行首次初始化，并打印：

```text
LOCAL_API_KEY=sk-local-...
```

用户的第二个 Agent 不需要登录，只需配置代理地址和本机 Key：

```text
Base URL: http://127.0.0.1:3000/v1
API Key: 启动时生成的 sk-local-...
Model: copilot-proxy
```

### 凭证与配额说明

- 每台机器使用自己的 GitHub/Copilot 登录和配额。
- 打包的 ZIP 不包含任何真实 `.env` 或 GitHub/Copilot 登录凭证。
- 接收 ZIP 的机器必须自行安装依赖并执行一次 GitHub Copilot 登录。
- 本地 API Key 只授权访问该机器上的代理，不代表新的 GitHub 登录。
- 不要把自己的本地 API Key 发送给他人或提交到公共仓库。

## 打包

将工程打包到项目根目录；ZIP 不包含真实 `.env`，接收方首次启动时会生成自己的本地 API Key：

```powershell
npm run pack
```

压缩包输出到项目根目录，文件名格式为 `pmllm-日期-时间.zip`。

打包时会排除：

- `node_modules`
- `dist`
- `.git`
- `.github`
- `.copilot`
- `*.log`

压缩包仍会包含更新后的 `.env`，因为已包含新的本地 API Key，请妥善保管压缩包，不要上传到公共仓库或共享位置。
