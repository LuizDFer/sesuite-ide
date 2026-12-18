"""Actual unpacked MV3 extension and a synthetic legacy rule editor, no corporate data."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import json

ROOT = Path(__file__).resolve().parents[1]
CODE = "ativ = ATIVIDADE('Identificador')\nRETORNO VERDADEIRO"
PREFIX = "/se/generic/gn_editor/2.0/"
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path=urlsplit(self.path).path
        html = '<meta charset="utf-8"><textarea id="txRegra" style="width:90%;height:240px">'+CODE+'</textarea>'
        if path==PREFIX+"real-name.php":
            html = '<meta charset="utf-8"><textarea id="preEditor_tx" style="width:90%;height:240px">'+CODE+'</textarea><textarea id="txformula" hidden></textarea><textarea id="other">untouched</textarea>'
        if path==PREFIX+"frames.php":
            html = '<iframe src="/text.php" style="width:90%;height:350px"></iframe>'
        if path=="/ambiguous":
            html += '<textarea id="another"></textarea>'
        if path=="/favicon.ico":
            self.send_response(204);self.end_headers();return
        self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(html.encode())
    def log_message(self,*args):pass

server = ThreadingHTTPServer(("127.0.0.1",0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_port}"
try:
    with TemporaryDirectory() as profile, sync_playwright() as p:
        extension=str(ROOT/"extension")
        ctx=p.chromium.launch_persistent_context(profile,channel="chromium",headless=True,args=["--no-sandbox",f"--disable-extensions-except={extension}",f"--load-extension={extension}"])
        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ident=worker.url.split("/")[2]
        page=ctx.pages[0]
        errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        session=ctx.new_cdp_session(page)
        tabs=session.send("Target.getTargets",{"filter":[{"type":"tab"}]})["targetInfos"]
        assert len(tabs)==1,tabs
        target=tabs[0]["targetId"]
        cdp=ctx.browser.new_browser_cdp_session() if ctx.browser else session
        def activate():
            page.bring_to_front()
            cdp.send("Extensions.triggerAction",{"id":ident,"targetId":target})
        def badge():
            return worker.evaluate("async()=>{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});return chrome.action.getBadgeText({tabId:tab.id})}")
        for case in ("editor.php","frames.php","real-name.php"):
            frame_case=case=="frames.php"
            page.goto(base+PREFIX+case+"?classname=formeditor")
            frame=page.frames[1] if frame_case else page.main_frame
            field=frame.locator("#preEditor_tx" if case=="real-name.php" else "#txRegra");field.click()
            activate()
            frame.locator(".cm-content").wait_for(timeout=8000)
            assert field.input_value()==CODE
            text=frame.locator(".cm-content");text.press("Control+End");text.press("End");text.press("Enter");page.keyboard.insert_text("x = 7")
            activate()
            text.wait_for(state="detached",timeout=8000)
            assert field.input_value()==CODE+"\nx = 7",repr(field.input_value())
            if case=="real-name.php":assert frame.locator("#other").input_value()=="untouched"
            print("PASS actual extension "+case+" and exact return",flush=True)
        page.goto(base+"/ambiguous");page.locator("#txRegra").click()
        page.once("dialog",lambda d:d.dismiss())
        activate();page.wait_for_timeout(500);assert page.locator(".seide").count()==0
        page.once("dialog",lambda d:d.accept())
        activate();page.locator(".cm-content").wait_for(timeout=8000)
        activate();page.locator(".cm-content").wait_for(state="detached",timeout=8000)
        assert page.locator("#txRegra").input_value()==CODE
        print("PASS actual extension focused manual confirmation, cancellation and return",flush=True)
        assert not errors,errors
        ctx.close()
finally:
    server.shutdown()
