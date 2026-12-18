import os, time
from pathlib import Path
from playwright.sync_api import sync_playwright
URL=Path(__file__).with_name("lab.html").resolve().as_uri()
count=0
def ok(name):
    global count
    count+=1
    print(f"PASS {name}",flush=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1250,"height":760})
    errors=[];network=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("request",lambda r:network.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.goto(URL)
    page.wait_for_function("!!SEIDE.instance")
    source=lambda:page.evaluate("SEIDE.instance.view.state.doc.toString()")
    def set_text(text):
        page.evaluate("""s=>{const v=SEIDE.instance.view;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:s},selection:{anchor:s.length}});v.focus()}""",text)
    def press(key):page.keyboard.press(key)
    ghost=page.locator(".ghost")
    set_text("x = ACAOG")
    assert ghost.inner_text()=="RUPO('';'';'')",ghost.inner_text()
    press("ArrowRight");assert source()=="x = ACAOGRUPO('';'';'')";ok("inline function signature")
    head=lambda:page.evaluate("SEIDE.instance.view.state.selection.main.head")
    assert head()==source().index("''")+1
    page.keyboard.insert_text("fdCon");assert ghost.inner_text()=="feccao"
    press("ArrowRight");assert source()=="x = ACAOGRUPO('fdConfeccao';'';'')"
    assert head()==source().index(";")+2
    page.keyboard.insert_text("Ex");assert ghost.inner_text()=="ibir"
    press("ArrowDown");assert ghost.inner_text()=="ibir,Habilitar"
    press("ArrowRight");assert source()=="x = ACAOGRUPO('fdConfeccao';'Exibir,Habilitar';'')"
    page.keyboard.insert_text(",Rec");assert ghost.inner_text()=="arregar";press("ArrowRight")
    assert "Exibir,Habilitar,Recarregar" in source()
    press("Tab");assert head()==source().rindex("''")+1
    press("Tab");assert head()==len(source())
    assert "ACAOITEMGRAFICO" not in source();ok("group: fields, presets, comma, semicolons, next slot")
    set_text("v = VALORC");press("ArrowRight");assert source()=="v = VALORCAMPO('solicitacao';'')"
    assert head()==source().rindex("''")+1;page.keyboard.insert_text("exec");press("ArrowRight")
    assert source()=="v = VALORCAMPO('solicitacao';'executorConfeccao')" and head()==len(source())
    ok("VALORCAMPO confirmed table and column")
    set_text("x = ACAOGRUPO('fdConfeccao';'Exibir,Habilitar';'')")
    page.evaluate("v=>SEIDE.instance.view.dispatch({selection:{anchor:v}})",source().index("';''",source().index("Habilitar")))
    options=page.evaluate("""()=>{const i=SEIDE.instance.view.state.selection.main.head,s=SEIDE.instance.view.state.doc.toString();return SELanguage.suggest(s,lab.catalog,[],i).values}""")
    for _ in range(options.index("Habilitar,Recarregar")):press("ArrowDown")
    assert ghost.inner_text()==",Recarregar";press("ArrowRight")
    assert source()=="x = ACAOGRUPO('fdConfeccao';'Exibir,Habilitar,Recarregar';'')"
    ok("automatic comma between individual actions")
    set_text("x = ACAOITEMG");press("ArrowRight");assert source()=="x = ACAOITEMGRAFICO('';'';'')"
    page.keyboard.insert_text("fdCon");press("ArrowRight");page.keyboard.insert_text("Rec")
    assert ghost.count()==0;ok("graphic actions do not suggest unsupported Recarregar")

    set_text("v = HOJ");press("ArrowRight");assert source()=="v = HOJE()" and head()==len(source());ok("zero parameter function")
    set_text("v = ATIV");press("ArrowRight");assert source()=="v = ATIVIDADE('')"
    press("ArrowRight");assert source()=="v = ATIVIDADE('Identificador')" and head()==len(source());ok("single parameter function")
    set_text("x = ACAO");press("ArrowRight")
    assert source()=="x = ACAO("+";".join(["''"]*9)+")"
    assert page.locator(".parameter-hint").inner_text()=="Habilitar"
    press("Tab");assert page.locator(".parameter-hint").inner_text()=="Desabilitar"
    press("Shift+Tab");assert page.locator(".parameter-hint").inner_text()=="Habilitar"
    for _ in range(8):press("Tab")
    assert page.locator(".parameter-hint").inner_text()=="Preencher"
    page.keyboard.insert_text("exec");press("ArrowRight");press("Tab");assert source().endswith("'executorConfeccao';)")
    assert page.locator(".parameter-hint").inner_text()=="Valor de preenchimento"
    page.keyboard.insert_text("usuario");press("Tab");assert source().endswith("'executorConfeccao';usuario)")
    ok("ACAO positional labels and dynamic fill parameter")
    set_text("x = ACAOGRUPO('fdConfeccao';'Exibir';'')");existing=source()
    page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:8}})")
    press("ArrowRight");assert source()==existing;ok("no destructive completion inside a function name")
    set_text("x = ACAOG('fdConfeccao';'';'')");page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:9}})")
    press("ArrowRight");assert source()=="x = ACAOGRUPO('fdConfeccao';'';'')";ok("existing parentheses not duplicated")
    set_text("x = ACAOG");press("ArrowRight");press("Control+z");assert source()=="x = ACAOG";ok("complete function undo")
    set_text("x = ACAO");first=ghost.inner_text();press("ArrowDown");assert ghost.inner_text()!=first;press("ArrowRight");assert source().startswith("x = ACAO");ok("inline cycle")
    set_text("x = ACAOG");press("Enter");assert source().endswith("\n");assert ghost.count()==0;ok("enter clears")
    set_text("x = ACAOG");press("Escape");assert ghost.count()==0;press("ArrowRight");assert source()=="x = ACAOG";ok("escape clears")
    set_text("x = ACAOGRUPO('fdCon");assert ghost.inner_text()=="feccao";press("ArrowRight");assert source().endswith("fdConfeccao");ok("context fieldset")
    set_text("x = VALORCAMPO('solicitacao';'exec");assert ghost.inner_text()=="utorConfeccao";press("ArrowRight");assert source().endswith("executorConfeccao");ok("context column")
    set_text("x = ACAOGRUPO('fdConfeccao';'Ex");assert ghost.inner_text()=="ibir";press("ArrowRight");assert source().endswith("Exibir");ok("context operation")
    for cmd in ("hide","show","disable"):
        set_text(cmd);press("Tab");out=source();assert "ACAOITEMGRAFICO" in out and " E ACAOGRUPO" in out
        if cmd=="show":assert "fdComplemento = VALORCAMPO" in out and "SENAO" not in out and "NULO" not in out
        ok("snippet "+cmd)
    set_text("x = 'rascunho ç'\n");press("Control+k");assert page.get_by_role("searchbox").is_visible();page.get_by_role("searchbox").fill("Salvar");assert page.get_by_role("button",name="Salvar Arquivo",exact=True).is_visible();press("Escape");ok("palette keyboard")
    set_text("hora = ");press("Control+k");page.get_by_role("searchbox").fill("HORASERVIDOR");press("Enter")
    assert source()=="hora = HORASERVIDOR()";ok("palette uses signatures")
    set_text("x = 'rascunho ç'\n")
    start=source();press("Control+s");page.wait_for_function("lab.stored.includes('rascunho')");assert page.evaluate("lab.stored")==start;ok("native save exact")
    page.evaluate("lab.fail=true;lab.delay=160");set_text("x = 'preservar'");press("Control+s");page.wait_for_function("!SEIDE.instance.bridge.busy");assert source()=="x = 'preservar'";assert page.get_by_role("alert").is_visible();ok("failed save")
    page.evaluate("lab.fail=false;lab.delay=300");set_text("x = 'double'");before=page.evaluate("lab.saveCount");press("Control+s");press("Control+s");page.wait_for_function("!SEIDE.instance.bridge.busy");assert page.evaluate("lab.saveCount")==before+1;ok("double save")
    set_text("x = ACAOGRUPO('fdConfeccao';'Exibir';'')");page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:6,head:13}})");press("Enter");page.wait_for_selector("#nativeDialog[open]");page.locator("#dialogValue").fill("ACAOGRUPO('fdConfeccao';'Ocultar';'')");page.locator("#confirm").click();page.wait_for_function("!SEIDE.instance.bridge.busy");assert "Ocultar" in source();ok("native dialog writes back")
    page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:6,head:13}});SEIDE.instance.view.focus()");press("Enter");page.wait_for_selector("#nativeDialog[open]");before=source();page.locator("#cancel").click();page.wait_for_function("!SEIDE.instance.bridge.busy");assert source()==before;ok("dialog cancel")
    # 5000 lines, measured local dispatch + animation frame (not corporate performance)
    set_text(("x = ACAOGRUPO('fdConfeccao';'Exibir';'')\n")*5000)
    timings=page.evaluate("""async()=>{const out=[];const v=SEIDE.instance.view;for(let i=0;i<50;i++){const t=performance.now();v.dispatch({changes:{from:v.state.doc.length,insert:'x'}});await new Promise(requestAnimationFrame);out.push(performance.now()-t);}return out.sort((a,b)=>a-b)}""")
    print(f"Local 5000 lines, dispatch + next frame p95={timings[47]:.2f} ms; max={timings[-1]:.2f} ms")
    ok("5000 lines")
    set_text("final");press("Control+Shift+s");page.wait_for_function("!SEIDE.instance");assert page.evaluate("lab.stored")=="final";ok("save and exit")
    # Unverified native path: save is blocked, explicit return transfers text only.
    page.evaluate("SEIDE.mount(document.getElementById('formula'))")
    set_text("rascunho local")
    before=page.evaluate("lab.saveCount")
    press("Control+s")
    assert page.get_by_role("alert").is_visible()
    assert page.evaluate("lab.saveCount")==before
    assert page.locator("#formula").input_value()=="final"
    page.evaluate("SEIDE.instance.run('return')")
    page.wait_for_function("!SEIDE.instance")
    assert page.locator("#formula").input_value()=="rascunho local"
    assert page.evaluate("lab.saveCount")==before
    ok("unverified native: save blocked and explicit transfer")
    assert not errors,errors;assert not network,network;ok("zero HTTP requests and zero JS page errors")
    browser.close()
print(f"{count} browser checks passed")
