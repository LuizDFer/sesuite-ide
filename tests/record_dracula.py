import os, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"demo-recording"; OUT.mkdir(exist_ok=True)
theme=json.loads((ROOT/"themes/dracula.json").read_text()); theme["fontSize"]=18
events=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN") or None,headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    context=browser.new_context(viewport={"width":1120,"height":640},device_scale_factor=1,record_video_dir=str(OUT/"raw"),record_video_size={"width":1120,"height":640})
    start=time.monotonic()
    page=context.new_page()
    video=page.video
    errors=[];remote=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("request",lambda r:remote.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.goto((ROOT/"tests/lab.html").as_uri())
    page.wait_for_function("!!SEIDE.instance")
    page.evaluate("""cfg=>{SEIDE.instance.destroy();const t=document.getElementById('formula');t.value='';t.style.width='96%';t.style.height='82vh';t.style.font='17px Consolas,monospace';SEIDE.mount(t,{native:SEBridge.nativeTextarea(t),catalog:lab.catalog,settings:cfg});}""",theme)
    def now():return time.monotonic()-start
    def wait(ms=400): page.wait_for_timeout(ms)
    def press(key,delay=90):
        events.append([now(),"special"]);page.keyboard.press(key);wait(delay)
    def type_text(s,delay=62):
        for c in s:
            events.append([now(),"key"]);page.keyboard.type(c);wait(delay)
    def ghost():return page.locator(".ghost").inner_text()
    def source():return page.evaluate("SEIDE.instance.view.state.doc.toString()")
    def snap(name):page.screenshot(path=str(OUT/f"{name}.png"),animations="disabled")
    wait(650);events.append([now(),"begin"])
    type_text("loggedUser = USUARIOLOG")
    assert ghost()=="ADO('')",ghost()
    wait(600);press("ArrowRight");wait(300);press("ArrowRight");press("Enter")
    type_text("ativ = ATIV")
    assert ghost()=="IDADE('')",ghost()
    wait(550);press("ArrowRight");wait(300);press("ArrowRight");press("Enter")
    type_text("SE",105);wait(900);assert ghost()=="()\n    \nFIM"
    snap("01-ghost-se")
    press("Tab");type_text("ativ = '",80);wait(700)
    assert ghost()=="Confeccao'",ghost()
    press("ArrowDown");wait(850);assert ghost()=="Validacao'",ghost()
    snap("02-ghost-bpm")
    press("ArrowUp");wait(450);press("ArrowRight");press("Tab");wait(260)
    type_text("x = ACAOG",70);wait(630);assert ghost()=="RUPO('';'';'')"
    press("ArrowRight");type_text("fdCon",90);wait(500);press("ArrowRight")
    type_text("Ex",115);wait(400);press("ArrowDown");wait(800);assert ghost()=="ibir,Habilitar",ghost()
    press("ArrowRight");press("Tab");press("Tab");press("Enter")
    type_text("x = ACAO",70);wait(500);press("ArrowRight")
    for _ in range(8):press("Tab",110)
    type_text("exec",82);wait(400);press("ArrowRight");press("Tab");type_text("log",95)
    wait(850);assert ghost()=="gedUser",ghost();snap("03-ghost-variable")
    press("ArrowRight");wait(400);press("End");press("ArrowDown");press("End");press("Enter")
    type_text("RETORNO VERDADEIRO",65);wait(700)
    expected=source()
    assert "SE(ativ = 'Confeccao')" in expected,expected
    assert "'Exibir,Habilitar'" in expected,expected
    assert "'executorConfeccao';loggedUser)" in expected,expected
    assert expected.endswith("RETORNO VERDADEIRO"),expected
    snap("04-bloco")
    press("Control+f");type_text("ACAOGRUPO",75);wait(1100);snap("05-busca")
    press("Escape");wait(400);press("Control+k");type_text("Voltar ao original",60);wait(950);snap("06-paleta")
    press("Enter");page.wait_for_function("!SEIDE.instance")
    assert page.locator("#formula").input_value()==expected
    assert not errors,errors;assert not remote,remote
    snap("07-original")
    wait(1600);events.append([now(),"end"])
    context.close()
    video.save_as(str(OUT/"capture.webm"))
    browser.close()
(OUT/"events.json").write_text(json.dumps(events))
(OUT/"verified.txt").write_text("Real Chromium laboratory capture. Text restored byte-for-byte to native textarea. No HTTP(S) requests and no JS page errors. No corporate data; no actual SESuite save.\n"+expected)
print("VERIFIED RECORDING",OUT)
