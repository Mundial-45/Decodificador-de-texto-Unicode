/*
 * Cálculo de horarios de oración (algoritmo astronómico estándar tipo PrayTimes).
 * Los métodos y ángulos son los que documenta el centro de ayuda de MAWAQIT.
 * Cada mezquita puede usar además su propio calendario o ajustes en minutos,
 * por eso se incluyen ajustes manuales.
 */
(function (root) {
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var sin = function (d) { return Math.sin(d * D2R); };
  var cos = function (d) { return Math.cos(d * D2R); };
  var tan = function (d) { return Math.tan(d * D2R); };
  var asin = function (x) { return R2D * Math.asin(x); };
  var acos = function (x) { return R2D * Math.acos(x); };
  var atan2 = function (y, x) { return R2D * Math.atan2(y, x); };
  var acot = function (x) { return R2D * Math.atan(1 / x); };
  var fixAngle = function (a) { return fix(a, 360); };
  var fixHour = function (a) { return fix(a, 24); };
  function fix(a, m) { a = a - m * Math.floor(a / m); return a < 0 ? a + m : a; }

  // Métodos documentados por MAWAQIT: [ángulo Fajr, ángulo Isha | minutos tras Maghrib]
  var METHODS = {
    france:   { name: "Muslims of France (antigua UOIF)", fajr: 12, isha: 12 },
    mwl:      { name: "Liga Islámica Mundial", fajr: 18, isha: 17 },
    ministry: { name: "Ministerios de Argelia / Marruecos / Turquía", fajr: 18, isha: 17 },
    isna:     { name: "ISNA (Norteamérica)", fajr: 15, isha: 15 },
    ummqura:  { name: "Umm al-Qura (La Meca) 18,5°/90 min", fajr: 18.5, ishaMin: 90 },
    egypt:    { name: "Autoridad Egipcia", fajr: 19.5, isha: 17.5 },
    karachi:  { name: "Universidad de Karachi", fajr: 18, isha: 18 },
    kuwait:   { name: "Kuwait", fajr: 18, isha: 17.5 },
    tehran:   { name: "Instituto de Geofísica de Teherán", fajr: 17.7, isha: 14 },
    russia:   { name: "Administración Espiritual de Rusia", fajr: 16, isha: 15 },
    france15: { name: "Francia 15°/15° (UOIF anterior / Grande Mosquée de Lyon)", fajr: 15, isha: 15 },
    paris:    { name: "Francia 18°/17° (Grande Mosquée de Paris, MWL)", fajr: 18, isha: 17 },
    fajr14:   { name: "14°/14° (observación del alba verdadera)", fajr: 14, isha: 14 },
    morocco:  { name: "Marruecos (Habous) 19°/17°", fajr: 19, isha: 17 },
    tunisia:  { name: "Túnez 18°/18°", fajr: 18, isha: 18 },
    diyanet:  { name: "Diyanet (Turquía) 18°/17°", fajr: 18, isha: 17 },
    dubai:    { name: "Dubái / Emiratos 18,2°/18,2°", fajr: 18.2, isha: 18.2 },
    qatar:    { name: "Qatar 18° + 90 min", fajr: 18, ishaMin: 90 },
    gulf:     { name: "Golfo 19,5° + 90 min", fajr: 19.5, ishaMin: 90 },
    ummqura2: { name: "Umm al-Qura en Ramadán (Isha 120 min)", fajr: 18.5, ishaMin: 120 },
    jakim:    { name: "Malasia (JAKIM) 20°/18°", fajr: 20, isha: 18 },
    singapore:{ name: "Singapur (MUIS) 20°/18°", fajr: 20, isha: 18 },
    indonesia:{ name: "Indonesia (Kemenag) 20°/18°", fajr: 20, isha: 18 },
    jafari:   { name: "Chií Ithna-Ashari (Jafari) 16°/14°", fajr: 16, isha: 14 },
    a12_90:   { name: "12° + Isha 90 min", fajr: 12, ishaMin: 90 },
    custom:   { name: "Ángulos personalizados", fajr: 18, isha: 17 }
  };

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }

  // Posición del Sol con las series de Meeus usadas por la calculadora de NOAA
  // (precisión de unos pocos segundos en salida y puesta).
  function sunPosition(jd) {
    var jc = (jd - 2451545.0) / 36525;
    var gml = fixAngle(280.46646 + jc * (36000.76983 + jc * 0.0003032));
    var gma = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
    var ecc = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);
    var ctr = sin(gma) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) +
              sin(2 * gma) * (0.019993 - 0.000101 * jc) + sin(3 * gma) * 0.000289;
    var om = 125.04 - 1934.136 * jc;
    var app = gml + ctr - 0.00569 - 0.00478 * sin(om);
    var me = 23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
    var oc = me + 0.00256 * cos(om);
    var decl = asin(sin(oc) * sin(app));
    var vy = tan(oc / 2) * tan(oc / 2);
    var eqtMin = 4 * R2D * (vy * sin(2 * gml) - 2 * ecc * sin(gma) +
      4 * ecc * vy * sin(gma) * cos(2 * gml) - 0.5 * vy * vy * sin(4 * gml) -
      1.25 * ecc * ecc * sin(2 * gma));
    return { decl: decl, eqt: eqtMin / 60 };
  }

  /*
   * opts: { lat, lng, tz (horas, offset UTC de la fecha), year, month, day,
   *         fajrAngle, ishaAngle, ishaMinutes, asr: 'standard'|'hanafi',
   *         highLats: 'angle'|'middle'|'seventh'|'none',
   *         sunriseAngle (def 0.833), maghribMinutes (def 1: minutos sumados a la puesta),
   *         imsakAngle (ángulo del hilo blanco / inicio del ayuno; opcional) }
   * Devuelve horas decimales locales (NaN si no existe) para cada oración.
   */
  function compute(o) {
    var jd = julian(o.year, o.month, o.day) - o.lng / (15 * 24);
    var sunriseAngle = o.sunriseAngle != null ? o.sunriseAngle : 0.833;

    // Por defecto el Sol se evalúa en el instante de cada evento (como NOAA); noonSun:true lo evalúa al mediodía
    function pos(t) { return sunPosition(jd + (o.noonSun === true ? 12 : t) / 24); }
    function midDay(t) { return fixHour(12 - pos(t).eqt); }
    function angleTime(angle, t, ccw) {
      var decl = pos(t).decl;
      var arg = (-sin(angle) - sin(decl) * sin(o.lat)) / (cos(decl) * cos(o.lat));
      if (arg < -1 || arg > 1) return NaN;
      return midDay(t) + (ccw ? -1 : 1) * acos(arg) / 15;
    }
    function asrTime(factor, t) {
      var decl = pos(t).decl;
      var angle = -acot(factor + tan(Math.abs(o.lat - decl)));
      return angleTime(angle, t, false);
    }

    // Aproximación inicial y refinamiento (como PrayTimes: 2 iteraciones)
    var t = { imsak: 5, fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
    var r;
    for (var i = 0; i < 2; i++) {
      r = {
        imsak: o.imsakAngle ? angleTime(o.imsakAngle, t.imsak, true) : NaN,
        fajr: angleTime(o.fajrAngle, t.fajr, true),
        sunrise: angleTime(sunriseAngle, t.sunrise, true),
        dhuhr: midDay(t.dhuhr),
        asr: asrTime(o.asr === 'hanafi' ? 2 : 1, t.asr),
        sunset: angleTime(sunriseAngle, t.sunset, false),
        isha: o.ishaMinutes ? NaN : angleTime(o.ishaAngle, t.isha, false)
      };
      for (var k in r) if (!isNaN(r[k])) t[k] = r[k];
    }
    // Conversión a hora local
    var shift = o.tz - o.lng / 15;
    for (var key in r) r[key] = r[key] + shift;
    r.dhuhr = midDay(t.dhuhr) + shift;

    // Latitudes altas
    var hl = o.highLats || 'angle';
    if (hl !== 'none') {
      var night = fixHour(r.sunrise - r.sunset);
      var portion = function (angle) {
        if (hl === 'middle') return night / 2;
        if (hl === 'seventh') return night / 7;
        return (angle / 60) * night;
      };
      var tdiff = function (a, b) { return fixHour(b - a); };
      if (!isNaN(r.sunrise) && !isNaN(r.sunset)) {
        var pf = portion(o.fajrAngle);
        if (isNaN(r.fajr) || tdiff(r.fajr, r.sunrise) > pf) r.fajr = r.sunrise - pf;
        if (o.imsakAngle) {
          var pm = portion(o.imsakAngle);
          if (isNaN(r.imsak) || tdiff(r.imsak, r.sunrise) > pm) r.imsak = r.sunrise - pm;
        }
        if (!o.ishaMinutes) {
          var pi = portion(o.ishaAngle);
          if (isNaN(r.isha) || tdiff(r.sunset, r.isha) > pi) r.isha = r.sunset + pi;
        }
      }
    }
    if (o.ishaMinutes && !isNaN(r.sunset)) r.isha = r.sunset + (o.maghribMinutes != null ? o.maghribMinutes : 1) / 60 + o.ishaMinutes / 60;

    // Maghrib = puesta de sol + margen de seguridad (por defecto 1 minuto, para todo el mundo)
    var mgMin = o.maghribMinutes != null ? o.maghribMinutes : 1;
    r.maghrib = isNaN(r.sunset) ? NaN : r.sunset + mgMin / 60;
    // Último tercio y medianoche
    if (!isNaN(r.maghrib) && !isNaN(r.fajr)) {
      var nightLen = fixHour(r.fajr - r.maghrib);
      r.midnight = fixHour(r.maghrib + nightLen / 2);
      r.lastThird = fixHour(r.maghrib + (2 * nightLen) / 3);
    }
    return r;
  }

  function qibla(lat, lng) {
    var kLat = 21.4225, kLng = 39.8262;
    var dL = kLng - lng;
    return fixAngle(atan2(sin(dL), cos(lat) * tan(kLat) - sin(lat) * cos(dL)));
  }

  var api = { METHODS: METHODS, compute: compute, qibla: qibla };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PrayerTimes = api;
})(typeof window !== 'undefined' ? window : this);
