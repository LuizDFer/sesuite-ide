importScripts("capture.js");
const files=["catalog.js","snippets.js","language.js","bridge.js","codemirror.js","editor.js"];
const busy=new Set();
// Local detection only. Keep the selected element in the isolated world.
function probe(scanChildren=false,automatic=false,address=""){
  // A aba mudou de página entre o aviso e a busca. Janela superior de outra origem não impede:
  // a evidência está na própria janela da regra.
  if(automatic&&address){try{if(window.top.location.href!==address)return {};}catch{}}
  if(globalThis.SEIDE?.instance)return {mounted:true,rev:globalThis.__seideRev||""};
  delete globalThis.__seideSource;
  const candidates=[], queue=[window], seen=new Set();
  const valid=value=>/^[A-Za-z0-9_-]{1,128}$/.test(value||"");
  const visible=el=>el.getClientRects().length>0&&el.ownerDocument.defaultView.getComputedStyle(el).visibility==="visible";
  const eligible=el=>!el.disabled&&!el.readOnly&&visible(el)&&!el.closest(".monaco-editor,.CodeMirror,.cm-editor,.ace_editor");
  const named=el=>/^(formula|txformula|preEditor_tx)$/i.test(el.id)||/^(formula|txformula|preEditor_tx)$/i.test(el.name);
  let recognized=false, count=0, ambiguous=false;
  while(queue.length&&seen.size<80){
    const frame=queue.shift();if(seen.has(frame))continue;seen.add(frame);
    try{
      const doc=frame.document;
      if(scanChildren)for(let i=0;i<Math.min(frame.frames.length,40);i++)queue.push(frame.frames[i]);
      let current=frame,known=false,rev="",focused=true,shown=true;
      for(let i=0;i<15;i++){
        const u=new URL(current.location.href);
        const params=u.searchParams, entries=[...params].map(([k,v])=>[k.toLowerCase(),v]);
        const get=k=>entries.find(([key])=>key===k)?.[1]||"";
        if(/\/generic\/gn_editor(?:\/|$)/i.test(u.pathname)&&get("classname").toLowerCase()==="formeditor")known=true;
        const id=get("oidrevisionform")||current.document.querySelector('input[name="oidrevisionform"]')?.value;
        if(!rev&&valid(id))rev=id;
        if(current===current.parent)break;
        const element=current.frameElement;
        if(element){shown=shown&&visible(element);focused=focused&&current.parent.document.activeElement===element;}
        current=current.parent;
      }
      if(!shown)continue;
      const all=[...doc.querySelectorAll("textarea")].filter(eligible), exact=all.filter(named);
      // Sem o endereço conhecido (popup, nova guia, outro caminho), vale a estrutura da janela:
      // o campo original preEditor_tx, nome exato. A ponte ainda confirma representação e Salvar.
      const marked=exact.some(el=>/^preEditor_tx$/i.test(el.id)||/^preEditor_tx$/i.test(el.name));
      recognized=recognized||known||marked;count+=all.length;
      if((known||marked)&&exact.length>1)ambiguous=true;
      const focusedSource=focused&&all.includes(doc.activeElement)?doc.activeElement:null;
      const source=known?(exact.length===1?exact[0]:!exact.length&&all.length===1?all[0]:null):marked&&exact.length===1?exact[0]:null;
      if(source)candidates.push({source,kind:exact.length===1?"named":"unique",rev,focused:source===focusedSource});
      else if(focusedSource)candidates.push({source:focusedSource,kind:"manual",rev:"",focused:true});
    }catch{} // An inaccessible frame is not a candidate.
  }
  const known=candidates.filter(x=>x.kind!=="manual");
  if(automatic&&(ambiguous||known.length!==1||known[0].kind!=="named"))return {recognized,count,ambiguous:ambiguous||known.length>1};
  const focus=candidates.filter(x=>x.focused);
  const selected=known.length===1?known[0]:!known.length&&candidates.length===1?candidates[0]:focus.length===1?{...focus[0],kind:"manual",rev:""}:null;
  if(!selected)return {recognized,count,ambiguous:known.length>1||candidates.length>1};
  globalThis.__seideSource=selected.source;
  return {kind:selected.kind,rev:selected.rev,focused:selected.focused,recognized,count};
}

async function badge(tabId,text,title,color="#526176"){
  await chrome.action.setBadgeText({tabId,text});
  await chrome.action.setBadgeBackgroundColor({tabId,color});
  await chrome.action.setTitle({tabId,title});
}

// Roda na janela da regra. Só assume a tela se o editor original estiver todo identificado.
async function open(settings,rev){
  const source=globalThis.__seideSource;
  delete globalThis.__seideSource;
  if(!source?.isConnected||source.disabled||source.readOnly||!source.getClientRects().length)throw new Error("Editor original mudou.");
  if(document.body?.tagName!=="BODY")throw new Error("Janela em frameset sem área de edição acessível.");
  const native=globalThis.SEBridge.nativeEditor(source),missing=await native.ready(),diagnostic=native.diagnose();
  if(missing.length){native.dispose();return {missing,diagnostic};}
  // Rascunho só na memória do navegador, por aba e regra. Sem identidade comprovada, nada é guardado.
  const key=globalThis.SEBridge.ruleKey(window);
  const draftOf=async code=>key?chrome.runtime.sendMessage({type:"seide:draft",key,code}).catch(()=>null):null;
  const instance=globalThis.SEIDE.mount(source,{native,settings,formRevision:rev,fullWindow:true,draft:(await draftOf())?.code??null,keepDraft:draftOf});
  instance.onFailure=data=>chrome.runtime.sendMessage({type:"seide:failed",diagnostic:data}).catch(()=>{});
  globalThis.__seideRev=rev;
  return {ok:!!instance.view.dom.isConnected,diagnostic};
}

// Autocomplete e snippets usam o mesmo catálogo. A IDE abre sem esperar por ele.
async function context(tabId,frameId,revision,manual=false){
  const target={tabId,frameIds:[frameId]};
  try{
    const [{result:origin}]=await chrome.scripting.executeScript({target,func:()=>location.origin});
    const {catalog}=await capture(tabId,frameId,origin,revision,manual);
    await chrome.scripting.executeScript({target,func:(catalog,rev)=>{if(globalThis.__seideRev===rev)globalThis.SEIDE?.instance?.setCatalog(catalog);},args:[catalog,revision]});
    await badge(tabId,"IDE","SESuite IDE: "+catalog.groups.length+" fieldsets, "+catalog.fields.length+" campos.","#367655");
  }catch{
    await badge(tabId,"PAR","SESuite IDE: editor aberto sem os dados do formulário. Clique para tentar de novo.","#a36525");
  }
}

// Fundo do tema da abertura automática, em todos os frames: sai quando a IDE já está por cima.
async function unveil(tabId,frameId){
  const func=()=>globalThis.__seideVeil?.lift();
  await chrome.scripting.executeScript({target:{tabId,allFrames:true},func}).catch(()=>
    chrome.scripting.executeScript({target:{tabId,frameIds:[frameId]},func})).catch(()=>{});
}
// Devolve true quando a IDE está aberta nesta aba. state.final: não adianta tentar de novo nesta página.
async function activate(tab,automatic=false,address="",frameId=0,state={}){
  if(!tab.id||busy.has(tab.id))return false;
  busy.add(tab.id);
  try{
    if(!automatic)await badge(tab.id,"...","SESuite IDE: procurando a regra.");
    let frames;
    try{
      frames=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:probe,args:[false,automatic,address]});
    }catch{
      // Um iframe inacessível pode recusar allFrames. No automático, vale a árvore acessível
      // a partir da própria janela da regra; os critérios de identificação são os mesmos.
      frames=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[automatic?frameId:0]},func:probe,args:[true,automatic,address]});
    }
    const mounted=frames.filter(f=>f.result?.mounted);
    if(automatic&&mounted.length){await unveil(tab.id,mounted[0].frameId);return true;}
    if(mounted.length){
      // O ícone não fecha a IDE: só atualiza os metadados do formulário.
      const {frameId,result}=mounted[0];
      if(result.rev)await context(tab.id,frameId,result.rev,true);
      else await badge(tab.id,"IDE","SESuite IDE: editor aberto.","#367655");
      return true;
    }
    const known=frames.filter(f=>["named","unique"].includes(f.result?.kind));
    const manual=frames.filter(f=>f.result?.kind==="manual");
    if(automatic&&(known.length!==1||known[0].result.kind!=="named"||frames.some(f=>f.result?.ambiguous))){
      state.final=known.length>1||frames.some(f=>f.result?.ambiguous);
      return false;
    }
    let matches=known.length?known:manual;
    if(matches.length>1){
      const focused=matches.filter(f=>f.result?.focused);
      if(focused.length===1)matches=[{...focused[0],result:{...focused[0].result,kind:"manual",rev:""}}];
    }
    if(matches.length!==1){
      const ambiguous=matches.length>1||frames.some(f=>f.result?.ambiguous);
      await badge(tab.id,ambiguous?"AMB":"FOCO",ambiguous?"SESuite IDE: mais de um editor possível. Clique dentro da fórmula e tente novamente.":"SESuite IDE: campo não identificado. Clique dentro do texto original e tente novamente.","#a36525");
      return false;
    }
    const chosen=matches[0].result;
    const target={tabId:tab.id,frameIds:[matches[0].frameId]};
    if(chosen.kind==="manual"){
      const [{result:confirmed}]=await chrome.scripting.executeScript({target,func:()=>!!globalThis.__seideSource&&window.confirm("A janela não corresponde ao formato conhecido. Abrir a IDE no campo de texto que você selecionou? Confirme somente se for a fórmula original do SESuite.")});
      if(!confirmed){await badge(tab.id,"OFF","SESuite IDE: abertura cancelada.");return false;}
    }
    const {settings}=await chrome.storage.local.get("settings");
    await chrome.scripting.executeScript({target,files:["page.js"],world:"MAIN"});
    await chrome.scripting.executeScript({target,files});
    const [{result:opened}={}]=await chrome.scripting.executeScript({target,func:open,args:[settings||{},chosen.rev||""]});
    if(opened?.diagnostic)await chrome.storage.session.set({diagnostic:opened.diagnostic});
    if(opened?.missing?.length){
      state.final=true;
      await badge(tab.id,"ORIG","SESuite IDE: editor original mantido. Não identificado: "+opened.missing.join(", ")+". Veja o diagnóstico nas opções da extensão.","#a36525");
      return false;
    }
    if(!opened?.ok)throw new Error("A abertura não foi confirmada.");
    await unveil(tab.id,target.frameIds[0]);
    await badge(tab.id,"IDE","SESuite IDE: editor aberto. Clique para atualizar os dados do formulário.","#367655");
    if(chosen.rev)await context(tab.id,target.frameIds[0],chosen.rev);
    return true;
  }catch(e){
    // No page URLs or document content in the diagnostic.
    await badge(tab.id,"ERRO","SESuite IDE: falha na abertura. Verifique a permissão para esta janela e tente novamente.","#a33b48");
    console.warn("[SESuite IDE] Falha na abertura:",e?.name||"Error");
    return false;
  }
  finally{busy.delete(tab.id);}
}
chrome.action.onClicked.addListener(tab=>activate(tab));

// Abertura automática. O registro do script é refeito a partir da configuração local sempre que o
// service worker inicia (navegador reiniciado, extensão recarregada ou atualizada) e quando o acesso
// muda: o navegador pode descartar registros dinâmicos. Só o host autorizado; sem a permissão,
// nada fica registrado. O domínio fica apenas em chrome.storage.local.
const autoId="seide-auto";
function autoSite(origin){
  const url=new URL(origin);
  if(!["https:","http:"].includes(url.protocol))throw Error("Endereço inválido.");
  return {protocol:url.protocol,hostname:url.hostname,permission:url.protocol+"//"+url.hostname+"/*"};
}
// Caminhos lembrados (fora do endereço do editor) entram num registro próprio, com known.js antes de
// auto.js: a janela fica coberta desde o início, sem esperar a leitura do armazenamento.
const knownId="seide-known";
let autoQueue=Promise.resolve();
function syncAuto(){
  return autoQueue=autoQueue.catch(()=>{}).then(async()=>{
    const {autoOrigin,autoPaths}=await chrome.storage.local.get(["autoOrigin","autoPaths"]);
    const current=await chrome.scripting.getRegisteredContentScripts({ids:[autoId,knownId]});
    let site=null;try{site=autoOrigin?autoSite(autoOrigin):null;}catch{}
    const granted=!!site&&await chrome.permissions.contains({origins:[site.permission]});
    const base={runAt:"document_start",allFrames:true,persistAcrossSessions:true};
    const known=granted&&Array.isArray(autoPaths)?autoPaths.filter(p=>typeof p==="string"&&/^\/[^*\s]{0,300}$/.test(p)).map(p=>site.protocol+"//"+site.hostname+p+"*"):[];
    // Todo o host autorizado (popups about:blank herdam a origem de quem abriu); auto.js só
    // conversa com a extensão quando a própria janela mostra a evidência da regra.
    const wanted=granted?[{id:autoId,matches:[site.permission],excludeMatches:known,js:["auto.js"],matchOriginAsFallback:true,...base}]:[];
    if(known.length)wanted.push({id:knownId,matches:known,js:["known.js","auto.js"],...base});
    const shape=x=>JSON.stringify([x.matches,x.excludeMatches||[],x.js,x.runAt,!!x.allFrames,!!x.matchOriginAsFallback]);
    const drop=current.filter(x=>!wanted.some(w=>w.id===x.id)).map(x=>x.id);
    if(drop.length)await chrome.scripting.unregisterContentScripts({ids:drop});
    for(const script of wanted){
      const now=current.find(x=>x.id===script.id);
      if(!now)await chrome.scripting.registerContentScripts([script]);
      else if(shape(now)!==shape(script))await chrome.scripting.updateContentScripts([script]);
    }
    return granted;
  });
}
syncAuto().catch(()=>{});
chrome.permissions.onAdded?.addListener(()=>syncAuto().catch(()=>{}));
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes.autoPaths)syncAuto().catch(()=>{});});
// Endereço da guia para conferir que ela não mudou de página. Popup escrito com document.write
// continua "about:blank" na guia, mas o documento herda o endereço de quem abriu: sem comparação.
const address=url=>/^https?:/i.test(url||"")?url:"";
// Mesmo host autorizado (protocolo e nome; qualquer porta, como a permissão).
function autoSender(sender,origin){
  try{
    const site=autoSite(origin);
    const from=new URL(sender.origin&&sender.origin!=="null"?sender.origin:sender.url);
    return from.protocol===site.protocol&&from.hostname===site.hostname;
  }catch{return false;}
}
// Rascunhos somem com a aba, depois de 8 horas, com a autorização ou com o navegador.
const expired=draft=>Date.now()-draft.at>8*3600e3;
async function dropDrafts(test){
  const all=await chrome.storage.session.get(null);
  await chrome.storage.session.remove(Object.keys(all).filter(k=>k.startsWith("draft|")&&test(k,all[k])));
}
chrome.tabs.onRemoved.addListener(id=>dropDrafts(key=>key.startsWith("draft|"+id+"|")));
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id)return;
  // Página de opções: ativar ou desativar refaz o registro aqui, numa fila só.
  if(message?.type==="seide:sync"&&sender.url?.startsWith(chrome.runtime.getURL("options.html"))){
    syncAuto().then(active=>respond({active}),()=>respond({active:false}));
    return true;
  }
  if(!sender.tab?.id)return;
  if(message?.type==="seide:failed"){
    chrome.storage.session.set({diagnostic:message.diagnostic||null});
    badge(sender.tab.id,"ORIG","SESuite IDE: representação não confirmada; editor original mantido. Veja o diagnóstico nas opções.","#a36525");
    return;
  }
  if(message?.type==="seide:draft"){
    const key="draft|"+sender.tab.id+"|"+message.key;
    // Sem "code" lê, null apaga. Responde {code} ou null: rascunho vazio também é rascunho.
    (message.code===undefined?chrome.storage.session.get(key).then(x=>x[key]&&!expired(x[key])?{code:x[key].code}:null):
      message.code===null?chrome.storage.session.remove(key):
      chrome.storage.session.set({[key]:{code:message.code,at:Date.now()}}).then(()=>dropDrafts((_,draft)=>expired(draft)))
    ).then(answer=>respond(answer??null),()=>respond(null));
    return true;
  }
  if(message?.type!=="seide:auto")return;
  // Sem a IDE: "final" quando a página já carregou e a recusa não muda com mais espera (ambígua ou
  // sem as partes do editor original); senão a página tenta de novo, ainda coberta.
  const state={};
  (async()=>{
    const {autoOrigin}=await chrome.storage.local.get("autoOrigin");
    if(!autoOrigin||!autoSender(sender,autoOrigin)||!await chrome.permissions.contains({origins:[autoSite(autoOrigin).permission]})){state.denied=true;return false;}
    return await activate(sender.tab,true,address(sender.tab.url),sender.frameId,state);
  })().then(open=>respond({open,final:!open&&(!!state.denied||!!state.final&&message.loaded===true)}),()=>respond({open:false,final:true}));
  return true;
});
// Acesso revogado: o script deixa de ser registrado e nenhum metadado do domínio permanece na sessão.
chrome.permissions.onRemoved.addListener(()=>{originBudget.clear();syncAuto().catch(()=>{});return chrome.storage.session.clear();});
