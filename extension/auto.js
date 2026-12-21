(async()=>{
  // Roda em todo o host autorizado. Só cobre e só conversa com a extensão quando esta janela é a
  // regra: endereço do editor, campo original preEditor_tx ou caminho onde a IDE já abriu antes (known.js).
  if(globalThis.__seideAuto)return;
  globalThis.__seideAuto=true;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const listed=href=>{
    try{
      const url=new URL(href);
      return /\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)&&
        [...url.searchParams].some(([k,v])=>k.toLowerCase()==="classname"&&v.toLowerCase()==="formeditor");
    }catch{return false;}
  };
  const fields=document.getElementsByTagName("textarea");
  const marked=()=>[...fields].some(el=>/^preEditor_tx$/i.test(el.id)||/^preEditor_tx$/i.test(el.name));
  // Este documento e os ancestrais que são só a moldura da regra (editor ou frameset), onde fica a ribbon.
  const chain=()=>{
    const list=[document];
    try{
      for(let win=window;win!==win.parent&&list.length<15;win=win.parent){
        const doc=win.parent.document;
        if(!listed(win.parent.location.href)&&!doc.querySelector(":root>frameset"))break;
        list.push(doc);
      }
    }catch{} // Ancestral de outra origem: não é a janela da regra.
    return list;
  };

  // Fundo do tema: CSS no próprio documento, sem elemento novo e sem bloquear cliques. Fica de uma
  // tentativa para a outra e só sai com a IDE aberta, com a desistência ou pelo limite de segurança.
  let color="#282a36",done=false,timer=0,remembered=globalThis.__seideKnown===true;
  const veils=new Map();
  const css=()=>`html::after{content:"";position:fixed;inset:0;z-index:2147483647;background:${color};pointer-events:none}`;
  const lift=()=>{
    for(const [doc,sheet] of veils)try{doc.adoptedStyleSheets=doc.adoptedStyleSheets.filter(s=>s!==sheet);}catch{}
    veils.clear();
  };
  const finish=()=>{done=true;clearTimeout(timer);observer.disconnect();lift();};
  const cover=()=>{
    if(done)return;
    timer||=setTimeout(finish,20000);
    for(const doc of chain()){
      if(veils.has(doc))continue;
      try{
        const sheet=new doc.defaultView.CSSStyleSheet();
        sheet.replaceSync(css());
        doc.adoptedStyleSheets=[...doc.adoptedStyleSheets,sheet];
        veils.set(doc,sheet);
      }catch{}
    }
  };
  globalThis.__seideVeil={lift:finish};
  const known=listed(location.href);
  // O campo original cobre a janela no instante em que entra no documento, antes de ser pintado.
  const observer=new MutationObserver(()=>{if(!done&&!veils.size&&marked())cover();});
  if(known||remembered)cover();
  else observer.observe(document,{childList:true,subtree:true});
  chrome.storage.local.get("settings").then(({settings})=>{
    if(/^#[0-9a-f]{6}$/i.test(settings?.background))color=settings.background;
    for(const sheet of veils.values())sheet.replaceSync(css());
  },()=>{});
  // Caminhos fora do endereço do editor onde a IDE abriu: na próxima vez o fundo vem desde o início.
  const remember=async()=>{
    const paths=chain().filter(doc=>/^https?:$/.test(doc.location.protocol)&&!listed(doc.location.href)).map(doc=>doc.location.pathname);
    if(!paths.length)return;
    const {autoPaths}=await chrome.storage.local.get("autoPaths");
    const list=[...new Set([...(Array.isArray(autoPaths)?autoPaths:[]),...paths])].slice(-20);
    await chrome.storage.local.set({autoPaths:list});
  };

  // Espera o documento e, por pouco tempo, o fim do carregamento. Por estado, não por evento:
  // um recurso pendente não segura a abertura e document.write não apaga a espera.
  while(document.readyState==="loading")await sleep(50);
  for(let waited=0;document.readyState!=="complete"&&waited<3000;waited+=100)await sleep(100);
  // Carregada não quer dizer pronta: o SESuite pode montar ribbon e apresentação depois. A recusa
  // definitiva só vale depois de 8 s com a página carregada; até lá tenta de novo, coberta.
  let loadedAt=0;
  const settled=()=>document.readyState!=="complete"?0:Date.now()-(loadedAt||=Date.now());
  for(const delay of [0,300,700,1000,2000,4000,7000]){
    await sleep(delay);
    if(done)return;
    settled();
    if(!known&&!marked()){
      // Caminho lembrado que desta vez não mostra a regra: a página aparece normalmente.
      if(remembered&&document.readyState==="complete")lift();
      continue;
    }
    cover();
    const answer=await chrome.runtime.sendMessage({type:"seide:auto",loaded:document.readyState==="complete"}).catch(()=>null);
    if(answer?.open){remember().catch(()=>{});finish();return;}
    if(!answer||answer.final&&settled()>=8000){finish();return;}
  }
  finish();
})();
