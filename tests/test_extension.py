"""Actual unpacked MV3 extension and a synthetic legacy rule editor, no corporate data."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]
CODE = "ativ = ATIVIDADE('Identificador')\nRETORNO VERDADEIRO"
PREFIX = "/se/generic/gn_editor/2.0/"
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path=urlsplit(self.path).path
        html = '<meta charset="utf-8"><textarea id="txRegra" style="width:90%;height:240px">'+CODE+'</textarea>'
        if path==PREFIX+"real-name.php":
            html = '<meta charset="utf-8"><textarea id="preEditor_tx" style="width:90%;height:240px">'+CODE+'</textarea><textarea id="txformula" hidden></textarea><textarea id="other">untouched</textarea>'
        if path==PREFIX+"ambiguous-names.php":
            html = '<textarea id="preEditor_tx">'+CODE+'</textarea><textarea id="txformula">'+CODE+'</textarea>'
        if path==PREFIX+"frameset-auto.php":
            html = '<html><frameset rows="70,*"><frame src="/ribbon.php"><frame src="/text-named.php"></frameset></html>'
        if path=="/text-named.php":
            html = '<textarea id="preEditor_tx" style="width:90%;height:240px">'+CODE+'</textarea>'
        if path==PREFIX+"frames.php":
            html = '<div id="ribbon">Original ribbon</div><iframe src="/text.php" style="width:90%;height:350px"></iframe>'
        if path==PREFIX+"frameset.php":
            html = '<html><frameset rows="70,*"><frame src="/ribbon.php"><frame src="/text.php"></frameset></html>'
        if path=="/ribbon.php":
            html = '<button id="ribbon">Original ribbon</button>'
        if path==PREFIX+"form-data.php":
            form = {"formData":{"r":{"oid":"r"}},"oidentity":"e","entityList":{"e":{"idname":"t"}},"AttListData":{"a":{"oidattrmodel":"a","idname":"executor"}},"itemList":{"g":{"idstruct":"fdA","fgtype":"7","vlposx":0,"vlposy":0,"vlwidth":300,"vlheight":200},"f":{"idstruct":"iptA","fgtype":"3","fgrequired":"1","oidattributemodel":"a","vlposx":10,"vlposy":10,"vlwidth":50,"vlheight":20}}}
            html += '<script>window.data='+json.dumps({"form":form})+'</script>' 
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
        for case in ("editor.php","frames.php","frameset.php","real-name.php","form-data.php"):
            frame_case=case in ("frames.php","frameset.php")
            page.goto(base+PREFIX+case+"?classname=formeditor"+("&oidrevisionform=r" if case=="form-data.php" else ""))
            frame=page.frames[-1] if frame_case else page.main_frame
            field=frame.locator("#preEditor_tx" if case=="real-name.php" else "#txRegra");field.click()
            activate()
            page.locator(".cm-content").wait_for(timeout=8000)
            assert page.locator(".seide-cover").is_visible()
            assert page.evaluate("document.elementFromPoint(5,5).closest('.seide-cover')!==null")
            assert field.input_value()==CODE
            text=page.locator(".cm-content");text.press("Control+End");text.press("End");text.press("Enter");page.keyboard.insert_text("x = 7")
            if case=="form-data.php":
                text.press("Control+a");page.keyboard.insert_text("show");text.press("Tab")
                assert "fdA = VALORCAMPO('t';'executor')" in text.inner_text()
                text.press("Control+a");page.keyboard.insert_text(CODE+"\nx = 7")
            activate()
            text.wait_for(state="detached",timeout=8000)
            assert page.locator(".seide-cover").count()==0
            assert field.input_value()==CODE+"\nx = 7",repr(field.input_value())
            if case=="frames.php":assert page.locator("#ribbon").is_visible()
            if case=="frameset.php":assert page.frames[1].locator("#ribbon").is_visible()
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

    # Simulate an already-approved site on a test-only copy. The real manifest
    # retains optional site permission; Chromium's permission prompt is not automated.
    with TemporaryDirectory() as temp, sync_playwright() as p:
        tmp=Path(temp);extension=tmp/"extension"
        shutil.copytree(ROOT/"extension",extension)
        manifest=extension/"manifest.json"
        m=json.loads(manifest.read_text());m["host_permissions"]=["http://127.0.0.1/*"]
        manifest.write_text(json.dumps(m))
        ctx=p.chromium.launch_persistent_context(str(tmp/"profile"),channel="chromium",headless=True,args=["--no-sandbox",f"--disable-extensions-except={extension}",f"--load-extension={extension}"])
        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ident=worker.url.split("/")[2]
        page=ctx.pages[0];options=ctx.new_page()
        options.goto("chrome-extension://"+ident+"/options.html")
        options.locator("#autoStatus").wait_for()
        options.locator("#autoOrigin").fill(base)
        options.locator("#autoEnable").click()
        options.wait_for_function("document.querySelector('#autoStatus').textContent.startsWith('Ativa para ')")
        assert worker.evaluate("async()=> (await chrome.scripting.getRegisteredContentScripts({ids:['seide-auto']})).length")==1
        page.bring_to_front()
        for case in ("real-name.php","frameset-auto.php"):
            page.goto(base+PREFIX+case+"?classname=formeditor")
            page.locator(".cm-content").wait_for(timeout=8000)
            assert page.locator(".seide-cover").count()==1
            # Return to the original, without automatically reopening the overlay.
            page.locator(".cm-content").press("Control+End")
            page.locator(".cm-content").press("Control+k")
            page.get_by_role("searchbox").fill("Voltar ao original")
            page.get_by_role("searchbox").press("Enter")
            page.locator(".cm-content").wait_for(state="detached",timeout=8000)
            page.wait_for_timeout(400)
            assert page.locator(".seide-cover").count()==0
            print("PASS auto activation and manual return "+case,flush=True)
        for address in ("/ambiguous",PREFIX+"real-name.php?classname=other",PREFIX+"editor.php?classname=formeditor",PREFIX+"ambiguous-names.php?classname=formeditor"):
            page.goto(base+address)
            page.wait_for_timeout(400)
            assert page.locator(".seide-cover").count()==0,address
        print("PASS auto leaves unknown and ambiguous windows untouched",flush=True)
        options.bring_to_front()
        options.locator("#autoDisable").click()
        options.wait_for_function("document.querySelector('#autoDisable').disabled")
        assert worker.evaluate("async()=> (await chrome.scripting.getRegisteredContentScripts({ids:['seide-auto']})).length")==0
        page.goto(base+PREFIX+"real-name.php?classname=formeditor")
        page.wait_for_timeout(400)
        assert page.locator(".seide-cover").count()==0
        print("PASS auto disable unregisters script and restores manual-only mode",flush=True)
        ctx.close()
finally:
    server.shutdown()
