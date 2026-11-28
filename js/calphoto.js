/* =====================================================================
   calphoto.js - Menu 02 Maintenance Calendar: pop-up detail order.
   Klik tanggal di kalender, atau tombol "Detail / Remark" di tabel:
     - tanggal Start + foto BEFORE
     - tanggal Finish + foto AFTER
     - Remark yang bisa diedit
   Semua disimpan di localStorage (key pm.orderExtra.v1) per nomor order,
   jadi tidak hilang saat halaman di-refresh. (Hanya di browser ini.)
   Bergantung pada: Dummy.ph.shrink, Dummy.e (dummy.js), OrderStatus (ui.js)
   ===================================================================== */
(function () {
var X = window.Dummy, KEY = 'pm.orderExtra.v1', MAX_PHOTO = 3, data = load(), list = [], title = '';

function $(i) { return document.getElementById(i); }
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; } }
function rec(no) { return data[no] || (data[no] = { before: [], after: [], remark: '' }); }
function fd(s) { return s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '-'; }

/* dibaca ui.js untuk kolom Remark di tabel */
window.OrderExtra = { get: function (no) { return data[no] || { before: [], after: [], remark: '' }; } };

/* satu bagian foto: s = 'before' (Start) atau 'after' (Finish) */
function slot(o, s, label, date) {
  var r = rec(o.order), no = X.e(o.order);
  return '<div class="cp-slot ' + s + '"><b>' + label + ' &ndash; ' + (s === 'before' ? 'Start ' : 'Finish ') + fd(date) + '</b><div class="cp-ph">' +
    r[s].map(function (u, i) { return '<span><img src="' + u + '" alt="Foto ' + label + '"><b data-del="' + s + '" data-i="' + i + '" data-no="' + no + '">&times;</b></span>'; }).join('') +
    '</div><label class="cp-add">+ Foto ' + label + '<input type="file" accept="image/*" multiple hidden data-up="' + s + '" data-no="' + no + '"></label></div>';
}
/* satu blok per order */
function block(o) {
  var r = rec(o.order), st = window.OrderStatus(o), n = String(o.equipmentNo).slice(-5), m = X.mc[n] || [], rm = r.remark || o.remark || '';
  return '<div class="cp-blk"><h4>Order ' + X.e(o.order) + ' <span class="pill pill-' + st + '">' + st + '</span></h4>' +
    '<div class="cp-info">Mesin: ' + n + ' - ' + X.e(o.machineName || m[0] || '') + '</div>' +
    '<div class="cp-range"><span>&#9654; MULAI<br><b>' + fd(o.plannedStart) + '</b></span><i></i><span>&#9873; SELESAI<br><b>' + fd(o.finish || o.plannedStart) + '</b></span><em>' + days(o) + '</em></div>' +
    '<div class="cp-info">' + X.e(o.description || '') + '</div>' +
    slot(o, 'before', 'Before', o.plannedStart) + slot(o, 'after', 'After', o.finish) +
    '<div class="cp-slot"><b>Remark</b><textarea data-remark="' + X.e(o.order) + '" placeholder="Tulis remark...">' + X.e(rm) + '</textarea></div></div>';
}
function days(o) { var n = Math.round((Date.parse(o.finish || o.plannedStart) - Date.parse(o.plannedStart)) / 864e5) + 1; return n > 0 ? n + ' hari' : ''; }
function draw() {
  $('cp-t').textContent = title;
  $('cp-b').innerHTML = list.length ? list.map(block).join('') : '<p class="cp-info">Tidak ada aktivitas pada tanggal ini.</p>';
}
function open(t, orders) {
  title = t; list = orders;
  if (!$('cp-pop')) build();
  draw(); $('cp-m').textContent = ''; $('cp-pop').hidden = false;
}
/* tambah foto satu per satu (diperkecil dulu oleh Dummy.ph.shrink) */
function addFiles(no, s, files) {
  var fs = Array.prototype.slice.call(files), a = rec(no)[s], msg = '';
  (function next() {
    if (!fs.length) { draw(); $('cp-m').textContent = msg; return; }
    if (a.length >= MAX_PHOTO) { msg = 'Maksimal ' + MAX_PHOTO + ' foto per bagian.'; fs = []; return next(); }
    X.ph.shrink(fs.shift(), function (u) {
      if (u) { a.push(u); if (!save()) { a.pop(); msg = 'Penyimpanan browser penuh. Hapus foto dulu.'; fs = []; } }
      next();
    });
  })();
}
/* buat kerangka pop-up sekali saja */
function build() {
  var d = document.createElement('div');
  d.id = 'cp-pop'; d.className = 'cp-pop'; d.hidden = true;
  d.innerHTML = '<div><div class="cp-h"><b id="cp-t"></b><button id="cp-x" aria-label="Tutup">&times;</button></div><div id="cp-b"></div><span id="cp-m"></span></div>';
  document.body.appendChild(d);
  d.onclick = function (ev) {
    var t = ev.target, s = t.getAttribute('data-del');
    if (t === d || t.id === 'cp-x') { d.hidden = true; if (window.McApp) window.McApp.render(); return; }   /* tutup, lalu segarkan tabel */
    if (s) { rec(t.getAttribute('data-no'))[s].splice(+t.getAttribute('data-i'), 1); save(); draw(); }
  };
  d.onchange = function (ev) { var t = ev.target, s = t.getAttribute('data-up'); if (s) addFiles(t.getAttribute('data-no'), s, t.files); };
  d.oninput = function (ev) { var no = ev.target.getAttribute('data-remark'); if (no != null) { rec(no).remark = ev.target.value; save(); } };
}

/* klik batang order -> detail order itu. Klik tanggal (atau "+N lagi") -> semua order yang sedang berjalan pada tanggal itu. */
$('mc-grid').addEventListener('click', function (ev) {
  var el = ev.target, k, no, a;
  while (el && el.getAttribute && !el.getAttribute('data-order') && !el.getAttribute('data-d')) el = el.parentNode;
  if (!el || !el.getAttribute) return;
  no = el.getAttribute('data-order');
  if (no) { open('Detail order ' + no, (window.DemoData.orders || []).filter(function (o) { return String(o.order) === no; })); return; }
  k = el.getAttribute('data-d');
  a = X.covering ? X.covering(k) : [];
  open('Tanggal ' + fd(k) + ' - ' + a.length + ' order berjalan', a);
});
/* tombol "Detail / Remark" di tabel */
function detail(ev) {
  var no = ev.target.getAttribute && ev.target.getAttribute('data-detail');
  if (!no) return;
  open('Detail order ' + no, (window.DemoData.orders || []).filter(function (o) { return String(o.order) === no; }));
}
$('mc-table').addEventListener('click', detail);
$('mc-detail').addEventListener('click', detail);
})();