// Metadados do formulário e do processo. Origem: SESuite Autocomplete 0.2.0.
(function (root) {
  "use strict";
  const TYPES = {
    "1": "list", "2": "checkbox", "3": "text", "6": "radio", "7": "fieldset",
    "10": "label", "13": "image", "14": "date", "15": "time", "16": "grid",
    "17": "textarea", "23": "button"
  };
  const clean = v => v == null ? "" : String(v).trim();
  const safe = v => /^[A-Za-z0-9_.-]{1,128}$/.test(v);
  const entries = v => v && typeof v === "object" ? Object.entries(v) : [];
  const unique = list => [...new Set(list)];
  const flag = value => clean(value)==="1" ? true : clean(value)==="2" ? false : null;
  function box(x) {
    const values = ["vlposx","vlposy","vlwidth","vlheight"].map(k=>clean(x[k]));
    const fallback = ["cafeX","cafeY","cafeWidth","cafeHeight"].map(k=>clean(x[k]));
    for (const parts of [values,fallback]) {
      if (parts.some(v=>!v)) continue;
      const [left,top,width,height] = parts.map(Number);
      if ([left,top,width,height].every(Number.isFinite) && width>0 && height>0)
        return {left,top,right:left+width,bottom:top+height,area:width*height};
    }
    return null;
  }
  function mapping(list,oidKey) {
    const map=new Map(),conflict=new Set();
    for(const [key,x] of entries(list)) {
      const oid=clean(x?.[oidKey]||key), name=clean(x?.idname);
      if(!safe(oid)||!safe(name))continue;
      if(map.has(oid)&&map.get(oid)!==name)conflict.add(oid);
      map.set(oid,name);
    }
    for(const oid of conflict)map.delete(oid);
    return map;
  }
  // Referências entre itens: propriedade cujo valor é o OID de outro item da mesma fonte. Só
  // estrutura (identidade), nunca nome ou posição; quem decide se é relação de pai é structure().
  function links(raw,oids,prefix,own) {
    const out={};
    for(const [k,v] of entries(raw)) {
      const ref=clean(v);
      if(!["string","number"].includes(typeof v)||!ref||ref===own||k==="oid"||!oids.has(ref))continue;
      out[prefix+k]=ref;
    }
    return out;
  }
  // Normalização
  function normalizeExport(doc) {
    const f = doc?.form;
    if (!f || !f.itemList || typeof f.itemList !== "object" || !f.formData)
      throw new Error("Export inválido: form/itemList/formData ausentes.");
    const revs = entries(f.formData).map(([,v])=>v);
    if (revs.length !== 1) throw new Error("Export precisa identificar uma única revisão.");
    const rev = revs[0];
    if (!rev?.oid) throw new Error("Revisão sem OID.");
    const cols = mapping(f.AttListData,"oidattrmodel");
    const refs = mapping(f.referenceList,"oid");
    const oids = new Set(entries(f.itemList).map(([oid,x])=>clean(x?.oid||oid)));
    const items = entries(f.itemList).map(([oid,x])=>({
      oid:clean(x.oid || oid), id:clean(x.idstruct), label:clean(x.nmlabel), type:clean(x.fgtype),
      column:cols.get(clean(x.oidattributemodel)) || "",
      reference:refs.get(clean(x.oidreference)) || "",
      attrOid:clean(x.oidattributemodel),refOid:clean(x.oidreference),
      refCol:cols.get(clean(x.oidattmodeltoview)) || "",viewOid:clean(x.oidattmodeltoview),
      required:flag(x.fgrequired),hidden:flag(x.fghidden),box:box(x),
      links:{...links(x,oids,"e:",clean(x.oid||oid)),...prefixed(x.links,oids,"e:")}
    }));
    // Formulário responsivo: posições não são do layout absoluto; não servem para associar.
    return {source:"export", revision:clean(rev.oid), entity:clean(f.oidentity),
      table:clean(f.entityList?.[f.oidentity]?.idname), responsive:flag(rev.fgresponsiveform)===true, items};
  }
  // Referências já resolvidas na página (objeto do designer, OID ou elemento que contém o outro).
  function prefixed(list,oids,prefix) {
    const out={};
    for(const [k,v] of entries(list))if(/^[#A-Za-z0-9_$-]{1,64}$/.test(k)&&oids.has(clean(v)))out[prefix+k]=clean(v);
    return out;
  }
  function normalizeDesigner(raw) {
    if (!raw || !Array.isArray(raw.items)) throw new Error("cafeItems indisponível.");
    const oids = new Set(raw.items.map(x=>clean(x?.oid)).filter(Boolean));
    return {source:"designer",revision:clean(raw.revision), entity:clean(raw.entity),
      table:"", items:raw.items.map(x=>({oid:clean(x.oid),id:clean(x.idstruct),links:prefixed(x.links,oids,"d:"),
        label:clean(x.nmlabel || x.cafeName),type:clean(x.fgtype),
        column:"",reference:"",attrOid:clean(x.oidattributemodel),refOid:clean(x.oidreference),
        refCol:"",viewOid:clean(x.oidattmodeltoview),required:flag(x.fgrequired)??(typeof x.cafeRequired==="boolean"?x.cafeRequired:null),
        hidden:flag(x.fghidden)??(typeof x.cafeHidden==="boolean"?x.cafeHidden:null),box:box(x)}))};
  }
  function reconcile(a,b) {
    if (!a && !b) throw new Error("Nenhuma fonte disponível.");
    // Uma fonte só: o export salvo (ou o designer) é a única evidência de layout que existe.
    if (!a || !b) return {...(a||b), warnings:[a?"Sem conferência do designer.":"Designer sem tabela/colunas confirmadas; use IDs de grupos."]};
    if (!a.revision || !b.revision || a.revision !== b.revision) {
      return {...a, warnings:["Revisões não coincidem ou não identificadas; fontes não combinadas."]};
    }
    if (a.entity && b.entity && a.entity !== b.entity)
      return {...a, warnings:["Entidades não coincidem; fontes não combinadas."]};
    const warnings = [], used = new Set(), result = [];
    for (const x of b.items) {
      let candidates = x.oid ? a.items.filter(y=>y.oid===x.oid) : [];
      if (!candidates.length && x.id) candidates = a.items.filter(y=>y.id===x.id && y.type===x.type);
      const y = candidates.length===1 ? candidates[0] : null;
      if (y && !used.has(y)) {
        used.add(y);
        if (y.type !== x.type || (y.id && x.id && y.id !== x.id)) {
          warnings.push("Item divergente: "+(x.id||x.oid)); continue;
        }
        if ((y.attrOid && x.attrOid && x.attrOid !== y.attrOid) ||
            (y.refOid && x.refOid && x.refOid !== y.refOid) ||
            (y.viewOid && x.viewOid && x.viewOid !== y.viewOid)) {
          warnings.push("Atributo diverge: "+(x.id||x.oid));
          result.push({...x,column:"",reference:"",refCol:"",links:{...y.links,...x.links}}); continue;
        }
        result.push({...y,...x,id:x.id||y.id,label:x.label||y.label,
          column:y.column,reference:y.reference,refCol:y.refCol,
          attrOid:x.attrOid||y.attrOid,refOid:x.refOid||y.refOid,viewOid:x.viewOid||y.viewOid,
          required:x.required??y.required,hidden:x.hidden??y.hidden,box:x.box||y.box,links:{...y.links,...x.links}});
      } else {
        warnings.push("Item apenas no designer: "+(x.id||x.oid||"(sem ID)"));
        result.push(x);
      }
    }
    // Designer da mesma revisão é o layout atual. O que só está no export salvo continua no catálogo
    // (pode existir na tabela, e o designer pode estar incompleto), mas sem uso confirmado no formulário.
    for (const y of a.items) if (!used.has(y)) {
      warnings.push("Item apenas no export salvo: "+(y.id||y.oid));
      result.push({...y,placed:false});
    }
    return {source:"cruzado",revision:a.revision,entity:a.entity,table:a.table,responsive:a.responsive,items:result,warnings};
  }
  // Associação espacial do designer clássico: menor quadro que contém o centro.
  const inside = (a,b) => a.left>=b.left && a.top>=b.top && a.right<=b.right && a.bottom<=b.bottom;
  function associate(item,panels) {
    const b=item.box;
    if(!b)return [];
    const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;
    const candidates=panels.filter(p=>p!==item&&p.box&&p.box.area>b.area&&
      (item.type==="7"?inside(b,p.box):x>=p.box.left&&x<=p.box.right&&y>=p.box.top&&y<=p.box.bottom))
      .sort((a,b)=>a.box.area-b.box.area);
    if(candidates.some((p,i)=>i>0&&(!inside(candidates[i-1].box,p.box)||candidates[i-1].box.area===p.box.area)))return [];
    return candidates.map(p=>p.id);
  }
  // Pai estrutural: uma referência que forma árvore (sem ciclos), aponta só para contêineres (nunca
  // para um campo de dado, botão, rótulo ou imagem) e liga ao menos um item a um fieldset. Designer
  // (layout atual) antes do export salvo; referências da mesma fonte que discordam anulam a fonte.
  const LEAF = new Set(["1","2","3","6","10","13","14","15","17","23"]);
  function structure(items) {
    const byOid=new Map();
    for(const x of items) if(x.oid) byOid.set(x.oid,byOid.has(x.oid)?null:x);
    const chains=key=>{
      const out=new Map();let linked=false;
      for(const x of items){
        const ids=[],seen=new Set([x]);
        for(let p=byOid.get(x.links?.[key]);p;p=byOid.get(p.links?.[key])){
          if(seen.has(p)||LEAF.has(p.type))return null;
          seen.add(p);
          if(p.type==="7"){ids.push(p.id);if(x.type!=="7")linked=true;}
        }
        if(x.links?.[key]&&!byOid.get(x.links[key]))return null;
        out.set(x,ids);
      }
      return linked?out:null;
    };
    for(const prefix of ["d","e"]){
      const keys=unique(items.flatMap(x=>Object.keys(x.links||{}))).filter(k=>k.startsWith(prefix));
      const found=keys.map(chains).filter(Boolean);
      if(!found.length)continue;
      const same=found.every(m=>items.every(x=>JSON.stringify(m.get(x))===JSON.stringify(found[0].get(x))));
      return same?found[0]:"ambiguous";
    }
    return null;
  }
  // Catálogo
  function catalog(meta) {
    const index = meta.items;
    const count = new Map();
    for (const x of index) if(x.id) count.set(x.id,(count.get(x.id)||0)+1);
    const group = index.filter(x=>x.type==="7" && safe(x.id) && count.get(x.id)===1);
    // Moldura só de fieldset presente no layout; fieldset removido não captura campos.
    const panels = index.filter(x=>x.type==="7"&&x.placed!==false);
    const tree = structure(index.filter(x=>x.placed!==false));
    const parentsOf = x => x.placed===false ? [] : tree instanceof Map ? tree.get(x)||[] :
      tree || meta.responsive ? [] : associate(x,panels);
    const graphics=index.filter(x=>["7","10","13","16","23"].includes(x.type)&&safe(x.id)&&count.get(x.id)===1);
    const buttons = index.filter(x=>x.type==="23" && safe(x.id) && count.get(x.id)===1);
    const fields = new Map(),bindings=[];
    for (const x of index) {
      if (["7","10","13","16","23"].includes(x.type)) continue;
      const key = x.column || x.reference;
      if(safe(key)) {
        const item={...x,key,parents:parentsOf(x).filter(id=>group.some(g=>g.id===id)),
          association:x.placed===false?"":tree instanceof Map?"estrutura":tree||meta.responsive?"":"posição"};
        bindings.push(item);
        const existing = fields.get(key);
        if (!existing) fields.set(key,item);
        else if(existing.type!==x.type || (x.attrOid && existing.attrOid && x.attrOid!==existing.attrOid) ||
          (x.refOid && existing.refOid && x.refOid!==existing.refOid))
          fields.set(key,{...existing,ambiguous:true});
        else if(existing.placed===false&&item.placed!==false)fields.set(key,item); // vale a ocorrência do layout
        else if(item.placed===false&&existing.placed!==false)continue;
        else fields.set(key,{...existing,parents:unique([...existing.parents,...item.parents]),
          required:existing.required===true||item.required===true?true:existing.required??item.required,
          hidden:existing.hidden===true&&item.hidden===true});
      }
    }
    const warnings=[...(meta.warnings||[])];
    if(tree==="ambiguous")warnings.push("Referências estruturais divergentes; campos sem fieldset confirmado.");
    if(!tree&&meta.responsive)warnings.push("Formulário responsivo sem estrutura de fieldsets; posições não são usadas.");
    for(const x of index) if(x.type==="7" && (!safe(x.id)||count.get(x.id)!==1))
      warnings.push("Fieldset sem ID válido/único: "+(x.label||x.oid));
    return {source:meta.source,revision:meta.revision,table:meta.table,
      groups:group,graphics,buttons,fields:[...fields.values()].filter(x=>!x.ambiguous),
      groupFields:bindings.filter(x=>!fields.get(x.key)?.ambiguous),warnings};
  }
  // Leitura do export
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
  // Contexto BPM e arquivos locais
  function normalizeProcess(doc,revision){
    const records=doc?.data?.PROCESS;
    if(!Array.isArray(records)||!records.length||records.length>100)throw Error("Modelo BPM inválido.");
    const matches=records.filter(p=>Object.values(p?.formAssocList||{}).some(list=>Array.isArray(list)&&list.some(f=>clean(f?.oidrevisionform)===revision)));
    if(!revision||matches.length!==1)throw Error(matches.length>1?"Mais de um processo usa esta revisão. Contexto BPM ambíguo.":"O processo não está associado à revisão atual do formulário.");
    const p=matches[0],meta=p.processData?.pmactivity,items=Object.values(p.itemList||{}),activities=[];
    if(!meta?.idactivity||!p.activityList||items.length>10000)throw Error("Modelo BPM incompleto.");
    const safe=v=>typeof v==="string"&&v.length>0&&v.length<=200&&!/['";()\r\n\u0000-\u001f]/.test(v);
    for(const node of items){
      if(clean(node?.fgtype)!=="1"||clean(node.activitytype)==="1")continue;
      const rec=p.activityList[clean(node.cdactivity)];
      if(!rec||!safe(rec.idactivity)||node.idactivity&&clean(node.idactivity)!==rec.idactivity)continue;
      const name=safe(rec.nmactivity)?rec.nmactivity:safe(node.nmactivity)?node.nmactivity:"";
      activities.push({id:rec.idactivity,name});
    }
    if(!activities.length||new Set(activities.map(a=>a.id.toLowerCase())).size!==activities.length)throw Error("Identificadores BPM ausentes ou ambíguos.");
    return {process:{id:clean(meta.idactivity),name:clean(meta.nmactivity)},activities};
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
  async function readFormFile(file,revision){
    if(!revision)throw Error("A revisão do editor não foi identificada.");
    if(!file||file.size>32*1024*1024)throw Error("SEFORM inválido ou maior que 32 MiB.");
    const form=normalizeExport(await decodeSeform(await file.arrayBuffer()));
    if(form.revision!==revision)throw Error("Revisão divergente.");
    if(!form.table)throw Error("SEFORM sem tabela identificada.");
    return catalog(form);
  }
  const core={normalizeExport,normalizeDesigner,reconcile,catalog,decodeSeform,normalizeProcess,decodeProcx,readProcessFile,readFormFile,TYPES};
  root.SECatalog=core;
  if(typeof module!=="undefined")module.exports=core;
})(globalThis);
