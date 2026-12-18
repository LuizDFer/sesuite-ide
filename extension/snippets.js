(function (root) {
  "use strict";
  const valid = v => typeof v === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v);
  const quote = v => {
    if (typeof v !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(v)) throw new Error("Identificador inválido: " + v);
    return "'" + v + "'";
  };
  const str = v => v == null ? "" : String(v);
  function rect(item) {
    const r = ["vlposx","vlposy","vlwidth","vlheight"].map(k =>
      item[k] == null || item[k] === "" || !Number.isFinite(Number(item[k])) ? NaN : Number(item[k]));
    return r.every(Number.isFinite) && r[2] > 0 && r[3] > 0 ? r : null;
  }
  function within(a,b) {
    return a && b && a[0] >= b[0] && a[1] >= b[1] && a[0]+a[2] <= b[0]+b[2] &&
      a[1]+a[3] <= b[1]+b[3] && b[2]*b[3] > a[2]*a[3];
  }
  function normalize(form, revision) {
    if (!form?.itemList || !form?.formData) throw new Error("Catálogo incompleto.");
    const versions = Object.values(form.formData);
    if (versions.length !== 1 || versions[0]?.oid !== revision) throw new Error("Revisão divergente.");
    const cols = new Map(Object.values(form.AttListData || {}).map(x=>[str(x.oidattrmodel),str(x.idname)]));
    const refs = new Map(Object.values(form.referenceList || {}).map(x=>[str(x.oid),str(x.idname)]));
    const items = Object.entries(form.itemList).map(([oid,x])=>({
      oid, id:str(x.idstruct), label:str(x.nmlabel), type:str(x.fgtype), required:str(x.fgrequired)==="1",
      hidden:str(x.fghidden)==="1", column:cols.get(str(x.oidattributemodel))||"",
      reference:refs.get(str(x.oidreference))||"", refcol:cols.get(str(x.oidattmodeltoview))||"", rect:rect(x)
    }));
    const groupItems = items.filter(x=>x.type==="7");
    const counts = new Map();
    for(const x of items) if(x.id) counts.set(x.id,(counts.get(x.id)||0)+1);
    if (groupItems.some(x=>!valid(x.id)||counts.get(x.id)!==1)) throw new Error("Fieldset sem identificador único.");
    for (const x of items) {
      const containers = groupItems.filter(g=>g!==x&&within(x.rect,g.rect)).sort((a,b)=>a.rect[2]*a.rect[3]-b.rect[2]*b.rect[3]);
      x.parent = containers.length && containers.every((g,i)=>i===0||within(containers[i-1].rect,g.rect)) ? containers[0].id : "";
    }
    return {
      revision, table:str(form.entityList?.[form.oidentity]?.idname),
      groups:groupItems, fields:items.filter(x=>x.column||x.reference),
      graphics:items.filter(x=>x.id&&counts.get(x.id)===1), buttons:items.filter(x=>x.type==="23"&&counts.get(x.id)===1)
    };
  }
  function normalizeProcess(doc,revision){
    const records=doc?.data?.PROCESS;
    if(!Array.isArray(records)||!records.length||records.length>100)throw Error("Modelo BPM inválido.");
    const matches=records.filter(p=>Object.values(p?.formAssocList||{}).some(list=>Array.isArray(list)&&list.some(f=>str(f?.oidrevisionform)===revision)));
    if(!revision||matches.length!==1)throw Error(matches.length>1?"Mais de um processo usa esta revisão. Contexto BPM ambíguo.":"O processo não está associado à revisão atual do formulário.");
    const p=matches[0],meta=p.processData?.pmactivity,items=Object.values(p.itemList||{}),activities=[];
    if(!meta?.idactivity||!p.activityList||items.length>10000)throw Error("Modelo BPM incompleto.");
    const safe=v=>typeof v==="string"&&v.length>0&&v.length<=200&&!/['";()\r\n\u0000-\u001f]/.test(v);
    for(const node of items){
      if(str(node?.fgtype)!=="1"||str(node.activitytype)==="1")continue;
      const rec=p.activityList[str(node.cdactivity)];
      if(!rec||!safe(rec.idactivity)||node.idactivity&&str(node.idactivity)!==rec.idactivity)continue;
      const name=safe(rec.nmactivity)?rec.nmactivity:safe(node.nmactivity)?node.nmactivity:"";
      activities.push({id:rec.idactivity,name});
    }
    if(!activities.length||new Set(activities.map(a=>a.id.toLowerCase())).size!==activities.length)throw Error("Identificadores BPM ausentes ou ambíguos.");
    return {process:{id:str(meta.idactivity),name:str(meta.nmactivity)},activities};
  }
  function decodeProcx(raw){
    const b=raw instanceof Uint8Array?raw:new Uint8Array(raw);
    if(b.length<7||b[0]!==0xac||b[1]!==0xed||b[2]!==0||b[3]!==5||![0x74,0x7c].includes(b[4]))throw Error("PROCX inválido.");
    const start=b[4]===0x74?7:13;
    if(b.length<start)throw Error("PROCX truncado.");
    let size=0;
    for(let i=5;i<start;i++){size=size*256+b[i];if(size>32*1024*1024)throw Error("PROCX grande demais.");}
    if(size!==b.length-start)throw Error("PROCX truncado ou inválido.");
    // Java modified UTF-8: decode UTF-16 code units, no Java object deserialization.
    let text="",chunk=[];
    for(let i=start;i<b.length;){
      const x=b[i++];let n;
      if(x>0&&x<0x80)n=x;
      else if((x&0xe0)===0xc0){const y=b[i++];if((y&0xc0)!==0x80||i>b.length)throw Error("Codificação PROCX inválida.");n=((x&31)<<6)|(y&63);if(n!==0&&n<128)throw Error("Codificação PROCX inválida.");}
      else if((x&0xf0)===0xe0){const y=b[i++],z=b[i++];if((y&0xc0)!==0x80||(z&0xc0)!==0x80||i>b.length)throw Error("Codificação PROCX inválida.");n=((x&15)<<12)|((y&63)<<6)|(z&63);if(n<2048)throw Error("Codificação PROCX inválida.");}
      else throw Error("Codificação PROCX inválida.");
      chunk.push(n);if(chunk.length===8192){text+=String.fromCharCode(...chunk);chunk=[];}
    }
    text+=String.fromCharCode(...chunk);return JSON.parse(text);
  }
  async function readProcessFile(file,revision){
    if(!file||file.size>16*1024*1024)throw Error("PROCX grande demais (limite de 16 MB).");
    const reader=file.stream().pipeThrough(new DecompressionStream("gzip")).getReader(),chunks=[];
    let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32*1024*1024)throw Error("PROCX descompactado grande demais.");chunks.push(value);}}
    finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    const raw=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
    return normalizeProcess(decodeProcx(raw),revision);
  }
  async function decodeSeform(buffer) {
    const bytes=new Uint8Array(buffer), dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const limit=32*1024*1024;
    if(bytes.length<22||bytes.length>limit)throw new Error("Arquivo ZIP vazio ou maior que 32 MiB.");
    let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)
      if(dv.getUint32(i,true)===0x06054b50 && i+22+dv.getUint16(i+20,true)===bytes.length){end=i;break;}
    if(end<0||dv.getUint16(end+4,true)||dv.getUint16(end+6,true)||dv.getUint16(end+8,true)!==1||dv.getUint16(end+10,true)!==1)
      throw new Error("ZIP deve conter um único arquivo e não usar múltiplos discos.");
    const cd=dv.getUint32(end+16,true), cdSize=dv.getUint32(end+12,true);
    if(cd+cdSize!==end||cd+46>end||dv.getUint32(cd,true)!==0x02014b50)throw new Error("Diretório ZIP inválido.");
    const flags=dv.getUint16(cd+8,true), method=dv.getUint16(cd+10,true);
    const size=dv.getUint32(cd+20,true), plain=dv.getUint32(cd+24,true), local=dv.getUint32(cd+42,true);
    if((flags&1)||plain>limit||size>limit||![0,8].includes(method))throw new Error("ZIP criptografado, grande ou compressão não suportada.");
    if(local+30>cd||dv.getUint32(local,true)!==0x04034b50)throw new Error("Cabeçalho ZIP inválido.");
    const start=local+30+dv.getUint16(local+26,true)+dv.getUint16(local+28,true);
    if(start+size>cd)throw new Error("Dados ZIP truncados.");
    let raw=bytes.slice(start,start+size);
    if(method===8) {
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const chunks=[];let total=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit||total>plain)throw new Error("Limite de descompressão excedido.");chunks.push(value);}}
      finally{await reader.cancel().catch(()=>{});}
      raw=new Uint8Array(total);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
    }
    if(raw.length!==plain)throw new Error("Tamanho ZIP divergente.");
    const encoded=new TextDecoder("utf-8",{fatal:true}).decode(raw).trim();
    const decoded=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decoded));
  }
  async function readFormFile(file,revision){
    if(!revision)throw Error("A revisão do editor não foi identificada.");
    if(!file||file.size>32*1024*1024)throw Error("SEFORM inválido ou maior que 32 MiB.");
    const doc=await decodeSeform(await file.arrayBuffer());
    const catalog=normalize(doc?.form,revision);
    if(!catalog.table)throw Error("SEFORM sem tabela identificada.");
    return catalog;
  }
  const actions = {
    hide: ["Ocultar,Desabilitar","Desabilitar,Não requerido,Ocultar,Recarregar"],
    disable: ["Exibir,Desabilitar","Desabilitar,Não requerido,Exibir,Recarregar"],
    enable: ["Exibir,Habilitar","Exibir,Habilitar,Recarregar"],
    require: ["Exibir,Habilitar","Exibir,Habilitar,Requerido,Recarregar"]
  };
  const commands = ["hide","show","disable","enable","require"];
  function pair(id, action) {
    const [graphic,group] = actions[action==="show"?"disable":action];
    return "x = ACAOITEMGRAFICO("+quote(id)+";'"+graphic+"';'') E ACAOGRUPO("+quote(id)+";'"+group+"';'')";
  }
  function candidate(cat, group) {
    const descendant = f => {
      let p=f.parent;
      const seen=new Set();
      while(p&&!seen.has(p)){if(p===group.id)return true;seen.add(p);p=cat.groups.find(g=>g.id===p)?.parent;}
      return false;
    };
    const eligible=cat.fields.filter(f=>descendant(f)&&f.required&&!f.hidden&&
      (f.type==="1"?f.reference&&f.refcol:["3","14","15","17"].includes(f.type)&&f.column&&!f.reference));
    const rank=f=>(f.type==="1"?100:0)+(f.parent===group.id?0:20)-
      (/executor|solicitante|data|hora/i.test(f.column+" "+f.label)?5:0);
    return eligible.sort((a,b)=>rank(a)-rank(b)||a.oid.localeCompare(b.oid))[0];
  }
  function generate(cat, cmd) {
    if(!commands.includes(cmd)) throw new Error("Snippet não disponível.");
    if(!cat?.groups?.length) throw new Error("Nenhum fieldset confirmado. Ctrl+K > Carregar contexto do formulário (SEFORM).");
    if(cmd!=="show")return cat.groups.map(g=>pair(g.id,cmd)).join("\n");
    if(!cat.table||!cat.fields?.length)throw Error("Metadados de tabela/campos ausentes. Ctrl+K > Carregar contexto do formulário (SEFORM).");
    const missing=[], lines=[];
    for(const g of cat.groups){
      const f=candidate(cat,g);
      if(!f){missing.push(g.id);continue;}
      if(!valid(g.id))throw new Error("Variável inválida: "+g.id);
      const expression=f.type==="1"
        ?"VALORLISTA("+[cat.table,f.reference,f.refcol].map(quote).join(";")+")"
        :"VALORCAMPO("+[cat.table,f.column].map(quote).join(";")+")";
      lines.push(g.id+" = "+expression+"\nSE("+g.id+" <> '')\n    "+pair(g.id,"show")+"\nFIM");
    }
    if(missing.length)throw new Error("Sem campo obrigatório associado: "+missing.join(", ")+". Nada foi inserido.");
    return lines.join("\n\n");
  }
  root.SESnippets={normalize,normalizeProcess,decodeProcx,readProcessFile,decodeSeform,readFormFile,generate,pair,candidate,commands};
  if(typeof module!=="undefined")module.exports=root.SESnippets;
})(globalThis);
