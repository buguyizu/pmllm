const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const test = require("node:test");

if (process.env.PMLLM_TEST_AUTH) {
  const Module = require("node:module");
  const load = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "@microsoft/copilot-sdk") {
      return {
        CopilotClient: class {
          async getAuthStatus() {
            if (process.env.PMLLM_TEST_AUTH === "error") {
              throw new Error("test authentication error");
            }
            return { isAuthenticated: process.env.PMLLM_TEST_AUTH === "signed-in" };
          }
        },
        approveAll: () => {},
      };
    }
    return load.call(this, request, parent, isMain);
  };
  require("../dist/server.js");
} else {
  async function freePort() {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const { port } = server.address();
        server.close((error) => error ? reject(error) : resolve(port));
      });
    });
  }

  async function startupOutput(auth, marker) {
    const port = await freePort();
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [__filename], {
        env: {
          ...process.env,
          PMLLM_TEST_AUTH: auth,
          HOST: "127.0.0.1",
          PORT: String(port),
          LOCAL_API_KEY: "unused-test-key",
          LOCAL_API_KEYS: "active-test-key,second-test-key",
        },
      });
      let output = "";
      let matched = false;
      const timeout = setTimeout(() => child.kill(), 15000);
      const collect = (chunk) => {
        output += chunk;
        if (!matched && output.includes(marker)) {
          matched = true;
          child.kill();
        }
      };
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once("close", () => {
        clearTimeout(timeout);
        if (!matched) {
          reject(new Error(`Startup output did not contain ${marker}:\n${output}`));
        } else {
          resolve({ output, port });
        }
      });
    });
  }

  test("prints connection details only when Copilot is signed in", async () => {
    const { output, port } = await startupOutput("signed-in", "Model: copilot-proxy");
    assert.match(output, new RegExp(`Base URL: http://127\\.0\\.0\\.1:${port}/v1`));
    assert.match(output, /API Key: active-test-key/);
    assert.doesNotMatch(output, /unused-test-key|second-test-key/);
  });

  test("prompts for login without printing a key when signed out", async () => {
    const { output } = await startupOutput("signed-out", "then restart the server.");
    assert.match(output, /pnpm run copilot:login/);
    assert.doesNotMatch(output, /active-test-key|unused-test-key|second-test-key|API Key:/);
  });

  test("reports authentication check failures without printing a key", async () => {
    const { output } = await startupOutput("error", "Could not verify Copilot authentication");
    assert.match(output, /test authentication error/);
    assert.doesNotMatch(output, /active-test-key|unused-test-key|second-test-key|API Key:/);
  });

  test("first-time startup setup generates a key without printing it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pmllm-test-"));
    try {
      fs.mkdirSync(path.join(root, "scripts"));
      fs.copyFileSync(
        path.join(__dirname, "..", "scripts", "setup.ps1"),
        path.join(root, "scripts", "setup.ps1"),
      );
      fs.writeFileSync(path.join(root, ".env.example"), "LOCAL_API_KEY=replace-with-key\n");
      const result = spawnSync("powershell", [
        "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
        path.join(root, "scripts", "setup.ps1"), "-SuppressKeyOutput",
      ], { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      assert.match(fs.readFileSync(path.join(root, ".env"), "utf8"), /LOCAL_API_KEY=sk-local-[0-9a-f]{64}/);
      assert.doesNotMatch(result.stdout, /sk-local-[0-9a-f]{64}/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
}
