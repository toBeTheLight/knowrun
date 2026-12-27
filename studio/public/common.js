export function independent(thread) {
  return !!(thread?.id || thread?.threadId) && !thread.readOnly && !thread.archived &&
    !thread.archivedAt && !thread.deletedAt && !thread.workflowRun && !thread.delegatedFrom &&
    !thread.parentThreadId && !thread.relationshipToParent && !thread.forkedFrom &&
    !thread.lineage?.parentThreadId && !thread.lineage?.relationshipToParent &&
    !thread.lineage?.sideChat && !thread.lineage?.workflowStep;
}

export function summary(t) {
  return {
    id: t.threadId || t.id, title: t.title, status: t.status, update: t.updatedAt,
    waiting: !!(t.waitingForInput || t.pendingRequestCount || t.pendingRuntimeRequest),
    instanceId: t.providerInstanceId || t.modelSelection?.instanceId,
    model: t.modelSelection?.model || t.model,
  };
}

export function messages(items) {
  return items.filter(m => ["user","assistant"].includes(m.role) && !m.workflowScript &&
      !m.notification && !m.delegatedCompletion && m.createdBy !== "system")
    .slice(-30).map(({role, text}) => ({role, text: text || ""}));
}

export function available(t) {
  return t && !t.waiting && !["waiting","preparing","starting"].includes(t.status);
}

export function prompt(goal, team) {
  const mode = team
    ? "请按需为成员创建独立的 T3 顶层对话。按 team 模式登记，实质制作与独立复核交给成员，跟进到验收。"
    : "使用 solo 模式，仅在当前会话完成，不新建其他对话。";
  return "用 $knowrun-project 在当前工作区启动新需求。你是本需求的主控。请先读 .agents/skills/knowrun-project/SKILL.md。" +
    mode + "拟定简称和验收条件，执行立项后继续推进。禁止使用厂商子 Agent。\n\n我的需求\n" + goal;
}

export function followUp(entry, recipient, text) {
  if (entry.mode === "solo" || !(entry.mode === "team" || entry.members.length > 1) ||
      recipient !== entry.members[0].threadId) return text;
  return "【主控】按 $knowrun-project 继续。答疑可直答。交付变化先核对工单，优先复用原成员，不代做。尊重停止、只读或单人要求。\n\n" + text;
}
