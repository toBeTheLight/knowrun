import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { assert, catalog, catalogPath, check, local, read, requirement } from "../harness/knowrun-project/scripts/store.mjs";
import { adapter } from "./t3.mjs";

const assets = new Map([
  ["/", "text/html"], ["/studio.css", "text/css"], ["/app.js", "text/javascript"],
  ["/common.js", "text/javascript"], ["/desktop.js", "text/javascript"],
]);

export function workspace(dir, connect = adapter) {
  const root = fs.realpathSync(dir);
  assert(fs.existsSync(catalogPath(root)), "请先在工作目录运行 knowrun setup");
  const host = connect(root);
  return async ({ method, name, thread, text, selection }) => {
    if (method === "list") {
      const entries = catalog(root);
      let threads = [], warning;
      try { threads = await host.list(); }
      catch { warning = "未连接 T3，当前只显示本地登记。"; }
      return { entries, threads, warning };
    }
    if (method === "create") {
      assert(fs.existsSync(local(root, ".agents","skills","knowrun-project","SKILL.md")), "请先运行 knowrun setup");
      validateMessage(text);
      return host.create(text, selection);
    }
    const entry = catalog(root).find(e => e.name === name);
    assert(entry, "未登记的需求");
    if (method === "book") {
      return { body: read(local(requirement(root, name), "项目书.md")), issues: check(root, entry) };
    }
    assert(entry.members.some(m => m.threadId === thread), "会话不属于该需求");
    if (method === "history") return host.history(thread);
    assert(method === "send", "未知请求");
    validateMessage(text);
    return host.send(thread, text);
  };
}

function validateMessage(text) {
  assert(typeof text === "string" && text.trim() && text.length <= 16000, "消息需要 1 到 16000 个字符");
}

export function requestHandler(roots, token, connect = adapter) {
  const spaces = roots.map(dir => workspace(dir, connect));
  return async (req, res) => {
    const host = "127.0.0.1:" + req.socket.localPort;
    const send = (status, value, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff" });
      res.end(type === "application/json" ? JSON.stringify(value) : value);
    };
    if (req.headers.host !== host) return send(403, {});
    if (req.method === "GET" && assets.has(req.url)) {
      const asset = req.url === "/" ? "index.html" : req.url.slice(1);
      return send(200, fs.readFileSync(new URL("./public/" + asset, import.meta.url)), assets.get(req.url));
    }
    if (req.method !== "POST" || req.url !== "/api" || req.headers.origin !== "http://" + host ||
        req.headers["x-knowrun"] !== token) return send(403, {});
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        if (body.length > 65536) return send(413, {});
      }
      const request = JSON.parse(body);
      if (request.method === "spaces") return send(200, roots.map((root, i) => ({ id: String(i), root, name: path.basename(root) })));
      assert(typeof request.space === "string" && /^(0|[1-9]\d*)$/.test(request.space) && spaces[Number(request.space)], "未选择工作部");
      return send(200, await spaces[Number(request.space)](request));
    } catch (error) {
      return send(400, { error: error.code || error instanceof SyntaxError ? "无法读取工作区，请检查目录与登记表。" : error.message });
    }
  };
}

export function main(args) {
  if (args.includes("--help")) { console.log("knowrun studio [dir ...]"); return; }
  const roots = [...new Set((args.length ? args : ["."]).map(dir => fs.realpathSync(dir)))];
  const token = randomBytes(32).toString("hex");
  const server = http.createServer(requestHandler(roots, token));
  server.listen(0, "127.0.0.1", () => {
    console.log("Open this private address on this machine. Stop with Ctrl+C.");
    console.log("http://127.0.0.1:" + server.address().port + "/#" + token);
  });
  return server;
}
