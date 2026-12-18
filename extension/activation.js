const files=["bridge.js","snippets.js","language.js","codemirror.js","editor.js"];
const busy=new Set();
chrome.action.onClicked.addListener(async tab=>{
  if(!tab.id||busy.has(tab.id))return;
  busy.add(tab.id);
  try{
    const frames=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:()=>{
      if(globalThis.SEIDE?.instance)return {mounted:true};
      let frame=window,rev="";
      for(let i=0;i<15;i++){
        try{const u=new URL(frame.location.href);if(/\/generic\/gn_editor\/1\.0\//i.test(u.pathname)&&u.searchParams.get("classname")==="formeditor"){
          rev=u.searchParams.get("oidrevisionform")||"";break;
        }if(frame===frame.parent)break;frame=frame.parent;}catch{break;}
      }
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(rev))return null;
      const text=[...document.querySelectorAll("textarea")].filter(e=>!e.disabled&&!e.readOnly&&e.getClientRects().length&&(/^(formula|txformula)$/i.test(e.id)||/^(formula|txformula)$/i.test(e.name)));
      return text.length===1?{rev}:null;
    }});
    const mounted=frames.filter(f=>f.result?.mounted);
    const matches=frames.filter(f=>f.result?.rev);
    if(mounted.length===1){await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[mounted[0].frameId]},func:()=>globalThis.SEIDE.instance.run("return")});return;}
    if(matches.length!==1)throw new Error("Janela de regra não identificada de forma inequívoca.");
    const target={tabId:tab.id,frameIds:[matches[0].frameId]};
    const {settings}=await chrome.storage.local.get("settings");
    // Only already loaded designer items. Never request data from the server.
    const [{result:loaded}]=await chrome.scripting.executeScript({target,world:"MAIN",func:rev=>{
      const queue=[window,window.top,window.opener],seen=new Set(),matches=[],processes=[];
      const own=(o,k)=>Object.getOwnPropertyDescriptor(o,k)?.value;
      const keys=["oid","idstruct","nmlabel","fgtype","fgrequired","fghidden","vlposx","vlposy","vlwidth","vlheight"];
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
      return {designer:matches.length===1?matches[0]:null,processes:processes.length===1?processes:[]};
    },args:[matches[0].result.rev]});
    await chrome.scripting.executeScript({target,files});
    await chrome.scripting.executeScript({target,func:(settings,loaded,rev)=>{
      const designer=loaded?.designer;
      const source=globalThis.SEBridge.findSource();
      if(!source)throw new Error("Editor original mudou.");
      let catalog=null;
      if(designer){
        try{
          if(new Set(designer.map(x=>x.oid)).size!==designer.length||designer.some(x=>!x.oid))throw Error("Itens ambíguos.");
          catalog=globalThis.SESnippets.normalize({formData:{[rev]:{oid:rev}},itemList:Object.fromEntries(designer.map(x=>[x.oid,x]))},rev);
        }catch{}
      }
      if(loaded?.processes?.length){try{catalog={...(catalog||{}),revision:rev,...globalThis.SESnippets.normalizeProcess({data:{PROCESS:loaded.processes}},rev)};}catch{}}
      globalThis.SEIDE.mount(source,{settings,catalog,formRevision:rev});
    },args:[settings||{},loaded||null,matches[0].result.rev]});
    await chrome.action.setTitle({tabId:tab.id,title:"Editor experimental; clique para retornar ao nativo"});
  }catch(e){await chrome.action.setTitle({tabId:tab.id,title:String(e.message||e)});}
  finally{busy.delete(tab.id);}
});
