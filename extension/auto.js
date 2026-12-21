// Avisa a extensão em cada janela (ou frame) de regra carregada, inclusive após o SESuite recarregar ao salvar.
// O editor pode surgir depois do carregamento: repete algumas vezes, com prazo, e para. Sem requisições.
(async()=>{
  const url=new URL(location.href);
  if(!/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)||
    ![...url.searchParams].some(([k,v])=>k.toLowerCase()==="classname"&&v.toLowerCase()==="formeditor"))return;
  // Enquanto a IDE abre, só o fundo do tema. É CSS adotado pelo documento, sem elemento novo na página e
  // sem bloquear cliques. Sai quando a IDE assume (activation.js), quando a primeira tentativa não abre
  // ou, por segurança, em 12 s.
  const veil=new CSSStyleSheet(),timer=setTimeout(()=>lift(),12000);
  const lift=()=>{clearTimeout(timer);document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==veil);};
  globalThis.__seideVeil={lift};
  chrome.storage.local.get("settings").then(({settings})=>{
    const color=/^#[0-9a-f]{6}$/i.test(settings?.background)?settings.background:"#282a36";
    veil.replaceSync(`html::after{content:"";position:fixed;inset:0;z-index:2147483647;background:${color};pointer-events:none}`);
  },lift);
  document.adoptedStyleSheets=[...document.adoptedStyleSheets,veil];
  if(document.readyState!=="complete")await new Promise(resolve=>window.addEventListener("load",resolve,{once:true}));
  for(const delay of [0,300,700,1000,2000,4000,7000]){
    await new Promise(resolve=>setTimeout(resolve,delay));
    const answer=await chrome.runtime.sendMessage({type:"seide:auto"}).catch(()=>null);
    lift();
    if(!answer||answer.open)return;
  }
})();
