"""Editor nativo fictício para testar a ponte. Não é o SESuite: é uma imitação do
comportamento documentado (área de edição, área de apresentação, ribbon e popups).

O salvamento usa o modelo interno, que só muda quando o gatilho certo atualiza a
representação. Assim, trocar apenas textarea.value não passa nos testes.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qs, urlsplit
import html
import json

CODE = """// regra fictícia; ACAOGRUPO('comentario';'';'')
x = ACAOGRUPO('fdValidacao';'Exibir';'')
x = ACAOGRUPO('fdCadastro';'Ocultar';'')
t = 'texto com ACAOGRUPO(1)'
d = DIA(HOJE())
x = ACAOGRUPO('fdCadastro';'Ocultar';'')
RETORNO VERDADEIRO"""

RIBBON = """<table><tr>
<td onclick="nativeSave(false)" title="Salvar"><img alt="Salvar" width="16" height="16"><span>Salvar</span></td>
<td onclick="nativeSave(true)"><span>Salvar e sair</span></td>
<td><a href="javascript:nativeCheck()">Verificar erros</a></td>
<td><button type="button" onclick="insertFunction()">HOJE</button></td></tr></table>"""

ENGINE = r"""
const opt=__OPT__, area=()=>document.getElementById('preEditor_tx'), box=()=>document.getElementById('apresentacao');
const ribbonWindow=()=>parent!==window&&parent.frames.length>1?parent.frames[0]:window;
let model='', opened=[], renders=0;
const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function parse(text){
  const list=[];let masked=text.replace(/\/\/[^\n]*|'[^'\n]*'/g,m=>' '.repeat(m.length));
  for(const m of masked.matchAll(/([A-Z]+)\(/g)){
    let depth=0,end=m.index;for(let i=m.index+m[1].length;i<masked.length;i++){if(masked[i]==='(')depth++;if(masked[i]===')'&&!--depth){end=i+1;break;}}
    list.push({name:m[1],from:m.index,to:end});
  }
  return list;
}
function render(){
  model=area().value;renders++;
  if(opt.trigger==='broken'&&renders>1)return;
  let out='',last=0;
  parse(model).forEach((c,i)=>{
    const to=c.from+c.name.length,id='cmd_'+(7000+i*3);
    const open={onclick:`<span id="${id}" class="fn" onclick="openFunction(${i})">`,href:`<a id="${id}" class="fn" href="javascript:openFunction(${i})">`,delegated:`<span id="${id}" class="fn" data-i="${i}">`,plain:'',line:''}[opt.click];
    out+=esc(model.slice(last,c.from))+open+c.name+({href:'</a>',plain:'',line:''}[opt.click]??'</span>');last=to;
  });
  out+=esc(model.slice(last));
  box().innerHTML=out.split('\n').map(l=>(opt.click==='line'?'<div onclick="openFunction(0)">':'<div>')+(l||'&nbsp;')+'</div>').join('');
}
function argsOf(i){const c=parse(model)[i];return model.slice(c.from,c.to);}
function applyFunction(i,value){const c=parse(model)[i];area().value=model.slice(0,c.from)+value+model.slice(c.to);render();}
function openFunction(i){
  opened.push(i);
  if(opt.dialog==='none')return;
  if(opt.dialog==='popup'){window.open('/popup?i='+i,'_blank','width=420,height=300');return;}
  setTimeout(()=>{
    const d=document.createElement('div');d.id='inner';d.style.cssText='position:fixed;left:80px;top:60px;width:420px;height:170px;background:#fff;border:1px solid #555;z-index:900';
    d.innerHTML='<input id="value" style="width:380px"><button id="ok">OK</button><button id="no">Cancelar</button>';
    document.body.append(d);d.querySelector('#value').value=argsOf(i);
    d.querySelector('#ok').onclick=()=>{const v=d.querySelector('#value').value;d.remove();applyFunction(i,v);};
    d.querySelector('#no').onclick=()=>d.remove();
  },150);
}
function insertFunction(){area().value+='\nh = HOJE()';render();}
function nativeSave(exit){document.getElementById('txformula').value=model;document.getElementById('sair').value=exit?1:0;document.getElementById('f').submit();}
function nativeCheck(){if(model.includes('ERRO'))alert("PARÂMETRO INVÁLIDO: 'ERRO' Linha - 1");else document.getElementById('status').textContent='Nenhum erro encontrado.';}
window.addEventListener('DOMContentLoaded',()=>{
  if(opt.click==='delegated')box().addEventListener('click',e=>{const el=e.target.closest('[data-i]');if(el)openFunction(+el.dataset.i);});
  for(const w of [ribbonWindow()])if(w!==window)for(const n of ['nativeSave','nativeCheck','insertFunction'])w[n]=window[n];
  render();
  if(opt.trigger==='poll')setInterval(()=>{if(area().value!==model)render();},200);
  else if(opt.trigger!=='broken')area().addEventListener(opt.trigger,render);
});
"""


class Lab:
    def __init__(self):
        self.stored, self.saves, self.requests = CODE, 0, []
        lab = self

        class Handler(BaseHTTPRequestHandler):
            def reply(self, body, status=200):
                self.send_response(status)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.end_headers()
                self.wfile.write(body.encode())

            def do_GET(self):
                url = urlsplit(self.path)
                q = {k: v[0] for k, v in parse_qs(url.query).items()}
                lab.requests.append(url.path)
                opt = {"trigger": q.get("trigger", "keyup"), "dialog": q.get("dialog", "popup"), "click": q.get("click", "onclick")}
                query = html.escape(url.query)
                if url.path == "/popup":
                    return self.reply("""<meta charset="utf-8"><input id="value" style="width:350px"><button id="ok">OK</button><button id="no">Cancelar</button>
<script>const i=+new URL(location).searchParams.get('i');value.value=opener.argsOf(i);ok.onclick=()=>{opener.applyFunction(i,value.value);close();};no.onclick=()=>close();</script>""")
                if url.path == "/ribbon":
                    return self.reply('<meta charset="utf-8"><body>' + RIBBON)
                if url.path.endswith("/frames.php"):
                    return self.reply(f'<html><frameset rows="60,*"><frame src="/ribbon"><frame src="/se/generic/gn_editor/1.0/editor_frame.php?{query}&noribbon=1"></frameset></html>')
                if url.path.endswith("/editor_frame.php"):
                    ribbon = "" if "noribbon" in q else RIBBON
                    if "nosave" in q:
                        ribbon = ""
                    return self.reply(f"""<!doctype html><meta charset="utf-8"><title>Editor fictício</title><body>{ribbon}
<form id="f" name="f" action="/save?{query}" method="post"><input type="hidden" id="txformula" name="txformula"><input type="hidden" id="sair" name="sair"></form>
<textarea id="preEditor_tx" style="width:95%;height:150px">{html.escape(lab.stored)}</textarea><div id="status"></div>
<div id="apresentacao" style="height:200px;overflow:auto;font-family:monospace"></div>
<script>{ENGINE.replace('__OPT__', json.dumps(opt))}</script>""")
                self.reply("", 404)

            def do_POST(self):
                body = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode(), keep_blank_values=True)
                lab.stored = body["txformula"][0].replace("\r\n", "\n")
                lab.saves += 1
                query = urlsplit(self.path).query
                self.send_response(303)
                self.send_header("Location", "/se/generic/gn_editor/1.0/editor_frame.php?" + query)
                self.end_headers()

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def url(self, page="editor_frame.php", **options):
        extra = "".join(f"&{k}={v}" for k, v in options.items())
        return f"{self.base}/se/generic/gn_editor/1.0/{page}?classname=formeditor{extra}"

    def reset(self, code=CODE):
        self.stored, self.saves, self.requests = code, 0, []
