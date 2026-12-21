(function(root){
  "use strict";
  if(root.SEIDE)return;
  const CM=root.SECodeMirror, L=root.SELanguage, S=root.SESnippets, C=root.SECatalog;
  const defaults={background:"#282a36",foreground:"#f8f8f2",keyword:"#ff79c6",function:"#50fa7b",string:"#f1fa8c",comment:"#6272a4",number:"#bd93f9",surface:"#21222c",selection:"#44475a",gutter:"#6272a4",accent:"#8be9fd",error:"#ff5555",match:"#3a3d4b",matchActive:"#5b5e70",fontSize:14,fontFamily:"Consolas",indentGuides:true,lines:true,autocomplete:true,snippets:true,arrowSuggestions:true,rightAccept:true,tabAccept:true,menu:true};
  function config(raw={}){
    const out={...defaults};
    for(const k of ["background","foreground","keyword","function","string","comment","number","surface","selection","gutter","accent","error","match","matchActive"])if(/^#[0-9a-f]{6}$/i.test(raw[k]))out[k]=raw[k];
    if(Number.isInteger(raw.fontSize)&&raw.fontSize>=11&&raw.fontSize<=25)out.fontSize=raw.fontSize;
    const font=fontFamily(raw.fontFamily);if(font)out.fontFamily=font;
    for(const k of ["indentGuides","lines","autocomplete","snippets","arrowSuggestions","rightAccept","tabAccept","menu"])if(typeof raw[k]==="boolean")out[k]=raw[k];
    return out;
  }
  const MONO='Consolas,"Cascadia Mono","DejaVu Sans Mono",monospace';
  // Só nomes de fontes instaladas: sem url(), @font-face ou outro CSS, então nada é baixado.
  // A lista padrão fica atrás como alternativa, e Consolas continua sendo o padrão.
  function fontFamily(raw){
    if(typeof raw!=="string")return "";
    const names=raw.split(",").map(v=>v.trim().replace(/^(["'])(.*)\1$/,"$2").trim()).filter(Boolean);
    if(!names.length||names.length>6||names.some(v=>!/^[\p{L}\p{N} ._-]{1,64}$/u.test(v)))return "";
    return names.map(v=>/^[\p{L}\p{N}-]+$/u.test(v)?v:'"'+v+'"').join(",");
  }
  const fontStack=opts=>opts.fontFamily&&opts.fontFamily!=="Consolas"?opts.fontFamily+","+MONO:MONO;
  // Altura de linha em pixels inteiros: numeração, guias e texto ficam na mesma grade.
  const lineHeight=opts=>Math.round(opts.fontSize*1.45);
  // Mistura duas cores #rrggbb; serve para derivar tons do tema sem novas chaves obrigatórias.
  function mix(a,b,t){
    const c=i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,"0");
    return "#"+c(1)+c(3)+c(5);
  }
  // Busca de comandos: sem acento e sem diferença de maiúsculas.
  const fold=text=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  function findCommands(list,query){
    const q=fold(query.trim());
    const rank=({name})=>{const n=fold(name);return n.startsWith(q)?0:(" "+n).includes(" "+q)?1:n.includes(q)?2:3;};
    return q?list.map(c=>[rank(c),c]).filter(([n])=>n<3).sort((a,b)=>a[0]-b[0]).map(([,c])=>c):list;
  }
  const blockType=text=>text.trimStart().match(/^(SE|SENAO|FIM)(?=\s|\(|$)/i)?.[1].toUpperCase()||"";
  const leading=text=>text.match(/^[ \t]*/)[0];
  function blockSnippet(text,pos=text.length){
    if(pos!==text.length||!/^[ \t]*SE[ \t]*$/i.test(text))return null;
    const indent=leading(text);
    return {text:indent+"SE()\n"+indent+"    \n"+indent+"FIM",cursor:indent.length+3};
  }
  const indentGenerated=(text,indent)=>text.split("\n").map(line=>line?indent+line:"").join("\n");
  // Saldo de SE/FIM da linha, fora de textos, comentários e parênteses.
  function scanBlocks(text,state={quote:"",parens:0}){
    let {quote,parens}=state,net=0;
    for(let i=0;i<text.length;i++){
      const c=text[i],next=text[i+1];
      if(quote){if(c==="\\"&&(next===quote||next==="\\")){i++;continue;}if(c===quote){if(next===quote)i++;else quote="";}continue;}
      if(c==="/"&&next==="/")break;
      if(c==="'"||c==='"')quote=c;
      else if(c==="(")parens++;
      else if(c===")")parens=Math.max(0,parens-1);
      else if(/\w/.test(c)){
        const word=/^\w+/.exec(text.slice(i))[0];
        if(!parens){const block=blockType(text.slice(i));if(block==="SE")net++;else if(block==="FIM")net--;}
        i+=word.length-1;
      }
    }
    return {net,quote,parens};
  }
  function formatIndent(text){
    let depth=0, state={quote:"",parens:0};
    return text.split("\n").map(line=>{
      const content=line.trimStart(), continued=state.parens>0, wasQuoted=!!state.quote;
      const block=continued||wasQuoted?"":blockType(content);
      const own=Math.max(0,depth-(block==="FIM"||block==="SENAO"?1:0));
      const formatted=wasQuoted||!content?line:" ".repeat((own+(continued?1:0))*4)+content;
      state=scanBlocks(content,state);
      depth=Math.max(0,depth+state.net);
      return formatted;
    }).join("\n");
  }
  function indentAt(ctx,pos){
    const line=ctx.lineAt(pos);
    if(line.from===0)return 0;
    let prev=ctx.lineAt(line.from-1);
    while(!prev.text.trim()&&prev.from>0)prev=ctx.lineAt(prev.from-1);
    const top=blockType(prev.text),current=blockType(line.text);
    const opened=scanBlocks(prev.text).net+(["FIM","SENAO"].includes(top)?1:0);
    return Math.max(0,ctx.lineIndent(prev.from)+opened*4-(["FIM","SENAO"].includes(current)?4:0));
  }
  function allOccurrences(v){
    const state=v.state,main=state.selection.main;
    const range=main.empty?state.wordAt(main.head):main;
    if(!range)return false;
    const single=state.update({selection:range}).state;
    return CM.selectSelectionMatches({state:single,dispatch:tr=>v.dispatch({selection:tr.newSelection,userEvent:"select.search.matches"})});
  }
  // Menor troca entre dois textos: preserva cursor, rolagem e desfazer.
  function difference(a,b){
    let from=0,end=0;
    const max=Math.min(a.length,b.length);
    while(from<max&&a[from]===b[from])from++;
    while(end<max-from&&a[a.length-1-end]===b[b.length-1-end])end++;
    return {from,to:a.length-end,insert:b.slice(from,b.length-end)};
  }
  function editorTheme(opts){
    const border="1px solid "+opts.selection, focus="1px solid "+opts.foreground+"50", font=fontStack(opts);
    // Numeração um pouco mais clara que a cor do tema; a linha atual fica com a cor do texto.
    const number=mix(opts.gutter,opts.foreground,.2);
    // Busca e navegação usam a mesma faixa da linha de comandos, embaixo.
    const panel={padding:"2px 12px 3px",borderTop:border,backgroundColor:opts.surface,color:opts.foreground,font:"14px/20px "+font};
    const field={font:"inherit",color:opts.foreground,backgroundColor:opts.background,backgroundImage:"none",border,borderRadius:"0",padding:"0 6px",margin:"0"};
    const button={font:"inherit",color:opts.foreground,backgroundColor:"transparent",backgroundImage:"none",border:"none",borderRadius:"0",padding:"2px 6px",margin:"0",cursor:"pointer"};
    return {
      "&":{backgroundColor:opts.background,color:opts.foreground,colorScheme:"dark"},
      ".cm-scroller":{overflow:"auto",fontFamily:font,lineHeight:lineHeight(opts)+"px",fontVariantLigatures:"none"},
      ".cm-content":{caretColor:opts.foreground,padding:"8px 0"},
      ".cm-gutters":{backgroundColor:opts.background,color:number,border:"none"},
      ".cm-lineNumbers .cm-gutterElement":{padding:"0 4px 0 16px",minWidth:"40px",fontVariantNumeric:"tabular-nums"},
      ".cm-activeLineGutter":{color:opts.foreground},
      ".cm-activeLine, .cm-activeLineGutter":{backgroundColor:mix(opts.background,opts.selection,.4)},
      ".cm-cursor, .cm-dropCursor":{borderLeftColor:opts.foreground,borderLeftWidth:"2px",marginLeft:"-1px"},
      ".cm-selectionBackground":{backgroundColor:opts.selection+" !important"},
      ".cm-foldPlaceholder":{backgroundColor:"transparent",border:"none",color:opts.foreground,opacity:".65",borderRadius:"0",margin:"0 .2em",padding:"0 .15em",cursor:"pointer"},
      ".cm-foldPlaceholder:hover":{backgroundColor:opts.selection+"55",color:opts.foreground,opacity:"1"},
      ".cm-foldGutter .cm-gutterElement":{width:"16px",padding:"0",textAlign:"center",color:number,cursor:"pointer"},
      ".cm-panels":{backgroundColor:"transparent",color:opts.foreground,border:"none"},
      ".cm-panel.cm-search, .cm-panel.cm-dialog":panel,
      ".cm-textfield":field,
      ".cm-button":button,
      ".cm-button:hover, .cm-button:active":{backgroundColor:opts.selection,backgroundImage:"none"},
      ".cm-textfield:focus-visible, .cm-button:focus-visible":{outline:focus,outlineOffset:"-1px"},
      ".cm-dialog-close, .cm-search [name=close]":{color:opts.foreground,backgroundColor:"transparent",border:"none",cursor:"pointer"},
      ".cm-search label":{whiteSpace:"nowrap"},
      ".cm-tooltip":{backgroundColor:opts.surface,color:opts.foreground,border,borderRadius:"0"},
      ".cm-tooltip-section:not(:first-child)":{borderTop:border},
      ".cm-tooltip.cm-tooltip-above .cm-tooltip-arrow:before":{borderTopColor:opts.selection},
      ".cm-tooltip.cm-tooltip-above .cm-tooltip-arrow:after":{borderTopColor:opts.surface},
      ".cm-tooltip.cm-tooltip-below .cm-tooltip-arrow:before":{borderBottomColor:opts.selection},
      ".cm-tooltip.cm-tooltip-below .cm-tooltip-arrow:after":{borderBottomColor:opts.surface},
      // Seleção, ocorrências e ocorrência ativa em tons neutros e distintos; a cor fica no código.
      ".cm-searchMatch":{backgroundColor:opts.match},
      ".cm-searchMatch.cm-searchMatch-selected":{backgroundColor:opts.matchActive},
      ".cm-selectionMatch":{backgroundColor:opts.match},
      "&.cm-focused .cm-matchingBracket":{backgroundColor:opts.matchActive,outline:"none"},
      "&.cm-focused .cm-nonmatchingBracket":{backgroundColor:opts.error+"30",outline:"1px solid "+opts.error+"60"}
    };
  }
  function mount(source,{native=root.SEBridge.nativeTextarea(source),catalog=null,settings={},formRevision=catalog?.revision||"",fullWindow=false,draft=null,keepDraft=()=>{}}={}){
    if(root.SEIDE.instance)return root.SEIDE.instance;
    const opts=config(settings), start=native.read();
    const surface=fullWindow?root.SEBridge.editorSurface(source):document;
    const surfaceWindow=surface.defaultView;
    // Cada recurso registra como se desfaz; serve para fechar e para uma abertura interrompida.
    const cleanup=[];
    let closed=false;
    function destroy(){
      if(closed)return;
      closed=true;root.SEIDE.instance=null;
      for(const undo of cleanup.reverse())try{undo();}catch{}
    }
    try{
    const shell=surface.createElement("section");shell.className="seide";shell.setAttribute("aria-label","SESuite IDE");
    const shadow=shell.attachShadow({mode:"open"}), container=surface.createElement("main");container.className="workspace";
    const style=surface.createElement("style");style.textContent=`
      :host{position:fixed;inset:0;z-index:2147483646;display:block}
      *{box-sizing:border-box}button,input{font:inherit;color:inherit}[hidden]{display:none!important}
      .workspace{position:relative;display:flex;flex-direction:column;height:100%;overflow:hidden;background:${opts.background};color:${opts.foreground};font:14px/20px ${fontStack(opts)};color-scheme:dark;scrollbar-width:thin;scrollbar-color:${opts.selection} transparent}
      input::selection{background:${opts.selection};color:inherit}
      button{border:0;border-radius:0;background:transparent;margin:0;cursor:pointer}button:disabled{cursor:default}
      :is(button,input):focus-visible{outline:1px solid ${opts.foreground}50;outline-offset:-1px}
      header{height:28px;flex:none;display:flex;align-items:stretch;padding:0 6px;background:${opts.surface};border-bottom:1px solid ${opts.selection}80}
      header button{padding:0 8px;color:${opts.foreground};opacity:.78}header button:hover:enabled,header button[aria-expanded=true]{opacity:1;background:${opts.selection}80}header button:disabled{opacity:.35}
      header .first{margin-right:auto}
      .editor{flex:1;min-height:0;position:relative;isolation:isolate}.cm-editor{height:100%;font-size:${opts.fontSize}px}
      .catalog{position:absolute;z-index:3;top:27px;left:6px;width:min(592px,calc(100% - 12px));max-height:calc(100% - 40px);overflow:auto;columns:3 170px;column-gap:0;padding:4px 0;background:${opts.surface};border:1px solid ${opts.selection}}
      .catalog div{break-inside:avoid;padding-bottom:8px}.catalog span{display:block;padding:0 12px;color:${opts.gutter}}
      .catalog button{display:block;width:100%;padding:0 12px;text-align:left}.catalog button:hover:not(:focus){background:${opts.selection}60}.catalog button:focus{background:${opts.selection};outline:0}
      .command{position:relative;z-index:2;flex:none;display:flex;height:28px;align-items:center;padding:0 12px;background:${opts.surface};border-top:1px solid ${opts.selection}}
      .command>span{flex:none;width:2ch;color:${opts.gutter}}.entry{position:relative;flex:1;min-width:0;height:20px}
      .entry input{position:relative;width:100%;height:20px;padding:0;border:0;background:transparent;outline:0}
      .entry div{position:absolute;inset:0;overflow:hidden;white-space:pre;color:${opts.gutter};pointer-events:none}.entry i{font-style:normal;visibility:hidden}
      .options{position:absolute;left:-1px;bottom:100%;display:flex;flex-direction:column-reverse;width:min(440px,100%);max-height:min(188px,50vh);overflow:auto;overflow-anchor:none;padding:4px 0;background:${opts.surface};border:1px solid ${opts.selection}}
      .options div{flex:none;display:flex;justify-content:space-between;gap:24px;padding:0 12px 0 calc(12px + 2ch);white-space:nowrap;cursor:pointer}
      .options div[aria-selected=true]{background:${opts.selection}}.options div:hover:not([aria-selected=true]){background:${opts.selection}60}.options small{font-size:inherit;color:${opts.gutter}}.options [aria-selected=true] small{color:inherit;opacity:.7}.options [aria-disabled=true]{opacity:.4;cursor:default}
      .error,.question{flex:none;max-height:30%;overflow:auto;padding:4px 12px;white-space:pre-wrap;background:${opts.surface};border-top:1px solid ${opts.selection};color:${opts.error}}.error.notice{color:${opts.foreground}}
      .question{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:16px;color:${opts.foreground}}.question button{padding:0 8px;color:${opts.foreground};background:${opts.selection}}.question button:hover{background:${opts.matchActive}}
      .ghost{color:${opts.gutter};pointer-events:none;font-style:normal;user-select:none;white-space:pre;background:transparent;border:0}
      .ghost-label{color:${opts.gutter};padding-left:1ch;pointer-events:none}
      .fn-call{text-decoration:underline;text-decoration-color:${opts.function}38;text-decoration-thickness:1px;text-underline-offset:4px;text-decoration-skip-ink:none;cursor:pointer}.fn-call:hover{text-decoration-color:currentColor}
      .parameter-hint{color:${opts.gutter};padding-left:2ch;pointer-events:none}
      .cm-scroller .cm-line{padding-left:6px}
      .cm-foldGutter span{display:inline-block;width:16px;height:100%;position:relative}
      .cm-foldGutter span::before{content:"";position:absolute;left:5px;top:calc(50% - 4px);width:5px;height:5px;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(45deg)}
      .cm-foldGutter span[title="Expandir bloco"]::before{left:4px;top:calc(50% - 3px);transform:rotate(-45deg)}
      .cm-foldGutter span[title="Recolher bloco"]{opacity:0}.cm-gutters:hover .cm-foldGutter span{opacity:1}.cm-foldGutter span:hover{color:${opts.foreground}}
      .cm-foldGutter span[title="Expandir bloco"]{color:${opts.foreground}}
      .cm-line.guides{position:relative}
      .cm-line.guides::before{content:"";position:absolute;top:0;bottom:0;left:6px;width:calc(var(--guides) * 4ch);background:repeating-linear-gradient(to right,${opts.selection} 0 1px,transparent 1px 4ch);pointer-events:none}
      .editor .se-fold,.editor .cm-foldPlaceholder{background:transparent!important;border:0!important;box-shadow:none!important;color:${opts.foreground};opacity:.65;border-radius:0;display:inline;margin:0 .28em;padding:0 .1em;cursor:pointer;user-select:none}
      .editor .se-fold:hover,.editor .cm-foldPlaceholder:hover{background:${opts.selection}55!important;color:${opts.foreground};opacity:1}
      .editor .cm-panels{background:transparent!important;color:${opts.foreground};border:0!important;container-type:inline-size}
      .editor .cm-search{display:flex;align-items:center;gap:0}.editor .cm-panel:is(.cm-search,.cm-dialog){padding-right:36px!important}.editor .cm-search br{display:none}
      .editor :is(.cm-search,.cm-dialog) :is(input,button,label){height:22px;margin:0!important;font-size:inherit!important;line-height:20px;vertical-align:middle}
      .editor .cm-search .cm-textfield{flex:0 1 32ch;min-width:14ch;margin-right:4px!important}
      .editor .cm-search :is(.cm-button,label){flex:none;padding:1px 6px;color:${opts.gutter};cursor:pointer}
      .editor .cm-search :is(.cm-button,label):hover{color:${opts.foreground};background:${opts.selection}80}
      .editor .cm-search :is([name=next],[name=prev]){width:24px;padding:1px 0;font-size:0!important;text-align:center}
      .editor .cm-search [name=next]::before{content:"↓";font-size:14px}.editor .cm-search [name=prev]::before{content:"↑";font-size:14px}
      .editor .cm-search [name=select]{margin-right:8px!important}
      .editor .cm-search label{position:relative;white-space:nowrap}.editor .cm-search label:has(:checked){color:${opts.foreground};background:${opts.selection}}
      .editor .cm-search label:has(:focus-visible){outline:1px solid ${opts.foreground}50;outline-offset:-1px}.editor .cm-search input[type=checkbox]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
      .editor .cm-search input[name=replace]{margin-left:16px!important}
      .editor :is(.cm-search [name=close],.cm-dialog-close){position:absolute;top:2px!important;right:8px;width:24px;height:22px;padding:0;color:${opts.gutter}!important;font:16px/22px ${fontStack(opts)}!important}
      .editor :is(.cm-search [name=close],.cm-dialog-close):hover{color:${opts.foreground}!important;background:${opts.selection}80!important}
      .editor .cm-dialog form{display:flex;align-items:center;gap:0}.editor .cm-dialog label{display:flex;align-items:center;gap:8px;color:${opts.gutter}}.editor .cm-dialog input{width:9ch;color:${opts.foreground}}
      .editor .cm-dialog .cm-button{margin-left:4px!important;padding:1px 6px;color:${opts.gutter}}.editor .cm-dialog .cm-button:hover{color:${opts.foreground}}
      .editor:not(.replace-open) .cm-search :is([name=replace],[name=replaceAll]){display:none}
      /* Sem espaço para uma linha só, a substituição desce alinhada sob a busca; nenhum botão fica sozinho. */
      @container (max-width:920px){
        .editor.replace-open .cm-search{display:grid;grid-template-columns:minmax(14ch,32ch) repeat(6,auto) 1fr;row-gap:2px;justify-items:start}
        .editor.replace-open .cm-search .cm-textfield{width:100%;min-width:0}
        .editor.replace-open .cm-search input[name=replace]{margin-left:0!important;grid-column:1}
        .editor.replace-open .cm-search button[name=replace]{grid-column:2/5}
        .editor.replace-open .cm-search [name=replaceAll]{grid-column:5/-1}
      }
    `;
    shadow.append(style,container);
    const header=surface.createElement("header"), host=surface.createElement("div"), error=surface.createElement("div");
    const el=(tag,className="",text="")=>{const node=surface.createElement(tag);node.className=className;node.textContent=text;return node;};
    header.hidden=!opts.menu;host.className="editor"; error.className="error";error.hidden=true;error.setAttribute("role","alert");
    const catalogMenu=el("div","catalog");catalogMenu.hidden=true;catalogMenu.setAttribute("role","menu");catalogMenu.setAttribute("aria-label","Funções");
    const commandLine=el("div","command"),entry=el("div","entry"),input=el("input"),hint=el("div"),options=el("div","options");
    commandLine.hidden=true;hint.setAttribute("aria-hidden","true");input.type="text";input.spellcheck=false;input.autocomplete="off";
    options.id="options";options.setAttribute("role","listbox");
    for(const [k,v] of Object.entries({role:"combobox","aria-label":"Comando","aria-autocomplete":"both","aria-controls":"options","aria-expanded":"true"}))input.setAttribute(k,v);
    entry.append(hint,input);commandLine.append(options,el("span","",">"),entry);
    const question=surface.createElement("div");question.className="question";question.hidden=true;question.setAttribute("role","alert");
    container.append(header,host,error,question,commandLine,catalogMenu);
    cleanup.push(()=>native.dispose?.());
    if(fullWindow){native.cover=root.SEBridge.coverEditor(shell,surface,opts.background);cleanup.push(native.cover.remove);}
    else{surface.body.append(shell);cleanup.push(()=>shell.remove());}
    let view,bridge,syncTimer=0,saving=false,diverged=false,recovering=false,idx=0,cycled=false,choice=-1,found=[],symbolPrefix=null,symbols=[],assigned=[],saved=start;
    const dismissed=new Set();
    const showError=(e,notice=false)=>{error.textContent=e||"";error.hidden=!e;error.classList.toggle("notice",notice);};
    // Uma pergunta por vez, com as duas versões guardadas até a resposta.
    function ask(text,choices){
      if(!question.hidden)return;
      question.replaceChildren(surface.createTextNode(text),...choices.map(([label,action])=>{
        const b=surface.createElement("button");b.type="button";b.textContent=label;
        b.onclick=()=>{try{action();question.hidden=true;showError("");}catch(e){showError(e.message);}view.focus();};
        return b;
      }));
      question.hidden=false;
    }
    const lockComp=new CM.Compartment();
    const stream=CM.StreamLanguage.define({languageData:{commentTokens:{line:"//"},indentOnInput:/^\s*(?:SENAO|FIM)$/i},token(s){
      if(s.eatSpace())return null;
      if(s.match("//")){s.skipToEnd();return "comment";}
      if(s.match(/^(?:'[^']*'?|"[^"]*"?)/))return "string";
      if(s.match(/^\d+(?:\.\d+)?/))return "number";
      if(s.match(/^[A-Za-z_][A-Za-z0-9_]*/)){const w=s.current().toUpperCase();return /^(VERDADEIRO|FALSO|NULO)$/.test(w)?"bool":L.words.includes(w)?"keyword":L.definitions[w]&&s.match(/^\s*\(/,false)?"variableName":null;}
      if(s.match(/^[<>=]+/)||s.match(/^[+*\/-]/))return "operator";
      s.next();return null;
    }});
    const highlight=CM.HighlightStyle.define([{tag:CM.tags.keyword,color:opts.keyword},{tag:CM.tags.variableName,color:opts.function},{tag:CM.tags.string,color:opts.string},{tag:CM.tags.comment,color:opts.comment},{tag:[CM.tags.number,CM.tags.bool],color:opts.number},{tag:CM.tags.operator,color:opts.keyword}]);
    function current(state,{manual=false}={}){
      const sel=state.selection.main,line=state.doc.lineAt(sel.head),rel=sel.head-line.from;
      if(!opts.autocomplete||!sel.empty||state.selection.ranges.length!==1||view?.composing||state.readOnly||bridge?.busy||view&&!view.hasFocus||(!manual&&dismissed.has(sel.head)))return {values:[],prefix:""};
      const prefixText=state.doc.sliceString(0,line.from);
      if(prefixText!==symbolPrefix){symbolPrefix=prefixText;symbols=L.indexSymbols(prefixText);assigned=L.assignedNames(prefixText);}
      const proposal=L.suggest(line.text,catalog,symbols,rel,assigned);
      if(opts.snippets&&rel===line.length&&/^[ \t]*S(?:E)?$/i.test(line.text)){
        const indent=leading(line.text),prefix=line.text.slice(indent.length);
        const values=["SE",...proposal.values.filter(v=>v!=="SE")];
        return {...proposal,prefix,values,kind:"name",from:indent.length,to:rel,block:blockSnippet(indent+"SE")};
      }
      return proposal;
    }
    function preview(a,value){
      if(!value)return "";
      return value==="SE"&&a.block?a.block.text.slice(leading(a.block.text).length+a.prefix.length):L.ghost(a,value,catalog);
    }
    // Descrição da opção (nome do campo ou intenção), como no SESuite Autocomplete. Não entra no código.
    function describe(a,value){
      const text=value&&L.description(a,value,catalog);
      return text&&text!==a.hint&&text!=="Variável"?(a.kind==="intent"?text:" — "+text):"";
    }
    const offered=(a,value)=>preview(a,value)||describe(a,value);
    function selected(a){return a.values[idx%Math.max(1,a.values.length)];}
    class Ghost extends CM.WidgetType{
      constructor(value,label=false){super();this.value=value;this.label=label;}
      eq(other){return other.value===this.value&&other.label===this.label;}
      get lineBreaks(){return this.value.split("\n").length-1;}
      toDOM(){const node=surface.createElement("span");node.className=this.label?"ghost-label":"ghost";node.textContent=this.value;node.setAttribute("aria-hidden","true");return node;}
    }
    function choose(d,manual=false){
      const a=current(view.state,{manual}),pos=view.state.selection.main.head;
      if(!offered(a,selected(a)))return false;
      if(manual&&dismissed.has(pos)){dismissed.delete(pos);idx=0;cycled=true;view.dispatch({});return true;}
      if(a.values.length<2&&!manual)return false;
      idx=(idx+d+a.values.length)%a.values.length;cycled=true;view.dispatch({});return true;
    }
    class ParameterHint extends CM.WidgetType{
      constructor(value){super();this.value=value;}
      eq(other){return other.value===this.value;}
      toDOM(){const node=surface.createElement("span");node.className="parameter-hint";node.textContent=this.value;node.setAttribute("aria-hidden","true");return node;}
    }
    function applyPlan(plan,line){
      if(!plan)return false;
      const change=plan.insert!==undefined?{from:line.from+plan.from,to:line.from+plan.to,insert:plan.insert}:undefined;
      view.dispatch({...(change?{changes:change,annotations:CM.isolateHistory.of("full")}:{}),selection:{anchor:line.from+plan.cursor},scrollIntoView:true,userEvent:change?"input.complete":"select"});
      return true;
    }
    function accept(tab=false){
      const a=current(view.state),val=selected(a),ghost=preview(a,val);
      if(!offered(a,val))return false;
      // Uma intenção reescreve a ACAO inteira: Tab só aceita depois de escolhida com as setas.
      if(tab&&a.kind==="intent"&&!cycled)return false;
      // Empty arguments and optional comma continuations can still be skipped with Tab.
      if(tab&&a.kind==="argument"&&!cycled&&(!a.prefix||ghost.startsWith(",")))return false;
      const line=view.state.doc.lineAt(view.state.selection.main.head);
      if(val==="SE"&&a.block)return applyPlan({from:0,to:line.length,insert:a.block.text,cursor:a.block.cursor},line);
      return applyPlan(L.accept(line.text,a,val,catalog),line);
    }
    function jump(dir){
      if(!opts.autocomplete||bridge.busy||view.composing||!view.state.selection.main.empty||view.state.selection.ranges.length!==1)return false;
      const p=view.state.selection.main.head,line=view.state.doc.lineAt(p);
      return applyPlan(L.move(line.text,p-line.from,dir),line);
    }
    function blockBody(){
      if(!opts.snippets||bridge.busy||view.composing||view.state.selection.ranges.length!==1)return false;
      const state=view.state,p=state.selection.main,line=state.doc.lineAt(p.head);
      if(!p.empty||!/^\s*SE\s*\(/i.test(line.text)||!line.text.endsWith(")")||p.head<line.to-1||line.number+2>state.doc.lines)return false;
      const next=state.doc.line(line.number+1),end=state.doc.line(line.number+2);
      if(next.text.trim()||end.text.trim().toUpperCase()!=="FIM"||leading(end.text)!==leading(line.text))return false;
      view.dispatch({selection:{anchor:next.to},scrollIntoView:true,userEvent:"select"});return true;
    }
    function insertFunction(name){
      if(bridge.busy)return;
      const p=view.state.selection.main,t=L.template(name,catalog);
      if(!t)return;
      view.dispatch({changes:{from:p.from,to:p.to,insert:t.text},selection:{anchor:p.from+t.cursor},userEvent:"input.complete"});
      view.focus();
    }
    function snippet(){
      if(!opts.snippets||bridge.busy||view.composing||view.state.selection.ranges.length!==1)return false;
      const p=view.state.selection.main,line=view.state.doc.lineAt(p.head),cmd=line.text.trim();
      if(!p.empty||p.head!==line.to)return false;
      const block=blockSnippet(line.text);
      if(block){
        if(opts.autocomplete&&(!opts.tabAccept||dismissed.has(p.head)||preview(current(view.state),selected(current(view.state)))))return false;
        view.dispatch({changes:{from:line.from,to:line.to,insert:block.text},selection:{anchor:line.from+block.cursor},scrollIntoView:true,userEvent:"input.complete",annotations:CM.isolateHistory.of("full")});
        return true;
      }
      if(!S.pattern.test(cmd))return false;
      if(!catalog){showError("Os dados do formulário ainda não foram carregados. Tente novamente ou use Ctrl+K > Carregar contexto do formulário (SEFORM).");return true;}
      try{
        const result=S.plan(catalog,cmd);
        if(result.missing?.length&&!surfaceWindow.confirm("Não foi possível identificar campos válidos nos fieldsets: "+result.missing.join(", ")+". Gerar somente os blocos confirmados?"))return true;
        const value=indentGenerated(result.code??result,leading(line.text));view.dispatch({changes:{from:line.from,to:line.to,insert:value},selection:{anchor:line.from+value.length},userEvent:"input.complete",annotations:CM.isolateHistory.of("full")});showError("");}catch(e){showError(e.message);}return true;}
    // Chamadas do documento inteiro, recalculadas só quando o texto muda.
    let callDoc=null,callList=[];
    function callsOf(state){if(state.doc!==callDoc){callDoc=state.doc;callList=L.calls(state.doc.toString());}return callList;}
    function openFunction(call){
      if(!call)return false;
      if(!native.dialog){showError("Diálogo nativo não disponível nesta janela.");return true;}
      run("dialog",{name:call.name,from:call.from,end:call.end});return true;
    }
    function selectedFunction(){
      const {from,to}=view.state.selection.main;
      const touched=callsOf(view.state).filter(c=>c.from<to&&c.to>from);
      // Dentro do nome, a chamada inteira (com as internas) ou um trecho que só toca uma. O resto é ambíguo.
      return touched.find(c=>from>=c.from&&to<=c.to||from===c.from&&to===c.end)||
        (touched.length===1&&from===touched[0].from&&to<=touched[0].end?touched[0]:undefined);
    }
    // Pela posição na tela, sem depender de qual elemento o CodeMirror desenhou ali.
    let pressedCall=null;
    function callAt(v,e){
      const pos=v.posAtCoords({x:e.clientX,y:e.clientY}),call=pos!==null&&callsOf(v.state).find(c=>pos>=c.from&&pos<=c.to);
      const start=call&&v.coordsAtPos(call.from,1),end=call&&v.coordsAtPos(call.to,-1);
      return start&&end&&e.clientX>=start.left&&e.clientX<=end.right?call:null;
    }
    const FunctionLinks=CM.ViewPlugin.fromClass(class{
      constructor(v){this.decorations=this.build(v);}
      // Digitando, os sublinhados só acompanham o texto; a releitura do documento espera uma pausa.
      update(u){
        if(u.docChanged){
          this.decorations=this.decorations.map(u.changes);
          clearTimeout(this.timer);this.timer=setTimeout(()=>{this.timer=0;u.view.dispatch({});},120);
        }else if(!this.timer)this.decorations=this.build(u.view);
      }
      destroy(){clearTimeout(this.timer);}
      build(v){
        const marks=[];
        for(const c of callsOf(v.state))if(v.visibleRanges.some(r=>c.to>r.from&&c.from<r.to))marks.push(CM.Decoration.mark({class:"fn-call"}).range(c.from,c.to));
        return CM.Decoration.set(marks);
      }
    },{decorations:v=>v.decorations});
    // Guias de indentação: só aparência. Uma linha fina a cada 4 espaços de recuo; linhas em branco
    // dentro de um bloco continuam a guia, e as linhas de FIM/SENAO fecham a do próprio bloco.
    const indentLevel=text=>{let n=0;for(const c of text){if(c===" ")n++;else if(c==="\t")n+=4-n%4;else break;}return Math.floor(n/4);};
    const IndentGuides=CM.ViewPlugin.fromClass(class{
      constructor(v){this.decorations=this.build(v);}
      update(u){if(u.docChanged||u.viewportChanged)this.decorations=this.build(u.view);}
      build(v){
        const doc=v.state.doc,marks=[],cache=new Map();
        const level=n=>{if(!cache.has(n)){const t=doc.line(n).text;cache.set(n,t.trim()?indentLevel(t):-1);}return cache.get(n);};
        const near=(n,step)=>{for(let i=n+step,k=0;i>=1&&i<=doc.lines&&k<200;i+=step,k++){const l=level(i);if(l>=0)return {l,closes:/^\s*(FIM|SENAO)\b/i.test(doc.line(i).text)};}return {l:0,closes:false};};
        for(const {from,to} of v.visibleRanges){
          for(let n=doc.lineAt(from).number,last=doc.lineAt(to).number;n<=last;n++){
            let l=level(n);
            if(l<0){const a=near(n,-1),b=near(n,1);l=Math.min(a.l,b.l+(b.closes?1:0));}
            if(l>0)marks.push(CM.Decoration.line({class:"guides",attributes:{style:"--guides:"+l}}).range(doc.line(n).from));
          }
        }
        return CM.Decoration.set(marks);
      }
    },{decorations:v=>v.decorations});
    async function run(action,arg){
      if(bridge.busy)return;
      showError("");render();
      // Salvar agora substituiria o rascunho que ainda espera resposta.
      if(action==="save"&&recovering){showError("Escolha antes o que fazer com o texto anterior.");return;}
      saving=action==="save";
      // Se o SESuite recarregar sem o texto enviado, o rascunho ainda existe.
      if(saving)keepDraft(view.state.doc.toString());
      const promise=bridge.run(action,arg);render();
      const r=await promise;saving=false;
      if(!closed)findValidate();
      if(closed)return;
      if(!r.ok){
        if(r.unconfirmed)return giveBack();
        showError(outcome(action,r));watch();render();view.focus();return;
      }
      // Só conta como salvo quando há prova. Com o SESuite real, a prova é a recarga com o mesmo texto.
      if(action==="save"&&r.status==="confirmed"){saved=view.state.doc.toString();keepDraft(null);}
      if(r.closed){destroy();return;}
      if(action!=="dialog"&&r.status==="answered")showError(outcome(action,r),true);
      render();view.focus();
    }
    function outcome(action,{status,error,message}){
      const said=message?" Mensagem do SESuite: "+message:"";
      if(error)return error+said;
      if(status==="refused")return "O SESuite recusou a fórmula."+said;
      if(status==="cancelled")return "Comando cancelado na confirmação do SESuite."+said;
      if(status==="unknown")return "Comando enviado, mas o SESuite ainda não respondeu. Confira o resultado antes de repetir.";
      return action==="save"?"O SESuite respondeu, mas a gravação não foi confirmada. Reabra a regra para conferir."+said:message?"SESuite: "+message:"O SESuite respondeu sem exibir mensagem.";
    }
    // Sem confirmação da representação não há como garantir diálogos e compilação:
    // o código já está no textarea original, então a interface original reassume.
    function giveBack(){
      const diagnostic=native.diagnose?.();
      destroy();
      instance.onFailure?.(diagnostic);
      surfaceWindow.alert("SESuite IDE: o SESuite não confirmou a atualização da fórmula. A IDE foi fechada e seu código está no editor original. Confira antes de salvar.");
    }
    // Digitação -> SESuite depois de uma pausa; SESuite -> IDE quando o original muda sozinho.
    function push(){
      clearTimeout(syncTimer);syncTimer=0;
      if(closed)return;
      if(bridge.busy||view.composing){syncTimer=setTimeout(push,300);return;}
      try{if(!watch())bridge.push();}catch(e){showError(e.message);}
    }
    function watch(){
      if(closed||bridge.busy||view.composing)return false;
      let state="";
      try{state=bridge.pull();}catch(e){showError(e.message);}
      if(bridge.diverged)ask("O texto do SESuite e o da IDE são diferentes. Os dois estão guardados; nada é sincronizado até você escolher.",
        [["Manter o meu texto",()=>bridge.resolve(true)],["Usar o texto do SESuite",()=>bridge.resolve(false)]]);
      else if(diverged)question.hidden=true;
      diverged=bridge.diverged;
      return !!state;
    }
    function unloading(){
      const text=view.state.doc.toString();
      if(!recovering)keepDraft(text!==saved?text:null);
      destroy();
    }
    function leaving(e){if(syncTimer)push();if(!closed&&!saving&&(bridge?.busy||view.state.doc.toString()!==saved)){e.preventDefault();e.returnValue="";}}
    function editorDirty(){return view.state.doc.toString()!==saved;}
    function formatDocument(v){
      if(v.state.readOnly||bridge.busy)return false;
      const lines=formatIndent(v.state.doc.toString()).split("\n"), changes=[];
      for(let i=0;i<lines.length;i++){
        const line=v.state.doc.line(i+1);
        if(line.text===lines[i])continue;
        changes.push({from:line.from,to:line.from+leading(line.text).length,insert:leading(lines[i])});
      }
      if(changes.length)v.dispatch({changes,userEvent:"input.format",annotations:CM.isolateHistory.of("full")});
      return true;
    }
    function openSearch(replace=false){
      host.classList.toggle("replace-open",replace);
      return CM.openSearchPanel(view);
    }
    const editKeys=[
      ["Mod-d","Selecionar próxima ocorrência","Ctrl+D",CM.selectNextOccurrence],
      ["Mod-Shift-l","Selecionar todas as ocorrências","Ctrl+Shift+L",allOccurrences],
      ["Mod-F2","Selecionar todas as ocorrências da palavra","Ctrl+F2",allOccurrences],
      ["Mod-Alt-ArrowUp","Adicionar cursor acima","Ctrl+Alt+↑",CM.addCursorAbove],
      ["Mod-Alt-ArrowDown","Adicionar cursor abaixo","Ctrl+Alt+↓",CM.addCursorBelow],
      ["Alt-ArrowUp","Mover linha acima","Alt+↑",CM.moveLineUp],
      ["Alt-ArrowDown","Mover linha abaixo","Alt+↓",CM.moveLineDown],
      ["Shift-Alt-ArrowUp","Duplicar linha acima","Shift+Alt+↑",CM.copyLineUp],
      ["Shift-Alt-ArrowDown","Duplicar linha abaixo","Shift+Alt+↓",CM.copyLineDown],
      ["Mod-Shift-k","Excluir linha","Ctrl+Shift+K",CM.deleteLine],
      ["Mod-l","Selecionar linha","Ctrl+L",CM.selectLine],
      ["Mod-Enter","Inserir linha abaixo","Ctrl+Enter",CM.insertBlankLine],
      ["Mod-]","Aumentar indentação","Ctrl+]",CM.indentMore],
      ["Mod-[","Diminuir indentação","Ctrl+[",CM.indentLess],
      ["Shift-Alt-f","Formatar","Shift+Alt+F",formatDocument],
      ["Mod-/","Alternar comentário de linha","Ctrl+/",CM.toggleLineComment],
      ["Mod-z","Desfazer","Ctrl+Z",CM.undo],
      ["Mod-y","Refazer","Ctrl+Y",CM.redo],
      ["Mod-Shift-z","Refazer","Ctrl+Shift+Z",CM.redo]
    ];
    const shortcuts=[
      {key:"Mod-k",run:()=>{openCommandLine();return true;},scope:"editor search-panel"},
      {key:"Mod-Shift-p",run:()=>{openCommandLine();return true;},preventDefault:true},
      {key:"Mod-f",run:()=>openSearch(false),scope:"editor search-panel",preventDefault:true},
      {key:"Mod-h",run:()=>openSearch(true),scope:"editor search-panel",preventDefault:true},
      {key:"Mod-g",run:CM.gotoLine,preventDefault:true},
      ...editKeys.map(([key,,,run])=>({key,run,preventDefault:true})),
      {key:"ArrowDown",run:()=>opts.arrowSuggestions&&choose(1)},{key:"ArrowUp",run:()=>opts.arrowSuggestions&&choose(-1)},{key:"ArrowRight",run:()=>opts.rightAccept&&accept()},
      {key:"Ctrl-Space",run:()=>choose(1,true)},{key:"Ctrl-Shift-Space",run:()=>choose(-1,true)},
      {key:"Escape",run:()=>{if(CM.closeSearchPanel(view))return true;if(view.state.selection.ranges.length>1)return CM.simplifySelection(view);const a=current(view.state);if(!offered(a,selected(a))&&!a.hint)return false;dismissed.add(view.state.selection.main.head);idx=0;cycled=false;view.dispatch({});return true;}},
      {key:"Tab",run:()=>snippet()||(opts.tabAccept&&accept(true))||jump(1)||blockBody()},{key:"Shift-Tab",run:()=>jump(-1)},
      {key:"Enter",run:()=>view.state.selection.ranges.length===1&&!view.state.selection.main.empty&&openFunction(selectedFunction())}
    ];
    const GhostSafe=CM.ViewPlugin.fromClass(class{
      constructor(v){this.decorations=this.build(v);}
      update(u){
        if(u.docChanged)dismissed.clear();
        if(u.docChanged||!u.startState.selection.eq(u.state.selection)){idx=0;cycled=false;}
        this.decorations=this.build(u.view);
      }
      build(v){
        const head=v.state.selection.main.head,a=current(v.state),ghost=preview(a,selected(a)),decs=[];
        const note=describe(a,selected(a));
        if(ghost)decs.push(CM.Decoration.widget({widget:new Ghost(ghost),side:1}).range(head));
        if(note)decs.push(CM.Decoration.widget({widget:new Ghost(note,true),side:2}).range(head));
        if(a.hint&&a.ctx?.call.close!==null){
          const end=v.state.doc.lineAt(head).from+a.ctx.call.close+1;
          decs.push(CM.Decoration.widget({widget:new ParameterHint(a.hint),side:1}).range(end));
        }
        return CM.Decoration.set(decs,true);
      }
    },{decorations:v=>v.decorations});
    const extensions=[CM.history(),CM.drawSelection(),CM.EditorState.allowMultipleSelections.of(true),CM.EditorView.clickAddsSelectionRange.of(e=>e.altKey&&!e.ctrlKey&&!e.metaKey),CM.highlightActiveLine(),CM.highlightSelectionMatches({highlightWordAroundCursor:true,wholeWords:true,minSelectionLength:2}),CM.bracketMatching(),CM.search({top:false}),CM.indentUnit.of("    "),CM.indentOnInput(),CM.EditorState.phrases.of({"Find":"Localizar","Replace":"Substituir","next":"Próximo","previous":"Anterior","all":"Todos","match case":"Aa","regexp":".*","by word":"Palavra","replace":"Substituir","replace all":"Substituir tudo","close":"Fechar","Go to line":"Ir para linha","go":"Ir","folded code":"Código recolhido","unfold":"Expandir código","Fold line":"Recolher bloco","Unfold line":"Expandir bloco"}),CM.keymap.of([...shortcuts,...CM.defaultKeymap,...CM.historyKeymap,...CM.searchKeymap,...CM.foldKeymap,CM.indentWithTab]),stream,CM.syntaxHighlighting(highlight),GhostSafe,
      CM.EditorView.theme(editorTheme(opts),{dark:true}),
      lockComp.of([CM.EditorState.readOnly.of(false),CM.EditorView.editable.of(true)]),
      CM.indentService.of(indentAt),
      CM.codeFolding({placeholderDOM:(v,unfold)=>{
        const marker=v.dom.ownerDocument.createElement("span");
        marker.className="se-fold";marker.textContent="…";
        marker.setAttribute("role","button");
        marker.setAttribute("aria-label","Expandir bloco");
        marker.title="Expandir bloco";
        marker.onclick=e=>{e.stopPropagation();unfold(e);};
        return marker;
      }}),
      CM.foldService.of((state,from,to)=>{const line=state.doc.lineAt(from);if(!/^\s*SE\s*\(/i.test(line.text))return null;let depth=1;for(let i=line.number+1;i<=state.doc.lines;i++){const l=state.doc.line(i);if(/^\s*SE\s*\(/i.test(l.text))depth++;if(/^\s*FIM\b/i.test(l.text)&&!--depth)return {from:line.to,to:l.from};}return null;}),
      CM.EditorView.domEventHandlers({keydown:(e)=>{
        if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="s"){
          e.preventDefault();e.stopPropagation();
          if(native.save)run("save",e.shiftKey);else showError("Salvamento nativo não disponível nesta janela.");
          return true;
        }return false;
      },
      // Texto de várias linhas inserido pelo navegador (ditado, IME): com a regra rolada, o CodeMirror 6.44
      // lê o resultado da tela e perde uma quebra de linha fora da área visível. Inserir pelo documento evita isso.
      beforeinput:(e,v)=>{
        if(!e.data?.includes("\n")||v.state.readOnly)return false;
        e.preventDefault();
        v.dispatch({...v.state.replaceSelection(e.data.replace(/\r\n?/g,"\n")),scrollIntoView:true,userEvent:"input.type"});
        return true;
      },
      // mousedown + mouseup: ao posicionar o cursor a linha é redesenhada e o navegador não gera click.
      mousedown:(e,v)=>{
        const plain=e.button===0&&e.detail===1&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey;
        pressedCall=plain&&native.dialog&&!bridge.busy?callAt(v,e):null;return false;
      },mouseup:(e,v)=>{
        const call=pressedCall;pressedCall=null;
        return !!call&&v.state.selection.ranges.length===1&&v.state.selection.main.empty&&callAt(v,e)===call&&openFunction(call);
      }})
    ];
    if(native.dialog)extensions.push(FunctionLinks);
    if(opts.indentGuides)extensions.push(IndentGuides);
    extensions.push(CM.EditorView.updateListener.of(u=>{
      if(!u.docChanged)return;
      if(error.classList.contains("notice"))showError("");
      clearTimeout(syncTimer);syncTimer=setTimeout(push,300);
    }));
    if(opts.lines)extensions.push(CM.lineNumbers(),CM.highlightActiveLineGutter(),CM.foldGutter({markerDOM:open=>{
      // Vazio: o desenho vem do CSS, alinhado ao centro da linha em qualquer fonte.
      const marker=host.ownerDocument.createElement("span");
      marker.title=open?"Recolher bloco":"Expandir bloco";marker.setAttribute("aria-label",marker.title);
      return marker;
    }}));
    view=new CM.EditorView({state:CM.EditorState.create({doc:start,extensions}),parent:host,root:shadow});cleanup.push(()=>view.destroy());
    bridge=new root.SEBridge.Bridge(native,{read:()=>view.state.doc.toString(),write:text=>view.dispatch({changes:difference(view.state.doc.toString(),text),userEvent:"input.native",annotations:CM.isolateHistory.of("full")}),lock:yes=>view.dispatch({effects:lockComp.reconfigure([CM.EditorState.readOnly.of(yes),CM.EditorView.editable.of(!yes)])})});
    function restoreDialogFocus(e){
      if(!e.target.closest?.(".cm-goto-line"))return;
      if(e.type==="keydown"&&!["Enter","Escape"].includes(e.key))return;
      if(e.type==="click"&&!e.target.closest(".cm-dialog-close"))return;
      queueMicrotask(()=>{if(!closed&&!host.querySelector(".cm-goto-line"))view.focus();});
    }
    for(const event of ["keydown","submit","click"])host.addEventListener(event,restoreDialogFocus);
    // A ribbon pode terminar de carregar depois da IDE: algumas tentativas, sem varrer a página para sempre.
    let looks=0;
    const watchTimer=setInterval(()=>{watch();if(looks<20&&!bridge.busy&&topBar.some(([b])=>b.disabled)){looks++;findValidate();renderBar();}},500);cleanup.push(()=>{clearInterval(watchTimer);clearTimeout(syncTimer);});
    host.addEventListener("focusout",()=>{if(syncTimer)push();});
    for(const [target,type,action] of [[window,"beforeunload",leaving],[surfaceWindow,"beforeunload",leaving],[window,"pagehide",unloading]]){
      target.addEventListener(type,action);cleanup.push(()=>target.removeEventListener(type,action));
    }
    const processFile=surface.createElement("input");processFile.type="file";processFile.accept=".procx";processFile.hidden=true;container.append(processFile);
    async function importProcess(file){
      if(!file)return;
      try{
        const bpm=await C.readProcessFile(file,formRevision);
        if(closed)return;
        catalog={...(catalog||{}),revision:formRevision,...bpm};
        idx=0;cycled=false;dismissed.clear();showError("");view.dispatch({});view.focus();
      }catch(e){if(!closed)showError(e.message||"Não foi possível ler o PROCX.");}
    }
    processFile.onchange=()=>{const file=processFile.files[0];processFile.value="";importProcess(file);};
    const formFile=surface.createElement("input");formFile.type="file";formFile.accept=".seform";formFile.hidden=true;container.append(formFile);
    // Mantém as atividades BPM carregadas à mão quando o novo catálogo não as traz.
    function setCatalog(next){
      if(closed||!next)return;
      catalog={...next,activities:next.activities?.length?next.activities:catalog?.activities||[]};
      view.dispatch({});
    }
    async function importForm(file){
      if(!file)return;
      try{
        const form=await C.readFormFile(file,formRevision);
        if(closed)return;
        setCatalog(form);
        idx=0;cycled=false;dismissed.clear();showError("");view.dispatch({});view.focus();
      }catch(e){if(!closed)showError(e.message||"Não foi possível ler o SEFORM.");}
    }
    formFile.onchange=()=>{const file=formFile.files[0];formFile.value="";importForm(file);};
    // Registro único: barra superior, catálogo e linha de comandos mostram e executam estes mesmos itens.
    // Procurar "Verificar erros" percorre a página inteira: o resultado fica guardado e só é refeito
    // na abertura, nas tentativas da ribbon tardia e depois de cada comando nativo, nunca a cada tecla.
    let validateFound=false;
    function findValidate(){validateFound=!native.has||native.has("validate");}
    findValidate();
    function commands(){const busy=bridge.busy;return [
      {name:"salvar",run:()=>run("save",false),off:!native.save||busy,keys:"Ctrl+S"},
      {name:"salvar e sair",run:()=>run("save",true),off:!native.save||busy,keys:"Ctrl+Shift+S"},
      {name:"verificar erros",run:()=>run("validate"),off:!native.validate||!validateFound||busy},
      {name:"localizar",run:()=>openSearch(false),off:busy,keys:"Ctrl+F"},
      {name:"substituir",run:()=>openSearch(true),off:busy,keys:"Ctrl+H"},
      {name:"ir para linha",run:()=>CM.gotoLine(view),off:busy,keys:"Ctrl+G"},
      {name:"próximo SE",run:()=>navigate(1),off:busy},{name:"SE anterior",run:()=>navigate(-1),off:busy},
      ...editKeys.filter(([key])=>!["Mod-F2","Mod-Shift-z"].includes(key)).map(([,label,keys,action])=>({name:label.toLowerCase(),run:()=>action(view),off:busy,keys})),
      {name:"funções",run:openCatalog,off:busy},
      {name:"carregar contexto do formulário (SEFORM)",run:()=>formFile.click(),off:!formRevision||busy},
      {name:"carregar contexto BPM (PROCX)",run:()=>processFile.click(),off:!formRevision||busy},
      {name:"limpar contexto BPM",run:()=>{if(catalog){catalog={...catalog,activities:[],process:null};idx=0;cycled=false;view.dispatch({});}},off:!catalog?.activities?.length||busy},
      ...Object.entries(L.definitions).map(([name,[group]])=>({name,group,run:()=>insertFunction(name),off:busy}))
    ];}
    function execute(command){if(!command||command.off)return;closeCommandLine();closeCatalog();view.focus();command.run();}
    function navigate(dir){const lines=[];for(let i=1;i<=view.state.doc.lines;i++){const l=view.state.doc.line(i);if(/^\s*SE\s*\(/i.test(l.text))lines.push(l.from);}const p=view.state.selection.main.head,n=dir>0?lines.find(x=>x>p):lines.filter(x=>x<p).at(-1);if(n!=null)view.dispatch({selection:{anchor:n},scrollIntoView:true});view.focus();}
    // Linha de comandos
    function openCommandLine(){
      if(bridge.busy)return;
      closeCatalog();commandLine.hidden=false;input.value="";choice=-1;render();input.focus();view.dispatch({});
    }
    function closeCommandLine(){commandLine.hidden=true;hint.replaceChildren();options.replaceChildren();}
    const completes=({name})=>input.value!==""&&fold(name).startsWith(fold(input.value));
    function renderBar(list=commands()){for(const [button,name] of topBar)button.disabled=list.find(c=>c.name===name).off;}
    function render(){
      const list=commands();renderBar(list);
      if(commandLine.hidden)return;
      found=findCommands(list,input.value);choice=Math.min(choice,found.length-1);
      options.hidden=!found.length;
      options.replaceChildren(...found.map((c,i)=>{
        const row=el("div");row.id="option-"+i;row.setAttribute("role","option");row.setAttribute("aria-selected",String(i===choice));row.setAttribute("aria-disabled",String(c.off));
        row.append(el("span","",c.name),el("small","",c.keys||""));row.onclick=()=>execute(c);return row;
      }));
      options.scrollTop=0;options.children[choice]?.scrollIntoView({block:"nearest"});
      const chosen=found[choice];
      input.setAttribute("aria-activedescendant",chosen?"option-"+choice:"");
      hint.replaceChildren(...chosen?[el("i","",input.value),completes(chosen)?chosen.name.slice(input.value.length):(input.value?"  ":"")+chosen.name]:[]);
    }
    input.addEventListener("input",()=>{choice=input.value.trim()?0:-1;render();});
    input.addEventListener("keydown",e=>{
      const chosen=found[choice];
      if(e.isComposing)return;
      if(e.ctrlKey||e.metaKey){
        // Os atalhos da IDE continuam valendo aqui, em vez dos do navegador.
        const key=e.key.toLowerCase();
        if(key==="k"||key==="p"&&e.shiftKey){closeCommandLine();view.focus();}
        else if(/^[sfhg]$/.test(key)&&!e.altKey)execute(commands().find(c=>c.keys===(e.shiftKey?"Ctrl+Shift+":"Ctrl+")+key.toUpperCase()));
        else return;
        e.preventDefault();e.stopPropagation();return;
      }
      if(e.altKey)return;
      if(e.key==="Escape"){closeCommandLine();view.focus();}
      else if(e.key==="Enter")execute(chosen);
      // A melhor opção fica junto do campo e a lista sobe: ↑ avança, ↓ volta.
      else if(e.key==="ArrowUp"||e.key==="ArrowDown"){if(found.length){choice=e.key==="ArrowUp"?(choice+1)%found.length:(choice<1?found.length:choice)-1;render();}}
      else if(e.key==="Tab"||e.key==="ArrowRight"&&input.selectionStart===input.value.length){if(chosen){input.value=chosen.name;choice=0;render();}}
      else return;
      e.preventDefault();e.stopPropagation();
    });
    options.addEventListener("mousedown",e=>e.preventDefault());
    commandLine.addEventListener("focusout",e=>{if(commandLine.hidden||commandLine.contains(e.relatedTarget))return;closeCommandLine();if(!e.relatedTarget)view.focus();});
    // Barra superior e catálogo
    const topBar=[["Funções","funções"],["Verificar erros","verificar erros"],["Salvar","salvar"],["Salvar e sair","salvar e sair"]].map(([label,name])=>{
      const b=el("button","",label);b.onclick=()=>execute(commands().find(c=>c.name===name));header.append(b);return [b,name];
    });
    const functionsButton=topBar[0][0];functionsButton.className="first";functionsButton.setAttribute("aria-haspopup","menu");
    functionsButton.onclick=()=>catalogMenu.hidden?openCatalog():(closeCatalog(),view.focus());
    function openCatalog(){
      if(bridge.busy)return;
      closeCommandLine();
      const list=commands().filter(c=>c.group);
      catalogMenu.replaceChildren(...[...new Set(list.map(c=>c.group))].map(name=>{
        const group=el("div");group.setAttribute("role","group");group.setAttribute("aria-label",name);
        group.append(el("span","",name),...list.filter(c=>c.group===name).map(c=>{const b=el("button","",c.name);b.setAttribute("role","menuitem");b.onpointermove=()=>b.focus();b.onclick=()=>execute(c);return b;}));
        return group;
      }));
      catalogMenu.hidden=false;functionsButton.setAttribute("aria-expanded","true");catalogMenu.querySelector("button").focus();view.dispatch({});
    }
    function closeCatalog(){catalogMenu.hidden=true;functionsButton.setAttribute("aria-expanded","false");}
    catalogMenu.addEventListener("keydown",e=>{
      const items=[...catalogMenu.querySelectorAll("button")],at=items.indexOf(shadow.activeElement),group=items[at]?.parentElement;
      const next=({ArrowDown:items[at+1]||items[0],ArrowUp:items.at(at-1),Home:items[0],End:items.at(-1),
        ArrowRight:(group?.nextElementSibling||catalogMenu.firstChild).querySelector("button"),ArrowLeft:(group?.previousElementSibling||catalogMenu.lastChild).querySelector("button")})[e.key];
      if(next)next.focus();
      else if(["Escape","Tab"].includes(e.key)){closeCatalog();view.focus();}
      else return;
      e.preventDefault();e.stopPropagation();
    });
    catalogMenu.addEventListener("focusout",e=>{if(catalogMenu.hidden||catalogMenu.contains(e.relatedTarget)||e.relatedTarget===functionsButton)return;closeCatalog();if(!e.relatedTarget)view.focus();});
    render();
    // Gravação confirmada só com o texto inteiro idêntico; espaços diferentes já pedem uma decisão.
    if(draft!==null&&draft===start){keepDraft(null);showError("O SESuite recarregou a regra com o texto enviado.",true);}
    else if(draft!==null){
      recovering=true;
      const answered=()=>{recovering=false;keepDraft(null);};
      ask(root.SEBridge.sameCode(draft,start)?"O SESuite recarregou a regra com espaços ou linhas diferentes do seu último texto.":"O SESuite recarregou a regra sem o seu último texto.",
      [["Recuperar o meu texto",()=>{view.dispatch({changes:difference(view.state.doc.toString(),draft),annotations:CM.isolateHistory.of("full")});answered();}],["Descartar",answered]]);
    }
    view.focus();
    const instance={view,bridge,run,destroy,openCommandLine,editorDirty,config:opts,importProcess,importForm,setCatalog,onFailure:null};root.SEIDE.instance=instance;return instance;
    }catch(e){destroy();throw e;}
  }
  root.SEIDE={mount,config,defaults,editorTheme,blockSnippet,indentGenerated,formatIndent,indentAt,allOccurrences,findCommands,instance:null};
})(globalThis);
