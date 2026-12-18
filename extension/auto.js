// One local notification per loaded rule window. No polling or network request.
(()=>{
  const url=new URL(location.href);
  if(!/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)||
    ![...url.searchParams].some(([k,v])=>k.toLowerCase()==="classname"&&v.toLowerCase()==="formeditor"))return;
  const ready=()=>chrome.runtime.sendMessage({type:"seide:auto"}).catch(()=>{});
  if(document.readyState==="complete")ready();
  else window.addEventListener("load",ready,{once:true});
})();
