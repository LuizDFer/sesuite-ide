(function(root){
  "use strict";
  if(root.SEIDE)return;
  const CM=root.SECodeMirror, L=root.SELanguage, S=root.SESnippets, C=root.SECatalog;
  const defaults={background:"#202124",foreground:"#dce0e6",keyword:"#c9a7ef",function:"#8ac9c1",string:"#c3d6a0",comment:"#838995",number:"#e6b69a",surface:"#292b30",selection:"#525663",gutter:"#777d88",accent:"#8ac9c1",fontSize:15,lines:true,autocomplete:true,snippets:true,arrowSuggestions:true,rightAccept:true,tabAccept:true,menu:true};
  function config(raw={}){
    const out={...defaults};
    for(const k of ["background","foreground","keyword","function","string","comment","number","surface","selection","gutter","accent"])if(/^#[0-9a-f]{6}$/i.test(raw[k]))out[k]=raw[k];
    if(Number.isInteger(raw.fontSize)&&raw.fontSize>=11&&raw.fontSize<=25)out.fontSize=raw.fontSize;
    for(const k of ["lines","autocomplete","snippets","arrowSuggestions","rightAccept","tabAccept","menu"])if(typeof raw[k]==="boolean")out[k]=raw[k];
    return out;
  }
  const blockType=text=>text.trimStart().match(/^(SE|SENAO|FIM)(?=\s|\(|$)/i)?.[1].toUpperCase()||"";
  const leading=text=>text.match(/^[ \t]*/)[0];
  function blockSnippet(text,pos=text.length){
    if(pos!==text.length||!/^[ \t]*SE[ \t]*$/i.test(text))return null;
    const indent=leading(text);
    return {text:indent+"SE()\n"+indent+"    \n"+indent+"FIM",cursor:indent.length+3};
  }
  const indentGenerated=(text,indent)=>text.split("\n").map(line=>line?indent+line:"").join("\n");
  function formatIndent(text){
    let depth=0, quote="", parens=0;
    return text.split("\n").map(line=>{
      const content=line.trimStart(), continued=parens>0, wasQuoted=!!quote;
      const block=continued||wasQuoted?"":blockType(content);
      if(block==="FIM"||block==="SENAO")depth=Math.max(0,depth-1);
      const formatted=wasQuoted||!content?line:" ".repeat((depth+(continued?1:0))*4)+content;
      if(block==="SE"||block==="SENAO")depth++;
      for(let i=0;i<content.length;i++){
        const c=content[i],next=content[i+1];
        if(quote){if(c==="\\"&&(next===quote||next==="\\")){i++;continue;}if(c===quote){if(next===quote)i++;else quote="";}continue;}
        if(c==="/"&&next==="/")break;
        if(c==="'"||c==='"')quote=c;
        else if(c==="(")parens++;
        else if(c===")")parens=Math.max(0,parens-1);
      }
      return formatted;
    }).join("\n");
  }
  function indentAt(ctx,pos){
    const line=ctx.lineAt(pos);
    if(line.from===0)return 0;
    let prev=ctx.lineAt(line.from-1);
    while(!prev.text.trim()&&prev.from>0)prev=ctx.lineAt(prev.from-1);
    const top=blockType(prev.text),current=blockType(line.text);
    return Math.max(0,ctx.lineIndent(prev.from)+(["SE","SENAO"].includes(top)?4:0)-(["FIM","SENAO"].includes(current)?4:0));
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
    const border="1px solid "+opts.selection, focus="1px solid "+opts.accent;
    const panel={width:"fit-content",maxWidth:"100%",margin:"5px 8px 2px auto",padding:"6px 26px 6px 7px",border,borderRadius:"5px",backgroundColor:opts.surface,color:opts.foreground,font:"12px system-ui,sans-serif"};
    const control={font:"inherit",color:opts.foreground,backgroundColor:opts.background,backgroundImage:"none",border,borderRadius:"3px",padding:"4px 6px",margin:"2px"};
    return {
      "&":{backgroundColor:opts.background,color:opts.foreground,colorScheme:"dark"},
      ".cm-content":{caretColor:opts.foreground,padding:"8px 0"},
      ".cm-gutters":{backgroundColor:opts.background,color:opts.gutter,border:"none"},
      ".cm-activeLine, .cm-activeLineGutter":{backgroundColor:opts.selection+"24"},
      ".cm-cursor, .cm-dropCursor":{borderLeftColor:opts.foreground},
      ".cm-selectionBackground":{backgroundColor:opts.selection+" !important"},
      ".cm-foldPlaceholder":{backgroundColor:"transparent",border:"none",color:opts.foreground,opacity:".65",borderRadius:"3px",margin:"0 .2em",padding:"0 .15em",cursor:"pointer"},
      ".cm-foldPlaceholder:hover":{backgroundColor:opts.selection+"40",color:opts.accent,opacity:"1"},
      ".cm-foldGutter .cm-gutterElement":{padding:"0 2px",color:opts.gutter,cursor:"pointer"},
      ".cm-panels":{backgroundColor:"transparent",color:opts.foreground,border:"none"},
      ".cm-panel.cm-search, .cm-panel.cm-dialog":panel,
      ".cm-textfield, .cm-button":control,
      ".cm-button:hover, .cm-button:active":{backgroundColor:opts.selection,backgroundImage:"none"},
      ".cm-textfield:focus-visible, .cm-button:focus-visible":{outline:focus,outlineOffset:"1px"},
      ".cm-dialog-close, .cm-search [name=close]":{color:opts.foreground,backgroundColor:"transparent",border:"none",cursor:"pointer"},
      ".cm-search label":{whiteSpace:"nowrap"},
      ".cm-search input[type=checkbox]":{accentColor:opts.accent},
      ".cm-tooltip":{backgroundColor:opts.surface,color:opts.foreground,border,borderRadius:"4px"},
      ".cm-tooltip-section:not(:first-child)":{borderTop:border},
      ".cm-tooltip.cm-tooltip-above .cm-tooltip-arrow:before":{borderTopColor:opts.selection},
      ".cm-tooltip.cm-tooltip-above .cm-tooltip-arrow:after":{borderTopColor:opts.surface},
      ".cm-tooltip.cm-tooltip-below .cm-tooltip-arrow:before":{borderBottomColor:opts.selection},
      ".cm-tooltip.cm-tooltip-below .cm-tooltip-arrow:after":{borderBottomColor:opts.surface},
      ".cm-searchMatch":{backgroundColor:opts.accent+"30",outline:"1px solid "+opts.accent+"55"},
      ".cm-searchMatch.cm-searchMatch-selected":{backgroundColor:opts.accent+"55"},
      ".cm-selectionMatch":{backgroundColor:opts.accent+"25",outline:"1px solid "+opts.accent+"3e"},
      "&.cm-focused .cm-matchingBracket":{backgroundColor:opts.accent+"25",outline:"1px solid "+opts.accent+"60"},
      "&.cm-focused .cm-nonmatchingBracket":{backgroundColor:"#ff555530",outline:"1px solid #ff555560"}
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
      *{box-sizing:border-box}button,input,select{font:inherit;color:inherit}
      .workspace{display:flex;flex-direction:column;height:100%;overflow:hidden;background:${opts.background};color:${opts.foreground};font:13px system-ui,sans-serif;color-scheme:dark}
      header{height:28px;flex:none;display:flex;align-items:center;gap:1px;padding:0 8px;border-bottom:1px solid ${opts.selection}44;font-size:12px}header[hidden]{display:none}
      header button{border:0;background:transparent;padding:4px 8px;cursor:pointer;border-radius:2px}
      header button:hover{background:#ffffff12} button:disabled{opacity:.35;cursor:default}
      .editor{flex:1;min-height:0;position:relative}.cm-editor{height:100%;font-size:${opts.fontSize}px}.cm-scroller{overflow:auto;font-family:Consolas,"Cascadia Mono",monospace;line-height:1.6}
      .palette{position:absolute;z-index:3;top:45px;left:50%;transform:translateX(-50%);width:min(460px,95%);background:${opts.surface};border:1px solid ${opts.selection};border-radius:4px;padding:4px;box-shadow:0 4px 12px #0004}
      .palette[hidden]{display:none}.palette input,.palette select{background:${opts.background};border:1px solid ${opts.selection}80;padding:6px 8px;border-radius:2px;min-width:0}
      .filter{display:flex;gap:5px}.filter input{flex:1}.results{max-height:340px;overflow-y:auto;margin-top:4px}
      .results button{display:flex;justify-content:space-between;text-align:left;width:100%;padding:6px 8px;border:0;background:transparent;cursor:pointer}
      .results button[aria-selected=true]{background:${opts.selection}}.results small{color:${opts.foreground};opacity:.65}
      .error{flex:none;background:#542c31;padding:8px 12px;color:#ffced3;white-space:pre-wrap}.error[hidden]{display:none}.error.notice{background:${opts.surface};color:${opts.foreground}}
      .question{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:#542c31;color:#ffced3;padding:8px 12px}.question[hidden]{display:none}
      .question button{border:1px solid #ffced380;border-radius:3px;background:transparent;padding:3px 9px;cursor:pointer}
      .ghost{color:${opts.gutter};pointer-events:none;font-style:normal;user-select:none;white-space:pre;background:transparent;border:0}
      .ghost-label{font-size:.8em;color:${opts.gutter};padding-left:12px;pointer-events:none;opacity:.75}
      .fn-call{text-decoration:underline;text-decoration-color:${opts.function}66;text-decoration-thickness:1px;text-underline-offset:3px;cursor:pointer}
      .parameter-hint{font-size:.8em;color:${opts.gutter};padding-left:12px;pointer-events:none}
      .cm-scroller .cm-line{padding-left:8px}
      .editor .se-fold,.editor .cm-foldPlaceholder{background:transparent!important;border:0!important;box-shadow:none!important;color:${opts.foreground};opacity:.65;border-radius:3px;display:inline;margin:0 .28em;padding:0 .1em;cursor:pointer;user-select:none}
      .editor .se-fold:hover,.editor .cm-foldPlaceholder:hover{background:${opts.selection}55!important;color:${opts.accent};opacity:1}
      .editor .cm-panels{background:transparent!important;color:${opts.foreground};border:0!important}
      .editor .cm-panel:is(.cm-dialog,.cm-search){background:${opts.surface}!important;color:${opts.foreground};border:1px solid ${opts.selection}!important}
      .editor .cm-panel :is(.cm-button,.cm-textfield){background:${opts.background}!important;color:${opts.foreground};border:1px solid ${opts.selection}!important}
      .editor .cm-panel .cm-button:hover{background:${opts.selection}!important}
      .editor:not(.replace-open) .cm-search :is(br,[name=replace],[name=replaceAll]){display:none}
      header button:focus-visible,.palette :is(input,select,button):focus-visible{outline:1px solid ${opts.accent};outline-offset:1px}
    `;
    shadow.append(style,container);
    const header=surface.createElement("header"), host=surface.createElement("div"), error=surface.createElement("div");
    header.hidden=!opts.menu;host.className="editor"; error.className="error";error.hidden=true;error.setAttribute("role","alert");
    const palette=surface.createElement("div");palette.className="palette";palette.hidden=true;
    const filter=surface.createElement("div");filter.className="filter";
    const input=surface.createElement("input");input.type="search";input.placeholder="Pesquisar comandos";input.setAttribute("aria-label","Pesquisar comandos");
    const select=surface.createElement("select");select.setAttribute("aria-label","Categoria");
    const results=surface.createElement("div");results.className="results";filter.append(input,select);palette.append(filter,results);
    const question=surface.createElement("div");question.className="question";question.hidden=true;question.setAttribute("role","alert");
    container.append(header,error,question,host,palette);
    cleanup.push(()=>native.dispose?.());
    if(fullWindow){native.cover=root.SEBridge.coverEditor(shell,surface);cleanup.push(native.cover.remove);}
    else{surface.body.append(shell);cleanup.push(()=>shell.remove());}
    let view,bridge,syncTimer=0,saving=false,diverged=false,recovering=false,idx=0,cycled=false,choice=0,commands=[],symbolPrefix=null,symbols=[],saved=start;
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
      if(s.match(/^[A-Za-z_][A-Za-z0-9_]*/)){const w=s.current().toUpperCase();return L.words.includes(w)?"keyword":L.definitions[w]?"variableName":null;}
      s.next();return null;
    }});
    const highlight=CM.HighlightStyle.define([{tag:CM.tags.keyword,color:opts.keyword},{tag:CM.tags.variableName,color:opts.function},{tag:CM.tags.string,color:opts.string},{tag:CM.tags.comment,color:opts.comment},{tag:CM.tags.number,color:opts.number}]);
    function current(state,{manual=false}={}){
      const sel=state.selection.main,line=state.doc.lineAt(sel.head),rel=sel.head-line.from;
      if(!opts.autocomplete||!sel.empty||state.selection.ranges.length!==1||view?.composing||state.readOnly||bridge?.busy||!palette.hidden||(!manual&&dismissed.has(sel.head)))return {values:[],prefix:""};
      const prefixText=state.doc.sliceString(0,line.from);
      if(prefixText!==symbolPrefix){symbolPrefix=prefixText;symbols=L.indexSymbols(prefixText);}
      const proposal=L.suggest(line.text,catalog,symbols,rel);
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
      ["Shift-Alt-f","Formatar regra","Shift+Alt+F",formatDocument],
      ["Mod-/","Alternar comentário de linha","Ctrl+/",CM.toggleLineComment],
      ["Mod-z","Desfazer","Ctrl+Z",CM.undo],
      ["Mod-y","Refazer","Ctrl+Y",CM.redo],
      ["Mod-Shift-z","Refazer","Ctrl+Shift+Z",CM.redo]
    ];
    const shortcuts=[
      {key:"Mod-k",run:()=>{openPalette();return true;}},
      {key:"Mod-Shift-p",run:()=>{openPalette();return true;},preventDefault:true},
      {key:"Mod-f",run:()=>openSearch(false),scope:"editor search-panel",preventDefault:true},
      {key:"Mod-h",run:()=>openSearch(true),scope:"editor search-panel",preventDefault:true},
      {key:"Mod-g",run:CM.gotoLine,preventDefault:true},
      ...editKeys.map(([key,,,run])=>({key,run,preventDefault:true})),
      {key:"ArrowDown",run:()=>opts.arrowSuggestions&&choose(1)},{key:"ArrowUp",run:()=>opts.arrowSuggestions&&choose(-1)},{key:"ArrowRight",run:()=>opts.rightAccept&&accept()},
      {key:"Ctrl-Space",run:()=>choose(1,true)},{key:"Ctrl-Shift-Space",run:()=>choose(-1,true)},
      {key:"Escape",run:()=>{if(!palette.hidden){hidePalette();return true;}if(CM.closeSearchPanel(view))return true;if(view.state.selection.ranges.length>1)return CM.simplifySelection(view);const a=current(view.state);if(!offered(a,selected(a))&&!a.hint)return false;dismissed.add(view.state.selection.main.head);idx=0;cycled=false;view.dispatch({});return true;}},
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
    const extensions=[CM.history(),CM.drawSelection(),CM.EditorState.allowMultipleSelections.of(true),CM.EditorView.clickAddsSelectionRange.of(e=>e.altKey&&!e.ctrlKey&&!e.metaKey),CM.highlightActiveLine(),CM.highlightSelectionMatches({highlightWordAroundCursor:true,wholeWords:true,minSelectionLength:2}),CM.bracketMatching(),CM.search({top:true}),CM.indentUnit.of("    "),CM.indentOnInput(),CM.EditorState.phrases.of({"Find":"Localizar","Replace":"Substituir","next":"Próximo","previous":"Anterior","all":"Todos","match case":"Aa","regexp":".*","by word":"Palavra","replace":"Substituir","replace all":"Substituir tudo","close":"Fechar","Go to line":"Ir para linha","go":"Ir","folded code":"Código recolhido","unfold":"Expandir código","Fold line":"Recolher bloco","Unfold line":"Expandir bloco"}),CM.keymap.of([...shortcuts,...CM.defaultKeymap,...CM.historyKeymap,...CM.searchKeymap,...CM.foldKeymap,CM.indentWithTab]),stream,CM.syntaxHighlighting(highlight),GhostSafe,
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
    extensions.push(CM.EditorView.updateListener.of(u=>{
      if(!u.docChanged)return;
      if(error.classList.contains("notice"))showError("");
      clearTimeout(syncTimer);syncTimer=setTimeout(push,300);
    }));
    if(opts.lines)extensions.push(CM.lineNumbers(),CM.highlightActiveLineGutter(),CM.foldGutter());
    view=new CM.EditorView({state:CM.EditorState.create({doc:start,extensions}),parent:host,root:shadow});cleanup.push(()=>view.destroy());
    bridge=new root.SEBridge.Bridge(native,{read:()=>view.state.doc.toString(),write:text=>view.dispatch({changes:difference(view.state.doc.toString(),text),userEvent:"input.native",annotations:CM.isolateHistory.of("full")}),lock:yes=>view.dispatch({effects:lockComp.reconfigure([CM.EditorState.readOnly.of(yes),CM.EditorView.editable.of(!yes)])})});
    function restoreDialogFocus(e){
      if(!e.target.closest?.(".cm-goto-line"))return;
      if(e.type==="keydown"&&!["Enter","Escape"].includes(e.key))return;
      if(e.type==="click"&&!e.target.closest(".cm-dialog-close"))return;
      queueMicrotask(()=>{if(!closed&&!host.querySelector(".cm-goto-line"))view.focus();});
    }
    for(const event of ["keydown","submit","click"])host.addEventListener(event,restoreDialogFocus);
    const watchTimer=setInterval(watch,500);cleanup.push(()=>{clearInterval(watchTimer);clearTimeout(syncTimer);});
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
    function actions(){return [
      ["Salvar","Arquivo",()=>run("save",false),!native.save||bridge.busy,"Ctrl+S"],
      ["Salvar e sair","Arquivo",()=>run("save",true),!native.save||bridge.busy,"Ctrl+Shift+S"],
      ["Verificar erros","Arquivo",()=>run("validate"),!native.validate||(native.has&&!native.has("validate"))||bridge.busy],
      ["Carregar contexto do formulário (SEFORM)","Arquivo",()=>formFile.click(),!formRevision||bridge.busy],
      ["Carregar contexto BPM (PROCX)","Arquivo",()=>processFile.click(),!formRevision||bridge.busy],
      ["Limpar contexto BPM","Arquivo",()=>{if(catalog){catalog={...catalog,activities:[],process:null};idx=0;cycled=false;view.dispatch({});}},!catalog?.activities?.length||bridge.busy],
      ["Localizar","Editar",()=>openSearch(false),bridge.busy,"Ctrl+F"],
      ["Substituir","Editar",()=>openSearch(true),bridge.busy,"Ctrl+H"],
      ["Ir para linha","Navegar",()=>CM.gotoLine(view),bridge.busy,"Ctrl+G"],
      ...editKeys.filter(([key])=>!["Mod-F2","Mod-Shift-z"].includes(key)).map(([,label,hint,run])=>[label,"Editar",()=>run(view),bridge.busy,hint]),
      ["Próximo SE","Navegar",()=>navigate(1),bridge.busy],["SE anterior","Navegar",()=>navigate(-1),bridge.busy],
      ...Object.entries(L.definitions).map(([name,[cat]])=>[name,cat,()=>insertFunction(name),bridge.busy])
    ];}
    function navigate(dir){const lines=[];for(let i=1;i<=view.state.doc.lines;i++){const l=view.state.doc.line(i);if(/^\s*SE\s*\(/i.test(l.text))lines.push(l.from);}const p=view.state.selection.main.head,n=dir>0?lines.find(x=>x>p):lines.filter(x=>x<p).at(-1);if(n!=null)view.dispatch({selection:{anchor:n},scrollIntoView:true});view.focus();}
    function hidePalette(){palette.hidden=true;view.dispatch({});view.focus();}
    function openPalette(category=""){if(bridge.busy)return;palette.hidden=false;view.dispatch({});input.value="";select.value=category;choice=0;render();input.focus();}
    function render(){if(palette.hidden)return;const q=input.value.trim().toUpperCase();commands=actions().filter(x=>(!select.value||x[1]===select.value)&&x[0].toUpperCase().includes(q));choice=Math.min(choice,Math.max(0,commands.length-1));results.replaceChildren();commands.forEach((x,i)=>{const b=surface.createElement("button"),label=surface.createElement("span"),tag=surface.createElement("small");label.textContent=x[0];tag.textContent=x[4]||x[1];b.append(label,tag);b.disabled=x[3];b.setAttribute("aria-selected",String(i===choice));b.onclick=()=>{hidePalette();x[2]();};results.append(b);});}
    for(const label of ["","Arquivo","Editar","Navegar",...new Set(Object.values(L.definitions).map(x=>x[0]))]){const option=surface.createElement("option");option.value=label;option.textContent=label||"Todas";select.append(option);}
    input.addEventListener("input",()=>{choice=0;render();});select.addEventListener("change",()=>{choice=0;render();});
    palette.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();hidePalette();}else if(["ArrowDown","ArrowUp"].includes(e.key)&&e.target===input){e.preventDefault();choice=(choice+(e.key==="ArrowDown"?1:-1)+commands.length)%Math.max(1,commands.length);render();results.children[choice]?.scrollIntoView({block:"nearest"});}else if(e.key==="Enter"&&e.target===input){e.preventDefault();const a=commands[choice];if(a&&!a[3]){hidePalette();a[2]();}}});
    for(const [label,category] of [["Arquivo","Arquivo"],["Editar","Editar"],["Navegar","Navegar"],["Funções",""]]){const b=surface.createElement("button");b.textContent=label;b.onclick=()=>openPalette(category);header.append(b);}
    // Gravação confirmada só com o texto inteiro idêntico; espaços diferentes já pedem uma decisão.
    if(draft!==null&&draft===start){keepDraft(null);showError("O SESuite recarregou a regra com o texto enviado.",true);}
    else if(draft!==null){
      recovering=true;
      const answered=()=>{recovering=false;keepDraft(null);};
      ask(root.SEBridge.sameCode(draft,start)?"O SESuite recarregou a regra com espaços ou linhas diferentes do seu último texto.":"O SESuite recarregou a regra sem o seu último texto.",
      [["Recuperar o meu texto",()=>{view.dispatch({changes:difference(view.state.doc.toString(),draft),annotations:CM.isolateHistory.of("full")});answered();}],["Descartar",answered]]);
    }
    view.focus();
    const instance={view,bridge,run,destroy,openPalette,editorDirty,config:opts,importProcess,importForm,setCatalog,onFailure:null};root.SEIDE.instance=instance;return instance;
    }catch(e){destroy();throw e;}
  }
  root.SEIDE={mount,config,defaults,editorTheme,blockSnippet,indentGenerated,formatIndent,indentAt,allOccurrences,instance:null};
})(globalThis);
