'use strict';
/* EBWA_COTES - enregistrement de la fiche : Excel (.xlsx), Word (.docx), impression / PDF.
   Tout fonctionne sans connexion Internet (bibliothèques locales ExcelJS et JSZip).
   Le « modèle » m est préparé par app.js :
   { etab, classe, annee, cours, titulaire, ex2, maxima:{p1..e2}, mt:{t1,t2,tg},
     rows:[{ n, nom, sexe, p1,p2,e1,p3,p4,e2 (nombre | 'ABS' | null), t1,t2,tg (nombre | null), obs }] } */
window.EXP = (function () {
  var MIME_X = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var MIME_W = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  /* Colonnes de la fiche officielle (l'examen du 2e semestre est facultatif). */
  function colDefs(m) {
    var c = [['1èrP', 'p1', m.maxima.p1], ['2èmP', 'p2', m.maxima.p2], ['EXAM', 'e1', m.maxima.e1], ['TOT', 't1', m.mt.t1],
      ['3èmP', 'p3', m.maxima.p3], ['4èmP', 'p4', m.maxima.p4]];
    if (m.ex2) c.push(['EXAM', 'e2', m.maxima.e2]);
    c.push(['TOT', 't2', m.mt.t2], ['TG', 'tg', m.mt.tg]);
    return c.map(function (x) { return { t: x[0], k: x[1], max: x[2], tot: x[1] === 't1' || x[1] === 't2' || x[1] === 'tg' }; });
  }
  function low(d, v) { return typeof v === 'number' && v < d.max / 2; }
  function show(v) { return v == null ? '' : String(v).replace('.', ','); }
  function clean(s) { return String(s || '').replace(/[\/\\]/g, '-').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim(); }
  function fileName(m, ext) { return 'Fiche de cotation - ' + (clean(m.cours) || 'cours') + ' - ' + (clean(m.classe) || 'classe') + '.' + ext; }

  /* ---------------- Excel ---------------- */
  async function xlsx(m) {
    var cd = colDefs(m), wb = new ExcelJS.Workbook();
    wb.creator = 'EBWA_COTES'; wb.created = new Date();
    var ws = wb.addWorksheet('Fiche de cotation', {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } }
    });
    var nc = 3 + cd.length + 1, HR = 7, MR = 8, first = 9;
    ws.columns = [{ width: 5 }, { width: 38 }, { width: 6 }].concat(cd.map(function () { return { width: 8.5 }; })).concat([{ width: 26 }]);
    var thin = { style: 'thin', color: { argb: 'FF000000' } }, box = { top: thin, left: thin, bottom: thin, right: thin };
    var font = { name: 'Calibri', size: 10 };
    function line(r, txt, o) {
      ws.mergeCells(r, 1, r, nc);
      var c = ws.getCell(r, 1); c.value = txt;
      c.font = Object.assign({ name: 'Calibri', size: o && o.size || 11, bold: !!(o && o.bold) }, {});
      c.alignment = { horizontal: o && o.center ? 'center' : 'left', vertical: 'middle' };
    }
    line(1, 'FICHE DE COTATION', { bold: true, size: 15, center: true });
    line(2, 'ÉCOLE : ' + (m.etab || ''), { bold: true });
    line(3, 'CLASSE : ' + (m.classe || '') + '   (année scolaire ' + (m.annee || '') + ')', { bold: true });
    line(4, 'COURS : ' + (m.cours || ''), { bold: true });
    line(5, 'TITULAIRE : ' + (m.titulaire || ''), { bold: true });
    ws.getRow(1).height = 24;

    /* en-têtes */
    var gray = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
    function hd(r, c, v, o) {
      var cell = ws.getCell(r, c); if (v !== undefined) cell.value = v; cell.border = box; cell.fill = gray;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.alignment = Object.assign({ horizontal: 'center', vertical: 'middle', wrapText: true }, o || {});
    }
    ws.mergeCells(HR, 1, MR, 1); hd(HR, 1, 'N°'); hd(MR, 1, undefined);
    ws.mergeCells(HR, 2, MR, 2); hd(HR, 2, 'NOMS ET POST-NOMS'); hd(MR, 2, undefined);
    ws.mergeCells(HR, 3, MR, 3); hd(HR, 3, 'SEXE', { textRotation: 90 }); hd(MR, 3, undefined);
    var colIdx = {};
    cd.forEach(function (d, j) { colIdx[d.k] = 4 + j; hd(HR, 4 + j, d.t); hd(MR, 4 + j, d.max); });
    ws.mergeCells(HR, nc, MR, nc); hd(HR, nc, 'OBS'); hd(MR, nc, undefined);
    ws.getRow(HR).height = 20; ws.getRow(MR).height = 18;

    function L(k) { return ws.getColumn(colIdx[k]).letter; }
    var last = first + m.rows.length - 1;
    m.rows.forEach(function (r, i) {
      var rn = first + i, row = ws.getRow(rn);
      function put(c, v, o) {
        var cell = ws.getCell(rn, c); cell.value = v; cell.border = box; cell.font = font;
        cell.alignment = Object.assign({ horizontal: 'center', vertical: 'middle' }, o || {});
        return cell;
      }
      put(1, r.n); put(2, r.nom, { horizontal: 'left' }); put(3, r.sexe || '');
      cd.forEach(function (d, j) {
        var c = 4 + j, cell;
        if (!d.tot) {
          cell = put(c, r[d.k] == null ? null : r[d.k] === 'ABS' ? 'OBS' : r[d.k]);
          if (r[d.k] === 'ABS') cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF666666' } };
        } else {
          var f, res = r[d.k] == null ? '' : r[d.k];
          if (d.k === 't1') f = 'IF(COUNT(' + L('p1') + rn + ':' + L('e1') + rn + ')=0,"",SUM(' + L('p1') + rn + ':' + L('e1') + rn + '))';
          else if (d.k === 't2') { var endK = m.ex2 ? 'e2' : 'p4'; f = 'IF(COUNT(' + L('p3') + rn + ':' + L(endK) + rn + ')=0,"",SUM(' + L('p3') + rn + ':' + L(endK) + rn + '))'; }
          else f = 'IF(AND(' + L('t1') + rn + '="",' + L('t2') + rn + '=""),"",SUM(' + L('t1') + rn + ',' + L('t2') + rn + '))';
          cell = put(c, { formula: f, result: res });
          cell.font = { name: 'Calibri', size: 10, bold: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
        }
      });
      put(nc, r.obs || '', { horizontal: 'left', wrapText: true });
      row.height = 17;
    });
    /* cotes sous la moitié du maximum : en rouge (se met à jour dans Excel) */
    if (m.rows.length) cd.forEach(function (d, j) {
      var l = ws.getColumn(4 + j).letter;
      ws.addConditionalFormatting({ ref: l + first + ':' + l + last, rules: [{ type: 'cellIs', operator: 'lessThan', formulae: [l + '$' + MR + '/2'],
        style: { font: { color: { argb: 'FFC00000' } } } }] });
    });
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: MR }];
    ws.pageSetup.printTitlesRow = HR + ':' + MR;
    ws.headerFooter.oddFooter = '&L&8EBWA_COTES&C&8' + (m.cours || '').replace(/&/g, '') + ' - ' + (m.classe || '').replace(/&/g, '') + '&R&8Page &P / &N';
    var buf = await wb.xlsx.writeBuffer();
    return new Blob([buf], { type: MIME_X });
  }

  /* ---------------- Word ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function wp(txt, o) {
    o = o || {};
    return '<w:p><w:pPr><w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after || 0) + '"/><w:jc w:val="' + (o.jc || 'left') + '"/></w:pPr>' +
      (txt === '' ? '' : '<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' + (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') +
        (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + '<w:sz w:val="' + (o.sz || 18) + '"/></w:rPr><w:t xml:space="preserve">' + esc(txt) + '</w:t></w:r>') + '</w:p>';
  }
  function tc(w, txt, o) {
    o = o || {};
    return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (o.vm ? '<w:vMerge' + (o.vm === 'restart' ? ' w:val="restart"' : '') + '/>' : '') +
      (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : '') + (o.rot ? '<w:textDirection w:val="btLr"/>' : '') +
      '<w:vAlign w:val="center"/></w:tcPr>' + wp(txt, { jc: o.jc || 'center', b: o.b, i: o.i, color: o.color, sz: o.sz }) + '</w:tc>';
  }
  async function docx(m) {
    var cd = colDefs(m), nW = 960, wN = 500, wS = 520, wO = 1900, usable = 15700;
    var wName = usable - wN - wS - wO - nW * cd.length;
    var grid = [wN, wName, wS].concat(cd.map(function () { return nW; })).concat([wO]);
    var hdrCtl = '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>';
    var r1 = '<w:tr>' + hdrCtl + tc(wN, 'N°', { vm: 'restart', fill: 'D9D9D9', b: 1 }) + tc(wName, 'NOMS ET POST-NOMS', { vm: 'restart', fill: 'D9D9D9', b: 1 }) +
      tc(wS, 'SEXE', { vm: 'restart', fill: 'D9D9D9', b: 1, rot: 1, sz: 16 }) +
      cd.map(function (d) { return tc(nW, d.t, { fill: 'D9D9D9', b: 1 }); }).join('') + tc(wO, 'OBS', { vm: 'restart', fill: 'D9D9D9', b: 1 }) + '</w:tr>';
    var r2 = '<w:tr>' + hdrCtl + tc(wN, '', { vm: 'cont', fill: 'D9D9D9' }) + tc(wName, '', { vm: 'cont', fill: 'D9D9D9' }) + tc(wS, '', { vm: 'cont', fill: 'D9D9D9' }) +
      cd.map(function (d) { return tc(nW, show(d.max), { fill: 'D9D9D9', b: 1 }); }).join('') + tc(wO, '', { vm: 'cont', fill: 'D9D9D9' }) + '</w:tr>';
    var body = m.rows.map(function (r) {
      return '<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="300"/></w:trPr>' + tc(wN, r.n, {}) + tc(wName, r.nom, { jc: 'left' }) + tc(wS, r.sexe || '', {}) +
        cd.map(function (d) {
          var v = r[d.k];
          return tc(nW, v === 'ABS' ? 'OBS' : show(v), { b: d.tot, i: v === 'ABS', fill: d.tot ? 'F2F2F2' : '', color: low(d, v) ? 'C00000' : (v === 'ABS' ? '666666' : '') });
        }).join('') + tc(wO, r.obs || '', { jc: 'left', sz: 16 }) + '</w:tr>';
    }).join('');
    var b = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (x) { return '<w:' + x + ' w:val="single" w:sz="4" w:space="0" w:color="000000"/>'; }).join('') + '</w:tblBorders>';
    var tbl = '<w:tbl><w:tblPr><w:tblW w:w="' + usable + '" w:type="dxa"/>' + b + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="50" w:type="dxa"/><w:right w:w="50" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      '<w:tblGrid>' + grid.map(function (g) { return '<w:gridCol w:w="' + g + '"/>'; }).join('') + '</w:tblGrid>' + r1 + r2 + body + '</w:tbl>';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      wp('FICHE DE COTATION', { jc: 'center', b: 1, sz: 30, after: 120 }) +
      wp('ÉCOLE : ' + (m.etab || ''), { b: 1, sz: 22, after: 40 }) + wp('CLASSE : ' + (m.classe || '') + '   (année scolaire ' + (m.annee || '') + ')', { b: 1, sz: 22, after: 40 }) +
      wp('COURS : ' + (m.cours || ''), { b: 1, sz: 22, after: 40 }) + wp('TITULAIRE : ' + (m.titulaire || ''), { b: 1, sz: 22, after: 160 }) + tbl +
      wp('', {}) + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="567" w:header="283" w:footer="283" w:gutter="0"/></w:sectPr></w:body></w:document>';
    var zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', doc);
    return zip.generateAsync({ type: 'blob', mimeType: MIME_W, compression: 'DEFLATE' });
  }

  /* ---------------- Impression / PDF ---------------- */
  function printNode(m) {
    var cd = colDefs(m), E = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
    var z = E('div'); z.id = 'printzone';
    z.append(E('h1', null, 'FICHE DE COTATION'));
    [['ÉCOLE', m.etab], ['CLASSE', (m.classe || '') + '   (année scolaire ' + (m.annee || '') + ')'], ['COURS', m.cours], ['TITULAIRE', m.titulaire]].forEach(function (x) {
      var p = E('p'); p.append(E('b', null, x[0] + ' : '), document.createTextNode(x[1] || '')); z.append(p);
    });
    var t = E('table'), th = E('thead'), a = E('tr'), b = E('tr');
    function h(txt, rs, c) { var e = E('th', c, null); if (rs) e.rowSpan = rs; if (c === 'vert') e.append(E('span', null, txt)); else e.textContent = txt; return e; }
    a.append(h('N°', 2), h('NOMS ET POST-NOMS', 2), h('SEXE', 2, 'vert'));
    cd.forEach(function (d) { a.append(h(d.t)); b.append(h(show(d.max), 0, 'mxc')); });
    a.append(h('OBS', 2));
    th.append(a, b); t.append(th);
    var tb = E('tbody');
    m.rows.forEach(function (r) {
      var tr = E('tr'); tr.append(E('td', null, r.n), E('td', 'nm', r.nom), E('td', null, r.sexe || ''));
      cd.forEach(function (d) {
        var v = r[d.k], td = E('td', (d.tot ? 'tt ' : '') + (low(d, v) ? 'low' : '') + (v === 'ABS' ? ' abs' : ''), v === 'ABS' ? 'OBS' : show(v)); tr.append(td);
      });
      tr.append(E('td', 'nm obs', r.obs || '')); tb.append(tr);
    });
    t.append(tb); z.append(t);
    return z;
  }

  function download(blob, name) {
    var u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 5000);
  }

  return { colDefs: colDefs, xlsx: xlsx, docx: docx, printNode: printNode, download: download, fileName: fileName };
})();
