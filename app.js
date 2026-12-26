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
  var VERSION = 'v3.1';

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
      if (fm.examen2 === false && !fm.ex2v22) { fm.examen2 = true; fm.ex2v22 = true; await D.put('fiches', fm); }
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
    ex.checked = v.examen2 !== false;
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
      h('label', { class: 'chk' }, ex, ' Cette matière a un examen au 2e semestre'),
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

  /* ---------- menu ☰ et thèmes de couleur ---------- */
  var THEMES = [['vert', 'Vert', '#0f6b4f'], ['bleu', 'Bleu', '#1558a8'], ['violet', 'Violet', '#6b3fa0'], ['bordeaux', 'Bordeaux', '#8e2842'], ['ardoise', 'Gris ardoise', '#42525f'],
    ['marine', 'Bleu marine', '#163A5F'],
    ['ciel', 'Bleu ciel', '#3182CE'],
    ['royal', 'Bleu royal', '#1D4ED8'],
    ['noir', 'Noir et blanc', '#000000'],
    ['noirbleu', 'Bleu vif', '#2563EB'],
    ['nuit', 'Bleu nuit', '#0F172A'],
    ['petrole', 'Bleu pétrole', '#0E4F5C'],
    ['emeraude', 'Émeraude', '#065F46'],
    ['indigo', 'Indigo', '#312E81'],
    ['prune', 'Prune', '#4A1D4F'],
    ['rouge', 'Rouge académique', '#7F1D1D'],
    ['brun', 'Brun café', '#3F2A1D']];
  function themeActuel() { try { return localStorage.getItem('ebwa-couleur') || 'vert'; } catch (e) { return 'vert'; } }
  function appliquerTheme(id) {
    var t = THEMES.find(function (x) { return x[0] === id; }) || THEMES[0];
    document.documentElement.setAttribute('data-couleur', t[0]);
    var mt = document.querySelector('meta[name="theme-color"]'); if (mt) mt.setAttribute('content', t[2]);
    try { localStorage.setItem('ebwa-couleur', t[0]); } catch (e) { }
  }
  function themeMenu() {
    var box = h('div', { class: 'themes' });
    function dessiner() {
      box.textContent = '';
      THEMES.forEach(function (t) {
        var actif = t[0] === themeActuel();
        box.append(h('button', { class: 'sec', type: 'button', 'aria-pressed': String(actif), onclick: function () { appliquerTheme(t[0]); dessiner(); } },
          h('i', { style: 'background:linear-gradient(135deg,' + t[2] + ' 50%,' + (t[3] || t[2]) + ' 50%)' }), t[1] + (actif ? ' ✔' : '')));
      });
    }
    dessiner();
    modal('Thème', box, [{ label: 'Fermer' }]);
  }
  /* ---------- verrouillage par mot de passe (verrou d'écran, les données ne sont pas chiffrées) ---------- */
  var CLE_MDP = 'ecot-mdp', choixFichier = false;
  function lireMdp() { try { return JSON.parse(localStorage.getItem(CLE_MDP)); } catch (e) { return null; } }
  async function empreinte(sel, texte) {
    var b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sel + '|' + texte));
    return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
  }
  function champMdp(ph) { return h('input', { type: 'password', placeholder: ph, 'aria-label': ph, autocomplete: 'off' }); }
  /* Champ avec bouton pour voir ou cacher ce que l'on tape. */
  function voir(inp) {
    var b = h('button', { class: 'sec oeil', type: 'button', text: '👁 Afficher', 'aria-pressed': 'false', onclick: function () {
      var montrer = inp.type === 'password';
      inp.type = montrer ? 'text' : 'password';
      b.textContent = montrer ? '🙈 Masquer' : '👁 Afficher';
      b.setAttribute('aria-pressed', String(montrer));
    } });
    return h('div', { class: 'mdp' }, inp, b);
  }
  function verrouiller() {
    if (!lireMdp() || document.querySelector('.verrou')) return;
    var mdp = champMdp('Mot de passe'), err = h('div', { class: 'err' }), secours = false, modifier = false;
    var autres = Array.from(document.body.children);
    var oublie = h('button', { class: 'sec', type: 'button', text: 'Mot de passe oublié ?', onclick: function () {
      secours = true; mdp.type = 'text'; mdp.value = ''; mdp.placeholder = 'Code de secours'; err.textContent = ''; mdp.focus();
    } });
    var form = h('form', { class: 'form' }, h('img', { src: 'icon-192.png', alt: '' }), h('h2', { text: 'E-Cot est verrouillé' }),
      voir(mdp), err, h('button', { class: 'pri', type: 'submit', text: 'Déverrouiller' }),
      h('button', { class: 'sec', type: 'button', text: 'Modifier le mot de passe', onclick: function () { modifier = true; form.requestSubmit(); } }), oublie);
    var ecran = h('div', { class: 'verrou', role: 'dialog', 'aria-modal': 'true' }, form);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var puisModifier = modifier; modifier = false;
      var m = lireMdp(), saisi = secours ? mdp.value.trim().toUpperCase() : mdp.value;
      if (m && await empreinte(m.sel, saisi) !== (secours ? m.secours : m.hash)) { err.textContent = secours ? 'Code de secours incorrect.' : 'Mot de passe incorrect.'; mdp.value = ''; return; }
      if (secours) { localStorage.removeItem(CLE_MDP); toast('Verrou retiré : créez un nouveau mot de passe dans le menu'); }
      autres.forEach(function (x) { x.inert = false; });
      ecran.remove();
      if (puisModifier && !secours) mdpMenu();
    });
    autres.forEach(function (x) { x.inert = true; });
    document.body.append(ecran);
    mdp.focus();
  }
  async function enregistrerMdp(n1, n2) {
    if (n1.value.length < 4) throw new Error('Le mot de passe doit avoir au moins 4 caractères.');
    if (n1.value !== n2.value) throw new Error('Les deux mots de passe ne sont pas identiques.');
    var sel = uid(), code = Array.from(crypto.getRandomValues(new Uint8Array(4))).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('').toUpperCase();
    localStorage.setItem(CLE_MDP, JSON.stringify({ sel: sel, hash: await empreinte(sel, n1.value), secours: await empreinte(sel, code) }));
    setTimeout(function () {
      modal('Notez votre code de secours', h('div', { class: 'form' }, h('p', { class: 'code', text: code }),
        h('p', { text: 'Écrivez-le et gardez-le en lieu sûr. Il permet d\'ouvrir l\'application si vous oubliez le mot de passe. Il ne sera plus affiché.' })),
        [{ label: 'J\'ai noté le code', cls: 'pri' }]);
    }, 0);
  }
  function mdpMenu() {
    var m = lireMdp(), ancien = champMdp('Mot de passe actuel'), n1 = champMdp('Nouveau mot de passe'), n2 = champMdp('Confirmer le nouveau mot de passe');
    async function verifier() { if (m && await empreinte(m.sel, ancien.value) !== m.hash) throw new Error('Mot de passe actuel incorrect.'); }
    var boutons = [{ label: 'Annuler' }];
    if (m) boutons.push({ label: 'Retirer', cls: 'danger', fn: async function () { await verifier(); localStorage.removeItem(CLE_MDP); toast('Mot de passe retiré'); } });
    boutons.push({ label: m ? 'Modifier' : 'Activer', cls: 'pri', fn: async function () { await verifier(); await enregistrerMdp(n1, n2); } });
    modal(m ? 'Modifier le mot de passe' : 'Créer un mot de passe', h('div', { class: 'form' }, m && voir(ancien), voir(n1), voir(n2)), boutons);
  }
  /* Verrouille quand on quitte l'application, sauf pendant le choix d'un fichier à importer. */
  document.addEventListener('click', function (e) { if (e.target.type === 'file') choixFichier = true; }, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (!choixFichier) verrouiller(); } else choixFichier = false;
  });
  window.addEventListener('focus', function () { setTimeout(function () { choixFichier = false; }, 1000); });

  function ouvrirMenu() {
    var ov = h('div', { class: 'tiroir-fond', onclick: function (e) { if (e.target === ov) ov.remove(); } });
    function item(txt, fn) { return h('button', { type: 'button', text: txt, onclick: function () { ov.remove(); fn(); } }); }
    ov.append(h('nav', { class: 'tiroir', 'aria-label': 'Menu' },
      item('💾 Sauvegarde et restauration', backupMenu),
      item('📚 Fiches (' + S.fiches.filter(function (f) { return !f.archive; }).length + ')', function () { ui.arch = false; render(); }),
      item('🗂️ Anciennes fiches (' + S.fiches.filter(function (f) { return f.archive; }).length + ')', function () { ui.arch = true; render(); }),
      h('hr'),
      item('ℹ️ À propos', function () { location.hash = '#/apropos'; }),
      item('🎨 Thème', themeMenu),
      item(lireMdp() ? '🔒 Modifier le mot de passe' : '🔒 Mot de passe', mdpMenu)));
    document.body.append(ov);
  }

  /* ---------- vues ---------- */
  function header() {
    var accueil = !/^#\/fiche\//.test(location.hash);
    return h('header', null,
      accueil && h('button', { class: 'burger', type: 'button', 'aria-label': 'Ouvrir le menu', onclick: ouvrirMenu, text: '☰' }),
      h('img', { class: 'logo', src: 'icon-192.png', alt: '' }),
      h('div', { class: 'titre' }, h('h1', { text: 'E-Cot' }), h('p', { text: S.profil.etablissement + ' · ' + VERSION })),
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
    var holder = h('div', { id: 'liste' });
    if (ui.arch) main.append(h('h2', { text: 'Anciennes fiches' }), h('button', { class: 'sec big2', type: 'button', text: '← Retour aux fiches', onclick: function () { ui.arch = false; render(); } }));
    main.append(search, holder);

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
      h('button', { class: 'ouvrir', type: 'button', 'aria-label': 'Ouvrir la fiche ' + f.cours + ' ' + f.classe, onclick: function () { location.hash = '#/fiche/' + f.id; } },
        h('h3', { text: f.cours }), h('div', { class: 'meta' }, h('span', { text: '🏫 ' + f.classe }))),
      h('button', { class: 'points', type: 'button', 'aria-label': 'Actions de la fiche ' + f.cours, text: '⋮', onclick: function () { menuFiche(f); } }));
  }
  function menuFiche(f) {
    var ov = h('div', { class: 'tiroir-fond bas', onclick: function (e) { if (e.target === ov) ov.remove(); } });
    function item(txt, fn, cls) { return h('button', { type: 'button', class: cls || '', text: txt, onclick: function () { ov.remove(); fn(); } }); }
    ov.append(h('nav', { class: 'feuille', 'aria-label': 'Actions' },
      h('b', { text: f.cours + ' — ' + f.classe }),
      item('📂 Ouvrir', function () { location.hash = '#/fiche/' + f.id; }),
      item('🖨️ Imprimer', function () { imprimerFiche(f); }),
      item('✏️ Modifier', function () { ficheForm(f); }),
      item('🔤 Renommer', function () { renameFiche(f); }),
      item('📄 Dupliquer', function () { duplicateFiche(f); }),
      item(f.archive ? '↩️ Restaurer' : '🗄️ Archiver', function () { archiveFiche(f); }),
      item('ℹ️ Propriétés', function () { proprietes(f); }),
      item('🗑️ Supprimer', function () { deleteFiche(f); }, 'suppr')));
    document.body.append(ov);
  }
  /* Réussite : au moins 50 % du maximum des colonnes déjà cotées. Abandons et exclus : mention dans la colonne OBS. */
  async function proprietes(f) {
    var R = {}; (await D.byFiche(f.id)).forEach(function (r) { R[r.eleveId] = r; });
    var l = listeOf(f), eleves = l ? l.eleves : [], ex2 = f.examen2 !== false;
    var cols = ['p1', 'p2', 'e1', 'p3', 'p4'].concat(ex2 ? ['e2'] : []);
    var faites = cols.filter(function (k) { return eleves.some(function (e) { return R[e.id] && typeof R[e.id][k] === 'number'; }); });
    var max = faites.reduce(function (n, k) { return n + f.maxima[k]; }, 0);
    var reussites = 0, echecs = 0, abandons = 0, exclus = 0, nonCotes = 0;
    eleves.forEach(function (e) {
      var r = R[e.id] || {}, obs = norm(r.obs);
      if (/abandon/.test(obs)) { abandons++; return; }
      if (/exclu/.test(obs)) { exclus++; return; }
      var notes = faites.filter(function (k) { return typeof r[k] === 'number'; });
      if (!notes.length) { nonCotes++; return; }
      var total = notes.reduce(function (n, k) { return n + r[k]; }, 0);
      if (total >= max / 2) reussites++; else echecs++;
    });
    function row(a, b) { return h('div', { class: 'kv' }, h('span', { text: a }), h('b', { text: String(b) })); }
    modal('Propriétés — ' + f.cours, h('div', null,
      row('Classe', f.classe), row('Année scolaire', f.annee), row('Titulaire du cours', f.titulaire || '—'),
      row('Dernière modification', fmtDate(f.updatedAt)), row('Effectif des élèves', effectif(f)),
      row('Réussites', reussites), row('Échecs', echecs), row('Abandons', abandons), row('Exclus', exclus), row('Non cotés', nonCotes),
      h('p', { text: 'Réussite à partir de 50 % des colonnes déjà cotées' + (faites.length < cols.length ? ' (résultat provisoire)' : '') + '. Pour un abandon ou une exclusion, écrivez « Abandon » ou « Exclu » dans la colonne OBS de l’élève.' })),
      [{ label: 'Fermer' }]);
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

  /* ================= ENREGISTRER LA FICHE (Excel, Word, PDF) ================= */
  async function modelOf(f) {
    var l = listeOf(f), R = {}, ex2 = f.examen2 !== false;
    (await D.byFiche(f.id)).forEach(function (r) { R[r.eleveId] = r; });
    var rows = l.eleves.map(function (e, i) {
      var r = R[e.id] || {}, t = totals(r, ex2);
      function g(k) { return r[k] == null ? null : r[k]; }
      return { n: i + 1, nom: nomComplet(e), sexe: e.sexe || '', p1: g('p1'), p2: g('p2'), e1: g('e1'), p3: g('p3'), p4: g('p4'), e2: ex2 ? g('e2') : null,
        t1: t.t1, t2: t.t2, tg: t.tg, obs: r.obs || '' };
    });
    return { etab: f.etablissement, classe: f.classe, annee: f.annee, cours: f.cours, titulaire: f.titulaire, ex2: ex2,
      maxima: f.maxima, mt: sumMax(f.maxima, ex2), rows: rows };
  }
  function printFiche(m) {
    var old = document.getElementById('printzone'); if (old) old.remove();
    var z = EXP.printNode(m);
    document.body.append(z); document.body.classList.add('printing');
    function done() { document.body.classList.remove('printing'); z.remove(); window.removeEventListener('afterprint', done); }
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); }, 200);
  }
  async function imprimerFiche(f) {
    try {
      var m = await modelOf(f);
      if (!m.rows.length) { toast('Cette fiche n\'a aucun élève : rien à imprimer.'); return; }
      printFiche(m);
    } catch (e) { toast('Impression impossible : ' + (e.message || e)); }
  }
  function exportMenu(f) {
    var status = h('p', { class: 'okmsg' });
    function opt(label, sub, kind) {
      return h('button', { class: 'pri exb', type: 'button', onclick: async function () {
        status.className = 'okmsg'; status.textContent = 'Préparation du fichier…';
        try {
          var m = await modelOf(f);
          if (!m.rows.length) { status.className = 'okmsg bad'; status.textContent = 'Cette fiche n\'a aucun élève : importez ou ajoutez les élèves d\'abord.'; return; }
          if (kind === 'pdf') { status.textContent = 'Ouverture de l\'impression : choisissez « Enregistrer au format PDF » ou une imprimante.'; printFiche(m); return; }
          if (kind === 'xlsx' && !window.ExcelJS) throw new Error('Module Excel introuvable (exceljs.min.js manquant dans le dépôt GitHub).');
          if (kind === 'docx' && !window.JSZip) throw new Error('Module Word introuvable (jszip.min.js manquant dans le dépôt GitHub).');
          var blob = kind === 'xlsx' ? await EXP.xlsx(m) : await EXP.docx(m);
          var name = EXP.fileName(m, kind);
          EXP.download(blob, name);
          status.textContent = '✔ Fichier enregistré : ' + name + ' — cherchez-le dans « Téléchargements » de votre téléphone.';
        } catch (e) { status.className = 'okmsg bad'; status.textContent = 'Échec : ' + (e.message || e); }
      } }, h('b', { text: label }), h('small', { text: sub }));
    }
    modal('Enregistrer la fiche', h('div', { class: 'form' },
      h('p', { class: 'hint', text: 'Vos cotes sont déjà enregistrées automatiquement dans l\'application. Ici, vous créez une copie de la fiche dans un autre format, que vous pouvez envoyer ou imprimer.' }),
      opt('📗 Excel (.xlsx)', 'Tableau avec formules, prêt à imprimer', 'xlsx'),
      opt('📘 Word (.docx)', 'Document au modèle de la fiche officielle', 'docx'),
      opt('📄 PDF / Imprimer', 'Format A4 paysage', 'pdf'),
      status), [{ label: 'Fermer' }]);
  }

  /* ---------- sauvegarde complète de l'application ---------- */
  async function makeBackup() {
    var data = { app: 'EBWA_COTES', format: 1, date: new Date().toISOString(),
      fiches: await D.all('fiches'), listes: await D.all('listes'), cotes: await D.all('cotes'), meta: await D.all('meta') };
    var d = new Date(), pad = function (n) { return String(n).padStart(2, '0'); };
    var name = 'E-Cot sauvegarde ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
    EXP.download(new Blob([JSON.stringify(data)], { type: 'application/json' }), name);
    return name;
  }
  function backupMenu() {
    var status = h('p', { class: 'okmsg' });
    var file = h('input', { type: 'file', id: 'bkf', accept: '.json,application/json' });
    file.addEventListener('change', function () {
      var fl = file.files[0]; if (!fl) return;
      var rd = new FileReader();
      rd.onload = function () {
        var data;
        try { data = JSON.parse(rd.result); } catch (e) { data = null; }
        if (!data || data.app !== 'EBWA_COTES' || !Array.isArray(data.fiches) || !Array.isArray(data.listes) || !Array.isArray(data.cotes)) {
          status.className = 'okmsg bad'; status.textContent = 'Ce fichier n\'est pas une sauvegarde E-Cot valide. Rien n\'a été modifié.'; file.value = ''; return;
        }
        confirmBox('Restaurer cette sauvegarde ?',
          'Elle contient ' + data.fiches.length + ' fiche(s), ' + data.listes.length + ' liste(s) d\'élèves et ' + data.cotes.length + ' cote(s). Les données actuelles de cet appareil seront REMPLACÉES. Téléchargez d\'abord une copie de sécurité si vous hésitez.',
          'Remplacer et restaurer', true, async function () {
            var st = ['fiches', 'listes', 'cotes', 'meta'];
            for (var i = 0; i < st.length; i++) { await D.clear(st[i]); }
            for (var j = 0; j < data.fiches.length; j++) await D.put('fiches', data.fiches[j]);
            for (j = 0; j < data.listes.length; j++) await D.put('listes', data.listes[j]);
            for (j = 0; j < data.cotes.length; j++) await D.put('cotes', data.cotes[j]);
            var meta = Array.isArray(data.meta) ? data.meta : [];
            for (j = 0; j < meta.length; j++) await D.put('meta', meta[j]);
            location.hash = '#/'; await refresh(); toast('Sauvegarde restaurée');
          });
        file.value = '';
      };
      rd.readAsText(fl);
    });
    modal('Sauvegarde et restauration', h('div', { class: 'form' },
      h('p', { class: 'hint', text: 'Une sauvegarde contient toutes vos fiches, listes d\'élèves et cotes. Faites-en une régulièrement et conservez-la (WhatsApp, e-mail, ordinateur) : elle permet de tout retrouver si le téléphone est changé ou réinitialisé.' }),
      h('button', { class: 'pri exb', type: 'button', onclick: async function () {
        try { var n = await makeBackup(); status.className = 'okmsg'; status.textContent = '✔ Sauvegarde enregistrée : ' + n + ' — dans « Téléchargements ».'; }
        catch (e) { status.className = 'okmsg bad'; status.textContent = 'Échec : ' + (e.message || e); }
      } }, h('b', { text: '⬇️ Télécharger une sauvegarde' }), h('small', { text: 'Fichier .json avec toutes vos données' })),
      h('label', { class: 'btn sec exb', for: 'bkf' }, h('b', { text: '⬆️ Restaurer une sauvegarde' }), h('small', { text: 'Choisir un fichier .json' })), file,
      status), [{ label: 'Fermer' }]);
  }

  /* ================= COTES ================= */
  var KS = ['p1', 'p2', 'e1', 'p3', 'p4', 'e2'];
  function r2(x) { return Math.round(x * 100) / 100; }
  function disp(v) { return v == null ? '' : v === 'ABS' ? 'OBS' : String(v).replace('.', ','); }

  /* Valide une saisie : renvoie {v} (null, 'ABS' ou nombre) ou {err}. */
  function parseCote(txt, max, dec) {
    var t = String(txt).trim();
    if (t === '') return { v: null };
    if (/^(obs|o|abs|a)$/i.test(t)) return { v: 'ABS' };
    t = t.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(t)) return { err: 'Saisissez un nombre (ou OBS).' };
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
        h('button', { class: 'pri', type: 'button', text: '💾 Enregistrer la fiche (Excel, Word, PDF)', onclick: function () { exportMenu(f); } }),
        imp[0], imp[1],
        h('button', { class: 'pri', type: 'button', text: '➕ Ajouter un élève', onclick: function () { eleveForm(f, l, null); } }),
        h('button', { class: 'sec', type: 'button', text: '📋 Coller une liste', onclick: function () { pasteForm(f, l); } }),
        h('button', { class: 'sec', type: 'button', text: '👥 Gérer la liste', onclick: function () { location.hash = '#/fiche/' + f.id + '/eleves'; } }),
        h('button', { class: 'sec', type: 'button', text: '⚙️ Paramètres', onclick: function () { location.hash = '#/fiche/' + f.id + '/infos'; } }))));
    if (!els.length) {
      main.append(h('div', { class: 'card empty' },
        h('b', { text: 'La liste des élèves est vide.' }), h('br'),
        'Appuyez sur « 📥 Importer Excel » pour charger vos élèves depuis un fichier, ou sur « ➕ Ajouter un élève ». Leurs numéros et leurs noms apparaîtront ici automatiquement, avec une case à remplir pour chaque cote.'));
      return main;
    }
    main.append(h('p', { class: 'hint', text: 'Vos cotes sont enregistrées automatiquement sur cet appareil. « Enregistrer la fiche » crée une copie Excel, Word ou PDF. ' + els.length + ' élève(s). Entrée ou ↓ : élève suivant (même colonne). ↑ : élève précédent. OBS : observation. La ligne grise sous les titres donne les maxima. Cote en rouge : moins de la moitié du maximum.' }));
    var msg = h('span', { class: 'cmsg' }), msgT = null, last = null;
    function setMsg(t, err) {
      msg.textContent = t; msg.className = 'cmsg' + (err ? ' bad' : '');
      clearTimeout(msgT); msgT = setTimeout(function () { msg.textContent = ''; }, 4000);
    }
    var cols = {}; K.forEach(function (k) { cols[k] = []; });
    var refs = [], obsIn = [];

    /* En-tête conforme à la fiche officielle : titres, puis ligne grise des maxima. */
    var cDefs = [['1èrP', 'p1', 's1', f.maxima.p1], ['2èmP', 'p2', 's1', f.maxima.p2], ['EXAM', 'e1', 's1', f.maxima.e1], ['TOT', 't1', 'tt', sm.t1],
      ['3èmP', 'p3', 's2', f.maxima.p3], ['4èmP', 'p4', 's2', f.maxima.p4]];
    if (ex2) cDefs.push(['EXAM', 'e2', 's2', f.maxima.e2]);
    cDefs.push(['TOT', 't2', 'tt', sm.t2], ['TG', 'tg', 'tt', sm.tg]);
    var thead = h('thead', null,
      h('tr', null, h('th', { rowspan: '2', text: 'N°' }), h('th', { rowspan: '2', class: 'lft nm', text: 'NOMS ET POST-NOMS' }),
        h('th', { rowspan: '2', class: 'vert' }, h('span', { text: 'SEXE' })),
        cDefs.map(function (d) { return h('th', { class: d[2], text: d[0] }); }), h('th', { rowspan: '2', text: 'OBS' })),
      h('tr', { class: 'mxrow' }, cDefs.map(function (d) { return h('th', { class: 'mx ' + d[2], text: String(d[3]) }); })));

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
      tool('OBS', function () {
        if (!last || last.dataset.k === 'obs') { setMsg('Touchez d\'abord une case de cote.', true); return; }
        last.value = 'OBS'; if (commit(last)) go(last.dataset.k, +last.dataset.i + 1);
      }),
      tool('Effacer la case', function () {
        if (!last || last.dataset.k === 'obs') { setMsg('Touchez d\'abord une case de cote.', true); return; }
        last.value = ''; commit(last);
      }), msg);
    main.append(bar, h('div', { class: 'wrap grid' }, h('table', { class: 'cg' }, thead, tb)));
    return main;
  }

  /* ================= À PROPOS ================= */
  function viewApropos() {
    function p(t) { return h('p', { text: t }); }
    function titre(t) { return h('h3', { text: t }); }
    function point(n, t) { return h('li', null, h('b', { text: n + ' : ' }), t); }
    return h('main', { class: 'apropos' },
      h('article', null,
        h('img', { src: 'photo-serge.jpg?v=32', alt: 'Ir Serge FALANKA', width: '720', height: '960' }),
        h('h2', { text: 'À PROPOS DU CONCEPTEUR ET DE L’APPLICATION' }),
        h('p', null, h('b', { text: 'Concepteur : Ir Serge FALANKA' })),
        p('Cette application est conçue et développée par Ir Serge FALANKA, ingénieur concepteur et développeur congolais, évoluant en République démocratique du Congo (RDC), dans la province du Kwilu, territoire d’Idiofa.'),
        p('Il exerce actuellement les fonctions d’Assistant et de Chef de Section à l’ISIPA-IDIOFA. Il intervient également en qualité d’enseignant d’informatique à l’ITP Ebwa.'),
        p('Passionné par les nouvelles technologies de l’information et de la communication (NTIC), il se spécialise dans la conception, l’analyse et le développement de solutions informatiques, notamment des applications de bureau (Desktop) et des applications mobiles.'),
        p('Son approche professionnelle repose sur l’innovation technologique, la recherche de solutions adaptées aux besoins des utilisateurs et la transformation numérique des institutions et des organisations.'),
        titre('Historique et évolution de l’application'),
        p('La première version de cette application a été officiellement lancée le 1er septembre 2026. Elle s’inscrit dans une démarche de modernisation et d’amélioration des processus de gestion et de traitement des données scolaires.'),
        p('Dans le cadre de son évolution continue, une nouvelle version a été développée et officiellement lancée le 24 décembre 2026. Cette mise à jour majeure introduit une fonctionnalité destinée à simplifier et à optimiser le travail des enseignants dans le traitement des résultats scolaires.'),
        p('Désormais, au lieu de soumettre des fiches de cotation sous format papier pour leur exploitation manuelle, les enseignants peuvent utiliser des fiches de cotation électroniques. Les données introduites sont ensuite traitées automatiquement par l’application, notamment pour le calcul des points.'),
        titre('Objectifs et valeur ajoutée de cette version'),
        p('Cette nouvelle version poursuit plusieurs objectifs essentiels :'),
        h('ul', null,
          point('Automatisation des calculs', 'réduire les opérations manuelles grâce au traitement automatique des points.'),
          point('Gain de temps', 'accélérer le processus de calcul des points.'),
          point('Réduction des erreurs', 'limiter les risques d’erreurs liés aux calculs manuels.'),
          point('Modernisation des pratiques pédagogiques', 'encourager l’adoption des outils numériques dans le travail quotidien des enseignants.'),
          point('Efficacité professionnelle', 'mettre à la disposition du personnel enseignant un outil numérique fiable, pratique et adapté à ses besoins.')),
        titre('Vision du concepteur'),
        p('À travers cette réalisation, Ir Serge FALANKA entend contribuer à la modernisation du secteur éducatif par l’intégration de solutions numériques performantes.'),
        p('Cette initiative traduit une conviction : le numérique doit être un levier de simplification du travail, d’amélioration de la qualité des services et de modernisation des institutions.'),
        h('hr'),
        p('Concepteur et développeur : Ir Serge FALANKA'),
        p('Localisation : Idiofa, province du Kwilu, République démocratique du Congo.'),
        h('p', null, 'Contact professionnel : ', h('a', { href: 'mailto:sergefalanka40@gmail.com', text: 'sergefalanka40@gmail.com' })),
        p('Version actuelle : Mise à jour du 24 décembre 2026.')),
      h('div', { class: 'retour' }, backTo('← Retour à l’accueil', '#/')));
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
    } else view = location.hash === '#/apropos' ? viewApropos() : viewDashboard();
    if (tk !== renderTk) return;
    app.textContent = '';
    if (location.hash === '#/apropos') app.append(view); else app.append(header(), view);
    if (lastHash !== location.hash) { window.scrollTo(0, 0); lastHash = location.hash; }
  }

  /* ---------- démarrage ---------- */
  window.EBWA = { modelOf: modelOf, refresh: refresh, state: S, parseListe: parseListe, parseCote: parseCote, totals: totals,
    importBuffer: importBuffer, addEleves: addEleves, sumMax: sumMax };
  async function start() {
    try {
      appliquerTheme(themeActuel());
      verrouiller();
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
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
