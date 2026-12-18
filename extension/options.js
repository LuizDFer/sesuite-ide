const defaults={background:"#202124",foreground:"#dce0e6",keyword:"#c9a7ef",function:"#8ac9c1",string:"#c3d6a0",comment:"#838995",number:"#e6b69a",surface:"#292b30",selection:"#525663",gutter:"#777d88",accent:"#8ac9c1",fontSize:15,lines:true,autocomplete:true,snippets:true,arrowSuggestions:true,rightAccept:true,tabAccept:true,menu:true};
const keys={background:"Fundo",foreground:"Texto",keyword:"Palavras-chave",function:"Funções",string:"Strings",comment:"Comentários",number:"Números",surface:"Painéis",selection:"Seleção",gutter:"Numeração e sugestões",accent:"Destaques"};
const $=id=>document.getElementById(id);
for(const [id,label] of Object.entries(keys)){const l=document.createElement("label"),i=document.createElement("input");i.id=id;i.type="color";l.append(document.createTextNode(label),i);$("colors").append(l);}
function apply(s){for(const [k,v] of Object.entries(defaults)){const a=s[k],el=$(k);if(typeof v==="boolean")el.checked=typeof a==="boolean"?a:v;else if(typeof v==="number")el.value=Number.isInteger(a)&&a>=11&&a<=25?a:v;else el.value=/^#[\da-f]{6}$/i.test(a)?a:v;}}
function read(){return Object.fromEntries(Object.keys(defaults).map(k=>[k,typeof defaults[k]==="boolean"?$(k).checked:typeof defaults[k]==="number"?Number($(k).value):$(k).value]));}
chrome.storage.local.get("settings").then(({settings})=>apply(settings||{}));
$("settings").onsubmit=async e=>{e.preventDefault();await chrome.storage.local.set({settings:read()});$("status").textContent="Preferências salvas. Reabra o editor.";};
$("reset").onclick=()=>apply(defaults);
$("export").onclick=()=>{const a=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify(read(),null,2)],{type:"application/json"}));a.href=url;a.download="sesuite-ide-theme.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$("import").onclick=()=>$("file").click();
$("file").onchange=async()=>{try{const f=$("file").files[0];if(!f)return;if(f.size>65536)throw Error("JSON grande demais.");const s=JSON.parse(await f.text());if(!s||Array.isArray(s)||typeof s!=="object")throw Error("JSON inválido.");apply(s);$("status").textContent="Tema importado. Salve para aplicar.";}catch(e){$("status").textContent=e.message;}finally{$("file").value="";}};
