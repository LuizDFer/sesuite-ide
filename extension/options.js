const defaults={background:"#282a36",foreground:"#f8f8f2",keyword:"#ff79c6",function:"#50fa7b",string:"#f1fa8c",comment:"#6272a4",number:"#bd93f9",surface:"#21222c",selection:"#44475a",gutter:"#6272a4",accent:"#8be9fd",error:"#ff5555",match:"#3a3d4b",matchActive:"#5b5e70",fontSize:14,fontFamily:"Consolas",indentGuides:true,lines:true,autocomplete:true,snippets:true,arrowSuggestions:true,rightAccept:true,tabAccept:true,menu:true};
const keys={background:"Fundo",foreground:"Texto",keyword:"Palavras-chave",function:"Funções",string:"Strings",comment:"Comentários",number:"Números",surface:"Painéis",selection:"Seleção",gutter:"Numeração e sugestões",accent:"Destaques",error:"Erros",match:"Ocorrências",matchActive:"Ocorrência ativa"};
const $=id=>document.getElementById(id);
for(const [id,label] of Object.entries(keys)){const l=document.createElement("label"),i=document.createElement("input");i.id=id;i.type="color";l.append(document.createTextNode(label),i);$("colors").append(l);}
function apply(s){for(const [k,v] of Object.entries(defaults)){const a=s[k],el=$(k);if(typeof v==="boolean")el.checked=typeof a==="boolean"?a:v;else if(typeof v==="number")el.value=Number.isInteger(a)&&a>=11&&a<=25?a:v;else if(k==="fontFamily")el.value=typeof a==="string"&&a.trim()&&a.length<=400?a.trim():v;else el.value=/^#[\da-f]{6}$/i.test(a)?a:v;}}
function read(){return Object.fromEntries(Object.keys(defaults).map(k=>[k,typeof defaults[k]==="boolean"?$(k).checked:typeof defaults[k]==="number"?Number($(k).value):$(k).value]));}
chrome.storage.local.get("settings").then(({settings})=>apply(settings||{}));
$("settings").onsubmit=async e=>{e.preventDefault();await chrome.storage.local.set({settings:read()});$("status").textContent="Preferências salvas. Reabra o editor.";};
$("reset").onclick=()=>apply(defaults);
$("export").onclick=()=>{const a=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify(read(),null,2)],{type:"application/json"}));a.href=url;a.download="sesuite-ide-theme.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$("import").onclick=()=>$("file").click();
$("file").onchange=async()=>{try{const f=$("file").files[0];if(!f)return;if(f.size>65536)throw Error("JSON grande demais.");const s=JSON.parse(await f.text());if(!s||Array.isArray(s)||typeof s!=="object")throw Error("JSON inválido.");apply(s);$("status").textContent="Tema importado. Salve para aplicar.";}catch(e){$("status").textContent=e.message;}finally{$("file").value="";}};

// Automatic activation is separate from theme/personal preferences.
const autoId="seide-auto";
function site(value){
  const url=new URL(value.trim());
  if(!["https:","http:"].includes(url.protocol)||url.username||url.password)throw Error("Informe um endereço HTTP ou HTTPS válido.");
  return {origin:url.origin,permission:url.protocol+"//"+url.hostname+"/*",match:url.protocol+"//"+url.hostname+"/*generic/gn_editor/*"};
}
async function autoState(){
  const {autoOrigin}=await chrome.storage.local.get("autoOrigin");
  $("autoOrigin").value=autoOrigin||"";
  $("autoOrigin").disabled=!!autoOrigin;
  $("autoEnable").disabled=!!autoOrigin;
  $("autoDisable").disabled=!autoOrigin;
  if(autoOrigin){
    const granted=await chrome.permissions.contains({origins:[site(autoOrigin).permission]});
    $("autoStatus").textContent=granted?"Ativa para "+autoOrigin+". Reabra uma regra.":"Permissão removida pelo navegador. Desative para autorizar novamente.";
  }else $("autoStatus").textContent="Desativada. A abertura manual continua disponível.";
}
$("autoEnable").onclick=async()=>{
  let chosen,granted=false;
  try{
    chosen=site($("autoOrigin").value);
    $("autoEnable").disabled=true;
    // Request only the specific host, in response to this user click.
    granted=await chrome.permissions.request({origins:[chosen.permission]});
    if(!granted){$("autoStatus").textContent="Permissão não concedida.";return;}
    const scripts=await chrome.scripting.getRegisteredContentScripts({ids:[autoId]});
    if(scripts.length)await chrome.scripting.unregisterContentScripts({ids:[autoId]});
    await chrome.storage.local.set({autoOrigin:chosen.origin});
    await chrome.scripting.registerContentScripts([{id:autoId,matches:[chosen.match],js:["auto.js"],runAt:"document_start",allFrames:true,persistAcrossSessions:true}]);
    await autoState();
  }catch{
    if(granted&&chosen){
      await chrome.storage.local.remove("autoOrigin");
      await chrome.permissions.remove({origins:[chosen.permission]});
    }
    $("autoStatus").textContent="Não foi possível ativar. Confira o endereço e a permissão.";
  }finally{
    const {autoOrigin}=await chrome.storage.local.get("autoOrigin");
    $("autoEnable").disabled=!!autoOrigin;
  }
};
$("autoDisable").onclick=async()=>{
  try{
    const {autoOrigin}=await chrome.storage.local.get("autoOrigin");
    await chrome.storage.local.remove("autoOrigin");
    const scripts=await chrome.scripting.getRegisteredContentScripts({ids:[autoId]});
    if(scripts.length)await chrome.scripting.unregisterContentScripts({ids:[autoId]});
    if(autoOrigin){
      const origins=[site(autoOrigin).permission];
      await chrome.permissions.remove({origins});
      if(await chrome.permissions.contains({origins}))throw Error("Permissão ainda concedida.");
    }
    await autoState();
  }catch{await autoState().catch(()=>{});$("autoStatus").textContent="A revogação não foi confirmada. Confira o acesso ao site no navegador.";}
};
autoState().catch(()=>{$("autoStatus").textContent="Configuração indisponível.";});

// Último diagnóstico da ponte. Fica só na memória da sessão do navegador.
async function showDiagnostic(){
  const {diagnostic}=await chrome.storage.session.get("diagnostic");
  $("diagnostic").textContent=diagnostic?JSON.stringify(diagnostic,null,1):"Nenhum. Abra uma regra com a extensão ativa.";
}
$("copyDiagnostic").onclick=async()=>{await navigator.clipboard.writeText($("diagnostic").textContent);$("diagnosticStatus").textContent="Copiado. Revise antes de compartilhar.";};
chrome.storage.session.onChanged?.addListener(showDiagnostic);
showDiagnostic();
