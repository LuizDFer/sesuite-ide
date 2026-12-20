import os, time, json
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
    # Mantém a interceptação ligada: ativá-la só no Enter às vezes perde o seletor de arquivo.
    page.on("filechooser",lambda chooser:None)
    page.goto(URL)
    page.wait_for_function("!!SEIDE.instance")
    source=lambda:page.evaluate("SEIDE.instance.view.state.doc.toString()")
    def set_text(text):
        page.evaluate("""s=>{const v=SEIDE.instance.view;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:s},selection:{anchor:s.length}});v.focus()}""",text)
    def press(key):page.keyboard.press(key)
    ghost=page.locator(".ghost")
    def rgb(h):
        return "rgb("+", ".join(str(int(h[i:i+2],16)) for i in (1,3,5))+")"
    def css(locator,prop):
        return locator.evaluate("(el,prop)=>getComputedStyle(el)[prop]",prop)
    dracula=json.loads(Path(__file__).resolve().parents[1].joinpath("themes/dracula.json").read_text())
    for theme in ({},dracula):
        page.evaluate("cfg=>{SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog,settings:cfg})}",theme)
        config=page.evaluate("SEIDE.instance.config")
        original="SE(VERDADEIRO)\n    x = 1\nFIM"
        set_text(original)
        page.locator('.cm-foldGutter span[title="Recolher bloco"]').click()
        marker=page.locator(".se-fold")
        assert marker.is_visible()
        assert css(marker,"backgroundColor")=="rgba(0, 0, 0, 0)",css(marker,"backgroundColor")
        assert css(marker,"borderTopWidth")=="0px"
        assert css(marker,"color")==rgb(config["foreground"])
        assert source()==original
        marker.hover()
        assert css(marker,"color")==rgb(config["foreground"])
        marker.click()
        assert marker.count()==0 and source()==original
        press("Control+f")
        search=page.locator(".cm-search")
        assert css(search,"backgroundColor")==rgb(config["surface"])
        assert css(search.locator("input[name=search]"),"backgroundColor")==rgb(config["background"])
        assert css(search.locator("button[name=next]"),"backgroundImage")=="none"
        press("Escape")
        press("Control+g")
        nav=page.locator(".cm-goto-line")
        assert css(nav,"backgroundColor")==rgb(config["surface"])
        assert css(nav.locator("input"),"backgroundColor")==rgb(config["background"])
        assert css(nav.locator('button[type=submit]'),"backgroundImage")=="none"
        press("Escape")
        ok("fold, search and goto line theme "+("Dracula" if theme else "default"))
    # Guias de indentação: um nível a cada 4 espaços, linhas em branco do bloco continuam a guia.
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog})")
    set_text("SE(a = 1)\n    x = 1\n\n    SE(b = 2)\n        y = 2\n    FIM\nFIM\n\nz = 3")
    levels=page.evaluate("[...document.querySelector('.seide').shadowRoot.querySelectorAll('.cm-line')].map(l=>l.classList.contains('guides')?Number(l.style.getPropertyValue('--guides')):0)")
    assert levels==[0,1,1,1,2,1,0,0,0],levels
    assert page.evaluate("getComputedStyle(document.querySelector('.seide').shadowRoot.querySelector('.cm-line.guides'),'::before').width")!="auto"
    marker=page.locator('.cm-foldGutter span[title="Recolher bloco"]').first
    assert marker.inner_text()=="",marker.inner_text()
    marker.click();collapsed=page.locator('.cm-foldGutter span[title="Expandir bloco"]').locator("visible=true")
    assert collapsed.count()==1 and css(collapsed,"color")==rgb(page.evaluate("SEIDE.instance.config.foreground"))
    collapsed.click();assert source().count("\n")==8
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog,settings:{indentGuides:false,fontFamily:'DejaVu Serif Mono, Consolas'}})")
    set_text("SE(a = 1)\n    x = 1\nFIM")
    assert page.locator(".cm-line.guides").count()==0
    font=css(page.locator(".cm-scroller"),"fontFamily")
    assert font.startswith('"DejaVu Serif Mono", Consolas'),font
    assert css(page.locator(".cm-scroller"),"lineHeight")=="20px"
    ok("indent guides, CSS fold markers, optional guides and theme font")
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog})")
    set_text("SE")
    assert ghost.inner_text()=="()\n    \nFIM",repr(ghost.inner_text())
    assert source()=="SE"
    press("Tab")
    assert source()=="SE()\n    \nFIM",repr(source())
    assert page.evaluate("SEIDE.instance.view.state.selection.main.head")==3
    page.keyboard.insert_text("ativ = 'A'");press("Tab")
    assert page.evaluate("SEIDE.instance.view.state.selection.main.head")==source().index("\nFIM")
    page.keyboard.insert_text("x = 1")
    assert source()=="SE(ativ = 'A')\n    x = 1\nFIM",repr(source())
    ok("SE block snippet, condition and body navigation")
    set_text("    se");press("Tab")
    assert source()=="    SE()\n        \n    FIM"
    press("Control+z");assert source()=="    se"
    ok("nested SE snippet and undo")
    set_text("SE")
    first=ghost.inner_text()
    press("ArrowDown");assert ghost.inner_text()=="NAO",ghost.inner_text()
    press("ArrowUp");assert ghost.inner_text()==first and source()=="SE"
    press("ArrowRight");assert source()=="SE()\n    \nFIM"
    press("Control+z");assert source()=="SE"
    ok("SE multiline preview cycles, right accepts and undo is atomic")
    set_text("se");press("ArrowDown");press("Tab");assert source()=="SENAO"
    set_text("SE");press("Escape");assert ghost.count()==0
    press("ArrowLeft");press("ArrowRight");assert ghost.count()==0 and source()=="SE"
    press("Control+Space");assert ghost.inner_text()=="()\n    \nFIM"
    press("Escape");press("Enter");assert source()=="SE\n    " and ghost.count()==0
    ok("dismissed preview stays dismissed until manual request or edit")
    set_text("SE(VERDADEIRO)\n    SE");press("Tab")
    assert source()=="SE(VERDADEIRO)\n    SE()\n        \n    FIM"
    page.keyboard.insert_text("ATIV");assert ghost.inner_text()=="IDADE('')",ghost.inner_text()
    press("ArrowRight");press("ArrowRight")
    assert "SE(ATIVIDADE('Identificador'))" in source()
    press("Tab");page.keyboard.insert_text("x = 1")
    assert "\n        x = 1\n    FIM" in source(),repr(source())
    ok("SE nested condition completion and indented body")
    set_text("x = ACAOG");press("Tab");assert source()=="x = ACAOGRUPO('';'';'')"
    page.keyboard.insert_text("fdCon");press("Tab");assert "fdConfeccao" in source()
    ok("Tab accepts typed function and field suggestions")
    set_text("x = ACAOG")
    assert ghost.inner_text()=="RUPO('';'';'')",ghost.inner_text()
    press("ArrowRight");assert source()=="x = ACAOGRUPO('';'';'')";ok("inline function signature")
    head=lambda:page.evaluate("SEIDE.instance.view.state.selection.main.head")
    assert head()==source().index("''")+1
    page.keyboard.insert_text("fdCon");assert ghost.inner_text()=="feccao"
    press("ArrowRight");assert source()=="x = ACAOGRUPO('fdConfeccao';'';'')"
    assert head()==source().index(";")+2
    page.keyboard.insert_text("Ex");assert ghost.inner_text()=="ibir,Habilitar,Recarregar",ghost.inner_text()
    assert "Exibir para edição" in page.locator(".ghost-label").inner_text()
    press("ArrowRight");assert source()=="x = ACAOGRUPO('fdConfeccao';'Exibir,Habilitar,Recarregar';'')"
    press("Tab");assert head()==source().rindex("''")+1
    press("Tab");assert head()==len(source())
    assert "ACAOITEMGRAFICO" not in source();ok("group: fields, presets, comma, semicolons, next slot")
    for action in ("Exibir,Habilitar,Requerido,Recarregar","Exibir,Habilitar,Não requerido,Recarregar"):
        set_text("x = ACAOGRUPO('fdConfeccao';'Ex';'')")
        page.evaluate("v=>SEIDE.instance.view.dispatch({selection:{anchor:v}})",source().index("Ex")+2)
        options=page.evaluate("()=>{const i=SEIDE.instance.view.state.selection.main.head,s=SEIDE.instance.view.state.doc.toString();return SELanguage.suggest(s,lab.catalog,[],i).values}")
        for _ in range(options.index(action)):press("ArrowDown")
        assert ghost.inner_text()==action[2:]
        press("ArrowRight")
        assert source()=="x = ACAOGRUPO('fdConfeccao';'"+action+"';'')"
        ok("inline editable preset "+action)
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
    set_text("x = ACAOGRUPO('fdConfeccao';'Ex");assert ghost.inner_text()=="ibir,Habilitar,Recarregar";press("ArrowRight");assert source().endswith("Exibir,Habilitar,Recarregar");ok("context operation")
    for cmd in ("hide","show","disable","enable","require"):
        set_text(cmd);press("Tab");out=source();assert "ACAOITEMGRAFICO" in out and " E ACAOGRUPO" in out
        if cmd=="show":assert "fdComplemento = VALORCAMPO" in out and "SENAO" not in out and "NULO" not in out
        if cmd in ("enable","require"):
            expected="Exibir,Habilitar,Recarregar" if cmd=="enable" else "Exibir,Habilitar,Requerido,Recarregar"
            for l in out.splitlines():
                assert "'Exibir,Habilitar';'') E ACAOGRUPO(" in l and ";'"+expected+"';'')" in l
        ok("snippet "+cmd)
        nested="SE(VERDADEIRO)\n    "+cmd
        set_text(nested);press("Tab")
        expected="SE(VERDADEIRO)\n"+"\n".join("    "+l if l else "" for l in out.split("\n"))
        assert source()==expected,(cmd,source())
        press("Control+z");assert source()==nested
        ok("snippet "+cmd+" preserves nesting and undo")
    set_text("aaa\nbbb\nccc")
    page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:1}})")
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    press("ArrowDown");assert head()==5,head()
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(r))")
    press("ArrowUp");assert head()==1,head()
    ok("arrow navigation when no inline suggestion")
    # VS Code-style editing: all interactions use the actual browser keymap.
    ranges=lambda:page.evaluate("SEIDE.instance.view.state.selection.ranges.map(r=>[r.from,r.to])")
    cursor=lambda pos:page.evaluate("p=>SEIDE.instance.view.dispatch({selection:{anchor:p}})",pos)
    set_text("abc = 1\nabc = 2\nabc = 3");cursor(1);press("Control+d");press("Control+d")
    assert len(ranges())==2,ranges()
    page.keyboard.insert_text("xyz");assert source()=="xyz = 1\nxyz = 2\nabc = 3"
    press("Escape");assert len(ranges())==1;ok("Ctrl+D multi-selection, edit and escape")
    set_text("abc = 1\nabc = 2\nabc = 3");cursor(1);press("Control+Shift+L")
    assert len(ranges())==3,ranges();page.keyboard.insert_text("novo");assert source()=="novo = 1\nnovo = 2\nnovo = 3"
    ok("Ctrl+Shift+L selects all occurrences")
    set_text("aaa\nbbb\nccc");cursor(1);press("Control+Alt+ArrowDown")
    assert len(ranges())==2,ranges();page.keyboard.insert_text("!");assert source()=="a!aa\nb!bb\nccc"
    ok("Ctrl+Alt+Down adds cursor")
    set_text("abc\ndef");cursor(1);press("Shift+Alt+ArrowDown");assert source()=="abc\nabc\ndef",source()
    press("Alt+ArrowDown");assert source()=="abc\ndef\nabc",source()
    press("Control+Shift+K");assert source()=="abc\ndef",source();ok("duplicate, move, delete line")
    set_text("abc\ndef");cursor(1);press("Control+l");assert ranges()==[[0,4]],ranges()
    press("Escape");cursor(1);press("Control+]");assert source()=="    abc\ndef";press("Control+[");assert source()=="abc\ndef"
    ok("select and indent line")
    set_text("x = 1");press("Control+/");assert source().startswith("//"),source()
    press("Control+/");assert source()=="x = 1",source();ok("toggle line comment")
    set_text("SE(ativ = 'A')\nx = 1\nSE(ativ = 'B')\nx = 2\nSENAO\nx = 3\nFIM\nFIM")
    press("Shift+Alt+F")
    expected="SE(ativ = 'A')\n    x = 1\n    SE(ativ = 'B')\n        x = 2\n    SENAO\n        x = 3\n    FIM\nFIM"
    assert source()==expected,source();press("Control+z");assert "\n    x = 1" not in source()
    press("Control+y");assert source()==expected;ok("format nested rule, undo, redo")
    set_text("SE(ativ = 'A')");press("Enter");assert source().endswith("\n    "),repr(source())
    page.keyboard.insert_text("x = 1");press("Enter");page.keyboard.type("FIM");assert source().endswith("\nFIM"),repr(source())
    ok("automatic indentation and FIM dedent")
    set_text("abc = 1\nabc = 2");cursor(0);press("Control+f")
    assert page.get_by_role("textbox",name="Localizar",exact=True).is_visible()
    assert not page.get_by_role("textbox",name="Substituir",exact=True).is_visible()
    page.get_by_role("textbox",name="Localizar",exact=True).press_sequentially("abc");press("Enter")
    assert ranges()[0][1]-ranges()[0][0]==3,ranges()
    press("Control+h");assert page.get_by_role("textbox",name="Substituir",exact=True).is_visible()
    page.get_by_role("textbox",name="Substituir",exact=True).press_sequentially("xyz")
    page.get_by_role("button",name="Substituir tudo",exact=True).click()
    assert source()=="xyz = 1\nxyz = 2",source()
    press("Escape");assert not page.get_by_role("textbox",name="Localizar",exact=True).is_visible()
    ok("Ctrl+F and Ctrl+H, replace and close")
    set_text("aaa\nbbb\nccc");cursor(0);press("Control+g")
    page.locator(".cm-goto-line input").fill("3");press("Enter")
    assert ranges()[0][0]==8,ranges();page.wait_for_function("SEIDE.instance.view.hasFocus");ok("Ctrl+G goes to line and restores focus")
    press("Control+Shift+P");assert page.get_by_role("combobox",name="Comando").is_visible();press("Escape");ok("VS Code command palette shortcut")
    set_text("x = 'rascunho ç'\n");press("Control+k");assert page.get_by_role("combobox",name="Comando").is_visible();page.get_by_role("combobox",name="Comando").fill("Salvar");assert page.get_by_role("option",name="salvar Ctrl+S",exact=True).is_visible();press("Escape");ok("palette keyboard")
    set_text("hora = ");press("Control+k");page.get_by_role("combobox",name="Comando").fill("HORASERVIDOR");press("Enter")
    assert source()=="hora = HORASERVIDOR()";ok("palette uses signatures")
    set_text("x = 'rascunho ç'\n")
    start=source();press("Control+s");page.wait_for_function("lab.stored.includes('rascunho')");assert page.evaluate("lab.stored")==start;ok("native save exact")
    page.evaluate("lab.fail=true;lab.delay=160");set_text("x = 'preservar'");press("Control+s");page.wait_for_function("!SEIDE.instance.bridge.busy");assert source()=="x = 'preservar'";assert page.get_by_role("alert").is_visible();ok("failed save")
    page.evaluate("lab.fail=false;lab.delay=300");set_text("x = 'double'");before=page.evaluate("lab.saveCount");press("Control+s");press("Control+s");page.wait_for_function("!SEIDE.instance.bridge.busy");assert page.evaluate("lab.saveCount")==before+1;ok("double save")
    set_text("x = ACAOGRUPO('fdConfeccao';'Exibir';'')");page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:6,head:13}})");press("Enter");page.wait_for_selector("#nativeDialog[open]");page.locator("#dialogValue").fill("ACAOGRUPO('fdConfeccao';'Ocultar';'')");page.locator("#confirm").click();page.wait_for_function("!SEIDE.instance.bridge.busy");assert "Ocultar" in source();ok("native dialog writes back")
    page.evaluate("SEIDE.instance.view.dispatch({selection:{anchor:6,head:13}});SEIDE.instance.view.focus()");press("Enter");page.wait_for_selector("#nativeDialog[open]");before=source();page.locator("#cancel").click();page.wait_for_function("!SEIDE.instance.bridge.busy");assert source()==before;ok("dialog cancel")
    # Context-aware symbols and BPM activity comparisons, real keystrokes.
    # Use a complete native action signature, then add and fill the value slot.
    set_text("loggedUser = USUARIOLOGADO('Nome')\nativ = ATIVIDADE('Identificador')\nx = ACAO("+"'';"*8+"'executorConfeccao';)")
    cursor(len(source())-1)
    page.keyboard.insert_text("log")
    assert ghost.inner_text()=="gedUser",ghost.inner_text()
    press("ArrowRight");assert source().endswith(";loggedUser)")
    ok("local variable suggestion in ACAO fill")
    set_text("atividadeAtual = ATIVIDADE('Identificador')\nSE(atividadeAtual = ')\n    \nFIM")
    cursor(source().index("')\n    ")+1)
    assert ghost.inner_text()=="Confeccao'",ghost.inner_text()
    press("ArrowDown");assert ghost.inner_text()=="Validacao'"
    press("ArrowRight");assert "SE(atividadeAtual = 'Validacao')" in source()
    assert source().endswith("\n    \nFIM")
    press("Tab");page.keyboard.insert_text("x = 1");assert source().endswith("\n    x = 1\nFIM")
    ok("BPM IDs in SE, cycling, closing quote and body indent")
    set_text("nome = ATIVIDADE('Nome')\nSE(nome = 'Val')")
    cursor(source().rindex("'"))
    assert ghost.inner_text()=="idação",ghost.inner_text()
    press("ArrowRight");assert source().endswith("SE(nome = 'Validação')")
    ok("BPM name suggestion according to variable source")
    # File chooser: parse the real documented container entirely in-browser.
    import gzip,struct
    data=json.dumps(page.evaluate("lab.process"),ensure_ascii=True,separators=(",",":")).encode()
    packed=gzip.compress(b"\xac\xed\x00\x05t"+struct.pack(">H",len(data))+data)
    press("Control+k");page.get_by_role("combobox",name="Comando").fill("Limpar contexto BPM");press("Enter")
    set_text("ativ = ATIVIDADE('Identificador')\nSE(ativ = 'C)")
    cursor(source().rindex(")"))
    assert ghost.count()==0
    press("Control+k");page.get_by_role("combobox",name="Comando").fill("Carregar contexto BPM")
    with page.expect_file_chooser() as choose_file:press("Enter")
    choose_file.value.set_files({"name":"lab.procx","mimeType":"application/octet-stream","buffer":packed})
    page.wait_for_function("!!document.querySelector('.seide').shadowRoot.querySelector('.ghost')")
    assert ghost.inner_text()=="onfeccao'"
    press("ArrowRight");assert source().endswith("SE(ativ = 'Confeccao')")
    ok("local PROCX import, matching revision, no request")
    # Local SEFORM file uses the documented ZIP + base64 JSON format.
    import io,zipfile,base64
    raw=json.dumps({"form":page.evaluate("lab.form")},ensure_ascii=False).encode()
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,"w",zipfile.ZIP_DEFLATED) as z:z.writestr("fixture.txt",base64.b64encode(raw))
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,formRevision:'rev'})")
    set_text("show");press("Tab");assert "ainda não foram carregados" in page.locator(".error").inner_text()
    press("Control+k");page.get_by_role("combobox",name="Comando").fill("Carregar contexto do formulário")
    with page.expect_file_chooser() as choose_form:press("Enter")
    choose_form.value.set_files({"name":"lab.seform","mimeType":"application/octet-stream","buffer":buf.getvalue()})
    page.wait_for_function("document.querySelector('.seide').shadowRoot.querySelector('.error').hidden")
    set_text("show");press("Tab");assert "fdComplemento = VALORCAMPO('solicitacao';'dataValidacao')" in source()
    ok("SEFORM import enables conditional show locally without additional requests")

    # Linha de comandos e catálogo: mesmo registro, sem mexer no documento, na seleção nem no histórico.
    field=page.get_by_role("combobox",name="Comando");chosen=page.locator(".options [aria-selected=true]");completion=page.locator(".entry div")
    set_text("a = 1\nb = 2");page.wait_for_timeout(600);page.keyboard.insert_text("3");cursor(2);press("Shift+ArrowRight");before=ranges()
    press("Control+k");assert completion.text_content()=="" and chosen.count()==0
    press("Enter");assert field.is_visible() and source()=="a = 1\nb = 23"
    press("Escape");assert ranges()==before and not field.is_visible() and page.evaluate("SEIDE.instance.view.hasFocus")
    press("Control+k");press("Control+k");assert ranges()==before and not field.is_visible()
    press("Control+z");assert source()=="a = 1\nb = 2";ok("command line keeps selection, history and document")
    press("Control+k");page.keyboard.type("FOR");assert completion.text_content()=="FORmatar"
    press("ArrowRight");assert field.input_value()=="formatar"
    field.fill("proximo");assert chosen.inner_text()=="próximo SE"
    field.fill("nada disso");assert chosen.count()==0 and completion.text_content()=="";press("Enter");assert field.is_visible()
    field.fill("sal");press("ArrowUp");assert chosen.inner_text().startswith("salvar e sair");press("ArrowDown");assert chosen.inner_text().split()==["salvar","Ctrl+S"]
    press("Escape");ok("command completion: partial, case, accents, arrows and no match")
    press("Control+k");page.keyboard.type("limpar contexto");press("Enter");press("Escape")
    page.evaluate("SEIDE.instance.setCatalog({...lab.catalog})")
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native:{...native,validate:null},catalog:null})")
    assert page.get_by_role("button",name="Verificar erros",exact=True).is_disabled()
    press("Control+k");page.keyboard.type("verificar erros");assert chosen.get_attribute("aria-disabled")=="true"
    press("Enter");chosen.click(force=True);assert field.is_visible();press("Escape");ok("unavailable command is shown disabled and never runs")
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog})")
    set_text("x = ACAOG");assert ghost.count()==1
    press("Control+k");assert ghost.count()==0
    page.mouse.click(400,400);assert not field.is_visible() and page.locator(".options > div").count()==0
    ok("suggestions disappear when their context is lost")
    set_text("x = ");functions=page.get_by_role("button",name="Funções",exact=True);menu=page.get_by_role("menu",name="Funções")
    functions.click();assert menu.is_visible() and menu.get_by_role("menuitem").count()==page.evaluate("Object.keys(SELanguage.definitions).length")
    press("ArrowDown");press("ArrowDown");press("Escape");assert not menu.is_visible() and source()=="x = "
    functions.click();functions.click();assert not menu.is_visible()
    functions.click();menu.get_by_role("menuitem",name="VALORCAMPO",exact=True).click();assert source()=="x = VALORCAMPO('solicitacao';'')",source()
    press("Control+z");press("Control+k");page.keyboard.type("valorcampo");press("Enter");assert source()=="x = VALORCAMPO('solicitacao';'')";ok("catalog and command line insert from the same registry")

    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog,settings:{menu:false}})")
    assert not page.locator(".workspace header").is_visible()
    press("Control+k");assert page.get_by_role("combobox",name="Comando").is_visible();press("Escape")
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog})")
    ok("optional invisible menu preserves keyboard access")
    # Existing settings retain independent optional shortcut switches.
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog,settings:{arrowSuggestions:false,rightAccept:false,tabAccept:false}})")
    set_text("x = ACAOG")
    assert ghost.count()==1
    press("ArrowRight");assert source()=="x = ACAOG"
    press("ArrowDown");assert source()=="x = ACAOG"
    press("Tab");assert "ACAOGRUPO" not in source()
    page.evaluate("SEIDE.instance.destroy();SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog})")
    ok("shortcut switches can be disabled independently")
    # 5000 lines, measured local dispatch + animation frame (not corporate performance)
    set_text(("x = ACAOGRUPO('fdConfeccao';'Exibir';'')\n")*5000)
    timings=page.evaluate("""async()=>{const out=[];const v=SEIDE.instance.view;for(let i=0;i<50;i++){const t=performance.now();v.dispatch({changes:{from:v.state.doc.length,insert:'x'}});await new Promise(requestAnimationFrame);out.push(performance.now()-t);}return out.sort((a,b)=>a-b)}""")
    print(f"Local 5000 lines, dispatch + next frame p95={timings[47]:.2f} ms; max={timings[-1]:.2f} ms")
    ok("5000 lines")
    set_text("final");press("Control+Shift+S");page.wait_for_function("!SEIDE.instance");assert page.evaluate("lab.stored")=="final";ok("save and exit")
    # Falha em cada etapa da montagem: nada sobra na página e o original continua utilizável.
    result=page.evaluate("""()=>{
      const source=document.getElementById('formula'),out=[],alive=new Set(),set=window.setInterval,clear=window.clearInterval;
      window.setInterval=(...a)=>{const id=set(...a);alive.add(id);return id;};window.clearInterval=id=>{alive.delete(id);clear(id);};
      const CM=SECodeMirror,fail=function(){throw Error('falha proposital')};
      const stages=[[HTMLElement.prototype,'showPopover'],[CM.EditorState,'create'],[SEBridge,'Bridge'],[CM.EditorView.prototype,'focus'],null];
      for(const stage of stages){
        const old=stage&&stage[0][stage[1]];if(stage)stage[0][stage[1]]=fail;
        let message='';try{SEIDE.mount(source,{fullWindow:true}).destroy();}catch(e){message=e.message;}
        if(stage)stage[0][stage[1]]=old;
        const r=source.getBoundingClientRect();
        out.push([message,document.querySelectorAll('.seide,.seide-cover').length,alive.size,SEIDE.instance,document.elementFromPoint(r.x+9,r.y+9)===source]);
      }
      window.setInterval=set;window.clearInterval=clear;return out;}""")
    assert result==[["falha proposital",0,0,None,True]]*4+[["",0,0,None,True]],result
    ok("mount failure at every stage restores the original editor")
    # Sem comandos nativos: salvar é bloqueado, mas o texto continua sincronizado.
    page.evaluate("SEIDE.mount(document.getElementById('formula'))")
    set_text("rascunho local")
    before=page.evaluate("lab.saveCount")
    press("Control+s")
    assert page.get_by_role("alert").is_visible()
    assert page.evaluate("lab.saveCount")==before
    page.wait_for_function("document.getElementById('formula').value==='rascunho local'")
    assert page.evaluate("lab.saveCount")==before
    ok("unverified native: save blocked, text kept in sync")
    assert not errors,errors;assert not network,network;ok("zero HTTP requests and zero JS page errors")
    browser.close()
print(f"{count} browser checks passed")
