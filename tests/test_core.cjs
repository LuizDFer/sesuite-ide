const {test}=require("node:test"),a=require("node:assert/strict"),{Bridge,sameCode,ruleKey}=require("../extension/bridge.js"),C=require("../extension/catalog.js"),S=require("../extension/snippets.js"),L=require("../extension/language.js");
function fixture(){
  const group=(id,x,y,w,h)=>({idstruct:id,fgtype:"7",vlposx:x,vlposy:y,vlwidth:w,vlheight:h});
  const field=(id,a,x,y,required="1")=>({idstruct:id,fgtype:"3",oidattributemodel:a,fgrequired:required,vlposx:x,vlposy:y,vlwidth:50,vlheight:20});
  return {formData:{r:{oid:"r"}},oidentity:"e",entityList:{e:{idname:"tab"}},AttListData:{a:{oidattrmodel:"a",idname:"executor"},b:{oidattrmodel:"b",idname:"nome"}},itemList:{g:group("fdPai",0,0,500,500),h:group("fdFilho",10,50,300,300),f:field("iptExecutor","a",20,60),j:field("iptNome","b",350,20)}};
}
const normalize=f=>C.catalog(C.normalizeExport({form:f}));
test("editable presets and requirement are offered only where compatible",()=>{
  const c=normalize(fixture());
  const line="x = ACAOGRUPO('fdPai';'Ex';'')";
  const pos=line.indexOf("Ex")+2,p=L.suggest(line,c,[],pos),values=p.values;
  for(const action of ["Exibir,Habilitar,Recarregar","Exibir,Habilitar,Requerido,Recarregar","Exibir,Habilitar,Não requerido,Recarregar"]){
    a.ok(values.includes(action));
    const plan=L.accept(line,p,action,c);
    a.equal(line.slice(0,plan.from)+plan.insert+line.slice(plan.to),"x = ACAOGRUPO('fdPai';'"+action+"';'')");
  }
  a.ok(L.suggest("x = ACAOGRUPO('fdPai';'Exibir,Habilitar,Req",c).values.includes("Requerido"));
  a.ok(!L.suggest("x = ACAOGRUPO('fdPai';'Exibir,Habilitar,Requerido,",c).values.includes("Não requerido"));
  const graphic=L.suggest("x = ACAOITEMGRAFICO('fdPai';'Ex",c).values;
  a.ok(graphic.includes("Exibir,Habilitar"));
  a.ok(graphic.every(v=>!/Requerido|Recarregar/i.test(v)));
});
test("context and case",()=>{const c=normalize(fixture());a.ok(L.suggest("x = acaog",c).values.includes("ACAOGRUPO"));a.deepEqual(L.suggest("x = ACAOGRUPO('fd",c).values,["fdPai","fdFilho"]);a.ok(L.suggest("x = ACAOGRUPO('fdPai';'Ex",c).values.includes("Exibir"));a.deepEqual(L.suggest("// ACAO",c).values,[]);a.deepEqual(L.suggest("",c).values,[]);});
function pair(text="original"){let current=text,original=text,count=0,locks=[];const n={read:()=>original,write:v=>{original=v},save:async()=>{count++;return {ok:true}},dialog:async()=>{original+="!";return {ok:true}},validate:async()=>({ok:true})};const e={read:()=>current,write:v=>{current=v},lock:v=>locks.push(v)};return {n,e,b:new Bridge(n,e),change:v=>{current=v},external:v=>{original=v},count:()=>count,locks};}
test("roundtrip data, unicode, quotes, multiline",async()=>{const p=pair();for(let i=0;i<200;i++){const code="x = ACAOGRUPO('fd"+i+"';'Exibir';'')\n// ação ç 😄 "+i; p.change(code);a.equal((await p.b.run("save")).ok,true);a.equal(p.n.read(),code);a.equal(p.e.read(),code);}a.equal(p.count(),200);});
test("duplicate while pending",async()=>{const p=pair();let resolve;p.n.save=()=>new Promise(r=>resolve=r);p.change("draft");const first=p.b.run("save");const second=await p.b.run("save");a.equal(second.ok,false);await Promise.resolve();resolve({ok:true});a.equal((await first).ok,true);a.deepEqual(p.locks,[true,false]);});
test("failed save preserves and permits explicit retry",async()=>{const p=pair();p.n.save=async()=>({ok:false,error:"falha"});p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.e.read(),"draft");p.n.save=async()=>({ok:true});a.equal((await p.b.run("save")).ok,true);});
test("truncated write suppresses save",async()=>{const p=pair();p.n.write=v=>p.external(v.slice(0,-1));p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.count(),0);a.equal(p.e.read(),"draft");});
test("external edit never overwritten",async()=>{const p=pair();p.external("changed");p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.n.read(),"changed");a.equal(p.e.read(),"draft");});
test("typing is pushed and native changes are pulled; divergence keeps both until the user chooses",async()=>{
  const p=pair();p.change("draft");p.b.push();a.equal(p.n.read(),"draft");a.equal(p.b.pull(),"");
  p.external("nativo");a.equal(p.b.pull(),"pulled");a.equal(p.e.read(),"nativo");
  p.change("meu");p.external("dele");a.throws(()=>p.b.push(),/preservado/);
  const both=()=>{a.equal(p.e.read(),"meu");a.equal(p.n.read(),"dele");};
  for(let i=0;i<3;i++)a.equal(p.b.pull(),"diverged");
  both();a.throws(()=>p.b.push(),/preservado/);a.equal((await p.b.run("save")).ok,false);a.equal(p.count(),0);both();
  const seen=[],write=p.e.write;p.e.write=v=>{seen.push(v);write(v);};
  p.b.resolve(true);a.equal(p.n.read(),"meu");a.equal(p.e.read(),"meu");a.deepEqual(seen,["dele","meu"]);
  a.equal((await p.b.run("save")).ok,true);
  p.change("meu 2");p.external("dele 2");p.b.pull();p.b.resolve(false);a.equal(p.e.read(),"dele 2");a.equal(p.n.read(),"dele 2");
});
test("a failed dialog that changed the rule is never pulled over the draft",async()=>{
  const p=pair();p.change("draft");p.n.dialog=async()=>{p.external("parcial");return {ok:false,error:"erro"};};
  a.equal((await p.b.run("dialog")).ok,false);a.equal(p.b.pull(),"diverged");a.equal(p.e.read(),"draft");a.equal(p.n.read(),"parcial");
});
test("a dialog may only change its own call",async()=>{
  const code="x = DIA(a)\ny = DIA(b)",call=L.calls(code)[1];
  for(const [next,ok] of [["x = DIA(a)\ny = DIA(c;d)",true],["x=DIA( a )\ny = DIA(c)",true],["x = DIA(z)\ny = DIA(b)",false],["x = DIA(a)",false]]){
    const p=pair(code);p.n.dialog=async()=>{p.external(next);return {ok:true};};
    a.equal((await p.b.run("dialog",call)).ok,ok,next);a.equal(p.e.read(),ok?next:code);
  }
});
test("save outcome is passed through without being turned into success",async()=>{
  for(const status of ["unknown","refused","cancelled"]){
    const p=pair();p.n.save=async()=>({ok:false,status,message:"m"});p.change("draft");
    const r=await p.b.run("save");a.equal(r.ok,false);a.equal(r.status,status);a.equal(r.error,undefined);
  }
});
test("comparison keeps literals, comments, token limits, operators and line breaks",()=>{
  for(const [x,y] of [["ALERT('AB')","ALERT('A B')"],["a b = 1","ab = 1"],["// nota um","// notaum"],["x = 1\ny = 2","x = 1 y = 2"],
    ["// a\nx = 1","// a x = 1"],["t = 'a\nb'","t = 'a b'"],["x <> ''","x < > ''"],["x = 1 2","x = 12"],["t = 'a  b'","t = 'a b'"],["","x"],["ALERT('A B')","ALERT('A\u00a0B')"],['ALERT("A B")','ALERT("A\u00a0B")'],["ALERT('A\u2003B')","ALERT('A B')"]])
    a.equal(sameCode(x,y),false,x+" | "+y);
  for(const [x,y] of [["x = DIA(h)","x=DIA( h )"],["x = 1\n\n\ny = 2\n","x = 1\ny = 2"],["t = 'a b'","t\u00a0=\u00a0'a b'"],["    SE (a)","SE(a)"],["ação = 1","ação  =  1"]])
    a.equal(sameCode(x,y),true,x+" | "+y);
  a.equal(sameCode("t = 'it\\'s // não' + \"a 'b\"","t='it\\'s // não'+\"a 'b\""),true);
});
test("a save that changes only spacing is not taken as the same text",async()=>{
  const p=pair("x = 1");p.n.save=async()=>{p.external("x=1");return {ok:true,status:"answered"};};
  a.equal((await p.b.run("save")).ok,false);a.equal(p.b.pull(),"diverged");a.equal(p.e.read(),"x = 1");a.equal(p.n.read(),"x=1");
});
test("rule identity needs origin, revision, item and event, and refuses conflicts",()=>{
  const at=(...urls)=>{let win=null;for(const url of urls){const next={location:new URL(url),document:{}};next.parent=win||next;win=next;}return ruleKey(win);};
  const editor="https://a.test/se/generic/gn_editor/1.0/editor.php?",full=editor+"oidrevisionform=r&oidstructform=i&idfield=3";
  const key=at(full);a.ok(key);
  a.equal(at(full+"&cdformula=9"),key); // Muda quando a regra nova é gravada.
  a.equal(at(full,editor),key);a.equal(at(full,"about:blank"),key);a.equal(at("https://a.test/app?idfield=8",full),key);
  a.equal(at(editor+"OidRevisionForm=r&IDFIELD=3",editor+"oidstructform=i"),key);
  const others=[full.replace("a.test","b.test"),full.replace("form=r","form=r2"),full.replace("form=i","form=i2"),full.replace("form=i","form="),full.replace("=3","=4"),full.replace("form=r&","form=r%7Ci&")].map(u=>at(u));
  a.equal(new Set([key,...others]).size,7);a.ok(others.every(Boolean));
  for(const urls of [[editor+"oidrevisionform=r&idfield=3"],[editor+"oidrevisionform=r&oidstructform=i"],[editor+"oidstructform=i&idfield=3"],[full.replace("=3","=")],
    [full+"&idfield=4"],[full,editor+"idfield=4"],["https://a.test/app?"+full.split("?")[1]]])a.equal(at(...urls),"",urls.join(" > "));
  const hidden={location:new URL(full),document:{}};hidden.parent={get location(){throw Error("outra origem");}};a.equal(ruleKey(hidden),key);
});
test("calls report the end of their own parentheses, or of the document when incomplete",()=>{
  const code="d = DIA(HOJE())\nx = ACAO(')';(a))\ny = DIA(1";
  a.deepEqual(L.calls(code).map(c=>code.slice(c.from,c.end)),["DIA(HOJE())","HOJE()","ACAO(')';(a))","DIA(1"]);
});
test("unconfirmed representation never reaches the native command",async()=>{
  const p=pair();p.n.confirm=async()=>false;p.change("draft");
  const r=await p.b.run("save");a.equal(r.unconfirmed,true);a.equal(p.count(),0);a.equal(p.n.read(),"draft");
  a.equal((await p.b.run("return")).ok,false);
});
test("calls finds repeated and nested functions, not strings, comments or keywords",()=>{
  const code="// DIA(1)\nSE (HOJE() > 'DIA(2)')\nd = DIA(HOJE())\nFIM\nx = ACAOGRUPO ('a';'DIA()';'')\nx = MINHAFUNCAO(1)";
  const found=L.calls(code);
  a.deepEqual(found.map(c=>c.name),["HOJE","DIA","HOJE","ACAOGRUPO","MINHAFUNCAO"]);
  for(const c of found)a.equal(code.slice(c.from,c.to),c.name);
});
test("dialog success, cancel, failure",async()=>{const p=pair();p.change("draft");a.equal((await p.b.run("dialog")).ok,true);a.equal(p.e.read(),"draft!");p.n.dialog=async()=>({ok:true,cancelled:true});a.equal((await p.b.run("dialog")).ok,true);a.equal(p.e.read(),"draft!");p.n.dialog=async()=>{throw Error("closed")};a.equal((await p.b.run("dialog")).ok,false);a.equal(p.e.read(),"draft!");});
test("unknown commands do not modify state",async()=>{const p=pair();delete p.n.save;p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.n.read(),"original");});
test("cancelled dialog with changed native value never overwrites IDE",async()=>{const p=pair();p.change("draft");p.n.dialog=async()=>{p.external("unexpected");return {ok:true,cancelled:true}};a.equal((await p.b.run("dialog")).ok,false);a.equal(p.e.read(),"draft");});
test("failed dialog with partial mutation never overwrites IDE",async()=>{const p=pair();p.change("draft");p.n.dialog=async()=>{p.external("unexpected");return {ok:false,error:"timeout"}};a.equal((await p.b.run("dialog")).ok,false);a.equal(p.e.read(),"draft");});
test("verified signatures insert delimiters, zero arguments and known table",()=>{
  const c=normalize(fixture());
  a.equal(L.template("ACAO",c).text,"ACAO("+Array(9).fill("''").join(";")+")");
  a.equal(L.template("ACAOGRUPO",c).text,"ACAOGRUPO('';'';'')");
  a.equal(L.template("ACAOITEMGRAFICO",c).text,"ACAOITEMGRAFICO('';'';'')");
  a.equal(L.template("VALORCAMPO",c).text,"VALORCAMPO('tab';'')");
  a.equal(L.template("VALORCAMPO",null).text,"VALORCAMPO('';'')");
  a.equal(L.template("HOJE",c).text,"HOJE()");
  a.equal(L.template("DIA",c).text,"DIA()");
  a.equal(L.template("DATAIGUAL",c).text,"DATAIGUAL(;)");
});
test("function acceptance, single slot advance and no duplication",()=>{
  const c=normalize(fixture()),line="x = ACAOG";
  const p=L.suggest(line,c),t=L.accept(line,p,"ACAOGRUPO",c);
  const next=line.slice(0,t.from)+t.insert+line.slice(t.to);
  a.equal(next,"x = ACAOGRUPO('';'';'')");
  const f=L.suggest(next,c,[],t.cursor);
  a.ok(f.values.includes("fdPai"));
  const t2=L.accept(next,f,"fdPai",c);
  const after=next.slice(0,t2.from)+t2.insert+next.slice(t2.to);
  a.equal(after,"x = ACAOGRUPO('fdPai';'';'')");
  a.equal(L.context(after,t2.cursor).index,1);
  const existing="x = ACAOG('fdPai';'';'')";
  const t3=L.accept(existing,L.suggest(existing,c,[],9),"ACAOGRUPO",c);
  a.equal(t3.insert,"ACAOGRUPO");
});
test("operations add commas and filter duplicates and incompatible actions",()=>{
  const c=normalize(fixture());
  const line="x = ACAOGRUPO('fdPai';'Exibir,Habilitar';'')";
  const pos=line.indexOf("';''",line.indexOf("Habilitar"));
  const p=L.suggest(line,c,[],pos);
  a.ok(p.values.includes("Habilitar,Recarregar"));
  a.ok(!p.values.includes("Habilitar,Ocultar"));
  a.ok(!p.values.includes("Habilitar,Desabilitar"));
  a.ok(!p.values.includes("Habilitar,Exibir"));
  const plan=L.accept(line,p,"Habilitar,Recarregar",c);
  a.equal(line.slice(0,plan.from)+plan.insert+line.slice(plan.to),"x = ACAOGRUPO('fdPai';'Exibir,Habilitar,Recarregar';'')");
});
test("literal/comments/unknown calls and mismatched tables do not suggest destructive substitutions",()=>{
  const c=normalize(fixture());
  for(const s of ["// x = ACAOG","x = 'ACAOG","x = ALERT('ACAOG","UNKNOWN(ACAOG","x = VALORCAMPO('other';'exec"])
    a.deepEqual(L.suggest(s,c).values,[],s);
  const existing="x = ACAOGRUPO('fdPai';'';'')";
  a.deepEqual(L.suggest(existing,c,[],6).values,[]);
});
test("scanner respects semicolons and parens inside quoted strings and two calls",()=>{
  const c=normalize(fixture());
  const s="x = ACAOITEMGRAFICO('fdPai';'';'texto;(a)') E ACAOGRUPO('fd";
  const p=L.suggest(s,c);a.equal(p.ctx.call.name,"ACAOGRUPO");a.deepEqual(p.values,["fdPai","fdFilho"]);
  const s2="x = ACAOGRUPO('fdPai';'Exibir';'') E ACAOGRUPO('';'';'')";
  const pos=s2.lastIndexOf("(''")+2;
  a.equal(L.context(s2,pos).index,0);a.equal(L.context(s2,pos).call.start,s2.lastIndexOf("ACAOGRUPO"));
});
test("ACAO fill adds one expression per confirmed column on Tab",()=>{
  const s="ACAO("+Array(8).fill("''").concat("'executor,nome'").join(";")+")";
  const pos=s.length-2;
  const p=L.move(s,pos,1);
  a.equal(p.insert,";;");
  a.equal(s.slice(0,p.from)+p.insert+s.slice(p.to),"ACAO("+Array(8).fill("''").concat("'executor,nome'").join(";")+";;)");
  a.equal(L.move("HOJE()",5,1),null);
});
test("VALORLISTA context limits displayed columns to chosen relationship",()=>{
  const c={table:"tab",fields:[{reference:"rel1",refcol:"nome"},{reference:"rel2",refcol:"codigo"}]};
  const s="VALORLISTA('tab';'rel1';'')",pos=s.lastIndexOf("''")+1;
  a.deepEqual(L.suggest(s,c,[],pos).values,["nome"]);
  a.deepEqual(L.suggest("VALORLISTA('tab';'unknown';'",c).values,[]);
});

require("../extension/codemirror.js");
require("../extension/editor.js");
const CM=globalThis.SECodeMirror,IDE=globalThis.SEIDE;
test("formatter indents nested SE and SENAO without modifying rule tokens",()=>{
  const original="SE(ativ = 'A')\nx = 1\nSE(ativ = 'B')\nx = 2\nSENAO\nx = 3\nFIM\nFIM";
  const formatted="SE(ativ = 'A')\n    x = 1\n    SE(ativ = 'B')\n        x = 2\n    SENAO\n        x = 3\n    FIM\nFIM";
  a.equal(IDE.formatIndent(original),formatted);
  a.equal(IDE.formatIndent(formatted),formatted);
});
test("formatter leaves multiline string bytes and non-structural keywords intact",()=>{
  const original="SE(VERDADEIRO)\n  texto = 'SE\n    FIM\n   SENAO'\n// FIM\nSEQUENCIA = 1\nFIM";
  a.equal(IDE.formatIndent(original),"SE(VERDADEIRO)\n    texto = 'SE\n    FIM\n   SENAO'\n    // FIM\n    SEQUENCIA = 1\nFIM");
});
function commandState(doc,anchor){
  let state=CM.EditorState.create({doc,selection:{anchor},extensions:[CM.EditorState.allowMultipleSelections.of(true),CM.history(),CM.indentUnit.of("    ")]});
  const v={get state(){return state},dispatch(tr){state=(tr.state?tr:state.update(tr)).state}};
  return v;
}
test("multi-cursor selection commands operate on real CodeMirror state",()=>{
  const v=commandState("abc = 1\nabc = 2\nabc = 3",1);
  a.equal(CM.selectNextOccurrence(v),true);
  a.equal(CM.selectNextOccurrence(v),true);
  a.equal(v.state.selection.ranges.length,2);
  a.equal(IDE.allOccurrences(v),true);
  a.equal(v.state.selection.ranges.length,3);
  v.dispatch(v.state.update(v.state.replaceSelection("novo")));
  a.equal(v.state.doc.toString(),"novo = 1\nnovo = 2\nnovo = 3");
});
test("copy/move/select line commands operate on real CodeMirror state",()=>{
  const v=commandState("abc\ndef",1);
  a.equal(CM.copyLineDown(v),true);a.equal(v.state.doc.toString(),"abc\nabc\ndef");
  a.equal(CM.moveLineDown(v),true);a.equal(v.state.doc.toString(),"abc\ndef\nabc");
  a.equal(CM.selectLine(v),true);a.equal(v.state.selection.main.from,8);
});
test("automatic SE and FIM indentation using real CodeMirror indentation context",async()=>{
  const {IndentContext}=await import("@codemirror/language");
  const {EditorState}=await import("@codemirror/state");
  const state=EditorState.create({doc:"SE(VERDADEIRO)\n    x = 1\n    FIM"});
  a.equal(IDE.indentAt(new IndentContext(state),state.doc.line(2).from),4);
  a.equal(IDE.indentAt(new IndentContext(state),state.doc.line(3).from),0);
  const before=EditorState.create({doc:"SE(VERDADEIRO)"});
  a.equal(IDE.indentAt(new IndentContext(before,{simulateBreak:before.doc.length}),before.doc.length),4);
});

test("SE block snippet inserts condition, indented body and FIM",()=>{
  const block=IDE.blockSnippet("SE");
  a.deepEqual(block,{text:"SE()\n    \nFIM",cursor:3});
  a.deepEqual(IDE.blockSnippet("    se"),{text:"    SE()\n        \n    FIM",cursor:7});
  const v=commandState("SE",2);
  v.dispatch(v.state.update({changes:{from:0,to:2,insert:block.text},selection:{anchor:block.cursor},annotations:CM.isolateHistory.of("full"),userEvent:"input.complete"}));
  a.equal(v.state.doc.toString(),block.text);
  a.equal(v.state.selection.main.head,3);
  a.equal(CM.undo(v),true);a.equal(v.state.doc.toString(),"SE");
});
test("SE snippet only expands a complete standalone trigger at end of line",()=>{
  for(const text of ["SENAO","SEQUENCIA","// SE","x = SE","SE(VERDADEIRO)","'SE'","SE\n"])a.equal(IDE.blockSnippet(text),null,text);
  a.equal(IDE.blockSnippet("SE",1),null);
  a.deepEqual(IDE.blockSnippet("\tSE "),{text:"\tSE()\n\t    \n\tFIM",cursor:4});
});
test("Dracula JSON loads with editor configuration; legacy settings retain defaults",()=>{
  const theme=require("../themes/dracula.json");
  a.deepEqual(IDE.config(theme),theme);
  a.equal(IDE.config({background:"#282a36"}).surface,IDE.defaults.surface);
  a.equal(IDE.config({selection:"bad"}).selection,IDE.defaults.selection);
});

test("native fold placeholder theme overrides the light default and preserves theme colors",()=>{
  for(const cfg of [IDE.defaults,IDE.config(require("../themes/dracula.json"))]){
    const theme=IDE.editorTheme(cfg);
    const mark=theme[".cm-foldPlaceholder"];
    a.equal(mark.backgroundColor,"transparent");
    a.equal(mark.border,"none");
    a.equal(mark.color,cfg.foreground);
    a.equal(theme[".cm-foldPlaceholder:hover"].color,cfg.foreground);
    const state=CM.EditorState.create({extensions:[CM.EditorView.theme(theme,{dark:true})]});
    const rules=state.facet(CM.EditorView.styleModule).flatMap(mod=>mod.rules);
    a.ok(rules.some(rule=>rule.includes(".cm-foldPlaceholder {background-color: transparent; border: none;")));
  }
});
test("search, navigation, controls, tooltips and highlights use selected theme",()=>{
  const cfg=IDE.config(require("../themes/dracula.json")),theme=IDE.editorTheme(cfg);
  a.equal(theme[".cm-panel.cm-search, .cm-panel.cm-dialog"].backgroundColor,cfg.surface);
  a.equal(theme[".cm-textfield"].backgroundColor,cfg.background);
  a.equal(theme[".cm-button"].backgroundImage,"none");
  a.equal(theme[".cm-tooltip"].backgroundColor,cfg.surface);
  a.equal(theme[".cm-tooltip.cm-tooltip-above .cm-tooltip-arrow:after"].borderTopColor,cfg.surface);
  // Seleção, ocorrências e ocorrência ativa: tons neutros distintos, nenhum derivado do acento.
  a.equal(theme[".cm-selectionBackground"].backgroundColor,cfg.selection+" !important");
  a.equal(theme[".cm-selectionMatch"].backgroundColor,cfg.match);
  a.equal(theme[".cm-searchMatch"].backgroundColor,cfg.match);
  a.equal(theme[".cm-searchMatch.cm-searchMatch-selected"].backgroundColor,cfg.matchActive);
  a.equal(theme["&.cm-focused .cm-matchingBracket"].backgroundColor,cfg.matchActive);
  a.equal(new Set([cfg.selection,cfg.match,cfg.matchActive]).size,3);
  // Tema importado antes das chaves novas recebe o padrão; um tema personalizado é respeitado.
  const {match,matchActive,...legacy}=require("../themes/dracula.json");
  a.equal(IDE.config(legacy).match,"#3a3d4b");a.equal(IDE.config(legacy).matchActive,"#5b5e70");
  const custom=IDE.editorTheme(IDE.config({...legacy,match:"#123456",matchActive:"#654321"}));
  a.equal(custom[".cm-searchMatch"].backgroundColor,"#123456");a.equal(custom[".cm-searchMatch.cm-searchMatch-selected"].backgroundColor,"#654321");
});

test("command search ignores case and accents, ranks prefix first and keeps registry order",()=>{
  const list=["salvar","salvar e sair","verificar erros","próximo SE","ACAOGRUPO","ACAO"].map(name=>({name})),names=q=>IDE.findCommands(list,q).map(c=>c.name);
  a.deepEqual(names("SAL"),["salvar","salvar e sair"]);
  a.deepEqual(names("proximo"),["próximo SE"]);
  a.deepEqual(names("erros"),["verificar erros"]);
  a.deepEqual(names("acao"),["ACAOGRUPO","ACAO"]);
  a.deepEqual(names("sair"),["salvar e sair"]);
  a.deepEqual(names("zzz"),[]);
  a.equal(names("  ").length,list.length);
});
test("theme font: only installed font names, Consolas by default, no CSS injection",()=>{
  a.equal(IDE.config({}).fontFamily,"Consolas");
  a.equal(IDE.config({background:"#101010"}).fontFamily,"Consolas");
  a.equal(IDE.config({fontFamily:"JetBrains Mono, Consolas"}).fontFamily,'"JetBrains Mono",Consolas');
  a.equal(IDE.config({fontFamily:"'Fira Code'"}).fontFamily,'"Fira Code"');
  for(const bad of ["url(https://x/f.woff)","Consolas;color:red","a{b}","@font-face","x\\y","",42,null,"a,b,c,d,e,f,g"])
    a.equal(IDE.config({fontFamily:bad}).fontFamily,"Consolas",String(bad));
  const custom=IDE.editorTheme(IDE.config({fontFamily:"Iosevka"}))[".cm-scroller"].fontFamily;
  a.ok(custom.startsWith("Iosevka,")&&custom.includes("Consolas")&&custom.endsWith("monospace"),custom);
  a.ok(IDE.editorTheme(IDE.defaults)[".cm-scroller"].fontFamily.startsWith("Consolas,"));
});
test("line height is a whole number of pixels for every font size",()=>{
  for(let size=11;size<=25;size++){
    const h=IDE.editorTheme(IDE.config({fontSize:size}))[".cm-scroller"].lineHeight;
    a.match(h,/^\d+px$/);a.ok(parseInt(h)>=size*1.4&&parseInt(h)<=size*1.5,h);
  }
  a.equal(IDE.editorTheme(IDE.defaults)[".cm-scroller"].lineHeight,"20px");
});
test("indent guides are optional and old themes keep them on",()=>{
  a.equal(IDE.config({}).indentGuides,true);
  a.equal(IDE.config({indentGuides:false}).indentGuides,false);
  a.equal(IDE.config({indentGuides:"no"}).indentGuides,true);
});
test("line numbers are lighter than the theme gutter, active line keeps theme text",()=>{
  for(const cfg of [IDE.defaults,IDE.config({gutter:"#808080",foreground:"#ffffff",background:"#000000"})]){
    const t=IDE.editorTheme(cfg),lum=h=>[1,3,5].reduce((n,i)=>n+parseInt(h.slice(i,i+2),16),0);
    a.ok(lum(t[".cm-gutters"].color)>lum(cfg.gutter));
    a.equal(t[".cm-activeLineGutter"].color,cfg.foreground);
  }
});
test("default theme is Dracula and older exported themes still import",()=>{
  const dracula=require("../themes/dracula.json");
  a.deepEqual(IDE.config({}),dracula);
  const {error,...old}=dracula;
  a.equal(IDE.config({...old,background:"#101010"}).background,"#101010");
  a.equal(IDE.config(old).error,error);
});
test("autocomplete inside SE conditions, never within unknown functions or strings",()=>{
  const c=normalize(fixture());
  a.ok(L.suggest("SE(ATIV)",c,[],7).values.includes("ATIVIDADE"));
  a.deepEqual(L.suggest("SE('ATIV",c).values,[]);
  a.deepEqual(L.suggest("SE(UNKNOWN(ATIV",c).values,[]);
});
test("batch snippets retain outer indentation and blank separators",()=>{
  const c=normalize(fixture());
  const show=S.generate(c,"show"),nested=IDE.indentGenerated(show,"    ");
  a.equal(nested.split("\n").filter(Boolean).length,show.split("\n").filter(Boolean).length);
  a.match(nested,/^    fdPai/);
  a.match(nested,/\n    SE\(/);
  a.match(nested,/\n        x = /);
  a.match(nested,/\n    FIM\n\n    fdFilho/);
});
test("shortcut preferences default to enabled and accept only booleans",()=>{
  for(const key of ["arrowSuggestions","rightAccept","tabAccept"]){
    a.equal(IDE.config({})[key],true);
    a.equal(IDE.config({[key]:false})[key],false);
    a.equal(IDE.config({[key]:"false"})[key],true);
  }
});

test("symbol index understands variables, aliases, definite branches and type changes",()=>{
  const v=L.indexSymbols("loggedUser = USUARIOLOGADO('Nome')\nativ = ATIVIDADE('Identificador')\nalias = ativ\n// fantasma = HOJE()\nSE(VERDADEIRO)\n    hidden = HOJE()\n    ativ = 1\nFIM");
  a.equal(v.find(x=>x.name==="loggedUser").type,"texto");
  a.equal(v.find(x=>x.name==="alias").mode,"identificador");
  a.equal(v.find(x=>x.name==="ativ").mode,"");
  a.ok(!v.some(x=>["hidden","fantasma"].includes(x.name)));
  a.deepEqual(L.indexSymbols("SE(VERDADEIRO)\n    a = HOJE()\nSENAO\n    a = HOJE()\nFIM"),[{name:"a",type:"data",mode:""}]);
  a.deepEqual(L.indexSymbols("texto = 'abc\nfantasma = HOJE()\n'"),[]);
});
test("typed activity comparison suggests only confirmed IDs or names, with safe quotes",()=>{
  const c={activities:[{id:"CF01",name:"Confecção"},{id:"VL02",name:"Validação"}]};
  const vars=L.indexSymbols("etapa = ATIVIDADE('Identificador')\napelido = etapa\nnm = ATIVIDADE('Nome')");
  let line="SE(apelido = 'C)",pos=line.indexOf(")");
  let p=L.suggest(line,c,vars,pos);
  a.deepEqual(p.values,["CF01"]);a.equal(L.ghost(p,p.values[0],c),"F01'");
  let plan=L.accept(line,p,p.values[0],c);a.equal(line.slice(0,plan.from)+plan.insert+line.slice(plan.to),"SE(apelido = 'CF01')");
  line="SE(nm = 'Val')";p=L.suggest(line,c,vars,line.lastIndexOf("'"));
  a.deepEqual(p.values,["Validação"]);
  a.deepEqual(L.suggest("SE(outra = '",c,vars).values,[]);
  a.deepEqual(L.suggest("SE(etapa = '",null,vars).values,[]);
  a.deepEqual(L.suggest("SE(etapa = 'CF01' E etapa = 'V",c,vars).values,["VL02"]);
});
test("ACAO ranks defined variables by field type and offers Código for logged user",()=>{
  const vars=L.indexSymbols("loggedUser = USUARIOLOGADO('Nome')\ndataAtual = HOJE()");
  const c={fields:[{column:"executor",type:"3"}]};
  const line="x = ACAO("+"'';".repeat(8)+"'executor';)";
  a.deepEqual(L.suggest(line,c,vars,line.length-1).values,["loggedUser","dataAtual"]);
  a.ok(L.suggest("USUARIOLOGADO('C",c,vars).values.includes("Código"));
});
function bpmFixture(){
  return {data:{PROCESS:[{processData:{pmactivity:{idactivity:"PROC01",nmactivity:"Fluxo"}},formAssocList:{a:[{oidrevisionform:"r"}]},itemList:{a:{fgtype:"1",cdactivity:"1",idactivity:"CF01"},b:{fgtype:"1",cdactivity:"2",idactivity:"VL02"},g:{fgtype:"9",cdactivity:"9"},sub:{fgtype:"1",activitytype:"1",cdactivity:"3"}},activityList:{1:{idactivity:"CF01",nmactivity:"Confecção"},2:{idactivity:"VL02",nmactivity:"Validação"},3:{idactivity:"sub"},9:{idactivity:"DEC"}}}]}};
}
test("BPM context selects exact form revision, excludes gateways/subprocesses and fails on ambiguity",()=>{
  const doc=bpmFixture();
  a.deepEqual(C.normalizeProcess(doc,"r").activities,[{id:"CF01",name:"Confecção"},{id:"VL02",name:"Validação"}]);
  a.throws(()=>C.normalizeProcess(doc,"other"),/revisão/);
  doc.data.PROCESS.push(structuredClone(doc.data.PROCESS[0]));a.throws(()=>C.normalizeProcess(doc,"r"),/ambíguo/);
});
test("gzip Java string PROCX parser verifies complete bytes and revision, no object deserialization",async()=>{
  const doc=bpmFixture(),{gzipSync}=require("node:zlib");
  const data=Buffer.from(JSON.stringify(doc).replace(/[^\x00-\x7f]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0")));
  const head=Buffer.from([0xac,0xed,0,5,0x74,data.length>>8,data.length&255]),raw=Buffer.concat([head,data]);
  a.deepEqual(C.decodeProcx(raw),doc);
  const file=new Blob([gzipSync(raw)]);
  a.deepEqual((await C.readProcessFile(file,"r")).activities,C.normalizeProcess(doc,"r").activities);
  a.throws(()=>C.decodeProcx(raw.subarray(0,-1)),/truncado/);
  await a.rejects(C.readProcessFile(file,"wrong"),/revisão/);
});
test("SE and FIM on one line keep the following indentation",()=>{
  for(const t of ["SE(a = 1) x = 2 FIM\ny = 3","SE(a) x = 1 SENAO x = 2 FIM\ny = 3","SE(a) SE(b) x = 1 FIM FIM\ny = 3",
    "SE(a)\n    SE(b) x = 1 FIM\n    y = 2\nSENAO\n    y = 3\nFIM\nz = 1"])a.equal(IDE.formatIndent(t),t);
  for(const l of ["SE(a) x = 'FIM'","SE(a) // FIM","SE(a) FIM_x = 1","SE(a) x = F('b';FIM)"])
    a.equal(IDE.formatIndent(l+"\ny = 1\nFIM\nz = 1"),l+"\n    y = 1\nFIM\nz = 1");
  const at=prev=>{const first={from:0,text:prev},next={from:prev.length+1,text:""};
    return IDE.indentAt({lineAt:p=>p>prev.length?next:first,lineIndent:()=>prev.match(/^ */)[0].length},next.from);};
  a.equal(at("SE(a) x = 1 FIM"),0);a.equal(at("    SE(a) x = 1 FIM"),4);
  a.equal(at("SE(a)"),4);a.equal(at("SENAO"),4);a.equal(at("FIM"),0);
});
