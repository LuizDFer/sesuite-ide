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

  // Sincronização. "baseline" é o último texto igual nos dois lados.
  class Bridge {
    constructor(native, editor) {
      this.native = native;
      this.editor = editor;
      this.baseline = native.read();
      if (typeof this.baseline !== "string") throw new Error("Código nativo indisponível.");
      if (editor.read() !== this.baseline) throw new Error("Estado inicial divergente.");
      this.busy = false;
    }
    // CodeMirror -> SESuite. Nunca sobrescreve uma mudança que veio do original.
    push() {
      const code = this.editor.read();
      if (this.native.read() !== this.baseline) throw new Error("O editor original mudou. Código preservado.");
      if (code !== this.baseline) {
        this.native.write(code);
        if (this.native.read() !== code) throw new Error("A sincronização não foi confirmada. Código preservado.");
        this.baseline = code;
      }
      return code;
    }
    // SESuite -> CodeMirror. Devolve "" (nada), "pulled" ou "conflict" (os dois lados mudaram).
    pull() {
      const next = this.native.read();
      if (next === this.baseline) return "";
      const conflict = this.editor.read() !== this.baseline && this.editor.read() !== next;
      if (this.editor.read() !== next) this.editor.write(next);
      this.baseline = next;
      return conflict ? "conflict" : "pulled";
    }
    async run(action, argument) {
      if (this.busy) return {ok: false, error: "Operação em andamento."};
      if (!["save", "validate", "dialog"].includes(action) || typeof this.native[action] !== "function")
        return {ok: false, error: "Comando nativo não identificado."};
      this.busy = true;
      try {
        this.editor.lock(true);
        const code = this.push();
        if (this.native.confirm && !await this.native.confirm(code))
          return {ok: false, unconfirmed: true, error: "O SESuite não atualizou a representação da fórmula."};
        if (this.native.read() !== code) throw new Error("O documento nativo divergiu durante a operação.");
        const result = await this.native[action](argument);
        if (action === "dialog" && result?.ok && !result.cancelled) {
          const next = this.native.read();
          if (typeof next !== "string") throw new Error("Resposta do diálogo inválida.");
          if (next !== code) this.editor.write(next);
          this.baseline = next;
        } else if (this.native.read() !== code) {
          throw new Error("O documento nativo divergiu durante a operação.");
        }
        if (!result?.ok) return {ok: false, error: result?.error || "Operação não confirmada."};
        return result;
      } catch (e) {
        return {ok: false, error: e.message || String(e)};
      } finally {
        try { this.editor.lock(false); } finally { this.busy = false; }
      }
    }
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
  // Documento mais externo que ainda é o editor de regras, nunca a aplicação em volta.
  function editorSurface(source) {
    let doc = source.ownerDocument, current = doc.defaultView;
    for (let depth = 0; depth < 15; depth++) {
      try {
        if (!current || current === current.parent) break;
        current = current.parent;
        if (/\/generic\/gn_editor(?:\/|$)/i.test(new URL(current.location.href).pathname)) doc = current.document;
      } catch { break; }
    }
    return doc;
  }
  // Cobertura não modal. showModal() deixaria inerte todo o editor original, inclusive
  // os diálogos dele; popover manual fica na mesma camada superior sem bloquear nada.
  function coverEditor(shell, doc) {
    const frame = doc.createElement("div");
    frame.className = "seide-cover";
    frame.popover = "manual";
    for (const [key, value] of Object.entries({position: "fixed", inset: "0", width: "100vw", height: "100vh", "max-width": "none", "max-height": "none", margin: "0", padding: "0", border: "0", background: "transparent", overflow: "hidden"}))
      frame.style.setProperty(key, value, "important");
    frame.append(shell);
    // Teclas digitadas na IDE não disparam atalhos do documento original.
    for (const type of ["keydown", "keypress", "keyup", "input", "paste", "cut", "copy"])
      frame.addEventListener(type, e => e.stopPropagation());
    (doc.body?.tagName === "BODY" ? doc.body : doc.documentElement).append(frame);
    try { frame.showPopover(); } catch (e) { frame.remove(); throw e; }
    return {remove: () => frame.remove(), hide: () => frame.hidePopover(), show: () => frame.showPopover()};
  }

  // Leitura da representação nativa
  const SKIP = new Set(["TEXTAREA", "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SELECT", "INPUT", "TITLE"]);
  const dense = text => text.replace(/\s+/g, "");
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
  // Elemento cujo texto inteiro é a fórmula (sem contar espaços). Só vale se for único.
  function representation(win, code, source) {
    const goal = dense(code), found = new Set();
    if (!goal) return null;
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
    return found.size === 1 ? [...found][0] : null;
  }
  const marked = el => ["onclick", "ondblclick", "onmousedown", "onmouseup"].some(a => el.hasAttribute(a)) ||
    el.tagName === "BUTTON" || (el.tagName === "A" && el.hasAttribute("href")) || /^(button|link)$/.test(el.getAttribute("role") || "");
  // Elemento clicável da chamada que começa em "from". A posição é mapeada contando
  // caracteres que não são espaço, então funções repetidas e aninhadas não se confundem.
  function callElement(box, code, from) {
    const nodes = textNodes(box), starts = [], calls = [];
    let total = 0, last = 0;
    for (const node of nodes) { starts.push(total); total += dense(node.data).length; }
    total = 0;
    for (const call of root.SELanguage.calls(code)) {
      total += dense(code.slice(last, call.from)).length;
      last = call.from;
      calls.push({...call, at: total});
    }
    const owner = call => {
      const end = call.at + call.name.length;
      const parts = nodes.filter((n, i) => starts[i] < end && starts[i] + dense(n.data).length > call.at);
      if (!parts.length) return null;
      const skip = call.at - starts[nodes.indexOf(parts[0])];
      if (parts.map(n => dense(n.data)).join("").slice(skip, skip + call.name.length) !== call.name) return null;
      const range = box.ownerDocument.createRange();
      range.setStart(parts[0], 0); range.setEnd(parts.at(-1), parts.at(-1).length);
      let el = range.commonAncestorContainer;
      if (el.nodeType !== 1) el = el.parentElement;
      for (let up = el; up && up !== box && box.contains(up); up = up.parentElement) if (marked(up)) return up;
      // Sem marcação própria, só um elemento dedicado ao nome pode receber o clique (delegação).
      return el !== box && dense(textNodes(el).map(n => n.data).join("")) === call.name ? el : null;
    };
    const call = calls.find(c => c.from === from), el = call && owner(call);
    if (!el) return null;
    // Se o mesmo elemento também responde por outra chamada, o clique seria ambíguo.
    const inside = textNodes(el), first = starts[nodes.indexOf(inside[0])], end = first + dense(inside.map(n => n.data).join("")).length;
    return calls.some(c => c !== call && c.at >= first && c.at < end && owner(c) === el) ? null : el;
  }

  // Comandos da ribbon, pelo rótulo visível
  const LABELS = {
    save: ["salvar", "gravar", "save", "guardar"],
    saveExit: ["salvar e sair", "gravar e sair", "save and exit", "guardar y salir"],
    validate: ["verificar erros", "verificar erro", "verificação de erros", "verificar se há erros", "check for errors", "verificar errores"]
  };
  const label = text => (text || "").replace(/\s+/g, " ").replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
  function command(win, kind) {
    const units = new Map(), all = LABELS[kind];
    const plain = el => label(textNodes(el).map(n => n.data).join(" "));
    for (const {document: doc} of frames(win)) for (const el of doc.querySelectorAll("a,button,input,img,td,li,div,span,nobr,label,[title],[onclick]")) {
      if (ours(el) || el.childElementCount > 12 || !visible(el)) continue;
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
    const check = () => {
      if (!source.isConnected || !source.ownerDocument.defaultView || source.disabled || source.readOnly) throw new Error("Editor original indisponível.");
    };
    const fire = type => {
      const win = source.ownerDocument.defaultView;
      const Type = type.startsWith("key") ? win.KeyboardEvent : type === "blur" ? win.FocusEvent : win.Event;
      source.dispatchEvent(new Type(type, {bubbles: type !== "blur"}));
    };
    return {
      fire,
      read() { check(); return source.value; },
      write(code) {
        check();
        if (source.maxLength >= 0 && code.length > source.maxLength) throw new Error("Limite do editor original.");
        Object.getOwnPropertyDescriptor(source.ownerDocument.defaultView.HTMLTextAreaElement.prototype, "value").set.call(source, code);
        for (const type of events) fire(type);
      }
    };
  }

  // Editor completo: texto + representação + diálogos + ribbon
  const STEPS = [["keydown", "keypress", "input", "keyup"], ["change"], ["blur"]]; // digitação, depois saída do campo
  function nativeEditor(source) {
    const events = [...STEPS[0]];              // cresce até o evento que o SESuite realmente escuta
    const text = nativeTextarea(source, events), win = editorSurface(source).defaultView;
    let learned = 0, box = null, written = false, changed = false, observer = null;
    const locate = code => representation(win, code, source);
    function remember(el) {
      if (el === box) return;
      box = el;
      observer?.disconnect();
      observer = new MutationObserver(() => { changed = true; });
      observer.observe(el, {childList: true, characterData: true, attributes: true, subtree: true});
    }
    function updated(code) {
      const el = locate(code);
      if (!el) return false;
      const fresh = el !== box || changed || observer.takeRecords().length > 0;
      remember(el);
      return !written || fresh;
    }
    function page(commandName) {
      const view = source.ownerDocument.defaultView;
      let state = null;
      const receive = e => { state = JSON.parse(e.detail); };
      view.addEventListener("seide:state", receive);
      view.dispatchEvent(new view.CustomEvent("seide:page", {detail: commandName}));
      view.removeEventListener("seide:state", receive);
      return state;
    }
    // Camadas flutuantes visíveis: é assim que um diálogo interno aparece.
    function layers() {
      const out = [];
      for (const w of frames(outermost(win))) for (const el of w.document.querySelectorAll("dialog[open],[role=dialog],iframe,div,table,form,section")) {
        if (ours(el) || box?.contains(el) || !["fixed", "absolute"].includes(w.getComputedStyle(el).position) || !visible(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= 100 && r.height >= 40 && r.right > 0 && r.bottom > 0) out.push(el);
      }
      return out;
    }
    const messages = () => new Set(frames(win).filter(w => w.document.body).flatMap(w =>
      textNodes(w.document.body).filter(n => n.data.trim() && !box?.contains(n) && visible(n.parentElement)).map(n => n.data.trim())));

    // Clica no elemento real e espera o que ele abrir terminar.
    async function act(el, required) {
      const before = text.read(), known = new Set(layers()), said = messages();
      const fresh = () => layers().filter(x => !known.has(x));
      let resumed = false, hidden = false;
      const resume = () => { resumed = true; };
      el.setAttribute("data-seide-press", "");
      if (!page("press")?.pressed) { el.removeAttribute("data-seide-press"); return {ok: false, error: "O elemento original não pôde ser acionado."}; }
      try {
        const news = () => [...messages()].filter(t => !said.has(t));
        const shown = await until(() => { const s = page("poll"); return s.opened || s.alerts || fresh().length || text.read() !== before || (!required && news().length); }, required ? 4000 : 3000);
        if (!shown) return required ? {ok: false, error: "O SESuite não abriu a janela desta função."} : {ok: true, message: ""};
        for (;;) {
          const open = fresh();
          // A janela interna ficaria atrás da IDE: sai da frente até ela fechar.
          if (open.length && !hidden) {
            hidden = true; api.cover?.hide();
            source.addEventListener("pointerdown", resume, {once: true});
          }
          if (resumed) break;
          if (!open.length && !page("poll").alive && !await until(() => fresh().length || page("poll").alive, 400)) break;
          await wait(150);
          text.read(); // Interrompe se o editor original foi fechado.
        }
        let last = text.read();
        await until(() => { const now = text.read(), same = now === last; last = now; return same; }, 2000, 200);
        return {ok: true, cancelled: text.read() === before, message: required ? "" : news().join(" · ").slice(0, 300)};
      } finally {
        page("release");
        source.removeEventListener("pointerdown", resume);
        if (hidden) api.cover?.show();
      }
    }
    async function press(kind) {
      const el = command(win, kind);
      return el ? act(el, false) : {ok: false, error: "Comando original não identificado."};
    }

    const api = {
      cover: null, // definido pela IDE ao abrir
      read: text.read,
      write(code) {
        changed = false; observer?.takeRecords(); written = true;
        text.write(code);
      },
      // O evento que atualiza a representação não é documentado. Dispara do mais simples
      // ao mais completo e guarda o que funcionou, sempre conferindo o resultado na tela.
      async confirm(code) {
        if (!dense(code)) return true;
        let ok = await until(() => updated(code), 250);
        for (let step = 0; !ok && step < STEPS.length; step++) {
          for (const type of STEPS[step]) text.fire(type);
          ok = await until(() => updated(code), 350);
          if (ok && step > learned) { learned = step; events.splice(0, events.length, ...STEPS.slice(0, step + 1).flat()); }
        }
        // Todos os eventos disparados e o texto confere: a mudança foi só de espaços.
        ok = ok || !!await until(() => locate(code), 600);
        if (ok) written = false;
        return ok;
      },
      async dialog({from}) {
        const code = text.read(), el = box?.isConnected && locate(code) && callElement(locate(code), code, from);
        return el ? act(el, true) : {ok: false, error: "Esta ocorrência não foi identificada com certeza no editor original."};
      },
      save: exit => press(exit ? "saveExit" : "save"),
      validate: () => press("validate"),
      // O que falta para a IDE poder assumir a tela com segurança.
      async ready(ms = 3000) {
        const missing = () => {
          const code = text.read(), el = dense(code) ? locate(code) : null, list = [];
          if (el) remember(el);
          if (dense(code) && !el) list.push("representação da fórmula");
          if (!command(win, "save")) list.push("botão Salvar");
          return list;
        };
        await until(() => !missing().length, ms, 200);
        return missing();
      },
      has: kind => !!command(win, kind),
      diagnose: () => diagnose(win, source, text.read(), box, learned)
    };
    return api;
  }

  // Diagnóstico local: só estrutura. Sem texto da regra, valores de URL ou literais.
  function diagnose(win, source, code, box, learned) {
    const mask = s => s.replace(/(['"]).*?\1/g, "'…'").replace(/\d+/g, "0").slice(0, 160);
    const name = el => el.tagName.toLowerCase() + (el.id ? "#" + mask(el.id) : "") + (typeof el.className === "string" && el.className ? "." + mask(el.className.trim()).replace(/\s+/g, ".") : "");
    const names = new Set(root.SELanguage.calls(code).map(c => c.name)), known = Object.values(LABELS).flat();
    return {
      fonte: name(source), representacao: box ? name(box) : null,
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

  const api = {Bridge, findSource, nativeTextarea, nativeEditor, editorSurface, coverEditor, representation, callElement, command};
  root.SEBridge = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
