// Única parte que roda no mundo da página (MAIN). Aciona o elemento nativo já
// escolhido pela ponte e informa se o SESuite abriu janela ou alerta.
// Precisa ser MAIN porque links "javascript:" não executam a partir do mundo isolado.
(() => {
  "use strict";
  if (window.__seidePage) return;
  window.__seidePage = true;
  let opened = [], alerts = 0, restore = [];
  function frames() {
    const list = [], queue = [window.top];
    while (queue.length && list.length < 80) {
      const win = queue.shift();
      try {
        void win.document;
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
    release(); opened = []; alerts = 0;
    for (const win of frames()) for (const name of ["open", "alert", "confirm", "prompt"]) {
      const original = win[name];
      const wrapped = function (...args) {
        const result = Reflect.apply(original, this === undefined ? win : this, args);
        if (name !== "open") alerts++;
        else if (result) opened.push(result);
        return result;
      };
      win[name] = wrapped;
      restore.push(() => { if (win[name] === wrapped) win[name] = original; });
    }
  }
  function press() {
    const targets = frames().flatMap(win => [...win.document.querySelectorAll("[data-seide-press]")]);
    for (const el of targets) el.removeAttribute("data-seide-press");
    if (targets.length !== 1) return false;
    const [el] = targets, win = el.ownerDocument.defaultView, box = el.getBoundingClientRect();
    const init = {bubbles: true, cancelable: true, composed: true, view: win, button: 0, detail: 1,
      clientX: box.left + box.width / 2, clientY: box.top + box.height / 2};
    watch();
    for (const type of ["mousedown", "mouseup", "click"]) el.dispatchEvent(new win.MouseEvent(type, init));
    if (el.ondblclick) el.dispatchEvent(new win.MouseEvent("dblclick", {...init, detail: 2}));
    return true;
  }
  window.addEventListener("seide:page", e => {
    const pressed = e.detail === "press" && press();
    if (e.detail === "release") release();
    const alive = opened.filter(win => { try { return !win.closed; } catch { return false; } }).length;
    window.dispatchEvent(new CustomEvent("seide:state", {detail: JSON.stringify({pressed, opened: opened.length, alive, alerts})}));
  });
})();
