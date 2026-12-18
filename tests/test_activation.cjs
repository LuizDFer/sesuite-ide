const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const script=fs.readFileSync(require.resolve("../extension/activation.js"),"utf8");
function setup(frames){
 let callback,calls=[],titles=[];
 const chrome={action:{onClicked:{addListener:f=>callback=f},setTitle:async x=>titles.push(x.title)},storage:{local:{get:async()=>({settings:{}})}},scripting:{executeScript:async x=>{calls.push(x);return calls.length===1?frames:[{result:null}];}}};
 vm.runInNewContext(script,{chrome,Set,Error,String});
 return {click:()=>callback({id:10}),calls,titles};
}
test("manifest uses only user-initiated activeTab, local preferences, no hosts",()=>{
 const m=JSON.parse(fs.readFileSync(require.resolve("../extension/manifest.json"),"utf8"));
 assert.deepEqual(m.permissions,["activeTab","scripting","storage"]);
 assert.equal(m.host_permissions,undefined);assert.equal(m.optional_host_permissions,undefined);assert.equal(m.content_scripts,undefined);
});
test("unknown and ambiguous editors are not injected",async()=>{
 for(const frames of [[],[{frameId:1,result:{rev:"r"}},{frameId:2,result:{rev:"r"}}]]){
  const p=setup(frames);await p.click();assert.equal(p.calls.length,1);assert.match(p.titles[0],/não identificada/);
 }
});
test("a single known frame gets only packaged scripts",async()=>{
 const p=setup([{frameId:4,result:{rev:"r"}}]);await p.click();assert.equal(p.calls.length,4);
 assert.equal(p.calls[1].world,"MAIN");assert.equal(p.calls[2].target.frameIds[0],4);
 assert.match(p.calls[2].files.join(","),/codemirror.js/);
});
test("click with mounted editor requests return instead of reinjection",async()=>{
 const p=setup([{frameId:9,result:{mounted:true}}]);await p.click();assert.equal(p.calls.length,2);assert.equal(p.calls[1].target.frameIds[0],9);assert.equal(p.calls[1].files,undefined);
});
test("already loaded BPM schema is correlated locally by exact form revision",async()=>{
  const p=setup([{frameId:4,result:{rev:"r"}}]);await p.click();
  const capture=p.calls[1].func;
  const f={location:{origin:"https://example.test",href:"https://example.test/form?oidrevisionform=r"},document:{querySelector:()=>null},frames:[],cafeItems:[{cafeClass:"cafeItem",oid:"g",idstruct:"fd",fgtype:"7"}],
    processData:{pmactivity:{idactivity:"P1",nmactivity:"Processo"}},itemList:{a:{fgtype:"1",cdactivity:"10",idactivity:"A1",nmactivity:"Atividade"}},
    activityList:{10:{idactivity:"A1",nmactivity:"Atividade",secret:"never serialized"}},formAssocList:{x:[{oidrevisionform:"r"}]}};
  f.parent=f;f.top=f;f.opener=null;
  const result=vm.runInNewContext("("+capture.toString()+")('r')",{window:f,location:f.location,URL});
  assert.equal(result.designer.length,1);assert.equal(result.processes.length,1);
  assert.equal(result.processes[0].activityList["10"].idactivity,"A1");
  assert.equal(result.processes[0].activityList["10"].secret,undefined);
  f.formAssocList.x[0].oidrevisionform="other";
  const wrong=vm.runInNewContext("("+capture.toString()+")('r')",{window:f,location:f.location,URL});
  assert.equal(wrong.processes.length,0);
});
