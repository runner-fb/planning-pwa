/* API Runner — requêtes JSON dans le corps POST et sessions par navigateur. */
(function (root) {
  "use strict";

  var TOKEN_KEY = "planning_session_token";
  var DEFAULT_TIMEOUT = 60000;

  // En cas de panne temporaire Apps Script :
  // tentative initiale + 2 nouvelles tentatives.
  var MAX_RETRIES = 2;
  var RETRY_DELAYS = [800, 1800];

  function base_() {
    var cfg = root.BEAUREGARD_CONFIG || {};
    return String(cfg.API_URL || "").trim();
  }

  const SESSION='runner_session_v3';
  function session_(){
    for(const store of [sessionStorage,localStorage]){
      try{
        const entry=JSON.parse(store.getItem(SESSION)||'null');
        if(entry && Date.parse(entry.expires)>Date.now())return entry;
        if(entry){store.removeItem(SESSION);store.removeItem('planning_v2_bundle');store.removeItem('runner-screen-v1');}
      }catch(e){}
    }
    return null;
  }
  function token_(){return (session_()||{}).token||'';}
  function setToken_(value,expires,persist){
    [sessionStorage,localStorage].forEach(store=>{store.removeItem(SESSION);store.removeItem(TOKEN_KEY);store.removeItem('runner-screen-v1');});
    if(value){localStorage.removeItem('planning_v2_bundle');sessionStorage.removeItem('planning_v2_bundle');}
    if(value)(persist?localStorage:sessionStorage).setItem(SESSION,JSON.stringify({token:value,expires}));
  }
  function uuid_() {
    if (root.crypto && root.crypto.randomUUID) {
      return root.crypto.randomUUID();
    }

    return (
      "op-" +
      Date.now() +
      "-" +
      Math.random().toString(36).slice(2)
    );
  }

  function wait_(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  /*
   * On ne retente QUE les erreurs qui peuvent raisonnablement
   * être temporaires.
   *
   * On ne retente donc PAS :
   * - Code invalide
   * - Accès désactivé
   * - Rôle interdit
   * - Erreur métier Apps Script
   * - Réponse incohérente
   */
  function retryable_(e) {
    if (!e) return false;

    // Timeout
    if (e.name === "AbortError") {
      return true;
    }

    // Erreur réseau fetch
    if (e.name === "TypeError") {
      return true;
    }

    var message = String(e.message || e);

    var match = message.match(/^HTTP_(\d{3})$/);

    if (!match) {
      return false;
    }

    var status = Number(match[1]);

    // 404 Google Apps Script temporaire observé
    if (status === 404) return true;

    // Timeout HTTP
    if (status === 408) return true;

    // Trop de requêtes
    if (status === 429) return true;

    // Erreurs serveur
    if (status >= 500) return true;

    return false;
  }

  /*
   * Un appel logique = un requestId unique.
   *
   * IMPORTANT :
   * le même requestId et le même opId sont conservés
   * pendant toutes les tentatives.
   *
   * Ainsi, si Apps Script a bien exécuté une mutation mais
   * que la réponse Google s'est perdue, la nouvelle tentative
   * ne doit pas créer une deuxième opération.
   */
  function call_(action, data, options) {
    var opts = options || {};
    var base = base_();

    if (!base) {
      return Promise.reject(
        new Error(
          "Le lien Apps Script n'est pas configuré (config.js)."
        )
      );
    }

    var requestId = uuid_();

    var url = new URL(base);

    const request = {action,requestId,data:data||{},opId:opts.opId||'',token:opts.public?'':(opts.legacyToken||token_())};
    function attempt_(attempt) {
      var controller =
        root.AbortController &&
        new root.AbortController();

      var timer = setTimeout(function () {
        if (controller) {
          controller.abort();
        }
      }, opts.timeout || DEFAULT_TIMEOUT);

      return fetch(url.toString(), {
        method: "POST",
        body: JSON.stringify(request),
        headers: {"Content-Type":"text/plain;charset=UTF-8"},
        cache: "no-store",
        credentials: "omit",
        signal: controller
          ? controller.signal
          : undefined,
      })

        .then(function (response) {
          if (!response.ok) {
            throw new Error(
              "HTTP_" + response.status
            );
          }

          return response
            .json()
            .catch(function () {
              throw new Error(
                "Réponse non JSON : vérifier le déploiement Apps Script et ses droits d'accès."
              );
            });
        })

        .then(function (out) {
          if (
            out.requestId &&
            out.requestId !== requestId
          ) {
            throw new Error(
              "Réponse serveur incohérente"
            );
          }

          if (!out.ok) {
            if(opts.legacyToken && /SESSION_EXPIRED|Accès désactivé|Accès Véhicules fermé/.test(out.error||'') && localStorage.getItem(TOKEN_KEY)===opts.legacyToken){localStorage.removeItem(TOKEN_KEY);localStorage.removeItem('planning_v2_bundle');}
            if (!opts.public && /SESSION_EXPIRED|Accès désactivé|Accès Véhicules fermé/.test(out.error||"") && request.token===token_()) window.dispatchEvent(new Event("runner-session-ended"));
            throw new Error(
              out.error || "Erreur serveur"
            );
          }

          return out.data;
        })

        .then(
          function (value) {
            clearTimeout(timer);
            return value;
          },

          function (e) {
            clearTimeout(timer);

            /*
             * Panne temporaire :
             * on retente automatiquement.
             */
            if (
              retryable_(e) &&
              attempt < MAX_RETRIES
            ) {
              var delay =
                RETRY_DELAYS[attempt] || 1800;

              return wait_(delay).then(
                function () {
                  return attempt_(
                    attempt + 1
                  );
                }
              );
            }

            /*
             * Toutes les tentatives ont échoué.
             */
            if (
              e &&
              e.name === "AbortError"
            ) {
              throw new Error(
                "Le serveur ne répond pas après plusieurs tentatives. L'action en attente est conservée."
              );
            }

            throw e;
          }
        );
    }

    return attempt_(0);
  }

  root.Transport = {
    call: call_,
    token: token_,
    session: session_,
    restoreLegacy: async function(){
      if(token_())return;
      const previous=localStorage.getItem(TOKEN_KEY);
      if(!previous || !navigator.onLine)return;
      const info=await call_('runnerSession',{}, {legacyToken:previous});
      if(localStorage.getItem(TOKEN_KEY)!==previous || token_())return;
      if(Date.parse(info.expires)>Date.now()){
        localStorage.setItem(SESSION,JSON.stringify({token:previous,expires:info.expires}));
      }
      localStorage.removeItem(TOKEN_KEY);
    },
    setToken: setToken_,
    requestId: uuid_,

    ping: function () {
      return call_(
        "ping",
        {},
        { public: true }
      );
    },

    login: function (code, operator, remember) {
      return call_(
        "login",
        {
          code: String(code || "")
            .trim(),

          remember:remember===true,
          operator:
            operator || "",
        },
        {
          public: true,
        }
      ).then(function (out) {
        if (out && out.token) {
          setToken_(out.token,out.expires,remember===true);
        }

        return out;
      });
    },

    logout: function () {
      var operation = uuid_();
      var result = call_(
        "logout",
        {},
        { opId: operation }
      );
      setToken_("");
      return result;
    },

    sync: function (since, role) {
      return call_(
        "sync",
        {
          since: since || 0,
          role: role || "",
        },
        {}
      );
    },

    save: function (
      collection,
      row,
      baseVersion,
      baseRow,
      opId
    ) {
      return call_(
        "save",
        {
          collection: collection,
          row: row,
          baseVersion: baseVersion,
          baseRow: baseRow,
          clientAt:
            new Date().toISOString(),
        },
        {
          opId: opId || uuid_(),
        }
      );
    },

    mutate: function (action, data, opId) {
      return call_(
        action,
        data,
        {
          opId: opId || uuid_(),
        }
      );
    },

    read: function (action, data) {
      return call_(
        action,
        data,
        {}
      );
    },
  };
})(window);
