const $=id=>document.getElementById(id);
const textarea=$("formula"), dialog=$("nativeDialog");
const group=(id,label,x,y,w,h)=>({idstruct:id,nmlabel:label,fgtype:"7",vlposx:x,vlposy:y,vlwidth:w,vlheight:h});
const field=(id,label,attr,x,y,type="3")=>({idstruct:id,nmlabel:label,oidattributemodel:attr,fgtype:type,fgrequired:"1",vlposx:x,vlposy:y,vlwidth:150,vlheight:24});
const form={formData:{rev:{oid:"rev"}},oidentity:"e",entityList:{e:{idname:"solicitacao"}},AttListData:{
  a:{oidattrmodel:"a",idname:"nomeSolicitante"},b:{oidattrmodel:"b",idname:"executorConfeccao"},c:{oidattrmodel:"c",idname:"dataValidacao"}
},itemList:{g1:group("fdSolicitacao","Solicitação",0,0,400,100),g2:group("fdConfeccao","Confecção",0,130,400,100),g3:group("fdValidacao","Validação",0,260,400,180),g4:group("fdComplemento","Complemento",10,315,350,100),f1:field("iptNome","Solicitante","a",15,25),f2:field("iptExecutor","Executor","b",15,150),f3:field("iptData","Data","c",25,340,"14"),
b1:{idstruct:"btnOcultar",fgtype:"23"},b2:{idstruct:"btnExibirPreenchidos",fgtype:"23"},b3:{idstruct:"btnDesabilitar",fgtype:"23"}}};
const catalog=SESnippets.normalize(form,"rev");
const lab={delay:30,fail:false,truncate:false,saveCount:0,stored:textarea.value,catalog,form};
window.lab=lab;
const native=SEBridge.nativeTextarea(textarea);
const originalWrite=native.write;
native.write=code=>originalWrite(lab.truncate?code.slice(0,-1):code);
native.save=async close=>{lab.saveCount++;await new Promise(r=>setTimeout(r,lab.delay));if(lab.fail)return {ok:false,error:"Servidor simulado indisponível."};lab.stored=textarea.value;return {ok:true,closed:close};};
native.validate=async()=>{await new Promise(r=>setTimeout(r,lab.delay));return {ok:!lab.fail,error:"Compilador simulado recusou."};};
native.dialog=async ({from,name})=>{
  const text=textarea.value, end=text.indexOf(")",from)+1;
  if(end<=from)return {ok:false,error:"Função incompleta."};
  $("dialogValue").value=text.slice(from,end);
  dialog.showModal();
  return new Promise(resolve=>{
    const done=ok=>{dialog.close();$("confirm").onclick=null;$("cancel").onclick=null;dialog.oncancel=null;if(ok)textarea.value=text.slice(0,from)+$("dialogValue").value+text.slice(end);resolve({ok:true,cancelled:!ok});};
    $("confirm").onclick=()=>done(true);$("cancel").onclick=()=>done(false);dialog.oncancel=e=>{e.preventDefault();done(false);};
  });
};
$("start").onclick=()=>SEIDE.mount(textarea,{native,catalog});
$("nativeSave").onclick=()=>native.save(false);
$("start").click();
