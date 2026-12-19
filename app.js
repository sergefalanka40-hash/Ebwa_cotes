'use strict';
/* EBWA_COTES - Phase 1 : tableau de bord, création et gestion des fiches. */
(function () {
  var D = window.DB;
  var DEF_MAX = { p1: 10, p2: 10, e1: 20, p3: 10, p4: 10, e2: 20 };
  var LAB = { p1: '1ère période', p2: '2e période', e1: 'Examen (1er sem.)', p3: '3e période', p4: '4e période', e2: 'Examen (2e sem.)' };
  var DEF_PROFIL = { nom: '', etablissement: 'ITP/EBWA – BP 1 IDIOFA', annee: '2026-2027' };
  var S = { profil: Object.assign({}, DEF_PROFIL), fiches: [], listes: [] };
  var ui = { q: '', arch: false };

  /* ---------- utilitaires ---------- */
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function fmtDate(t) {
    try { return new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); }
    catch (e) { return new Date(t).toISOString(); }
  }
  function toNum(v) { var n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
  function sumMax(m) { var t1 = m.p1 + m.p2 + m.e1, t2 = m.p3 + m.p4 + m.e2; return { t1: t1, t2: t2, tg: t1 + t2 }; }

  function h(tag, attrs) {
    var e = document.createElement(tag), k, v;
    attrs = attrs || {};
    for (k in attrs) {
      v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'value') e.value = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) e.append(x.nodeType ? x : document.createTextNode(x)); });
      else e.append(c.nodeType ? c : document.createTextNode(c));
    }
    return e;
  }

  function toast(t) {
    var el = h('div', { class: 'toast', text: t });
    document.body.append(el);
    setTimeout(function () { el.remove(); }, 2600);
  }

  /* ---------- fenêtres (aucune dépendance à alert/confirm) ---------- */
  function modal(title, body, buttons) {
    var ov = h('div', { class: 'ov' });
    var box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
    var err = h('div', { class: 'err' });
    var bar = h('div', { class: 'bar' });
    function close() { ov.remove(); }
    buttons.forEach(function (b) {
      bar.append(h('button', {
        class: b.cls || 'sec', type: 'button', text: b.label,
        onclick: async function () {
          err.textContent = '';
          try {
            var r = b.fn ? await b.fn() : undefined;
            if (r !== false) close();
          } catch (e) { err.textContent = e.message || String(e); }
        }
      }));
    });
    box.append(h('h2', { text: title }), body, err, bar);
    ov.append(box);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    document.body.append(ov);
    var f = box.querySelector('input,select');
    if (f) f.focus();
    return close;
  }
  function confirmBox(title, text, label, danger, fn) {
    modal(title, h('p', { text: text }), [
      { label: 'Annuler', cls: 'sec' },
      { label: label, cls: danger ? 'danger' : 'pri', fn: fn }
    ]);
  }

  /* ---------- données ---------- */
  async function loadAll() {
    var r = await Promise.all([D.all('fiches'), D.all('listes'), D.get('meta', 'profil')]);
    S.fiches = r[0]; S.listes = r[1];
    S.profil = Object.assign({}, DEF_PROFIL, (r[2] && r[2].valeur) || {});
  }
  async function refresh() { await loadAll(); await render(); }
  function listeOf(f) { return S.listes.find(function (l) { return l.id === f.listeId; }); }
  function effectif(f) { var l = listeOf(f); return l ? l.eleves.length : 0; }

  /* ---------- profil enseignant ---------- */
  function profilForm() {
    var nom = h('input', { type: 'text', value: S.profil.nom, placeholder: 'Nom du titulaire' });
    var etab = h('input', { type: 'text', value: S.profil.etablissement });
    var an = h('input', { type: 'text', value: S.profil.annee, placeholder: '2026-2027' });
    var body = h('div', { class: 'form' },
      h('label', { text: 'Nom de l\'enseignant (titulaire)' }), nom,
      h('label', { text: 'Établissement' }), etab,
      h('label', { text: 'Année scolaire par défaut' }), an,
      h('p', { class: 'hint', text: 'Ces informations sont reprises automatiquement dans chaque nouvelle fiche.' }));
    modal('Mes informations', body, [
      { label: 'Annuler' },
      { label: 'Enregistrer', cls: 'pri', fn: async function () {
        if (!nom.value.trim()) throw new Error('Veuillez saisir votre nom.');
        await D.put('meta', { cle: 'profil', valeur: { nom: nom.value.trim(), etablissement: etab.value.trim(), annee: an.value.trim() } });
        await refresh(); toast('Informations enregistrées');
      } }
    ]);
  }

  /* ---------- formulaire de fiche (création / modification) ---------- */
  async function ficheForm(f) {
    var isNew = !f;
    var nbCotes = f ? (await D.byFiche(f.id)).length : 0;
    var v = f || { cours: '', classe: '', annee: S.profil.annee, etablissement: S.profil.etablissement,
      titulaire: S.profil.nom, listeId: '__new', maxima: Object.assign({}, DEF_MAX) };
    var F = {};
    function txt(id, val, ph) { F[id] = h('input', { type: 'text', value: val, placeholder: ph || '' }); return F[id]; }

    var sel = h('select');
    if (isNew) sel.append(h('option', { value: '__new', text: '➕ Nouvelle liste d\'élèves (vide)' }));
    S.listes.forEach(function (l) { sel.append(h('option', { value: l.id, text: '♻ ' + l.nom + ' — ' + l.eleves.length + ' élève(s)' })); });
    sel.value = v.listeId;
    if (nbCotes > 0) sel.disabled = true;

    var body = h('div', { class: 'form' },
      h('label', { text: 'Intitulé du cours' }), txt('cours', v.cours, 'Ex : Mathématiques'),
      h('label', { text: 'Classe' }), txt('classe', v.classe, 'Ex : 7ème EB/A'),
      h('label', { text: 'Année scolaire' }), txt('annee', v.annee, '2026-2027'),
      h('label', { text: 'Établissement' }), txt('etab', v.etablissement),
      h('label', { text: 'Titulaire' }), txt('tit', v.titulaire, 'Nom du titulaire'),
      h('label', { text: 'Liste des élèves' }), sel,
      h('p', { class: 'hint', text: nbCotes > 0 ? 'La liste ne peut plus être changée : des cotes existent déjà.' :
        'Choisissez une liste déjà enregistrée pour ne pas ressaisir les noms. Les cotes restent propres à chaque cours.' }));

    sel.addEventListener('change', function () {
      var l = S.listes.find(function (x) { return x.id === sel.value; });
      if (l) { F.classe.value = l.classe || F.classe.value; F.annee.value = l.annee || F.annee.value; }
    });

    var maxBox = h('div', { class: 'maxg' }), M = {};
    ['p1', 'p2', 'e1', 'p3', 'p4', 'e2'].forEach(function (k) {
      M[k] = h('input', { type: 'text', inputmode: 'decimal', value: String(v.maxima[k]) });
      M[k].addEventListener('input', refreshTot);
      maxBox.append(h('div', null, h('label', { text: LAB[k] }), M[k]));
    });
    var tot = h('div', { class: 'tot' });
    function readMax() {
      var m = {}, ok = true;
      Object.keys(M).forEach(function (k) { var n = toNum(M[k].value); if (n === null || n <= 0) ok = false; m[k] = n; });
      return ok ? m : null;
    }
    function refreshTot() {
      var m = readMax();
      tot.textContent = m ? 'TOT1 = ' + sumMax(m).t1 + '   ·   TOT2 = ' + sumMax(m).t2 + '   ·   TG = ' + sumMax(m).tg
        : 'Chaque maximum doit être un nombre supérieur à 0.';
    }
    refreshTot();
    body.append(h('h3', { text: 'Maxima (modifiables)' }), maxBox, tot);

    modal(isNew ? 'Nouvelle fiche de cotation' : 'Modifier la fiche', body, [
      { label: 'Annuler' },
      { label: isNew ? 'Créer la fiche' : 'Enregistrer', cls: 'pri', fn: async function () {
        var cours = F.cours.value.trim(), classe = F.classe.value.trim(), annee = F.annee.value.trim();
        if (!cours) throw new Error('Indiquez l\'intitulé du cours.');
        if (!classe) throw new Error('Indiquez la classe.');
        if (!annee) throw new Error('Indiquez l\'année scolaire.');
        var m = readMax();
        if (!m) throw new Error('Chaque maximum doit être un nombre supérieur à 0.');
        var now = Date.now();
        if (isNew) {
          var listeId = sel.value;
          if (listeId === '__new') {
            var l = { id: uid(), nom: classe + ' · ' + annee, classe: classe, annee: annee, eleves: [], createdAt: now, updatedAt: now };
            await D.put('listes', l); listeId = l.id;
          }
          await D.put('fiches', { id: uid(), cours: cours, classe: classe, annee: annee, etablissement: F.etab.value.trim(),
            titulaire: F.tit.value.trim(), listeId: listeId, maxima: m, archive: false, createdAt: now, updatedAt: now });
        } else {
          var changed = Object.keys(m).some(function (k) { return m[k] !== f.maxima[k]; });
          if (nbCotes > 0 && changed) throw new Error('Des cotes existent déjà : la modification des maxima sera contrôlée en Phase 2.');
          f.cours = cours; f.classe = classe; f.annee = annee; f.etablissement = F.etab.value.trim();
          f.titulaire = F.tit.value.trim(); f.maxima = m; f.updatedAt = now;
          if (nbCotes === 0) f.listeId = sel.value;
          await D.put('fiches', f);
        }
        await refresh(); toast(isNew ? 'Fiche créée' : 'Fiche modifiée');
      } }
    ]);
  }

  /* ---------- actions sur les fiches ---------- */
  function renameFiche(f) {
    var inp = h('input', { type: 'text', value: f.cours });
    modal('Renommer la fiche', h('div', { class: 'form' }, h('label', { text: 'Nouvel intitulé du cours' }), inp), [
      { label: 'Annuler' },
      { label: 'Renommer', cls: 'pri', fn: async function () {
        if (!inp.value.trim()) throw new Error('L\'intitulé ne peut pas être vide.');
        f.cours = inp.value.trim(); f.updatedAt = Date.now();
        await D.put('fiches', f); await refresh(); toast('Fiche renommée');
      } }
    ]);
  }
  async function duplicateFiche(f) {
    var now = Date.now();
    var c = Object.assign({}, f, { id: uid(), cours: f.cours + ' (copie)', maxima: Object.assign({}, f.maxima), archive: false, createdAt: now, updatedAt: now });
    await D.put('fiches', c); await refresh();
    toast('Fiche dupliquée (réglages et liste, sans les cotes)');
  }
  async function archiveFiche(f) {
    f.archive = !f.archive; f.updatedAt = Date.now();
    await D.put('fiches', f); await refresh();
    toast(f.archive ? 'Fiche archivée' : 'Fiche restaurée');
  }
  function deleteFiche(f) {
    confirmBox('Supprimer la fiche ?',
      'La fiche « ' + f.cours + ' — ' + f.classe + ' » et ses cotes seront supprimées définitivement. La liste des élèves est conservée pour les autres fiches.',
      'Supprimer', true, async function () {
        await D.delByFiche(f.id); await D.del('fiches', f.id); await refresh(); toast('Fiche supprimée');
      });
  }

  /* ---------- vues ---------- */
  function header() {
    return h('header', null,
      h('div', null, h('h1', { text: 'EBWA_COTES' }), h('p', { text: S.profil.etablissement })),
      h('button', { class: 'ghost', type: 'button', onclick: profilForm, text: '👤 ' + (S.profil.nom || 'Mes infos') }));
  }

  function viewDashboard() {
    var actives = S.fiches.filter(function (f) { return !f.archive; });
    var archivees = S.fiches.filter(function (f) { return f.archive; });
    var classes = {};
    S.fiches.forEach(function (f) { classes[norm(f.classe) + '|' + norm(f.annee)] = 1; });
    var q = norm(ui.q);
    var liste = (ui.arch ? archivees : actives).filter(function (f) {
      return !q || norm([f.cours, f.classe, f.annee, f.titulaire].join(' ')).indexOf(q) >= 0;
    }).sort(function (a, b) { return b.updatedAt - a.updatedAt; });

    var main = h('main', null);
    if (!S.profil.nom) {
      main.append(h('div', { class: 'card note' },
        h('b', { text: 'Bienvenue !' }), ' Renseignez d\'abord votre nom pour qu\'il soit repris dans vos fiches. ',
        h('button', { class: 'pri', type: 'button', onclick: profilForm, text: 'Mes informations' })));
    }
    main.append(
      h('div', { class: 'stats' },
        stat(S.fiches.length, 'fiche(s) créée(s)'),
        stat(Object.keys(classes).length, 'classe(s)'),
        stat(archivees.length, 'archivée(s)')),
      h('button', { class: 'pri big', type: 'button', onclick: function () { ficheForm(null); }, text: '➕ Créer une nouvelle fiche' }));

    var search = h('input', { type: 'search', class: 'search', placeholder: '🔎 Rechercher (cours, classe, titulaire…)', value: ui.q });
    search.addEventListener('input', function () { ui.q = search.value; renderList(); });
    var tabs = h('div', { class: 'tabs' },
      h('button', { class: ui.arch ? 'sec' : 'pri', type: 'button', text: 'Fiches (' + actives.length + ')', onclick: function () { ui.arch = false; render(); } }),
      h('button', { class: ui.arch ? 'pri' : 'sec', type: 'button', text: 'Anciennes fiches (' + archivees.length + ')', onclick: function () { ui.arch = true; render(); } }));
    var holder = h('div', { id: 'liste' });
    main.append(tabs, search, holder);

    function renderList() {
      var qq = norm(ui.q);
      var items = (ui.arch ? archivees : actives).filter(function (f) {
        return !qq || norm([f.cours, f.classe, f.annee, f.titulaire].join(' ')).indexOf(qq) >= 0;
      }).sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      holder.textContent = '';
      if (!items.length) {
        holder.append(h('div', { class: 'empty', text: S.fiches.length === 0 ? 'Aucune fiche pour le moment. Appuyez sur « Créer une nouvelle fiche ».' :
          (ui.q ? 'Aucune fiche ne correspond à la recherche.' : (ui.arch ? 'Aucune fiche archivée.' : 'Aucune fiche active.')) }));
        return;
      }
      items.forEach(function (f) { holder.append(card(f)); });
    }
    renderList();
    return main;
  }
  function stat(n, t) { return h('div', { class: 'stat' }, h('b', { text: String(n) }), h('span', { text: t })); }

  function card(f) {
    return h('article', { class: 'card fiche' + (f.archive ? ' arch' : '') },
      h('h3', { text: f.cours }),
      h('div', { class: 'meta' },
        h('span', { text: '🏫 ' + f.classe }), h('span', { text: '📅 ' + f.annee }),
        h('span', { text: '👤 ' + (f.titulaire || '—') }), h('span', { text: '👥 ' + effectif(f) + ' élève(s)' })),
      h('div', { class: 'date', text: 'Modifiée le ' + fmtDate(f.updatedAt) }),
      h('div', { class: 'acts' },
        h('button', { class: 'pri', type: 'button', text: 'Ouvrir', onclick: function () { location.hash = '#/fiche/' + f.id; } }),
        h('button', { class: 'sec', type: 'button', text: 'Modifier', onclick: function () { ficheForm(f); } }),
        h('button', { class: 'sec', type: 'button', text: 'Renommer', onclick: function () { renameFiche(f); } }),
        h('button', { class: 'sec', type: 'button', text: 'Dupliquer', onclick: function () { duplicateFiche(f); } }),
        h('button', { class: 'sec', type: 'button', text: f.archive ? 'Restaurer' : 'Archiver', onclick: function () { archiveFiche(f); } }),
        h('button', { class: 'danger', type: 'button', text: 'Supprimer', onclick: function () { deleteFiche(f); } })));
  }

  function viewFiche(f) {
    var l = listeOf(f), t = sumMax(f.maxima);
    function row(a, b) { return h('div', { class: 'kv' }, h('span', { text: a }), h('b', { text: b })); }
    var tbl = h('table', { class: 'mx' },
      h('thead', null, h('tr', null, ['1ère P.', '2e P.', 'Examen', 'TOT1', '3e P.', '4e P.', 'Examen', 'TOT2', 'TG'].map(function (x) { return h('th', { text: x }); }))),
      h('tbody', null, h('tr', null, [f.maxima.p1, f.maxima.p2, f.maxima.e1, t.t1, f.maxima.p3, f.maxima.p4, f.maxima.e2, t.t2, t.tg]
        .map(function (x, i) { return h('td', { class: (i === 3 || i === 7 || i === 8) ? 'tt' : '', text: String(x) }); }))));
    return h('main', null,
      h('button', { class: 'sec', type: 'button', text: '← Retour au tableau de bord', onclick: function () { location.hash = '#/'; } }),
      h('div', { class: 'card' },
        h('h2', { text: f.cours }),
        row('Classe', f.classe), row('Année scolaire', f.annee), row('Établissement', f.etablissement || '—'),
        row('Titulaire', f.titulaire || '—'), row('Liste des élèves', l ? l.nom : '—'), row('Effectif', String(effectif(f))),
        h('div', { class: 'acts' }, h('button', { class: 'sec', type: 'button', text: 'Modifier la fiche', onclick: function () { ficheForm(f); } }))),
      h('div', { class: 'card' }, h('h3', { text: 'Maxima de la fiche' }), h('div', { class: 'wrap' }, tbl)),
      h('div', { class: 'card note' }, h('b', { text: 'À venir (Phase 2) : ' }),
        'gestion des élèves, importation Excel, saisie des cotes avec déplacement automatique du curseur, totaux, contrôles et coloration.'));
  }

  async function render() {
    var app = document.getElementById('app');
    var m = /^#\/fiche\/(.+)$/.exec(location.hash);
    app.textContent = '';
    app.append(header());
    if (m) {
      var f = S.fiches.find(function (x) { return x.id === m[1]; });
      if (f) { app.append(viewFiche(f)); window.scrollTo(0, 0); return; }
      location.hash = '#/';
    }
    app.append(viewDashboard());
  }

  /* ---------- démarrage ---------- */
  window.EBWA = { refresh: refresh, state: S };
  async function start() {
    try {
      await D.open();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      await loadAll();
      window.addEventListener('hashchange', render);
      await render();
    } catch (e) {
      document.getElementById('app').textContent = 'Erreur : le stockage du navigateur est indisponible (' + (e && e.message) + ').';
    }
  }
  start();
})();
