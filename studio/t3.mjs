import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { assert } from "../harness/knowrun-project/scripts/store.mjs";
import { available, independent, messages, summary } from "./public/common.js";

const id = /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,255}$/;
const modelId = /^[a-zA-Z0-9_][a-zA-Z0-9_./:-]{0,190}$/;

// Only fixed arguments and validated identifiers reach the CLI. Prompts always use stdin.
export function cli(root, args, text) {
  return new Promise((resolve, reject) => {
    const win = process.platform === "win32";
    const argv = ["thread", ...args, "--json"];
    const bin = win ? path.join(process.env.SystemRoot, "System32", "cmd.exe") : "t3";
    const launcher = path.join(os.homedir(), ".t3", "bin", "t3.cmd");
    if (win && /[%"!\r\n]/.test(launcher)) throw new Error("Unsupported T3 launcher path");
    const command = win ? ["/d","/s","/c", '""' + launcher + '" ' + argv.join(" ") + '"'] : argv;
    const proc = spawn(bin, command, {
      cwd: root, windowsHide: true, windowsVerbatimArguments: win, timeout: 45000,
    });
    const chunks = [];
    let size = 0;
    proc.stderr.resume();
    proc.stdin.on("error", () => {});
    proc.on("error", () => reject(new Error("无法启动 T3 CLI，请检查安装及工作区。")));
    proc.stdout.on("data", buf => {
      size += buf.length;
      if (size > 16 * 1024 * 1024) proc.kill();
      else chunks.push(buf);
    });
    proc.on("close", code => {
      if (code !== 0 || size > 16 * 1024 * 1024) {
        reject(new Error("T3 未确认请求，请检查项目配置、模型与会话状态。"));
        return;
      }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(new Error("T3 返回格式无法识别。")); }
    });
    proc.stdin.end(text ?? "", "utf8");
  });
}

export function adapter(root, call = cli) {
  const pending = new Set();
  let listing;
  function list() {
    listing ??= call(root, ["list","--project","."])
      .then(rows => rows.filter(independent).map(summary))
      .finally(() => { listing = undefined; });
    return listing;
  }
  async function target(thread) {
    assert(typeof thread === "string" && id.test(thread), "Invalid thread");
    const t = (await list()).find(x => x.id === thread);
    assert(t, "请确认该独立对话仍在此工作区。");
    return t;
  }
  async function once(key, operation) {
    assert(!pending.has(key), "正在提交，请等待回执。");
    pending.add(key);
    try { return await operation(); } finally { pending.delete(key); }
  }
  return {
    list,
    async history(thread) {
      await target(thread);
      const response = await call(root, ["show",thread,"--messages","30"]);
      assert(response.thread?.threadId === thread && independent(response.thread), "Unexpected thread");
      return messages(response.messages);
    },
    async send(thread, text) {
      return once(thread, async () => {
        assert(available(await target(thread)), "会话正等待输入，请先在 T3 查看。");
        const receipt = await call(root, ["send",thread,"-"], text);
        assert(receipt.threadId === thread, "请核对原对话回执。");
        return { id: thread, delivery: receipt.delivery };
      });
    },
    async create(text, selection) {
      return once("#new", async () => {
        const args = ["start",".","-","--title","Knowrun"];
        if (selection) {
          const { instanceId, model } = selection;
          assert(typeof instanceId === "string" && id.test(instanceId) &&
            typeof model === "string" && modelId.test(model), "Invalid model selection");
          args.push("--provider",instanceId,"--model",model);
        }
        const receipt = await call(root, args, text);
        assert(typeof receipt.threadId === "string" && id.test(receipt.threadId), "缺少会话回执。");
        return { id: receipt.threadId };
      });
    },
  };
}
