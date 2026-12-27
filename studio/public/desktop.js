// Optional T3 desktop adapter. Only the desktop bridge chooses the local endpoint.
import { available, independent, messages, summary } from "./common.js";

export function desktopClient(bridge, changed) {
  let socket, opening, timer, counter = 1;
  const calls = new Map(), projects = new Map(), threads = new Map();
  const uuid = () => crypto.randomUUID();
  function rpc(tag, payload, onEvent) {
    return new Promise((resolve, reject) => {
      if (socket?.readyState !== 1) return reject(Error("T3 未连接"));
      const id = String(counter++);
      const timeout = setTimeout(() => {
        calls.delete(id);
        reject(Error("请求超时。请先检查原对话，不要重复发送。"));
        if (onEvent) socket.close();
      }, 30000);
      calls.set(id, { resolve, reject, onEvent, timeout });
      socket.send(JSON.stringify({ _tag:"Request", id, tag, payload, headers:[] }));
    });
  }

  function update(event) {
    const { kind, thread, threadId, project, projectId, snapshot } = event;
    if (kind === "snapshot") {
      threads.clear();
      projects.clear();
      for (const row of snapshot.projects) projects.set(row.id, row);
      for (const row of snapshot.threads) threads.set(row.id, row);
      return true;
    }
    if (kind === "project.updated") projects.set(project.id, project);
    else if (kind === "project.removed") projects.delete(projectId);
    else if (kind === "thread.removed" || event.location === "archive") threads.delete(threadId || thread?.id);
    else if (kind === "thread.updated") threads.set(thread.id, thread);
    else if (kind === "thread.patched" && threads.has(threadId)) Object.assign(threads.get(threadId), event.patch);
    else return false;
    changed();
    return false;
  }

  function receive(msg) {
    if (msg._tag === "Ping") return socket.send('{"_tag":"Pong"}');
    if (msg._tag === "Defect") return socket.close();
    const requestId = String(msg.requestId), call = calls.get(requestId);
    if (!call) return;
    if (msg._tag === "Chunk") {
      for (const item of msg.values) {
        if (call.onEvent?.(item)) {
          clearTimeout(call.timeout);
          call.resolve();
        }
      }
      socket.send(JSON.stringify({ _tag:"Ack", requestId }));
    } else if (msg._tag === "Exit") {
      calls.delete(requestId);
      clearTimeout(call.timeout);
      if (call.onEvent) socket.close();
      if (msg.exit?._tag === "Success") call.resolve(msg.exit.value);
      else call.reject(Error("T3 未确认请求，检查权限、模型和客户端版本。"));
    }
  }

  async function connect() {
    const host = bridge.getLocalEnvironmentBootstraps().find(row => row.id === "primary");
    if (!host?.httpBaseUrl || !host.wsBaseUrl) throw Error("请先启用 T3 本地环境");
    const endpoint = new URL("/api/auth/websocket-ticket/rpc", host.httpBaseUrl);
    const address = new URL(host.wsBaseUrl);
    for (const url of [address, endpoint]) {
      if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw Error("只支持本机 T3");
    }
    const response = await fetch(endpoint, {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(12000),
      headers:{ Authorization:"Bearer " + await bridge.getLocalEnvironmentBearerToken() },
    });
    if (!response.ok) throw Error("T3 未授权本地连接");
    const { ticket } = await response.json();
    if (!ticket) throw Error("T3 没有返回连接票据");
    if (address.pathname === "/") address.pathname = "/ws";
    address.searchParams.set("wsTicket", ticket);
    const ws = socket = new WebSocket(address);
    ws.onmessage = ({data}) => {
      if (ws !== socket) return;
      try {
        const frame = JSON.parse(data);
        for (const msg of Array.isArray(frame) ? frame : [frame]) receive(msg);
      } catch { ws.close(); }
    };
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => ws.close(), 15000);
      ws.onopen = () => { clearTimeout(timeout); resolve(); };
      ws.onclose = () => {
        clearTimeout(timeout);
        const error = Error("T3 已断开，请核对未完成的操作。");
        if (ws === socket) {
          clearInterval(timer);
          socket = opening = null;
          for (const call of calls.values()) { clearTimeout(call.timeout); call.reject(error); }
          calls.clear();
          changed();
        }
        reject(error);
      };
    });
    timer = setInterval(() => { if (ws.readyState === 1) ws.send('{"_tag":"Ping"}'); }, 10000);
    await rpc("orchestration.subscribeShell", {}, update);
  }

  return async function request({method,space,name,text,selection,thread}) {
    opening ??= connect().catch(err => { opening = null; throw err; });
    await opening;
    if (method === "spaces") return [...projects.values()].filter(p => !p.archivedAt && !p.deletedAt)
      .map(p => ({id:p.id, name:p.title, root:p.workspaceRoot}));
    const project = projects.get(space);
    if (!project || project.archivedAt || project.deletedAt) throw Error("工作部不可用");
    const read = async relativePath => {
      const file = await rpc("projects.readFile", {cwd:project.workspaceRoot,relativePath,allowMissing:true});
      if (file.truncated) throw Error("文件过大，无法完整读取");
      return file.contents;
    };
    const data = await read("项目/工作台.json");
    if (!data) throw Error("请在这个工作目录执行 knowrun setup 后刷新。");
    const entries = JSON.parse(data);
    const owned = row => row?.projectId === space && independent(row);
    if (method === "list") return {entries,threads:[...threads.values()].filter(owned).map(summary)};
    if (method === "create") {
      const modelSelection = selection || project.defaultModelSelection;
      if (!modelSelection) throw Error("请指定提供方与模型。");
      const r = await rpc("orchestration.launchThread", {
        commandId:uuid(), threadId:uuid(), projectId:space, title:"Knowrun", creationSource:"web",
        runtimeMode:"approval-required",interactionMode:"default",modelSelection,
        workspaceStrategy:{type:"root"},initialMessage:{messageId:uuid(),text,attachments:[]},
      });
      if (!r.threadId) throw Error("请在 T3 中确认创建结果。");
      return {id:r.threadId};
    }
    const entry = entries.find(e => e.name === name);
    if (!entry || !/^[\p{L}\p{N}_][\p{L}\p{N} ·_-]{0,47}$/u.test(name)) throw Error("需求未登记");
    if (method === "book") return {body:await read("项目/" + name + "/项目书.md"),issues:[]};
    const row = threads.get(thread);
    if (!owned(row) || !entry.members.some(m => m.threadId === thread)) throw Error("会话不属于此需求");
    if (method === "history") {
      const r = await rpc("orchestration.getThreadProjection",{threadId:thread,fields:["messages"]});
      return messages(r.messages);
    }
    if (method !== "send" || !available(summary(row))) throw Error("请在 T3 查看会话状态。");
    const queue = row.activeRunId || ["running","queued"].includes(row.status);
    const receipt = await rpc("orchestration.dispatchCommand", {
      type:"message.dispatch",commandId:uuid(),messageId:uuid(),createdBy:"user",creationSource:"web",
      threadId:thread,text,attachments:[],
      ...(queue?{explicitQueue:true}:{}),dispatchMode:{type:queue?"queue_after_active":"start_immediately"},
    });
    if (!Number.isInteger(receipt?.sequence)) throw Error("缺少回执，请在原会话中核实。");
    return {id:thread,delivery:queue?"queued":"sent"};
  };
}
