// Comandos expandidos com Tab. Regras do SESuite Smart Tools 0.5.0; em "campo:", as mesmas ações da
// tabela de comandos dele, iguais às opções do autocomplete (language.js, actionPresets).
(function (root) {
  "use strict";
  const safe = v => /^[A-Za-z0-9_.-]{1,128}$/.test(v);
  const unique = list => [...new Set(list)];
  const quote = s => {
    if (!safe(s)) throw new Error("Identificador inválido: "+s);
    return "'"+s+"'";
  };
  const readValue = (cat,f) => {
    if(f.type==="1" && safe(f.reference) && safe(f.refCol))
      return "VALORLISTA("+[cat.table,f.reference,f.refCol].map(quote).join(";")+")";
    if(["3","14","15","17"].includes(f.type) && safe(f.column) && !f.refOid)
      return "VALORCAMPO("+[cat.table,f.column].map(quote).join(";")+")";
    return "";
  };
  // Só campos com uso confirmado no layout e fieldset associado; sem isso o fieldset fica sinalizado.
  function candidates(cat,id) {
    if(!safe(cat.table)||cat.groups.find(g=>g.id===id)?.placed===false)return [];
    const valid=(cat.groupFields||cat.fields).filter(f=>f.placed!==false&&f.hidden!==true&&f.parents?.includes(id)&&readValue(cat,f));
    const rank=f=>(f.parents[0]===id?0:20)-(/executor|solicitante|data|hora/i.test(f.label+" "+f.key)?5:0);
    valid.sort((a,b)=>rank(a)-rank(b)||a.key.localeCompare(b.key));
    const scalar=valid.filter(f=>f.type!=="1"),lists=valid.filter(f=>f.type==="1");
    const required=scalar.find(f=>f.required===true)||lists.find(f=>f.required===true);
    return required?[required]:[...new Map((scalar.length?scalar:lists).map(f=>[readValue(cat,f),f])).values()].slice(0,5);
  }
  function block(id,fs,cat,action,used) {
    const base=/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)?id:"se_"+id.replace(/[^A-Za-z0-9_]/g,"_");
    const lines=[],variables=[];
    for(const f of fs){
      const expr=readValue(cat,f);
      if(!expr)throw Error("Campo sem leitura confirmada: "+f.key);
      let name=base,n=2;
      while(used.has(name.toLowerCase()))name=base+"_"+n++;
      used.add(name.toLowerCase());variables.push(name);lines.push(name+" = "+expr);
    }
    const condition=variables.map(name=>name+" <> ''").join(" OU ");
    return [...lines,"SE("+condition+")","    "+action,"FIM"].join("\n");
  }
  // Regras
  function plan(cat, raw, selected) {
    const tokens = raw.trim().split(/\s+/);
    const command = tokens.shift()?.toLowerCase();
    if (!cat || !Array.isArray(cat.groups)) throw new Error("Capture os metadados primeiro.");
    const field = k => {
      const f=cat.fields.find(x=>x.key===k);
      if(!f) throw new Error("Campo/relacionamento não confirmado: "+k);
      return f;
    };
    const group = k => {
      if(!cat.groups.some(g=>g.id===k)) throw new Error("Fieldset não confirmado: "+k);
      return k;
    };
    function groupLine(id, action) {
      const ops = {
        hide: "Desabilitar,Não requerido,Ocultar,Recarregar",
        show: "Desabilitar,Não requerido,Exibir,Recarregar",
        disable: "Desabilitar,Não requerido,Exibir,Recarregar",
        enable: "Exibir,Habilitar,Recarregar",
        require: "Exibir,Habilitar,Requerido,Recarregar"
      };
      const graphic = {
        hide: "Ocultar,Desabilitar",
        show: "Exibir,Desabilitar",
        disable: "Exibir,Desabilitar",
        enable: "Exibir,Habilitar",
        require: "Exibir,Habilitar"
      };
      const item = `ACAOITEMGRAFICO(${quote(id)};'${graphic[action]}';'')`;
      const groupAction = `ACAOGRUPO(${quote(id)};'${ops[action]}';'')`;
      return `x = ${item} E ${groupAction}`;
    }
    function fieldLine({key: col, type}, action) {
      quote(col);
      const args = Array(9).fill("");
      // Habilitar, desabilitar, requerido, não requerido, exibir, ocultar, limpar, recarregar
      const positions = {hide: [1,3,5,7], show: [1,3,4,7], disable: [1,3,4,7], enable: [0,4,7], require: [0,2,4,7]};
      for (const position of positions[action]) if (position !== 7 || type !== "1") args[position] = col; // Lista não recarrega.
      return `x = ACAO(${args.map(x => "'" + x + "'").join(";")})`;
    }
    if (["hide", "show", "disable", "enable", "require"].includes(command)) {
      const targets = unique(tokens.length ? tokens : selected ?? cat.groups.map(g => g.id));
      if (!targets.length) throw new Error("Selecione ao menos um fieldset.");
      if(command==="show"){
        const missing=[],fallback=[],lines=[],used=new Set();
        // Reserve IDs of the other fieldsets so fallback variables cannot collide.
        for(const t of targets){
          if(t.startsWith("campo:")){lines.push(fieldLine(field(t.slice(6)),command));continue;}
          const id=group(t),fs=candidates(cat,id);
          if(!fs.length){missing.push(id);continue;}
          if(fs[0].required!==true)fallback.push(id);
          const reserved=new Set(cat.groups.filter(g=>g.id!==id).map(g=>g.id.toLowerCase()));
          const local=new Set([...used,...reserved]);
          lines.push(block(id,fs,cat,groupLine(id,"show"),local));
          for(const key of local)if(!reserved.has(key))used.add(key);
        }
        if(!lines.length)throw Error("Sem campos associados com tabela/coluna confirmadas: "+missing.join(", ")+". Verifique a captura.");
        return {code:lines.join("\n\n"),missing,fallback};
      }
      return targets.map(t => t.startsWith("campo:")
        ? fieldLine(field(t.slice(6)), command)
        : groupLine(group(t), command)).join("\n");
    }
    if(command==="value") {
      if(tokens.length!==1)throw new Error("Use: value <coluna>");
      const f=field(tokens[0]);
      const expression=readValue(cat,f);
      if(!expression)throw Error("Campo sem leitura confirmada: "+f.key);
      return "seValor = "+expression;
    }
    if(command==="filled" || command==="show-filled") {
      if(tokens.length<2)throw new Error("Use: filled <fieldset> <coluna> [coluna ...]. Associação precisa ser revisada.");
      const id=group(tokens.shift());
      const fs=unique(tokens).map(field);
      return block(id,fs,cat,groupLine(id,"show"),new Set());
    }
    if(command==="load") {
      if(tokens.length)throw new Error("Use: load");
      const ids=["btnOcultar","btnExibirPreenchidos","btnDesabilitar"];
      for (const id of ids) if(!cat.buttons.some(b=>b.id===id))throw new Error("Botão não encontrado: "+id);
      return ["x = EXECUTESCRIPT('btnOcultar';'Clique')","x = EXECUTESCRIPT('btnExibirPreenchidos';'Clique')",
        "seAtividade = ATIVIDADE('Identificador')","SE(seAtividade = '')",
        "    x = EXECUTESCRIPT('btnDesabilitar';'Clique')","FIM"].join("\n");
    }
    throw new Error("Comando não reconhecido.");
  }
  function generate(cat,raw,selected) {
    const result=plan(cat,raw,selected);
    if(typeof result==="string")return result;
    if(result.missing.length)throw Error("Fieldsets sem leitura confirmada: "+result.missing.join(", "));
    return result.code;
  }
  const pattern=/^(?:hide|show|disable|enable|require|value|filled|show-filled|load)(?:\s+[^\n]*)?$/i;
  root.SESnippets={generate,plan,pattern};
  if(typeof module!=="undefined")module.exports=root.SESnippets;
})(globalThis);
