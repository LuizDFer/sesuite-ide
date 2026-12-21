// Catálogo do formulário, único para autocomplete e snippets (service worker).
// Origem: SESuite Autocomplete 0.2.0 / Smart Tools 0.5.0.
importScripts("catalog.js");

const CACHE_MS = 20 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const MAX_CATALOGS = 8;
const inflight = new Map();
const originBudget = new Map();
const originPattern = origin => { const url = new URL(origin); return url.protocol + "//" + url.hostname + "/*"; };
const cacheKey = (origin, revision) => "catalog:ide:v1:" + origin + "|" + revision;

// Captura única por revisão; consultas simultâneas aguardam a mesma promise.
function capture(tabId, frameId, origin, revision, manual = false) {
  const key = cacheKey(origin, revision);
  if (inflight.has(key)) return inflight.get(key);
  const task = captureOnce(tabId, frameId, origin, revision, manual).finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
}

async function captureOnce(tabId, frameId, origin, revision, manual) {
  const key = cacheKey(origin, revision), pattern = originPattern(origin);
  const current = await readCache(key), now = Date.now();
  if (!manual && current?.catalog && current.expiresAt > now) return refresh(tabId, frameId, origin, revision, key, current);
  if (current && now - current.attempt < COOLDOWN_MS) {
    if (current.catalog && current.expiresAt > now) return current;
    throw new Error("Aguarde um minuto entre capturas.");
  }

  // Sem autorização persistente do domínio: somente metadados já carregados na janela.
  const authorized = await chrome.permissions.contains({origins: [pattern]});
  await chrome.storage.session.set({[key]: {...current, attempt: now}});
  await trimCache();
  // Um orçamento de descoberta/exportação por origem a cada minuto; outras revisões tentam somente a fonte local.
  const budgetKey = "budget:" + origin;
  const persisted = (await chrome.storage.session.get(budgetKey))[budgetKey] || 0;
  const last = Math.max(persisted, originBudget.get(origin) || 0);
  const network = authorized && now - last >= COOLDOWN_MS;
  if (network) {
    originBudget.set(origin, now);
    await chrome.storage.session.set({[budgetKey]: now});
  }
  const [result] = await chrome.scripting.executeScript({
    target: {tabId, frameIds: [frameId]}, world: "MAIN",
    func: acquire, args: [revision, origin, network]
  });
  const {catalog, exported} = await normalize(result?.result, revision, current?.exported);
  if (authorized && !await chrome.permissions.contains({origins: [pattern]})) throw new Error("Permissão revogada.");
  const record = {attempt: Date.now(), expiresAt: Date.now() + CACHE_MS, catalog, exported};
  await chrome.storage.session.set({[key]: record});
  await trimCache();
  return record;
}

// Só o export (rede) fica em cache. O designer e o export já carregados na janela são relidos a cada
// uso, sem requisição: campo removido ou movido na mesma revisão aparece na hora.
async function refresh(tabId, frameId, origin, revision, key, current) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: {tabId, frameIds: [frameId]}, world: "MAIN", func: acquire, args: [revision, origin, false]
    });
    const {catalog, exported} = await normalize(result?.result, revision, current.exported);
    const record = {...current, catalog, exported};
    await chrome.storage.session.set({[key]: record});
    return record;
  } catch {
    return current;
  }
}

// Cache de sessão
async function readCache(key) {
  return (await chrome.storage.session.get(key))[key];
}

async function trimCache() {
  const records = Object.entries(await chrome.storage.session.get(null))
    .filter(([key]) => key.startsWith("catalog:"))
    .sort((a, b) => b[1].attempt - a[1].attempt);
  const expired = records.filter(([, value], i) => i >= MAX_CATALOGS ||
    ((value.expiresAt || 0) <= Date.now() && Date.now() - value.attempt >= COOLDOWN_MS));
  if (expired.length) await chrome.storage.session.remove(expired.map(([key]) => key));
}

// Captura do formulário
async function acquire(revision, expectedOrigin, network = true) {
  const origin = location.origin;
  if (origin !== expectedOrigin) throw new Error("Origem divergente.");

  const valid = x => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x);
  const names = ["oidentity", "oidentityform"];
  const keys = ["oid", "idstruct", "nmlabel", "cafeName", "fgtype", "oidattributemodel", "oidreference",
    "oidattmodeltoview","fgrequired","fghidden","vlposx","vlposy","vlwidth","vlheight",
    "cafeX","cafeY","cafeWidth","cafeHeight","cafeRequired","cafeHidden"];
  const own = (obj,key)=>Object.getOwnPropertyDescriptor(obj||{},key)?.value;
  const take = (obj,fields)=>Object.fromEntries(fields.filter(k=>["string","number","boolean"].includes(typeof obj?.[k])).map(k=>[k,typeof obj[k]==="boolean"?obj[k]:String(obj[k]).slice(0,256)]));
  const project = (obj,fields)=>Object.fromEntries(Object.entries(obj||{}).map(([k,v])=>[k,take(v,fields)]));
  // Referências estruturais entre itens já carregados (identidade de objeto, OID ou elemento que contém
  // o elemento do outro). Sem nomes de propriedade conhecidos: catalog.js decide qual delas é de pai.
  function linksOf(list, oidOf) {
    const byValue = new Map(), out = new Map(), item = new Map();
    for (const x of list) { const oid = oidOf(x); if (valid(oid)) { byValue.set(x, oid); byValue.set(oid, oid); item.set(oid, x); } }
    const elements = new Map();
    for (const x of list) {
      const own = byValue.get(x), found = {};
      if (!own) continue;
      for (const k of Object.keys(x).slice(0, 200)) {
        const v = x[k];
        if (v && typeof v === "object" && v.nodeType === 1 && typeof v.contains === "function") {
          if (!elements.has(k)) elements.set(k, new Map());
          elements.get(k).set(v, own);
          continue;
        }
        const ref = byValue.get(v && typeof v === "object" ? v : String(v ?? ""));
        if (ref && ref !== own && k !== "oid" && !keys.includes(k) && /^[A-Za-z0-9_$-]{1,64}$/.test(k)) found[k] = ref;
      }
      out.set(x, found);
    }
    for (const [k, map] of elements) {
      if (!/^[A-Za-z0-9_$-]{1,63}$/.test(k)) continue;
      for (const [el, own] of map) {
        let up = el.parentElement;
        for (let i = 0; up && i < 60 && !map.has(up); i++) up = up.parentElement;
        const ref = up && map.get(up);
        if (ref && ref !== own) out.get(item.get(own))["#" + k] = ref;
      }
    }
    return out;
  }
  const visited = new Set();
  const queue = [];
  const candidates = new Set();
  const designers = [],forms = [],seenForms=new Set(),processes=[],seenProcesses=new Set();
  const add = frame => {
    if (frame && !visited.has(frame) && !queue.includes(frame) && queue.length < 100) queue.push(frame);
  };
  const addEntity = value => {
    if (valid(value)) candidates.add(value);
  };

  function revOf(frame) {
    try {
      for (let i = 0; i < 15; i++) {
        if (frame.location.origin !== origin) return "";
        const url = new URL(frame.location.href);
        const id = [...url.searchParams].find(([key]) => key.toLowerCase() === "oidrevisionform")?.[1] ||
          frame.document.querySelector('input[name="oidrevisionform"]')?.value || "";
        if (valid(id)) return id;
        if (frame === frame.parent) break;
        frame = frame.parent;
      }
    } catch {}
    return "";
  }

  function discover(frame) {
    if (revOf(frame) !== revision) return;
    const url = new URL(frame.location.href);
    for (const name of names) {
      addEntity(url.searchParams.get(name));
      addEntity(frame.document.querySelector('input[name="' + name + '"]')?.value);
      addEntity(frame[name]);
    }
    // A full export-schema object, if already loaded, avoids a server export.
    const form=own(own(frame,"data"),"form")||own(frame,"form");
    if(form&&!seenForms.has(form)){
      seenForms.add(form);
      const versions=Object.values(form.formData||{}),entity=String(form.oidentity||"");
      if(versions.length===1&&String(versions[0]?.oid)===revision&&valid(entity)&&form.entityList?.[entity]?.idname&&
        form.itemList&&form.AttListData&&[form.itemList,form.AttListData,form.referenceList||{}].every(x=>Object.keys(x).length<=10000)){
        addEntity(entity);
        const entriesOf=Object.entries(form.itemList),refs=linksOf(entriesOf.map(([,v])=>v),v=>String(v?.oid??entriesOf.find(([,y])=>y===v)?.[0]??""));
        const itemList=Object.fromEntries(entriesOf.map(([k,v])=>[k,{...take(v,keys),links:refs.get(v)||{}}]));
        forms.push({form:{formData:{[revision]:{oid:revision,...take(versions[0],["fgresponsiveform"])}},oidentity:entity,entityList:{[entity]:take(form.entityList[entity],["idname"])},
          itemList,AttListData:project(form.AttListData,["oidattrmodel","idname"]),
          referenceList:project(form.referenceList,["oid","idname"])}});
      }
    }
    const pack=own(own(frame,"data"),"PROCESS");
    if(Array.isArray(pack)&&pack.length<=100)for(const p of pack){
      if(seenProcesses.has(p))continue;seenProcesses.add(p);
      const assocs=Object.values(p?.formAssocList||{}),items=Object.values(p?.itemList||{});
      if(assocs.length>10000||items.length>10000||!assocs.some(a=>Array.isArray(a)&&a.some(x=>String(x?.oidrevisionform)===revision)))continue;
      const activities=items.filter(x=>String(x?.fgtype)==="1"&&String(x?.activitytype||"")!=="1").map(x=>{
        const a=p.activityList?.[String(x.cdactivity)];
        return {id:String(a?.idactivity||"").slice(0,128),name:String(a?.nmactivity||"").slice(0,256)};
      }).filter(a=>a.id&&a.name);
      if(activities.length)processes.push(activities);
    }
    const list = frame === window && typeof cafeItems !== "undefined" ? cafeItems : frame.cafeItems;
    if (!Array.isArray(list)) return;

    if(list.length>10000)return;
    const cafe = list.filter(x=>x?.cafeClass==="cafeItem"), refs = linksOf(cafe, x => String(x?.oid ?? ""));
    const items = cafe.map(item=>({...take(item,keys),links:refs.get(item)||{}}));
    if (items.length) designers.push(items);
  }

  if (revOf(window) !== revision) throw new Error("A revisão aberta mudou.");
  add(window);
  add(window.top);
  add(window.opener);

  while (queue.length && visited.size < 100) {
    const frame = queue.shift();
    visited.add(frame);
    try {
      if (frame.location.origin !== origin) continue;
      discover(frame);
      if (/gn_defaultframe|form_frame/i.test(frame.location.pathname + "?" + frame.location.search)) {
        for (const row of frame.document.querySelectorAll("tr[value]")) {
          const [id, entity] = (row.getAttribute("value") || "").split(";");
          if (id === revision) addEntity(entity);
        }
      }
      add(frame.parent);
      add(frame.opener);
      for (let i = 0; i < Math.min(frame.frames.length, 50); i++) add(frame.frames[i]);
    } catch {}
  }

  let error = "";
  if (network && !candidates.size) {
    try {
      const url = new URL("/se/form/efms_form_ribbon/form_main_frame.php", origin);
      url.search = new URLSearchParams({action: "2", oidrevisionform: revision, fgresponsiveform: "0", cdprod: "49"});
      const response = await fetch(url, {
        credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error("Descoberta HTTP " + response.status);
      const html = await response.text();
      if (html.length > 4 * 1024 * 1024) throw new Error("Página de descoberta excede o limite.");
      const template = document.createElement("template");
      template.innerHTML = html;
      const doc = template.content;

      for (const name of names) {
        for (const input of doc.querySelectorAll('input[name="' + name + '"]')) addEntity(input.value);
        for (const el of doc.querySelectorAll("[src],[href],[action]")) {
          const raw = el.getAttribute("src") || el.getAttribute("href") || el.getAttribute("action");
          try {
            const link = new URL(raw, url);
            if (link.origin === origin && link.searchParams.get("oidrevisionform") === revision) {
              addEntity(link.searchParams.get(name));
            }
          } catch {}
        }
      }
    } catch (err) {
      error = err.message;
    }
  }

  if (candidates.size > 1) throw new Error("Entidades divergentes para a revisão; captura cancelada.");
  const entity = [...candidates][0] || "";
  const designer = designers.length === 1 ? {revision, entity, items: designers[0]} : null;
  let encoded = "";
  const form = forms.length===1?forms[0]:null;

  if (network && entity && !form) {
    try {
      if (revOf(window) !== revision) throw new Error("A revisão aberta mudou.");
      const response = await fetch(new URL("/se/form/efms_export/export_form.php", origin), {
        method: "POST",
        body: new URLSearchParams({oidrevisionform: revision, oidentity: entity}),
        credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000)
      });
      if (!response.ok) throw new Error("Export HTTP " + response.status);

      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      try {
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 32 * 1024 * 1024) throw new Error("Export excede 32 MiB.");
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }

      const parts = [];
      for (const chunk of chunks) {
        for (let i = 0; i < chunk.length; i += 8192) {
          parts.push(String.fromCharCode(...chunk.subarray(i, i + 8192)));
        }
      }
      encoded = btoa(parts.join(""));
    } catch (err) {
      error = err.message;
    }
  } else if(!network && !form) {
    error = "Somente metadados locais; aguarde o intervalo ou atualize manualmente.";
  } else if(!entity) {
    error = error || "OID da entidade não encontrado.";
  }

  if (designers.length > 1) error += (error ? " " : "") + "Mais de um designer; cafeItems não combinado.";
  return {entity, designer, encoded, form, error,activities:processes.length===1?processes[0]:[]};
}

// Normalização do catálogo
async function normalize(data, revision, cached = null) {
  if (!data) throw new Error("Captura não retornada.");
  let exported = null;
  let designer = null;
  // Export em cache da mesma revisão e entidade substitui a rede; o aviso de "só local" não se aplica.
  const reuse = !data.encoded && !data.form && cached?.revision === revision && (!data.entity || cached.entity === data.entity);
  const warnings = [reuse ? "" : data.error].filter(Boolean);

  if (data.encoded||data.form) {
    try {
      const doc=data.form||await SECatalog.decodeSeform(Uint8Array.from(atob(data.encoded), c => c.charCodeAt(0)).buffer);
      exported = SECatalog.normalizeExport(doc);
      if (exported.revision !== revision || exported.entity !== data.entity) {
        throw new Error("Export não corresponde ao contexto.");
      }
    } catch (error) {
      exported = null;
      warnings.push(error.message);
    }
  }

  if (!exported && reuse) exported = cached;
  if (data.designer) designer = SECatalog.normalizeDesigner(data.designer);
  if (!exported && !designer) throw new Error(warnings.join(" ") || "Nenhuma fonte estrutural encontrada.");
  const catalog = SECatalog.catalog(SECatalog.reconcile(exported, designer));
  catalog.warnings.push(...warnings);
  const activities=data.activities||[],counts=new Map();
  for(const a of activities)counts.set(a.id,(counts.get(a.id)||0)+1);
  catalog.activities=activities.filter(a=>counts.get(a.id)===1);
  if (catalog.revision !== revision) throw new Error("Catálogo de outra revisão.");
  return {catalog, exported};
}
