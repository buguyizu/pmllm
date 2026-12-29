import "dotenv/config";
import Fastify, { type FastifyRequest } from "fastify";
import {
  CopilotClient,
  approveAll,
  type Model,
} from "@microsoft/copilot-sdk";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "3000");
const localApiKey = process.env.LOCAL_API_KEY;
const defaultModel = process.env.COPILOT_MODEL ?? "auto";
const localApiKeys = new Set(
  (process.env.LOCAL_API_KEYS
    ? process.env.LOCAL_API_KEYS
    : localApiKey ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean),
);
const revokedApiKeys = new Set<string>();

if (host !== "127.0.0.1" && host !== "0.0.0.0") {
  throw new Error("HOST must be 127.0.0.1 or 0.0.0.0.");
}

if (localApiKeys.size === 0) {
  throw new Error("LOCAL_API_KEY or LOCAL_API_KEYS is required.");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

const app = Fastify({
  logger: true,
});

if (process.stdout.setDefaultEncoding) {
  process.stdout.setDefaultEncoding("utf8");
}

function writeChatRequestLog(body: unknown) {
  const text = JSON.stringify(body, null, 2);
  process.stdout.write(
    `\n========== Chat request parameters ==========\n${text ?? "null"}\n==============================================\n`,
  );
}

function writeChatResponseLog(content: unknown, streaming = false) {
  const label = streaming ? "Chat streaming output" : "Chat response output";
  const text = typeof content === "string"
    ? content
    : JSON.stringify(content, null, 2);
  process.stdout.write(
    `\n========== ${label} ==========\n${text ?? "null"}\n==============================================\n`,
  );
}

const copilot = new CopilotClient({ mode: "coding-agent" });
let modelCache: Model[] | undefined;

function openAiError(message: string, type = "invalid_request_error", code?: string) {
  return {
    error: {
      message,
      type,
      code,
    },
  };
}

function getProvidedApiKey(request: FastifyRequest): string | undefined {
  const authorization = request.headers?.authorization;
  return authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : undefined;
}

function requireLocalApiKey(request: FastifyRequest) {
  const providedKey = getProvidedApiKey(request);
  return providedKey !== undefined
    && localApiKeys.has(providedKey)
    && !revokedApiKeys.has(providedKey);
}

app.get("/health", async () => ({
  status: "ok",
}));

app.post("/v1/logout", async (request, reply) => {
  const providedKey = getProvidedApiKey(request);

  if (!providedKey || !localApiKeys.has(providedKey) || revokedApiKeys.has(providedKey)) {
    return reply.code(401).send(openAiError(
      "Invalid or already revoked local API key",
      "authentication_error",
      "invalid_api_key",
    ));
  }

  revokedApiKeys.add(providedKey);
  return {
    logged_out: true,
  };
});

app.get("/v1/auth-check", async (request, reply) => {
  if (!requireLocalApiKey(request)) {
    return reply.code(401).send({
      error: {
        message: "Invalid local API key",
        type: "authentication_error",
        code: "invalid_api_key",
      },
    });
  }

  return {
    status: "authenticated",
  };
});

app.get("/v1/models", async (request, reply) => {
  if (!requireLocalApiKey(request)) {
    return reply.code(401).send(openAiError(
      "Invalid local API key",
      "authentication_error",
      "invalid_api_key",
    ));
  }

  try {
    if (!modelCache) {
      await copilot.start();
      modelCache = await copilot.listModels();
    }

    const models = modelCache.map((model) => ({
      id: model.id,
      object: "model",
      created: 0,
      owned_by: model.vendor ?? "github-copilot",
    }));

    models.unshift({
      id: "copilot-proxy",
      object: "model",
      created: 0,
      owned_by: "github-copilot",
    });

    return {
      object: "list",
      data: models,
    };
  } catch (error) {
    request.log.error({ err: error }, "Failed to list Copilot models");
    return reply.code(502).send(openAiError(
      "Failed to list Copilot models",
      "server_error",
      "copilot_model_list_failed",
    ));
  }
});

type ChatMessage = {
  role?: "system" | "user" | "assistant";
  content?: string | Array<{ type?: string; text?: string }>;
};

function messageText(content: ChatMessage["content"]): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .filter((item) => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("");
  }
  return "";
}

function flattenMessages(messages: ChatMessage[]): { system: string; prompt: string } {
  const systemParts: string[] = [];
  const conversationParts: string[] = [];

  for (const message of messages) {
    const role = message.role ?? "user";
    const text = messageText(message.content).trim();
    if (!text) continue;

    if (role === "system") {
      systemParts.push(text);
      continue;
    }

    const label = role === "assistant" ? "Assistant" : "User";
    conversationParts.push(`${label}: ${text}`);
  }

  return {
    system: systemParts.join("\n\n"),
    prompt: conversationParts.length > 0
      ? `${conversationParts.join("\n\n")}\n\nAssistant:`
      : "",
  };
}

async function resolveModel(requestedModel?: string): Promise<string> {
  if (!modelCache) {
    await copilot.start();
    modelCache = await copilot.listModels();
  }

  if (!requestedModel || requestedModel === "copilot-proxy") {
    if (defaultModel !== "auto" && modelCache.some((model) => model.id === defaultModel)) {
      return defaultModel;
    }
    return modelCache[0]?.id ?? "auto";
  }

  if (requestedModel === "auto") {
    return "auto";
  }

  if (!modelCache.some((model) => model.id === requestedModel)) {
    throw new Error(`Unknown model: ${requestedModel}`);
  }

  return requestedModel;
}

app.post("/v1/chat/completions", async (request, reply) => {
  if (!requireLocalApiKey(request)) {
    return reply.code(401).send(openAiError(
      "Invalid local API key",
      "authentication_error",
      "invalid_api_key",
    ));
  }

  const body = request.body as {
    [key: string]: unknown;
    model?: string;
    messages?: ChatMessage[];
    stream?: boolean;
  };
  writeChatRequestLog(body);

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return reply.code(400).send(openAiError(
      "messages must be a non-empty array",
      "invalid_request_error",
      "invalid_messages",
    ));
  }

  const { system, prompt } = flattenMessages(body.messages);
  if (!prompt) {
    return reply.code(400).send(openAiError(
      "At least one non-empty user or assistant message is required",
      "invalid_request_error",
      "invalid_messages",
    ));
  }

  let model: string;
  try {
    model = await resolveModel(body.model);
  } catch (error) {
    return reply.code(400).send(openAiError(
      error instanceof Error ? error.message : "Unknown model",
      "invalid_request_error",
      "model_not_found",
    ));
  }

  let session;
  try {
    session = await copilot.createSession({
      model,
      systemMessage: system
        ? { mode: "replace", content: system }
        : undefined,
      tools: { availableTools: [] },
      permissions: { onRequest: approveAll },
      events: { streaming: body.stream === true },
    });
  } catch (error) {
    request.log.error({ err: error }, "Failed to create Copilot session");
    return reply.code(502).send(openAiError(
      "Failed to create Copilot session",
      "server_error",
      "copilot_session_failed",
    ));
  }

  if (body.stream === true) {
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    });

    const id = `chatcmpl-${cryptoRandomId()}`;
    let finalContent = "";

    return new Promise<void>((resolve) => {
      let settled = false;

      const finish = async () => {
        if (settled) return;
        settled = true;

        const finishData = JSON.stringify({
          id,
          object: "chat.completion.chunk",
          created: Math.floor(Date.now() / 1000),
          model: body.model ?? "copilot-proxy",
          choices: [{
            index: 0,
            delta: {},
            finish_reason: "stop",
          }],
        });
        reply.raw.write(`data: ${finishData}\n\n`);

        reply.raw.write("data: [DONE]\n\n");
        reply.raw.end();
        await session.disconnect();
        resolve();
      };

      session.on("assistant.message_delta", (event) => {
        const chunk = event.data.deltaContent ?? "";
        if (!chunk) return;
        finalContent += chunk;
        writeChatResponseLog(chunk, true);
        const data = JSON.stringify({
          id,
          object: "chat.completion.chunk",
          created: Math.floor(Date.now() / 1000),
          model: body.model ?? "copilot-proxy",
          choices: [{
            index: 0,
            delta: { content: chunk },
            finish_reason: null,
          }],
        });
        reply.raw.write(`data: ${data}\n\n`);
      });

      session.on("assistant.message", (event) => {
        if (event.data.content && !finalContent) {
          finalContent = event.data.content;
          writeChatResponseLog(event.data.content, true);
          const data = JSON.stringify({
            id,
            object: "chat.completion.chunk",
            created: Math.floor(Date.now() / 1000),
            model: body.model ?? "copilot-proxy",
            choices: [{
              index: 0,
              delta: { content: event.data.content },
              finish_reason: null,
            }],
          });
          reply.raw.write(`data: ${data}\n\n`);
        }
      });

      session.on("session.idle", () => {
        void finish();
      });

      void session.send({ prompt }).catch(async (error) => {
        if (settled) return;
        settled = true;
        request.log.error({ err: error }, "Copilot streaming request failed");
        reply.raw.write(`data: ${JSON.stringify({
          error: openAiError(
            "Copilot streaming request failed",
            "server_error",
            "copilot_request_failed",
          ).error,
        })}\n\n`);
        reply.raw.write("data: [DONE]\n\n");
        reply.raw.end();
        await session.disconnect();
        resolve();
      });
    });
  }

  try {
    const result = await session.sendAndWait({ prompt });
    await session.disconnect();

    const content = result?.data.content ?? "";
    writeChatResponseLog(content);
    return {
      id: `chatcmpl-${cryptoRandomId()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: body.model ?? "copilot-proxy",
      choices: [{
        index: 0,
        message: {
          role: "assistant",
          content,
        },
        finish_reason: "stop",
      }],
      usage: {
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
      },
    };
  } catch (error) {
    await session.disconnect();
    request.log.error({ err: error }, "Copilot chat request failed");
    return reply.code(502).send(openAiError(
      "Copilot chat request failed",
      "server_error",
      "copilot_request_failed",
    ));
  }
});

function cryptoRandomId(): string {
  return globalThis.crypto?.randomUUID?.().replaceAll("-", "") ??
    Math.random().toString(36).slice(2);
}

async function main() {
  await app.listen({ host, port });
  let isAuthenticated: boolean;
  try {
    ({ isAuthenticated } = await copilot.getAuthStatus());
  } catch (error) {
    app.log.error({ err: error }, "Could not verify Copilot authentication; connection details are not shown.");
    return;
  }

  if (!isAuthenticated) {
    process.stdout.write(
      "\nCopilot is not signed in. Run `pnpm run copilot:login`, then restart the server.\n",
    );
    return;
  }

  const [clientApiKey] = localApiKeys;
  process.stdout.write(
    `\nAgent configuration:\nBase URL: http://127.0.0.1:${port}/v1\nAPI Key: ${clientApiKey}\nModel: copilot-proxy\n`,
  );
}

main().catch((error) => {
  app.log.error(error);
  process.exitCode = 1;
});
