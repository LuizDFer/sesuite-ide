(function(root){
  "use strict";
  if(root.SEIDE)return;
  const CM=root.SECodeMirror, L=root.SELanguage, S=root.SESnippets;
  const defaults={background:"#202124",foreground:"#dce0e6",keyword:"#c9a7ef",function:"#8ac9c1",string:"#c3d6a0",comment:"#838995",number:"#e6b69a",fontSize:15,lines:true,autocomplete:true,snippets:true};
  function config(raw={}){
    const out={...defaults};
    for(const k of ["background","foreground","keyword","function","string","comment","number"])if(/^#[0-9a-f]{6}$/i.test(raw[k]))out[k]=raw[k];
    if(Number.isInteger(raw.fontSize)&&raw.fontSize>=11&&raw.fontSize<=25)out.fontSize=raw.fontSize;
    for(const k of ["lines","autocomplete","snippets"])if(typeof raw[k]==="boolean")out[k]=raw[k];
    return out;
  }
  function mount(source,{native=root.SEBridge.nativeTextarea(source),catalog=null,settings={}}={}){
    if(root.SEIDE.instance)return root.SEIDE.instance;
    const opts=config(settings), start=native.read();
    const shell=document.createElement("section");shell.className="seide";shell.setAttribute("aria-label","SESuite IDE");
    const shadow=shell.attachShadow({mode:"open"}), container=document.createElement("main");container.className="workspace";
    const style=document.createElement("style");style.textContent=`
      :host{position:fixed;inset:0;z-index:2147483646;background:${opts.background};color:${opts.foreground};display:block;font:13px system-ui,sans-serif;color-scheme:dark}
      *{box-sizing:border-box}button,input,select{font:inherit;color:inherit}
      .workspace{display:flex;flex-direction:column;height:100%;overflow:hidden;background:${opts.background}}
      header{height:35px;flex:none;display:flex;align-items:center;gap:2px;padding:0 12px;border-bottom:1px solid #ffffff16}
      header button{border:0;background:transparent;padding:6px 10px;cursor:pointer;border-radius:3px}
      header button:hover{background:#ffffff12} button:disabled{opacity:.35;cursor:default}
      .editor{flex:1;min-height:0;position:relative}.cm-editor{height:100%;font-size:${opts.fontSize}px}.cm-scroller{overflow:auto;font-family:Consolas,"Cascadia Mono",monospace;line-height:1.6}
      .palette{position:absolute;z-index:3;top:45px;left:50%;transform:translateX(-50%);width:min(510px,95%);background:#292b30;border:1px solid #ffffff21;border-radius:5px;padding:5px;box-shadow:0 6px 20px #0005}
      .palette[hidden]{display:none}.palette input,.palette select{background:#202124;border:1px solid #ffffff20;padding:8px;border-radius:3px;min-width:0}
      .filter{display:flex;gap:5px}.filter input{flex:1}.results{max-height:340px;overflow-y:auto;margin-top:4px}
      .results button{display:flex;justify-content:space-between;text-align:left;width:100%;padding:8px;border:0;background:transparent;cursor:pointer}
      .results button[aria-selected=true]{background:#ffffff15}.results small{color:#979ba3}
      .error{flex:none;background:#542c31;padding:8px 12px;color:#ffced3;white-space:pre-wrap}.error[hidden]{display:none}
      .ghost{color:#777d88;opacity:.8;pointer-events:none;font-style:normal}
      .parameter-hint{font-size:.8em;color:#8c939e;padding-left:12px;pointer-events:none}
      .cm-scroller .cm-line{padding-left:8px}
    `;
    shadow.append(style,container);
    const header=document.createElement("header"), host=document.createElement("div"), error=document.createElement("div");
    host.className="editor"; error.className="error";error.hidden=true;error.setAttribute("role","alert");
    const palette=document.createElement("div");palette.className="palette";palette.hidden=true;
    const filter=document.createElement("div");filter.className="filter";
    const input=document.createElement("input");input.type="search";input.placeholder="Pesquisar comandos";input.setAttribute("aria-label","Pesquisar comandos");
    const select=document.createElement("select");select.setAttribute("aria-label","Categoria");
    const results=document.createElement("div");results.className="results";filter.append(input,select);palette.append(filter,results);
    container.append(header,error,host,palette);document.body.append(shell);
    let view,bridge,closed=false,idx=0,choice=0,commands=[],variables=[],indexTimer,saved=start;
    const showError=e=>{error.textContent=e||"";error.hidden=!e;};
    const lockComp=new CM.Compartment();
    const stream=CM.StreamLanguage.define({token(s){
      if(s.eatSpace())return null;
      if(s.match("//")){s.skipToEnd();return "comment";}
      if(s.match(/^(?:'[^']*'?|"[^"]*"?)/))return "string";
      if(s.match(/^\d+(?:\.\d+)?/))return "number";
      if(s.match(/^[A-Za-z_][A-Za-z0-9_]*/)){const w=s.current().toUpperCase();return L.words.includes(w)?"keyword":L.definitions[w]?"variableName":null;}
      s.next();return null;
    }});
    const highlight=CM.HighlightStyle.define([{tag:CM.tags.keyword,color:opts.keyword},{tag:CM.tags.variableName,color:opts.function},{tag:CM.tags.string,color:opts.string},{tag:CM.tags.comment,color:opts.comment},{tag:CM.tags.number,color:opts.number}]);
    function current(state){
      const sel=state.selection.main,line=state.doc.lineAt(sel.head);
      if(!opts.autocomplete||!sel.empty||state.selection.ranges.length!==1||view?.composing||bridge?.busy)return {values:[],prefix:""};
      return L.suggest(line.text,catalog,variables,sel.head-line.from);
    }
    class Ghost extends CM.WidgetType{
      constructor(value){super();this.value=value;}
      eq(other){return other.value===this.value;}
      toDOM(){const node=document.createElement("span");node.className="ghost";node.textContent=this.value;node.setAttribute("aria-hidden","true");return node;}
    }
    function choose(d){if(bridge.busy)return false;const a=current(view.state);if(!a.values.length)return false;idx=(idx+d+a.values.length)%a.values.length;view.dispatch({});return true;}
    class ParameterHint extends CM.WidgetType{
      constructor(value){super();this.value=value;}
      eq(other){return other.value===this.value;}
      toDOM(){const node=document.createElement("span");node.className="parameter-hint";node.textContent=this.value;node.setAttribute("aria-hidden","true");return node;}
    }
    function applyPlan(plan,line){
      if(!plan)return false;
      const change=plan.insert!==undefined?{from:line.from+plan.from,to:line.from+plan.to,insert:plan.insert}:undefined;
      view.dispatch({...(change?{changes:change}:{}),selection:{anchor:line.from+plan.cursor},scrollIntoView:true,userEvent:change?"input.complete":"select"});
      return true;
    }
    function accept(){
      const a=current(view.state);if(!a.values.length)return false;
      const line=view.state.doc.lineAt(view.state.selection.main.head),val=a.values[idx%a.values.length];
      idx=0;return applyPlan(L.accept(line.text,a,val,catalog),line);
    }
    function jump(dir){
      if(!opts.autocomplete||bridge.busy||view.composing||!view.state.selection.main.empty||view.state.selection.ranges.length!==1)return false;
      const p=view.state.selection.main.head,line=view.state.doc.lineAt(p);
      return applyPlan(L.move(line.text,p-line.from,dir),line);
    }
    function insertFunction(name){
      if(bridge.busy)return;
      const p=view.state.selection.main,t=L.template(name,catalog);
      if(!t)return;
      view.dispatch({changes:{from:p.from,to:p.to,insert:t.text},selection:{anchor:p.from+t.cursor},userEvent:"input.complete"});
      view.focus();
    }
    let dismissed=null;
    const origCurrent=current;
    function snippet(){if(!opts.snippets||bridge.busy)return false;const p=view.state.selection.main,line=view.state.doc.lineAt(p.head),cmd=line.text.trim().toLowerCase();if(!p.empty||p.head!==line.to||!["hide","show","disable"].includes(cmd))return false;
      try{const value=S.generate(catalog,cmd);view.dispatch({changes:{from:line.from,to:line.to,insert:value},selection:{anchor:line.from+value.length},userEvent:"input"});showError("");}catch(e){showError(e.message);}return true;}
    function wordFunction(){const p=view.state.selection.main,line=view.state.doc.lineAt(p.head),rel=p.head-line.from;const token=[...line.text.matchAll(/[A-Za-z_][A-Za-z0-9_]*(?=\s*\()/g)].find(m=>rel>=m.index&&rel<=m.index+m[0].length);
      return token&&L.definitions[token[0].toUpperCase()]?{name:token[0],from:line.from+token.index}:null;}
    function openFunction(){const fn=wordFunction();if(!fn||!native.dialog)return false;run("dialog",fn);return true;}
    async function run(action,arg){
      if(bridge.busy)return;
      showError("");render();
      const promise=bridge.run(action,arg);render();
      const r=await promise; if(!r.ok){showError(r.error);render();view.focus();return;}
      if(action==="save")saved=view.state.doc.toString();
      if(action==="return"||r.closed){destroy();return;}
      render();view.focus();
    }
    function destroy(){
      if(closed)return;closed=true;clearTimeout(indexTimer);window.removeEventListener("beforeunload",leaving);view.destroy();shell.remove();root.SEIDE.instance=null;
    }
    function leaving(e){if(!closed&&(bridge?.busy||view.state.doc.toString()!==saved)){e.preventDefault();e.returnValue="";}}
    function editorDirty(){return view.state.doc.toString()!==saved;}
    const shortcuts=[
      {key:"Mod-k",run:()=>{openPalette();return true;}},
      {key:"ArrowDown",run:()=>choose(1)},{key:"ArrowUp",run:()=>choose(-1)},{key:"ArrowRight",run:accept},
      {key:"Escape",run:()=>{if(!palette.hidden){hidePalette();return true;}const a=current(view.state);if(!a.values.length)return false;dismissed=view.state.selection.main.head;view.dispatch({});return true;}},
      {key:"Tab",run:()=>snippet()||jump(1)},{key:"Shift-Tab",run:()=>jump(-1)},
      {key:"Enter",run:()=>{const sel=view.state.selection.main;if(!sel.empty&&native.dialog){return openFunction();}return false;}}
    ];
    // Escape suppression is scoped to one document state and cursor.
    function update(u){
      if(u.docChanged){clearTimeout(indexTimer);indexTimer=setTimeout(()=>{variables=[...new Set([...view.state.doc.toString().matchAll(/^\s*([A-Za-z_]\w*)\s*=/gm)].map(m=>m[1]))].slice(0,500);},120);}
    }
    // Suppress the ghost immediately without intercepting normal navigation.
    const GhostSafe=CM.ViewPlugin.fromClass(class{
      constructor(v){this.decorations=this.build(v);}
      update(u){if(u.docChanged||u.selectionSet){idx=0;dismissed=null;}this.decorations=this.build(u.view);}
      build(v){
        const head=v.state.selection.main.head;
        if(dismissed===head)return CM.Decoration.none;
        const a=origCurrent(v.state),opt=a.values[idx%Math.max(1,a.values.length)],decs=[];
        if(opt){
          const ghost=L.ghost(a,opt,catalog);
          if(ghost)decs.push(CM.Decoration.widget({widget:new Ghost(ghost),side:1}).range(head));
        }
        if(a.hint&&a.ctx?.call.close!==null){
          const end=v.state.doc.lineAt(head).from+a.ctx.call.close+1;
          decs.push(CM.Decoration.widget({widget:new ParameterHint(a.hint),side:1}).range(end));
        }
        return CM.Decoration.set(decs,true);
      }
    },{decorations:v=>v.decorations});
    const guardKey=shortcuts.map(k=>["ArrowDown","ArrowUp","ArrowRight"].includes(k.key)?{...k,run:v=>dismissed===v.state.selection.main.head?false:k.run(v)}:k);
    const extensions=[CM.history(),CM.drawSelection(),CM.keymap.of([...guardKey,...CM.defaultKeymap,...CM.historyKeymap,...CM.searchKeymap,...CM.foldKeymap,CM.indentWithTab]),stream,CM.syntaxHighlighting(highlight),GhostSafe,CM.EditorView.updateListener.of(update),
      CM.EditorView.theme({"&":{backgroundColor:opts.background,color:opts.foreground},".cm-content":{caretColor:opts.foreground,padding:"12px 0"},".cm-gutters":{backgroundColor:opts.background,color:"#777d88",border:"none"},".cm-activeLine":{backgroundColor:"#ffffff08"},".cm-cursor":{borderLeftColor:opts.foreground},".cm-selectionBackground":{backgroundColor:"#525663 !important"}},{dark:true}),
      lockComp.of([CM.EditorState.readOnly.of(false),CM.EditorView.editable.of(true)]),
      CM.indentService.of((ctx,pos)=>{const prev=ctx.state.doc.lineAt(Math.max(0,pos-1));return /^\s*SE\s*\(/i.test(prev.text)?prev.text.match(/^\s*/)[0].length+4:null;}),
      CM.foldService.of((state,from,to)=>{const line=state.doc.lineAt(from);if(!/^\s*SE\s*\(/i.test(line.text))return null;let depth=1;for(let i=line.number+1;i<=state.doc.lines;i++){const l=state.doc.line(i);if(/^\s*SE\s*\(/i.test(l.text))depth++;if(/^\s*FIM\b/i.test(l.text)&&!--depth)return {from:line.to,to:l.from};}return null;}),
      CM.EditorView.domEventHandlers({keydown:(e)=>{
        if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="s"){
          e.preventDefault();e.stopPropagation();
          if(native.save)run("save",e.shiftKey);else showError("Salvamento nativo não homologado. Use Arquivo > Voltar ao original.");
          return true;
        }return false;
      },click:(e,v)=>{if(!native.dialog||bridge?.busy||e.button!==0)return false;const click=v.posAtCoords({x:e.clientX,y:e.clientY});if(click==null)return false;const line=v.state.doc.lineAt(click);const f=[...line.text.matchAll(/[A-Za-z_][A-Za-z0-9_]*(?=\s*\()/g)].find(m=>click-line.from>=m.index&&click-line.from<m.index+m[0].length);if(f&&L.definitions[f[0].toUpperCase()]){run("dialog",{name:f[0],from:line.from+f.index});return true;}return false;}})
    ];
    if(opts.lines)extensions.push(CM.lineNumbers());
    view=new CM.EditorView({state:CM.EditorState.create({doc:start,extensions}),parent:host,root:shadow});
    bridge=new root.SEBridge.Bridge(native,{read:()=>view.state.doc.toString(),write:text=>view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},userEvent:"input.native"}),lock:yes=>view.dispatch({effects:lockComp.reconfigure([CM.EditorState.readOnly.of(yes),CM.EditorView.editable.of(!yes)])})});
    window.addEventListener("beforeunload",leaving);
    function actions(){return [
      ["Salvar","Arquivo",()=>run("save",false),!native.save||bridge.busy],
      ["Salvar e sair","Arquivo",()=>run("save",true),!native.save||bridge.busy],
      ["Verificar erros","Arquivo",()=>run("validate"),!native.validate||bridge.busy],
      ["Voltar ao original","Arquivo",()=>run("return"),bridge.busy],
      ["Localizar e substituir","Editar",()=>CM.openSearchPanel(view),bridge.busy],
      ["Próximo SE","Navegar",()=>navigate(1),bridge.busy],["SE anterior","Navegar",()=>navigate(-1),bridge.busy],
      ...Object.entries(L.definitions).map(([name,[cat]])=>[name,cat,()=>insertFunction(name),bridge.busy])
    ];}
    function navigate(dir){const lines=[];for(let i=1;i<=view.state.doc.lines;i++){const l=view.state.doc.line(i);if(/^\s*SE\s*\(/i.test(l.text))lines.push(l.from);}const p=view.state.selection.main.head,n=dir>0?lines.find(x=>x>p):lines.filter(x=>x<p).at(-1);if(n!=null)view.dispatch({selection:{anchor:n},scrollIntoView:true});view.focus();}
    function hidePalette(){palette.hidden=true;view.focus();}
    function openPalette(category=""){if(bridge.busy)return;palette.hidden=false;input.value="";select.value=category;choice=0;render();input.focus();}
    function render(){if(palette.hidden)return;const q=input.value.trim().toUpperCase();commands=actions().filter(x=>(!select.value||x[1]===select.value)&&x[0].toUpperCase().includes(q));choice=Math.min(choice,Math.max(0,commands.length-1));results.replaceChildren();commands.forEach((x,i)=>{const b=document.createElement("button"),label=document.createElement("span"),tag=document.createElement("small");label.textContent=x[0];tag.textContent=x[1];b.append(label,tag);b.disabled=x[3];b.setAttribute("aria-selected",String(i===choice));b.onclick=()=>{hidePalette();x[2]();};results.append(b);});}
    for(const label of ["","Arquivo","Editar","Navegar",...new Set(Object.values(L.definitions).map(x=>x[0]))]){const option=document.createElement("option");option.value=label;option.textContent=label||"Todas";select.append(option);}
    input.addEventListener("input",()=>{choice=0;render();});select.addEventListener("change",()=>{choice=0;render();});
    palette.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();hidePalette();}else if(["ArrowDown","ArrowUp"].includes(e.key)&&e.target===input){e.preventDefault();choice=(choice+(e.key==="ArrowDown"?1:-1)+commands.length)%Math.max(1,commands.length);render();results.children[choice]?.scrollIntoView({block:"nearest"});}else if(e.key==="Enter"&&e.target===input){e.preventDefault();const a=commands[choice];if(a&&!a[3]){hidePalette();a[2]();}}});
    for(const [label,category] of [["Arquivo","Arquivo"],["Editar","Editar"],["Navegar","Navegar"],["Funções",""]]){const b=document.createElement("button");b.textContent=label;b.onclick=()=>openPalette(category);header.append(b);}
    view.focus();
    variables=[...new Set([...start.matchAll(/^\s*([A-Za-z_]\w*)\s*=/gm)].map(m=>m[1]))].slice(0,500);
    const instance={view,bridge,run,destroy,openPalette,editorDirty,config:opts};root.SEIDE.instance=instance;return instance;
  }
  root.SEIDE={mount,config,defaults,instance:null};
})(globalThis);
