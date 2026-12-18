const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const script=fs.readFileSync(require.resolve("../extension/activation.js"),"utf8");
function setup(frames,{confirm=true,failAllFrames=false,failCatalogue=false,autoOrigin=""}={}){
 let callback,message,calls=[],titles=[],badges=[];
 const chrome={runtime:{id:"test-extension",onMessage:{addListener:f=>message=f}},action:{onClicked:{addListener:f=>callback=f},setTitle:async x=>titles.push(x.title),setBadgeText:async x=>badges.push(x.text),setBadgeBackgroundColor:async()=>{}},storage:{local:{get:async()=>({settings:{},autoOrigin})}},scripting:{executeScript:async x=>{
   calls.push(x);
   if(x.target.allFrames&&failAllFrames)throw Error("Cannot access an iframe");
   if(x.func?.name==="probe")return frames;
   if(x.world==="MAIN"&&failCatalogue)throw Error("Catalogue unavailable");
   return [{result:x.func?.toString().includes("window.confirm")?confirm:true}];
 }}};
 const ctx=vm.createContext({chrome,Set,Error,String,console,URL});
 vm.runInContext(script,ctx);
 return {click:()=>callback({id:10}),auto:(address,frameId=0,id="test-extension")=>new Promise(resolve=>{
   if(!message({type:"seide:auto"},{url:address,frameId,id,tab:{id:10}},resolve))resolve();
 }),calls,titles,badges,probe:vm.runInContext("probe.toString()",ctx)};
}
function fixture(url,inputs=[],parent=null){
 const doc={querySelector:()=>null,querySelectorAll:()=>inputs,activeElement:null};
 const f={location:{href:url,origin:"https://example.test"},document:doc,frames:[],getComputedStyle:el=>({visibility:el.visibility||"visible"})};
 doc.defaultView=f;f.parent=parent||f;f.top=parent?.top||f;f.opener=null;
 for(const el of inputs)Object.assign(el,{ownerDocument:doc,getClientRects:()=>el.hidden?[]:[1],closest:()=>null});
 if(parent){
  f.frameElement={ownerDocument:parent.document,getClientRects:()=>[1]};
  parent.frames.push(f);
 }
 return f;
}
const url="https://example.test/se/generic/gn_editor/1.0/editor.php?classname=formeditor&oidrevisionform=r";
function detect(f,children=false,automatic=false){
 const p=setup([]);
 const ctx=vm.createContext({window:f,URL});
 const result=vm.runInContext("("+p.probe+")("+children+","+automatic+")",ctx);
 return {result,source:ctx.__seideSource};
}
test("site access is optional, with no mandatory hosts or static scripts",()=>{
 const m=JSON.parse(fs.readFileSync(require.resolve("../extension/manifest.json"),"utf8"));
 assert.deepEqual(m.permissions,["activeTab","scripting","storage"]);
 assert.equal(m.host_permissions,undefined);assert.deepEqual(m.optional_host_permissions,["https://*/*","http://*/*"]);assert.equal(m.content_scripts,undefined);
 assert.ok(m.commands._execute_action);
});
test("known editor accepts original named field with other textareas",()=>{
 const el={id:"txformula"},f=fixture(url,[{},el]);
 assert.equal(detect(f).source,el);
});
test("preEditor_tx is recognized by exact ID or name among multiple visible fields",()=>{
 for(const el of [{id:"preEditor_tx"},{name:"preEditor_tx"},{id:"PREEDITOR_TX"}]){
  const f=fixture(url,[{}, {id:"txformula",hidden:true},el]);
  const d=detect(f);assert.equal(d.result.kind,"named");assert.equal(d.source,el);
  assert.equal(require("../extension/bridge.js").findSource(f.document),el);
 }
});
test("preEditor_tx near-match is not interpreted as an exact editor name",()=>{
 const f=fixture(url,[{}, {id:"preEditor_tx_extra"}]);
 assert.equal(detect(f).source,undefined);
 assert.equal(require("../extension/bridge.js").findSource(f.document),null);
});
test("known editor accepts single visible unnamed textarea, including empty rules",()=>{
 const el={id:"different",value:""},f=fixture(url,[{hidden:true},{readOnly:true},el]);
 const d=detect(f);assert.equal(d.result.kind,"unique");assert.equal(d.source,el);assert.equal(d.result.rev,"r");
});
test("recognized editor version variant and absent revision do not block editing",()=>{
 const el={id:"newName"},f=fixture("https://example.test/se/generic/gn_editor/2.0/editor.php?ClassName=FORMEDITOR",[el]);
 assert.equal(detect(f).result.kind,"unique");assert.equal(detect(f).result.rev,"");
});
test("multiple ambiguous textareas are never selected without focus",()=>{
 const f=fixture(url,[{},{}]);
 assert.equal(detect(f).source,undefined);
 f.document.activeElement=f.document.querySelectorAll()[1];
 assert.equal(detect(f).result.kind,"manual");assert.equal(detect(f).source,f.document.activeElement);
});
test("unknown page requires explicit focus, no automatic takeover",()=>{
 const el={id:"formula"},f=fixture("https://example.test/other",[el]);
 assert.equal(detect(f).source,undefined);
 f.document.activeElement=el;assert.equal(detect(f).result.kind,"manual");
});
test("editor in nested same-origin frame inherits context",()=>{
 const top=fixture(url),el={id:"unknown"},child=fixture("about:blank",[el],top);
 assert.equal(detect(child).source,el);assert.equal(detect(top,true).source,el);
});
test("unrelated inaccessible iframe is skipped in recursive fallback",()=>{
 const top=fixture(url),el={id:"unknown"},child=fixture("about:blank",[el],top);
 top.frames.unshift({get document(){throw Error("cross-origin")}});
 assert.equal(detect(top,true).source,el);
});
test("automatic opening requires exact known address, stored origin, top frame and one named editor",async()=>{
 const good=[{frameId:4,result:{kind:"named",rev:"r"}}];
 const origin="https://example.test";
 for(const [address,frame,id,allowed] of [
   [url,0,"test-extension",true],
   [url.replace("formeditor","other"),0,"test-extension",false],
   [origin+"/other",0,"test-extension",false],
   [url.replace("example.test","else.test"),0,"test-extension",false],
   [url,1,"test-extension",false],[url,0,"untrusted",false]
 ]){
  const p=setup(good,{autoOrigin:origin});await p.auto(address,frame,id);
  assert.equal(p.calls.some(x=>x.files),allowed);
 }
 const off=setup(good);await off.auto(url);assert.equal(off.calls.length,0);
 for(const frames of [[{frameId:0,result:{kind:"manual"}}],[{frameId:0,result:{kind:"unique"}}],[{frameId:0,result:{mounted:true}}],[...good,{frameId:1,result:{kind:"named"}}],[...good,{frameId:1,result:{ambiguous:true}}]]){
  const p=setup(frames,{autoOrigin:origin});await p.auto(url);
  assert.equal(p.calls.length,1);assert.ok(!p.calls.some(x=>x.files));
 }
 const fail=setup(good,{autoOrigin:origin,failAllFrames:true});await fail.auto(url);assert.equal(fail.calls.length,1);
});
test("automatic probe refuses unnamed or duplicate named textareas",()=>{
 const el={id:"preEditor_tx"};
 assert.equal(detect(fixture(url,[el]),false,true).source,el);
 assert.equal(detect(fixture(url,[{id:"other"}]),false,true).source,undefined);
 const ambiguous=detect(fixture(url,[{id:"preEditor_tx"},{id:"txformula"}]),false,true);
 assert.equal(ambiguous.source,undefined);assert.equal(ambiguous.result.ambiguous,true);
});
test("unknown and ambiguous frames are not injected",async()=>{
 for(const frames of [[],[{frameId:1,result:{kind:"unique",rev:"r"}},{frameId:2,result:{kind:"unique",rev:"r"}}]]){
  const p=setup(frames);await p.click();assert.equal(p.calls.length,1);assert.ok(["FOCO","AMB"].includes(p.badges.at(-1)));
 }
});
test("single known frame gets only packaged scripts",async()=>{
 const p=setup([{frameId:4,result:{kind:"named",rev:"r"}}]);await p.click();assert.equal(p.calls.length,4);
 assert.equal(p.calls[1].world,"MAIN");assert.equal(p.calls[2].target.frameIds[0],4);
 assert.match(p.calls[2].files.join(","),/codemirror.js/);assert.equal(p.badges.at(-1),"IDE");
});
test("no revision or failed catalogue permits text-only activation",async()=>{
 for(const [rev,failCatalogue] of [["",false],["r",true]]){
  const p=setup([{frameId:1,result:{kind:"unique",rev}}],{failCatalogue});await p.click();
  assert.equal(p.badges.at(-1),"IDE"); assert.equal(p.calls.filter(x=>x.world==="MAIN").length,rev?1:0);
 }
});
test("fallback on allFrames failure uses top frame and no extra permissions",async()=>{
 const p=setup([{frameId:0,result:{kind:"unique",rev:""}}],{failAllFrames:true});await p.click();assert.equal(p.calls[1].args[0],true);assert.equal(p.badges.at(-1),"IDE");
});
test("manual targeting can be declined; confirmed opens text-only",async()=>{
 for(const confirm of [false,true]){
  const p=setup([{frameId:4,result:{kind:"manual",rev:""}}],{confirm});await p.click();
  assert.equal(p.calls.some(x=>x.files),confirm);assert.equal(p.badges.at(-1),confirm?"IDE":"OFF");
 }
});
test("focused frame can disambiguate only after manual confirmation",async()=>{
 const p=setup([{frameId:1,result:{kind:"unique",rev:"r"}},{frameId:2,result:{kind:"unique",rev:"r",focused:true}}]);
 await p.click();assert.equal(p.calls[1].target.frameIds[0],2);assert.ok(p.calls[1].func.toString().includes("window.confirm"));assert.equal(p.calls.some(x=>x.world==="MAIN"),false);
});
test("mounted editor returns without reinjection",async()=>{
 const p=setup([{frameId:9,result:{mounted:true}}]);await p.click();assert.equal(p.calls.length,2);assert.equal(p.calls[1].target.frameIds[0],9);assert.equal(p.calls[1].files,undefined);
});
test("already loaded BPM schema is correlated locally by exact form revision",async()=>{
 const p=setup([{frameId:4,result:{kind:"named",rev:"r"}}]);await p.click();
 const capture=p.calls[1].func;
 const f={location:{origin:"https://example.test",href:"https://example.test/form?oidrevisionform=r"},document:{querySelector:()=>null},frames:[],cafeItems:[{cafeClass:"cafeItem",oid:"g",idstruct:"fd",fgtype:"7"}],processData:{pmactivity:{idactivity:"P1",nmactivity:"Processo"}},itemList:{a:{fgtype:"1",cdactivity:"10",idactivity:"A1",nmactivity:"Atividade"}},activityList:{10:{idactivity:"A1",nmactivity:"Atividade",secret:"never serialized"}},formAssocList:{x:[{oidrevisionform:"r"}]}};
 f.parent=f;f.top=f;f.opener=null;
 const result=vm.runInNewContext("("+capture.toString()+")('r')",{window:f,location:f.location,URL});
 assert.equal(result.designer.length,1);assert.equal(result.processes.length,1);assert.equal(result.processes[0].activityList["10"].idactivity,"A1");assert.equal(result.processes[0].activityList["10"].secret,undefined);
 f.formAssocList.x[0].oidrevisionform="other";
 const wrong=vm.runInNewContext("("+capture.toString()+")('r')",{window:f,location:f.location,URL});assert.equal(wrong.processes.length,0);
});
