// Única parte que roda no mundo da página (MAIN). Aciona o elemento nativo já
// escolhido pela ponte e informa se o SESuite abriu janela ou alerta.
// Precisa ser MAIN porque links "javascript:" não executam a partir do mundo isolado.
(() => {
  "use strict";
  if (window.__seidePage) return;
  window.__seidePage = true;
  let opened = [], blocked = 0, alerts = [], restore = [];
  // Só a árvore de mesma origem em volta desta janela; um ancestral inacessível não impede o resto.
  function frames() {
    let top = window;
    try { while (top !== top.parent && top.parent.document) top = top.parent; } catch {}
    const list = [], queue = [top];
    while (queue.length && list.length < 80) {
      const win = queue.shift();
      try {
        void win.document.body;
        list.push(win);
        for (let i = 0; i < win.frames.length; i++) queue.push(win.frames[i]);
      } catch {} // Outra origem.
    }
    return list;
  }
  function release() {
    for (const undo of restore) try { undo(); } catch {}
    restore = [];
  }
  function watch() {
    release(); opened = []; blocked = 0; alerts = [];
    for (const win of frames()) for (const name of ["open", "alert", "confirm", "prompt"]) {
      const own = Object.getOwnPropertyDescriptor(win, name), original = win[name];
      const wrapped = function (...args) {
        const result = Reflect.apply(original, this === undefined ? win : this, args);
        if (name === "open") result ? opened.push(result) : blocked++;
        else alerts.push({text: String(args[0] ?? "").slice(0, 300), declined: name !== "alert" && (result === false || result === null)});
        return result;
      };
      win[name] = wrapped;
      restore.push(() => {
        if (win[name] !== wrapped) return; // O SESuite trocou a função: a dele fica.
        if (own) Object.defineProperty(win, name, own); else delete win[name];
      });
    }
  }
  // Uma ação por pedido: um clique simples. Duplo clique só quando é o único que o elemento aceita.
  function gesture(el) {
    for (let node = el; node && node !== node.ownerDocument.body; node = node.parentElement) {
      if (node.onclick || node.onmousedown || node.onmouseup || node.matches("a[href],button")) break;
      if (node.ondblclick) return ["dblclick"];
    }
    return ["mousedown", "mouseup", "click"];
  }
  function press() {
    const targets = frames().flatMap(win => [...win.document.querySelectorAll("[data-seide-press]")]);
    for (const el of targets) el.removeAttribute("data-seide-press");
    if (targets.length !== 1) return false;
    const [el] = targets, win = el.ownerDocument.defaultView, box = el.getBoundingClientRect();
    watch();
    for (const type of gesture(el)) el.dispatchEvent(new win.MouseEvent(type, {bubbles: true, cancelable: true, composed: true, view: win,
      button: 0, detail: type === "dblclick" ? 2 : 1, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2}));
    return true;
  }
  window.addEventListener("seide:page", e => {
    let pressed = false;
    if (e.detail === "press") try { pressed = press(); } catch { release(); }
    if (e.detail === "release") release();
    const alive = opened.filter(win => { try { return !win.closed; } catch { return false; } }).length;
    window.dispatchEvent(new CustomEvent("seide:state", {detail: JSON.stringify({pressed, opened: opened.length, blocked, alive, alerts})}));
  });
  // Se esta janela recarrega no meio de um comando, as outras voltam ao normal.
  window.addEventListener("pagehide", release);
})();
