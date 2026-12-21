"""Ponte nativa com a extensão real (MV3) sobre o editor fictício de native_lab.py.

Uso: python tests/test_native.py [grupo]   (gatilhos | dialogos | ribbon | falhas | regressoes) ou o nome de uma regressão
Não comprova funcionamento no SESuite real.
"""
import os
import sys
import traceback
from time import monotonic
from playwright.sync_api import Error, sync_playwright
from browser_support import extension_context
from native_lab import CODE, VALID_CODE, Lab

lab = Lab()
passed = 0


def ok(name):
    global passed
    passed += 1
    print("PASS", name, flush=True)


VEU = "()=>getComputedStyle(document.documentElement,'::after').content"


def editor_frame(page):
    return next(f for f in page.frames if "editor_frame.php" in f.url)


def open_ide(page, pagename="editor_frame.php", code=CODE, **options):
    lab.reset(code)
    page.goto(lab.url(pagename, **options))
    page.locator(".cm-content").wait_for(timeout=9000)
    return editor_frame(page)


def ide_text(page):
    # Texto do CodeMirror sem depender do mundo isolado: regras curtas cabem inteiras na tela.
    return "\n".join("" if t == "\n" else t for t in page.locator(".cm-line").evaluate_all(
        "els=>els.map(e=>{const c=e.cloneNode(true);c.querySelectorAll('.ghost,.parameter-hint,.ghost-label').forEach(x=>x.remove());return c.textContent})"))


def click_call(page, n):
    page.locator(".fn-call").nth(n).click()


def close_popup(popup, button):
    # O botão fecha a própria janela, às vezes antes de o Playwright concluir o clique.
    try:
        popup.locator(button).click()
    except Error:
        if not popup.is_closed():
            raise
    for _ in range(50):
        if popup.is_closed():
            return
        popup.context.pages[0].wait_for_timeout(100)
    raise AssertionError("popup não fechou")


def wait_ide(page, text):
    for _ in range(50):
        if ide_text(page) == text:
            return
        page.wait_for_timeout(100)
    raise AssertionError((ide_text(page), text))


def wait_native(frame, text):
    frame.wait_for_function("t=>area().value===t&&model===t", arg=text, timeout=6000)


def replace_all(page, text):
    page.locator(".cm-content").press("Control+a")
    page.keyboard.insert_text(text)


# Ordem das chamadas na fórmula: ACAOGRUPO, ACAOGRUPO, DIA, HOJE, ACAOGRUPO
def gatilhos(page):
    for trigger in ("input", "keyup", "change", "blur", "poll"):
        for click in ("onclick", "href", "delegated"):
            frame = open_ide(page, trigger=trigger, click=click, dialog="inner")
            assert page.locator(".fn-call").count() == 5
            page.locator(".cm-content").press("Control+End")
            page.keyboard.insert_text("\n\nx = ACAOGRUPO('fdNovo';'Limpar';'')")
            click_call(page, 1)
            frame.locator("#inner #value").wait_for(timeout=6000)
            assert frame.evaluate("opened") == [1]
            assert frame.locator("#value").input_value() == "ACAOGRUPO('fdCadastro';'Ocultar';'')"
            assert frame.evaluate("model").endswith("ACAOGRUPO('fdNovo';'Limpar';'')")
            frame.locator("#no").click()
            page.locator(".cm-content").wait_for()
            ok(f"evento {trigger}, clique {click}: representação confirmada e segunda ocorrência aberta")


def dialogos(page):
    for pagename in ("editor_frame.php", "frames.php"):
        frame = open_ide(page, pagename)
        for n in range(5):
            with page.expect_popup() as info:
                click_call(page, n)
            popup = info.value
            popup.locator("#ok").wait_for()
            assert frame.evaluate("opened.at(-1)") == n, n
            close_popup(popup, "#no")
            page.wait_for_function("()=>document.querySelector('.seide-cover')")
            page.wait_for_timeout(700)
        wait_ide(page, CODE)
        ok(pagename + ": as cinco chamadas, com repetidas e aninhadas, abrem a própria ocorrência")

        # Alteração na terceira ACAOGRUPO, idêntica à segunda, e seleção + Enter.
        page.locator(".fn-call").nth(4).evaluate("""el=>{const r=document.createRange();r.selectNodeContents(el);const s=el.getRootNode().getSelection?.()||getSelection();s.removeAllRanges();s.addRange(r);}""")
        page.wait_for_timeout(100)
        with page.expect_popup() as info:
            page.keyboard.press("Enter")
        popup = info.value
        popup.locator("#value").fill("ACAOGRUPO('fdCadastro';'Exibir,Habilitar';'')")
        close_popup(popup, "#ok")
        lines = CODE.split("\n")
        lines[5] = "x = ACAOGRUPO('fdCadastro';'Exibir,Habilitar';'')"
        changed = "\n".join(lines)
        wait_native(frame, changed)
        wait_ide(page, changed)
        page.wait_for_timeout(700)
        ok(pagename + ": seleção + Enter altera só a ocorrência escolhida e volta ao CodeMirror")
        page.locator(".cm-content").press("Control+z")
        wait_native(frame, CODE)
        ok(pagename + ": desfazer a mudança do popup também chega ao SESuite")

    # Função movida e linha em branco antes de clicar
    frame = open_ide(page, dialog="inner")
    page.locator(".cm-line").nth(2).click(position={"x": 12, "y": 5})
    page.keyboard.press("Alt+ArrowUp")
    page.keyboard.press("Control+Enter")
    click_call(page, 0)
    frame.locator("#value").wait_for(timeout=6000)
    assert frame.locator("#value").input_value() == "ACAOGRUPO('fdCadastro';'Ocultar';'')"
    fundo_e_dialogo(page, frame.locator("#value"))
    frame.locator("#value").fill("ACAOGRUPO('fdMovido';'Exibir';'')")
    frame.locator("#ok").click()
    page.locator(".cm-content").wait_for()
    page.wait_for_timeout(500)
    text = ide_text(page)
    assert text.index("fdMovido") < text.index("fdValidacao") and frame.evaluate("model") == text, text
    ok("função movida antes do clique; diálogo interno aparece na frente e a IDE volta depois")


def ribbon(page):
    prompts = []
    page.on("dialog", lambda d: (prompts.append(d.type), d.accept()) if d.type == "beforeunload" else None)
    for pagename in ("editor_frame.php", "frames.php"):
        frame = open_ide(page, pagename)
        prompts.clear()  # Sair do teste anterior com rascunho avisa, e deve avisar.
        page.locator(".cm-content").press("Control+End")
        page.keyboard.insert_text("\n// linha nova")
        page.keyboard.press("Control+s")
        for _ in range(80):
            if lab.saves:
                break
            page.wait_for_timeout(100)
        page.wait_for_load_state()
        page.wait_for_timeout(300)
        assert not prompts, prompts
        assert lab.saves == 1 and lab.stored == CODE + "\n// linha nova", lab.stored
        page.locator(".cm-content").wait_for(timeout=9000)
        wait_ide(page, lab.stored)
        ok(pagename + ": Ctrl+S usa o botão Salvar original, e a IDE reabre após a recarga")

    frame = open_ide(page)
    page.locator(".cm-content").press("Control+k")
    page.get_by_role("combobox", name="Comando").fill("verificar")
    page.get_by_role("combobox", name="Comando").press("Enter")
    page.locator(".error.notice").wait_for(timeout=6000)
    assert "Nenhum erro encontrado." in page.locator(".error").inner_text()
    ok("Verificar erros usa o comando original e mostra a mensagem dele")
    seen = []
    page.once("dialog", lambda d: (seen.append(d.message), d.accept()))
    replace_all(page, "x = ACAOGRUPO('ERRO';'';'')")
    page.locator(".cm-content").press("Control+k")
    page.get_by_role("combobox", name="Comando").fill("verificar")
    page.get_by_role("combobox", name="Comando").press("Enter")
    page.wait_for_timeout(1500)
    assert seen == ["PARÂMETRO INVÁLIDO: 'ERRO' Linha - 1"], seen
    assert page.locator(".cm-content").is_visible() and lab.saves == 0
    ok("recusa do compilador original chega ao usuário e nada é salvo")

    frame = open_ide(page)
    frame.evaluate("insertFunction()")
    page.wait_for_function("()=>document.querySelector('.seide').shadowRoot.textContent.includes('h = HOJE')", timeout=4000)
    wait_ide(page, CODE + "\nh = HOJE()")
    ok("mudança feita pelo SESuite aparece no CodeMirror sem ação do usuário")

    lab.requests.clear()
    page.locator(".cm-content").press("Control+End")
    page.keyboard.type("\ny = 12345678901234567890", delay=15)
    frame.wait_for_function("()=>model.endsWith('y = 12345678901234567890')", timeout=4000)
    page.wait_for_timeout(600)
    assert not lab.requests, lab.requests
    ok("digitação sincronizada sem nenhuma requisição")


def falhas(page):
    def preserved(name, code=CODE, **options):
        lab.reset(code)
        page.goto(lab.url(**options))
        # A desistência espera uma possível montagem assíncrona (8 s com a página carregada); nunca prende a página.
        editor_frame(page).wait_for_function(VEU + "==='none'", timeout=14000)
        assert page.locator(".seide-cover").count() == 0
        assert editor_frame(page).evaluate("area().value") == code
        assert editor_frame(page).evaluate(VEU) == "none", "fundo da abertura ficou sobre o original"
        ok(name)
    preserved("sem botão Salvar identificado: editor original mantido", nosave=1)

    open_ide(page, code="")
    page.locator(".cm-content").click()
    page.keyboard.insert_text("x = ACAOGRUPO('fdA';'Exibir';'')")
    with page.expect_popup() as info:
        click_call(page, 0)
    close_popup(info.value, "#no")
    ok("regra nova, vazia: abre, sincroniza e encontra a representação depois")

    frame = open_ide(page, trigger="broken")
    page.locator(".cm-content").press("Control+End")
    page.keyboard.insert_text("\nx = DIA(h)")
    seen = []
    page.once("dialog", lambda d: (seen.append(d.message), d.accept()))
    click_call(page, 0)
    page.wait_for_function("()=>!document.querySelector('.seide-cover')", timeout=8000)
    assert seen and "não confirmou" in seen[0]
    assert frame.evaluate("opened") == [] and frame.evaluate("area().value") == CODE + "\nx = DIA(h)"
    ok("representação não confirmada: nenhum clique, código preservado e interface original devolvida")

    frame = open_ide(page, click="plain")
    click_call(page, 0)
    page.locator(".error:not([hidden])").wait_for(timeout=6000)
    assert "não foi identificada" in page.locator(".error").inner_text() and frame.evaluate("opened") == []
    ok("sem elemento dedicado à função: nenhum clique ambíguo")

    frame = open_ide(page, click="line", dialog="inner")
    click_call(page, 2)
    page.locator(".error:not([hidden])").wait_for(timeout=6000)
    assert frame.evaluate("opened") == []
    ok("um elemento para duas chamadas aninhadas: nenhum clique ambíguo")

    frame = open_ide(page, dialog="none")
    click_call(page, 0)
    page.locator(".error:not([hidden])").wait_for(timeout=8000)
    assert "não abriu" in page.locator(".error").inner_text()
    page.locator(".cm-content").press("Control+End")
    page.keyboard.insert_text(" ")
    ok("diálogo que não abre libera a edição e informa")


# Regressões: uma falha auditada por função, cada uma em página própria e independente das outras.
MINE = "\n// meu texto"
QUESTION = ".question:not([hidden])"
RULE = {"oidrevisionform": "rev1", "oidstructform": "item1", "idfield": 3}  # identidade completa da regra


def wait_editable(page):
    page.locator(".cm-content[contenteditable=true]").wait_for()


def append(page, text=MINE):
    wait_editable(page)
    page.locator(".cm-content").press("Control+End")
    page.keyboard.insert_text(text)


def press_save(page):
    page.locator(".cm-content").focus()
    page.keyboard.press("Control+s")  # locator.press esperaria a navegação terminar.


def warning(page, text, timeout=6000):
    page.locator(".error:not([hidden])", has_text=text).wait_for(timeout=timeout)


def asks_before_leaving(page):
    seen = []
    page.on("dialog", lambda d: (seen.append(d.type), d.accept()))
    page.goto("about:blank")
    return "beforeunload" in seen


def espaco_em_literal_nao_confirma(page):
    frame = open_ide(page, trigger="broken")
    replace_all(page, CODE.replace("'texto com ACAO", "'textocom ACAO"))
    click_call(page, 0)
    page.wait_for_function("()=>!document.querySelector('.seide-cover')", timeout=8000)
    assert frame.evaluate("opened") == []


def regra_vazia_desatualizada_nao_salva(page):
    open_ide(page, trigger="broken")
    replace_all(page, "")
    press_save(page)
    page.wait_for_timeout(2500)
    assert lab.saves == 0 and lab.stored == CODE


def divergencia_guarda_as_duas_versoes(page):
    for keep, label in ((True, "Manter o meu texto"), (False, "Usar o texto do SESuite")):
        frame = open_ide(page, trigger="poll", idfield=int(keep))
        append(page)
        frame.evaluate("area().value='// do SESuite'")
        page.locator(QUESTION).wait_for()
        append(page, " e mais")
        page.wait_for_timeout(1200)
        mine = CODE + MINE + " e mais"
        assert ide_text(page) == mine and frame.evaluate("area().value") == "// do SESuite"
        press_save(page)
        page.wait_for_timeout(300)
        assert frame.evaluate("commands") == 0
        page.get_by_role("button", name=label).click()
        chosen, other = (mine, "// do SESuite") if keep else ("// do SESuite", mine)
        wait_ide(page, chosen)
        wait_native(frame, chosen)
        page.locator(".cm-content").press("Control+z")
        wait_ide(page, other)
        page.once("dialog", lambda d: d.accept())


def dialogo_com_estrago_parcial(page):
    frame = open_ide(page, dialog="partial")
    append(page)
    click_call(page, 0)
    frame.locator("#ok").click()
    page.locator(QUESTION).wait_for(timeout=8000)
    page.wait_for_timeout(1200)
    assert ide_text(page) == CODE + MINE
    assert frame.evaluate("area().value").startswith("// estrago parcial")


def textarea_substituido(page):
    frame = open_ide(page, trigger="poll")
    frame.evaluate("()=>{const a=area(),b=a.cloneNode();b.value=a.value;a.replaceWith(b);}")
    append(page)
    wait_native(frame, CODE + MINE)
    assert page.locator(".error:not([hidden])").count() == 0


def recarga_isolada_devolve_o_rascunho(page):
    frame = open_ide(page, "frames.php", **RULE)
    append(page)
    page.on("dialog", lambda d: d.accept())
    frame.evaluate("setTimeout(()=>location.reload(),0)")
    page.locator(QUESTION).wait_for(timeout=12000)
    wait_ide(page, CODE)
    page.get_by_role("button", name="Recuperar o meu texto").click()
    wait_ide(page, CODE + MINE)
    wait_native(editor_frame(page), CODE + MINE)


def salvar_recusado(page):
    open_ide(page, save="refuse")
    append(page)
    page.once("dialog", lambda d: d.accept())
    press_save(page)
    warning(page, "recusou")
    assert lab.saves == 0 and asks_before_leaving(page)


def salvar_cancelado(page):
    frame = open_ide(page, save="confirm")
    append(page)
    page.once("dialog", lambda d: d.dismiss())
    press_save(page)
    warning(page, "cancelado")
    assert lab.saves == 0 and frame.evaluate("commands") == 1 and asks_before_leaving(page)


def salvar_sem_resposta(page):
    frame = open_ide(page, save="silent")
    append(page)
    press_save(page)
    warning(page, "ainda não respondeu", 12000)
    assert frame.evaluate("commands") == 1 and asks_before_leaving(page)


def salvar_demorado(page):
    open_ide(page, save="slow", **RULE)
    append(page)
    press_save(page)
    warning(page, "recarregou a regra com o texto enviado", 12000)
    assert lab.saves == 1 and lab.stored == CODE + MINE


def salvar_recarrega_sem_o_texto(page):
    open_ide(page, save="lose", **RULE)
    append(page)
    press_save(page)
    page.locator(QUESTION).wait_for(timeout=12000)
    page.get_by_role("button", name="Recuperar o meu texto").click()
    wait_ide(page, CODE + MINE)
    assert lab.saves == 1


def uma_acao_por_clique(page):
    for click in ("both", "dblclick"):
        frame = open_ide(page, click=click, dialog="inner")
        click_call(page, 1)
        frame.locator("#no").first.wait_for()
        page.wait_for_timeout(400)
        assert frame.evaluate("opened") == [1], (click, frame.evaluate("opened"))
        frame.locator("#no").click()
        page.locator(".cm-content").wait_for()


def selecao_multipla_nao_abre(page):
    frame = open_ide(page, dialog="inner")
    page.locator(".cm-line").nth(1).click(position={"x": 2, "y": 5})
    page.keyboard.press("Home")
    for _ in range(4):
        page.keyboard.press("ArrowRight")
    page.keyboard.press("Shift+ArrowDown")
    page.keyboard.press("Shift+End")
    page.keyboard.press("Enter")
    page.wait_for_timeout(700)
    assert frame.evaluate("opened") == []
    assert ide_text(page).split("\n")[1:3] == ["x = ", ""], ide_text(page)


def resposta_depois_de_fechar(page):
    for delay in (400, 1500):
        frame = open_ide(page, delay=delay, idfield=delay)
        with page.expect_popup() as info:
            click_call(page, 4)
        info.value.locator("#value").fill("ACAOGRUPO('fdDepois';'Exibir';'')")
        close_popup(info.value, "#ok")
        page.wait_for_timeout(delay + 900)
        lines = CODE.split("\n")
        lines[5] = "x = ACAOGRUPO('fdDepois';'Exibir';'')"
        wait_ide(page, "\n".join(lines))
        assert page.locator(QUESTION).count() == 0
        wait_editable(page)
        page.keyboard.press("Control+End")  # Sem clicar: o foco voltou ao CodeMirror.
        page.keyboard.insert_text(" ")
        wait_ide(page, "\n".join(lines) + " ")
        page.once("dialog", lambda d: d.accept())


def popup_fechado_pelo_x(page):
    open_ide(page)
    with page.expect_popup() as info:
        click_call(page, 2)
    info.value.close()
    append(page)
    wait_ide(page, CODE + MINE)


def popup_bloqueado(page):
    frame = open_ide(page)
    frame.evaluate("window.open=originals.open=()=>null")
    click_call(page, 0)
    warning(page, "bloqueou")
    assert frame.evaluate("opened") == [0] and frame.evaluate("intact()")


def aviso_flutuante_nao_e_dialogo(page):
    frame = open_ide(page, dialog="toast")
    with page.expect_popup() as info:
        click_call(page, 0)
    page.wait_for_timeout(500)
    assert frame.locator("#toast").count() == 1 and page.locator(".seide-cover").is_visible()
    close_popup(info.value, "#no")
    append(page)
    wait_ide(page, CODE + MINE)


def dialogo_em_iframe_e_reutilizado(page):
    for dialog in ("iframe", "reuse"):
        frame = open_ide(page, dialog=dialog)
        box = frame.frame_locator("#innerFrame") if dialog == "iframe" else frame
        for n, button in ((1, "#no"), (4, "#ok")):
            click_call(page, n)
            box.locator("#value").wait_for()
            fundo_e_dialogo(page, box.locator("#value"))
            if button == "#ok":
                box.locator("#value").fill("ACAOGRUPO('fdNovo';'Exibir';'')")
            box.locator(button).click()
            page.locator(".cm-content").wait_for()
            page.wait_for_timeout(800)
        lines = CODE.split("\n")
        lines[5] = "x = ACAOGRUPO('fdNovo';'Exibir';'')"
        wait_ide(page, "\n".join(lines))
        assert frame.evaluate("opened") == [1, 4]


def globais_restauradas_apos_erro(page):
    frame = open_ide(page, dialog="throw")
    click_call(page, 0)
    warning(page, "não abriu", 12000)
    assert frame.evaluate("intact()") and frame.evaluate("opened") == [0]
    errors.clear()  # Exceção proposital do editor fictício.


def editor_tardio(page):
    open_ide(page, late=1800)
    wait_ide(page, CODE)


def iframe_inacessivel(page):
    frame = open_ide(page, foreign=1)
    with page.expect_popup() as info:
        click_call(page, 1)
    close_popup(info.value, "#no")
    assert frame.evaluate("opened") == [1]


COVERED = """()=>{const out=[];for(let i=0;i<9;i++)for(let j=0;j<9;j++){
  const x=Math.round(1+(innerWidth-3)*i/8),y=Math.round(1+(innerHeight-3)*j/8),el=document.elementFromPoint(x,y);
  if(!el?.closest('.seide-cover'))out.push([x,y,el?.tagName]);}return out;}"""


def cobertura_da_ribbon(page):
    size = page.viewport_size
    for pagename in ("editor_frame.php", "frames.php"):
        frame = open_ide(page, pagename)
        # A cobertura isola estilos da página sem perder o tema da IDE.
        assert page.locator(".seide header button").first.evaluate("e=>getComputedStyle(e).color") == "rgb(248, 248, 242)"
        # Camadas e estilos agressivos da aplicação.
        page.evaluate("""()=>{const s=document.createElement('style');s.textContent='div,section,main{display:inline!important;position:static!important;opacity:.2;transform:scale(.5);max-height:50px;margin:30px}';document.documentElement.append(s);
          if(document.body.tagName==='BODY'){const d=document.createElement('p');d.style.cssText='position:fixed;inset:0;z-index:2147483647;background:red';document.body.append(d);}}""")
        for width, height in ((1280, 720), (640, 400), (1600, 900)):
            page.set_viewport_size({"width": width, "height": height})
            page.wait_for_timeout(150)
            assert page.evaluate(COVERED) == [], (pagename, width, page.evaluate(COVERED))
        page.evaluate("document.documentElement.style.zoom='1.5'")
        assert page.evaluate(COVERED) == [], pagename + " com zoom"
        frame.evaluate("insertFunction()")  # O original continua vivo por baixo.
        wait_ide(page, CODE + "\nh = HOJE()")
    page.set_viewport_size(size)


def janela_independente_e_aplicacao_em_volta(page):
    lab.reset()
    page.goto(lab.base + "/ribbon")
    with page.expect_popup() as info:
        page.evaluate("u=>{window.open(u,'_blank','width=700,height=500')}", lab.url("frames.php"))
    rule = info.value
    rule.locator(".cm-content").wait_for(timeout=9000)
    assert rule.evaluate(COVERED) == []
    rule.close()
    page.goto(lab.base + "/app?classname=formeditor")
    inner = page.frame_locator("iframe")
    inner.locator(".cm-content").wait_for(timeout=9000)
    assert page.evaluate("()=>document.elementFromPoint(20,20).id") == "menu"
    assert next(f for f in page.frames if "frames.php" in f.url).evaluate(COVERED) == []


def regra_extensa_operacoes_seguidas(page):
    code = "\n".join(f"x = ACAOGRUPO('fd{i % 7}';'Exibir';'')" for i in range(600)) + "\n" + VALID_CODE
    frame = open_ide(page, code=code, **RULE)
    expected = code.split("\n")
    for n in (3, 0, 5):
        with page.expect_popup() as info:
            click_call(page, n)
        info.value.locator("#value").fill(f"ACAOGRUPO('fd{n}';'Ocultar';'')")
        close_popup(info.value, "#ok")
        expected[n] = f"x = ACAOGRUPO('fd{n}';'Ocultar';'')"
        frame.wait_for_function("t=>model===t", arg="\n".join(expected), timeout=6000)
        wait_editable(page)
    append(page)
    press_save(page)
    warning(page, "recarregou a regra com o texto enviado", 12000)
    wanted = "\n".join(expected) + MINE
    different = [(i, a, b) for i, (a, b) in enumerate(zip(lab.stored.split("\n"), wanted.split("\n"))) if a != b]
    assert lab.saves == 1 and lab.stored == wanted, (lab.saves, different[:5])


def rascunho_so_volta_na_mesma_regra(page):
    page.on("dialog", lambda d: d.accept())
    for pagename, extra in (("editor_frame.php", {}), ("frames.php", {"bare": 1})):
        rule = {**RULE, **extra}
        open_ide(page, pagename, **rule)
        append(page)
        others = [{"idfield": 4}, {"oidstructform": "item2"}, {"oidrevisionform": "rev2"}]
        for other in others:
            open_ide(page, pagename, **{**rule, **other})
            page.wait_for_timeout(300)
            assert page.locator(QUESTION).count() == 0, (pagename, other)
        open_ide(page, pagename, **rule)
        page.locator(QUESTION).wait_for()
        page.get_by_role("button", name="Descartar").click()
        open_ide(page, pagename, **rule)
        page.wait_for_timeout(300)
        assert page.locator(QUESTION).count() == 0
    # Sem identidade completa não há oferta.
    for _ in range(2):
        open_ide(page, oidrevisionform="rev1", idfield=3)
        page.wait_for_timeout(300)
        assert page.locator(QUESTION).count() == 0
        append(page)


def rascunho_vazio_e_recuperavel(page):
    open_ide(page, save="lose", **RULE)
    replace_all(page, "")
    press_save(page)
    page.locator(QUESTION).wait_for(timeout=12000)
    wait_ide(page, CODE)
    page.get_by_role("button", name="Recuperar o meu texto").click()
    wait_ide(page, "")


def espacos_alterados_ao_gravar_nao_confirmam(page):
    open_ide(page, save="respace", **RULE)
    append(page)
    press_save(page)
    page.locator(QUESTION, has_text="espaços").wait_for(timeout=12000)
    wait_ide(page, (CODE + MINE).replace(" = ", "="))
    assert page.locator(".error:not([hidden])").count() == 0
    page.get_by_role("button", name="Recuperar o meu texto").click()
    wait_ide(page, CODE + MINE)


def nbsp_em_literal(page):
    code = CODE + "\nt = 'A\u00a0B'"
    for options, text in (({}, code), ({"spaces": "nbsp"}, CODE)):
        frame = open_ide(page, code=text, dialog="none", **options)
        click_call(page, 1)
        warning(page, "não abriu")
        assert frame.evaluate("opened") == [1]
    lab.reset(code)
    page.goto(lab.url(spaces="plain"))  # A tela perde o NBSP: não prova a fórmula.
    page.wait_for_timeout(4200)
    assert page.locator(".seide-cover").count() == 0


def digitar_e_desfazer_nao_fecha_a_ide(page):
    frame = open_ide(page, trigger="poll", period=3500, dialog="inner")
    append(page, "z")
    page.wait_for_timeout(400)
    page.keyboard.press("Control+z")
    click_call(page, 1)
    frame.locator("#no").click()
    assert frame.evaluate("[opened,renders]") == [[1], 1]


def insercao_multilinha_preserva_quebras(page):
    code = "\n".join(f"x{i} = {i}" for i in range(600))
    frame = open_ide(page, code=code)
    append(page, "\nabc\ndef")
    wait_native(frame, code + "\nabc\ndef")


FUNDO = """([x,y,bg])=>{const c=document.querySelector('.seide-cover'),at=(x,y)=>document.elementFromPoint(x,y);
  return !!c&&c.matches(':popover-open')&&getComputedStyle(c.firstElementChild).visibility==='hidden'&&getComputedStyle(c).backgroundColor===bg&&
    !at(x,y)?.closest('.seide-cover')&&!!at(innerWidth-4,innerHeight-4)?.closest('.seide-cover')}"""


def fundo_e_dialogo(page, control):
    # Diálogo interno aberto: só o fundo do tema e o diálogo original, clicável pelo recorte.
    b = control.bounding_box()
    page.wait_for_function(FUNDO, arg=[b["x"] + b["width"] / 2, b["y"] + b["height"] / 2, "rgb(40, 42, 54)"], timeout=3000)
    assert page.locator(".cm-content[contenteditable=true]").count() == 0


NOVO = "ACAOGRUPO('fdNovo';'Exibir';'')"
LINES = CODE.split("\n")


def com_novo():
    lines = LINES[:]
    lines[2] = "x = " + NOVO
    return "\n".join(lines)


def ide_de_volta(page, text):
    page.locator(".seide-cover").wait_for(state="visible", timeout=6000)
    page.wait_for_function("()=>getComputedStyle(document.querySelector('.seide-cover').firstElementChild).visibility==='visible'", timeout=6000)
    wait_editable(page)
    wait_ide(page, text)


def painel_ao_lado_do_popup_nao_trava(page):
    # Painel com botão que surge com o clique e fica: ao fechar o popup, a IDE volta sozinha.
    frame = open_ide(page, dialog="sticky")
    with page.expect_popup() as info:
        click_call(page, 1)
    info.value.locator("#value").fill(NOVO)
    close_popup(info.value, "#ok")
    ide_de_volta(page, com_novo())
    assert frame.locator("#panel").is_visible() and frame.evaluate("opened") == [1]


def popup_aberto_por_muito_tempo(page):
    frame = open_ide(page, dialog="popup")
    with page.expect_popup() as info:
        click_call(page, 1)
    page.wait_for_timeout(8000)  # diálogo legítimo: a IDE espera, travada, sem prazo
    assert page.locator(".cm-content[contenteditable=true]").count() == 0 and frame.evaluate("opened") == [1]
    info.value.locator("#value").fill(NOVO)
    close_popup(info.value, "#ok")
    ide_de_volta(page, com_novo())
    assert frame.evaluate("opened") == [1]


def dialogo_interno_aberto_por_muito_tempo(page):
    frame = open_ide(page, dialog="inner")
    click_call(page, 1)
    frame.locator("#inner #value").wait_for(timeout=6000)
    page.wait_for_timeout(8000)
    fundo_e_dialogo(page, frame.locator("#inner #value"))
    frame.locator("#inner #value").fill(NOVO)
    frame.locator("#ok").click()
    ide_de_volta(page, com_novo())
    assert frame.evaluate("opened") == [1]


def confirmacao_depois_do_popup_e_esperada(page):
    frame = open_ide(page, dialog="chain")
    with page.expect_popup() as info:
        click_call(page, 1)
    info.value.locator("#value").fill(NOVO)
    close_popup(info.value, "#ok")
    frame.locator("#confirmar").wait_for()
    page.wait_for_timeout(3000)
    fundo_e_dialogo(page, frame.locator("#sim"))
    frame.locator("#sim").click()
    ide_de_volta(page, com_novo())


def painel_sem_popup_aguarda_e_fundo_retoma(page):
    # Sem popup, um painel com botões não se distingue de um diálogo interno: a IDE espera.
    # Clicar no fundo do tema (onde antes ficava o campo original) é a forma de voltar.
    frame = open_ide(page, dialog="panel")
    click_call(page, 1)
    frame.locator("#panel").wait_for()
    page.wait_for_timeout(3000)
    fundo_e_dialogo(page, frame.locator("#hidePanel"))
    size = page.viewport_size
    page.mouse.click(size["width"] - 4, size["height"] - 4)
    ide_de_volta(page, CODE)
    assert frame.evaluate("opened") == [1]


def ctrl_k_rapido_em_pagina_pesada(page):
    # 32 mil elementos na página: cada tecla na linha de comandos custa o mesmo que numa página
    # leve medida na mesma execução (limite relativo, para não depender da velocidade da máquina).
    # Mede o processamento da tecla, não a duração total, que inclui espera por GC e outras tarefas.
    def pior_tecla(heavy):
        lab.reset()
        page.goto(lab.url(heavy=heavy))
        page.locator(".cm-content").wait_for(timeout=15000)
        assert page.locator("#pesado *").count() == 4 * heavy
        page.evaluate("""()=>{window.__teclas=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(['keydown','keypress','input'].includes(e.name))__teclas.push(e.processingEnd-e.processingStart)}).observe({type:'event',durationThreshold:16})}""")
        page.locator(".cm-content").click()
        page.keyboard.press("Control+k")
        for ch in "verificar":
            page.keyboard.press(ch)
            page.wait_for_timeout(100)
        page.wait_for_timeout(500)
        assert page.locator(".options [aria-selected=true]", has_text="verificar erros").count() == 1
        assert page.locator(".options [aria-selected=true][aria-disabled=false]").count() == 1
        page.keyboard.press("Escape")
        return max(page.evaluate("__teclas") or [0])
    leve, pesada = pior_tecla(0), pior_tecla(8000)
    assert pesada < max(50, 4 * leve), f"tecla mais lenta: {pesada:.0f} ms na página pesada, {leve:.0f} ms na leve"


def fundo_durante_a_abertura(page):
    # Carregamento lento: até a IDE assumir só aparece o fundo do tema, sem o editor original.
    lab.reset(CODE)
    page.goto(lab.url(slow=2500), wait_until="domcontentloaded")
    frame = editor_frame(page)
    frame.wait_for_function("()=>{const s=getComputedStyle(document.documentElement,'::after');return s.content!=='none'&&s.backgroundColor==='rgb(40, 42, 54)'&&s.position==='fixed'&&s.pointerEvents==='none'}", timeout=2000)
    assert page.locator(".seide-cover").count() == 0
    page.locator(".cm-content").wait_for(timeout=12000)
    frame.wait_for_function(VEU + "==='none'", timeout=2000)
    wait_editable(page)


REGRESSIONS = [espaco_em_literal_nao_confirma, regra_vazia_desatualizada_nao_salva, divergencia_guarda_as_duas_versoes,
    dialogo_com_estrago_parcial, textarea_substituido, recarga_isolada_devolve_o_rascunho, salvar_recusado, salvar_cancelado,
    salvar_sem_resposta, salvar_demorado, salvar_recarrega_sem_o_texto, uma_acao_por_clique, selecao_multipla_nao_abre,
    resposta_depois_de_fechar, popup_fechado_pelo_x, popup_bloqueado, aviso_flutuante_nao_e_dialogo,
    dialogo_em_iframe_e_reutilizado, globais_restauradas_apos_erro, editor_tardio, iframe_inacessivel, cobertura_da_ribbon,
    janela_independente_e_aplicacao_em_volta, digitar_e_desfazer_nao_fecha_a_ide, insercao_multilinha_preserva_quebras,
    rascunho_so_volta_na_mesma_regra, rascunho_vazio_e_recuperavel, espacos_alterados_ao_gravar_nao_confirmam, nbsp_em_literal, regra_extensa_operacoes_seguidas,
    painel_ao_lado_do_popup_nao_trava, popup_aberto_por_muito_tempo, dialogo_interno_aberto_por_muito_tempo,
    confirmacao_depois_do_popup_e_esperada, painel_sem_popup_aguarda_e_fundo_retoma, ctrl_k_rapido_em_pagina_pesada,
    fundo_durante_a_abertura]

groups = {f.__name__: f for f in (gatilhos, dialogos, ribbon, falhas)}
names = sys.argv[1:] or [*groups, "regressoes"]
chosen = [groups[n] for n in names if n in groups]
isolated = [f for f in REGRESSIONS if "regressoes" in names or f.__name__ in names]
assert chosen or isolated, "nenhum teste com esse nome"
failures = []
errors = []
with sync_playwright() as p, extension_context(p, authorize=lab.base) as (ctx, worker):
    def new_page():
        page = ctx.new_page()
        page.set_default_timeout(8000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        return page
    if chosen:
        page = new_page()
        try:
            for group in chosen:
                group(page)
            assert not errors, errors
        except Exception:
            # Sai na hora: fechar o navegador com diálogo aberto pode travar.
            traceback.print_exc()
            print("erros da página:", errors, "| IDE:", page.locator(".error").all_inner_texts(), flush=True)
            os._exit(1)
        page.close()
    for test in isolated:
        page, start = new_page(), monotonic()
        errors.clear()
        try:
            test(page)
            assert not errors, errors
            ok(f"{test.__name__} ({monotonic() - start:.1f} s)")
        except Exception as e:
            failures.append(test.__name__)
            where = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == __file__]
            print("FAIL", test.__name__, "linhas", where, type(e).__name__, str(e).split("Call log")[0].strip()[:300], errors, flush=True)
        page.close()
print(passed, "verificações da ponte nativa")
if failures:
    sys.exit("Falharam: " + ", ".join(failures))
