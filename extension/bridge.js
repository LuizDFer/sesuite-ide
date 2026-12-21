// Ponte entre o CodeMirror e o editor original. O SESuite é o motor: aqui só se
// lê, escreve, confirma pelo efeito e aciona os elementos que ele já tem.
(function (root) {
  "use strict";
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(test, ms, step = 60) {
    const end = performance.now() + ms;
    for (;;) {
      const value = test();
      if (value || performance.now() >= end) return value;
      await wait(step);
    }
  }

  // Sincronização. "baseline" é o último texto igual nos dois lados. Quando os dois
  // mudam, ou um diálogo falha no meio, "diverged" congela tudo: nenhuma versão
  // substitui a outra até o usuário escolher.
  class Bridge {
    constructor(native, editor) {
      this.native = native;
      this.editor = editor;
      this.baseline = native.read();
      if (typeof this.baseline !== "string") throw new Error("Código nativo indisponível.");
      if (editor.read() !== this.baseline) throw new Error("Estado inicial divergente.");
      this.busy = this.diverged = false;
    }
    write(code) {
      this.native.write(code);
      if (this.native.read() !== code) throw new Error("A sincronização não foi confirmada. Código preservado.");
      this.baseline = code;
    }
    // CodeMirror -> SESuite. Nunca sobrescreve uma mudança que veio do original.
    push() {
      const code = this.editor.read();
      if (this.diverged || this.native.read() !== this.baseline) throw new Error("O editor original mudou. Código preservado.");
      if (code !== this.baseline) this.write(code);
      return code;
    }
    // SESuite -> CodeMirror. Devolve "" (nada), "pulled" ou "diverged".
    pull() {
      const next = this.native.read(), mine = this.editor.read();
      if (next === mine || next === this.baseline) {
        this.baseline = next;
        this.diverged = false;
        return "";
      }
      if (this.diverged || mine !== this.baseline) {
        this.diverged = true;
        return "diverged";
      }
      this.editor.write(next);
      this.baseline = next;
      return "pulled";
    }
    // Escolha explícita do usuário entre as duas versões.
    resolve(mine) {
      // A versão preterida passa pelo histórico do editor e continua recuperável.
      const code = this.editor.read(), next = this.native.read();
      this.editor.write(next);
      if (mine) { this.editor.write(code); this.write(code); } else this.baseline = next;
      this.diverged = false;
    }
    async run(action, argument) {
      if (this.busy) return {ok: false, error: "Operação em andamento."};
      if (this.diverged) return {ok: false, error: "Escolha antes qual versão manter."};
      if (!["save", "validate", "dialog"].includes(action) || typeof this.native[action] !== "function")
        return {ok: false, error: "Comando nativo não identificado."};
      this.busy = true;
      let code = null;
      try {
        this.editor.lock(true);
        code = this.push();
        if (this.native.confirm && !await this.native.confirm(code))
          return {ok: false, unconfirmed: true, error: "O SESuite não atualizou a representação da fórmula."};
        if (this.native.read() !== code) throw new Error("O documento nativo divergiu durante a operação.");
        const result = await this.native[action](argument), next = this.native.read();
        if (next !== code) {
          const expected = action === "dialog" && result?.ok && !result.cancelled && within(code, next, argument);
          if (!expected || this.editor.read() !== code)
            return {...result, ok: false, error: result?.error || "O SESuite alterou mais do que o comando pedia."};
          this.editor.write(next);
          this.baseline = next;
        }
        return result?.ok || result?.status ? result : {ok: false, error: result?.error || "Operação não confirmada."};
      } catch (e) {
        return {ok: false, error: e.message || String(e)};
      } finally {
        try { if (code !== null && this.native.read() !== this.baseline) this.diverged = true; } catch {} // Editor original fechado.
        try { this.editor.lock(false); } finally { this.busy = false; }
      }
    }
  }
  // A mudança ficou dentro da chamada que abriu o diálogo?
  function within(before, after, call) {
    if (!call?.end) return true;
    const head = tokens(before.slice(0, call.from)), tail = tokens(before.slice(call.end)), all = tokens(after);
    return all.length >= head.length + tail.length && same(all.slice(0, head.length), head) && same(all.slice(all.length - tail.length), tail);
  }

  // Janela da regra
  function findSource(doc = document) {
    const nodes = [...doc.querySelectorAll("textarea")].filter(e =>
      !e.disabled && !e.readOnly && e.getClientRects().length &&
      doc.defaultView.getComputedStyle(e).visibility === "visible" &&
      !e.closest(".monaco-editor,.CodeMirror,.cm-editor,.ace_editor"));
    const known = /^(formula|txformula|preEditor_tx)$/i;
    const named = nodes.filter(e => known.test(e.id) || known.test(e.name));
    const candidates = named.length ? named : nodes;
    return candidates.length === 1 ? candidates[0] : null;
  }
  // Documento mais externo que ainda é o editor de regras, nunca a aplicação em volta. Fora do
  // endereço do editor (popup, nova guia), sobe pelos framesets logo acima: são só a moldura da
  // regra, com a ribbon num frame vizinho.
  function editorSurface(source) {
    let doc = source.ownerDocument, current = doc.defaultView, framed = true;
    for (let depth = 0; depth < 15; depth++) {
      try {
        if (!current || current === current.parent) break;
        current = current.parent;
        const editor = /\/generic\/gn_editor(?:\/|$)/i.test(new URL(current.location.href).pathname);
        const frameset = !!current.document.querySelector(":root>frameset");
        framed = framed && (editor || frameset);
        if (editor || framed) doc = current.document;
      } catch { break; }
    }
    return doc;
  }
  // Identidade da regra: origem, revisão, item (vazio nos eventos do formulário) e evento. Só dos
  // documentos do editor; faltando um deles, ou havendo valores diferentes, não há identidade.
  function ruleKey(win) {
    const found = {};
    try {
      for (let i = 0; i < 15; i++) {
        const url = new URL(win.location.href);
        if (/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname)) {
          for (const [name, value] of [["origin", url.origin], ...url.searchParams]) {
            const key = name.toLowerCase();
            if (!["origin", "oidrevisionform", "oidstructform", "idfield"].includes(key)) continue;
            if (key in found && found[key] !== value) return "";
            found[key] = value;
          }
        }
        if (win === win.parent) break;
        win = win.parent;
      }
    } catch {} // Outra origem.
    const {origin, oidrevisionform, oidstructform, idfield} = found;
    return origin && oidrevisionform && idfield && oidstructform !== undefined ? JSON.stringify([origin, oidrevisionform, oidstructform, idfield]) : "";
  }
  // Cobertura não modal. showModal() deixaria inerte todo o editor original, inclusive
  // os diálogos dele; popover manual fica na mesma camada superior sem bloquear nada.
  function coverEditor(shell, doc, background = "#282a36") {
    const frame = doc.createElement("div"), win = doc.defaultView;
    frame.className = "seide-cover";
    frame.popover = "manual";
    // "all" isola a cobertura dos estilos da aplicação; inset sem largura fixa acompanha
    // redimensionamento, zoom e barras de rolagem.
    const pin = (el, position) => {
      for (const [key, value] of Object.entries({all: "initial", position, inset: "0", width: "auto", height: "auto", display: "block", overflow: "hidden"}))
        el.style.setProperty(key, value, "important");
    };
    pin(frame, "fixed"); pin(shell, "absolute");
    frame.append(shell);
    // Teclas digitadas na IDE não disparam atalhos do documento original.
    for (const type of ["keydown", "keypress", "keyup", "input", "paste", "cut", "copy"])
      frame.addEventListener(type, e => e.stopPropagation());
    // Diálogo interno aberto: a IDE some, o fundo do tema fica, e um recorte do tamanho de cada
    // diálogo deixa o original aparecer e receber cliques. Nada muda no documento do SESuite.
    let dialogs = null, onBackground = null, frameId = 0;
    const box = el => {
      const r = el.getBoundingClientRect();
      let x = r.left, y = r.top;
      for (let w = el.ownerDocument.defaultView; w.document !== doc; w = w.parent) {
        const host = w.frameElement; // Documento acima da cobertura: já aparece por cima dela.
        if (!host || w === w.parent) return null;
        const f = host.getBoundingClientRect();
        x += f.left + host.clientLeft; y += f.top + host.clientTop;
      }
      return r.width && r.height ? [x, y, r.width, r.height].map(Math.round) : null;
    };
    const cut = () => {
      frameId = 0;
      if (!dialogs) return;
      let path = `M0 0H${win.innerWidth}V${win.innerHeight}H0Z`;
      try { for (const el of dialogs()) { const b = el.isConnected && box(el); if (b) path += `M${b[0]} ${b[1]}h${b[2]}v${b[3]}h${-b[2]}Z`; } } catch {}
      frame.style.setProperty("clip-path", `path(evenodd,"${path}")`, "important");
      frameId = win.requestAnimationFrame(cut);
    };
    frame.addEventListener("pointerdown", e => { if (e.target === frame) onBackground?.(); });
    const show = yes => {
      frame.style.setProperty("display", yes ? "block" : "none", "important");
      if (frame.matches(":popover-open") !== yes) yes ? frame.showPopover() : frame.hidePopover();
    };
    const normal = () => {
      dialogs = onBackground = null;
      if (frameId) win.cancelAnimationFrame(frameId);
      frameId = 0;
      for (const key of ["clip-path", "background-color"]) frame.style.removeProperty(key);
      shell.style.setProperty("visibility", "visible", "important");
    };
    (doc.body?.tagName === "BODY" ? doc.body : doc.documentElement).append(frame);
    try { show(true); } catch (e) { frame.remove(); throw e; }
    return {
      remove: () => { normal(); frame.remove(); },
      show: () => { normal(); show(true); },
      // list: diálogos abertos agora; click: o fundo foi clicado (forma de voltar à IDE).
      reveal(list, click) {
        dialogs = list; onBackground = click;
        frame.style.setProperty("background-color", background, "important");
        shell.style.setProperty("visibility", "hidden", "important");
        show(true);
        if (!frameId) cut();
      }
    };
  }

  // Leitura da representação nativa
  const SKIP = new Set(["TEXTAREA", "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SELECT", "INPUT", "TITLE"]);
  const dense = text => text.replace(/\s+/g, ""); // Só para procurar candidatos e rótulos, nunca para comparar fórmulas.
  // Unidades com significado: comentário, texto literal, quebra de linha, palavra e operador.
  // Espaço entre elas não conta; dentro de literal e comentário conta. Linhas vazias não contam.
  const TOKEN = /\/\/[^\n]*|'(?:[^'\\]+|\\['\\]?|'')*'?|"(?:[^"\\]+|\\["\\]?|"")*"?|\n|[\p{L}\p{N}_]+|[<>=!]+|\S/gu;
  function tokens(text) {
    const out = [];
    for (const m of text.matchAll(TOKEN)) {
      const line = m[0] === "\n";
      if (line && (!out.length || out.at(-1).text === "\n")) continue;
      out.push({text: m[0].startsWith("//") ? m[0].trimEnd() : m[0], from: m.index, to: m.index + m[0].length});
    }
    if (out.at(-1)?.text === "\n") out.pop();
    return out;
  }
  const same = (a, b) => a.length === b.length && a.every((t, i) => t.text === b[i].text);
  const sameCode = (a, b) => same(tokens(a), tokens(b));
  function frames(win) {
    const list = [], queue = [win];
    while (queue.length && list.length < 80) {
      const current = queue.shift();
      try {
        if (!current.document?.documentElement) continue;
        list.push(current);
        for (let i = 0; i < current.frames.length; i++) queue.push(current.frames[i]);
      } catch {} // Outra origem.
    }
    return list;
  }
  function outermost(win) {
    for (let i = 0; i < 15; i++) {
      try { if (win === win.parent) break; void win.parent.document; win = win.parent; } catch { break; }
    }
    return win;
  }
  function visible(el) {
    const win = el.ownerDocument?.defaultView;
    return !!win && el.isConnected && el.getClientRects().length > 0 && win.getComputedStyle(el).visibility === "visible";
  }
  const ours = el => !!el.closest?.(".seide-cover,.seide");
  function textNodes(el) {
    const out = [], walk = node => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) out.push(child);
        else if (child.nodeType === 1 && !SKIP.has(child.tagName) && !child.hidden && child.style?.display !== "none" && !ours(child)) walk(child);
      }
    };
    walk(el);
    return out;
  }
  // Texto como aparece na tela, com as quebras de <br> e blocos, e a posição de cada nó.
  function screenText(box) {
    const win = box.ownerDocument.defaultView, cache = new Map(), nodes = [];
    let text = "";
    const look = (el, pre) => {
      const key = [el.tagName, el.className, el.getAttribute("style"), pre].join("|");
      if (!cache.has(key)) {
        const css = win.getComputedStyle(el);
        cache.set(key, {hidden: css.display === "none", block: !/^(inline|contents|table-cell)/.test(css.display), pre: /^(pre|break-spaces)/.test(css.whiteSpace)});
      }
      return cache.get(key);
    };
    const walk = (node, pre) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          nodes.push({node: child, from: text.length});
          text += pre ? child.data : child.data.replace(/[\r\n\t]/g, " ");
        } else if (child.nodeType === 1 && !SKIP.has(child.tagName)) {
          if (child.tagName === "BR") { text += "\n"; continue; }
          const css = look(child, pre);
          if (css.hidden) continue;
          if (css.block) text += "\n";
          walk(child, css.pre);
          if (css.block) text += "\n";
        }
      }
    };
    walk(box, look(box, false).pre);
    return {text, nodes};
  }
  // A tela pode desenhar um espaço comum como NBSP. O contrário não vale: perderia um caractere da fórmula.
  const drawn = (screen, code) => screen.length === code.length && code.every((t, i) =>
    screen[i].text === t.text || screen[i].text.replace(/\u00a0/g, " ") === t.text);
  const shows = (box, code) => drawn(tokens(screenText(box).text), tokens(code));
  // Elementos cujo texto inteiro parece a fórmula, ainda sem comparar espaços e linhas.
  function candidates(win, code, source) {
    const goal = dense(code), found = new Set();
    if (!goal) return [];
    for (const {document: doc} of frames(win)) {
      if (!doc.body) continue;
      const nodes = textNodes(doc.body), start = nodes.filter(n => { const t = dense(n.data); return t && goal.startsWith(t); });
      for (const node of start) {
        if ([...found].some(el => el.contains(node))) continue;
        for (let el = node.parentElement; el && !el.contains(source); el = el.parentElement) {
          const text = dense(textNodes(el).map(n => n.data).join(""));
          if (text === goal) { if (visible(el)) found.add(el); break; }
          if (!goal.startsWith(text)) break;
        }
      }
    }
    return [...found];
  }
  // Só vale se for único e mostrar exatamente a fórmula.
  function representation(win, code, source) {
    const found = candidates(win, code, source);
    return found.length === 1 && shows(found[0], code) ? found[0] : null;
  }
  const marked = el => ["onclick", "ondblclick", "onmousedown", "onmouseup"].some(a => el.hasAttribute(a)) ||
    el.tagName === "BUTTON" || (el.tagName === "A" && el.hasAttribute("href")) || /^(button|link)$/.test(el.getAttribute("role") || "");
  // Elemento da chamada que começa em "from". A n-ésima unidade da fórmula é a n-ésima da
  // tela, então funções repetidas, aninhadas e citadas em literais não se confundem.
  function callElement(box, code, from) {
    const view = screenText(box), shown = tokens(view.text), mine = tokens(code);
    if (!drawn(shown, mine)) return null;
    const place = new Map(mine.map((t, i) => [t.from, i]));
    const calls = root.SELanguage.calls(code).map(c => ({...c, at: shown[place.get(c.from)]}));
    const owner = call => {
      const parts = view.nodes.filter(n => n.from < call.at.to && n.from + n.node.length > call.at.from).map(n => n.node);
      const range = box.ownerDocument.createRange();
      range.setStart(parts[0], 0); range.setEnd(parts.at(-1), parts.at(-1).length);
      let el = range.commonAncestorContainer;
      if (el.nodeType !== 1) el = el.parentElement;
      // Elemento dedicado ao nome: o mesmo alvo de um clique do usuário (os manipuladores podem estar acima).
      if (el !== box && dense(el.textContent) === call.name) return el;
      for (; el && el !== box && box.contains(el); el = el.parentElement) if (marked(el)) return el;
      return null;
    };
    const call = calls.find(c => c.from === from), el = call?.at && owner(call);
    if (!el) return null;
    // Se o mesmo elemento também responde por outra chamada, o clique seria ambíguo.
    const inside = view.nodes.filter(n => el.contains(n.node)), first = inside[0].from, end = inside.at(-1).from + inside.at(-1).node.length;
    return calls.some(c => c !== call && c.at.from >= first && c.at.from < end && owner(c) === el) ? null : el;
  }

  // Comandos da ribbon, pelo rótulo visível
  const LABELS = {
    save: ["salvar", "gravar", "save", "guardar"],
    saveExit: ["salvar e sair", "gravar e sair", "save and exit", "guardar y salir"],
    validate: ["verificar erros", "verificar erro", "verificação de erros", "verificar se há erros", "check for errors", "verificar errores"]
  };
  const label = text => (text || "").replace(/\s+/g, " ").replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
  function command(win, kind, box) {
    const units = new Map(), all = LABELS[kind];
    const plain = el => label(textNodes(el).map(n => n.data).join(" "));
    for (const {document: doc} of frames(win)) for (const el of doc.querySelectorAll("a,button,input,img,td,li,div,span,nobr,label,[title],[onclick]")) {
      if (el.childElementCount > 12 || el.textContent.length > 200 || box?.contains(el) || ours(el) || !visible(el)) continue;
      const names = [el.title, el.alt, el.getAttribute("aria-label"), /^(button|submit|image)$/.test(el.type) ? el.value : ""].map(label);
      if (!names.some(n => all.includes(n)) && !all.includes(plain(el))) continue;
      // Ícone e legenda do mesmo botão contam uma vez.
      let unit = el;
      while (unit.parentElement && unit.parentElement !== doc.body && ["", ...all].includes(plain(unit.parentElement))) unit = unit.parentElement;
      const active = el.closest("a[href],button,[onclick],[onmousedown],[onmouseup],[role=button]");
      units.set(unit, active && unit.contains(active) ? active : units.get(unit) || [unit, ...unit.querySelectorAll("*")].find(marked) || el);
    }
    const list = [...new Set(units.values())];
    return list.length === 1 && !list[0].disabled ? list[0] : null;
  }

  // Somente texto: leitura e escrita no textarea original
  function nativeTextarea(source, events = ["input", "change"]) {
    const current = () => {
      // O SESuite pode trocar o elemento por outro com a mesma identidade.
      if (!source.isConnected && (source.id || source.name)) {
        const twins = [...source.ownerDocument.querySelectorAll("textarea")].filter(e => e.id === source.id && e.name === source.name);
        if (twins.length === 1) source = twins[0];
      }
      if (!source.isConnected || !source.ownerDocument.defaultView || source.disabled || source.readOnly) throw new Error("Editor original indisponível. Seu código continua aqui; copie-o antes de fechar.");
      return source;
    };
    const fire = type => {
      const win = current().ownerDocument.defaultView;
      const Type = type.startsWith("key") ? win.KeyboardEvent : type === "blur" ? win.FocusEvent : win.Event;
      source.dispatchEvent(new Type(type, {bubbles: type !== "blur"}));
    };
    return {
      fire, current,
      read: () => current().value,
      write(code) {
        const el = current();
        if (el.maxLength >= 0 && code.length > el.maxLength) throw new Error("Limite do editor original.");
        Object.getOwnPropertyDescriptor(el.ownerDocument.defaultView.HTMLTextAreaElement.prototype, "value").set.call(el, code);
        for (const type of events) fire(type);
      }
    };
  }

  // Editor completo: texto + representação + diálogos + ribbon
  const STEPS = [["keydown", "keypress", "input", "keyup"], ["change"], ["blur"]]; // digitação, depois saída do campo
  const ANSWER_MS = 4000; // Depois disso o resultado de um comando é desconhecido, nunca sucesso.
  function nativeEditor(source) {
    const events = [...STEPS[0]];              // cresce até o evento que o SESuite realmente escuta
    const text = nativeTextarea(source, events), win = editorSurface(source).defaultView;
    let learned = 0, box = null, observer = null, redraws = 0;
    let pending = null, confirmed = null; // Redesenhos na última escrita; última fórmula conferida na tela.
    // A referência já verificada evita percorrer a página de novo.
    const locate = code => box?.isConnected && visible(box) && shows(box, code) ? box : representation(win, code, text.current());
    function remember(el) {
      if (el === box) return;
      box = el;
      observer?.disconnect();
      observer = new MutationObserver(() => { redraws++; });
      observer.observe(el, {childList: true, characterData: true, subtree: true});
    }
    // A tela mostra este código e foi redesenhada depois da última escrita?
    function updated(code) {
      if (observer?.takeRecords().length) redraws++;
      const changed = redraws !== pending;
      if (!tokens(code).length) return pending === null || !!box && (!box.isConnected || changed && !tokens(screenText(box).text).length);
      const el = locate(code);
      if (!el) return false;
      // Digitar e desfazer rápido pode não redesenhar nada: a tela ainda é a última conferida.
      const fresh = pending === null || changed || el !== box || confirmed?.code === code && confirmed.redraws === redraws;
      remember(el);
      return fresh;
    }
    function page(command) {
      let state = null;
      const receive = e => { state = JSON.parse(e.detail); };
      root.addEventListener("seide:state", receive);
      root.dispatchEvent(new CustomEvent("seide:page", {detail: command}));
      root.removeEventListener("seide:state", receive);
      return state;
    }
    // Camadas flutuantes com controles: é assim que um diálogo interno aparece. Avisos e dicas não contam.
    function layers() {
      const out = [];
      for (const w of frames(outermost(win))) for (const el of w.document.querySelectorAll("dialog[open],[role=dialog],iframe,div,table,form,section")) {
        if (box?.contains(el) || ours(el) || !["fixed", "absolute"].includes(w.getComputedStyle(el).position) || !visible(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= 100 && r.height >= 40 && r.right > 0 && r.bottom > 0 &&
          (el.matches("dialog,iframe,[role=dialog]") || el.querySelector("input:not([type=hidden]),select,textarea,button,iframe,[role=button]"))) out.push(el);
      }
      return out;
    }
    const messages = () => new Set(frames(win).filter(w => w.document.body).flatMap(w =>
      textNodes(w.document.body).filter(n => n.data.trim() && !box?.contains(n) && visible(n.parentElement)).map(n => n.data.trim())));
    // Só relê a página quando algo mudou nela (ou a cada meio segundo, para frames novos).
    function pageChanges() {
      const seen = new Map();
      let dirty = true, last = 0;
      return {
        take() {
          for (const {document: doc} of frames(outermost(win))) if (!seen.has(doc)) {
            const watcher = new MutationObserver(() => { dirty = true; });
            watcher.observe(doc, {childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden", "open"]});
            seen.set(doc, watcher);
            dirty = true;
          }
          if (!dirty && performance.now() - last < 500) return false;
          dirty = false; last = performance.now();
          return true;
        },
        stop() { for (const watcher of seen.values()) watcher.disconnect(); }
      };
    }

    // Um clique no elemento real e espera do que ele abrir. Não repete o clique em nenhum caso.
    async function act(el, dialog) {
      const before = text.read(), known = new Set(layers()), said = dialog ? null : messages(), dom = pageChanges();
      let open = [], news = [], resumed = false, hidden = false;
      const resume = () => { resumed = true; }, field = text.current();
      const scan = () => {
        if (dom.take()) {
          open = layers().filter(x => !known.has(x));
          if (said) news = [...messages()].filter(t => !said.has(t));
        }
        return open;
      };
      try {
        el.setAttribute("data-seide-press", "");
        if (!page("press")?.pressed) return {ok: false, error: "O elemento original não pôde ser acionado."};
        const shown = await until(() => {
          const s = page("poll");
          return s.opened || s.blocked || s.alerts.length || scan().length || news.length || text.read() !== before;
        }, ANSWER_MS);
        if (page("poll").blocked && !open.length) return {ok: false, error: "O navegador bloqueou a janela do SESuite. Permita pop-ups para este endereço e tente de novo."};
        if (!shown) return dialog ? {ok: false, error: "O SESuite não abriu a janela desta função."} : {ok: false, status: "unknown", message: ""};
        // Termina quando não há janela aberta e o texto fica parado: a resposta pode chegar
        // depois que a janela fecha, ou uma janela pode abrir outra.
        for (let last = text.read(), quiet = performance.now(), beside = null; performance.now() - quiet < 600; await wait(100)) {
          // Quando o clique abre um popup, ele é o diálogo. Camadas que já estavam abertas ao lado dele
          // (ajuda, barra de ferramentas) deixam de ser esperadas quando ele fecha; as que surgirem depois
          // continuam sendo, assim como um diálogo interno ou um popup que fique aberto o tempo que for.
          const alive = page("poll").alive;
          if (alive && !beside) beside = new Set(scan());
          else if (!alive && beside) { for (const x of beside) known.add(x); open = open.filter(x => !known.has(x)); beside = null; }
          // A janela interna ficaria atrás da IDE: a IDE dá lugar ao fundo do tema e ao diálogo até ele fechar.
          // Clicar no fundo (antes, no campo original) volta à IDE.
          if (scan().length && !hidden) {
            hidden = true; api.cover?.reveal(() => open, resume);
            field.addEventListener("pointerdown", resume, {once: true});
          }
          const now = text.read(); // Interrompe se o editor original foi fechado.
          if (now !== last || !resumed && (open.length || alive)) quiet = performance.now();
          last = now;
        }
        if (dialog) return {ok: true, cancelled: text.read() === before};
        scan();
        const {alerts} = page("poll"), message = news.join(" · ").slice(0, 300);
        // "Linha - N" é como o compilador do SESuite recusa (sesuite-mcp, rules.py).
        if ([message, ...alerts.map(a => a.text)].some(t => /Linha\s*-\s*\d+/i.test(t))) return {ok: false, status: "refused", message};
        if (alerts.some(a => a.declined)) return {ok: false, status: "cancelled", message};
        return {ok: true, status: "answered", message};
      } finally {
        el.removeAttribute("data-seide-press");
        page("release");
        dom.stop();
        field.removeEventListener("pointerdown", resume);
        if (hidden) api.cover?.show();
      }
    }
    async function press(kind) {
      const el = command(win, kind, box);
      return el ? act(el, false) : {ok: false, error: "Comando original não identificado."};
    }

    const api = {
      cover: null, // definido pela IDE ao abrir
      read: text.read,
      write(code) {
        const previous = text.read(), el = !box && tokens(previous).length ? locate(previous) : null;
        if (el) remember(el);
        if (observer?.takeRecords().length) redraws++;
        pending = redraws;
        text.write(code);
      },
      // O evento que atualiza a representação não é documentado. Dispara do mais simples
      // ao mais completo e guarda o que funcionou, sempre conferindo o resultado na tela.
      async confirm(code) {
        let ok = await until(() => updated(code), 250);
        for (let step = 0; !ok && step < STEPS.length; step++) {
          for (const type of STEPS[step]) text.fire(type);
          ok = await until(() => updated(code), 350);
          if (ok && step > learned) { learned = step; events.splice(0, events.length, ...STEPS.slice(0, step + 1).flat()); }
        }
        ok = ok || !!await until(() => updated(code), 600);
        if (ok) { pending = null; confirmed = {code, redraws}; }
        return ok;
      },
      async dialog({from}) {
        const code = text.read(), view = locate(code), el = view && callElement(view, code, from);
        return el ? act(el, true) : {ok: false, error: "Esta ocorrência não foi identificada com certeza no editor original."};
      },
      save: exit => press(exit ? "saveExit" : "save"),
      validate: () => press("validate"),
      // O que falta para a IDE poder assumir a tela com segurança.
      async ready(ms = 3000) {
        const missing = () => {
          const code = text.read(), el = tokens(code).length ? locate(code) : null, list = [];
          if (el) { remember(el); confirmed = {code, redraws}; }
          if (tokens(code).length && !el) list.push("representação da fórmula");
          if (!command(win, "save", box)) list.push("botão Salvar");
          return list;
        };
        await until(() => !missing().length, ms, 200);
        return missing();
      },
      has: kind => !!command(win, kind, box),
      diagnose: () => diagnose(win, text.current(), text.read(), box, learned),
      dispose() { observer?.disconnect(); }
    };
    return api;
  }

  function ancestors(win) {
    const list = [];
    try {
      for (let i = 0; i < 15; i++) {
        list.push(win.location.pathname.split("/").slice(-3).join("/") + (win.document.body?.tagName === "FRAMESET" ? " (frameset)" : ""));
        if (win === win.parent) break;
        win = win.parent;
      }
    } catch { list.push("(outra origem)"); }
    return list;
  }
  // Diagnóstico local: só estrutura. Sem texto da regra, valores de URL ou literais.
  function diagnose(win, source, code, box, learned) {
    const mask = s => s.replace(/(['"]).*?\1/g, "'…'").replace(/\d+/g, "0").slice(0, 160);
    const name = el => el.tagName.toLowerCase() + (el.id ? "#" + mask(el.id) : "") + (typeof el.className === "string" && el.className ? "." + mask(el.className.trim()).replace(/\s+/g, ".") : "");
    const names = new Set(root.SELanguage.calls(code).map(c => c.name)), known = Object.values(LABELS).flat();
    return {
      fonte: name(source), representacao: box ? name(box) : null,
      // Mesmo texto, mas espaços, linhas ou literais diferentes: ajuda a entender um ORIG.
      representacaoParecida: box ? [] : candidates(win, code, source).map(name),
      janela: ancestors(source.ownerDocument.defaultView),
      evento: STEPS[learned].join("+"), chamadas: root.SELanguage.calls(code).length,
      comandos: Object.fromEntries(Object.keys(LABELS).map(k => [k, !!command(win, k)])),
      frames: frames(win).map(w => {
        const url = new URL(w.location.href, "http://local");
        return {
          caminho: url.pathname.split("/").slice(-3).join("/"), parametros: [...url.searchParams.keys()],
          textareas: [...w.document.querySelectorAll("textarea")].filter(x => !ours(x)).slice(0, 20).map(x => name(x) + (visible(x) ? "" : " (oculto)")),
          interativos: [...w.document.querySelectorAll("*")].filter(x => !ours(x) && (marked(x) || names.has(dense(x.textContent)) )).slice(0, 80).map(x => {
            const t = dense(x.textContent || ""), events = [...x.attributes].filter(a => a.name.startsWith("on") || (a.name === "href" && /^javascript:/i.test(a.value)));
            return name(x) + (names.has(t) ? " função:" + t : known.includes(label(x.textContent || x.title || x.alt)) ? " rótulo:" + label(x.textContent || x.title || x.alt) : "") +
              events.map(a => " " + a.name + "=" + mask(a.value)).join("");
          })
        };
      })
    };
  }

  const api = {Bridge, sameCode, ruleKey, findSource, nativeTextarea, nativeEditor, editorSurface, coverEditor, representation, callElement, command};
  root.SEBridge = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
