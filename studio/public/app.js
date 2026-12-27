import { available, prompt, followUp } from "./common.js";
import { desktopClient } from "./desktop.js";

const $ = id => document.getElementById(id);
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, action, cls) {
  const node = el("button", text, cls);
  node.type = "button";
  node.onclick = action;
  return node;
}
function option(text, value) {
  const node = el("option", text);
  node.value = value;
  return node;
}
const notify = text => { $("notice").textContent = text; };
const drafts = new Map(), launches = new Map();
const stateNames = {running:"运行中",starting:"启动中",idle:"空闲",completed:"本轮完成",
  interrupted:"已中断",waiting:"待处理",failed:"失败",cancelled:"已取消",queued:"排队中"};
const state = t => t?.waiting ? "待处理" : stateNames[t?.status] || t?.status || "未连接";
let spaces = [], space, rows = [], threads = [], active, recipient, timer, generation=0, requestNo=0;
let historyKey="", boardKey="", draftGoal="", refreshing=false, pending=false, selectedModel="";
const current = () => rows.find(r => r.name===active);
const target = id => threads.find(t => t.id===id);
const key = () => JSON.stringify([space,active,recipient]);
function schedule() {
  clearTimeout(timer);
  timer=setTimeout(()=>refresh(), 800);
}

const desktop = !!window.desktopBridge?.getLocalEnvironmentBootstraps;
const access = location.hash.slice(1);
if (!desktop && access) history.replaceState(null,"",location.pathname);
async function http(payload) {
  const res=await fetch("/api", {
    method:"POST", headers:{"Content-Type":"application/json","X-Knowrun":access},
    body: JSON.stringify(payload), credentials:"omit", redirect:"error", signal:AbortSignal.timeout(100000)
  });
  const data=await res.json();
  if(!res.ok) throw Error(data.error||"连接失效，请使用启动时给出的本地地址。");
  return data;
}
const dispatch=desktop ? desktopClient(window.desktopBridge, schedule) : http;
const call=(method, extra={})=>dispatch({method,space,name:active,...extra});
function dialog(title, nodes, confirm, action) {
  if(pending)return;
  $("heading").textContent=title;
  $("content").replaceChildren(...nodes);
  $("error").textContent="";
  $("confirm").hidden=!action;
  $("confirm").textContent=confirm||"";
  $("confirm").onclick=async()=>{
    if(pending)return;
    pending=true;
    $("confirm").disabled=$("close").disabled=true;
    $("error").textContent="";
    try {
      await action();
      $("modal").close();
    } catch(e) {
      $("error").textContent=e.message+" 请先核对 T3 回执，系统不会自动重发。";
    } finally {
      pending=false;
      $("confirm").disabled=$("close").disabled=false;
    }
  };
  $("modal").showModal();
}
$("modal").oncancel=e=>{if(pending)e.preventDefault();};
$("close").onclick=()=>$("modal").close();

function newRequest() {
  const goal=el("textarea"); goal.rows=5;goal.maxLength=12000;goal.value=draftGoal;
  goal.placeholder="想要什么结果？第一版需要做到哪一步？";
  goal.oninput=()=>{draftGoal=goal.value};
  const team=el("input");team.type="checkbox";team.checked=true;
  const check=el("label");check.append(team," 按需为成员新建独立对话");
  const choice=el("select");choice.setAttribute("aria-label","选择模型");
  choice.append(option("使用 T3 项目默认模型",""));
  const models=new Map();
  for (const t of threads) {
    if(t.instanceId && t.model)models.set(JSON.stringify([t.instanceId,t.model]), t);
  }
  for (const [id,t] of models) choice.append(option(t.instanceId+" / "+t.model,id));
  choice.append(option("手动输入提供方和模型","custom"));
  choice.value=models.has(selectedModel)?selectedModel:models.keys().next().value||"";
  const provider=el("input"),model=el("input");
  provider.placeholder="T3 提供方实例 ID";model.placeholder="模型 ID";
  const fields=el("div");fields.append(provider,model);
  choice.onchange=()=>{fields.hidden=choice.value!=="custom"};choice.onchange();
  dialog("新建需求", [el("small",$("folder").textContent),goal,check,choice,fields,
    el("small","启动会把需求发给真实模型，可能产生费用。主控接单后自动登记任务与进度。")], "发给主控并启动", async()=>{
    if(!goal.value.trim())throw Error("请描述要交付的结果。");
    let selection;
    if(choice.value) {
      const [instanceId,id]=choice.value==="custom"?[provider.value.trim(),model.value.trim()]:JSON.parse(choice.value);
      if(!instanceId||!id)throw Error("请填写提供方与模型。");
      selection={instanceId,model:id};
    }
    const r=await call("create",{text:prompt(goal.value.trim(),team.checked),selection});
    if(!r.id)throw Error("缺少主控回执。");
    selectedModel=choice.value;draftGoal="";
    launches.set(space,r.id);
    notify("主控对话已创建，等待登记。");
    await refresh(true);
  });
  goal.focus();
}
$("create").onclick=newRequest;

function select(name, id) {
  active=name;
  recipient=id||current()?.members[0]?.threadId;
  historyKey=boardKey="";
  $("demand").hidden=!active;$("home").hidden=!!active;
  $("draft").value=drafts.get(key())||"";
  $("history").replaceChildren();$("issues").hidden=true;
  $("summary").textContent="";
  $("layout").removeAttribute("data-focus");
  updateLayout();
  if(active) renderDetail();
  else renderHome();
  void refresh(true);
}

function renderHome() {
  const nodes=[];
  if(launches.has(space)){
    const card=el("div",null,"empty");
    const t=target(launches.get(space));
    card.append(el("b","主控已受理 · "+state(t)),el("p","正在等待项目书。如需审批，请在 T3 的主控对话处理。"));
    nodes.push(card);
  }
  for(const row of rows){
    const b=button("",()=>select(row.name));
    const tasks=row.tasks||[];
    b.append(el("b",row.name),el("small", row.members.length+" 个会话　"+tasks.filter(t=>t.status==="已验收").length+" / "+tasks.length+" 张工单已验收"));
    nodes.push(b);
  }
  if(!nodes.length){
    const card=el("div",null,"empty");
    card.append(el("h2","从一句需求开始"),el("p","让主控跟进分工、执行和验收。"),button("＋ 新建需求",newRequest,"primary"));
    card.lastChild.disabled=$("create").disabled;
    nodes.push(card);
  }
  $("requests").replaceChildren(...nodes);
}

function renderDetail(){
  const entry=current();
  if(!entry)return;
  const member=entry.members.find(m=>m.threadId===recipient);
  if(!member){select(entry.name);return;}
  $("title").textContent=entry.name;
  $("recipient").textContent=member.role;
  const t=target(recipient);
  $("hint").textContent=(t?.model||"T3")+" · "+state(t);
  $("send").disabled=!available(t)||!$("draft").value.trim();
  const tasks=entry.tasks||[];
  const next=JSON.stringify([recipient,entry,entry.members.map(m=>state(target(m.threadId)))]);
  if(boardKey===next)return;
  boardKey=next;
  $("members").replaceChildren(...entry.members.map(m=>{
    const row=target(m.threadId);
    const b=button("",()=>{ if(recipient!==m.threadId)select(active,m.threadId); });
    b.setAttribute("aria-pressed",String(m.threadId===recipient));
    b.append(el("b",m.role),el("small",row?.title||"等待对话状态"),el("span",[m.task,state(row)].filter(Boolean).join(" · ")));
    return b;
  }));
  $("totals").textContent=tasks.filter(t=>t.status==="已验收").length+" / "+tasks.length+" 张工单已验收";
  const lanes=[];
  for(const phase of ["待派发","执行中","待验收","已验收","阻塞"]){
    const subset=tasks.filter(t=>t.status===phase);
    if(!subset.length && ["待派发","阻塞"].includes(phase))continue;
    const lane=el("div",null,"lane");lane.dataset.phase=phase;
    lane.append(el("b",phase+"  "+subset.length));
    for(const task of subset){
      const b=button("",()=>select(active,task.threadId||entry.members[0].threadId),"task");
      b.append(el("small",task.id),el("strong",task.title),el("span",task.role));
      if(task.note)b.append(el("small",task.note));
      lane.append(b);
    }
    lanes.push(lane);
  }
  if(entry.mode==="solo")$("lanes").replaceChildren(el("div","当前由主控单人处理。","empty"));
  else $("lanes").replaceChildren(...lanes);
}

async function historyForMember(force){
  const id=recipient,t=target(id),identity=key();
  const stamp=JSON.stringify([identity,t?.update,t?.status]);
  if(!force && historyKey===stamp)return;
  if(!t){$("history").textContent="原会话不可用，仍可查看项目书。";return;}
  const seq=++requestNo, items=await call("history",{thread:id});
  if(seq!==requestNo||key()!==identity)return;
  const box=$("history"),before=box.scrollTop,near=box.scrollHeight-before-box.clientHeight<52;
  const member=current().members.find(m=>m.threadId===id);
  box.replaceChildren(...items.map(m=>{
    const node=el("section",null,m.role==="user"?"user":"reply");
    node.append(el("small",m.role==="user"?"你":member.role),el("p",m.text));
    if(current().members.length>1)node.append(button("转交原话 ↗",()=>deliver(m.text,true)));
    return node;
  }));
  if(!items.length)box.textContent="暂无消息";
  box.scrollTop=near||!historyKey?box.scrollHeight:before;
  historyKey=stamp;
}

function deliver(raw,forward=false){
  if(!raw.trim())return;
  const origin=key(), entry=current();
  const candidates=entry.members.filter(m=>forward?m.threadId!==recipient:m.threadId===recipient);
  const to=el("select");to.setAttribute("aria-label","收件人");
  for(const m of candidates){
    const t=target(m.threadId);
    const opt=option(m.role+" · "+(t?.title||"不可用")+" · "+state(t),m.threadId);
    opt.disabled=!available(t);to.append(opt);
  }
  const text=forward?raw:followUp(entry,recipient,raw);
  dialog(forward?"只转交选中这条消息":"确认发送",[to,el("pre",text),el("small","发送会使用真实模型。忙碌时消息将排队。")],"确认发送",async()=>{
    if(origin!==key()||!candidates.some(m=>m.threadId===to.value)||!available(target(to.value)))
      throw Error("收件人已变化，请刷新。");
    if(text.length>16000)throw Error("消息过长，请拆分。");
    const result=await call("send",{thread:to.value,text});
    if(result.id!==to.value)throw Error("回执与收件人不匹配。");
    if(!forward){drafts.delete(origin);$("draft").value="";}
    notify(result.delivery==="queued"?"已排队":"已发送");
    await refresh(true);
  });
}

async function refresh(force=false){
  if(refreshing){if(force)schedule();return;}
  refreshing=true;
  const seq=generation;
  clearTimeout(timer);
  try{
    const data=await call("list");
    if(seq!==generation)return;
    rows=data.entries;threads=data.threads;
    $("status").textContent=data.warning?"仅本地":"已连接 · "+threads.length+" 个独立对话";
    $("create").disabled=!!data.warning;
    if(data.warning)notify(data.warning);
    const launch=launches.get(space);
    const created=launch&&rows.find(row=>row.members[0].threadId===launch);
    if(created){launches.delete(space);select(created.name);notify("已登记需求");}
    if(active&&!current())select(null);
    if(!active){renderHome();return;}
    renderDetail();
    const selected=active;
    const {body,issues}=await call("book");
    if(seq!==generation||selected!==active)return;
    $("summary").textContent=body?.split(/^## 本轮目标\s*$/m)[1]?.split(/^## /m)[0].trim().slice(0,300)||"";
    $("issues").hidden=!issues.length;$("issues").textContent=issues.join("\n");
    await historyForMember(force);
  }catch(e){
    if(seq===generation){$("status").textContent="连接异常";$("send").disabled=$("create").disabled=true;notify(e.message);}
  }finally{
    refreshing=false;
    if(!timer)timer=setTimeout(()=>refresh(),threads.some(t=>t.status==="running")?6500:15000);
  }
}

async function boot(){
  spaces=await dispatch({method:"spaces"});
  if(!spaces.length)throw Error("未找到可用工作部。");
  $("space").replaceChildren(...spaces.map(s=>option(s.name,s.id)));
  $("space").onchange=()=>{
    generation++;selectedModel="";draftGoal="";space=$("space").value;
    const info=spaces.find(s=>s.id===space);
    $("spaceName").textContent=info.name;$("folder").textContent=info.root;
    rows=[];threads=[];$("create").disabled=true;notify("");select(null);
  };
  $("space").onchange();
}

const vertical=matchMedia("(orientation:portrait),(max-width:650px)");
function updateLayout(){
  const solo=$("layout").hasAttribute("data-focus");
  $("focus").textContent=solo?"恢复看板":"只看对话";
  $("focus").setAttribute("aria-pressed",String(solo));
  $("divider").setAttribute("aria-orientation",vertical.matches?"horizontal":"vertical");
}
$("focus").onclick=()=>{$("layout").toggleAttribute("data-focus");updateLayout()};
vertical.addEventListener("change",updateLayout);
const handle=$("divider");
function sizeAt(e){
  const r=$("layout").getBoundingClientRect();
  return vertical.matches?(e.clientY-r.top)/r.height:(e.clientX-r.left)/r.width;
}
function resize(fraction){
  $("layout").style.setProperty(vertical.matches?"--tall":"--wide",Math.max(15,Math.min(85,fraction*100))+"%");
}
handle.onpointerdown=e=>handle.setPointerCapture(e.pointerId);
handle.onpointermove=e=>{if(handle.hasPointerCapture(e.pointerId))resize(sizeAt(e))};
handle.ondblclick=()=>$("layout").style.removeProperty(vertical.matches?"--tall":"--wide");
handle.onkeydown=e=>{
  const rect=handle.getBoundingClientRect();
  const keys=vertical.matches?["ArrowUp","ArrowDown"]:["ArrowLeft","ArrowRight"];
  if(keys.includes(e.key)){e.preventDefault();resize(sizeAt({clientX:rect.left,clientY:rect.top})+(e.key===keys[0]?-.04:.04));}
  if(e.key==="Enter")handle.ondblclick();
};
$("book").onclick=async()=>{
  const name=active;
  try{
    const {body}=await call("book");
    if(active===name)dialog("项目书",[el("pre",body||"暂无项目书")]);
  }catch(e){notify(e.message)}
};
$("reload").onclick=()=>refresh(true);
$("back").onclick=()=>select(null);
$("create").onclick=newRequest;
$("draft").oninput=()=>{
  drafts.set(key(),$("draft").value);
  $("send").disabled=!available(target(recipient))||!$("draft").value.trim();
};
$("draft").onkeydown=e=>{
  if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)&&!e.isComposing){e.preventDefault();$("form").requestSubmit()}
};
$("form").onsubmit=e=>{e.preventDefault();deliver($("draft").value)};
boot().catch(e=>{notify(e.message);$("status").textContent="连接不可用"});
