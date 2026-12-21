const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// Regras do Smart Tools 0.5.0 sobre o catálogo compartilhado da IDE.
const C=require('../extension/catalog.js'),S=require('../extension/snippets.js'),f=require('./fixture.json');
const A=()=>C.normalizeExport(structuredClone(f.export)),B=()=>C.normalizeDesigner(structuredClone(f.designer));
const cat=()=>C.catalog(C.reconcile(A(),B()));
const bytes=name=>fs.readFileSync(path.join(__dirname,name));
// ZIP mínimo sem compressão, com o mesmo conteúdo fictício.
function stored(doc){
  const data=Buffer.from(Buffer.from(JSON.stringify(doc)).toString('base64')),name=Buffer.from('form.txt'),crc=require('node:zlib').crc32(data);
  const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);
  const offset=30+name.length+data.length;
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+name.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([local,name,data,central,name,end]);
}
test('ZIP deflate/stored e JSON válidos',async()=>{for(const b of [bytes('fixture.seform'),stored(f.export)]){const d=await C.decodeSeform(b);assert.deepEqual(d,f.export);}});
test('rejeita HTML/truncamento',async()=>{await assert.rejects(C.decodeSeform(Buffer.from('<html>login fail</html>')));await assert.rejects(C.decodeSeform(bytes('fixture.seform').subarray(0,30)));});
test('normaliza grupos, colunas e botões cruzados',()=>{const c=cat();assert.equal(c.groups.length,2);assert.equal(c.fields.length,3);assert.equal(c.buttons.length,3);assert.equal(c.table,'teste');assert.equal(c.warnings.length,0);});
test('fonte designer isolada não inventa coluna',()=>{const c=C.catalog(C.reconcile(null,B()));assert.equal(c.fields.length,0);assert.throws(()=>S.generate(c,'value parecer'));});
test('revisão divergente não cruza',()=>{const b=B();b.revision='outra';const m=C.reconcile(A(),b);assert.equal(m.source,'export');assert.match(m.warnings[0],/Revisões/);});
test('campo diverge de atributo não é mapeado',()=>{const b=B();b.items.find(x=>x.oid==='f1').attrOid='outro';assert.equal(C.catalog(C.reconcile(A(),b)).fields.some(x=>x.key==='parecer'),false);});
test('fieldset duplicado ou sem ID é excluído',()=>{const a=A();a.items.push({...a.items[0],oid:'outro'},{...a.items[0],id:'',oid:'sem'});assert.equal(C.catalog(a).groups.length,1);});
test('uma linha por fieldset: hide, disable, enable e require',()=>{
  const c=cat();
  const hide=S.generate(c,'hide');
  assert.equal(hide.split('\n').length,2);
  assert.equal(hide.split('\n')[0],"x = ACAOITEMGRAFICO('fdCadastro';'Ocultar,Desabilitar';'') E ACAOGRUPO('fdCadastro';'Desabilitar,Não requerido,Ocultar,Recarregar';'')");
  const show="x = ACAOITEMGRAFICO('fdCadastro';'Exibir,Desabilitar';'') E ACAOGRUPO('fdCadastro';'Desabilitar,Não requerido,Exibir,Recarregar';'')";
  assert.equal(S.generate(c,'disable fdCadastro'),show);
  assert.match(S.generate(c,'enable fdCadastro'),/Exibir,Habilitar,Recarregar/);
  assert.match(S.generate(c,'require fdCadastro'),/Exibir,Habilitar,Requerido,Recarregar/);
  assert.throws(()=>S.generate(c,'hide',[]));
});
test('seleção, campo ACAO, value e load',()=>{const c=cat();assert.doesNotMatch(S.generate(c,'hide',['fdCadastro']),/fdAnalise/);assert.equal(S.generate(c,'disable campo:parecer'),"x = ACAO('';'parecer';'';'parecer';'parecer';'';'';'parecer';'')");assert.equal(S.generate(c,'value parecer'),"seValor = VALORCAMPO('teste';'parecer')");assert.match(S.generate(c,'load'),/ATIVIDADE/);});
test('ACAO de campo: snippet e autocomplete geram a mesma linha',()=>{
  const L=require('../extension/language.js'),c=cat(),text="x = ACAO('parecer')",pos=text.indexOf("')");
  const p=L.suggest(text,c,[],pos);
  for(const [command,label] of [['show','Exibir somente leitura'],['disable','Exibir somente leitura'],['enable','Exibir para edição'],['require','Exibir editável e obrigatório'],['hide','Ocultar']]){
    const plan=L.accept(text,p,label,c);
    assert.equal(S.generate(c,command+' campo:parecer'),text.slice(0,plan.from)+plan.insert+text.slice(plan.to),command);
  }
});
test('filled explícito e checkbox recusado',()=>{assert.match(S.generate(cat(),'filled fdAnalise parecer valor'),/SE\(/);assert.throws(()=>S.generate(cat(),'filled fdAnalise flag'));});
test('alvos inválidos, sintaxe perigosa e botões ausentes',()=>{const c=cat();assert.throws(()=>S.generate(c,"show fdInexistente"));assert.throws(()=>S.generate(c,"hide fdCadastro');"));assert.throws(()=>S.generate({...c,buttons:[]},'load'));});
test('trechos não possuem retorno para evitar alterar fluxo existente',()=>assert.doesNotMatch(S.generate(cat(),'load'),/RETORNO/));

function geometry(x,y,w,h){return {vlposx:String(x),vlposy:String(y),vlwidth:String(w),vlheight:String(h)};}
function formWithGeometry(){
  const doc=structuredClone(f.export),items=doc.form.itemList;
  Object.assign(items.g1,geometry(0,0,500,250));
  Object.assign(items.g2,geometry(0,300,500,250));
  Object.assign(items.f1,geometry(10,40,100,25),{fgrequired:"1"});
  Object.assign(items.f2,geometry(10,340,100,25),{fgrequired:"2"});
  Object.assign(items.f3,geometry(10,380,100,25),{fgrequired:"1"});
  return doc;
}
const normalized=doc=>C.catalog(C.normalizeExport(doc));
test("show uses actual fieldset association and required field; fallback does not pick checkbox",()=>{
  const c=normalized(formWithGeometry()),r=S.plan(c,"show");
  assert.deepEqual(r.missing,[]);assert.deepEqual(r.fallback,["fdAnalise"]);
  assert.match(r.code,/fdCadastro = VALORCAMPO\('teste';'parecer'\)\nSE\(fdCadastro <> ''\)/);
  assert.match(r.code,/fdAnalise = VALORCAMPO\('teste';'valor'\)\nSE\(fdAnalise <> ''\)/);
  assert.doesNotMatch(r.code,/NULO|SENAO|x = 0|'flag'/);
});
test("fallback picks up to five distinct columns from the correct fieldset with OR",()=>{
  const doc=formWithGeometry(),form=doc.form;
  form.itemList.f2.fgrequired="2";
  for(let i=1;i<=8;i++){
    form.AttListData["extra"+i]={oidattrmodel:"extra"+i,idname:"col"+i};
    form.itemList["extra"+i]={idstruct:"ipt"+i,fgtype:"3",oidattributemodel:"extra"+i,...geometry(150,305+i*24,100,20)};
  }
  // Hidden required is not a valid marker.
  form.itemList.extra1.fghidden="1";form.itemList.extra1.fgrequired="1";
  const result=S.plan(normalized(doc),"show fdAnalise"),code=result.code;
  assert.equal((code.match(/VALORCAMPO/g)||[]).length,5);
  assert.equal((code.match(/ OU /g)||[]).length,4);
  assert.doesNotMatch(code,/'parecer'|'flag'|'col1'|NULO|SENAO/);
});
test("nested groups retain their descendants and overlapping unrelated groups are excluded",()=>{
  const doc=formWithGeometry(),it=doc.form.itemList;
  Object.assign(it.g1,geometry(0,0,600,600));
  Object.assign(it.g2,geometry(10,20,300,200));
  Object.assign(it.f1,geometry(20,40,80,20));
  Object.assign(it.f2,geometry(350,340,80,20));
  const c=normalized(doc);
  assert.deepEqual(c.groupFields.find(x=>x.key==="parecer").parents,["fdAnalise","fdCadastro"]);
  assert.deepEqual(c.groupFields.find(x=>x.key==="valor").parents,["fdCadastro"]);
  it.g3={idstruct:"fdSobreposto",fgtype:"7",...geometry(0,25,350,200)};
  assert.deepEqual(normalized(doc).groupFields.find(x=>x.key==="parecer").parents,[]);
});
test("required list uses VALORLISTA only with explicit reference and displayed column",()=>{
  const doc=formWithGeometry(),form=doc.form;
  delete form.itemList.f1;
  form.referenceList={r:{oid:"r",idname:"lista"}};
  form.itemList.list={idstruct:"iptLista",fgtype:"1",fgrequired:"1",oidreference:"r",oidattmodeltoview:"attr1",...geometry(10,40,100,25)};
  assert.match(S.generate(normalized(doc),"show fdCadastro"),/VALORLISTA\('teste';'lista';'parecer'\)/);
  delete form.itemList.list.oidattmodeltoview;
  assert.throws(()=>S.generate(normalized(doc),"show fdCadastro"),/Sem campos associados/);
});
test("missing metadata does not erase valid export bindings, designer geometry and required are kept",()=>{
  const doc=formWithGeometry(),raw=structuredClone(f.designer);
  const row=raw.items.find(x=>x.oid==="f1");
  delete row.oidattributemodel;row.cafeRequired=true;Object.assign(row,{cafeX:10,cafeY:40,cafeWidth:100,cafeHeight:25});
  const c=C.catalog(C.reconcile(C.normalizeExport(doc),C.normalizeDesigner(raw)));
  const field=c.groupFields.find(x=>x.key==="parecer");
  assert.equal(field.required,true);assert.deepEqual(field.parents,["fdCadastro"]);
  raw.items=raw.items.filter(x=>x.oid!=="f2");
  const d=C.catalog(C.reconcile(C.normalizeExport(doc),C.normalizeDesigner(raw)));
  assert.ok(d.groupFields.some(x=>x.key==="valor"));
});
test("partial show explicitly reports unassociated groups and zero data never invents reads",()=>{
  const doc=formWithGeometry();delete doc.form.itemList.f2.vlposx;
  const c=normalized(doc),p=S.plan(c,"show");
  assert.deepEqual(p.missing,["fdAnalise"]);assert.match(p.code,/fdCadastro = VALORCAMPO/);assert.doesNotMatch(p.code,/fdAnalise/);
  assert.throws(()=>S.generate(c,"show"),/fdAnalise/);
  assert.throws(()=>S.plan(cat(),"show"),/Sem campos associados/);
  assert.throws(()=>S.plan(C.catalog(C.normalizeDesigner(f.designer)),"show"),/Sem campos associados/);
});
test("variables for fallback do not overwrite another group ID; load stays simple",()=>{
  const doc=formWithGeometry();doc.form.itemList.g2.idstruct="fdCadastro_2";doc.form.itemList.f1.fgrequired="2";
  doc.form.AttListData.extra={oidattrmodel:"extra",idname:"extra"};
  doc.form.itemList.extra={idstruct:"iptExtra",fgtype:"3",oidattributemodel:"extra",...geometry(30,80,100,20)};
  const code=S.plan(normalized(doc),"show").code;
  assert.match(code,/fdCadastro_3 = VALORCAMPO/);assert.match(code,/fdCadastro_2 = VALORCAMPO\('teste';'valor'\)/);
  assert.doesNotMatch(S.generate(normalized(doc),"load"),/NULO|SENAO|x = 0/);
});

// Uso real no formulário: designer da mesma revisão é o layout atual; export salvo pode estar defasado.
function cafe(doc){
  // Designer com os mesmos itens e posições do export (cafeX...), como no layout aberto.
  return {revision:"rev_teste_001",entity:"ent_teste_001",items:Object.entries(doc.form.itemList).map(([k,x])=>({
    oid:x.oid||k,idstruct:x.idstruct,fgtype:x.fgtype,oidattributemodel:x.oidattributemodel,oidreference:x.oidreference,
    oidattmodeltoview:x.oidattmodeltoview,fgrequired:x.fgrequired,fghidden:x.fghidden,
    ...(x.vlposx?{cafeX:+x.vlposx,cafeY:+x.vlposy,cafeWidth:+x.vlwidth,cafeHeight:+x.vlheight}:{})}))};
}
const crossed=(doc,raw)=>C.catalog(C.reconcile(C.normalizeExport(doc),C.normalizeDesigner(raw)));
function withRemoved(){
  const doc=formWithGeometry();doc.form.itemList.f1.fgrequired="2";
  doc.form.AttListData.old={oidattrmodel:"old",idname:"antigo"};
  const raw=cafe(doc);
  // Só no export salvo: removido do layout no designer, obrigatório e dentro do quadro de fdCadastro.
  doc.form.itemList.old={oid:"old",idstruct:"iptAntigo",fgtype:"3",oidattributemodel:"old",fgrequired:"1",...geometry(10,80,100,25)};
  return {doc,raw};
}
test("removed field: only in the saved export, never a show candidate, still available for filled and autocomplete",()=>{
  const {doc,raw}=withRemoved(),c=crossed(doc,raw);
  const code=S.generate(c,"show fdCadastro");
  assert.match(code,/VALORCAMPO\('teste';'parecer'\)/);assert.doesNotMatch(code,/antigo/);
  const old=c.fields.find(x=>x.key==="antigo");
  assert.equal(old.placed,false);assert.deepEqual(old.parents,[]);assert.ok(c.warnings.some(w=>/apenas no export salvo: iptAntigo/.test(w)));
  // Seleção manual continua possível.
  assert.match(S.generate(c,"filled fdCadastro antigo"),/fdCadastro = VALORCAMPO\('teste';'antigo'\)/);
  // Sozinho no fieldset: o fieldset é sinalizado, nada é inventado.
  delete doc.form.itemList.f1;raw.items=raw.items.filter(x=>x.oid!=="f1");
  const p=S.plan(crossed(doc,raw),"show");
  assert.deepEqual(p.missing,["fdCadastro"]);assert.doesNotMatch(p.code,/antigo|fdCadastro =/);
});
test("removed occurrence of a column does not make the placed one required or move it",()=>{
  const {doc,raw}=withRemoved();
  // Mesma coluna (parecer) também numa ocorrência antiga, obrigatória, em fdAnalise.
  doc.form.itemList.old={oid:"old",idstruct:"iptParecerAntigo",fgtype:"3",oidattributemodel:"attr1",fgrequired:"1",...geometry(10,420,100,25)};
  const f=crossed(doc,raw).fields.find(x=>x.key==="parecer");
  assert.equal(f.required,false);assert.deepEqual(f.parents,["fdCadastro"]);assert.notEqual(f.placed,false);
});
test("removed fieldset: no frame for other fields and show signals it instead of guessing",()=>{
  const doc=formWithGeometry(),raw=cafe(doc);
  doc.form.itemList.gOld={oid:"gOld",idstruct:"fdAntigo",fgtype:"7",...geometry(0,20,300,100)};
  const c=crossed(doc,raw);
  // O fieldset removido envolvia parecer: a associação continua só com o que está no layout.
  assert.deepEqual(c.groupFields.find(x=>x.key==="parecer").parents,["fdCadastro"]);
  const p=S.plan(c,"show fdAntigo fdCadastro");
  assert.deepEqual(p.missing,["fdAntigo"]);assert.match(p.code,/fdCadastro = VALORCAMPO/);
});
test("table attributes without a component, or components without placement, are not used fields",()=>{
  const doc=formWithGeometry();
  doc.form.AttListData.solto={oidattrmodel:"solto",idname:"executor"};       // atributo da tabela, sem componente
  doc.form.AttListData.semlugar={oidattrmodel:"semlugar",idname:"solicitante"};
  doc.form.itemList.x={idstruct:"iptSemLugar",fgtype:"3",oidattributemodel:"semlugar",fgrequired:"1"}; // sem posição nem estrutura
  const c=normalized(doc);
  assert.ok(!c.fields.some(x=>x.key==="executor"));
  assert.deepEqual(c.groupFields.find(x=>x.key==="solicitante").parents,[]);
  assert.doesNotMatch(S.generate(c,"show"),/executor|solicitante/);
});
test("nested fieldsets by structure (designer references), not by position",()=>{
  const doc=formWithGeometry(),it=doc.form.itemList;
  // Posições enganosas: tudo empilhado no mesmo lugar.
  for(const k of ["g1","g2","f1","f2","f3"])Object.assign(it[k],geometry(0,0,400,400));
  it.f1.fgrequired="2";it.f3.fgrequired="2";
  const raw=cafe(doc);
  // fdAnalise dentro de fdCadastro; valor em fdAnalise; parecer direto em fdCadastro.
  const by=Object.fromEntries(raw.items.map(x=>[x.oid,x]));
  by.g2.links={cafeParent:"g1"};by.f1.links={cafeParent:"g1"};by.f2.links={cafeParent:"g2"};by.f3.links={cafeParent:"g2"};
  const c=crossed(doc,raw),of=k=>c.groupFields.find(x=>x.key===k);
  assert.deepEqual(of("valor").parents,["fdAnalise","fdCadastro"]);assert.deepEqual(of("parecer").parents,["fdCadastro"]);
  assert.equal(of("valor").association,"estrutura");
  // fdCadastro prefere o campo direto; fdAnalise usa o seu.
  assert.match(S.generate(c,"show fdCadastro").split("\n")[0],/fdCadastro = VALORCAMPO\('teste';'parecer'\)/);
  assert.match(S.generate(c,"show fdAnalise").split("\n")[0],/fdAnalise = VALORCAMPO\('teste';'valor'\)/);
});
test("references that are not a parent relation (tab order to fields, cycles) are ignored",()=>{
  const doc=formWithGeometry(),raw=cafe(doc),by=Object.fromEntries(raw.items.map(x=>[x.oid,x]));
  // Próximo campo na tabulação aponta para campos: não é pai; vale a posição.
  by.f1.links={cafeNext:"f2"};by.f2.links={cafeNext:"f3"};by.g1.links={cafeNext:"g2"};
  const c=crossed(doc,raw);
  assert.deepEqual(c.groupFields.find(x=>x.key==="parecer").parents,["fdCadastro"]);assert.equal(c.groupFields.find(x=>x.key==="parecer").association,"posição");
  // Ciclo entre fieldsets: não é árvore.
  by.f1.links={p:"g1"};by.g1.links={p:"g2"};by.g2.links={p:"g1"};
  assert.equal(crossed(doc,raw).groupFields.find(x=>x.key==="parecer").association,"posição");
});
test("divergent sources: the open designer wins over the saved export; disagreeing structure signals",()=>{
  const doc=formWithGeometry(),raw=cafe(doc);
  // No designer, parecer foi movido para fdAnalise (mesma revisão, ainda não salvo).
  Object.assign(raw.items.find(x=>x.oid==="f1"),{cafeX:10,cafeY:420});
  const moved=crossed(doc,raw);
  assert.deepEqual(moved.groupFields.find(x=>x.key==="parecer").parents,["fdAnalise"]);
  // Estrutura do designer contra a do export: vale o designer.
  const it=doc.form.itemList;it.f1.cafeParent="g1";it.f2.cafeParent="g2";it.f3.cafeParent="g2";
  const r2=cafe(doc),by=Object.fromEntries(r2.items.map(x=>[x.oid,x]));
  by.f1.links={owner:"g2"};by.f2.links={owner:"g2"};by.f3.links={owner:"g2"};
  assert.deepEqual(crossed(doc,r2).groupFields.find(x=>x.key==="parecer").parents,["fdAnalise"]);
  // Duas referências do designer que discordam: nenhum fieldset é inventado.
  by.f1.links={owner:"g2",container:"g1"};by.f2.links={owner:"g2",container:"g2"};
  const amb=crossed(doc,r2);
  assert.deepEqual(amb.groupFields.find(x=>x.key==="parecer").parents,[]);assert.ok(amb.warnings.some(w=>/divergentes/.test(w)));
  assert.throws(()=>S.plan(amb,"show"),/Sem campos associados.*fdCadastro, fdAnalise/);
  // Revisões diferentes: o designer não é usado.
  const other=cafe(formWithGeometry());other.revision="outra";
  assert.ok(crossed(formWithGeometry(),other).warnings.some(w=>/Revisões não coincidem/.test(w)));
});
test("export structure by OID reference is used when there is no designer; responsive positions are not",()=>{
  const doc=formWithGeometry(),it=doc.form.itemList;
  doc.form.formData.rev_teste_001.fgresponsiveform="1";
  // Responsivo sem estrutura: as posições não associam; o show sinaliza.
  const flat=normalized(doc);
  assert.deepEqual(flat.groupFields.find(x=>x.key==="parecer").parents,[]);
  assert.ok(flat.warnings.some(w=>/responsivo/.test(w)));
  assert.throws(()=>S.generate(flat,"show"),/Sem campos associados/);
  // Com referência de pai (OID do contêiner), inclusive por uma linha intermediária do layout.
  it.row={oid:"row",idstruct:"linha1",fgtype:"99",oidparentitem:"g1"};
  Object.assign(it.f1,{oid:"f1",oidparentitem:"row"});Object.assign(it.f2,{oid:"f2",oidparentitem:"g2"});Object.assign(it.f3,{oid:"f3",oidparentitem:"g2"});
  Object.assign(it.g1,{oid:"g1"});Object.assign(it.g2,{oid:"g2"});
  const c=normalized(doc);
  assert.deepEqual(c.groupFields.find(x=>x.key==="parecer").parents,["fdCadastro"]);
  assert.match(S.generate(c,"show fdCadastro"),/VALORCAMPO\('teste';'parecer'\)/);
});
test("hidden by design or by rules is not removed: stays placed and in the catalog",()=>{
  const doc=formWithGeometry();doc.form.itemList.f2.fghidden="1";
  const raw=cafe(doc);raw.items.find(x=>x.oid==="f2").cafeHidden=true;
  const c=crossed(doc,raw),v=c.fields.find(x=>x.key==="valor");
  assert.notEqual(v.placed,false);assert.equal(v.hidden,true);assert.deepEqual(v.parents,["fdAnalise"]);
  assert.ok(!c.warnings.some(w=>/valor|txtValor/.test(w)));
});
test("show preference order is preserved: keyword required, other required, required list, then up to five with OU",()=>{
  const doc=formWithGeometry(),form=doc.form;form.itemList.f1.fgrequired="2";
  form.referenceList={r:{oid:"r",idname:"lista"}};
  const add=(k,col,type,req,y,extra={})=>{form.AttListData[k]={oidattrmodel:k,idname:col};form.itemList[k]={idstruct:"ipt"+k,fgtype:type,oidattributemodel:k,fgrequired:req,...geometry(200,y,80,20),...extra};};
  add("a","codigo","3","1",30);add("b","dataabertura","14","1",60);
  add("l","situacao","1","1",90,{oidreference:"r",oidattmodeltoview:"attr1"});
  const pick=()=>S.generate(crossed(doc,cafe(doc)),"show fdCadastro").split("\n")[0];
  assert.match(pick(),/'dataabertura'/);
  form.itemList.b.fgrequired="2";assert.match(pick(),/'codigo'/);
  form.itemList.a.fgrequired="2";assert.match(pick(),/VALORLISTA\('teste';'lista';'parecer'\)/);
  form.itemList.l.fgrequired="2";
  const code=S.generate(crossed(doc,cafe(doc)),"show fdCadastro");
  assert.ok((code.match(/VALORCAMPO/g)||[]).length<=5);assert.match(code,/ OU /);
});
