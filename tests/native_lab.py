"""Editor nativo fictício para testar a ponte. Não é o SESuite: é uma imitação do
comportamento documentado (área de edição, área de apresentação, ribbon e popups).

O salvamento usa o modelo interno, que só muda quando o gatilho certo atualiza a
representação. Assim, trocar apenas textarea.value não passa nos testes.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from time import sleep
from urllib.parse import parse_qs, urlsplit
import html
import json

# DIA(HOJE()) exercita a edição de chamadas aninhadas. O sesuite-mcp registra que o compilador do
# SESuite recusa aninhamento: para homologar, use VALID_CODE, sem funções uma dentro da outra.
CODE = """// regra fictícia; ACAOGRUPO('comentario';'';'')
x = ACAOGRUPO('fdValidacao';'Exibir';'')
x = ACAOGRUPO('fdCadastro';'Ocultar';'')
t = 'texto com ACAOGRUPO(1)'
d = DIA(HOJE())
x = ACAOGRUPO('fdCadastro';'Ocultar';'')
RETORNO VERDADEIRO"""

VALID_CODE = """hj = HOJE()
d = DIA(hj)
x = ACAOGRUPO('fdTeste';'Exibir';'')
x = ACAOGRUPO('fdTeste';'Exibir';'')
RETORNO VERDADEIRO"""

RIBBON = """<table><tr>
<td onclick="nativeSave(false)" title="Salvar"><img alt="Salvar" width="16" height="16"><span>Salvar</span></td>
<td onclick="nativeSave(true)"><span>Salvar e sair</span></td>
<td><a href="javascript:nativeCheck()">Verificar erros</a></td>
<td><button type="button" onclick="insertFunction()">HOJE</button></td></tr></table>"""

ENGINE = r"""
const opt=__OPT__, area=()=>document.getElementById('preEditor_tx'), box=()=>document.getElementById('apresentacao');
const ribbonWindow=()=>parent!==window&&parent.frames.length>1?parent.frames[0]:window;
const originals={open:window.open,alert:window.alert,confirm:window.confirm,prompt:window.prompt};
const intact=()=>Object.keys(originals).every(k=>window[k]===originals[k]);
let model='', opened=[], renders=0, commands=0;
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
    const open={onclick:`<span id="${id}" class="fn" onclick="openFunction(${i})">`,
      both:`<span id="${id}" class="fn" onclick="openFunction(${i})" ondblclick="openFunction(${i})">`,dblclick:`<span id="${id}" class="fn" ondblclick="openFunction(${i})">`,href:`<a id="${id}" class="fn" href="javascript:openFunction(${i})">`,delegated:`<span id="${id}" class="fn" data-i="${i}">`,plain:'',line:''}[opt.click];
    out+=esc(model.slice(last,c.from))+open+c.name+({href:'</a>',plain:'',line:''}[opt.click]??'</span>');last=to;
  });
  out+=esc(model.slice(last));
  if(opt.spaces==='nbsp')out=out.replace(/ (?![^<]*>)/g,'&nbsp;');       // espaço comum desenhado como NBSP
  if(opt.spaces==='plain')out=out.replace(/\u00a0/g,' ');                 // NBSP da fórmula desenhado como espaço
  box().innerHTML=out.split('\n').map(l=>(opt.click==='line'?'<div onclick="openFunction(0)">':'<div>')+(l||'&nbsp;')+'</div>').join('');
}
function argsOf(i){const c=parse(model)[i];return model.slice(c.from,c.to);}
function applyFunction(i,value){
  // Confirmação interna que só aparece depois que o popup devolve o valor: ainda faz parte do diálogo.
  if(opt.dialog==='chain'){setTimeout(()=>{const d=document.createElement('div');d.id='confirmar';d.style.cssText='position:fixed;left:80px;top:60px;width:300px;height:80px;background:#fff;z-index:960';d.innerHTML='Confirmar alteração? <button id="sim">Sim</button>';document.body.append(d);d.querySelector('#sim').onclick=()=>{d.remove();applyNow(i,value);};},50);return;}
  if(+opt.delay)setTimeout(()=>applyNow(i,value),+opt.delay);else applyNow(i,value);}
function applyNow(i,value){const c=parse(model)[i];area().value=model.slice(0,c.from)+value+model.slice(c.to);render();}
function openFunction(i){
  opened.push(i);
  if(opt.dialog==='none')return;
  if(opt.dialog==='throw')throw Error('falha proposital do editor fictício');
  if(opt.dialog==='toast'){const t=document.createElement('div');t.id='toast';t.textContent='Carregando parâmetros da função';t.style.cssText='position:fixed;right:5px;bottom:5px;width:220px;height:60px;z-index:999';document.body.append(t);setTimeout(()=>window.open('/popup?i='+i,'_blank','width=420,height=300'),300);return;}
  if(opt.dialog==='iframe'){const d=document.createElement('iframe');d.id='innerFrame';d.style.cssText='position:fixed;left:80px;top:60px;width:440px;height:170px;background:#fff;z-index:900';d.src='/popup?i='+i+'&frame=1';document.body.append(d);return;}
  if(opt.dialog==='reuse'){
    let d=document.getElementById('inner');
    if(!d){d=document.createElement('div');d.id='inner';d.style.cssText='position:absolute;left:80px;top:60px;width:420px;height:170px;background:#fff;z-index:900';d.innerHTML='<input id="value" style="width:380px"><button id="ok">OK</button><button id="no">Cancelar</button>';document.body.append(d);}
    d.style.display='block';d.querySelector('#value').value=argsOf(i);
    d.querySelector('#ok').onclick=()=>{d.style.display='none';applyFunction(i,d.querySelector('#value').value);};d.querySelector('#no').onclick=()=>{d.style.display='none';};
    return;
  }
  if(opt.dialog==='popup'||opt.dialog==='chain'){window.open('/popup?i='+i,'_blank','width=420,height=300');return;}
  // Painel flutuante com botão que aparece com o clique e fica (ajuda, dica, barra de ferramentas): não é o diálogo.
  if(opt.dialog==='sticky'||opt.dialog==='panel'){
    if(!document.getElementById('panel')){const p=document.createElement('div');p.id='panel';p.style.cssText='position:fixed;right:10px;top:10px;width:240px;height:80px;background:#eee;z-index:950';p.innerHTML='Ajuda da função <button id="hidePanel">Ocultar dica</button>';document.body.append(p);}
    if(opt.dialog==='sticky')window.open('/popup?i='+i,'_blank','width=420,height=300');
    return;
  }
  setTimeout(()=>{
    const d=document.createElement('div');d.id='inner';d.style.cssText='position:fixed;left:80px;top:60px;width:420px;height:170px;background:#fff;border:1px solid #555;z-index:900';
    d.innerHTML='<input id="value" style="width:380px"><button id="ok">OK</button><button id="no">Cancelar</button>';
    document.body.append(d);d.querySelector('#value').value=argsOf(i);
    d.querySelector('#ok').onclick=()=>{const v=d.querySelector('#value').value;d.remove();if(opt.dialog==='partial'){area().value='// estrago parcial\n'+model;render();return;}applyFunction(i,v);};
    d.querySelector('#no').onclick=()=>d.remove();
  },150);
}
function insertFunction(){area().value+='\nh = HOJE()';render();}
function nativeSave(exit){
  commands++;
  if(opt.save==='silent')return;
  if(opt.save==='refuse'){alert('COMANDO INVÁLIDO Linha - 3');return;}
  if(opt.save==='confirm'&&!confirm('Salvar a fórmula?'))return;
  document.getElementById('txformula').value=model;document.getElementById('sair').value=exit?1:0;document.getElementById('f').submit();}
function nativeCheck(){if(model.includes('ERRO'))alert("PARÂMETRO INVÁLIDO: 'ERRO' Linha - 1");else document.getElementById('status').textContent='Nenhum erro encontrado.';}
window.addEventListener('DOMContentLoaded',()=>{
  // Componentes montados depois do load (ribbon e apresentação), como uma tela assíncrona.
  if(+opt.mount){
    const parts=[document.querySelector('table'),box()].filter(Boolean);for(const el of parts)el.remove();
    return window.addEventListener('load',()=>setTimeout(()=>{document.body.prepend(parts[0]);document.body.append(...parts.slice(1));start();},+opt.mount));
  }
  if(!+opt.late)return start();
  const parts=[area(),box()];for(const el of parts)el.remove();
  setTimeout(()=>{document.body.append(...parts);start();},+opt.late);
});
function start(){
  if(opt.click==='delegated')box().addEventListener('click',e=>{const el=e.target.closest('[data-i]');if(el)openFunction(+el.dataset.i);});
  for(const w of [ribbonWindow()])if(w!==window)for(const n of ['nativeSave','nativeCheck','insertFunction'])w[n]=window[n];
  render();
  if(opt.trigger==='poll')setInterval(()=>{if(area().value!==model)render();},+opt.period);
  else if(opt.trigger!=='broken')area().addEventListener(opt.trigger,render);
}
"""


MARK = "<style>html,body,textarea,table,td,button,#apresentacao,#status{background:#f0f!important}</style>"


class Lab:
    def __init__(self):
        self.stored, self.saves, self.requests = CODE, 0, []
        self.mark = False  # pinta o editor fictício de magenta, cor que nenhum tema usa (test_transition)
        lab = self

        class Handler(BaseHTTPRequestHandler):
            def reply(self, body, status=200):
                self.send_response(status)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.end_headers()
                if lab.mark and body and urlsplit(self.path).path != "/app":  # a aplicação em volta não é o editor
                    body = MARK + body
                self.wfile.write(body.encode())

            def do_GET(self):
                url = urlsplit(self.path)
                q = {k: v[0] for k, v in parse_qs(url.query).items()}
                lab.requests.append(url.path)
                opt = {"trigger": q.get("trigger", "keyup"), "dialog": q.get("dialog", "popup"), "click": q.get("click", "onclick"),
                       "save": q.get("save", ""), "delay": q.get("delay", "0"), "late": q.get("late", "0"), "spaces": q.get("spaces", ""),
                       "period": q.get("period", "200"), "mount": q.get("mount", "0")}
                # Página pesada: blocos de aplicação/ribbon com texto, títulos e manipuladores, como uma tela real carregada.
                heavy = "".join(f'<div class="bloco"><span title="Ação {i}" onclick="void 0">Ação {i}</span><a href="#{i}">item</a><img alt="ícone {i}" width="1" height="1"></div>' for i in range(int(q.get("heavy", "0"))))
                query = html.escape(url.query)
                if url.path == "/slow":  # recurso lento: segura o evento load da janela da regra
                    sleep(int(q.get("ms", "0")) / 1000)
                    return self.reply("")
                if url.path == "/popup":
                    return self.reply("""<meta charset="utf-8"><input id="value" style="width:350px"><button id="ok">OK</button><button id="no">Cancelar</button>
<script>const q=new URL(location).searchParams,i=+q.get('i'),host=q.has('frame')?parent:opener,end=()=>q.has('frame')?frameElement.remove():close();value.value=host.argsOf(i);ok.onclick=()=>{host.applyFunction(i,value.value);end();};no.onclick=end;</script>""")
                if url.path == "/app":  # aplicação em volta do editor, que não pode ser coberta
                    return self.reply(f'<body style="margin:0"><h1 id="menu" style="height:40px;margin:0">Aplicação</h1><iframe style="width:90%;height:500px" src="/se/generic/gn_editor/1.0/frames.php?{query}"></iframe>')
                if url.path == "/ribbon":
                    return self.reply('<meta charset="utf-8"><body>' + RIBBON)
                if url.path.endswith("/frames.php"):
                    if "bare" in q:  # identidade da regra só no documento ancestral
                        query = "&amp;".join(f"{k}={v}" for k, v in q.items() if k not in ("idfield", "oidrevisionform", "oidstructform", "bare"))
                    folder = url.path.rsplit("/", 1)[0]  # fora do caminho do editor: popup ou guia com outro endereço
                    return self.reply(f'<html><frameset rows="60,*"><frame src="/ribbon"><frame src="{folder}/editor_frame.php?{query}&noribbon=1"></frameset></html>')
                if url.path.endswith("/editor_frame.php"):
                    ribbon = "" if "noribbon" in q else RIBBON
                    if "nosave" in q:
                        ribbon = ""
                    foreign = f'<iframe src="http://localhost:{lab.server.server_port}/ribbon" width="200" height="30"></iframe>' if "foreign" in q else ""
                    return self.reply(f"""<!doctype html><meta charset="utf-8"><title>Editor fictício</title><body>{ribbon}
<form id="f" name="f" action="/save?{query}" method="post"><input type="hidden" id="txformula" name="txformula"><input type="hidden" id="sair" name="sair"></form>
<textarea id="preEditor_tx" style="width:95%;height:150px">{html.escape(lab.stored)}</textarea><div id="status"></div>{foreign}
<div id="apresentacao" style="height:200px;overflow:auto;font-family:monospace"></div><div id="pesado">{heavy}</div>{'<img src="/slow?ms=' + q["slow"] + '" width="1" height="1">' if "slow" in q else ""}
<script>{ENGINE.replace('__OPT__', json.dumps(opt))}</script>""")
                self.reply("", 404)

            def do_POST(self):
                body = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode(), keep_blank_values=True)
                query = urlsplit(self.path).query
                if "save=slow" in query:
                    sleep(5.5)
                if "save=lose" not in query:
                    lab.stored = body["txformula"][0].replace("\r\n", "\n")
                if "save=respace" in query:
                    lab.stored = lab.stored.replace(" = ", "=")
                lab.saves += 1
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
