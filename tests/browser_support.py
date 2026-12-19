"""Abre o navegador com a extensão em um perfil temporário, com o domínio local já autorizado."""
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
# No Windows usa o Edge instalado; em CI, o Chromium do Playwright.
CHANNEL = os.environ.get("SEIDE_CHANNEL", "msedge" if sys.platform == "win32" else "chromium")


@contextmanager
def extension_context(playwright, authorize=None):
    with TemporaryDirectory(ignore_cleanup_errors=True) as temp:
        extension = Path(temp) / "extension"
        shutil.copytree(ROOT / "extension", extension)
        if authorize:
            manifest = extension / "manifest.json"
            data = json.loads(manifest.read_text(encoding="utf-8"))
            data["host_permissions"] = ["http://127.0.0.1/*"]
            manifest.write_text(json.dumps(data), encoding="utf-8")
        ctx = playwright.chromium.launch_persistent_context(
            str(Path(temp) / "profile"), channel=CHANNEL, headless=True,
            # Bloqueio de popups ativo: o clique precisa herdar o gesto real do usuário.
            ignore_default_args=["--disable-popup-blocking"],
            args=["--no-sandbox", f"--disable-extensions-except={extension}", f"--load-extension={extension}"])
        try:
            worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
            # A partida do service worker pode terminar depois que a página já abriu.
            for _ in range(100):
                if worker.evaluate("()=>!!globalThis.chrome?.action?.onClicked.hasListeners()"):
                    break
                ctx.pages[0].wait_for_timeout(100)
            ctx.pages[0].wait_for_timeout(300)
            if authorize:
                options = ctx.new_page()
                options.goto("chrome-extension://" + worker.url.split("/")[2] + "/options.html")
                options.locator("#autoOrigin").fill(authorize)
                options.locator("#autoEnable").click()
                options.locator("#autoStatus", has_text="Ativa para ").wait_for()
            yield ctx, worker
        finally:
            ctx.close()
