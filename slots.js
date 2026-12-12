/* ============================================================
   Lash & Glow – reine Buchungslogik (slots.js)

   Kein DOM-Zugriff, keine Netzwerkzugriffe.
   Dieses Modul erzeugt selbst kein "jetzt": jede Funktion,
   die die aktuelle Zeit braucht, bekommt sie als Parameter
   "now" (Millisekunden-Timestamp oder Date). new Date() wird
   nie ohne Argumente aufgerufen – Datumswerte entstehen nur
   aus übergebenen Parametern (Datum-String + Minuten).
   Lädt im Browser als <script> (window.Slots) und in Node per
   require().
   ============================================================ */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Slots = factory();
  }
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- Zeit-Helfer ---------- */

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function toMin(hhmm) {
    var p = String(hhmm).split(":");
    return (+p[0]) * 60 + (+p[1]);
  }

  function fmtTime(minutes) {
    minutes = Math.max(0, Math.round(minutes));
    return pad(Math.floor(minutes / 60)) + ":" + pad(minutes % 60);
  }

  function partsOf(dateStr) {
    var p = String(dateStr).split("-");
    return { y: +p[0], m: +p[1] - 1, d: +p[2] };
  }

  /* Datum-String + Minute des Tages -> lokaler Timestamp (rein). */
  function dateAt(dateStr, minutes) {
    var q = partsOf(dateStr);
    return new Date(q.y, q.m, q.d, Math.floor(minutes / 60), minutes % 60, 0, 0).getTime();
  }

  function dayStart(dateStr) {
    var q = partsOf(dateStr);
    return new Date(q.y, q.m, q.d).getTime();
  }

  /* Lokales Datum (YYYY-MM-DD) zu einem übergebenen "now". */
  function todayOf(now) {
    var ms = typeof now === "number" ? now : now.getTime();
    var d = new Date(ms);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function addDays(dateStr, n) {
    var q = partsOf(dateStr);
    var d = new Date(q.y, q.m, q.d + n);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function weekday(dateStr) {
    var q = partsOf(dateStr);
    return new Date(q.y, q.m, q.d).getDay();
  }

  /* Buchbare Tage ab heute (inkl. heute), Horizont aus config.demo. */
  function horizon(now, config) {
    var out = [];
    var start = todayOf(now);
    for (var i = 0; i < config.demo.horizonDays; i++) out.push(addDays(start, i));
    return out;
  }

  /* ---------- Studio-Daten ---------- */

  function getOpening(dateStr, config) {
    var hours = config.studio.hours[weekday(dateStr)];
    if (!hours) return null;
    return { open: toMin(hours.open), close: toMin(hours.close) };
  }

  function isClosedDay(dateStr, config) {
    return getOpening(dateStr, config) === null;
  }

  function serviceById(serviceId, config) {
    for (var i = 0; i < config.services.length; i++) {
      if (config.services[i].id === serviceId) return config.services[i];
    }
    return null;
  }

  function staffById(staffId, config) {
    for (var i = 0; i < config.staff.length; i++) {
      if (config.staff[i].id === staffId) return config.staff[i];
    }
    return null;
  }

  /* Nur Stylistinnen, die die Leistung anbieten (Reihenfolge wie config.staff). */
  function eligibleStaff(serviceId, config) {
    var out = [];
    for (var i = 0; i < config.staff.length; i++) {
      var offer = config.staffServices[config.staff[i].id] || [];
      if (offer.indexOf(serviceId) !== -1) out.push(config.staff[i].id);
    }
    return out;
  }

  /* ---------- Deterministische Demo-Belegung ---------- */

  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Beispiel-Belegung für einen Tag + Stylistin. Deterministisch:
     gleicher (Tag, Stylistin) -> gleiche Liste, bei jedem Reload identisch.
     Ziel: ca. 35–50 % der Öffnungszeit gefüllt, Start im 30-Minuten-Raster,
     alles innerhalb der Öffnungszeiten, keine Überlappungen. */
  function demoBookings(dateStr, staffId, config) {
    var hours = getOpening(dateStr, config);
    if (!hours || !config.demo.demoOccupancy) return [];

    var rng = mulberry32(hashStr(dateStr + "|" + staffId));
    var total = hours.close - hours.open;
    var target = Math.round(total * (0.35 + rng() * 0.15));
    var lens = [30, 60, 90, 120];
    var gaps = [0, 30, 30, 60];
    var out = [];
    var cursor = hours.open;
    var booked = 0;

    while (booked + 30 <= target && cursor < hours.close) {
      var gap = gaps[Math.floor(rng() * gaps.length)];
      var room = hours.close - (cursor + gap);
      if (room < 30) break;
      var maxLen = Math.min(target - booked, room);
      var choices = [];
      for (var i = 0; i < lens.length; i++) {
        if (lens[i] <= maxLen) choices.push(lens[i]);
      }
      if (!choices.length) break;
      var len = choices[Math.floor(rng() * choices.length)];
      cursor += gap;
      out.push({
        date: dateStr,
        staffId: staffId,
        start: cursor,
        duration: len,
        demo: true
      });
      cursor += len;
      booked += len;
    }
    return out;
  }

  /* ---------- Belegung eines Tages ---------- */

  function overlaps(startA, lenA, startB, lenB) {
    return startA < startB + lenB && startB < startA + lenA;
  }

  /* Demo-Belegung + Buchungen aus dem Browser, sortiert. */
  function dayBookings(dateStr, staffId, config, localBookings) {
    var list = demoBookings(dateStr, staffId, config).slice();
    var lb = localBookings || [];
    for (var i = 0; i < lb.length; i++) {
      var b = lb[i];
      if (b.staffId === staffId && b.date === dateStr && b.status !== "cancelled") {
        list.push({ date: b.date, staffId: b.staffId, start: b.start, duration: b.duration, local: true, ref: b });
      }
    }
    list.sort(function (a, b) { return a.start - b.start; });
    return list;
  }

  function staffFreeAt(dateStr, start, duration, staffId, config, localBookings) {
    var day = dayBookings(dateStr, staffId, config, localBookings);
    for (var i = 0; i < day.length; i++) {
      if (overlaps(start, duration, day[i].start, day[i].duration)) return false;
    }
    return true;
  }

  function leadTimeOk(dateStr, start, now, config) {
    var ms = typeof now === "number" ? now : now.getTime();
    return dateAt(dateStr, start) >= ms + config.demo.leadTimeMinutes * 60000;
  }

  /* ---------- Freie Startzeiten ---------- */

  /* staffId = "any" -> Zeit angeboten, wenn MINDESTENS eine geeignete
     Stylistin frei ist (Union); sonst die eine gewählte Stylistin.
     Eine Zeit ist frei, wenn die Leistung komplett in die Öffnungszeiten
     passt, keine Buchung überschneidet und der Vorlauf eingehalten ist. */
  function freeStarts(dateStr, serviceId, staffId, config, localBookings, now) {
    var svc = serviceById(serviceId, config);
    if (!svc) return [];
    var hours = getOpening(dateStr, config);
    if (!hours) return [];

    var ids;
    if (staffId === "any") {
      ids = eligibleStaff(serviceId, config);
    } else {
      ids = eligibleStaff(serviceId, config).indexOf(staffId) !== -1 ? [staffId] : [];
    }

    var grid = config.demo.slotGrid;
    var out = [];
    for (var t = hours.open; t + svc.duration + config.demo.bufferMinutes <= hours.close; t += grid) {
      if (!leadTimeOk(dateStr, t, now, config)) continue;
      for (var i = 0; i < ids.length; i++) {
        if (staffFreeAt(dateStr, t, svc.duration + config.demo.bufferMinutes, ids[i], config, localBookings)) {
          out.push(t);
          break;
        }
      }
    }
    return out;
  }

  function dayHasFreeSlots(dateStr, serviceId, staffId, config, localBookings, now) {
    return freeStarts(dateStr, serviceId, staffId, config, localBookings, now).length > 0;
  }

  /* Erster Tag im Horizont mit freier Zeit (für Deep-Link day=next). */
  function nextFreeDate(serviceId, staffId, config, localBookings, now) {
    var days = horizon(now, config);
    for (var i = 0; i < days.length; i++) {
      if (dayHasFreeSlots(days[i], serviceId, staffId, config, localBookings, now)) return days[i];
    }
    return null;
  }

  /* "Egal, wer frei ist": passende freie Stylistin mit den wenigsten
     Terminen an diesem Tag (Gleichstand -> Reihenfolge wie config.staff). */
  function assignStaff(dateStr, start, serviceId, config, localBookings, now) {
    var svc = serviceById(serviceId, config);
    if (!svc) return null;
    if (!leadTimeOk(dateStr, start, now, config)) return null;
    var ids = eligibleStaff(serviceId, config);
    var best = null;
    var bestCount = -1;
    for (var i = 0; i < ids.length; i++) {
      if (!staffFreeAt(dateStr, start, svc.duration + config.demo.bufferMinutes, ids[i], config, localBookings)) continue;
      var count = dayBookings(dateStr, ids[i], config, localBookings).length;
      if (best === null || count < bestCount) {
        best = ids[i];
        bestCount = count;
      }
    }
    return best;
  }

  /* ---------- Tages-Statistik (Studio-Ansicht) ---------- */

  function dayStats(dateStr, config, localBookings, now) {
    var hours = getOpening(dateStr, config);
    if (!hours) return { open: false, appointments: 0, bookedMinutes: 0, freeHours: 0 };

    var ms = typeof now === "number" ? now : now.getTime();
    var total = 0;
    var booked = 0;
    var appts = 0;

    for (var i = 0; i < config.staff.length; i++) {
      var list = dayBookings(dateStr, config.staff[i].id, config, localBookings);
      for (var j = 0; j < list.length; j++) booked += list[j].duration;
      appts += list.length;
      total += hours.close - hours.open;
    }

    /* Heute: verstrichene Zeit + Vorlauf zählt nicht mehr als frei. */
    var past = 0;
    if (dateStr === todayOf(ms)) {
      var d = new Date(ms);
      var cut = d.getHours() * 60 + d.getMinutes() + config.demo.leadTimeMinutes;
      past = Math.max(0, Math.min(cut, hours.close) - hours.open);
    }

    var freeMin = Math.max(0, total - booked - past);
    return {
      open: true,
      appointments: appts,
      bookedMinutes: booked,
      freeHours: Math.round(freeMin / 30) * 0.5
    };
  }

  /* ---------- Export ---------- */

  return {
    toMin: toMin,
    fmtTime: fmtTime,
    dateAt: dateAt,
    dayStart: dayStart,
    todayOf: todayOf,
    addDays: addDays,
    weekday: weekday,
    horizon: horizon,
    getOpening: getOpening,
    isClosedDay: isClosedDay,
    serviceById: serviceById,
    staffById: staffById,
    eligibleStaff: eligibleStaff,
    demoBookings: demoBookings,
    overlaps: overlaps,
    dayBookings: dayBookings,
    staffFreeAt: staffFreeAt,
    leadTimeOk: leadTimeOk,
    freeStarts: freeStarts,
    dayHasFreeSlots: dayHasFreeSlots,
    nextFreeDate: nextFreeDate,
    assignStaff: assignStaff,
    dayStats: dayStats
  };
}));
