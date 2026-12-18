(function (root) {
  "use strict";
  class Bridge {
    constructor(native, editor) {
      this.native = native;
      this.editor = editor;
      this.baseline = native.read();
      if (typeof this.baseline !== "string") throw new Error("Código nativo indisponível.");
      if (editor.read() !== this.baseline) throw new Error("Estado inicial divergente.");
      this.busy = false;
    }
    async sync() {
      const code = this.editor.read();
      if (this.native.read() !== this.baseline) throw new Error("O editor original mudou. Código preservado.");
      if (code !== this.baseline) {
        await this.native.write(code);
        if (this.native.read() !== code) throw new Error("A sincronização não foi confirmada. Código preservado.");
        this.baseline = code;
      }
      return code;
    }
    async run(action, argument) {
      if (this.busy) return {ok:false, error:"Operação em andamento."};
      if (typeof this.native[action] !== "function" || !["save","validate","dialog","return"].includes(action))
        return {ok:false, error:"Comando nativo não identificado."};
      this.busy = true;
      try {
        this.editor.lock(true);
        const code = await this.sync();
        const result = await this.native[action](argument);
        if (action === "dialog" && result?.ok && !result.cancelled) {
          const next = this.native.read();
          if (typeof next !== "string") throw new Error("Resposta do diálogo inválida.");
          if (next !== code) this.editor.write(next);
          this.baseline = next;
        } else if (this.native.read() !== code) {
          throw new Error("O documento nativo divergiu durante a operação.");
        }
        if (!result?.ok) return {ok:false, error:result?.error || "Operação não confirmada."};
        return result;
      } catch (e) {
        return {ok:false, error:e.message || String(e)};
      } finally {
        try { this.editor.lock(false); } finally { this.busy = false; }
      }
    }
  }
  function findSource(doc = document) {
    const nodes = [...doc.querySelectorAll("textarea")].filter(e =>
      !e.disabled && !e.readOnly && e.getClientRects().length &&
      doc.defaultView.getComputedStyle(e).visibility === "visible" &&
      !e.closest(".monaco-editor,.CodeMirror,.cm-editor,.ace_editor"));
    const named=nodes.filter(e=>/^(formula|txformula|preEditor_tx)$/i.test(e.id)||/^(formula|txformula|preEditor_tx)$/i.test(e.name));
    const candidates=named.length?named:nodes;
    return candidates.length===1?candidates[0]:null;
  }
  function nativeTextarea(source) {
    const check = () => {
      if (!source.isConnected || !source.ownerDocument.defaultView || source.disabled || source.readOnly) throw new Error("Editor original indisponível.");
    };
    return {
      read() { check(); return source.value; },
      write(code) {
        check();
        if (source.maxLength >= 0 && code.length > source.maxLength) throw new Error("Limite do editor original.");
        const win = source.ownerDocument.defaultView;
        const set = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, "value").set;
        set.call(source, code);
        source.dispatchEvent(new win.Event("input", {bubbles:true}));
        source.dispatchEvent(new win.Event("change", {bubbles:true}));
      },
      async return() { check(); return {ok:true}; }
    };
  }
  const api = {Bridge, findSource, nativeTextarea};
  root.SEBridge = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
