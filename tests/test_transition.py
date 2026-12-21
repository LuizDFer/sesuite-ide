"""Transições filmadas: o que o navegador pinta da abertura da regra até a IDE, nos diálogos e na recarga.

Cada cenário grava os quadros (CDP screencast) e falha se algum mostrar o editor original ou a
ribbon dentro da janela da regra, com tema escuro e claro. O editor fictício é pintado de magenta,
cor que nenhum tema usa: qualquer bloco dessa cor num quadro é vazamento. Laboratório fictício (native_lab.py); não comprova o SESuite real.
Uso: python tests/test_transition.py [cenário ...]
"""
import os
import sys
import traceback
from base64 import b64decode
from io import BytesIO
from time import monotonic
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_support import extension_context
from native_lab import CODE, Lab

lab = Lab()
lab.mark = True
# Cada cenário roda com um tema escuro e um claro: o vazamento é medido pela cor do editor fictício.
THEMES = {"escuro": "#282a36", "claro": "#fafafa"}
theme = {"bg": THEMES["escuro"]}

OTHER = lab.base + "/regra/{}?x=1"  # mesma regra fora do endereço do editor (popup, nova guia)
IDE = ".cm-content[contenteditable=true]"


def themed():
    return "data:text/html,<body style='background:" + theme["bg"].replace("#", "%23") + "'>"



class Film:
    """Grava o que o navegador pinta (CDP screencast) e aponta quadros com o editor fictício à mostra."""

    def __init__(self, page):
        self.page, self.frames = page, []
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.on("Page.screencastFrame", self._frame)
        self.cdp.send("Page.startScreencast", {"format": "png", "everyNthFrame": 1})

    def _frame(self, event):
        self.frames.append((monotonic(), event["data"]))
        try:
            self.cdp.send("Page.screencastFrameAck", {"sessionId": event["sessionId"]})
        except Exception:
            pass

    def stop(self):
        try:
            self.cdp.send("Page.stopScreencast")
        except Exception:
            pass

    @staticmethod
    def blocks(data, allowed=(), region=None):
        """Blocos 16x16 fora das áreas permitidas: (magenta, branco liso).

        Magenta: o editor fictício (fundo, ribbon, campo, apresentação), em qualquer tema.
        Branco liso: frame ainda sem documento pintado; só conta com tema escuro."""
        rgb = np.asarray(Image.open(BytesIO(b64decode(data))).convert("RGB"), dtype=np.int16)
        h, w = rgb.shape[0] // 16 * 16, rgb.shape[1] // 16 * 16
        tiles = lambda a: a[:h, :w].reshape(h // 16, 16, w // 16, 16).swapaxes(1, 2)
        r, g, b = (tiles(rgb[:, :, i]) for i in range(3))
        magenta = ((r > 200) & (g < 70) & (b > 200)).mean(axis=(2, 3)) > 0.2
        light = (r + g + b) / 3
        blank = (light.mean(axis=(2, 3)) > 170) & (light.min(axis=(2, 3)) > 110)
        x0, y0, x1, y1 = region or (0, 0, w, h)
        count = [0, 0]
        for i, grid in enumerate((magenta, blank)):
            for by, bx in zip(*np.nonzero(grid)):
                cx, cy = bx * 16 + 8, by * 16 + 8
                if x0 <= cx < x1 and y0 <= cy < y1 and not any(a[0] <= cx < a[2] and a[1] <= cy < a[3] for a in allowed):
                    count[i] += 1
        return tuple(count)

    def leaks(self, since=0, allowed=(), region=None, blank=False):
        """Quadros com o editor fictício à mostra (ou, com blank e tema escuro, branco liso)."""
        out = []
        for t, data in self.frames:
            if t < since:
                continue
            marked, empty = self.blocks(data, allowed, region)
            if marked or (blank and theme["bg"] == THEMES["escuro"] and empty > 2):
                out.append((round(t - since, 2), marked, empty))
        return out

    def save(self, path, since=0):
        for i, (t, data) in enumerate(f for f in self.frames if f[0] >= since):
            open(f"{path}-{i:03d}.png", "wb").write(b64decode(data))


def ide_frame(page, timeout=15):
    """Frame em que a IDE ficou editável."""
    end = monotonic() + timeout
    while monotonic() < end:
        for frame in page.frames:
            try:
                if frame.locator(IDE).count():
                    return frame
            except Exception:
                pass
        page.wait_for_timeout(50)
    raise AssertionError("a IDE não abriu")


def clean(film, since, name, **area):
    film.stop()
    leaks = film.leaks(since, **area)
    assert len(film.frames) > 1, name + ": nenhum quadro gravado"
    if leaks and os.environ.get("SEIDE_FILM"):
        film.save(os.path.join(os.environ["SEIDE_FILM"], name.replace(" ", "_").replace(",", "")), since)
    assert not leaks, f"{name}: editor original visível nos quadros {leaks[:5]}"


def opening(page, url, name, wait=True, **area):
    lab.reset()
    page.goto(themed())
    film = Film(page)
    start = monotonic()
    page.goto(url, wait_until="commit")
    frame = ide_frame(page) if wait else None
    page.wait_for_timeout(600)
    clean(film, start, name, **area)
    return frame


def janela_normal(page):
    opening(page, lab.url(), "janela normal", blank=True)


def frameset_do_editor(page):
    opening(page, lab.url("frames.php"), "frameset do editor", blank=True)


def carregamento_lento(page):
    opening(page, lab.url(slow=4000), "carregamento lento", blank=True)


def editor_tardio(page):
    # Partes do editor entram 1,5 s depois: as tentativas falham sem tirar o fundo.
    opening(page, lab.url(late=1500), "editor tardio", blank=True)


def montagem_assincrona(page):
    # Ribbon e apresentação montadas 5 s depois do load: a IDE espera, coberta, e abre.
    opening(page, lab.url(mount=5000), "montagem assíncrona", blank=True)


def outro_endereco(page):
    opening(page, OTHER.format("editor_frame.php"), "outro endereço", blank=True)


def frameset_em_outro_endereco(page):
    # Limitação: na primeira vez, sem endereço conhecido, a ribbon do frame vizinho pode aparecer antes
    # de o campo da regra existir. A IDE abre e o caminho fica lembrado: da segunda vez, nada aparece.
    lab.reset()
    page.goto(OTHER.format("frames.php"))
    ide_frame(page)
    page.once("dialog", lambda d: d.accept())
    opening(page, OTHER.format("frames.php"), "frameset em outro endereço, de novo", blank=True)


def iframe_na_aplicacao(page):
    lab.reset()
    page.goto(lab.base + "/app?classname=formeditor")
    box = page.locator("iframe").bounding_box()
    page.goto(themed())
    # Interior do iframe: a borda dele é da aplicação.
    region = (box["x"] + 10, box["y"] + 10, box["x"] + box["width"] - 10, box["y"] + box["height"] - 10)
    # O iframe vazio, antes do documento da regra chegar, é da aplicação: conta só o conteúdo.
    opening(page, lab.base + "/app?classname=formeditor", "iframe na aplicação", region=region)
    assert page.evaluate("()=>document.elementFromPoint(20,20).id") == "menu"  # a aplicação em volta segue visível


def popup_separado(page):
    ctx = page.context
    page.goto(lab.base + "/ribbon")
    with ctx.expect_page() as info:
        page.evaluate("()=>{window.rule=window.open('about:blank','regra','popup,width=800,height=600')}")
    popup = info.value
    popup.evaluate("bg=>document.body.style.background=bg", theme["bg"])
    lab.reset()
    film = Film(popup)
    start = monotonic()
    page.evaluate("u=>{rule.location=u}", OTHER.format("editor_frame.php"))
    ide_frame(popup)
    popup.wait_for_timeout(600)
    clean(film, start, "popup separado")  # o branco do popup antes da navegação é do navegador
    popup.once("dialog", lambda d: d.accept())
    popup.close()


def popup_escrito(page):
    # Popup about:blank montado com document.write pela aplicação.
    ctx = page.context
    page.goto(lab.base + "/ribbon")
    with ctx.expect_page() as info:
        page.evaluate("()=>{window.rule=window.open('','vazia','popup,width=800,height=600')}")
    popup = info.value
    popup.evaluate("bg=>document.body.style.background=bg", theme["bg"])
    lab.reset()
    film = Film(popup)
    start = monotonic()
    page.evaluate("async u=>{const t=await (await fetch(u)).text();rule.document.open();rule.document.write(t);rule.document.close()}",
                  OTHER.format("editor_frame.php"))
    ide_frame(popup)
    popup.wait_for_timeout(600)
    clean(film, start, "popup escrito")  # o branco do popup antes de ser escrito é do navegador
    popup.once("dialog", lambda d: d.accept())
    popup.close()


def nova_guia(page):
    tab = page.context.new_page()
    try:
        opening(tab, OTHER.format("editor_frame.php") + "&guia=1", "nova guia", blank=True)
    finally:
        tab.once("dialog", lambda d: d.accept())
        tab.close()


def recarga_apos_salvar(page):
    frame = opening(page, lab.url(), "abertura antes de salvar")
    film = Film(page)
    start = monotonic()
    frame.locator(".cm-content").press("Control+End")
    page.keyboard.insert_text("\n// salvo")
    page.keyboard.press("Control+s")
    for _ in range(100):
        if lab.saves:
            break
        page.wait_for_timeout(100)
    assert lab.saves == 1
    page.wait_for_load_state()
    frame = ide_frame(page)
    frame.wait_for_function("t=>document.querySelector('#preEditor_tx').value===t", arg=CODE + "\n// salvo")
    page.wait_for_timeout(600)
    clean(film, start, "recarga após salvar", blank=True)


def dialogo_interno(page):
    frame = opening(page, lab.url(dialog="div"), "abertura com diálogo interno")
    film = Film(page)
    start = monotonic()
    frame.locator(".fn-call").nth(0).click()
    inner = frame.locator("#inner")
    inner.wait_for()
    page.wait_for_timeout(400)
    b = inner.bounding_box()
    dialog = (b["x"] - 2, b["y"] - 2, b["x"] + b["width"] + 2, b["y"] + b["height"] + 2)
    opened = monotonic()
    # Com o diálogo aberto: só ele claro, sobre o fundo do tema.
    assert film.leaks(opened, allowed=[dialog], blank=True) == [], film.leaks(opened, allowed=[dialog], blank=True)
    frame.locator("#ok").click()
    ide_frame(page)
    page.wait_for_timeout(600)
    clean(film, start, "diálogo interno", allowed=[dialog])


def dialogo_externo(page):
    frame = opening(page, lab.url(dialog="popup"), "abertura com diálogo externo")
    film = Film(page)
    start = monotonic()
    with page.context.expect_page() as info:
        frame.locator(".fn-call").nth(0).click()
    popup = info.value
    popup.wait_for_load_state()
    page.wait_for_timeout(400)
    try:
        popup.locator("#ok").click()
    except Exception:
        pass
    ide_frame(page)
    page.wait_for_timeout(600)
    # Aviso do navegador de teste sobre a janela nova (depurador), no alto: não é o SESuite.
    clean(film, start, "diálogo externo", blank=True, allowed=[(220, 0, 580, 60)])


def falha_libera_a_pagina(page):
    # Sem botão Salvar a IDE não assume: depois da espera pela montagem, o fundo sai e o original volta.
    lab.reset()
    page.goto(lab.url(nosave=1))
    start = monotonic()
    page.wait_for_function("()=>getComputedStyle(document.documentElement,'::after').content==='none'", timeout=12000)
    assert monotonic() - start < 14, monotonic() - start
    assert page.locator(".seide-cover").count() == 0 and page.locator("#preEditor_tx").is_visible()


def outra_pagina_sem_regra(page):
    # Caminho lembrado, mas sem a regra desta vez: o fundo sai quando a página termina de carregar.
    worker = page.context.service_workers[0]
    worker.evaluate("async()=>{const {autoPaths=[]}=await chrome.storage.local.get('autoPaths');await chrome.storage.local.set({autoPaths:[...autoPaths,'/ribbon']})}")
    page.goto(lab.base + "/ribbon")
    page.wait_for_function("()=>getComputedStyle(document.documentElement,'::after').content==='none'", timeout=3000)
    page.wait_for_timeout(1500)
    assert page.evaluate("()=>getComputedStyle(document.documentElement,'::after').content") == "none"
    assert page.locator("text=Verificar erros").is_visible()
    worker.evaluate("async()=>{const {autoPaths=[]}=await chrome.storage.local.get('autoPaths');await chrome.storage.local.set({autoPaths:autoPaths.filter(p=>p!=='/ribbon')})}")


SCENARIOS = [janela_normal, frameset_do_editor, carregamento_lento, editor_tardio, montagem_assincrona, outro_endereco,
             frameset_em_outro_endereco, iframe_na_aplicacao, popup_separado, popup_escrito, nova_guia,
             recarga_apos_salvar, dialogo_interno, dialogo_externo, falha_libera_a_pagina, outra_pagina_sem_regra]

names = sys.argv[1:]
chosen = [s for s in SCENARIOS if not names or s.__name__ in names]
assert chosen, "nenhum cenário com esse nome"
failures = []


def run(ctx, label):
    for scenario in chosen:
        page = ctx.new_page()
        page.set_viewport_size({"width": 800, "height": 600})
        page.set_default_timeout(10000)
        page.on("dialog", lambda d: d.accept() if d.type == "beforeunload" else None)
        start = monotonic()
        try:
            scenario(page)
            print(f"PASS {scenario.__name__}, tema {label} ({monotonic() - start:.1f} s)", flush=True)
        except Exception as e:
            failures.append(f"{scenario.__name__} ({label})")
            where = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == __file__]
            print("FAIL", scenario.__name__, label, "linhas", where, type(e).__name__, str(e).split("Call log")[0].strip()[:300], flush=True)
        try:
            page.close(run_before_unload=False)
        except Exception:
            pass


with sync_playwright() as p, extension_context(p, authorize=lab.base) as (ctx, worker):
    for label, bg in THEMES.items():
        theme["bg"] = bg
        worker.evaluate("async bg=>{const {settings={}}=await chrome.storage.local.get('settings');await chrome.storage.local.set({settings:{...settings,background:bg}})}", bg)
        run(ctx, label)
if failures:
    sys.exit("Falharam: " + ", ".join(failures))
