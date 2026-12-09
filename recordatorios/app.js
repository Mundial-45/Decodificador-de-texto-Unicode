(function () {
  'use strict';
  const F = window.Festivos, ymd = F.ymd, parse = F.parse, addDays = F.addDays;
  const $ = id => document.getElementById(id);
  const NATIVE = !!(window.Capacitor && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform());
  const LN = NATIVE ? (Capacitor.Plugins || {}).LocalNotifications : null;
  const BF = NATIVE ? Capacitor.registerPlugin('BackupFolder') : null;

  const CATS = { id: 'Identidad y residencia', coche: 'Coche', seg: 'Seguros y contratos', cita: 'Cita o trámite', otro: 'Otro' };
  const CAT_COLOR = { id: '--id', coche: '--coche', seg: '--seg', cita: '--cita', otro: '--otro' };
  const LAYERS = { fr: ['🇫🇷 Festivos Francia', 'Jours fériés'], es: ['🇪🇸 Festivos La Rioja / Logroño', 'Nacionales, autonómicos y locales'],
    mus: ['☪️ Fiestas musulmanas', 'Ramadán, Aïd, Achoura, Mawlid…'], school: ['🎒 Vacaciones escolares Francia', 'Zona A (Dordogne / Périgueux)'] };
  const DEFAULT_OFFS = { id: [90, 30, 7, 0], coche: [30, 7, 1, 0], seg: [30, 7, 0], cita: [1, 0, -1], otro: [7, 0] };
  const OFF_LABEL = { 90: '3 meses', 30: '1 mes', 15: '15 días', 7: '7 días', 3: '3 días', 1: '1 día', 0: 'El mismo día', '-1': '1 hora antes' };
  const TEMPLATES = [
    ['— elegir —', '', '', ''],
    ['Carte nationale d\'identité / DNI', 'id', 'none'], ['Pasaporte', 'id', 'none'], ['Carte de séjour / permiso de residencia', 'id', 'none'],
    ['Carte Vitale / tarjeta sanitaria', 'id', 'none'], ['Permis de conduire / carnet de conducir', 'id', 'none'],
    ['Contrôle technique / ITV', 'coche', 'yearly'], ['Assurance auto / seguro del coche', 'coche', 'yearly'], ['Carte grise / permiso de circulación', 'coche', 'none'],
    ['Assurance habitation / seguro del hogar', 'seg', 'yearly'], ['Mutuelle / seguro médico', 'seg', 'yearly'], ['Contrato móvil o internet', 'seg', 'yearly'],
    ['Déclaration d\'impôts / declaración de la renta', 'otro', 'yearly'], ['Cita médica', 'cita', 'none'], ['Cita en préfecture / extranjería', 'cita', 'none']
  ];
  const KEY = 'recordatorios-v1';
  const DAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  let state = { items: [], settings: { layers: { fr: true, es: true, mus: true, school: true }, notify: { fr: false, es: false, mus: false, school: false },
    hijriShift: 0, hour: 9, backup: { uri: '', name: '', last: '', dayCopy: '' } } };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) { state.items = s.items || []; Object.assign(state.settings, s.settings || {}); }
    state.settings.layers = Object.assign({ fr: true, es: true, mus: true, school: true }, state.settings.layers);
    state.settings.notify = Object.assign({ fr: false, es: false, mus: false, school: false }, state.settings.notify);
    state.settings.backup = Object.assign({ uri: '', name: '', last: '', dayCopy: '' }, state.settings.backup);
  } catch (e) {}

  let tab = 'agenda', agendaDays = 90, filterCat = 'all';
  const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const cal = { y: today0().getFullYear(), m: today0().getMonth(), sel: ymd(today0()) };

  function persist() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  let tBackup = 0, tSched = 0;
  function save() {
    persist(); holCache = {};
    clearTimeout(tBackup); tBackup = setTimeout(backupNow, 1500);
    clearTimeout(tSched); tSched = setTimeout(scheduleAll, 800);
  }

  // ---------- Fechas ----------
  const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  function whenText(d) {
    const n = dayDiff(today0(), d);
    if (n === 0) return 'hoy'; if (n === 1) return 'mañana'; if (n === -1) return 'ayer';
    if (n > 0) return n < 60 ? 'en ' + n + ' días' : 'en ' + Math.round(n / 30.4) + ' meses';
    return 'hace ' + (-n) + ' días';
  }
  function longDate(d) { return DAYS[(d.getDay() + 6) % 7] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // ---------- Festivos ----------
  let holCache = {};
  function holidaysOfYear(y) {
    if (holCache[y]) return holCache[y];
    const L = state.settings.layers, out = [];
    if (L.fr) out.push(...F.franceHolidays(y));
    if (L.es) out.push(...F.spainHolidays(y));
    if (L.mus) out.push(...F.muslimHolidays(y, state.settings.hijriShift));
    return (holCache[y] = out);
  }

  function itemDates(item, from, to) { // fechas (Date) del recordatorio dentro de [from,to]
    const base = parse(item.date), out = [];
    if (!item.repeat || item.repeat === 'none') { if (base >= from && base <= to) out.push(base); return out; }
    if (item.repeat === 'yearly') {
      for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
        const last = new Date(y, base.getMonth() + 1, 0).getDate();
        const d = new Date(y, base.getMonth(), Math.min(base.getDate(), last));
        if (d >= base && d >= from && d <= to) out.push(d);
      }
    } else {
      for (let y = from.getFullYear(), m = from.getMonth(); new Date(y, m, 1) <= to; m++) {
        if (m > 11) { m = 0; y++; }
        const last = new Date(y, m + 1, 0).getDate();
        const d = new Date(y, m, Math.min(base.getDate(), last));
        if (d >= base && d >= from && d <= to) out.push(d);
      }
    }
    return out;
  }

  // Devuelve eventos ordenados entre from y to (inclusive)
  function events(from, to) {
    const ev = [];
    state.items.forEach(it => itemDates(it, from, to).forEach(d => {
      if (it.done && (!it.repeat || it.repeat === 'none')) return;
      ev.push({ kind: 'item', cat: it.cat, date: d, title: it.title, item: it, time: it.time });
    }));
    for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
      holidaysOfYear(y).forEach(h => {
        const d = parse(h.date);
        if (d >= from && d <= to) ev.push({ kind: h.layer, cat: h.layer, date: d, title: h.name, note: h.note || '' });
      });
    }
    if (state.settings.layers.school) {
      F.SCHOOL_A.forEach(s => {
        const st = parse(s.start), en = s.end ? addDays(parse(s.end), -1) : null;
        if ((st >= from && st <= to) || (en && st < from && en >= from)) {
          ev.push({ kind: 'school', cat: 'school', date: st < from ? from : st, start: st, endDate: en, title: s.name, school: true });
        }
      });
    }
    return ev.sort((a, b) => a.date - b.date || (a.time || '').localeCompare(b.time || ''));
  }

  // ---------- Vistas ----------
  function evHtml(e, withDate) {
    const d = e.date, cls = e.kind === 'item' ? e.cat + ' item' : e.kind;
    let sub = '';
    if (e.kind === 'item') sub = CATS[e.cat] + (e.time ? ' · ' + e.time : '') + (e.item.repeat && e.item.repeat !== 'none' ? ' · se repite' : '');
    else if (e.kind === 'school') sub = e.endDate ? 'del ' + longDate(e.start) + ' al ' + longDate(e.endDate) : 'desde el ' + longDate(e.start);
    else sub = LAYERS[e.kind][1] + (e.note ? ' · ' + e.note : '');
    const hot = e.kind === 'item' && dayDiff(today0(), d) <= 7;
    return '<div class="ev ' + cls + '" ' + (e.kind === 'item' ? 'data-id="' + e.item.id + '"' : '') + '>' +
      (withDate !== false ? '<div class="date"><b>' + d.getDate() + '</b><small>' + MONTHS[d.getMonth()].slice(0, 3) + '</small></div>' : '') +
      '<div class="t"><div class="n">' + esc(e.title) + '</div><div class="s">' + esc(sub) + '</div></div>' +
      '<div class="when' + (hot ? ' hot' : '') + '">' + whenText(d) + '</div></div>';
  }

  function dueToday() { // avisos que tocan hoy
    const t = today0(), out = [];
    state.items.forEach(it => {
      if (it.done && (!it.repeat || it.repeat === 'none')) return;
      itemDates(it, t, addDays(t, 120)).forEach(d => {
        const n = dayDiff(t, d);
        if ((it.offsets || []).some(o => o >= 0 && o === n) || n < 0) out.push({ it, n });
      });
    });
    return out;
  }

  function viewAgenda() {
    const t = today0(), over = state.items.filter(i => !i.done && (!i.repeat || i.repeat === 'none') && parse(i.date) < t).sort((a, b) => a.date.localeCompare(b.date));
    let h = '';
    const due = dueToday().filter(x => x.n >= 0);
    if (due.length) h += '<div class="banner"><b>Hoy te toca mirar:</b><br>' + due.map(x => esc(x.it.title) + ' (' + whenText(addDays(t, x.n)) + ')').join('<br>') + '</div>';
    if (over.length) { h += '<h2>Vencidos</h2>'; over.forEach(i => { h += evHtml({ kind: 'item', cat: i.cat, date: parse(i.date), title: i.title, item: i, time: i.time }).replace('class="ev ', 'class="ev over '); }); }
    h += '<div class="chips">' + [30, 90, 180, 365].map(n => '<button class="chip' + (agendaDays === n ? ' on' : '') + '" data-days="' + n + '">' + (n === 365 ? '1 año' : n + ' días') + '</button>').join('') + '</div>';
    const ev = events(t, addDays(t, agendaDays));
    if (!ev.length) h += '<div class="empty">No hay nada en este periodo.<br>Pulsa + para añadir un papel o una cita.</div>';
    let lastMonth = '';
    ev.forEach(e => {
      const mk = MONTHS[e.date.getMonth()] + ' ' + e.date.getFullYear();
      if (mk !== lastMonth) { h += '<h2>' + mk + '</h2>'; lastMonth = mk; }
      h += evHtml(e);
    });
    return h;
  }

  function viewCal() {
    const first = new Date(cal.y, cal.m, 1), startOff = (first.getDay() + 6) % 7, start = addDays(first, -startOff), end = addDays(start, 41);
    const ev = events(start, end), byDay = {};
    ev.forEach(e => {
      const last = e.kind === 'school' && e.endDate ? e.endDate : e.date;
      for (let d = e.date; d <= last && d <= end; d = addDays(d, 1)) (byDay[ymd(d)] = byDay[ymd(d)] || []).push(e);
    });
    let h = '<div class="cal-head"><button class="btn" data-nav="-1">‹</button><b>' + MONTHS[cal.m] + ' ' + cal.y + '</b><button class="btn" data-nav="1">›</button></div><div class="grid">';
    DAYS.forEach(d => { h += '<div class="dow">' + d + '</div>'; });
    const ts = ymd(today0());
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), k = ymd(d), list = byDay[k] || [];
      const vac = list.some(e => e.kind === 'school');
      const dots = list.filter(e => e.kind !== 'school').slice(0, 4).map(e => '<span class="dot" style="background:var(' + (e.kind === 'item' ? CAT_COLOR[e.cat] : '--' + e.kind) + ')"></span>').join('');
      h += '<div class="day' + (d.getMonth() !== cal.m ? ' out' : '') + (k === ts ? ' today' : '') + (k === cal.sel ? ' sel' : '') + (vac ? ' vac' : '') + '" data-day="' + k + '">' + d.getDate() + '<div class="dots">' + dots + '</div></div>';
    }
    h += '</div><h2>' + longDate(parse(cal.sel)) + '</h2>';
    const sel = byDay[cal.sel] || [];
    h += sel.length ? sel.map(e => evHtml(e, false)).join('') : '<div class="empty">Nada este día.</div>';
    return h;
  }

  function viewPapeles() {
    const items = state.items.slice().filter(i => filterCat === 'all' || i.cat === filterCat);
    const next = i => { const t = today0(), d = itemDates(i, t, addDays(t, 800))[0]; return d || parse(i.date); };
    items.sort((a, b) => next(a) - next(b));
    let h = '<div class="chips"><button class="chip' + (filterCat === 'all' ? ' on' : '') + '" data-cat="all">Todos</button>' +
      Object.keys(CATS).map(c => '<button class="chip' + (filterCat === c ? ' on' : '') + '" data-cat="' + c + '">' + CATS[c] + '</button>').join('') + '</div>';
    if (!items.length) h += '<div class="empty">Aún no has añadido nada aquí.<br>Pulsa + y elige una plantilla.</div>';
    items.forEach(i => {
      const d = next(i);
      h += evHtml({ kind: 'item', cat: i.cat, date: d, title: i.title + (i.done ? ' ✓' : ''), item: i, time: i.time });
    });
    return h;
  }

  function sw(id, checked) { return '<input type="checkbox" class="sw" id="' + id + '"' + (checked ? ' checked' : '') + '>'; }
  function viewAjustes() {
    const S = state.settings, b = S.backup;
    let h = '<h2>Qué mostrar</h2><div class="card">';
    Object.keys(LAYERS).forEach(k => { h += '<div class="set"><div>' + LAYERS[k][0] + '<small>' + LAYERS[k][1] + '</small></div>' + sw('lay_' + k, S.layers[k]) + '</div>'; });
    h += '</div><h2>Avisarme el día antes de</h2><div class="card">';
    Object.keys(LAYERS).forEach(k => { h += '<div class="set"><div>' + LAYERS[k][0] + '</div>' + sw('not_' + k, S.notify[k]) + '</div>'; });
    h += '</div><h2>Avisos</h2><div class="card">' +
      '<div class="set"><div>Hora de los avisos</div><select id="hour" style="width:auto">' + [7, 8, 9, 10, 11, 12, 18, 20].map(x => '<option value="' + x + '"' + (S.hour === x ? ' selected' : '') + '>' + x + ':00</option>').join('') + '</select></div>' +
      '<div class="set"><div>Ajuste de fiestas musulmanas<small>Si tu mezquita empieza un día más tarde que el calendario Umm al-Qura</small></div><select id="shift" style="width:auto">' +
      [[-1, '−1 día'], [0, 'Sin ajuste'], [1, '+1 día'], [2, '+2 días']].map(x => '<option value="' + x[0] + '"' + (S.hijriShift === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select></div>' +
      '<div class="row" style="margin-top:8px"><button class="btn" id="btnNotif">Activar y probar avisos</button></div>' +
      '<p class="note" id="notifInfo">' + (NATIVE ? 'Los avisos los programa Android y llegan aunque la app esté cerrada.' : 'En el navegador los avisos solo salen con la página abierta. Para avisos fiables instala la app de Android.') + '</p></div>';
    h += '<h2>Copia de seguridad</h2><div class="card">';
    if (NATIVE) {
      h += '<div class="set"><div>Carpeta de copia automática<small id="bkInfo">' + (b.uri ? esc(b.name || 'Carpeta elegida') + (b.last ? ' · última copia: ' + new Date(b.last).toLocaleString('es-ES') : '') : 'Sin elegir') + '</small></div><button class="btn" id="btnFolder">' + (b.uri ? 'Cambiar' : 'Elegir carpeta') + '</button></div>' +
        '<div class="row" style="margin-top:10px"><button class="btn" id="btnBackup"' + (b.uri ? '' : ' disabled') + '>Copiar ahora</button><button class="btn" id="btnRestore"' + (b.uri ? '' : ' disabled') + '>Restaurar de la carpeta</button></div>' +
        '<p class="note">Se guarda <b>recordatorios-backup.json</b> en la carpeta cada vez que cambias algo, y una copia por día (se conservan las 14 últimas).</p>';
    } else {
      h += '<p class="note">La copia automática en una carpeta solo funciona en la app de Android. Aquí puedes exportar e importar un archivo.</p>';
    }
    h += '<div class="row" style="margin-top:10px"><button class="btn" id="btnExport">Exportar archivo</button><button class="btn" id="btnImport">Importar archivo</button><input type="file" id="fileImp" accept="application/json,.json" style="display:none"></div></div>';
    h += '<h2>Datos y fuentes</h2><div class="card note">Vacaciones escolares zona A 2026-2027 del Ministerio de Educación francés (las de 2027-2028 aún no están publicadas). Festivos de La Rioja del calendario oficial; las fiestas locales de Logroño de 2027 son las habituales (San Bernabé y San Mateo) hasta que se publiquen. Las fiestas musulmanas salen del calendario Umm al-Qura y pueden variar uno o dos días según la luna.</div>';
    return h;
  }

  function render() {
    $('titulo').textContent = { agenda: 'Agenda', cal: 'Calendario', papeles: 'Papeles y citas', ajustes: 'Ajustes' }[tab];
    $('fab').style.display = tab === 'ajustes' ? 'none' : '';
    $('main').innerHTML = { agenda: viewAgenda, cal: viewCal, papeles: viewPapeles, ajustes: viewAjustes }[tab]();
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  }

  // ---------- Formulario ----------
  let editing = null, curOffs = [];
  function drawOffs() {
    $('f_offs').innerHTML = [90, 30, 15, 7, 3, 1, 0, -1].map(o => '<button type="button" class="chip' + (curOffs.includes(o) ? ' on' : '') + '" data-off="' + o + '">' + OFF_LABEL[o] + '</button>').join('');
  }
  function openForm(item, preDate) {
    editing = item || null;
    $('dlgTitle').textContent = item ? 'Editar' : 'Nuevo recordatorio';
    $('f_tpl').innerHTML = TEMPLATES.map((t, i) => '<option value="' + i + '">' + esc(t[0]) + '</option>').join('');
    $('f_tpl').parentNode.style.display = item ? 'none' : '';
    $('f_title').value = item ? item.title : '';
    $('f_cat').value = item ? item.cat : 'id';
    $('f_date').value = item ? item.date : (preDate || ymd(today0()));
    $('f_time').value = item ? (item.time || '') : '';
    $('f_rep').value = item ? (item.repeat || 'none') : 'none';
    $('f_notes').value = item ? (item.notes || '') : '';
    curOffs = item ? (item.offsets || []).slice() : DEFAULT_OFFS.id.slice();
    $('f_del').style.display = item ? '' : 'none';
    drawOffs(); $('dlg').showModal();
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  $('f_tpl').addEventListener('change', e => {
    const t = TEMPLATES[+e.target.value]; if (!t[1]) return;
    $('f_title').value = t[0]; $('f_cat').value = t[1]; $('f_rep').value = t[2]; curOffs = DEFAULT_OFFS[t[1]].slice(); drawOffs();
  });
  $('f_cat').addEventListener('change', e => { if (!editing) { curOffs = DEFAULT_OFFS[e.target.value].slice(); drawOffs(); } });
  $('f_offs').addEventListener('click', e => {
    const o = e.target.dataset.off; if (o === undefined) return;
    const n = +o, i = curOffs.indexOf(n); if (i >= 0) curOffs.splice(i, 1); else curOffs.push(n); drawOffs();
  });
  $('f_cancel').onclick = () => $('dlg').close();
  $('f_del').onclick = () => {
    if (editing && confirm('¿Eliminar «' + editing.title + '»?')) { state.items = state.items.filter(i => i.id !== editing.id); save(); $('dlg').close(); render(); }
  };
  $('form').addEventListener('submit', e => {
    e.preventDefault();
    const rec = { id: editing ? editing.id : uid(), title: $('f_title').value.trim(), cat: $('f_cat').value, date: $('f_date').value, time: $('f_time').value,
      repeat: $('f_rep').value, offsets: curOffs.slice().sort((a, b) => b - a), notes: $('f_notes').value.trim(), done: editing ? !!editing.done : false };
    if (!rec.title || !rec.date) return;
    if (editing) state.items = state.items.map(i => i.id === rec.id ? rec : i); else state.items.push(rec);
    save(); $('dlg').close(); render();
  });
  $('fab').onclick = () => openForm(null, tab === 'cal' ? cal.sel : null);

  // ---------- Eventos de la interfaz ----------
  $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; render(); window.scrollTo(0, 0); } });
  $('main').addEventListener('click', e => {
    const t = e.target, ev = t.closest('.ev.item');
    if (t.dataset.days) { agendaDays = +t.dataset.days; render(); }
    else if (t.dataset.cat) { filterCat = t.dataset.cat; render(); }
    else if (t.dataset.nav) { cal.m += +t.dataset.nav; if (cal.m < 0) { cal.m = 11; cal.y--; } if (cal.m > 11) { cal.m = 0; cal.y++; } render(); }
    else if (t.closest('.day')) { cal.sel = t.closest('.day').dataset.day; const d = parse(cal.sel); cal.y = d.getFullYear(); cal.m = d.getMonth(); render(); }
    else if (ev) { const it = state.items.find(i => i.id === ev.dataset.id); if (it) openForm(it); }
    else if (t.id === 'btnNotif') testNotif();
    else if (t.id === 'btnFolder') pickFolder();
    else if (t.id === 'btnBackup') backupNow(true);
    else if (t.id === 'btnRestore') restoreFolder();
    else if (t.id === 'btnExport') exportFile();
    else if (t.id === 'btnImport') $('fileImp').click();
  });
  $('main').addEventListener('change', e => {
    const t = e.target, S = state.settings;
    if (t.id && t.id.startsWith('lay_')) { S.layers[t.id.slice(4)] = t.checked; save(); }
    else if (t.id && t.id.startsWith('not_')) { S.notify[t.id.slice(4)] = t.checked; save(); }
    else if (t.id === 'hour') { S.hour = +t.value; save(); }
    else if (t.id === 'shift') { S.hijriShift = +t.value; save(); }
    else if (t.id === 'fileImp' && t.files[0]) {
      const r = new FileReader(); r.onload = () => importText(String(r.result)); r.readAsText(t.files[0]); t.value = '';
    }
  });

  // ---------- Avisos ----------
  function buildNotifs() {
    const S = state.settings, now = new Date(), horizon = addDays(today0(), 400), list = [];
    const at = (d, h, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m || 0);
    state.items.forEach(it => {
      if (it.done && (!it.repeat || it.repeat === 'none')) return;
      itemDates(it, today0(), horizon).forEach(d => {
        (it.offsets || []).forEach(o => {
          let when, body;
          if (o === -1) { if (!it.time) return; const p = it.time.split(':'); when = new Date(at(d, +p[0], +p[1]).getTime() - 3600e3); body = 'Dentro de 1 hora' + (it.time ? ' (' + it.time + ')' : ''); }
          else if (o === 0 && it.time) { const p = it.time.split(':'); when = at(d, +p[0], +p[1]); body = 'Ahora: ' + it.time; }
          else { when = at(addDays(d, -o), S.hour); body = o === 0 ? 'Es hoy' : (o === 1 ? 'Mañana' : 'Faltan ' + o + ' días') + ' · ' + longDate(d); }
          if (when > now) list.push({ when, title: it.title, body });
        });
      });
    });
    events(today0(), horizon).forEach(e => {
      if (e.kind === 'item' || !S.notify[e.kind]) return;
      const when = at(addDays(e.date, -1), 18);
      if (when > now) list.push({ when, title: 'Mañana: ' + e.title, body: LAYERS[e.kind][0] });
    });
    list.sort((a, b) => a.when - b.when);
    return list.slice(0, 450);
  }

  async function scheduleAll() {
    if (!LN) return;
    try {
      const perm = await LN.checkPermissions();
      if (perm.display !== 'granted') return;
      const pend = await LN.getPending();
      if (pend.notifications && pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
      const list = buildNotifs();
      if (!list.length) return;
      await LN.schedule({ notifications: list.map((n, i) => ({ id: i + 1, title: n.title, body: n.body, schedule: { at: n.when, allowWhileIdle: true } })) });
    } catch (e) { console.warn('scheduleAll', e); }
  }

  async function testNotif() {
    const info = $('notifInfo');
    try {
      if (LN) {
        const p = await LN.requestPermissions();
        if (p.display !== 'granted') { info.textContent = 'Permiso denegado: actívalo en Ajustes de Android → Apps → Recordatorios → Notificaciones.'; return; }
        await LN.schedule({ notifications: [{ id: 999999, title: 'Recordatorios', body: 'Los avisos funcionan ✔', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] });
        info.textContent = 'Te llegará un aviso de prueba en unos segundos. Se han programado ' + buildNotifs().length + ' avisos.';
        scheduleAll();
      } else if ('Notification' in window) {
        const p = await Notification.requestPermission();
        if (p === 'granted') { new Notification('Recordatorios', { body: 'Los avisos funcionan ✔' }); info.textContent = 'Permiso concedido. Recuerda que en el navegador solo avisa con la página abierta.'; }
        else info.textContent = 'Permiso denegado en el navegador.';
      } else info.textContent = 'Este navegador no admite avisos.';
    } catch (e) { info.textContent = 'No se pudo activar: ' + e.message; }
  }

  // ---------- Copias ----------
  function payload() {
    const s = JSON.parse(JSON.stringify(state.settings)); delete s.backup;
    return { app: 'recordatorios', v: 1, exportedAt: new Date().toISOString(), items: state.items, settings: s };
  }
  function importText(text) {
    try {
      const p = JSON.parse(text);
      if (!p || p.app !== 'recordatorios' || !Array.isArray(p.items)) throw new Error('No es una copia de Recordatorios');
      if (!confirm('Se van a sustituir tus ' + state.items.length + ' recordatorios por los ' + p.items.length + ' de la copia. ¿Continuar?')) return;
      state.items = p.items;
      if (p.settings) { const keep = state.settings.backup; Object.assign(state.settings, p.settings); state.settings.backup = keep; }
      save(); render(); alert('Copia restaurada.');
    } catch (e) { alert('No se pudo importar: ' + e.message); }
  }
  function exportFile() {
    const blob = new Blob([JSON.stringify(payload(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'recordatorios-' + ymd(new Date()) + '.json';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  async function pickFolder() {
    try {
      const r = await BF.pickFolder();
      state.settings.backup.uri = r.uri; state.settings.backup.name = r.name || ''; state.settings.backup.dayCopy = '';
      persist(); await backupNow(true); render();
    } catch (e) { if (!/cancel/i.test(e.message || '')) alert('No se pudo elegir la carpeta: ' + (e.message || e)); }
  }
  async function backupNow(manual) {
    const b = state.settings.backup;
    if (!BF || !b.uri) return;
    try {
      const text = JSON.stringify(payload(), null, 1);
      await BF.writeFile({ uri: b.uri, name: 'recordatorios-backup.json', text });
      const day = ymd(new Date());
      if (b.dayCopy !== day) {
        await BF.writeFile({ uri: b.uri, name: 'recordatorios-' + day + '.json', text }); b.dayCopy = day;
        const l = await BF.listFiles({ uri: b.uri });
        const old = (l.files || []).filter(n => /^recordatorios-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
        for (const n of old.slice(0, Math.max(0, old.length - 14))) await BF.deleteFile({ uri: b.uri, name: n });
      }
      b.last = new Date().toISOString(); persist();
      const el = $('bkInfo'); if (el) el.textContent = (b.name || 'Carpeta elegida') + ' · última copia: ' + new Date(b.last).toLocaleString('es-ES');
      if (manual === true) alert('Copia guardada en la carpeta.');
    } catch (e) {
      const el = $('bkInfo'); if (el) el.textContent = 'Error al copiar: ' + (e.message || e);
      if (manual === true) alert('No se pudo copiar: ' + (e.message || e));
    }
  }
  async function restoreFolder() {
    try { const r = await BF.readFile({ uri: state.settings.backup.uri, name: 'recordatorios-backup.json' }); importText(r.text); }
    catch (e) { alert('No hay copia en esa carpeta o no se puede leer: ' + (e.message || e)); }
  }

  // ---------- Arranque ----------
  render();
  if (NATIVE) { scheduleAll(); setTimeout(backupNow, 3000); }
  else if ('Notification' in window && Notification.permission === 'granted') {
    const d = dueToday().filter(x => x.n >= 0 && x.n <= 1);
    if (d.length) { try { new Notification('Recordatorios', { body: d.map(x => x.it.title + ' (' + whenText(addDays(today0(), x.n)) + ')').join('\n') }); } catch (e) {} }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
