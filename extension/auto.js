(async()=>{
  // Roda em todo o host autorizado; só conversa com a extensão quando esta janela mostra a evidência
  // da regra: o endereço do editor ou o campo original preEditor_tx (popup, nova guia, frame).
  if(globalThis.__seideAuto)return;
  globalThis.__seideAuto=true;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const url=new URL(location.href);
  const listed=/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)&&
    [...url.searchParams].some(([k,v])=>k.toLowerCase()==="classname"&&v.toLowerCase()==="formeditor");
  const marked=()=>[...document.getElementsByTagName("textarea")].some(el=>/^preEditor_tx$/i.test(el.id)||/^preEditor_tx$/i.test(el.name));
  let lift=()=>{};
  // Fundo do tema só na janela de endereço conhecido, desde o início da página.
  if(listed){
    const veil=new CSSStyleSheet(),timer=setTimeout(()=>lift(),12000);
    lift=()=>{clearTimeout(timer);document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==veil);};
    globalThis.__seideVeil={lift};
    chrome.storage.local.get("settings").then(({settings})=>{
      const color=/^#[0-9a-f]{6}$/i.test(settings?.background)?settings.background:"#282a36";
      veil.replaceSync(`html::after{content:"";position:fixed;inset:0;z-index:2147483647;background:${color};pointer-events:none}`);
    },lift);
    document.adoptedStyleSheets=[...document.adoptedStyleSheets,veil];
  }
  // Espera o documento e, por pouco tempo, o fim do carregamento. Por estado, não por evento:
  // um recurso pendente não segura a abertura e document.write não apaga a espera.
  while(document.readyState==="loading")await sleep(50);
  for(let waited=0;document.readyState!=="complete"&&waited<3000;waited+=100)await sleep(100);
  for(const delay of [0,300,700,1000,2000,4000,7000]){
    await sleep(delay);
    if(!listed&&!marked())continue;
    const answer=await chrome.runtime.sendMessage({type:"seide:auto"}).catch(()=>null);
    lift();
    if(!answer||answer.open)return;
  }
  lift();
})();
