const files=["bridge.js","snippets.js","language.js","codemirror.js","editor.js"];
const busy=new Set();
// Local detection only. Keep the selected element in the isolated world.
function probe(scanChildren=false,automatic=false,address=""){
  if(automatic&&address){try{if(window.top.location.href!==address)return {};}catch{return {};}}
  if(globalThis.SEIDE?.instance)return {mounted:true};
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
      recognized=recognized||known;count+=all.length;
      if(known&&exact.length>1)ambiguous=true;
      const focusedSource=focused&&all.includes(doc.activeElement)?doc.activeElement:null;
      const source=known?(exact.length===1?exact[0]:!exact.length&&all.length===1?all[0]:null):null;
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

async function activate(tab,automatic=false,address=""){
  if(!tab.id||busy.has(tab.id))return;
  busy.add(tab.id);
  try{
    if(!automatic)await badge(tab.id,"...","SESuite IDE: procurando a regra.");
    let frames;
    try{
      frames=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:probe,args:[false,automatic,address]});
    }catch{
      if(automatic)return; // Do not guess if the complete window cannot be inspected.
      // Chrome can reject allFrames if one unrelated iframe is inaccessible.
      frames=await chrome.scripting.executeScript({target:{tabId:tab.id},func:probe,args:[true]});
    }
    const mounted=frames.filter(f=>f.result?.mounted);
    if(automatic&&mounted.length)return;
    if(mounted.length===1){
      const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[mounted[0].frameId]},func:async()=>{
        await globalThis.SEIDE.instance.run("return");
        return !globalThis.SEIDE.instance;
      }});
      await badge(tab.id,result?"":"ERRO",result?"SESuite IDE: editor original restaurado.":"SESuite IDE: retorno não confirmado; código mantido aberto.");
      return;
    }
    const known=frames.filter(f=>["named","unique"].includes(f.result?.kind));
    const manual=frames.filter(f=>f.result?.kind==="manual");
    if(automatic&&(known.length!==1||known[0].result.kind!=="named"||frames.some(f=>f.result?.ambiguous)))return;
    let matches=known.length?known:manual;
    if(matches.length>1){
      const focused=matches.filter(f=>f.result?.focused);
      if(focused.length===1)matches=[{...focused[0],result:{...focused[0].result,kind:"manual",rev:""}}];
    }
    if(matches.length!==1){
      const ambiguous=matches.length>1||frames.some(f=>f.result?.ambiguous);
      await badge(tab.id,ambiguous?"AMB":"FOCO",ambiguous?"SESuite IDE: mais de um editor possível. Clique dentro da fórmula e tente novamente.":"SESuite IDE: campo não identificado. Clique dentro do texto original e tente novamente.","#a36525");
      return;
    }
    const chosen=matches[0].result;
    const target={tabId:tab.id,frameIds:[matches[0].frameId]};
    if(chosen.kind==="manual"){
      const [{result:confirmed}]=await chrome.scripting.executeScript({target,func:()=>!!globalThis.__seideSource&&window.confirm("A janela não corresponde ao formato conhecido. Abrir a IDE no campo de texto que você selecionou? Confirme somente se for a fórmula original do SESuite.")});
      if(!confirmed){await badge(tab.id,"OFF","SESuite IDE: abertura cancelada.");return;}
    }
    const {settings}=await chrome.storage.local.get("settings");
    // Only already loaded designer items. Never request data from the server.
    let loaded=null;
    if(chosen.rev)try{
    [{result:loaded}]=await chrome.scripting.executeScript({target,world:"MAIN",func:rev=>{
      const queue=[window,window.top,window.opener],seen=new Set(),matches=[],processes=[],forms=[];
      const own=(o,k)=>Object.getOwnPropertyDescriptor(o,k)?.value;
      const keys=["oid","idstruct","nmlabel","fgtype","fgrequired","fghidden","vlposx","vlposy","vlwidth","vlheight","oidattributemodel","oidreference","oidattmodeltoview"];
      while(queue.length&&seen.size<60){
        const f=queue.shift();if(!f||seen.has(f))continue;seen.add(f);
        try{
          if(f.location.origin!==location.origin)continue;
          let current=f,found="";
          for(let j=0;j<10;j++){
            found=new URL(current.location.href).searchParams.get("oidrevisionform")||current.document.querySelector('input[name="oidrevisionform"]')?.value||"";
            if(found||current===current.parent)break;current=current.parent;
          }
          if(found===rev&&Array.isArray(f.cafeItems)&&f.cafeItems.length<=10000){
            const items=f.cafeItems.filter(x=>x?.cafeClass==="cafeItem").map(x=>Object.fromEntries(keys.map(k=>[k,["string","number"].includes(typeof x[k])?String(x[k]).slice(0,256):""])));
            if(items.length)matches.push(items);
          }
          // Only known export-schema structures already present in the same-origin modeler.
          // No arbitrary global search; require the exact form revision association.
          const data=own(f,"data"),pack=own(data||{},"PROCESS");
          // Only a loaded object matching the documented SEFORM schema and exact revision.
          if(found===rev){
            const form=own(data||{},"form")||own(f,"form");
            const values=obj=>Object.values(obj||{});
            const versions=values(form?.formData);
            if(versions.length===1&&String(versions[0]?.oid)===rev&&form?.oidentity&&form?.entityList?.[form.oidentity]?.idname&&form?.itemList&&form?.AttListData){
              const take=(o,ks)=>Object.fromEntries(ks.filter(k=>["string","number"].includes(typeof o?.[k])).map(k=>[k,String(o[k]).slice(0,256)]));
              const project=(o,ks)=>Object.fromEntries(Object.entries(o||{}).map(([k,v])=>[k,take(v,ks)]));
              if([form.itemList,form.AttListData,form.referenceList||{}].every(x=>Object.keys(x).length<=10000)){
                forms.push({formData:{[rev]:{oid:rev}},oidentity:String(form.oidentity),entityList:{[form.oidentity]:take(form.entityList[form.oidentity],["idname"])},itemList:project(form.itemList,keys),AttListData:project(form.AttListData,["oidattrmodel","idname"]),referenceList:project(form.referenceList,["oid","idname"])});
              }
            }
          }
          const direct=own(f,"processData")?{processData:own(f,"processData"),itemList:own(f,"itemList"),activityList:own(f,"activityList"),formAssocList:own(f,"formAssocList")}:null;
          const candidates=Array.isArray(pack)&&pack.length<=100?pack:direct?[direct]:[];
          for(const p of candidates){
            const meta=p?.processData?.pmactivity,items=Object.values(p?.itemList||{}),assocs=Object.values(p?.formAssocList||{});
            if(!meta?.idactivity||!p.activityList||items.length>10000||assocs.length>10000||
              !assocs.some(list=>Array.isArray(list)&&list.some(a=>String(a?.oidrevisionform)===rev)))continue;
            const pick=(o,ks)=>Object.fromEntries(ks.filter(k=>["string","number"].includes(typeof o?.[k])).map(k=>[k,String(o[k]).slice(0,256)]));
            const act=Object.create(null),nodes={};
            for(const [i,node] of items.entries()){
              if(String(node?.fgtype)!=="1")continue;
              const rec=p.activityList[String(node.cdactivity)];
              if(!rec)continue;
              nodes[i]=pick(node,["fgtype","activitytype","cdactivity","idactivity","nmactivity"]);
              act[String(node.cdactivity)]=pick(rec,["idactivity","nmactivity"]);
            }
            processes.push({processData:{pmactivity:pick(meta,["idactivity","nmactivity"])},itemList:nodes,activityList:act,formAssocList:{confirmed:[{oidrevisionform:rev}]}});
          }
          queue.push(f.parent,f.opener);for(let j=0;j<Math.min(f.frames.length,30);j++)queue.push(f.frames[j]);
        }catch{}
      }
      return {designer:matches.length===1?matches[0]:null,form:forms.length===1?forms[0]:null,processes:processes.length===1?processes:[]};
    },args:[chosen.rev]});
    }catch{} // An unavailable catalogue must not prevent text editing.
    await chrome.scripting.executeScript({target,files});
    const [mountedResult]=await chrome.scripting.executeScript({target,func:(settings,loaded,rev)=>{
      const designer=loaded?.designer;
      const source=globalThis.__seideSource;
      delete globalThis.__seideSource;
      if(!source?.isConnected||source.disabled||source.readOnly||!source.getClientRects().length)throw new Error("Editor original mudou.");
      if(document.body?.tagName!=="BODY")throw new Error("Janela em frameset sem área de edição acessível.");
      let catalog=null;
      if(designer){
        try{
          if(new Set(designer.map(x=>x.oid)).size!==designer.length||designer.some(x=>!x.oid))throw Error("Itens ambíguos.");
          catalog=globalThis.SESnippets.normalize({formData:{[rev]:{oid:rev}},itemList:Object.fromEntries(designer.map(x=>[x.oid,x]))},rev);
        }catch{}
      }
      if(loaded?.form){try{catalog=globalThis.SESnippets.normalize(loaded.form,rev);}catch{}}
      if(loaded?.processes?.length){try{catalog={...(catalog||{}),revision:rev,...globalThis.SESnippets.normalizeProcess({data:{PROCESS:loaded.processes}},rev)};}catch{}}
      const existing=new Set(document.querySelectorAll(".seide"));
      try{
        const instance=globalThis.SEIDE.mount(source,{settings,catalog,formRevision:rev,fullWindow:true});
        return !!instance?.view?.dom?.isConnected;
      }catch(e){
        for(const shell of document.querySelectorAll(".seide"))if(!existing.has(shell))shell.remove();
        throw e;
      }
    },args:[settings||{},loaded||null,chosen.rev||""]});
    if(!mountedResult?.result)throw new Error("A abertura não foi confirmada.");
    await badge(tab.id,"IDE","SESuite IDE: editor aberto. Clique novamente para retornar.","#367655");
  }catch(e){
    // No page URLs or document content in the diagnostic.
    await badge(tab.id,"ERRO","SESuite IDE: falha na abertura. Verifique a permissão para esta janela e tente novamente.","#a33b48");
    console.warn("[SESuite IDE] Falha na abertura:",e?.name||"Error");
  }
  finally{busy.delete(tab.id);}
}
chrome.action.onClicked.addListener(tab=>activate(tab));

function autoWindow(address,origin){
  try{
    const url=new URL(address);
    return url.origin===origin&&/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)&&
      [...url.searchParams].some(([k,v])=>k.toLowerCase()==="classname"&&v.toLowerCase()==="formeditor");
  }catch{return false;}
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.type!=="seide:auto"||sender.frameId!==0||!sender.tab?.id||sender.id!==chrome.runtime.id)return;
  (async()=>{
    const {autoOrigin}=await chrome.storage.local.get("autoOrigin");
    if(autoOrigin&&autoWindow(sender.url,autoOrigin))await activate(sender.tab,true,sender.url);
  })().then(()=>respond({ok:true}),()=>respond({ok:false}));
  return true;
});
