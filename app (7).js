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
  function sumMax(m, ex2) { var t1 = m.p1 + m.p2 + m.e1, t2 = m.p3 + m.p4 + (ex2 ? m.e2 : 0); return { t1: t1, t2: t2, tg: t1 + t2 }; }
  var VERSION = 'v2.7';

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
    /* Migration v2.3 : les fiches enregistrées par la v2.1 avec « pas d'examen au 2e semestre » (valeur par défaut d'alors) retrouvent l'examen. */
    for (var i = 0; i < S.fiches.length; i++) {
      var fm = S.fiches[i];
      /* v2.4 : l'examen du 2e semestre est toujours affiché. Les cotes existantes ne changent pas. */
      if (fm.examen2 === false || !(fm.maxima.e2 > 0)) { fm.examen2 = true; if (!(fm.maxima.e2 > 0)) fm.maxima.e2 = DEF_MAX.e2; await D.put('fiches', fm); }
    }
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

    var maxBox = h('div', { class: 'maxg' }), M = {}, e2w = null;
    var ex = h('input', { type: 'checkbox' });
    ex.checked = true;
    ['p1', 'p2', 'e1', 'p3', 'p4', 'e2'].forEach(function (k) {
      M[k] = h('input', { type: 'text', inputmode: 'decimal', value: String(v.maxima[k]) });
      M[k].addEventListener('input', refreshTot);
      var wr = h('div', null, h('label', { text: LAB[k] }), M[k]);
      if (k === 'e2') e2w = wr;
      maxBox.append(wr);
    });
    ex.addEventListener('change', function () { refreshTot(); });
    var tot = h('div', { class: 'tot' });
    function readMax() {
      var m = {}, ok = true;
      Object.keys(M).forEach(function (k) { var n = toNum(M[k].value); if (k === 'e2' && !ex.checked && (n === null || n <= 0)) n = DEF_MAX.e2; if (n === null || n <= 0) ok = false; m[k] = n; });
      return ok ? m : null;
    }
    function refreshTot() {
      var m = readMax();
      e2w.style.display = ex.checked ? '' : 'none';
      tot.textContent = m ? 'TOT1 = ' + sumMax(m, ex.checked).t1 + '   ·   TOT2 = ' + sumMax(m, ex.checked).t2 + '   ·   TG = ' + sumMax(m, ex.checked).tg
        : 'Chaque maximum doit être un nombre supérieur à 0.';
    }
    refreshTot();
    var dec = h('input', { type: 'checkbox' });
    dec.checked = !!v.decimales;
    refreshTot();
    body.append(h('h3', { text: 'Maxima (modifiables)' }),
      maxBox, tot,
      h('label', { class: 'chk' }, dec, ' Autoriser les cotes décimales (ex : 7,5)'));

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
          var nf = { id: uid(), cours: cours, classe: classe, annee: annee, etablissement: F.etab.value.trim(),
            titulaire: F.tit.value.trim(), listeId: listeId, maxima: m, examen2: ex.checked, ex2v22: true, decimales: dec.checked, archive: false, createdAt: now, updatedAt: now };
          await D.put('fiches', nf);
          await loadAll(); location.hash = '#/fiche/' + nf.id; await render(); toast('Fiche créée : importez ou ajoutez vos élèves');
          return;
        } else {
          if (nbCotes > 0) {
            var recs = await D.byFiche(f.id), bad = [];
            Object.keys(m).forEach(function (k) {
              if (k === 'e2' && !ex.checked) return;
              var n = recs.filter(function (r) { return typeof r[k] === 'number' && r[k] > m[k]; }).length;
              if (n) bad.push(n + ' cote(s) dépassent le nouveau maximum de « ' + LAB[k] + ' »');
            });
            if (!dec.checked) {
              var nd = recs.filter(function (r) { return Object.keys(m).some(function (k) { return typeof r[k] === 'number' && r[k] % 1 !== 0; }); }).length;
              if (nd) bad.push(nd + ' élève(s) ont déjà des cotes décimales');
            }
            if (!ex.checked) {
              var ne = recs.filter(function (r) { return r.e2 != null; }).length;
              if (ne) bad.push(ne + ' élève(s) ont déjà une cote d\'examen du 2e semestre');
            }
            if (bad.length) throw new Error('Modification refusée, aucune cote n\'a été effacée : ' + bad.join(' ; ') + '. Corrigez d\'abord ces cotes.');
          }
          f.cours = cours; f.classe = classe; f.annee = annee; f.etablissement = F.etab.value.trim();
          f.titulaire = F.tit.value.trim(); f.maxima = m; f.examen2 = ex.checked; f.ex2v22 = true; f.decimales = dec.checked; f.updatedAt = now;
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

  /* ---------- à propos ---------- */
  var PHOTO = 'data:image/jpeg;base64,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';
  function aPropos() {
    var corps = h('div', { class: 'apropos' }, h('img', { src: PHOTO, alt: 'Ir Serge FALANKA' }),
      ["Ir Serge FALANKA est un concepteur et développeur congolais évoluant en République démocratique du Congo (RDC), dans la province du Kwilu, territoire d’Idiofa.", "Il exerce actuellement les fonctions d’Assistant et de Chef de Section à l’ISIPA-IDIOFA. Parallèlement, il intervient en qualité d’enseignant d’informatique à l’ITP Ebwa.", "Passionné par les nouvelles technologies de l’information et de la communication (NTIC), il poursuit également sa carrière dans le domaine de l’ingénierie informatique, notamment en tant que concepteur et développeur d’applications informatiques, aussi bien desktop (ordinateurs) que mobiles.", "Son engagement professionnel repose sur la conception de solutions numériques innovantes, le développement des compétences informatiques et la contribution à la transformation numérique de son environnement.", "Adresse électronique : sergefalanka40@gmail.com"].map(function (t) { return h('p', { text: t }); }));
    modal('À propos', corps, [{ label: 'Fermer', cls: 'pri' }]);
  }

  /* ---------- vues ---------- */
  function header() {
    return h('header', null,
      h('div', null, h('h1', { text: 'EBWA_COTES' }), h('p', { text: S.profil.etablissement + ' · ' + VERSION })),
      h('div', { class: 'hbtns' },
        h('button', { class: 'ghost', type: 'button', onclick: aPropos, text: 'ℹ️ À propos' }),
        h('button', { class: 'ghost', type: 'button', onclick: profilForm, text: '👤 ' + (S.profil.nom || 'Mes infos') })));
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
    var l = listeOf(f), ex2 = f.examen2 !== false, t = sumMax(f.maxima, ex2);
    function row(a, b) { return h('div', { class: 'kv' }, h('span', { text: a }), h('b', { text: b })); }
    var heads = ['1ère P', '2ème P', 'EXAM', 'TOT'], vals = [f.maxima.p1, f.maxima.p2, f.maxima.e1, t.t1];
    heads.push('3ème P', '4ème P'); vals.push(f.maxima.p3, f.maxima.p4);
    if (ex2) { heads.push('EXAM'); vals.push(f.maxima.e2); }
    heads.push('TOT', 'TG'); vals.push(t.t2, t.tg);
    var tbl = h('table', { class: 'mx' },
      h('thead', null, h('tr', null, heads.map(function (x) { return h('th', { text: x }); }))),
      h('tbody', null, h('tr', null, vals.map(function (x, i) { return h('td', { class: heads[i] === 'TOT' || heads[i] === 'TG' ? 'tt' : '', text: String(x) }); }))));
    return h('main', null,
      backTo('← Retour à la fiche de cotation', '#/fiche/' + f.id),
      h('div', { class: 'card' },
        h('h2', { text: 'Paramètres — ' + f.cours }),
        row('Classe', f.classe), row('Année scolaire', f.annee), row('Établissement', f.etablissement || '—'),
        row('Titulaire', f.titulaire || '—'), row('Liste des élèves', l ? l.nom : '—'), row('Effectif', String(effectif(f))),
        row('Examen au 2e semestre', ex2 ? 'Oui' : 'Non'), row('Cotes décimales', f.decimales ? 'Autorisées' : 'Non'),
        h('div', { class: 'acts' },
          h('button', { class: 'pri', type: 'button', text: '📝 Fiche de cotation', onclick: function () { location.hash = '#/fiche/' + f.id; } }),
          h('button', { class: 'sec', type: 'button', text: '👥 Gérer les élèves', onclick: function () { location.hash = '#/fiche/' + f.id + '/eleves'; } }),
          h('button', { class: 'sec', type: 'button', text: 'Modifier (maxima, examen…)', onclick: function () { ficheForm(f); } }))),
      h('div', { class: 'card' }, h('h3', { text: 'Maxima de la fiche' }), h('div', { class: 'wrap' }, tbl)));
  }

  /* ================= ÉLÈVES ================= */
  function nomComplet(e) { return (e.nom + ' ' + (e.postnom || '')).trim(); }
  function sexeNorm(v) {
    v = norm(v);
    if (/^(m|masculin|garcon|homme)$/.test(v)) return 'M';
    if (/^(f|feminin|fille|femme)$/.test(v)) return 'F';
    return '';
  }
  function cl(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  /* Lit un tableau de lignes (Excel) et en tire nom / post-nom / sexe. */
  function parseListe(rows) {
    rows = rows.map(function (r) { return r.map(cl); }).filter(function (r) { return r.some(Boolean); });
    if (!rows.length) return [];
    var iN = -1, iP = -1, iS = -1, hasH = false;
    rows[0].map(norm).forEach(function (c, i) {
      if (/^noms?.*post/.test(c)) { iN = i; hasH = true; }
      else if (/post/.test(c)) { iP = i; hasH = true; }
      else if (/^(sexe|genre)$/.test(c) || c === 's') { iS = i; hasH = true; }
      else if (/^(noms?|eleves?|nom complet|noms? complets?)/.test(c)) { iN = i; hasH = true; }
    });
    var data = hasH ? rows.slice(1) : rows;
    if (!data.length) return [];
    var ncol = Math.max.apply(null, data.map(function (r) { return r.length; }));
    if (iS < 0) {
      for (var c = 0; c < ncol; c++) {
        var vals = data.map(function (r) { return r[c] || ''; }).filter(Boolean);
        if (vals.length && vals.every(function (x) { return /^[mfMF]$/.test(x); })) { iS = c; break; }
      }
    }
    if (iN < 0) {
      for (var d = 0; d < ncol; d++) {
        if (d === iS || d === iP) continue;
        var cnt = data.filter(function (r) { return r[d] && isNaN(Number(r[d].replace(',', '.'))); }).length;
        if (cnt >= data.length / 2) { iN = d; break; }
      }
    }
    if (iN < 0) return [];
    return data.map(function (r) {
      return { nom: cl(r[iN]), postnom: iP >= 0 ? cl(r[iP]) : '', sexe: iS >= 0 ? sexeNorm(r[iS]) : '' };
    }).filter(function (x) { return x.nom && isNaN(Number(x.nom.replace(',', '.'))); });
  }

  async function addEleves(liste, items) {
    var seen = {}, n = 0, dbl = 0;
    liste.eleves.forEach(function (e) { seen[norm(nomComplet(e))] = 1; });
    items.forEach(function (it) {
      var key = norm(nomComplet(it));
      if (!it.nom) return;
      if (seen[key]) { dbl++; return; }
      seen[key] = 1;
      liste.eleves.push({ id: uid(), nom: it.nom, postnom: it.postnom || '', sexe: it.sexe || '' });
      n++;
    });
    liste.updatedAt = Date.now();
    await D.put('listes', liste);
    return { ajoutes: n, doublons: dbl };
  }

  async function importBuffer(ficheId, buf) {
    if (!window.XLSX) throw new Error('Le module Excel est introuvable (fichier xlsx.full.min.js manquant dans le dépôt).');
    var f = S.fiches.find(function (x) { return x.id === ficheId; });
    var wb = XLSX.read(buf, { type: 'array' });
    var rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
    var items = parseListe(rows);
    if (!items.length) throw new Error('Aucun nom trouvé. Mettez les noms dans la première colonne du fichier.');
    return addEleves(listeOf(f), items);
  }

  function eleveForm(f, l, e) {
    var isNew = !e;
    var nom = h('input', { type: 'text', value: e ? e.nom : '', placeholder: 'Nom' });
    var post = h('input', { type: 'text', value: e ? e.postnom : '', placeholder: 'Post-nom' });
    var sx = h('select', null, h('option', { value: '', text: '—' }), h('option', { value: 'M', text: 'M (garçon)' }), h('option', { value: 'F', text: 'F (fille)' }));
    sx.value = e ? e.sexe : '';
    modal(isNew ? 'Ajouter un élève' : 'Modifier l\'élève',
      h('div', { class: 'form' }, h('label', { text: 'Nom' }), nom, h('label', { text: 'Post-nom' }), post, h('label', { text: 'Sexe' }), sx),
      [{ label: 'Annuler' }, { label: isNew ? 'Ajouter' : 'Enregistrer', cls: 'pri', fn: async function () {
        var n = cl(nom.value), p = cl(post.value);
        if (!n) throw new Error('Le nom est obligatoire.');
        var key = norm(n + ' ' + p);
        if (l.eleves.some(function (x) { return x !== e && norm(nomComplet(x)) === key; })) throw new Error('Cet élève existe déjà dans la liste.');
        if (isNew) l.eleves.push({ id: uid(), nom: n, postnom: p, sexe: sx.value });
        else { e.nom = n; e.postnom = p; e.sexe = sx.value; }
        l.updatedAt = Date.now();
        await D.put('listes', l); await refresh(); toast(isNew ? 'Élève ajouté' : 'Élève modifié');
      } }]);
  }
  function pasteForm(f, l) {
    var ta = h('textarea', { placeholder: 'Un élève par ligne' });
    modal('Coller une liste', h('div', { class: 'form' }, h('label', { text: 'Noms et post-noms (un élève par ligne)' }), ta), [
      { label: 'Annuler' }, { label: 'Ajouter', cls: 'pri', fn: async function () {
        var items = ta.value.split(/\n/).map(cl).filter(Boolean).map(function (x) { return { nom: x, postnom: '', sexe: '' }; });
        if (!items.length) throw new Error('Collez au moins un nom.');
        var r = await addEleves(l, items); await refresh();
        toast(r.ajoutes + ' ajouté(s)' + (r.doublons ? ', ' + r.doublons + ' doublon(s) ignoré(s)' : ''));
      } }]);
  }
  function deleteEleve(f, l, e) {
    var used = S.fiches.filter(function (x) { return x.listeId === l.id; });
    confirmBox('Supprimer l\'élève ?',
      nomComplet(e) + ' sera retiré(e) de la liste et ses cotes seront supprimées' +
      (used.length > 1 ? ' dans les ' + used.length + ' fiches qui utilisent cette liste.' : '.'),
      'Supprimer', true, async function () {
        l.eleves = l.eleves.filter(function (x) { return x.id !== e.id; });
        l.updatedAt = Date.now();
        await D.put('listes', l);
        for (var i = 0; i < used.length; i++) await D.del('cotes', used[i].id + '|' + e.id);
        await refresh(); toast('Élève supprimé');
      });
  }

  function importControl(f) {
    var file = h('input', { type: 'file', id: 'xlf', accept: '.xlsx,.xls,.csv' });
    file.addEventListener('change', function () {
      var fl = file.files[0]; if (!fl) return;
      var rd = new FileReader();
      rd.onload = async function () {
        try {
          var r = await importBuffer(f.id, rd.result);
          await refresh();
          toast(r.ajoutes + ' élève(s) importé(s)' + (r.doublons ? ', ' + r.doublons + ' doublon(s) ignoré(s)' : ''));
        } catch (err) { toast(err.message); }
        file.value = '';
      };
      rd.readAsArrayBuffer(fl);
    });
    return [h('label', { class: 'btn pri', for: 'xlf', text: '📥 Importer Excel' }), file];
  }
  function backTo(label, hash) { return h('button', { class: 'sec back', type: 'button', text: label, onclick: function () { location.hash = hash; } }); }

  function viewEleves(f) {
    var l = listeOf(f), q = '';
    var used = S.fiches.filter(function (x) { return x.listeId === l.id; });
    var imp = importControl(f);
    var search = h('input', { type: 'search', class: 'search', placeholder: '🔎 Rechercher un élève' });
    var holder = h('div', { class: 'wrap' });
    function draw() {
      var qq = norm(q);
      holder.textContent = '';
      if (!l.eleves.length) { holder.append(h('div', { class: 'empty', text: 'Aucun élève. Importez un fichier Excel ou ajoutez-les un par un.' })); return; }
      var tb = h('tbody');
      var shown = 0;
      l.eleves.forEach(function (e, i) {
        if (qq && norm(nomComplet(e)).indexOf(qq) < 0) return;
        shown++;
        tb.append(h('tr', null,
          h('td', { class: 'n', text: String(i + 1) }), h('td', { class: 'lft', text: nomComplet(e) }), h('td', { text: e.sexe || '' }),
          h('td', { class: 'ac' },
            h('button', { class: 'sec', type: 'button', text: '✏️', 'aria-label': 'Modifier', onclick: function () { eleveForm(f, l, e); } }),
            h('button', { class: 'danger', type: 'button', text: '✕', 'aria-label': 'Supprimer', onclick: function () { deleteEleve(f, l, e); } }))));
      });
      if (!shown) { holder.append(h('div', { class: 'empty', text: 'Aucun élève ne correspond.' })); return; }
      holder.append(h('table', { class: 'el' },
        h('thead', null, h('tr', null, h('th', { text: 'N°' }), h('th', { class: 'lft', text: 'NOMS ET POST-NOMS' }), h('th', { text: 'SEXE' }), h('th', { text: '' }))), tb));
    }
    search.addEventListener('input', function () { q = search.value; draw(); });
    draw();
    return h('main', null,
      backTo('← Retour à la fiche de cotation', '#/fiche/' + f.id),
      h('div', { class: 'card' },
        h('h2', { text: 'Élèves — ' + f.classe }),
        h('p', { class: 'hint', text: 'Effectif : ' + l.eleves.length + (used.length > 1 ? '. Liste commune à ' + used.length + ' fiches : ' + used.map(function (x) { return x.cours; }).join(', ') + '.' : '.') }),
        h('div', { class: 'acts' },
          h('button', { class: 'pri', type: 'button', text: '➕ Ajouter', onclick: function () { eleveForm(f, l, null); } }),
          imp[0], imp[1],
          h('button', { class: 'sec', type: 'button', text: '📋 Coller une liste', onclick: function () { pasteForm(f, l); } })),
        h('p', { class: 'hint', text: 'Excel : une ligne par élève. Colonnes reconnues : Noms, Post-noms, Sexe (ou simplement les noms dans la première colonne).' })),
      search, holder);
  }

  /* ================= COTES ================= */
  var KS = ['p1', 'p2', 'e1', 'p3', 'p4', 'e2'];
  function r2(x) { return Math.round(x * 100) / 100; }
  function disp(v) { return v == null ? '' : String(v).replace('.', ','); }

  /* Valide une saisie : renvoie {v} (null, 'ABS' ou nombre) ou {err}. */
  function parseCote(txt, max, dec) {
    var t = String(txt).trim();
    if (t === '') return { v: null };
    if (/^(abs|a)$/i.test(t)) return { v: 'ABS' };
    t = t.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return { err: 'Saisissez un nombre (ou ABS).' };
    var n = parseFloat(t);
    if (n < 0) return { err: 'Une cote ne peut pas être négative.' };
    if (n > max) return { err: 'Cote refusée : le maximum est ' + max + '.' };
    if (!dec && n % 1 !== 0) return { err: 'Les cotes décimales ne sont pas autorisées pour cette fiche.' };
    return { v: n };
  }
  /* Totaux : TOT1 = P1+P2+EX1 ; TOT2 = P3+P4+EX2 ; TG = TOT1+TOT2. Cases vides et ABS ne comptent pas. */
  function totals(r, ex2) {
    function g(a) { var s = 0, any = false; a.forEach(function (k) { if (typeof r[k] === 'number') { s += r[k]; any = true; } }); return any ? r2(s) : null; }
    var t1 = g(['p1', 'p2', 'e1']), t2 = g(ex2 ? ['p3', 'p4', 'e2'] : ['p3', 'p4']);
    return { t1: t1, t2: t2, tg: (t1 === null && t2 === null) ? null : r2((t1 || 0) + (t2 || 0)) };
  }

  async function viewCotes(f) {
    var l = listeOf(f), els = l.eleves, R = {}, ex2 = f.examen2 !== false, sm = sumMax(f.maxima, ex2);
    var K = ex2 ? KS : KS.filter(function (k) { return k !== 'e2'; });
    (await D.byFiche(f.id)).forEach(function (r) { R[r.eleveId] = r; });
    function rec(e) {
      if (!R[e.id]) R[e.id] = { id: f.id + '|' + e.id, ficheId: f.id, eleveId: e.id, p1: null, p2: null, e1: null, p3: null, p4: null, e2: null, obs: '' };
      return R[e.id];
    }
    function ent(a, b) { return h('div', { class: 'ent' }, h('b', { text: a + ' : ' }), b || '………………………'); }
    var imp = importControl(f);
    var main = h('main', { class: 'wide' }, backTo('← Tableau de bord', '#/'));
    main.append(h('div', { class: 'card feuille' },
      h('h2', { class: 'ft', text: 'FICHE DE COTATION' }),
      ent('ÉCOLE', f.etablissement), ent('CLASSE', f.classe + ' — ' + f.annee), ent('COURS', f.cours), ent('TITULAIRE', f.titulaire),
      h('div', { class: 'acts' },
        imp[0], imp[1],
        h('button', { class: 'pri', type: 'button', text: '➕ Ajouter un élève', onclick: function () { eleveForm(f, l, null); } }),
        h('button', { class: 'sec', type: 'button', text: '📋 Coller une liste', onclick: function () { pasteForm(f, l); } }),
        h('button', { class: 'sec', type: 'button', text: '👥 Gérer la liste', onclick: function () { location.hash = '#/fiche/' + f.id + '/eleves'; } }),
        h('button', { class: 'sec', type: 'button', text: '⚙️ Paramètres', onclick: function () { location.hash = '#/fiche/' + f.id + '/infos'; } }))));
    main.append(barreExport(f));
    if (!els.length) {
      main.append(h('div', { class: 'card empty' },
        h('b', { text: 'La liste des élèves est vide.' }), h('br'),
        'Appuyez sur « 📥 Importer Excel » pour charger vos élèves depuis un fichier, ou sur « ➕ Ajouter un élève ». Leurs numéros et leurs noms apparaîtront ici automatiquement, avec une case à remplir pour chaque cote.'));
      return main;
    }
    main.append(h('p', { class: 'hint', text: els.length + ' élève(s). Entrée ou ↓ : élève suivant (même colonne). ↑ : élève précédent. ABS : absence. Cote en rouge : moins de la moitié du maximum.' }));
    var msg = h('span', { class: 'cmsg' }), msgT = null, last = null;
    function setMsg(t, err) {
      msg.textContent = t; msg.className = 'cmsg' + (err ? ' bad' : '');
      clearTimeout(msgT); msgT = setTimeout(function () { msg.textContent = ''; }, 4000);
    }
    var cols = {}; K.forEach(function (k) { cols[k] = []; });
    var refs = [], obsIn = [];

    function head(txt, mx, cls) { return h('th', { class: cls || '' }, txt, h('small', { text: 'MAX ' + mx })); }
    var hr = [h('th', { text: 'N°' }), h('th', { class: 'lft nm', text: 'NOM & POST-NOM' }), h('th', { text: 'SEXE' }),
      head('1ère P', f.maxima.p1, 's1'), head('2ème P', f.maxima.p2, 's1'), head('EXAM', f.maxima.e1, 's1'), head('TOT', sm.t1, 'tt'),
      head('3ème P', f.maxima.p3, 's2'), head('4ème P', f.maxima.p4, 's2')];
    if (ex2) hr.push(head('EXAM', f.maxima.e2, 's2'));
    hr.push(head('TOT', sm.t2, 'tt'), head('TG', sm.tg, 'tt'), h('th', { text: 'OBS' }));
    var thead = h('thead', null, h('tr', null, hr));

    function updRow(i) {
      var r = rec(els[i]), t = totals(r, ex2), ref = refs[i];
      ref.t1.textContent = t.t1 === null ? '' : String(t.t1).replace('.', ',');
      ref.t2.textContent = t.t2 === null ? '' : String(t.t2).replace('.', ',');
      ref.tg.textContent = t.tg === null ? '' : String(t.tg).replace('.', ',');
      ref.t1.classList.toggle('low', t.t1 !== null && t.t1 < sm.t1 / 2);
      ref.t2.classList.toggle('low', t.t2 !== null && t.t2 < sm.t2 / 2);
      ref.tg.classList.toggle('low', t.tg !== null && t.tg < sm.tg / 2);
      K.forEach(function (k) {
        var inp = cols[k][i], v = r[k];
        inp.classList.toggle('low', typeof v === 'number' && v < f.maxima[k] / 2);
        inp.classList.toggle('abs', v === 'ABS');
      });
    }

    var tb = h('tbody');
    els.forEach(function (e, i) {
      var r = rec(e), ref = {};
      var cells = [h('td', { class: 'n', text: String(i + 1) }), h('td', { class: 'lft nm', text: nomComplet(e) }), h('td', { text: e.sexe || '' })];
      function cote(k) {
        var inp = h('input', { type: 'text', inputmode: f.decimales ? 'decimal' : 'numeric', enterkeyhint: 'next', autocomplete: 'off',
          value: disp(r[k]), 'data-i': String(i), 'data-k': k, 'aria-label': LAB[k] + ' — ' + nomComplet(e) });
        cols[k].push(inp); return h('td', null, inp);
      }
      function tot(n) { ref[n] = h('td', { class: 't' }); return ref[n]; }
      cells.push(cote('p1'), cote('p2'), cote('e1'), tot('t1'), cote('p3'), cote('p4'));
      if (ex2) cells.push(cote('e2'));
      cells.push(tot('t2'), tot('tg'));
      var o = h('input', { type: 'text', class: 'obs', value: r.obs || '', autocomplete: 'off', 'data-i': String(i), 'data-k': 'obs', 'aria-label': 'Observation — ' + nomComplet(e) });
      obsIn.push(o); cells.push(h('td', null, o));
      refs.push(ref); tb.append(h('tr', null, cells));
    });
    els.forEach(function (e, i) { updRow(i); });

    function save(r) { return D.put('cotes', r).catch(function () { setMsg('Erreur de sauvegarde sur cet appareil.', true); }); }

    /* Valide et enregistre une case. Renvoie false si la saisie est refusée (l'ancienne cote valide est conservée). */
    function commit(inp) {
      var k = inp.dataset.k, i = +inp.dataset.i, r = rec(els[i]);
      if (k === 'obs') { if (r.obs !== inp.value) { r.obs = inp.value; save(r); } return true; }
      if (inp.value.trim() === disp(r[k])) { inp.classList.remove('err'); return true; }
      var res = parseCote(inp.value, f.maxima[k], f.decimales);
      if (res.err) { inp.classList.add('err'); setMsg(nomComplet(els[i]) + ' : ' + res.err, true); return false; }
      r[k] = res.v; inp.value = disp(res.v); inp.classList.remove('err');
      save(r); updRow(i); return true;
    }
    function go(k, i) {
      var arr = k === 'obs' ? obsIn : cols[k];
      if (i >= arr.length) { setMsg('✔ Dernier élève atteint.'); return; }
      if (i < 0) return;
      arr[i].focus();
    }

    tb.addEventListener('keydown', function (ev) {
      var t = ev.target, k = t.dataset && t.dataset.k; if (!k) return;
      var i = +t.dataset.i;
      if (ev.key === 'Enter' || ev.keyCode === 13 || ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (commit(t)) go(k, i + 1); else t.select();
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (commit(t)) go(k, i - 1); else t.select();
      }
    });
    tb.addEventListener('focusin', function (ev) { var t = ev.target; if (t.dataset && t.dataset.k) { last = t; setTimeout(function () { try { t.select(); } catch (e) { } }, 0); } });
    tb.addEventListener('focusout', function (ev) {
      var t = ev.target; if (!t.dataset || !t.dataset.k) return;
      if (!commit(t) && t.dataset.k !== 'obs') { t.value = disp(rec(els[+t.dataset.i])[t.dataset.k]); t.classList.remove('err'); }
    });

    function tool(txt, fn) {
      return h('button', { class: 'sec', type: 'button', text: txt, onmousedown: function (e) { e.preventDefault(); }, onclick: fn });
    }
    var bar = h('div', { class: 'ctools' },
      tool('ABS', function () {
        if (!last || last.dataset.k === 'obs') { setMsg('Touchez d\'abord une case de cote.', true); return; }
        last.value = 'ABS'; if (commit(last)) go(last.dataset.k, +last.dataset.i + 1);
      }),
      tool('Effacer la case', function () {
        if (!last || last.dataset.k === 'obs') { setMsg('Touchez d\'abord une case de cote.', true); return; }
        last.value = ''; commit(last);
      }), msg);
    main.append(bar, h('div', { class: 'wrap grid' }, h('table', { class: 'cg' }, thead, tb)));
    return main;
  }

  /* ---------- impression et export ---------- */
  async function donneesFiche(f) {
    var l = listeOf(f), R = {}, ex2 = f.examen2 !== false, m = f.maxima, sm = sumMax(m, ex2);
    (await D.byFiche(f.id)).forEach(function (r) { R[r.eleveId] = r; });
    var infos = [['ÉCOLE', f.etablissement || ''], ['CLASSE', f.classe + ' — ' + f.annee], ['COURS', f.cours], ['TITULAIRE', f.titulaire || '']];
    var heads = ['N°', 'NOM & POST-NOM', 'SEXE', '1ère P /' + m.p1, '2ème P /' + m.p2, 'EXAM /' + m.e1, 'TOT /' + sm.t1,
      '3ème P /' + m.p3, '4ème P /' + m.p4, 'EXAM /' + m.e2, 'TOT /' + sm.t2, 'TG /' + sm.tg, 'OBS'];
    var rows = l.eleves.map(function (e, i) {
      var r = R[e.id] || {}, t = totals(r, ex2);
      return [i + 1, nomComplet(e), e.sexe || '', r.p1, r.p2, r.e1, t.t1, r.p3, r.p4, r.e2, t.t2, t.tg, r.obs]
        .map(function (v) { return v == null ? '' : v; });
    });
    return { infos: infos, heads: heads, rows: rows };
  }
  function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function htmlFiche(d) {
    function tr(c, tag) { return '<tr>' + c.map(function (v, i) { return '<' + tag + (i === 1 ? ' class="nom"' : '') + '>' + esc(typeof v === 'number' ? String(v).replace('.', ',') : v) + '</' + tag + '>'; }).join('') + '</tr>'; }
    return '<h2>FICHE DE COTATION</h2>' + d.infos.map(function (x) { return '<p><b>' + x[0] + ' : </b>' + esc(x[1]) + '</p>'; }).join('') +
      '<table><thead>' + tr(d.heads, 'th') + '</thead><tbody>' + d.rows.map(function (r) { return tr(r, 'td'); }).join('') + '</tbody></table>';
  }
  var CSS_DOC = 'body{font-family:Arial,sans-serif;font-size:10pt}h2{text-align:center}p{margin:2px 0}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #000;padding:2px 4px;text-align:center}.nom{text-align:left}';
  function nomFichier(f, ext) { return ('Fiche_' + f.classe + '_' + f.cours).replace(/[\\/:*?"<>|\s]+/g, '_') + '.' + ext; }
  async function imprimer(f) {
    var z = document.getElementById('impression');
    if (!z) { z = h('div', { id: 'impression' }); document.body.append(z); }
    z.innerHTML = htmlFiche(await donneesFiche(f));
    window.print();
  }
  /* Vrais fichiers PDF, XLSX et DOCX créés dans le navigateur, sans module externe. */
  function telecharger(nom, type, parts) {
    var a = h('a', { href: URL.createObjectURL(new Blob(parts, { type: type })), download: nom });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    toast('Fichier créé dans Téléchargements : ' + nom);
  }
  function crc32(u) { var c = -1, i, k; for (i = 0; i < u.length; i++) { c ^= u[i]; for (k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return (c ^ -1) >>> 0; }
  function zip(fichiers) {
    var te = new TextEncoder(), out = [], dir = [], pos = 0, taille = 0;
    function le(v, n) { var r = []; while (n--) { r.push(v & 255); v >>>= 8; } return r; }
    Object.keys(fichiers).forEach(function (nom) {
      var n = te.encode(nom), d = te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + fichiers[nom]);
      var commun = [].concat(le(20, 2), le(0, 2), le(0, 2), le(0, 2), le(33, 2), le(crc32(d), 4), le(d.length, 4), le(d.length, 4), le(n.length, 2), le(0, 2));
      var loc = new Uint8Array([].concat(le(0x04034b50, 4), commun));
      var cen = new Uint8Array([].concat(le(0x02014b50, 4), le(20, 2), commun, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(pos, 4)));
      out.push(loc, n, d); dir.push(cen, n); pos += loc.length + n.length + d.length; taille += cen.length + n.length;
    });
    var nb = Object.keys(fichiers).length;
    return out.concat(dir, [new Uint8Array([].concat(le(0x06054b50, 4), le(0, 4), le(nb, 2), le(nb, 2), le(taille, 4), le(pos, 4), le(0, 2)))]);
  }
  function xml(v) { return esc(v).replace(/"/g, '&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ''); }
  function fr(v) { return typeof v === 'number' ? String(v).replace('.', ',') : String(v); }
  var NS = 'http://schemas.openxmlformats.org/', OD = NS + 'officeDocument/2006/relationships';
  function paquet(principal, type, autres, fichiers) {
    var base = 'application/vnd.openxmlformats-officedocument.';
    fichiers['[Content_Types].xml'] = '<Types xmlns="' + NS + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [[principal, type]].concat(autres).map(function (x) { return '<Override PartName="/' + x[0] + '" ContentType="' + base + x[1] + '+xml"/>'; }).join('') + '</Types>';
    fichiers['_rels/.rels'] = '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + OD + '/officeDocument" Target="' + principal + '"/></Relationships>';
    return zip(fichiers);
  }
  async function exporterExcel(f) {
    var d = await donneesFiche(f), S_ = NS + 'spreadsheetml/2006/main';
    var lignes = [['FICHE DE COTATION']].concat(d.infos.map(function (x) { return [x[0] + ' : ' + x[1]]; }), [[]], [d.heads], d.rows);
    var debut = d.infos.length + 2;
    var data = lignes.map(function (l, i) {
      return '<row r="' + (i + 1) + '">' + l.map(function (v, j) {
        var ref = String.fromCharCode(65 + j) + (i + 1), s = i >= debut ? ' s="1"' : i === 0 ? ' s="2"' : '';
        return typeof v === 'number' ? '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>' : '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var parts = paquet('xl/workbook.xml', 'spreadsheetml.sheet.main', [['xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet'], ['xl/styles.xml', 'spreadsheetml.styles']], {
      'xl/workbook.xml': '<workbook xmlns="' + S_ + '" xmlns:r="' + OD + '"><sheets><sheet name="Fiche" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + OD + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + OD + '/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': '<styleSheet xmlns="' + S_ + '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf borderId="1" applyBorder="1"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>',
      'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + S_ + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols><col min="1" max="1" width="6" customWidth="1"/><col min="2" max="2" width="32" customWidth="1"/><col min="3" max="12" width="10" customWidth="1"/><col min="13" max="13" width="18" customWidth="1"/></cols><sheetData>' + data + '</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0" footer="0"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>'
    });
    telecharger(nomFichier(f, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', parts);
  }
  var LARG = [28, 170, 34, 52, 52, 52, 52, 52, 52, 52, 52, 52, 82];
  async function exporterWord(f) {
    var d = await donneesFiche(f);
    function p(t, gras, centre) { return '<w:p><w:pPr><w:spacing w:after="0"/>' + (centre ? '<w:jc w:val="center"/>' : '') + '</w:pPr><w:r><w:rPr>' + (gras ? '<w:b/>' : '') + '<w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">' + xml(t) + '</w:t></w:r></w:p>'; }
    function tr(c, tete) { return '<w:tr>' + (tete ? '<w:trPr><w:tblHeader/></w:trPr>' : '') + c.map(function (v, i) { return '<w:tc><w:tcPr><w:tcW w:w="' + LARG[i] * 20 + '" w:type="dxa"/></w:tcPr>' + p(fr(v), tete, i !== 1) + '</w:tc>'; }).join('') + '</w:tr>'; }
    var bords = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (b) { return '<w:' + b + ' w:val="single" w:sz="4" w:color="000000"/>'; }).join('');
    var corps = p('FICHE DE COTATION', true, true) + d.infos.map(function (x) { return p(x[0] + ' : ' + x[1], true); }).join('') + p('') +
      '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>' + bords + '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="50" w:type="dxa"/><w:right w:w="50" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
      LARG.map(function (w) { return '<w:gridCol w:w="' + w * 20 + '"/>'; }).join('') + '</w:tblGrid>' + tr(d.heads, true) + d.rows.map(function (r) { return tr(r); }).join('') + '</w:tbl>';
    var parts = paquet('word/document.xml', 'wordprocessingml.document.main', [], {
      'word/document.xml': '<w:document xmlns:w="' + NS + 'wordprocessingml/2006/main"><w:body>' + corps + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>'
    });
    telecharger(nomFichier(f, 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', parts);
  }
  async function exporterPDF(f) {
    var d = await donneesFiche(f), pages = [], c, y;
    function pdfTxt(v) {
      return String(v).replace(/’/g, '\x92').replace(/‘/g, '\x91').replace(/–/g, '\x96').replace(/—/g, '\x97').replace(/[œ]/g, '\x9c').replace(/[Œ]/g, '\x8c')
        .replace(/[^\x20-\x7e\x91\x92\x96\x97\x8c\x9c\xa0-\xff]/g, '?').replace(/[\\()]/g, '\\$&');
    }
    function texte(x, yy, t, taille, gras) { c.push('BT /F' + (gras ? 2 : 1) + ' ' + taille + ' Tf ' + x + ' ' + yy + ' Td (' + pdfTxt(t) + ') Tj ET'); }
    function ligne(cells, gras) {
      var x = 30;
      cells.forEach(function (v, i) {
        var t = fr(v), max = Math.floor((LARG[i] - 6) / 4.4);
        if (t.length > max) t = t.slice(0, max - 1) + '.';
        c.push(x + ' ' + (y - 18) + ' ' + LARG[i] + ' 18 re S'); texte(x + 3, y - 12, t, 8, gras); x += LARG[i];
      });
      y -= 18;
    }
    function page() {
      c = ['0.5 w']; pages.push(c); y = 565;
      texte(355, y, 'FICHE DE COTATION', 13, true); y -= 20;
      d.infos.forEach(function (x) { texte(30, y, x[0] + ' : ' + x[1], 10, true); y -= 14; });
      y -= 4; ligne(d.heads, true);
    }
    page();
    d.rows.forEach(function (r) { if (y < 48) page(); ligne(r); });
    var police = function (n) { return '<< /Type /Font /Subtype /Type1 /BaseFont /' + n + ' /Encoding /WinAnsiEncoding >>'; };
    var obj = ['<< /Type /Catalog /Pages 2 0 R >>', '', police('Helvetica'), police('Helvetica-Bold')], kids = [];
    pages.forEach(function (p) {
      var s = p.join('\n'), n = obj.length + 1;
      kids.push(n + ' 0 R');
      obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>', '<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream');
    });
    obj[1] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>';
    var out = '%PDF-1.4\n', off = [];
    obj.forEach(function (o, i) { off.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = out.length;
    out += 'xref\n0 ' + (obj.length + 1) + '\n0000000000 65535 f \n' + off.map(function (o) { return ('000000000' + o).slice(-10) + ' 00000 n \n'; }).join('') +
      'trailer\n<< /Size ' + (obj.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    var u = new Uint8Array(out.length); for (var i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255;
    telecharger(nomFichier(f, 'pdf'), 'application/pdf', [u]);
  }
  function barreExport(f) {
    function b(txt, fn) { return h('button', { class: 'sec', type: 'button', text: txt, onclick: function () { fn(f).catch(function (e) { toast('Erreur : ' + e.message); }); } }); }
    return h('div', { class: 'acts' }, b('🖨️ Imprimer', imprimer), b('📄 PDF', exporterPDF), b('📊 Excel', exporterExcel), b('📝 Word', exporterWord));
  }

  var renderTk = 0, lastHash = null;
  async function render() {
    var tk = ++renderTk;
    var app = document.getElementById('app');
    var m = /^#\/fiche\/([^/]+)(?:\/(eleves|cotes|infos))?$/.exec(location.hash);
    var view = null;
    if (m) {
      var f = S.fiches.find(function (x) { return x.id === m[1]; });
      if (f) view = m[2] === 'eleves' ? viewEleves(f) : m[2] === 'infos' ? viewFiche(f) : await viewCotes(f);
      else { location.hash = '#/'; return; }
    } else view = viewDashboard();
    if (tk !== renderTk) return;
    app.textContent = '';
    app.append(header(), view);
    if (lastHash !== location.hash) { window.scrollTo(0, 0); lastHash = location.hash; }
  }

  /* ---------- démarrage ---------- */
  window.EBWA = { refresh: refresh, state: S, parseListe: parseListe, parseCote: parseCote, totals: totals,
    importBuffer: importBuffer, addEleves: addEleves, sumMax: sumMax };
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
