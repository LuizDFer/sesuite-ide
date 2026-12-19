"""Ponte nativa com a extensão real (MV3) sobre o editor fictício de native_lab.py.

Uso: python tests/test_native.py [grupo]   (gatilhos | dialogos | ribbon | falhas)
Não comprova funcionamento no SESuite real.
"""
import os
import sys
import traceback
from playwright.sync_api import Error, sync_playwright
from browser_support import extension_context
from native_lab import CODE, Lab

lab = Lab()
passed = 0


def ok(name):
    global passed
    passed += 1
    print("PASS", name, flush=True)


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
    page.locator(".seide-cover").wait_for(state="hidden", timeout=1000)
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
    page.get_by_role("searchbox").fill("verificar")
    page.get_by_role("searchbox").press("Enter")
    page.locator(".error.notice").wait_for(timeout=6000)
    assert "Nenhum erro encontrado." in page.locator(".error").inner_text()
    ok("Verificar erros usa o comando original e mostra a mensagem dele")
    seen = []
    page.once("dialog", lambda d: (seen.append(d.message), d.accept()))
    replace_all(page, "x = ACAOGRUPO('ERRO';'';'')")
    page.locator(".cm-content").press("Control+k")
    page.get_by_role("searchbox").fill("verificar")
    page.get_by_role("searchbox").press("Enter")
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
        page.wait_for_timeout(4200)
        assert page.locator(".seide-cover").count() == 0
        assert editor_frame(page).evaluate("area().value") == code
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


groups = {f.__name__: f for f in (gatilhos, dialogos, ribbon, falhas)}
chosen = [groups[name] for name in sys.argv[1:]] or list(groups.values())
with sync_playwright() as p, extension_context(p, authorize=lab.base) as (ctx, worker):
    page = ctx.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    try:
        for group in chosen:
            group(page)
        assert not errors, errors
    except Exception:
        # Sai na hora: fechar o navegador com diálogo aberto pode travar.
        traceback.print_exc()
        print("erros da página:", errors, "| IDE:", page.locator(".error").all_inner_texts(), flush=True)
        os._exit(1)
print(passed, "verificações da ponte nativa")
