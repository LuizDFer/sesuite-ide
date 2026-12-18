(function (root) {
  "use strict";
  const definitions = {
    ACAOGRUPO:["Formulário",["grupo","ops","texto"]],
    ACAOITEMGRAFICO:["Formulário",["grafico","grafops","texto"]],
    ACAO:["Formulário",["habilitar","desabilitar","requerido","opcional","exibir","ocultar","limpar","recarregar","preencher"]],
    VALORCAMPO:["Formulário",["tabela","coluna"]],
    VALORLISTA:["Formulário",["tabela","referencia","refcol"]],
    EXECUTESCRIPT:["Formulário",["botao","evento"]],
    ATIVIDADE:["Processo",["atividade"]],
    INICIADOR:["Processo",["usuario"]], SOLICITANTE:["Processo",["usuario"]],
    USUARIOLOGADO:["Usuário",["usuario"]],
    IDENTIFICADORSESUITE:["Processo",[]], TITULOPROCESSO:["Processo",[]],
    HOJE:["Data e hora",[]], HORASERVIDOR:["Data e hora",[]],
    DIA:["Data e hora",["expr"]], MES:["Data e hora",["expr"]], ANO:["Data e hora",["expr"]],
    ANTES:["Data e hora",["expr","expr"]], DEPOIS:["Data e hora",["expr","expr"]],
    DATAIGUAL:["Data e hora",["expr","expr"]], DIASENTRE:["Data e hora",["expr","expr"]],
    TEXTOPARANUMERO:["Conversão",["expr"]],
    ALERT:["Mensagem",["texto"]], CONFIRM:["Mensagem",["texto"]],
    QUERYEXECUTE:["Consulta",["texto","texto"]],
    HABILITARACAOGRID:["Formulário",["grid","gridops"]], DESABILITARACAOGRID:["Formulário",["grid","gridops"]]
  };
  const words=["SE","SENAO","FIM","RETORNO","VERDADEIRO","FALSO","E","OU","NULO"];
  const fields=["habilitar","desabilitar","requerido","opcional","exibir","ocultar","limpar","recarregar","preencher"];
  const fieldLabels=["Habilitar","Desabilitar","Requerido","Não requerido","Exibir","Ocultar","Limpar","Recarregar","Preencher"];
  const ops=["Exibir","Ocultar","Habilitar","Desabilitar","Requerido","Não requerido","Recarregar","Limpar"];
  const grafops=["Exibir","Ocultar","Habilitar","Desabilitar"];
  const gridops=["Incluir","Alterar","Excluir"];
  const presets={
    ops:["Exibir,Habilitar","Exibir,Habilitar,Recarregar","Exibir,Desabilitar","Desabilitar,Não requerido,Exibir,Recarregar","Desabilitar,Não requerido,Ocultar,Recarregar"],
    grafops:["Exibir,Habilitar","Exibir,Desabilitar","Ocultar,Desabilitar"],
    gridops:["Incluir,Alterar,Excluir"]
  };
  const opposed=[["Exibir","Ocultar"],["Habilitar","Desabilitar"],["Requerido","Não requerido"]];
  const plain=v=>typeof v==="string"&&v&&!/['";()\r\n]/.test(v);
  const equal=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  const none=()=>({prefix:"",values:[]});

  // Estrutura e navegação
  function template(name,cat){
    const def=definitions[name.toUpperCase()];
    if(!def)return null;
    name=name.toUpperCase();
    const slots=def[1].map(type=>type==="expr"?"":type==="tabela"&&plain(cat?.table)?"'"+cat.table+"'":"''");
    const text=name+"("+slots.join(";")+")";
    let index=0;
    if(def[1][0]==="tabela"&&slots[0]!=="''"&&slots.length>1)index=1;
    const cursor=slots.length?name.length+1+slots.slice(0,index).reduce((n,s)=>n+s.length+1,0)+(slots[index].startsWith("'")?1:0):text.length;
    return {text,cursor};
  }

  function scan(line){
    const calls=[],stack=[];
    let quote="",quoteStart=-1,comment=line.length;
    for(let i=0;i<line.length;i++){
      const c=line[i],n=line[i+1];
      if(quote){
        if(c==="\\"&&(n===quote||n==="\\")){i++;continue;}
        if(c===quote){
          if(n===quote){i++;continue;}
          quote="";quoteStart=-1;
        }
        continue;
      }
      if(c==="'"||c==='"'){quote=c;quoteStart=i;continue;}
      if(c==="/"&&n==="/"){comment=i;break;}
      if(c==="("){
        const m=/([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(line.slice(0,i));
        const call={name:m?.[1]?.toUpperCase()||"",start:m?.index??i,open:i,close:null,slots:[],next:i+1};
        stack.push(call);calls.push(call);
      }else if(c===";"&&stack.length){
        const call=stack.at(-1);call.slots.push({start:call.next,end:i});call.next=i+1;
      }else if(c===")"&&stack.length){
        const call=stack.pop();call.slots.push({start:call.next,end:i});call.close=i;
      }
    }
    for(const call of stack)call.slots.push({start:call.next,end:comment});
    return {calls,comment,quoteStart};
  }
  function context(line,pos=line.length,lex=scan(line)){
    if(pos>lex.comment)return null;
    const candidates=lex.calls.filter(c=>c.open<pos&&pos<=(c.close??lex.comment)).sort((a,b)=>b.open-a.open);
    const call=candidates[0];
    if(!call||!definitions[call.name])return null;
    const index=call.slots.findIndex(s=>pos>=s.start&&pos<=s.end);
    if(index<0)return null;
    const types=definitions[call.name][1];
    const type=types[index]||(call.name==="ACAO"&&index>=fields.length?"expr":null);
    return type?{call,index,type,slot:call.slots[index]}:null;
  }
  function bounds(line,slot){
    const raw=line.slice(slot.start,slot.end);
    const leading=raw.match(/^\s*/)[0].length;
    const trailing=raw.trimEnd().length;
    const start=slot.start+leading,end=slot.start+Math.max(leading,trailing);
    if(line[start]==="'"||line[start]==='"'){
      const closed=end>start+1&&line[end-1]===line[start];
      return {start:start+1,end:closed?end-1:end,quoted:true,closed};
    }
    return {start,end,quoted:false,closed:false};
  }
  function slotValue(line,slot){
    if(!slot)return "";
    const b=bounds(line,slot);return line.slice(b.start,b.end);
  }
  function move(line,pos,dir){
    const ctx=context(line,pos);
    if(!ctx||ctx.call.close===null)return null;
    const {call,index}=ctx;
    const target=index+dir;
    if(target<0)return {cursor:call.start};
    if(target<call.slots.length){
      const b=bounds(line,call.slots[target]);
      return {cursor:b.end};
    }
    // ACAO recebe uma variável por coluna de preenchimento. Não inventa os valores.
    if(call.name==="ACAO"&&call.slots.length>=fields.length){
      const selected=slotValue(line,call.slots[8]).split(",").filter(plain);
      const missing=selected.length-(call.slots.length-fields.length);
      if(missing>0){
        return {from:call.close,to:call.close,insert:";".repeat(missing),cursor:call.close+1};
      }
    }
    return {cursor:call.close+1};
  }

  // Sugestões contextuais
  function available(type,cat,vars,ctx,line){
    const values=(cat?.fields||[]);
    const col=values.map(x=>x.column);
    if(fields.includes(type))return values.map(x=>x.column||x.reference);
    if(type==="coluna"||type==="referencia"||type==="refcol"){
      const selected=slotValue(line,ctx.call.slots[0]);
      if(selected&&cat?.table&&!equal(selected,cat.table))return [];
    }
    return ({
      grupo:cat?.groups?.map(x=>x.id),
      grafico:cat?.graphics?.map(x=>x.id),
      coluna:col,
      referencia:values.map(x=>x.reference),
      refcol:values.filter(x=>equal(x.reference,slotValue(line,ctx.call.slots[1]))).map(x=>x.refcol),
      tabela:[cat?.table], botao:cat?.buttons?.map(x=>x.id), evento:["Clique"],
      grid:cat?.graphics?.filter(x=>String(x.type)==="16").map(x=>x.id),
      atividade:["Identificador","Nome"], usuario:["Nome","Login","Matrícula"],
      ops,grafops,gridops,expr:vars
    })[type]||[];
  }
  function compatible(existing,candidate){
    const added=candidate.split(",");
    const all=[...existing,...added];
    return new Set(all.map(v=>v.toLowerCase())).size===all.length&&
      !opposed.some(pair=>pair.every(v=>all.some(x=>equal(x,v))));
  }
  function filter(values,prefix,allowExact=false){
    return [...new Set(values.filter(v=>plain(v)&&v.toLowerCase().startsWith(prefix.toLowerCase())&&(allowExact||!equal(v,prefix))))].slice(0,100);
  }
  function suggest(line,cat,variables=[],pos=line.length){
    const lex=scan(line);
    if(pos>lex.comment)return none();
    const ctx=context(line,pos,lex);
    if(ctx){
      const {call,slot,type,index}=ctx,b=bounds(line,slot);
      if(pos!==b.end||pos<b.start)return none();
      // Em valores de texto e posições ainda incompletas, a escrita manual permanece livre.
      if(type!=="expr"&&!b.quoted)return none();
      if(type==="expr"&&b.quoted)return none();
      let raw=line.slice(b.start,pos);
      const multi=Object.hasOwn(presets,type)||fields.includes(type);
      const parts=multi?raw.split(","):[raw];
      const prefix=parts.pop()||"";
      const previous=parts.map(x=>x.trim()).filter(Boolean);
      let values=available(type,cat,variables,ctx,line);
      if(multi){
        const base=values.filter(plain);
        values=[...base,...(previous.length?[]:presets[type]||[])];
        values=values.filter(v=>compatible(previous,v));
        // Se a ação/coluna já existe por inteiro, oferecer o próximo valor com vírgula.
        const actual=base.find(v=>equal(v,prefix));
        if(actual&&compatible(previous,actual)){
          for(const next of base)if(compatible([...previous,actual],next))values.push(actual+","+next);
        }
      }
      const hint=call.name==="ACAO"?fieldLabels[index]||"Valor de preenchimento":"";
      return {prefix,values:filter(values,prefix),kind:"argument",from:pos-prefix.length,to:pos,multi,ctx,hint};
    }
    // Não completar dentro de comentários, texto literal ou chamada desconhecida.
    if(lex.calls.some(c=>c.name&&c.name!=="SE"&&c.open<pos&&pos<=(c.close??lex.comment)))return none();
    const before=line.slice(0,pos),after=line.slice(pos);
    const beforeLex=scan(before);
    if(beforeLex.comment<before.length||beforeLex.quoteStart>=0||/^[A-Za-z0-9_]/.test(after))return none();
    const m=/[A-Za-z_][A-Za-z0-9_]*$/.exec(before);
    if(!m)return none();
    const prefix=m[0],hasCall=/^\s*\(/.test(after);
    const values=filter([...Object.keys(definitions),...words,...variables],prefix,true)
      .filter(v=>!equal(v,prefix)||(definitions[v]&&!hasCall))
      .sort((a,b)=>Number(equal(b,prefix))-Number(equal(a,prefix)));
    return {prefix,values,kind:"name",from:pos-prefix.length,to:pos,hasCall};
  }
  function ghost(proposal,value,cat){
    if(proposal.kind==="name"&&definitions[value]&&!proposal.hasCall){
      return template(value,cat).text.slice(proposal.prefix.length);
    }
    return value.slice(proposal.prefix.length);
  }
  function accept(line,proposal,value,cat){
    if(!proposal?.values?.includes(value))return null;
    const {from,to}=proposal;
    if(proposal.kind==="name"&&definitions[value]&&!proposal.hasCall){
      const t=template(value,cat);return {from,to,insert:t.text,cursor:from+t.cursor};
    }
    let cursor=from+value.length;
    if(proposal.kind==="argument"&&!proposal.multi&&proposal.ctx.call.close!==null){
      const next=line.slice(0,from)+value+line.slice(to);
      const plan=move(next,cursor,1);
      if(plan&&!plan.insert)cursor=plan.cursor;
    }
    return {from,to,insert:value,cursor};
  }
  root.SELanguage={definitions,words,suggest,template,context,move,ghost,accept};
  if(typeof module!=="undefined")module.exports=root.SELanguage;
})(globalThis);
