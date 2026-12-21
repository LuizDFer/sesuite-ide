// Captura única de metadados (service worker), com Chrome fictício.
const {test}=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const SECatalog=require("../extension/catalog.js"),{designer}=require("./fixture.json");
const zip=fs.readFileSync(require.resolve("./fixture.seform")).toString("base64");
const REV="rev_teste_001",ORIGIN="https://intranet.example";
function harness({granted=true,bad=false,noEntity=false}={}){
  const records={},modes=[],page={designer};let now=1000000,authorized=granted;
  const env={SECatalog,importScripts(){},console:{warn(){}},URL,Date:{now:()=>now},Uint8Array,atob,Map,Number,chrome:{
    permissions:{contains:async()=>authorized},
    storage:{session:{
      get:async key=>key===null?structuredClone(records):{[key]:structuredClone(records[key])},
      set:async entries=>Object.assign(records,structuredClone(entries)),
      remove:async keys=>keys.forEach(key=>delete records[key])
    }},
    scripting:{executeScript:async o=>{
      modes.push(o.args[2]);
      const local=noEntity||!o.args[2];
      return [{result:{designer:page.designer,entity:local?"":bad?"outra_entidade":"ent_teste_001",encoded:local?"":zip,error:local?"OID ausente":""}}];
    }}
  }};
  vm.createContext(env);vm.runInContext(fs.readFileSync(require.resolve("../extension/capture.js"),"utf8"),env);
  const capture=(rev=REV,manual=false,tab=1)=>vm.runInContext("capture",env)(tab,2,ORIGIN,rev,manual);
  return {env,records,modes,page,capture,advance:ms=>now+=ms,revoke:()=>{authorized=false;}};
}
test("sem autorização do domínio: somente metadados locais, sem rede",async()=>{
  const h=harness({granted:false});
  const {catalog}=await h.capture();
  assert.deepEqual(h.modes,[false]);assert.equal(catalog.groups.length,2);assert.equal(catalog.fields.length,0);
});
test("domínio autorizado: uma captura por revisão, reutilizada por abas e aberturas simultâneas",async()=>{
  const h=harness();
  const all=await Promise.all([h.capture(),h.capture(),h.capture(REV,false,9)]);
  assert.ok(all.every(r=>r.catalog.fields.length===3));
  // Uma exportação; as aberturas seguintes só releem os metadados da janela (sem rede).
  await h.capture();assert.equal(h.modes.filter(Boolean).length,1);assert.ok(h.modes.slice(1).every(m=>m===false));
});
test("layout alterado na mesma revisão aparece com o cache válido, sem nova requisição",async()=>{
  const h=harness(),S=require("../extension/snippets.js");
  const layout=structuredClone(designer);h.page.designer=layout;
  const by=Object.fromEntries(layout.items.map(x=>[x.oid,x]));
  by.f1.links={"#el":"g1"};by.f2.links={"#el":"g2"};by.f3.links={"#el":"g2"};
  let {catalog}=await h.capture();
  assert.deepEqual(catalog.groupFields.find(f=>f.column==="parecer").parents,["fdCadastro"]);
  // Durante o desenvolvimento: parecer sai do layout e valor passa para fdCadastro (ainda não salvo).
  layout.items=layout.items.filter(x=>x.oid!=="f1");by.f2.links={"#el":"g1"};
  ({catalog}=await h.capture());
  assert.deepEqual(h.modes,[true,false]);
  assert.equal(catalog.fields.find(f=>f.column==="parecer").placed,false);
  assert.deepEqual(catalog.groupFields.find(f=>f.column==="valor").parents,["fdCadastro"]);
  const code=S.generate(catalog,"show fdCadastro");
  assert.match(code,/'valor'/);assert.doesNotMatch(code,/'parecer'/);
  // Janela do designer fechada (fonte incompleta): ausência não vira remoção.
  h.page.designer=null;({catalog}=await h.capture());
  assert.notEqual(catalog.fields.find(f=>f.column==="parecer").placed,false);
});
test("atualização manual respeita um minuto; cache expira em vinte, sem temporizador",async()=>{
  const h=harness();await h.capture();await h.capture(REV,true);assert.equal(h.modes.length,1);
  h.advance(60001);await h.capture(REV,true);assert.equal(h.modes.length,2);
  h.advance(1200001);assert.equal(h.modes.length,2);await h.capture();assert.equal(h.modes.length,3);
});
test("outra revisão no mesmo minuto usa só a fonte local",async()=>{
  const h=harness();await h.capture();
  await assert.rejects(h.capture("rev_outra",true));
  assert.deepEqual(h.modes,[true,false]);
  await assert.rejects(h.capture("rev_outra",true),/minuto/);
});
test("permissão revogada durante a captura não deixa catálogo",async()=>{
  const h=harness(),run=h.env.chrome.scripting.executeScript;
  h.env.chrome.scripting.executeScript=async o=>{const r=await run(o);h.revoke();return r;};
  await assert.rejects(h.capture(),/revogada/);
  assert.ok(Object.values(h.records).every(r=>!r.catalog));
});
test("export divergente e ausência de OID não inventam colunas",async()=>{
  for(const params of [{bad:true},{noEntity:true}]){
    const {catalog}=await harness(params).capture();
    assert.equal(catalog.fields.length,0);assert.equal(catalog.groups.length,2);
  }
});
test("captura real: uma exportação quando a entidade já é conhecida",async()=>{
  const {env}=harness();
  const requests=[];
  const origin="https://intranet.example";
  const location=new URL(origin+"/se/generic/gn_editor/1.0/editor_frame.php?classname=formeditor&oidrevisionform=rev_teste_001&oidentity=ent_teste_001");
  const document={querySelector:()=>null,querySelectorAll:()=>[]};
  const window={location,document,frames:[],opener:null};
  window.parent=window.top=window;
  Object.assign(env,{location,document,window,URLSearchParams,AbortSignal,btoa,fetch:async (url,init)=>{
    requests.push({url:String(url),method:init.method,body:init.body});
    return new Response(Buffer.from(zip,"base64"));
  }});
  const r=await vm.runInContext('acquire("rev_teste_001","https://intranet.example")',env);
  assert.equal(requests.length,1);
  assert.equal(requests[0].method,"POST");
  assert.equal(r.encoded,zip);
});
test("captura real: descoberta uma vez, sem retry se falhar",async()=>{
  const {env}=harness();
  const requests=[];
  const location=new URL("https://intranet.example/se/generic/gn_editor/1.0/editor_frame.php?classname=formeditor&oidrevisionform=rev_teste_001");
  const document={querySelector:()=>null,querySelectorAll:()=>[]};
  const window={location,document,frames:[],opener:null};
  window.parent=window.top=window;
  Object.assign(env,{location,document,window,URLSearchParams,AbortSignal,btoa,fetch:async (url)=>{
    requests.push(String(url));return new Response("",{status:503});
  }});
  const r=await vm.runInContext('acquire("rev_teste_001","https://intranet.example")',env);
  assert.equal(requests.length,1);
  assert.match(requests[0],/form_main_frame/);
  assert.match(r.error,/503/);
  assert.equal(r.encoded,"");
});

test("loaded SEFORM schema is projected locally, no exports or discovery requests",async()=>{
  const {env}=harness(),requests=[];
  const origin="https://intranet.example",revision="rev_teste_001";
  const location=new URL(origin+"/se/generic/gn_editor/2.0/editor_frame.php?classname=formeditor&oidrevisionform="+revision);
  const document={querySelector:()=>null,querySelectorAll:()=>[]};
  const form=structuredClone(require("./fixture.json").export.form);
  Object.assign(form.itemList.g1,{vlposx:"0",vlposy:"0",vlwidth:"300",vlheight:"200"});
  Object.assign(form.itemList.f1,{vlposx:"10",vlposy:"20",vlwidth:"100",vlheight:"20",fgrequired:"1",unrelated:"never captured"});
  const window={location,document,frames:[],opener:null,data:{form}};
  window.parent=window.top=window;
  Object.assign(env,{location,document,window,URLSearchParams,AbortSignal,btoa,fetch:async(...args)=>{requests.push(args);throw Error("unexpected request");}});
  const data=await vm.runInContext('acquire("rev_teste_001","https://intranet.example")',env);
  assert.equal(requests.length,0);assert.equal(data.form.form.itemList.f1.fgrequired,"1");
  assert.equal(data.form.form.itemList.f1.unrelated,undefined);assert.equal(data.encoded,"");
  env.payload=data;
  const {catalog:cat}=await vm.runInContext('normalize(payload,"rev_teste_001")',env);
  assert.equal(cat.fields.find(f=>f.column==="parecer")?.required,true);
});
test("capture preserves geometric and required flags from designer, including booleans",async()=>{
  const {env}=harness(),requests=[];
  const origin="https://intranet.example",location=new URL(origin+"/se/generic/gn_editor/1.0/editor_frame.php?classname=formeditor&oidrevisionform=rev_teste_001&oidentity=ent_teste_001");
  const document={querySelector:()=>null,querySelectorAll:()=>[]};
  const items=structuredClone(designer.items);
  Object.assign(items[0],{cafeX:0,cafeY:0,cafeWidth:300,cafeHeight:200});
  Object.assign(items[2],{cafeX:10,cafeY:10,cafeWidth:100,cafeHeight:20,cafeRequired:true});
  const window={location,document,frames:[],opener:null,cafeItems:items};window.parent=window.top=window;
  Object.assign(env,{location,document,window,URLSearchParams,AbortSignal,btoa,fetch:async(...args)=>{requests.push(args);return new Response(Buffer.from(zip,"base64"));}});
  const data=await vm.runInContext('acquire("rev_teste_001","https://intranet.example")',env);
  assert.equal(requests.length,1);assert.equal(data.designer.items[2].cafeRequired,true);
  env.payload=data;
  const {catalog:c}=await vm.runInContext('normalize(payload,"rev_teste_001")',env);
  assert.ok(c.groupFields.find(f=>f.column==="parecer")?.parents.includes("fdCadastro"));
});

test("modo local nunca executa descoberta ou exportação",async()=>{
  const {env}=harness(),requests=[];
  const origin="https://intranet.example",location=new URL(origin+"/se/generic/gn_editor/1.0/editor_frame.php?classname=formeditor&oidrevisionform=rev_teste_001&oidentity=ent_teste_001");
  const document={querySelector:()=>null,querySelectorAll:()=>[]};
  const window={location,document,frames:[],opener:null,cafeItems:designer.items};window.parent=window.top=window;
  Object.assign(env,{location,document,window,URLSearchParams,AbortSignal,btoa,fetch:async(...args)=>{requests.push(args);throw Error("unexpected request");}});
  const data=await vm.runInContext('acquire("rev_teste_001","https://intranet.example",false)',env);
  assert.equal(requests.length,0);assert.ok(data.designer);assert.equal(data.encoded,"");
});

