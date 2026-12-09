/* Datos y cálculo de festivos: Francia, España (La Rioja / Logroño), fiestas musulmanas y vacaciones escolares (zona A). */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return r; }

  // Pascua (calendario gregoriano, algoritmo de Meeus/Jones/Butcher)
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }

  function franceHolidays(y) {
    const E = easter(y), fixed = (m, d, n) => ({ date: ymd(new Date(y, m - 1, d)), name: n, layer: 'fr' });
    return [
      fixed(1, 1, "Jour de l'An"),
      { date: ymd(addDays(E, 1)), name: 'Lundi de Pâques', layer: 'fr' },
      fixed(5, 1, 'Fête du Travail'),
      fixed(5, 8, 'Victoire 1945'),
      { date: ymd(addDays(E, 39)), name: 'Ascension', layer: 'fr' },
      { date: ymd(addDays(E, 50)), name: 'Lundi de Pentecôte', layer: 'fr' },
      fixed(7, 14, 'Fête nationale'),
      fixed(8, 15, 'Assomption'),
      fixed(11, 1, 'Toussaint'),
      fixed(11, 11, 'Armistice 1918'),
      fixed(12, 25, 'Noël')
    ];
  }

  // España: nacionales + La Rioja (Lunes de Pascua, Día de La Rioja) + fiestas locales de Logroño.
  // Los traslados de festivos que caen en domingo los fija cada año el Gobierno de La Rioja: revisar el BOR.
  function spainHolidays(y) {
    const E = easter(y), f = (m, d, n, extra) => Object.assign({ date: ymd(new Date(y, m - 1, d)), name: n, layer: 'es' }, extra || {});
    return [
      f(1, 1, 'Año Nuevo'),
      f(1, 6, 'Epifanía del Señor'),
      { date: ymd(addDays(E, -3)), name: 'Jueves Santo', layer: 'es' },
      { date: ymd(addDays(E, -2)), name: 'Viernes Santo', layer: 'es' },
      { date: ymd(addDays(E, 1)), name: 'Lunes de Pascua (La Rioja)', layer: 'es' },
      f(5, 1, 'Fiesta del Trabajo'),
      f(6, 9, 'Día de La Rioja'),
      f(6, 11, 'San Bernabé (Logroño)', { note: y > 2026 ? 'fecha local prevista, aún sin publicar' : '' }),
      f(8, 15, 'Asunción de la Virgen'),
      f(9, 21, 'San Mateo (Logroño)', { note: y > 2026 ? 'fecha local prevista, aún sin publicar' : '' }),
      f(10, 12, 'Fiesta Nacional de España'),
      f(11, 1, 'Todos los Santos'),
      f(12, 6, 'Día de la Constitución'),
      f(12, 8, 'Inmaculada Concepción'),
      f(12, 25, 'Natividad del Señor')
    ];
  }

  // Fiestas musulmanas desde el calendario Umm al-Qura (Intl). Pueden variar ±1-2 días según la observación de la luna.
  const MUS_EVENTS = [
    { m: 1, d: 1, name: 'Año nuevo hegiriano (1 Muharram)' },
    { m: 1, d: 10, name: 'Achoura (10 Muharram)' },
    { m: 3, d: 12, name: 'Mawlid (12 Rabi al-awwal)' },
    { m: 7, d: 27, name: "Isra y Mi'raj (27 Rajab)" },
    { m: 9, d: 1, name: 'Inicio del Ramadán' },
    { m: 9, d: 27, name: 'Laylat al-Qadr (27 Ramadán, aprox.)' },
    { m: 10, d: 1, name: 'Aïd el-Fitr' },
    { m: 12, d: 9, name: 'Día de Arafat' },
    { m: 12, d: 10, name: 'Aïd el-Adha' }
  ];
  let hijriFmt = null;
  function muslimHolidays(y, shift) {
    try {
      if (!hijriFmt) hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
    } catch (e) { return []; }
    const out = [];
    for (let t = new Date(y, 0, 1, 12); t.getFullYear() === y; t = addDays(t, 1)) {
      let day = 0, month = 0;
      hijriFmt.formatToParts(t).forEach(p => { if (p.type === 'day') day = +p.value; if (p.type === 'month') month = +p.value; });
      for (const ev of MUS_EVENTS) {
        if (ev.m === month && ev.d === day) out.push({ date: ymd(addDays(t, shift || 0)), name: ev.name, layer: 'mus', note: 'fecha aproximada' });
      }
    }
    return out;
  }

  // Vacaciones escolares zona A (Dordogne / Périgueux, académie de Bordeaux). start = primer día libre, end = día de reanudación.
  // Fuente: calendario oficial del Ministerio de Educación 2026-2027 (consultado el 08/12/2026).
  const SCHOOL_A = [
    { name: 'Vacances de la Toussaint', start: '2026-10-17', end: '2026-11-02' },
    { name: 'Vacances de Noël', start: '2026-12-19', end: '2027-01-04' },
    { name: "Vacances d'hiver", start: '2027-02-13', end: '2027-03-01' },
    { name: 'Vacances de printemps', start: '2027-04-10', end: '2027-04-26' },
    { name: "Pont de l'Ascension", start: '2027-05-06', end: '2027-05-10' },
    { name: "Vacances d'été", start: '2027-07-03', end: '' }
  ];

  root.Festivos = { ymd, parse, addDays, easter, franceHolidays, spainHolidays, muslimHolidays, SCHOOL_A };
  if (typeof module !== 'undefined') module.exports = root.Festivos;
})(typeof window !== 'undefined' ? window : globalThis);
