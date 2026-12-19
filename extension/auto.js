// Avisa a extensão em cada janela (ou frame) de regra carregada, inclusive após o SESuite recarregar ao salvar.
// O editor pode surgir depois do carregamento: repete algumas vezes, com prazo, e para. Sem requisições.
(async()=>{
  const url=new URL(location.href);
  if(!/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)||
    ![...url.searchParams].some(([k,v])=>k.toLowerCase()==="classname"&&v.toLowerCase()==="formeditor"))return;
  if(document.readyState!=="complete")await new Promise(resolve=>window.addEventListener("load",resolve,{once:true}));
  for(const delay of [0,300,700,1000,2000,4000,7000]){
    await new Promise(resolve=>setTimeout(resolve,delay));
    const answer=await chrome.runtime.sendMessage({type:"seide:auto"}).catch(()=>null);
    if(!answer||answer.open)return;
  }
})();
