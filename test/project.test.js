import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { setup } from "../cli/setup.js";
import { execute } from "../harness/knowrun-project/scripts/project.mjs";
import { catalog } from "../harness/knowrun-project/scripts/store.mjs";
import { buildCommand } from "../cli/build.js";
import { fixtureWorkspace, tmpDir, write } from "./helpers.js";

function workspace(t) {
  const root = setup(tmpDir());
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  return root;
}
const name="表格转换";
const start=(pm,mode="team")=>["init",name,"--pm",pm,"--mode",mode,"--goal","转换文件","--accept","保留表头"];
const ticket=(op,id)=>[op,name,"--task",id,"--pm","owner"];
const role=["--role","开发"];

test("setup is additive, portable, and refuses to overwrite edits", t=>{
  const root=workspace(t);
  const skill=path.join(root,".agents","skills","knowrun-project");
  const book=path.join(skill,"SKILL.md");
  const script=path.join(skill,"scripts","project.mjs");
  assert.ok(fs.readFileSync(book,"utf8").includes("name: knowrun-project"));
  execFileSync(process.execPath,[script,...start("owner")],{cwd:root});
  setup(root);
  assert.equal(catalog(root).length,1);
  fs.appendFileSync(book,"\nlocal edits");
  assert.throws(()=>setup(root),/differs/);
  assert.match(fs.readFileSync(book,"utf8"),/local edits/);
});

test("a new delivery needs a real member, run, output, report and review", t=>{
  const root=workspace(t),run=args=>execute(args,root);
  const dir=path.join(root,"项目",name);
  run(start("owner"));
  assert.throws(()=>run(["audit",name]),/核心/);
  assert.throws(()=>run(start("other")),/already/);
  for (const n of [1,2]) {
    const task="T-00"+n, file="产物/output-"+n+".txt";
    write(path.join(dir,"任务",task+".md"),"# 检查表格 "+n);
    assert.match(run(["brief",name,task]),/检查表格/);
    const newPlan=[...ticket("plan",task),...role,"--output",file];
    run(newPlan);run(newPlan);
    const bind=[...ticket("bind",task),...role,"--thread","worker","--run","run-"+n];
    const state=(status,...rest)=>run([...ticket("status",task),"--status",status,...rest]);
    assert.throws(()=>state("执行中"),/receipt/);
    assert.throws(()=>run([...ticket("bind",task),...role,"--thread","owner","--run","self"]));
    if(n===2)assert.throws(()=>run([...bind.slice(0,-1),"run-1"]),/already/);
    run(bind);run(bind);
    assert.throws(()=>state("待验收"),/report/);
    write(path.join(dir,"结果",task+".md"),"checked");
    assert.throws(()=>state("待验收"),/output/);
    write(path.join(dir,file),"value");
    assert.throws(()=>state("已验收","--note","checked"),/Review/);
    state("待验收");
    assert.throws(()=>state("已验收"),/evidence/);
    state("已验收","--note","checked");
    assert.throws(()=>state("执行中"),/new ticket/);
    fs.appendFileSync(path.join(dir,"项目书.md"),"\n[deliverable]("+file+")");
    run(["audit",name]);
  }
  const data=catalog(root)[0];
  assert.equal(data.members.length,2);
  assert.deepEqual(data.tasks.map(t=>t.runId),["run-1","run-2"]);
  fs.appendFileSync(path.join(dir,"项目书.md"),"\n[unclaimed](产物/missing.txt)");
  assert.throws(()=>run(["audit",name]),/未关联/);
});

test("separate workspaces and solo projects stay separate",t=>{
  const a=workspace(t),b=workspace(t);
  execute(start("owner","solo"),a);
  execute(start("other"),b);
  assert.throws(()=>execute([...ticket("plan","T-001"),...role],a),/Solo/);
  assert.equal(catalog(a)[0].members[0].threadId,"owner");
  assert.equal(catalog(b)[0].members[0].threadId,"other");
  assert.throws(()=>execute(["init","../outside",...start("owner").slice(2)],b));
});

test("reject linked directories and unsafe outputs",t=>{
  const a=workspace(t),b=workspace(t);
  execute(start("owner"),a);
  const dir=path.join(a,"项目",name);
  write(path.join(dir,"任务/T-001.md"),"# Export");
  fs.symlinkSync(b,path.join(dir,"产物/link"),process.platform==="win32"?"junction":"dir");
  for(const file of ["产物/link/out.txt","产物/../x","/etc/file","产物/./file"]){
    assert.throws(()=>execute([...ticket("plan","T-001"),...role,"--output",file],a));
  }
  assert.deepEqual(catalog(a)[0].tasks,[]);
});

test("a rewritten skill reference retains its heading once",async t=>{
  const root=fixtureWorkspace();
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  write(path.join(root,"skills/alarm/SKILL.md"),"Read [notes](../../knowledge/conditions.md#steps).");
  await buildCommand(["alarm"],root);
  assert.equal(fs.readFileSync(path.join(root,"dist/alarm/SKILL.md"),"utf8"),"Read [notes](references/conditions.md#steps).");
});
