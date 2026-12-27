import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import fs from "node:fs";
import { tmpDir } from "./helpers.js";
import { setup } from "../cli/setup.js";
import { execute } from "../harness/knowrun-project/scripts/project.mjs";
import { requestHandler } from "../studio/server.mjs";
import { adapter } from "../studio/t3.mjs";
import { followUp, independent, prompt } from "../studio/public/common.js";

test("team routing follows role and scope",()=>{
  const entry={mode:"team",members:[{threadId:"owner"},{threadId:"builder"}]};
  const original="Please change the output format.";
  assert.ok(followUp(entry,"owner",original).endsWith(original));
  assert.notEqual(followUp(entry,"owner",original),original);
  assert.equal(followUp(entry,"builder",original),original);
  assert.equal(followUp({...entry,mode:"solo"},"owner",original),original);
  assert.ok(prompt(original,true).includes("$knowrun-project"));
  assert.ok(prompt(original,false).includes("solo"));
  for(const patch of [{readOnly:true},{parentThreadId:"test"},{archived:true},{lineage:{relationshipToParent:"fork"}},{workflowRun:{}}])
    assert.equal(independent({id:"a",...patch}),false);
});

test("CLI receives the exact message via stdin and blocks ineligible targets",async()=>{
  const sent=[];
  const a=adapter("workspace",async(root,args,input)=>{
    if(args[0]==="list")return [{threadId:"a"},{threadId:"b",waitingForInput:true},{threadId:"c",readOnly:true}];
    sent.push({args,input});
    return {threadId:"a",delivery:"started"};
  });
  await assert.rejects(a.send("b","hello"));
  await assert.rejects(a.send("c","hello"));
  await assert.rejects(a.create("hello",{model:"bad model",instanceId:"test"}));
  const value="多行文本\n保持原样 & %";
  await a.send("a",value);
  await a.create(value,{model:"example/model",instanceId:"test"});
  assert.equal(sent.length,2);
  for(const row of sent){
    assert.equal(row.input,value);
    assert.ok(!row.args.includes(value));
    assert.ok(row.args.includes("-"));
  }
});

test("Studio scopes API requests to configured roots, known recipients and the local session",async t=>{
  const root=setup(tmpDir());
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  execute(["init","示例","--pm","owner","--mode","solo","--goal","plan","--accept","review"],root);
  let sent=0;
  const handler=requestHandler([root],"session",()=>({
    list:async()=>[],send:async(id)=>{sent++;return {id}},
  }));
  const headers={host:"127.0.0.1:1234",origin:"http://127.0.0.1:1234","x-knowrun":"session"};
  async function invoke(input,extra={}){
    const req=Object.assign(Readable.from([JSON.stringify(input)]),{socket:{localPort:1234},headers:{...headers,...extra},method:"POST",url:"/api"});
    let code;
    await handler(req,{writeHead(status){code=status},end(){}});
    return code;
  }
  const msg={space:"0",method:"send",name:"示例",thread:"owner",text:"ok"};
  assert.equal(await invoke(msg,{origin:"null"}),403);
  assert.equal(await invoke(msg,{"x-knowrun":"other"}),403);
  assert.equal(await invoke(msg,{host:"example.invalid"}),403);
  assert.equal(await invoke({...msg,space:"1"}),400);
  assert.equal(await invoke({...msg,thread:"different"}),400);
  assert.equal(await invoke(msg),200);
  assert.equal(sent,1);
});
