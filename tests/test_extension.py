"""Ativação da extensão real em um editor fictício: ícone, modo automático e recusas."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from browser_support import extension_context

CODE = "ativ = ATIVIDADE('Identificador')\nRETORNO VERDADEIRO"
PREFIX = "/se/generic/gn_editor/2.0/"
FORM = {"formData": {"r": {"oid": "r"}}, "oidentity": "e", "entityList": {"e": {"idname": "t"}},
        "AttListData": {"a": {"oidattrmodel": "a", "idname": "executor"}},
        "itemList": {"g": {"idstruct": "fdA", "fgtype": "7", "vlposx": 0, "vlposy": 0, "vlwidth": 300, "vlheight": 200},
                     "f": {"idstruct": "iptA", "fgtype": "3", "fgrequired": "1", "oidattributemodel": "a", "vlposx": 10, "vlposy": 10, "vlwidth": 50, "vlheight": 20}}}
SAVE = '<button id="ribbon" type="button">Salvar</button>'


def area(ident):
    """Textarea nativo com a representação que o acompanha."""
    return f'''<textarea id="{ident}" style="width:90%;height:240px">{CODE}</textarea><pre id="rep"></pre>
<script>const t=document.getElementById("{ident}"),r=document.getElementById("rep");(t.oninput=()=>r.textContent=t.value)()</script>'''


PAGES = {
    PREFIX + "editor.php": SAVE + area("txRegra"),
    PREFIX + "real-name.php": SAVE + area("preEditor_tx") + '<textarea id="txformula" hidden></textarea><textarea id="other">untouched</textarea>',
    PREFIX + "form-data.php": SAVE + area("txRegra") + "<script>window.data=" + json.dumps({"form": FORM}) + "</script>",
    PREFIX + "ambiguous-names.php": SAVE + area("preEditor_tx") + '<textarea id="txformula">x</textarea>',
    PREFIX + "no-representation.php": SAVE + '<textarea id="preEditor_tx">' + CODE + "</textarea>",
    PREFIX + "frames.php": SAVE + '<iframe src="/text.php" style="width:90%;height:350px"></iframe>',
    PREFIX + "frameset.php": '<html><frameset rows="70,*"><frame src="/ribbon.php"><frame src="/text.php"></frameset></html>',
    "/ribbon.php": SAVE,
    "/text.php": area("preEditor_tx"),
    "/ambiguous": SAVE + area("txRegra") + '<textarea id="another"></textarea>',
    # Regra fora do caminho do editor: popup, nova guia ou frame de outra página do mesmo host.
    "/rule.php": SAVE + area("preEditor_tx"),
    "/shell.php": '<p>aplicação</p><iframe src="/rule.php?frame=1" style="width:90%;height:400px"></iframe>',
    "/notes.php": SAVE + '<textarea id="notes">anotação</textarea>',
    "/launcher.php": """<button id="popup" onclick="window.open('/rule.php?popup=1','regra','popup,width=900,height=600')">popup</button>
<button id="blank" onclick="const w=window.open('','vazia','popup,width=900,height=600');w.document.write(RULE);w.document.close()">vazia</button>
<a id="tab" href="/rule.php?tab=1" target="_blank">guia</a>""",
}
PAGES["/launcher.php"] += "<script>const RULE=" + json.dumps('<meta charset="utf-8">' + PAGES["/rule.php"]).replace("</", "<\\/") + "</script>"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = PAGES.get(urlsplit(self.path).path)
        self.send_response(200 if body else 204)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        if body:
            self.wfile.write(('<meta charset="utf-8">' * ("<frameset" not in body) + body).encode())

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
EDITOR = "?classname=formeditor"

# 1. Sem domínio autorizado: só o ícone abre.
with sync_playwright() as p, extension_context(p) as (ctx, worker):
    page = ctx.pages[0]
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    session = ctx.new_cdp_session(page)
    target = session.send("Target.getTargets", {"filter": [{"type": "tab"}]})["targetInfos"][0]["targetId"]
    cdp = ctx.browser.new_browser_cdp_session() if ctx.browser else session

    def icon():
        page.bring_to_front()
        cdp.send("Extensions.triggerAction", {"id": worker.url.split("/")[2], "targetId": target})

    def badge(text):
        for _ in range(60):
            now = worker.evaluate("async()=>{const [t]=await chrome.tabs.query({active:true,currentWindow:true});return chrome.action.getBadgeText({tabId:t.id})}")
            if now == text:
                return
            page.wait_for_timeout(100)
        raise AssertionError((text, now))

    for case in ("editor.php", "frames.php", "frameset.php", "real-name.php", "form-data.php"):
        page.goto(base + PREFIX + case + EDITOR + ("&oidrevisionform=r" if case == "form-data.php" else ""))
        page.wait_for_timeout(200)
        assert page.locator(".seide-cover").count() == 0
        frame = next(f for f in page.frames if "text.php" in f.url) if case.startswith("frame") else page.main_frame
        field = frame.locator("textarea").first
        icon()
        text = page.locator(".cm-content")
        text.wait_for()
        badge("IDE")
        assert page.evaluate("document.elementFromPoint(5,5).closest('.seide-cover')!==null") or case == "frameset.php"
        text.press("Control+End")
        if case == "form-data.php":
            page.keyboard.insert_text("\nshow")
            text.press("Tab")
            assert "fdA = VALORCAMPO('t';'executor')" in text.inner_text()
            text.press("Control+z")
        else:
            page.keyboard.insert_text("\nx = 7")
        expected = CODE + ("\nshow" if case == "form-data.php" else "\nx = 7")
        frame.wait_for_function("t=>document.querySelector('textarea').value===t&&document.querySelector('#rep').textContent===t", arg=expected)
        icon()
        page.wait_for_timeout(500)
        assert text.is_visible() and field.input_value() == expected
        if case == "real-name.php":
            assert frame.locator("#other").input_value() == "untouched"
        print("PASS ícone abre", case + ", sincroniza e não fecha no segundo clique", flush=True)
        page.once("dialog", lambda d: d.accept())  # Sair com rascunho pede confirmação.

    page.goto(base + PREFIX + "no-representation.php" + EDITOR)
    icon()
    badge("ORIG")
    assert page.locator(".seide-cover").count() == 0 and page.locator("#preEditor_tx").input_value() == CODE
    print("PASS sem representação identificada o editor original é preservado", flush=True)

    page.goto(base + "/ambiguous")
    page.locator("#txRegra").click()
    for accept in (False, True):
        page.once("dialog", lambda d: d.accept() if accept else d.dismiss())
        icon()
        badge("IDE" if accept else "OFF")
        assert page.locator(".seide-cover").count() == int(accept)
    print("PASS janela desconhecida exige foco e confirmação", flush=True)
    assert not errors, errors

# 2. Domínio autorizado nas opções: abre sozinha só na janela conhecida.
with sync_playwright() as p, extension_context(p, authorize=base) as (ctx, worker):
    options = next(x for x in ctx.pages if "options.html" in x.url)
    page = ctx.new_page()
    page.set_default_timeout(8000)
    registered = "async()=>(await chrome.scripting.getRegisteredContentScripts({ids:['seide-auto']})).length"
    assert worker.evaluate(registered) == 1
    for case in ("real-name.php" + EDITOR, "frameset.php" + EDITOR, "real-name.php?classname=other"):
        page.goto(base + PREFIX + case)
        page.locator(".cm-content").wait_for()
        print("PASS abertura automática", case, flush=True)
    for address in ("/ambiguous", "/notes.php", PREFIX + "editor.php" + EDITOR, PREFIX + "ambiguous-names.php" + EDITOR):
        page.goto(base + address)
        page.wait_for_timeout(500)
        assert page.locator(".seide-cover").count() == 0, address
    print("PASS janelas desconhecidas ou ambíguas não são alteradas", flush=True)
    options.bring_to_front()
    options.locator("#autoDisable").click()
    options.locator("#autoDisable:disabled").wait_for()
    assert worker.evaluate(registered) == 0
    page.goto(base + PREFIX + "real-name.php" + EDITOR)
    page.wait_for_timeout(500)
    assert page.locator(".seide-cover").count() == 0
    print("PASS desativar remove o registro e volta ao modo manual", flush=True)

# 3. Tema por JSON nas opções: fonte e guias de indentação sobrevivem a importar, salvar e exportar.
with sync_playwright() as p, extension_context(p) as (ctx, worker):
    options = ctx.new_page()
    options.goto("chrome-extension://" + worker.url.split("/")[2] + "/options.html")
    theme = json.loads((Path(__file__).resolve().parents[1] / "themes/dracula.json").read_text())
    custom = {**theme, "fontFamily": "JetBrains Mono, Consolas", "indentGuides": False}
    options.locator("#file").set_input_files(files=[{"name": "tema.json", "mimeType": "application/json", "buffer": json.dumps(custom).encode()}])
    options.locator("#status", has_text="Tema importado").wait_for()
    assert options.locator("#fontFamily").input_value() == "JetBrains Mono, Consolas"
    assert not options.locator("#indentGuides").is_checked()
    options.get_by_role("button", name="Salvar", exact=True).click()
    options.locator("#status", has_text="Preferências salvas").wait_for()
    saved = worker.evaluate("chrome.storage.local.get('settings').then(x=>x.settings)")
    assert saved["fontFamily"] == "JetBrains Mono, Consolas" and saved["indentGuides"] is False, saved
    # Tema antigo, sem as chaves novas: volta ao padrão (Consolas, guias ligadas).
    old = {k: v for k, v in theme.items() if k not in ("fontFamily", "indentGuides")}
    options.locator("#file").set_input_files(files=[{"name": "antigo.json", "mimeType": "application/json", "buffer": json.dumps(old).encode()}])
    options.locator("#status", has_text="Tema importado").wait_for()
    assert options.locator("#fontFamily").input_value() == "Consolas" and options.locator("#indentGuides").is_checked()
    print("PASS fonte e guias do tema JSON nas opções; tema antigo mantém o padrão", flush=True)

# 4. Janelas reais da regra fora do endereço conhecido, reinício do navegador e revogação.
def edits(page, frame=None):
    """A IDE abriu nesta janela e escreve no campo original."""
    frame = frame or page.main_frame
    frame.locator(".cm-content").wait_for(timeout=9000)
    frame.locator(".cm-content").press("Control+End")
    page.keyboard.insert_text("\nx = 1")
    frame.wait_for_function("t=>document.querySelector('#preEditor_tx').value===t", arg=CODE + "\nx = 1")
    page.once("dialog", lambda d: d.accept())


with TemporaryDirectory(ignore_cleanup_errors=True) as home:
    with sync_playwright() as p:
        with extension_context(p, authorize=base, home=home) as (ctx, worker):
            launcher = ctx.new_page()
            launcher.set_default_timeout(8000)
            launcher.goto(base + "/launcher.php")
            for button, name in (("#popup", "popup separado"), ("#blank", "popup sem endereço (about:blank)"), ("#tab", "nova guia")):
                with ctx.expect_page() as opened:
                    launcher.locator(button).click()
                edits(opened.value)
                opened.value.close()
                print("PASS abertura automática em", name, flush=True)
            page = ctx.new_page()
            page.goto(base + "/shell.php")
            # A IDE fica no próprio frame da regra; a aplicação em volta não é tomada.
            edits(page, next(f for f in page.frames if "rule.php" in f.url))
            assert page.main_frame.locator(".seide-cover").count() == 0
            print("PASS abertura automática em iframe de outra página do mesmo host", flush=True)
            page.goto(base + "/notes.php")
            page.wait_for_timeout(1500)
            assert page.locator(".seide-cover").count() == 0 and page.locator("#notes").input_value() == "anotação"
            print("PASS página do mesmo host sem a regra não é alterada", flush=True)

        # Mesmo perfil, navegador reaberto: o registro volta sozinho, sem nova autorização.
        with extension_context(p, home=home) as (ctx, worker):
            assert worker.evaluate("async()=>(await chrome.scripting.getRegisteredContentScripts({ids:['seide-auto']})).length") == 1
            page = ctx.new_page()
            page.goto(base + PREFIX + "real-name.php" + EDITOR)
            edits(page)
            print("PASS após reiniciar o navegador a abertura automática continua, sem nova autorização", flush=True)

        # Acesso ao site retirado pelo usuário (extensão "ao clicar"): nada abre sozinho e a opção avisa.
        prefs = Path(home) / "profile/Default/Preferences"
        data = json.loads(prefs.read_text(encoding="utf-8"))
        for ext in data["extensions"]["settings"].values():
            if ext.get("path", "").endswith("extension"):
                ext["withholding_permissions"] = True
                ext.pop("runtime_granted_permissions", None)
        prefs.write_text(json.dumps(data), encoding="utf-8")
        with extension_context(p, home=home) as (ctx, worker):
            for _ in range(50):
                if worker.evaluate("async()=>(await chrome.scripting.getRegisteredContentScripts({ids:['seide-auto']})).length") == 0:
                    break
                ctx.pages[0].wait_for_timeout(100)
            assert worker.evaluate("chrome.permissions.contains({origins:['http://127.0.0.1/*']})") is False
            assert worker.evaluate("async()=>(await chrome.scripting.getRegisteredContentScripts({ids:['seide-auto']})).length") == 0
            page = ctx.new_page()
            page.goto(base + PREFIX + "real-name.php" + EDITOR)
            page.wait_for_timeout(1500)
            assert page.locator(".seide-cover").count() == 0
            options = ctx.new_page()
            options.goto("chrome-extension://" + worker.url.split("/")[2] + "/options.html")
            options.locator("#autoStatus", has_text="Acesso ao site removido").wait_for()
            assert options.locator("#autoEnable").is_enabled() and options.locator("#autoOrigin").input_value() == base
            print("PASS revogação pelo usuário remove o registro; reativar pede a permissão de novo", flush=True)
