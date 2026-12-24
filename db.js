'use strict';
/* EBWA_COTES - couche de stockage IndexedDB (aucun serveur).
   Stores :
   - fiches : une fiche de cotation par cours (config, maxima, référence vers une liste)
   - listes : listes d'élèves réutilisables (indépendantes des cotes)
   - cotes  : une entrée par (fiche, élève) - utilisé à partir de la Phase 2
   - meta   : profil de l'enseignant, paramètres */
window.DB = (function () {
  var db = null;

  function open() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('ebwa_cotes', 1);
      r.onupgradeneeded = function () {
        var d = r.result;
        d.createObjectStore('fiches', { keyPath: 'id' });
        d.createObjectStore('listes', { keyPath: 'id' });
        d.createObjectStore('cotes', { keyPath: 'id' }).createIndex('ficheId', 'ficheId');
        d.createObjectStore('meta', { keyPath: 'cle' });
      };
      r.onsuccess = function () { db = r.result; res(); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function run(store, mode, fn) {
    return new Promise(function (res, rej) {
      var t = db.transaction(store, mode);
      var req = fn(t.objectStore(store));
      t.oncomplete = function () { res(req ? req.result : undefined); };
      t.onerror = t.onabort = function () { rej(t.error); };
    });
  }

  function delByFiche(ficheId) {
    return new Promise(function (res, rej) {
      var t = db.transaction('cotes', 'readwrite');
      var s = t.objectStore('cotes');
      var q = s.index('ficheId').getAllKeys(ficheId);
      q.onsuccess = function () { q.result.forEach(function (k) { s.delete(k); }); };
      t.oncomplete = function () { res(); };
      t.onerror = t.onabort = function () { rej(t.error); };
    });
  }

  return {
    open: open,
    all: function (s) { return run(s, 'readonly', function (o) { return o.getAll(); }); },
    get: function (s, id) { return run(s, 'readonly', function (o) { return o.get(id); }); },
    put: function (s, v) { return run(s, 'readwrite', function (o) { return o.put(v); }); },
    del: function (s, id) { return run(s, 'readwrite', function (o) { return o.delete(id); }); },
    byFiche: function (id) { return run('cotes', 'readonly', function (o) { return o.index('ficheId').getAll(id); }); },
    clear: function (s) { return run(s, 'readwrite', function (o) { return o.clear(); }); },
    delByFiche: delByFiche
  };
})();
