const {test}=require("node:test"),a=require("node:assert/strict"),{Bridge}=require("../extension/bridge.js"),S=require("../extension/snippets.js"),L=require("../extension/language.js");
function fixture(){
  const group=(id,x,y,w,h)=>({idstruct:id,fgtype:"7",vlposx:x,vlposy:y,vlwidth:w,vlheight:h});
  const field=(id,a,x,y,required="1")=>({idstruct:id,fgtype:"3",oidattributemodel:a,fgrequired:required,vlposx:x,vlposy:y,vlwidth:50,vlheight:20});
  return {formData:{r:{oid:"r"}},oidentity:"e",entityList:{e:{idname:"tab"}},AttListData:{a:{oidattrmodel:"a",idname:"executor"},b:{oidattrmodel:"b",idname:"nome"}},itemList:{g:group("fdPai",0,0,500,500),h:group("fdFilho",10,50,300,300),f:field("iptExecutor","a",20,60),j:field("iptNome","b",350,20)}};
}
test("nested, required, IDs, snippets",()=>{const c=S.normalize(fixture(),"r");a.equal(c.groups[1].parent,"fdPai");a.equal(c.fields[0].parent,"fdFilho");a.match(S.generate(c,"hide"),/Ocultar,Desabilitar.* E ACAOGRUPO/);a.match(S.generate(c,"disable"),/Exibir,Desabilitar/);const show=S.generate(c,"show");a.match(show,/fdPai = VALORCAMPO\('tab';'nome'\)/);a.match(show,/fdFilho = VALORCAMPO\('tab';'executor'\)/);a.doesNotMatch(show,/NULO|SENAO|x = 0/);});
test("no heuristic of necessity; no partial snippets",()=>{const f=fixture();f.itemList.f.fgrequired="2";a.throws(()=>S.generate(S.normalize(f,"r"),"show"),/fdFilho/);});
test("unknown revision and duplicate IDs fail closed",()=>{const f=fixture();a.throws(()=>S.normalize(f,"wrong"),/Revisão/);f.itemList.h.idstruct="fdPai";a.throws(()=>S.normalize(f,"r"),/único/);});
test("no guessed parent with missing geometry",()=>{const f=fixture();delete f.itemList.f.vlposx;a.throws(()=>S.generate(S.normalize(f,"r"),"show"),/fdFilho/);});
test("list fallback only with confirmed reference + display column",()=>{const f=fixture();f.itemList.f.fgtype="1";f.itemList.f.oidreference="ref";f.itemList.f.oidattmodeltoview="a";f.referenceList={x:{oid:"ref",idname:"lista"}};a.match(S.generate(S.normalize(f,"r"),"show"),/VALORLISTA\('tab';'lista';'executor'\)/);delete f.itemList.f.oidattmodeltoview;a.throws(()=>S.generate(S.normalize(f,"r"),"show"),/fdFilho/);});
test("context and case",()=>{const c=S.normalize(fixture(),"r");a.ok(L.suggest("x = acaog",c).values.includes("ACAOGRUPO"));a.deepEqual(L.suggest("x = ACAOGRUPO('fd",c).values,["fdPai","fdFilho"]);a.ok(L.suggest("x = ACAOGRUPO('fdPai';'Ex",c).values.includes("Exibir"));a.deepEqual(L.suggest("// ACAO",c).values,[]);a.deepEqual(L.suggest("",c).values,[]);});
function pair(text="original"){let current=text,original=text,count=0,locks=[];const n={read:()=>original,write:v=>{original=v},save:async()=>{count++;return {ok:true}},return:async()=>({ok:true}),dialog:async()=>{original+="!";return {ok:true}},validate:async()=>({ok:true})};const e={read:()=>current,write:v=>{current=v},lock:v=>locks.push(v)};return {n,e,b:new Bridge(n,e),change:v=>{current=v},external:v=>{original=v},count:()=>count,locks};}
test("roundtrip data, unicode, quotes, multiline",async()=>{const p=pair();for(let i=0;i<200;i++){const code="x = ACAOGRUPO('fd"+i+"';'Exibir';'')\n// ação ç 😄 "+i; p.change(code);a.equal((await p.b.run("save")).ok,true);a.equal(p.n.read(),code);a.equal(p.e.read(),code);}a.equal(p.count(),200);});
test("duplicate while pending",async()=>{const p=pair();let resolve;p.n.save=()=>new Promise(r=>resolve=r);p.change("draft");const first=p.b.run("save");const second=await p.b.run("save");a.equal(second.ok,false);await Promise.resolve();resolve({ok:true});a.equal((await first).ok,true);a.deepEqual(p.locks,[true,false]);});
test("failed save preserves and permits explicit retry",async()=>{const p=pair();p.n.save=async()=>({ok:false,error:"falha"});p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.e.read(),"draft");p.n.save=async()=>({ok:true});a.equal((await p.b.run("save")).ok,true);});
test("truncated write suppresses save",async()=>{const p=pair();p.n.write=v=>p.external(v.slice(0,-1));p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.count(),0);a.equal(p.e.read(),"draft");});
test("external edit never overwritten",async()=>{const p=pair();p.external("changed");p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.n.read(),"changed");a.equal(p.e.read(),"draft");});
test("dialog success, cancel, failure",async()=>{const p=pair();p.change("draft");a.equal((await p.b.run("dialog")).ok,true);a.equal(p.e.read(),"draft!");p.n.dialog=async()=>({ok:true,cancelled:true});a.equal((await p.b.run("dialog")).ok,true);a.equal(p.e.read(),"draft!");p.n.dialog=async()=>{throw Error("closed")};a.equal((await p.b.run("dialog")).ok,false);a.equal(p.e.read(),"draft!");});
test("unknown commands do not modify state",async()=>{const p=pair();delete p.n.save;p.change("draft");a.equal((await p.b.run("save")).ok,false);a.equal(p.n.read(),"original");});
test("cancelled dialog with changed native value never overwrites IDE",async()=>{const p=pair();p.change("draft");p.n.dialog=async()=>{p.external("unexpected");return {ok:true,cancelled:true}};a.equal((await p.b.run("dialog")).ok,false);a.equal(p.e.read(),"draft");});
test("failed dialog with partial mutation never overwrites IDE",async()=>{const p=pair();p.change("draft");p.n.dialog=async()=>{p.external("unexpected");return {ok:false,error:"timeout"}};a.equal((await p.b.run("dialog")).ok,false);a.equal(p.e.read(),"draft");});
test("verified signatures insert delimiters, zero arguments and known table",()=>{
  const c=S.normalize(fixture(),"r");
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
  const c=S.normalize(fixture(),"r"),line="x = ACAOG";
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
  const c=S.normalize(fixture(),"r");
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
  const c=S.normalize(fixture(),"r");
  for(const s of ["// x = ACAOG","x = 'ACAOG","x = ALERT('ACAOG","UNKNOWN(ACAOG","x = VALORCAMPO('other';'exec"])
    a.deepEqual(L.suggest(s,c).values,[],s);
  const existing="x = ACAOGRUPO('fdPai';'';'')";
  a.deepEqual(L.suggest(existing,c,[],6).values,[]);
});
test("scanner respects semicolons and parens inside quoted strings and two calls",()=>{
  const c=S.normalize(fixture(),"r");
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
