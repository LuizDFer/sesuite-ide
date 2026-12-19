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
