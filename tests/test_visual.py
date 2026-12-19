"""Real Chromium screenshots and pixel/style assertions. No corporate data."""
import json
import os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "visual-results"
OUT.mkdir(exist_ok=True)
DRACULA = json.loads((ROOT/"themes/dracula.json").read_text())
TEXT = "ativ = ATIVIDADE('Identificador')\n" + "\n\n".join(
    f"SE(ativ = '{name}')\n    x = ACAOGRUPO('fdConfeccao';'Exibir';'')\nFIM"
    for name in ("Confeccao", "Validacao", "Aprovacao")
) + "\n\nRETORNO VERDADEIRO"

def rgb(h):
    return "rgb("+", ".join(str(int(h[i:i+2],16)) for i in (1,3,5))+")"

def css(locator, prop):
    return locator.evaluate("(el,prop)=>getComputedStyle(el)[prop]",prop)

def wait_visible(locator):
    locator.wait_for(state="visible")
    return locator

def screenshot(page, name):
    path = OUT/f"{name}.png"
    page.screenshot(path=str(path), animations="disabled", caret="hide")
    return path

def no_white_fill(path, box):
    im = Image.open(path).convert("RGB")
    x0,y0=int(box["x"]),int(box["y"])
    x1,y1=int(box["x"]+box["width"]+0.999),int(box["y"]+box["height"]+0.999)
    region=im.crop((x0,y0,x1,y1))
    pixels=list(region.getdata())
    assert pixels,box
    bright=sum(min(p)>190 for p in pixels)/len(pixels)
    assert bright<0.35, f"{path.name}: bright marker pixels {bright:.1%}"
    return bright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    for label,theme,size in [("default",{},(1280,720)),("dracula",DRACULA,(1280,720)),("compact",DRACULA,(780,480))]:
        page=browser.new_page(viewport={"width":size[0],"height":size[1]},device_scale_factor=1)
        errors=[];remote=[]
        page.on("pageerror",lambda exc:errors.append(str(exc)))
        page.on("request",lambda req:remote.append(req.url) if req.url.startswith(("http:","https:")) else None)
        page.goto((ROOT/"tests/lab.html").as_uri())
        page.wait_for_function("!!SEIDE.instance")
        page.evaluate("cfg=>{SEIDE.instance.destroy(); SEIDE.mount(document.getElementById('formula'),{native,catalog:lab.catalog,settings:cfg})}",theme)
        page.evaluate("text=>{let v=SEIDE.instance.view;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:0}});v.focus()}",TEXT)
        config=page.evaluate("SEIDE.instance.config")
        source=lambda:page.evaluate("SEIDE.instance.view.state.doc.toString()")
        editor=page.locator(".cm-editor")
        assert css(editor,"backgroundColor")==rgb(config["background"])
        for _ in range(3):
            wait_visible(page.locator('.cm-foldGutter span[title="Recolher bloco"]').first).click()
        markers=page.locator(".se-fold")
        assert markers.count()==3,markers.count()
        assert page.locator(".cm-foldPlaceholder").count()==0
        page.mouse.move(2,2)
        for marker in markers.all():
            assert css(marker,"backgroundColor")=="rgba(0, 0, 0, 0)"
            assert css(marker,"borderTopWidth")=="0px"
        snap=screenshot(page,f"{label}-folded")
        ratios=[no_white_fill(snap,m.bounding_box()) for m in markers.all()]
        markers.first.hover()
        assert css(markers.first,"color")==rgb(config["foreground"])
        markers.first.click()
        assert markers.count()==2 and source()==TEXT
        print(f"PASS {label} three folds, no white fill, unfold preserves text; max bright pixels {max(ratios):.1%}",flush=True)
        page.locator(".cm-content").click(position={"x":4,"y":6})
        page.keyboard.press("Control+f")
        search=wait_visible(page.locator(".cm-search"))
        assert css(search,"backgroundColor")==rgb(config["surface"])
        field=search.locator("input[name=search]")
        assert css(field,"backgroundColor")==rgb(config["background"])
        assert css(search.locator("button[name=next]"),"backgroundImage")=="none"
        field.fill("Confeccao")
        field.press("End")
        screenshot(page,f"{label}-search")
        page.keyboard.press("Control+h")
        wait_visible(search.locator("input[name=replace]"))
        assert css(search.locator("input[name=replace]"),"backgroundColor")==rgb(config["background"])
        assert search.bounding_box()["width"]<=size[0]
        # Uma faixa em janela larga; duas na compacta, sem controle isolado em linha própria.
        assert search.bounding_box()["height"]<=(29 if size[0]>=1024 else 53),search.bounding_box()
        row=lambda sel:round(search.locator(sel).bounding_box()["y"])
        assert row("button[name=replaceAll]")==row("button[name=replace]")==row("input[name=replace]")
        screenshot(page,f"{label}-replace")
        page.keyboard.press("Escape")
        search.wait_for(state="hidden")
        print(f"PASS {label} find and replace",flush=True)
        page.keyboard.press("Control+g")
        nav=wait_visible(page.locator(".cm-goto-line"))
        assert css(nav,"backgroundColor")==rgb(config["surface"])
        assert css(nav.locator("input"),"backgroundColor")==rgb(config["background"])
        assert css(nav.locator("button[type=submit]"),"backgroundImage")=="none"
        assert nav.bounding_box()["height"]<=36 and css(nav.locator("label"),"fontSize")==css(nav.locator("button[type=submit]"),"fontSize")
        screenshot(page,f"{label}-goto")
        nav.locator("input").press("Escape")
        nav.wait_for(state="hidden")
        page.wait_for_function("SEIDE.instance.view.hasFocus")
        page.keyboard.press("Control+k")
        line=wait_visible(page.locator(".command"))
        field=line.get_by_role("combobox")
        options=page.locator(".options")
        assert css(line,"backgroundColor")==css(options,"backgroundColor")==rgb(config["surface"])
        box=line.bounding_box()
        assert (box["x"],box["width"],box["y"]+box["height"])==(0,size[0],size[1]),box
        assert options.bounding_box()["y"]+options.bounding_box()["height"]<=box["y"]+1
        assert page.locator(".ghost").count()==0
        screenshot(page,f"{label}-command")
        field.press_sequentially("SAL")
        assert page.locator(".entry div").text_content()=="SALvar"
        screenshot(page,f"{label}-command-complete")
        field.press("ArrowUp")
        assert options.locator("[aria-selected=true]").inner_text().startswith("salvar e sair")
        field.press("Tab")
        assert field.input_value()=="salvar e sair" and page.evaluate("lab.saveCount")==0
        field.fill("acao")
        screenshot(page,f"{label}-command-options")
        assert line.bounding_box()==box
        field.fill("")
        field.press_sequentially("se")
        row,view=options.locator("[aria-selected=true]").bounding_box(),options.bounding_box()
        assert view["y"]<=row["y"] and row["y"]+row["height"]<=view["y"]+view["height"],(row,view)
        field.press("Escape")
        line.wait_for(state="hidden")
        page.wait_for_function("SEIDE.instance.view.hasFocus")
        page.get_by_role("button",name="Funções",exact=True).click()
        menu=wait_visible(page.get_by_role("menu",name="Funções"))
        assert css(menu,"backgroundColor")==rgb(config["surface"])
        area=menu.bounding_box()
        assert area["x"]>=0 and area["x"]+area["width"]<=size[0] and area["y"]+area["height"]<=size[1],area
        assert menu.evaluate("e=>e.scrollWidth<=e.clientWidth")
        page.get_by_role("menuitem",name="DIA",exact=True).hover()
        assert menu.locator("button").evaluate_all("els=>els.filter(e=>getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)').map(e=>e.textContent)")==["DIA"]
        screenshot(page,f"{label}-catalog")
        page.keyboard.press("Escape")
        menu.wait_for(state="hidden")
        assert source()==TEXT
        print(f"PASS {label} jump to line, command line and catalog",flush=True)
        draft="SE(VERDADEIRO)\n    SE\nFIM"
        page.evaluate("text=>{const v=SEIDE.instance.view;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:text},selection:{anchor:text.indexOf('\\nFIM')}});v.focus()}",draft)
        ghost=wait_visible(page.locator(".ghost"))
        assert ghost.inner_text()=="()\n        \n    FIM",repr(ghost.inner_text())
        assert source()==draft
        assert css(ghost,"backgroundColor")=="rgba(0, 0, 0, 0)"
        assert css(ghost,"color")==rgb(config["gutter"])
        assert css(ghost,"whiteSpace")=="pre"
        # Range rect identifies the last line of the actual multiline widget, not just its bounding box.
        ghost_end=ghost.evaluate("""el=>{const r=new Range();r.setStart(el.firstChild,el.textContent.length-3);r.setEnd(el.firstChild,el.textContent.length);const b=r.getBoundingClientRect();return {x:b.x,y:b.y,height:b.height}}""")
        real_end=page.locator(".cm-line").last.bounding_box()
        assert ghost_end["y"]<real_end["y"],(ghost_end,real_end)
        screenshot(page,f"{label}-ghost-block")
        page.keyboard.press("Tab")
        assert source()=="SE(VERDADEIRO)\n    SE()\n        \n    FIM\nFIM"
        assert page.locator(".ghost").count()==0
        screenshot(page,f"{label}-ghost-accepted")
        accepted_end=page.locator(".cm-line").nth(3).evaluate("""el=>{const t=el.lastChild, r=new Range();r.selectNodeContents(t);const b=r.getBoundingClientRect();return {x:b.x,y:b.y}}""")
        assert abs(ghost_end["x"]-accepted_end["x"])<=2,(ghost_end,accepted_end)
        assert abs(ghost_end["y"]-accepted_end["y"])<=2,(ghost_end,accepted_end)
        page.evaluate("()=>{const v=SEIDE.instance.view;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:'x = ACAOG'},selection:{anchor:9}});v.focus()}")
        ghost=wait_visible(page.locator(".ghost"))
        assert ghost.inner_text()=="RUPO('';'';'')"
        screenshot(page,f"{label}-ghost-function")
        page.keyboard.press("Escape")
        assert page.locator(".ghost").count()==0 and source()=="x = ACAOG"
        print(f"PASS {label} multiline ghost, aligned FIM, function ghost and dismissal",flush=True)
        page.evaluate("()=>{const v=SEIDE.instance.view,s=\"ativ = ATIVIDADE('Identificador')\\nSE(ativ = 'C)\\n    \\nFIM\";v.dispatch({changes:{from:0,to:v.state.doc.length,insert:s},selection:{anchor:s.indexOf('C)')+1}});v.focus()}")
        ghost=wait_visible(page.locator(".ghost"))
        assert ghost.inner_text()=="onfeccao'"
        screenshot(page,f"{label}-bpm-activity")
        assert css(page.locator(".workspace header"),"height")=="28px"
        print(f"PASS {label} contextual BPM ghost and compact menu",flush=True)
        assert not errors,errors
        assert not remote,remote
        page.close()
    browser.close()
print("15 visual checks (3 configurations); screenshots saved; no HTTP requests or page errors.",flush=True)
