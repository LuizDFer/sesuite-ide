const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const script=fs.readFileSync(require.resolve("../extension/activation.js"),"utf8");
function setup(frames,{confirm=true,failAllFrames=false,failCatalogue=false,autoOrigin="",opened,registered=[],granted=true,autoPaths}={}){
 let callback,message,removed,added,changed,closed,calls=[],titles=[],badges=[],captures=[],session={},updates=[],local={settings:{},autoOrigin,autoPaths},access={granted};
 const chrome={runtime:{id:"test-extension",getURL:x=>"chrome-extension://test-extension/"+x,onMessage:{addListener:f=>message=f}},action:{onClicked:{addListener:f=>callback=f},setTitle:async x=>titles.push(x.title),setBadgeText:async x=>badges.push(x.text),setBadgeBackgroundColor:async()=>{}},storage:{onChanged:{addListener:f=>changed=f},local:{get:async()=>({...local})},session:{get:async k=>k===null?{...session}:k in session?{[k]:session[k]}:{},remove:async k=>{for(const x of [].concat(k))delete session[x];},set:async x=>Object.assign(session,x),clear:async()=>{for(const k in session)delete session[k];}}},tabs:{onRemoved:{addListener:f=>closed=f}},permissions:{contains:async()=>access.granted,onAdded:{addListener:f=>added=f},onRemoved:{addListener:f=>removed=f}},scripting:{getRegisteredContentScripts:async({ids})=>registered.filter(x=>ids.includes(x.id)),
  registerContentScripts:async x=>{updates.push(["register",...x]);registered.push(...x);},unregisterContentScripts:async({ids})=>{updates.push(["unregister",...ids]);registered.splice(0,registered.length,...registered.filter(x=>!ids.includes(x.id)));},
  updateContentScripts:async x=>{updates.push(["update",...x]);for(const u of x)Object.assign(registered.find(r=>r.id===u.id),u);},executeScript:async x=>{
   calls.push(x);
   if(x.target.allFrames&&failAllFrames)throw Error("Cannot access an iframe");
   if(x.func?.name==="probe")return frames;
   if(x.func?.name==="open")return [{result:opened||{ok:true,diagnostic:{fonte:"textarea"}}}];
   if(x.func?.toString()==="()=>location.origin")return [{result:"https://example.test"}];
   return [{result:x.func?.toString().includes("window.confirm")?confirm:true}];
 }}};
 const ctx=vm.createContext({chrome,Set,Error,String,console:{warn(){}},URL,importScripts(){},originBudget:new Map(),capture:async(...args)=>{captures.push(args);if(failCatalogue)throw Error("Catalogue unavailable");return {catalog:{groups:[],fields:[]}};}});
 vm.runInContext(script,ctx);
 return {click:()=>callback({id:10}),auto:(address,frameId=0,id="test-extension",origin)=>new Promise(resolve=>{
   if(!message({type:"seide:auto"},{url:address,origin:origin??new URL(address).origin,frameId,id,tab:{id:10}},resolve))resolve();
 }),local,access,registered,added:()=>added(),changed:x=>changed(x,"local"),sync:(url="chrome-extension://test-extension/options.html")=>new Promise(resolve=>{if(!message({type:"seide:sync"},{id:"test-extension",url,tab:{id:3}},resolve))resolve("recusado");}),calls,titles,badges,captures,session,message:(data,sender)=>message(data,sender,()=>{}),ask:(data,sender,respond)=>message(data,sender,respond),removed:()=>removed(),closeTab:id=>closed(id),updates,probe:vm.runInContext("probe.toString()",ctx)};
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
test("automatic opening requires the authorized host, this extension and one named editor; the window decides the evidence",async()=>{
 const good=[{frameId:4,result:{kind:"named",rev:"r"}}];
 const origin="https://example.test";
 for(const [address,frame,id,allowed,from] of [
   [url,0,"test-extension",true],
   // Popup, nova guia ou outro caminho: a evidência é a estrutura conferida pela busca na própria janela.
   [url.replace("formeditor","other"),0,"test-extension",true],
   [origin+"/other",0,"test-extension",true],
   ["about:blank",0,"test-extension",true,origin],
   ["https://example.test:8443/se/x",0,"test-extension",true],
   [url.replace("example.test","else.test"),0,"test-extension",false],
   [url.replace("https:","http:"),0,"test-extension",false],
   ["about:blank",0,"test-extension",false,"null"],
   [url,1,"test-extension",true],[url,0,"untrusted",false]
 ]){
  const p=setup(good,{autoOrigin:origin});await p.auto(address,frame,id,from);
  assert.equal(p.calls.some(x=>x.files),allowed,address);
 }
 const off=setup(good);await off.auto(url);assert.equal(off.calls.length,0);
 for(const frames of [[{frameId:0,result:{kind:"manual"}}],[{frameId:0,result:{kind:"unique"}}],[{frameId:0,result:{mounted:true}}],[...good,{frameId:1,result:{kind:"named"}}],[...good,{frameId:1,result:{ambiguous:true}}]]){
  const p=setup(frames,{autoOrigin:origin});const answer=await p.auto(url);
  assert.ok(!p.calls.some(x=>x.files));
  // Já montada: só tira o fundo. Nada montado: só a busca.
  if(frames[0].result.mounted){assert.equal(answer.open,true);assert.equal(p.calls.length,2);assert.match(p.calls[1].func.toString(),/__seideVeil/);}
  else{assert.equal(answer.open,false);assert.equal(p.calls.length,1);}
 }
});
test("the page is told to give up only when waiting cannot help",async()=>{
 const origin="https://example.test",ask=(p,loaded)=>new Promise(r=>p.ask({type:"seide:auto",loaded},{url,origin,frameId:0,id:"test-extension",tab:{id:10,url}},r));
 // Sem as partes do editor original, com a página carregada: desiste. Antes de carregar: tenta de novo.
 const missing={missing:["botão Salvar"],diagnostic:{}};
 assert.equal((await ask(setup([{frameId:0,result:{kind:"named"}}],{autoOrigin:origin,opened:missing}),true)).final,true);
 assert.equal((await ask(setup([{frameId:0,result:{kind:"named"}}],{autoOrigin:origin,opened:missing}),false)).final,false);
 assert.equal((await ask(setup([{frameId:0,result:{kind:"named"}},{frameId:1,result:{kind:"named"}}],{autoOrigin:origin}),true)).final,true);
 // Editor ainda não apareceu: continua tentando, coberta.
 assert.equal((await ask(setup([],{autoOrigin:origin}),true)).final,false);
 // Sem autorização: desiste na hora.
 assert.equal((await ask(setup([{frameId:0,result:{kind:"named"}}],{autoOrigin:origin,granted:false}),false)).final,true);
 // Aberta: tira o fundo de todos os frames.
 const p=setup([{frameId:0,result:{kind:"named"}}],{autoOrigin:origin});
 assert.equal((await ask(p,true)).open,true);
 assert.ok(p.calls.some(x=>x.target.allFrames&&/__seideVeil/.test(x.func?.toString())));
});
test("an inaccessible iframe does not stop automatic opening; criteria stay the same",async()=>{
 const origin="https://example.test",failAllFrames=true;
 const p=setup([{frameId:3,result:{kind:"named",rev:"r"}}],{autoOrigin:origin,failAllFrames});
 assert.equal((await p.auto(url,3)).open,true);
 assert.deepEqual([...p.calls[1].target.frameIds],[3]);assert.equal(p.calls[1].args[1],true);assert.equal(p.badges.at(-1),"IDE");
 for(const result of [{kind:"unique"},{kind:"manual"},{ambiguous:true},{}]){
  const q=setup([{frameId:3,result}],{autoOrigin:origin,failAllFrames});
  assert.equal((await q.auto(url,3)).open,false);assert.ok(!q.calls.some(x=>x.files));
 }
});
function autoPage(address,answers,{background,textareas=[],readyState="complete",known=false}={}){
 // answers: respostas da extensão em sequência ({open}, {open:false}, {final:true}, null).
 const auto=fs.readFileSync(require.resolve("../extension/auto.js"),"utf8");
 const page={sent:0,waited:0,veiled:[],safety:0,sheets:[],observed:0};
 const document={readyState,getElementsByTagName:()=>page.textareas,get adoptedStyleSheets(){return page.sheets;},set adoptedStyleSheets(v){page.sheets=v;},location:new URL(address)};
 document.defaultView={CSSStyleSheet:class{replaceSync(t){this.css=t;}}};
 page.textareas=textareas;page.document=document;
 const ctx=vm.createContext({URL,location:{href:address,pathname:new URL(address).pathname},document,__seideKnown:known,
  MutationObserver:class{constructor(f){page.mutate=f;}observe(){page.observed++;}disconnect(){page.observed=0;}},
  clearTimeout(){},
  Date:{now:()=>1e12+page.waited},
  setTimeout:(f,ms)=>{if(ms===20000){page.safety=ms;page.expire=f;return 1;}page.waited+=ms;page.onWait?.(ms);f();},
  chrome:{storage:{local:{get:async()=>({settings:{background}}),set:async x=>{page.stored=x;}}},
   runtime:{sendMessage:async()=>{page.veiled.push(page.sheets.map(x=>x.css));const a=answers[page.sent++];return a===undefined?{open:false}:a;}}}});
 ctx.globalThis=ctx;ctx.window=ctx;ctx.parent=ctx;
 page.run=vm.runInContext(auto.slice(auto.indexOf("(async")),ctx);
 return page;
}
const NO={open:false},YES={open:true};
test("late editor: the page asks again a few times and stops when it opens or time runs out",async()=>{
 for(const [address,answers,expected,textareas=[]] of [[url,[NO,NO,YES],3],[url,[],7],["https://example.test/other",[YES],0],
   // Popup ou nova guia com outro endereço: o campo original basta; outro textarea não.
   ["https://example.test/other",[YES],1,[{id:"preEditor_tx"}]],["about:blank",[],7,[{name:"PREEDITOR_TX"}]],
   ["https://example.test/other",[YES],0,[{id:"preEditor_tx_extra"},{name:"formula"}]]]){
  const page=autoPage(address,answers,{textareas});await page.run;
  assert.equal(page.sent,expected,address);assert.ok(page.waited<=15000);
 }
});
test("a page that never finishes loading still opens shortly after the document is ready",async()=>{
 const page=autoPage(url,[YES],{readyState:"interactive"});await page.run;
 assert.equal(page.sent,1,"sent");assert.equal(page.waited,3000);
});
test("the editor field written later in a popup is found by the following attempts",async()=>{
 const page=autoPage("about:blank",[YES]);
 // A aplicação escreve o editor no popup depois das primeiras tentativas.
 page.onWait=ms=>{if(ms===700)page.textareas.push({id:"preEditor_tx"});};
 await page.run;assert.equal(page.sent,1);assert.equal(page.waited,1000);
});
const VEIL=/html::after\{[^}]*position:fixed;inset:0;[^}]*pointer-events:none\}/;
test("the theme background stays between attempts and leaves only when the IDE opens or the page gives up",async()=>{
 // Desde o início (síncrono, antes da cor do tema chegar), em todas as tentativas, até abrir.
 const page=autoPage(url,[NO,NO,YES],{background:"#101010"});
 assert.equal(page.sheets.length,1);assert.match(page.sheets[0].css,VEIL);
 await page.run;
 assert.equal(page.veiled.length,3);assert.ok(page.veiled.every(x=>x.length===1&&/background:#101010/.test(x[0])));
 assert.equal(page.sheets.length,0);assert.equal(page.safety,20000);
 // Extensão sem resposta: sai na hora.
 const silent=autoPage(url,[null]);await silent.run;assert.equal(silent.sent,1);assert.equal(silent.sheets.length,0);
 // Recusa definitiva (página carregada, sem as partes do editor): só vale depois de 8 s carregada,
 // porque o SESuite pode montar ribbon e apresentação depois do load.
 const FINAL={open:false,final:true};
 const quit=autoPage(url,Array(7).fill(FINAL));await quit.run;assert.equal(quit.sent,6);assert.equal(quit.waited,8000);assert.equal(quit.sheets.length,0);
 const late=autoPage(url,[FINAL,FINAL,YES]);await late.run;assert.equal(late.sent,3);assert.equal(JSON.stringify(late.veiled.map(x=>x.length)),"[1,1,1]");
 // Esgotadas as tentativas, o original volta.
 const tired=autoPage(url,[]);await tired.run;assert.equal(tired.sent,7);assert.equal(tired.sheets.length,0);
 const bad=autoPage(url,[YES],{background:"red;}body{display:none"});await bad.run;assert.match(bad.veiled[0][0],/background:#282a36;/);
});
test("the safety limit always gives the page back",async()=>{
 const page=autoPage(url,[NO]);
 assert.equal(page.sheets.length,1);page.expire();assert.equal(page.sheets.length,0);
 await page.run;assert.equal(page.sent,0);
});
test("outside the editor address the field covers the window as it arrives; other pages are never covered",async()=>{
 const other="https://example.test/other";
 const page=autoPage(other,[YES]);assert.equal(page.sheets.length,0);assert.equal(page.observed,1);
 page.textareas.push({id:"preEditor_tx"});page.mutate();assert.equal(page.sheets.length,1);
 await page.run;assert.equal(page.sent,1);assert.equal(page.sheets.length,0);
 await new Promise(r=>setTimeout(r,5));
 // Abriu fora do endereço do editor: o caminho fica lembrado, sem domínio nem parâmetros.
 assert.equal(JSON.stringify(page.stored),'{"autoPaths":["/other"]}');
 const plain=autoPage(other,[YES],{textareas:[{id:"notes"}]});plain.mutate();await plain.run;
 assert.equal(plain.sent,0);assert.equal(plain.veiled.length,0);assert.equal(plain.sheets.length,0);
});
test("a remembered path is covered from the start and given back when the rule is not there",async()=>{
 const rule=autoPage("https://example.test/other",[YES],{known:true,textareas:[{id:"preEditor_tx"}]});
 assert.equal(rule.sheets.length,1);await rule.run;assert.equal(rule.sent,1);assert.equal(rule.sheets.length,0);
 const empty=autoPage("https://example.test/other",[],{known:true});
 assert.equal(empty.sheets.length,1);await empty.run;assert.equal(empty.sent,0);assert.equal(empty.sheets.length,0);
});
const settle=()=>new Promise(r=>setTimeout(r,5));
test("the registration is restored from the local setting whenever the worker starts",async()=>{
 const origin="https://example.test:8443",base={runAt:"document_start",allFrames:true,persistAcrossSessions:true};
 const want={id:"seide-auto",matches:["https://example.test/*"],excludeMatches:[],js:["auto.js"],matchOriginAsFallback:true,...base};
 // Navegador reiniciado ou extensão recarregada: o registro sumiu, a autorização continua.
 const lost=setup([],{autoOrigin:origin});await settle();
 assert.equal(JSON.stringify(lost.updates),JSON.stringify([["register",want]]));
 // Registro de versões anteriores (só o caminho do editor, document_idle): atualizado para o atual.
 const old=setup([],{autoOrigin:origin,registered:[{id:"seide-auto",matches:["https://example.test/*generic/gn_editor/*"],js:["auto.js"],runAt:"document_idle",allFrames:true}]});await settle();
 assert.equal(JSON.stringify(old.updates),JSON.stringify([["update",want]]));
 // Já atual: nada muda.
 const same=setup([],{autoOrigin:origin,registered:[{...want}]});await settle();assert.equal(same.updates.length,0);
 // Sem configuração: nada é registrado.
 const none=setup([]);await settle();assert.equal(none.updates.length,0);
});
test("remembered paths get their own registration, only on the authorized host",async()=>{
 const p=setup([],{autoOrigin:"https://example.test",autoPaths:["/regra/frames.php","/x*y","https://else.test/a",7]});await settle();
 const [auto,known]=p.registered;
 assert.equal(JSON.stringify(auto.excludeMatches),'["https://example.test/regra/frames.php*"]');
 assert.equal(JSON.stringify(known.matches),'["https://example.test/regra/frames.php*"]');
 assert.equal(JSON.stringify(known.js),'["known.js","auto.js"]');assert.equal(known.runAt,"document_start");
 // Novo caminho lembrado pela página: o registro acompanha.
 p.local.autoPaths=["/regra/frames.php","/popup.php"];p.changed({autoPaths:{}});await settle();
 assert.equal(p.registered.find(x=>x.id==="seide-known").matches.length,2);
 // Sem a permissão, nenhum dos dois fica.
 p.access.granted=false;p.removed();await settle();assert.equal(p.registered.length,0);
});
test("revoked access removes the registration; granting again restores it without asking for the domain",async()=>{
 const origin="https://example.test",p=setup([{frameId:0,result:{kind:"named"}}],{autoOrigin:origin});await settle();
 assert.equal(p.registered.length,1);
 p.access.granted=false;p.removed();await settle();
 assert.equal(p.registered.length,0);assert.equal(p.local.autoOrigin,origin);
 await p.auto(url);assert.ok(!p.calls.some(x=>x.files));
 p.access.granted=true;p.added();await settle();assert.equal(p.registered.length,1);
 // Desativado nas opções: sem domínio, o registro sai.
 delete p.local.autoOrigin;assert.equal(JSON.stringify(await p.sync()),'{"active":false}');assert.equal(p.registered.length,0);
});
test("only the options page asks for a new registration",async()=>{
 const p=setup([],{autoOrigin:"https://example.test"});await settle();
 assert.equal(JSON.stringify(await p.sync()),'{"active":true}');
 assert.equal(await p.sync("https://example.test/page"),"recusado");
 assert.equal(await p.sync("chrome-extension://test-extension/editor.js"),"recusado");
});
test("drafts stay in session memory, separated by tab and rule, only for this extension",async()=>{
 const p=setup([]),me=tab=>({id:"test-extension",tab:{id:tab}}),send=(data,from)=>new Promise(r=>{if(!p.ask({type:"seide:draft",...data},from,r))r("recusado");});
 await send({key:"r|1",code:"texto"},me(1));
 const read=async(key,tab)=>(await send({key},me(tab)))?.code;
 assert.equal(await read("r|1",1),"texto");assert.equal(await read("r|1",2),undefined);assert.equal(await read("r|2",1),undefined);
 await send({key:"r|2",code:""},me(1));assert.equal(await read("r|2",1),"");await send({key:"r|2",code:null},me(1));assert.equal(await read("r|2",1),undefined);
 assert.equal(await send({key:"r|1"},{id:"outra",tab:{id:1}}),"recusado");
 await send({key:"r|1",code:null},me(1));assert.deepEqual(p.session,{});
});
test("drafts are removed with the tab, after eight hours and with the site permission",async()=>{
 const p=setup([]),send=(data,tab)=>new Promise(r=>p.ask({type:"seide:draft",...data},{id:"test-extension",tab:{id:tab}},r));
 p.session.catalogo="fica";
 await send({key:"a",code:"1"},1);await send({key:"b",code:""},1);await send({key:"a",code:"2"},11);
 await p.closeTab(1);
 assert.equal(await send({key:"a"},1),null);assert.equal((await send({key:"a"},11)).code,"2");assert.equal(p.session.catalogo,"fica");
 for(const k in p.session)if(k.startsWith("draft|"))p.session[k].at-=9*3600e3;
 assert.equal(await send({key:"a"},11),null);
 await send({key:"c",code:"3"},12);await new Promise(setImmediate);
 assert.deepEqual(Object.keys(p.session).filter(k=>k.startsWith("draft|")).length,1);
 p.removed();assert.deepEqual(p.session,{});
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
 const p=setup([{frameId:4,result:{kind:"named",rev:"r"}}]);await p.click();
 assert.deepEqual([...p.calls[1].files],["page.js"]);assert.equal(p.calls[1].world,"MAIN");assert.equal(p.calls[2].target.frameIds[0],4);assert.equal(p.captures.length,1);
 assert.match(p.calls[2].files.join(","),/codemirror.js/);assert.equal(p.badges.at(-1),"IDE");
});
test("editor opens without revision or catalogue, and says when form data is missing",async()=>{
 for(const [rev,failCatalogue,text] of [["",false,"IDE"],["r",true,"PAR"]]){
  const p=setup([{frameId:1,result:{kind:"unique",rev}}],{failCatalogue});await p.click();
  assert.equal(p.badges.at(-1),text);assert.equal(p.captures.length,rev?1:0);
 }
});
test("unidentified native parts keep the original editor and store only the local diagnostic",async()=>{
 const p=setup([{frameId:1,result:{kind:"named",rev:"r"}}],{opened:{missing:["botão Salvar"],diagnostic:{fonte:"textarea"}}});await p.click();
 assert.equal(p.badges.at(-1),"ORIG");assert.match(p.titles.at(-1),/botão Salvar/);assert.equal(p.captures.length,0);
 assert.equal(p.session.diagnostic.fonte,"textarea");
 p.removed();assert.deepEqual(p.session,{});
 p.message({type:"seide:failed",diagnostic:{fonte:"x"}},{id:"untrusted",tab:{id:1}});assert.deepEqual(p.session,{});
 p.message({type:"seide:failed",diagnostic:{fonte:"x"}},{id:"test-extension",tab:{id:1}});assert.equal(p.session.diagnostic.fonte,"x");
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
 await p.click();assert.equal(p.calls[1].target.frameIds[0],2);assert.ok(p.calls[1].func.toString().includes("window.confirm"));assert.equal(p.captures.length,0);
});
test("icon over a mounted editor only refreshes form data, never closes or reinjects",async()=>{
 const p=setup([{frameId:9,result:{mounted:true,rev:"r"}}]);await p.click();
 assert.equal(p.calls.some(x=>x.files),false);assert.equal(p.captures.length,1);assert.equal(p.captures[0][4],true);assert.equal(p.badges.at(-1),"IDE");
});
