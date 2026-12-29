/* Beauregard V2 — file d'actions hors ligne.
 * Point 62 du cahier des charges : chaque action porte un identifiant unique,
 * sa cible, sa nouvelle valeur, son auteur et l'heure de l'appareil.
 * IndexedDB plutôt que localStorage : les photos et signatures de réception
 * y tiennent sans saturer le quota.
 */
(function (root) {
  "use strict";

  var DB = "beauregard-v2";
  var STORE = "queue";
  var VERSION = 1;
  var db = null;

  function open() {
    if (db) return Promise.resolve(db);
    return new Promise(function (resolve, reject) {
      var r = indexedDB.open(DB, VERSION);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE)) {
          var s = d.createObjectStore(STORE, { keyPath: "id" });
          s.createIndex("at", "at");
          s.createIndex("collection", "collection");
        }
      };
      r.onsuccess = function () { db = r.result; resolve(db); };
      r.onerror = function () { reject(r.error); };
    });
  }

  function tx(mode, fn) {
    return open().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t = d.transaction(STORE, mode);
        var out = fn(t.objectStore(STORE));
        t.oncomplete = function () {
          resolve(out && out.result !== undefined ? out.result : out);
        };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || Error("Enregistrement local interrompu.")); };
      });
    });
  }

  function uuid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    return "op-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  }

  /* Auteur de l'action : la session locale, jamais le code en clair. */
  function author() {
    try {
      var raw = JSON.parse((sessionStorage.getItem("runner_session_v3")?sessionStorage:localStorage).getItem("planning_v2_bundle") || "null");
      var u = (raw && raw.data && raw.data.user) || {};
      return { id: u.id || "", name: u.name || "", role: (raw && raw.role) || "" };
    } catch (e) {
      return { id: "", name: "", role: "" };
    }
  }

  // Un même téléphone peut enchaîner des actions avant le retour du réseau.
  var lastEnqueuedAt=0;
  function enqueue(action) {
    lastEnqueuedAt=Math.max(Date.now(),lastEnqueuedAt+1);
    var a = author();
    if (!a.id) return Promise.reject(Error("Session indisponible. Reconnecte-toi avant d’enregistrer."));
    var row = {
      id: action.opId || uuid(),
      collection: String(action.collection || ""),
      entityId: String(action.entityId || ""),
      action: String(action.action || "save"),
      value: action.value === undefined ? null : action.value,
      baseVersion: Number(action.baseVersion || 0),
      baseRow: action.baseRow || null,
      payload: action.payload || null,
      authorId: a.id,
      authorName: a.name,
      authorRole: a.role,
      at: new Date(lastEnqueuedAt).toISOString(),
      state: action.state || "pending",
      tries: 0,
      error: ""
    };
    return tx("readwrite", function (s) { s.put(row); return { result: row }; });
  }

  function list() {
    return tx("readonly", function (s) {
      var out = [];
      var r = s.openCursor();
      r.onsuccess = function () {
        var c = r.result;
        if (c) { out.push(c.value); c.continue(); }
      };
      return { get result() { return out.sort(function(a,b){return String(a.at||"").localeCompare(String(b.at||""));}); } };
    });
  }

  function count() {
    return list().then(function (rows) {
      var me = author();
      return rows.filter(function (r) { return r.authorId === me.id && (r.state === "pending" || r.state === "blocked" || r.state === "conflict"); }).length;
    });
  }

  function update(row) {
    return tx("readwrite", function (s) { s.put(row); return { result: row }; });
  }

  function remove(id) {
    return tx("readwrite", function (s) { s.delete(id); });
  }

  function clear() {
    return tx("readwrite", function (s) { s.clear(); });
  }

  /* Envoi vers le serveur. Un conflit renvoyé par le serveur n'est jamais
   * résolu ici : il est conservé pour arbitrage humain (point 62). */
  function flush(options = {}) {
    if (!navigator.onLine) return Promise.resolve({ sent: 0, remaining: 0 });
    if (flush.running) return flush.running;
    // Deux onglets d'un même navigateur partagent cette base. Relire la
    // file seulement une fois le verrou obtenu, avec les droits de cet onglet.
    const me=author();
    const work=()=>drain(me, options);
    const job=navigator.locks?.request
      ? navigator.locks.request("runner-sync-v1",work) : work();
    flush.running=job.finally(()=>{flush.running=null;});
    return flush.running;
  }
  function drain(me,options) {
    return list()
      .then(function (rows) {
        if(!me.id || options.signal?.aborted || (options.authorId && me.id!==options.authorId))return {sent:0,remaining:0};
        var pending = rows.filter(function (r) { return r.state === "pending" && r.authorId === me.id; }).sort(function(a,b){return a.at.localeCompare(b.at);});
        if (!pending.length) return count().then(function (n) { return { sent: 0, remaining: n }; });

        var sent = 0, stopped = false, networkError = false;
        var chain = Promise.resolve();

        pending.forEach(function (row) {
          chain = chain.then(function () {
            if(stopped||!navigator.onLine||options.signal?.aborted||author().id!==me.id)return;
            const http={signal:options.signal,queued:true,retries:0,
              timeout:row.tries>=2?40000:row.tries?24000:12000};
            var call;
            if (row.action === "remove") {
              call = Transport.mutate("remove", row.payload || { collection: row.collection, id: row.entityId }, row.id, http);
            } else if (row.collection) {
              call = Transport.save(
                row.collection,
                row.value || {},
                row.baseVersion,
                row.baseRow,
                row.id, http
              );
            } else {
              call = Transport.mutate(row.action, row.payload || {}, row.id, http);
            }

            return call
              .then(function (out) {
                if (out && out.conflict) {
                  stopped=true;row.state = "conflict";
                  row.error = String(out.conflict);
                  return update(row);
                }
                if(row.action==='runnerRelief'&&out&&out.rows)root.dispatchEvent(new CustomEvent('runner-relief-sent',{detail:{authorId:row.authorId,rows:out.rows}}));
                sent++;
                // Garder l'effet local jusqu'au prochain instantané enregistré.
                // Si seule sa lecture échoue, l'écriture ne doit pas repartir.
                if(options.keepReceipts){
                  row.state='received';row.error='';
                  return update(row);
                }
                return remove(row.id);
              },function (e) {
                if(options.signal?.aborted){stopped=true;return;}
                row.tries = (row.tries || 0) + 1;
                row.error = String((e && e.message) || e);
                // Les refus métier restent visibles sans renvoi automatique.
                stopped=true;
                networkError=e.name==='TypeError'||e.name==='AbortError'||/ne répond pas|HTTP_(408|429|5\d\d)|Failed to fetch/.test(row.error);
                if (!networkError) row.state = /conflit|conflict/i.test(row.error)?'conflict':'blocked';
                return update(row);
              }).then(()=>options.progress?.());
          });
        });

        return chain.then(function () {
          return count().then(function (n) { return { sent: sent, remaining: n, networkError: networkError }; });
        });
      });
  }

  root.Queue = {
    enqueue: enqueue,
    list: list,
    count: count,
    remove: remove,
    // Seulement les reçus observés AVANT la lecture du serveur.
    forgetReceipts: function(ids) {
      if(!ids.length)return Promise.resolve();
      return tx('readwrite',function(store){ids.forEach(id=>store.delete(id));});
    },
    clear: clear,
    retryBlocked: function () {
      var me = author();
      return list().then(function (rows) {
        return Promise.all(rows.filter(function (r) { return r.authorId === me.id && r.state === "blocked"; }).map(function (r) { r.state = "pending"; r.tries = 0; return update(r); }));
      });
    },
    flush: flush
  };
})(window);
