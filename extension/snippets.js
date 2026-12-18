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
  function pair(id, action) {
    const group = action==="hide" ? "Desabilitar,Não requerido,Ocultar,Recarregar" : "Desabilitar,Não requerido,Exibir,Recarregar";
    const graphic = action==="hide" ? "Ocultar,Desabilitar" : "Exibir,Desabilitar";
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
    if(!["hide","show","disable"].includes(cmd)) throw new Error("Snippet não disponível.");
    if(!cat?.groups?.length) throw new Error("Nenhum fieldset confirmado.");
    if(cmd!=="show")return cat.groups.map(g=>pair(g.id,cmd)).join("\n");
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
  root.SESnippets={normalize,generate,pair,candidate};
  if(typeof module!=="undefined")module.exports=root.SESnippets;
})(globalThis);
