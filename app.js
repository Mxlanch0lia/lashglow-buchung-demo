/* ============================================================
   Lash & Glow – Buchungs-Demo · app.js (UI)
   Kein Backend, keine Netzwerkrequests, keine Module.
   Status liegt komplett in localStorage unter EINEM Schlüssel.
   ============================================================ */

(function () {
  "use strict";

  var config = window.LG_CONFIG;
  var dict = window.LG_I18N;
  var Slots = window.Slots;

  var STORE_KEY = "lashglow-booking-demo";

  var state = { lang: "de", bookings: [] };
  var draft = {
    serviceId: null,
    staffId: "any",
    date: null,
    start: null,
    customer: { first: "", last: "", email: "", phone: "", note: "", consent: false },
    confirmedId: null
  };
  var rescheduleId = null;
  var currentStep = 1;
  var currentView = "book";
  var calCursor = null;     /* 'YYYY-MM' des Kalenders */
  var studioDate = null;
  var formTouched = false;  /* Fehler erst nach erstem Weiter-Versuch zeigen */

  /* ---------- winzige Helfer ---------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function now() { return Date.now(); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function t(key, params) {
    var lang = dict[state.lang] ? state.lang : "de";
    var str = dict[lang][key] != null ? dict[lang][key] : dict.de[key];
    if (str == null) return key;
    if (params) {
      Object.keys(params).forEach(function (k) {
        str = str.split("{" + k + "}").join(params[k]);
      });
    }
    return str;
  }

  function localeOf(lang) {
    return { de: "de-DE", en: "en-GB", ru: "ru-RU" }[lang] || "de-DE";
  }

  function dateFromStr(dateStr) {
    var p = dateStr.split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function fmtDateLong(dateStr) {
    return new Intl.DateTimeFormat(localeOf(state.lang), { weekday: "long", day: "numeric", month: "long" }).format(dateFromStr(dateStr));
  }

  function fmtDateFull(dateStr) {
    return new Intl.DateTimeFormat(localeOf(state.lang), { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(dateFromStr(dateStr));
  }

  function fmtDateMedium(dateStr) {
    return new Intl.DateTimeFormat(localeOf(state.lang), { day: "numeric", month: "short" }).format(dateFromStr(dateStr));
  }

  function fmtWeekdayShort(dateStr) {
    return new Intl.DateTimeFormat(localeOf(state.lang), { weekday: "short" }).format(dateFromStr(dateStr));
  }

  function fmtMonthLabel(monthStr) {
    var p = monthStr.split("-");
    return new Intl.DateTimeFormat(localeOf(state.lang), { month: "long", year: "numeric" })
      .format(new Date(+p[0], +p[1] - 1, 1));
  }

  function fmtTime(minutes) { return Slots.fmtTime(minutes); }
  function fmtRange(start, duration) { return Slots.fmtTime(start) + " – " + Slots.fmtTime(start + duration); }
  function fmtPrice(n) { return n + " €"; }
  function fmtHours(h) {
    var s = (Math.round(h * 10) / 10).toFixed(1);
    return state.lang === "en" ? s : s.replace(".", ",");
  }

  function serviceById(id) { return Slots.serviceById(id, config); }
  function staffById(id) { return Slots.staffById(id, config); }

  function serviceName(svc) {
    if (!svc) return "";
    var tr = t("service_" + svc.id);
    return tr === "service_" + svc.id ? svc.name : tr;
  }

  function staffName(id) {
    if (id === "any") return t("staff_any");
    var s = staffById(id);
    return s ? s.name : id;
  }

  function activeBookings() {
    return state.bookings.filter(function (b) { return b.status === "booked"; });
  }

  function findBooking(id) {
    for (var i = 0; i < state.bookings.length; i++) {
      if (state.bookings[i].id === id) return state.bookings[i];
    }
    return null;
  }

  /* ---------- Speicher (ein Schlüssel) ---------- */

  function load() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && typeof data === "object") {
        state.lang = dict[data.lang] ? data.lang : "de";
        state.bookings = Array.isArray(data.bookings) ? data.bookings : [];
      }
    } catch (e) { /* ohne Speicher weiterlaufen lassen */ }
  }

  function save() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ lang: state.lang, bookings: state.bookings }));
    } catch (e) { /* Speicher voll/gesperrt: Demo laeuft im Speicher weiter */ }
  }

  /* ---------- Dialog & Toast (statt alert/confirm/prompt) ---------- */

  var dialogOnOk = null;
  var dialogLastFocus = null;

  function openDialog(opts) {
    dialogOnOk = opts.onOk || null;
    $("#dialog-title").textContent = opts.title;
    var text = $("#dialog-text");
    while (text.firstChild) text.removeChild(text.firstChild);
    (opts.lines || []).forEach(function (line, i) {
      if (i > 0) text.appendChild(document.createElement("br"));
      text.appendChild(document.createTextNode(line));
    });
    var okBtn = $("#dialog-ok");
    okBtn.textContent = opts.ok || t("dlg_ok") || "OK";
    okBtn.classList.toggle("btn-danger", !!opts.danger);
    okBtn.classList.toggle("btn-primary", !opts.danger);
    $("#dialog-cancel").textContent = opts.cancel || t("dlg_cancel");
    dialogLastFocus = document.activeElement;
    $("#dialog-backdrop").hidden = false;
    okBtn.focus();
  }

  function closeDialog() {
    $("#dialog-backdrop").hidden = true;
    dialogOnOk = null;
    if (dialogLastFocus && document.contains(dialogLastFocus)) {
      dialogLastFocus.focus();
    }
    dialogLastFocus = null;
  }

  var toastTimer = null;

  function showToast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 2800);
  }

  /* ---------- Sprache ---------- */

  function applyI18nStatics() {
    $all("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    $all("[data-i18n-attr]").forEach(function (el) {
      el.getAttribute("data-i18n-attr").split(",").forEach(function (pair) {
        var kv = pair.split(":");
        el.setAttribute(kv[0].trim(), t(kv[1].trim()));
      });
    });
    $all(".lang-btn").forEach(function (btn) {
      var active = btn.getAttribute("data-lang") === state.lang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    document.documentElement.lang = state.lang;
  }

  function setLang(lang, opts) {
    if (!dict[lang]) return;
    state.lang = lang;
    save();
    applyI18nStatics();
    renderStepper();
    renderStep(currentStep, { silent: true });
    renderSummary();
    if (currentView === "mine") renderMine();
    if (currentView === "studio") renderStudio();
    if (!(opts && opts.silent)) {
      announceStep();
    }
  }

  /* ---------- Ansichten ---------- */

  function setView(view, opts) {
    if (["book", "mine", "studio"].indexOf(view) === -1) view = "book";
    currentView = view;
    $all(".view-tab").forEach(function (tab) {
      var active = tab.getAttribute("data-view") === view;
      tab.classList.toggle("is-active", active);
      if (active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    ["book", "mine", "studio"].forEach(function (v) {
      var el = $("#view-" + v);
      el.classList.toggle("is-active", v === view);
      el.hidden = v !== view;
    });
    if (view === "mine") renderMine();
    if (view === "studio") renderStudio();
    renderSummary();
    if (view !== "book") {
      window.scrollTo(0, 0);
    } else if (!(opts && opts.noScroll)) {
      window.scrollTo(0, 0);
    }
  }

  /* ---------- Stepper ---------- */

  function stepTitle(n) {
    return t("step" + n);
  }

  function validForStep(n) {
    if (n >= 2 && !draft.serviceId) return 1;
    if (n >= 3) {
      var ids = Slots.eligibleStaff(draft.serviceId, config);
      if (draft.staffId !== "any" && ids.indexOf(draft.staffId) === -1) return 2;
    }
    if (n >= 4 && (draft.date == null || draft.start == null)) return 3;
    if (n >= 5 && !customerValid().ok) return 4;
    return n;
  }

  function goStep(n, opts) {
    if (rescheduleId && n !== 3) n = 3; /* Verschieben bleibt in Schritt 3 */
    n = Math.max(1, Math.min(5, n));
    var clamped = validForStep(n);
    if (clamped !== n) n = clamped;
    if (n === 5 && !draft.confirmedId) {
      /* Deep-Link oder Sprung: Buchung jetzt erzeugen */
      if (!createBooking()) {
        n = validForStep(3) === 3 ? 3 : validForStep(4) === 4 ? 4 : 3;
      }
    }
    currentStep = n;
    renderStepper();
    renderStep(n, opts);
    renderSummary();
    announceStep();
    if (!(opts && opts.silent)) {
      var head = $("#step-" + n + " .step-head");
      if (head) head.focus({ preventScroll: false });
    }
  }

  function announceStep() {
    $("#step-announce").textContent = t("step_of", { n: String(currentStep), title: stepTitle(currentStep) });
  }

  function renderStepper() {
    var items = $all(".stepper li");
    items.forEach(function (li, i) {
      var n = i + 1;
      var btn = li.querySelector("button");
      li.classList.toggle("is-current", n === currentStep);
      li.classList.toggle("is-done", n < currentStep && validForStep(n) === n);
      btn.setAttribute("aria-current", n === currentStep ? "step" : "false");
      btn.disabled = n === currentStep || validForStep(n) !== n ||
        (!!rescheduleId && n !== 3);
    });
  }

  /* ---------- Schritt-Panes ---------- */

  function renderStep(n, opts) {
    for (var i = 1; i <= 5; i++) {
      var pane = $("#step-" + i);
      pane.hidden = i !== n;
    }
    if (n === 1) renderServices();
    if (n === 2) renderStaff();
    if (n === 3) {
      if (!calCursor) {
        calCursor = (draft.date || Slots.todayOf(now())).slice(0, 7);
      }
      renderRescheduleBanner();
      renderCalendar();
      renderTimes();
    }
    if (n === 4) renderForm();
    if (n === 5) renderConfirmation();
    updateNextButton();
  }

  /* ---------- Schritt 1: Leistungen ---------- */

  function renderServices() {
    $all("#service-list .service-card").forEach(function (card) {
      var svc = serviceById(card.getAttribute("data-service"));
      var active = draft.serviceId === svc.id;
      card.setAttribute("aria-pressed", active ? "true" : "false");
      card.querySelector(".service-name").textContent = serviceName(svc);
      card.querySelector(".service-duration").textContent = svc.duration + " " + t("dur");
      card.querySelector(".service-price").firstChild.nodeValue = fmtPrice(svc.price);
      card.querySelector(".service-price small").textContent = t("per_booking");
    });
  }

  function selectService(id) {
    if (!serviceById(id)) return;
    draft.serviceId = id;
    draft.confirmedId = null;
    /* Wahl der Stylistin nur behalten, wenn sie die Leistung anbietet. */
    if (draft.staffId !== "any" && Slots.eligibleStaff(id, config).indexOf(draft.staffId) === -1) {
      draft.staffId = "any";
    }
    revalidateSlot();
  }

  /* ---------- Schritt 2: Stylistinnen ---------- */

  function renderStaff() {
    var list = $("#staff-list");
    var ids = Slots.eligibleStaff(draft.serviceId, config);
    var html = "";

    html += '<button type="button" class="staff-card" data-staff="any" aria-pressed="' + (draft.staffId === "any" ? "true" : "false") + '">';
    html += '<span class="staff-name"><span class="staff-avatar" aria-hidden="true">✦</span>' + esc(t("staff_any")) + "</span>";
    html += '<span class="staff-sub">' + esc(t("staff_any_hint")) + "</span></button>";

    ids.forEach(function (id) {
      var st = staffById(id);
      var offers = (config.staffServices[id] || []).map(function (sid) {
        var s = serviceById(sid);
        return s ? s.short : sid;
      }).join(", ");
      html += '<button type="button" class="staff-card" data-staff="' + esc(id) + '" aria-pressed="' + (draft.staffId === id ? "true" : "false") + '">';
      html += '<span class="staff-name"><span class="staff-avatar" aria-hidden="true">' + esc(st.name.charAt(0)) + "</span>" + esc(st.name);
      if (st.owner) html += ' <span class="staff-tag">' + esc(t("staff_owner")) + "</span>";
      html += "</span>";
      html += '<span class="staff-sub">' + esc(t("staff_offers", { list: offers })) + "</span></button>";
    });

    list.innerHTML = html;
  }

  function selectStaff(id) {
    draft.staffId = Slots.eligibleStaff(draft.serviceId, config).indexOf(id) !== -1 || id === "any" ? id : "any";
    draft.confirmedId = null;
    revalidateSlot();
  }

  /* ---------- Schritt 3: Kalender + Zeiten ---------- */

  function revalidateSlot() {
    if (draft.date == null || draft.start == null) return;
    var starts = Slots.freeStarts(draft.date, draft.serviceId, draft.staffId, config, activeBookings(), now());
    if (starts.indexOf(draft.start) === -1) {
      draft.start = null;
    }
  }

  function renderRescheduleBanner() {
    var banner = $("#reschedule-banner");
    if (!rescheduleId) {
      banner.hidden = true;
      return;
    }
    var b = findBooking(rescheduleId);
    if (!b || b.status !== "booked") {
      rescheduleId = null;
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    $("#reschedule-title").textContent = t("move_head");
    $("#reschedule-text").textContent = t("move_hint", {
      service: serviceName(serviceById(b.serviceId)),
      date: fmtDateLong(b.date),
      time: fmtRange(b.start, b.duration)
    });
    $("#reschedule-cancel").textContent = t("move_cancel");
  }

  function renderCalendar() {
    var days = Slots.horizon(now(), config);
    var firstDay = days[0];
    var lastDay = days[days.length - 1];
    var today = firstDay;
    var monthStart = calCursor + "-01";
    var off = (Slots.weekday(monthStart) + 6) % 7; /* Montag = 0 */
    var monthLen = new Date(+calCursor.slice(0, 4), +calCursor.slice(5, 7), 0).getDate();

    $("#cal-month").textContent = fmtMonthLabel(calCursor);
    $("#cal-caption").textContent = fmtMonthLabel(calCursor);
    $("#cal-prev").disabled = calCursor <= today.slice(0, 7);
    $("#cal-next").disabled = calCursor >= lastDay.slice(0, 7);

    /* Wochentags-Kopf via Intl */
    var monday = Slots.addDays(monthStart, -off);
    var head = "";
    for (var i = 0; i < 7; i++) {
      head += '<th scope="col" aria-label="' + esc(fmtDateLong(monday)) + '">' + esc(fmtWeekdayShort(Slots.addDays(monday, i))) + "</th>";
    }
    $("#cal-weekdays").innerHTML = head;

    var rows = "";
    var cell = 0;
    var cells = [];
    for (var lead = 0; lead < off; lead++) cells.push(null);
    for (var d = 1; d <= monthLen; d++) cells.push(pad(d));
    while (cells.length % 7 !== 0) cells.push(null);

    cells.forEach(function (dd) {
      if (cell % 7 === 0) rows += "<tr>";
      if (dd === null) {
        rows += '<td class="cal-empty"></td>';
      } else {
        var dateStr = calCursor + "-" + dd;
        var inHorizon = dateStr >= firstDay && dateStr <= lastDay;
        var free = inHorizon && Slots.dayHasFreeSlots(dateStr, draft.serviceId, draft.staffId, config, activeBookings(), now());
        var cls = ["cal-day"];
        if (dateStr === today) cls.push("is-today");
        if (dateStr === draft.date) cls.push("is-selected");
        rows += '<td><button type="button" class="' + cls.join(" ") + '" data-date="' + dateStr + '"' +
          (free ? "" : " disabled") + '>';
        rows += '<span class="cal-num">' + (+dd) + '</span>';
        if (dateStr === draft.date) rows += '<span class="visually-hidden">' + esc(fmtDateLong(dateStr)) + "</span>";
        rows += "</button></td>";
      }
      cell++;
      if (cell % 7 === 0) rows += "</tr>";
    });
    $("#cal-body").innerHTML = rows;
  }

  function selectDay(dateStr) {
    draft.date = dateStr;
    draft.start = null;
    draft.confirmedId = null;
    renderCalendar();
    renderTimes();
    renderSummary();
    updateNextButton();
  }

  function renderTimes() {
    var card = $("#times-card");
    if (draft.date == null) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    $("#times-title").textContent = fmtDateLong(draft.date);

    var today = Slots.todayOf(now());
    var leadHint = $("#times-lead-hint");
    if (draft.date === today) {
      leadHint.hidden = false;
    } else {
      leadHint.hidden = true;
    }

    var starts = Slots.freeStarts(draft.date, draft.serviceId, draft.staffId, config, activeBookings(), now());
    if (draft.date === today && starts.length) {
      leadHint.textContent = t("s3_lead_hint", { time: fmtTime(starts[0]) });
    }

    var groups = [
      { key: "g_morning", test: function (s) { return s < 720; } },
      { key: "g_afternoon", test: function (s) { return s >= 720 && s < 1020; } },
      { key: "g_evening", test: function (s) { return s >= 1020; } }
    ];

    var html = "";
    if (!starts.length) {
      html = '<p class="times-empty">' + esc(t("s3_none")) + "</p>";
    } else {
      groups.forEach(function (g) {
        var list = starts.filter(g.test);
        if (!list.length) return;
        html += '<div class="time-group"><h4>' + esc(t(g.key)) + '</h4><div class="time-chips">';
        list.forEach(function (s) {
          html += '<button type="button" class="time-chip" data-start="' + s + '" aria-pressed="' +
            (draft.start === s ? "true" : "false") + '">' + fmtTime(s) + "</button>";
        });
        html += "</div></div>";
      });
    }
    $("#times-groups").innerHTML = html;
  }

  function selectStart(start) {
    draft.start = start;
    draft.confirmedId = null;
    renderTimes();
    renderSummary();
    updateNextButton();
  }

  /* ---------- Schritt 4: Kundendaten ---------- */

  function customerValid() {
    var c = draft.customer;
    var res = { ok: true, errors: {} };
    if (!c.first.trim()) { res.ok = false; res.errors.first = t("err_first"); }
    if (!c.last.trim()) { res.ok = false; res.errors.last = t("err_last"); }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim())) { res.ok = false; res.errors.email = t("err_email"); }
    if (!c.consent) { res.ok = false; res.errors.consent = t("err_consent"); }
    return res;
  }

  function renderForm() {
    var c = draft.customer;
    $("#in-first").value = c.first;
    $("#in-last").value = c.last;
    $("#in-email").value = c.email;
    $("#in-phone").value = c.phone;
    $("#in-note").value = c.note;
    $("#in-consent").checked = c.consent;
    showFormErrors(formTouched ? customerValid().errors : {});
  }

  function showFormErrors(errors) {
    [["first", "err-first"], ["last", "err-last"], ["email", "err-email"], ["consent", "err-consent"]].forEach(function (pair) {
      var el = $("#" + pair[1]);
      var msg = errors[pair[0]];
      el.hidden = !msg;
      el.textContent = msg || "";
    });
  }

  function readForm() {
    draft.customer.first = $("#in-first").value;
    draft.customer.last = $("#in-last").value;
    draft.customer.email = $("#in-email").value;
    draft.customer.phone = $("#in-phone").value;
    draft.customer.note = $("#in-note").value;
    draft.customer.consent = $("#in-consent").checked;
  }

  /* ---------- Buchung anlegen ---------- */

  function makeCode() {
    var code;
    do {
      code = "LG-" + (1000 + Math.floor(Math.random() * 9000));
    } while (state.bookings.some(function (b) { return b.code === code; }));
    return code;
  }

  function createBooking() {
    if (!draft.serviceId || draft.date == null || draft.start == null) return null;
    var svc = serviceById(draft.serviceId);
    var staffId = draft.staffId;
    if (staffId === "any") {
      staffId = Slots.assignStaff(draft.date, draft.start, svc.id, config, activeBookings(), now());
      if (!staffId) {
        showToast(t("toast_slot_gone"));
        revalidateSlot();
        renderTimes();
        renderCalendar();
        return null;
      }
    } else if (!Slots.staffFreeAt(draft.date, draft.start, svc.duration, staffId, config, activeBookings()) ||
      !Slots.leadTimeOk(draft.date, draft.start, now(), config)) {
      showToast(t("toast_slot_gone"));
      revalidateSlot();
      renderTimes();
      renderCalendar();
      return null;
    }

    var existing = draft.confirmedId ? findBooking(draft.confirmedId) : null;
    if (existing && existing.status === "booked") {
      /* Daten-Korrektur nach der Buchung: gleiche Buchung aktualisieren. */
      existing.first = draft.customer.first.trim();
      existing.last = draft.customer.last.trim();
      existing.email = draft.customer.email.trim();
      existing.phone = draft.customer.phone.trim();
      existing.note = draft.customer.note.trim();
      save();
      return existing;
    }

    /* Deep-Link mit fill=1 bei Reload: identische Buchung wiederverwenden,
       damit nicht bei jedem Laden ein Duplikat entsteht. */
    var dup = null;
    state.bookings.forEach(function (b) {
      if (b.status === "booked" && b.serviceId === svc.id && b.date === draft.date &&
        b.start === draft.start && b.email === draft.customer.email.trim()) {
        dup = b;
      }
    });
    if (dup) {
      draft.confirmedId = dup.id;
      return dup;
    }

    var booking = {
      id: "b" + now().toString(36) + Math.random().toString(36).slice(2, 7),
      code: makeCode(),
      serviceId: svc.id,
      staffId: staffId,
      date: draft.date,
      start: draft.start,
      duration: svc.duration,
      price: svc.price,
      first: draft.customer.first.trim(),
      last: draft.customer.last.trim(),
      email: draft.customer.email.trim(),
      phone: draft.customer.phone.trim(),
      note: draft.customer.note.trim(),
      consent: true,
      status: "booked",
      createdAt: now()
    };
    state.bookings.push(booking);
    save();
    draft.confirmedId = booking.id;
    return booking;
  }

  /* ---------- Schritt 5: Bestätigung ---------- */

  function emailPreviewLines(b, svc) {
    var lines = [];
    lines.push(t("s5_email_greeting", { first: b.first }));
    lines.push("");
    lines.push(t("s5_email_body1", {
      date: fmtDateFull(b.date), time: fmtTime(b.start), service: serviceName(svc),
      duration: b.duration, staff: staffName(b.staffId)
    }));
    lines.push(t("s5_email_body2"));
    lines.push(t("s5_email_body3"));
    lines.push(t("s5_email_body4"));
    lines.push("");
    lines.push(t("s5_email_sign"));
    return lines;
  }

  function renderConfirmation() {
    var b = draft.confirmedId ? findBooking(draft.confirmedId) : null;
    var head = $("#s5-head");
    var box = $("#confirm-content");
    if (!b || b.status !== "booked") {
      draft.confirmedId = null;
      goStep(4, { silent: true });
      return;
    }
    var svc = serviceById(b.serviceId);

    head.textContent = t("s5_head");

    var html = "";
    html += '<div class="confirm-card">';
    html += '<span class="code-chip">' + t("s5_code") + ": " + esc(b.code) + "</span>";
    html += '<dl class="summary-dl">';
    html += "<dt>" + esc(t("sum_service")) + "</dt><dd>" + esc(serviceName(svc)) +
      "<small>" + b.duration + " " + esc(t("dur")) + "</small></dd>";
    html += "<dt>" + esc(t("sum_staff")) + "</dt><dd>" + esc(staffName(b.staffId)) + "</dd>";
    html += "<dt>" + esc(t("sum_date")) + "</dt><dd>" + esc(fmtDateFull(b.date)) +
      "<small>" + fmtRange(b.start, b.duration) + "</small></dd>";
    html += "<dt>" + esc(t("sum_price")) + "</dt><dd>" + fmtPrice(b.price) +
      "<small>" + esc(t("s5_payment")) + ": " + esc(t("s5_payment_val")) + "</small></dd>";
    html += "</dl></div>";

    html += '<div class="rule-cards">';
    html += '<div class="rule-card"><h3>' + esc(t("s5_cancel_rule_head")) + "</h3><p>" +
      esc(t("s5_cancel_rule")) + "</p></div>";
    if (svc.lash) {
      html += '<div class="rule-card"><h3>' + esc(t("s5_prep_head")) + "</h3><p>" +
        esc(t("s5_prep_val")) + "</p></div>";
    }
    html += "</div>";

    html += '<div class="email-card"><div class="email-head"><h3>' + esc(t("s5_email_head")) +
      '</h3><span class="email-note">' + esc(t("s5_email_note")) + "</span></div>";
    html += '<div class="email-body"><p class="email-meta"><strong>' + esc(t("email_from")) + '</strong> Lash &amp; Glow &lt;buchung@lash-glow.example&gt;<br>' +
      "<strong>" + esc(t("email_subject_label")) + ": " +
      esc(t("s5_email_subject", { code: b.code })) + "</strong></p>";
    html += '<div class="email-text">' + emailPreviewLines(b, svc).map(function (l) {
      return l === "" ? "<p>&nbsp;</p>" : "<p>" + esc(l) + "</p>";
    }).join("") + "</div></div></div>";

    html += '<div class="confirm-actions">';
    html += '<button type="button" class="btn btn-primary" id="btn-to-mine">' + esc(t("btn_manage")) + "</button>";
    html += '<button type="button" class="btn btn-outline" id="btn-again">' + esc(t("btn_again")) + "</button>";
    html += "</div>";

    box.innerHTML = html;

    $("#btn-to-mine").addEventListener("click", function () {
      setView("mine");
    });
    $("#btn-again").addEventListener("click", function () {
      draft.serviceId = null;
      draft.staffId = "any";
      draft.date = null;
      draft.start = null;
      draft.confirmedId = null;
      draft.customer = { first: "", last: "", email: "", phone: "", note: "", consent: false };
      formTouched = false;
      goStep(1);
    });
  }

  /* ---------- Zusammenfassung (Spalte + Leiste) ---------- */

  function renderSummary() {
    var list = $("#summary-list");
    var svc = draft.serviceId ? serviceById(draft.serviceId) : null;
    var html = "";

    if (!svc) {
      html = "<dt></dt><dd>" + esc(t("sum_none")) + "</dd>";
    } else {
      html += "<dt>" + esc(t("sum_service")) + "</dt><dd>" + esc(serviceName(svc)) +
        "<small>" + svc.duration + " " + esc(t("dur")) + "</small></dd>";
      html += "<dt>" + esc(t("sum_staff")) + "</dt><dd>" + esc(staffName(draft.staffId)) + "</dd>";
      if (draft.date != null && draft.start != null) {
        html += "<dt>" + esc(t("sum_date")) + "</dt><dd>" + esc(fmtDateMedium(draft.date)) +
          "<small>" + fmtRange(draft.start, svc.duration) + "</small></dd>";
      }
      html += "<dt>" + esc(t("sum_price")) + "</dt><dd>" + fmtPrice(svc.price) + "</dd>";
    }
    list.innerHTML = html;

    /* Mobile Leiste */
    var bar = $("#summary-bar");
    var showBar = currentView === "book" && currentStep <= 4 && !!svc;
    bar.hidden = !showBar;
    $("#view-book").classList.toggle("has-bar", showBar);

    if (showBar) {
      var info = $("#bar-info");
      var when = draft.date != null && draft.start != null
        ? fmtDateMedium(draft.date) + " · " + fmtRange(draft.start, svc.duration)
        : svc.duration + " " + t("dur");
      info.innerHTML = "<strong>" + esc(serviceName(svc)) + "</strong>" +
        "<span>" + esc(when) + ' · <span class="bar-price">' + fmtPrice(svc.price) + "</span></span>";
    }

    updateNextButton();
  }

  function nextButtonState() {
    if (rescheduleId && currentStep === 3) {
      return {
        label: t("btn_move"),
        disabled: draft.date == null || draft.start == null,
        hint: draft.date == null || draft.start == null ? t("hint_time") : "",
        back: false
      };
    }
    switch (currentStep) {
      case 1:
        return { label: t("btn_next"), disabled: !draft.serviceId, hint: draft.serviceId ? "" : t("hint_service"), back: false };
      case 2:
        return { label: t("btn_next"), disabled: false, hint: "", back: true };
      case 3:
        return { label: t("btn_next"), disabled: draft.date == null || draft.start == null, hint: draft.date == null || draft.start == null ? t("hint_time") : "", back: true };
      case 4:
        return { label: t("btn_book"), disabled: false, hint: formTouched && !customerValid().ok ? t("hint_data") : "", back: true };
      case 5:
        return { label: "", disabled: true, hint: "", back: true, hidden: true };
    }
    return { label: t("btn_next"), disabled: true, hint: "", back: true };
  }

  function updateNextButton() {
    var st = nextButtonState();
    ["#btn-next", "#bar-next"].forEach(function (sel) {
      var btn = $(sel);
      if (!btn) return;
      btn.textContent = st.label;
      btn.disabled = st.disabled;
      btn.hidden = !!st.hidden;
    });
    var backBtn = $("#btn-back");
    var barBack = $("#bar-back");
    if (backBtn) {
      backBtn.disabled = currentStep === 1 || !st.back;
      backBtn.hidden = currentStep === 5 || !st.back;
    }
    if (barBack) {
      barBack.disabled = currentStep === 1 || !st.back;
      barBack.hidden = !st.back;
    }
    $("#next-hint").textContent = st.hint || "";
  }

  function goNext() {
    if (rescheduleId && currentStep === 3) {
      finishReschedule();
      return;
    }
    if (currentStep === 4) {
      formTouched = true;
      readForm();
      var check = customerValid();
      showFormErrors(check.errors);
      if (!check.ok) {
        updateNextButton();
        var firstErr = $all("#customer-form .field-error").filter(function (el) { return !el.hidden; })[0];
        if (firstErr) {
          var input = $("#" + firstErr.id.replace("err-", "in-"));
          if (input) input.focus();
        }
        return;
      }
      var b = createBooking();
      if (!b) return;
      goStep(5);
      showToast(t("toast_booked", {
        service: serviceName(serviceById(b.serviceId)),
        date: fmtDateMedium(b.date),
        time: fmtTime(b.start)
      }));
      return;
    }
    if (currentStep === 5) return;
    var st = nextButtonState();
    if (st.disabled) return;
    goStep(currentStep + 1);
  }

  function goBack() {
    if (currentStep <= 1) return;
    if (rescheduleId) {
      cancelReschedule();
      return;
    }
    goStep(currentStep - 1);
  }

  /* ---------- Ansicht 2: Mein Termin ---------- */

  function renderMine() {
    var box = $("#mine-list");
    var list = activeBookings().slice().sort(function (a, b) {
      return a.date === b.date ? a.start - b.start : (a.date < b.date ? -1 : 1);
    });

    if (!list.length) {
      box.innerHTML = '<div class="empty-state"><strong>' + esc(t("mine_empty")) + "</strong>" +
        "<span>" + esc(t("mine_empty_hint")) + "</span><br>" +
        '<button type="button" class="btn btn-primary" id="btn-empty-book">' + esc(t("view_book")) + "</button></div>";
      $("#btn-empty-book").addEventListener("click", function () { setView("book"); });
      return;
    }

    var html = '<div class="mine-list">';
    list.forEach(function (b) {
      var svc = serviceById(b.serviceId);
      html += '<div class="mine-card" data-id="' + esc(b.id) + '">';
      html += "<h3>" + esc(serviceName(svc)) + "</h3>";
      html += '<p class="mine-when">' + esc(fmtDateFull(b.date)) + " · " + fmtRange(b.start, b.duration) + "</p>";
      html += '<p class="mine-details"><strong>' + esc(b.first + " " + b.last) + "</strong> · " +
        esc(t("sum_staff")) + ": " + esc(staffName(b.staffId)) + "<br>" +
        esc(t("s5_code")) + ": " + esc(b.code) + " · " + esc(t("sum_price")) + ": " + fmtPrice(b.price) + "</p>";
      html += '<div class="mine-actions">';
      html += '<button type="button" class="btn btn-outline" data-act="move">' + esc(t("btn_reschedule")) + "</button>";
      html += '<button type="button" class="btn btn-outline" data-act="cancel">' + esc(t("btn_cancel")) + "</button>";
      html += "</div></div>";
    });
    html += "</div>";
    box.innerHTML = html;
  }

  function cancelBookingFlow(b) {
    var apptMs = Slots.dateAt(b.date, b.start);
    var free = apptMs - now() > config.studio.cancellationFreeHours * 3600 * 1000;
    openDialog({
      title: t("cancel_title"),
      lines: [
        serviceName(serviceById(b.serviceId)) + " · " + fmtDateFull(b.date) + ", " + fmtRange(b.start, b.duration),
        free ? t("cancel_free") : t("cancel_fee")
      ],
      ok: t("cancel_ok"),
      cancel: t("dlg_cancel"),
      danger: true,
      onOk: function () {
        b.status = "cancelled";
        save();
        showToast(t("toast_cancelled"));
        if (draft.confirmedId === b.id) draft.confirmedId = null;
        if (rescheduleId === b.id) rescheduleId = null;
        renderMine();
        if (currentView === "studio") renderStudio();
      }
    });
  }

  function startReschedule(id) {
    var b = findBooking(id);
    if (!b || b.status !== "booked") return;
    rescheduleId = id;
    draft.serviceId = b.serviceId;
    draft.staffId = b.staffId;
    draft.date = b.date;
    draft.start = null;
    draft.confirmedId = null;
    draft.customer = {
      first: b.first, last: b.last, email: b.email, phone: b.phone,
      note: b.note, consent: true
    };
    formTouched = false;
    calCursor = b.date.slice(0, 7);
    setView("book");
    goStep(3);
  }

  function finishReschedule() {
    var b = findBooking(rescheduleId);
    if (!b || b.status !== "booked" || draft.date == null || draft.start == null) return;

    if (b.date === draft.date && b.start === draft.start) {
      showToast(t("toast_moved_same"));
      rescheduleId = null;
      setView("mine");
      return;
    }

    var free = Slots.staffFreeAt(draft.date, draft.start, b.duration, b.staffId, config, activeBookings()) &&
      Slots.leadTimeOk(draft.date, draft.start, now(), config);
    if (!free) {
      showToast(t("toast_slot_gone"));
      revalidateSlot();
      renderTimes();
      renderCalendar();
      return;
    }

    b.date = draft.date;
    b.start = draft.start;
    save();
    rescheduleId = null;
    showToast(t("toast_moved"));
    setView("mine");
  }

  function cancelReschedule() {
    rescheduleId = null;
    draft.serviceId = null;
    draft.staffId = "any";
    draft.date = null;
    draft.start = null;
    draft.confirmedId = null;
    setView("mine");
  }

  /* ---------- Ansicht 3: Studio ---------- */

  function renderStudio() {
    if (!studioDate) studioDate = Slots.todayOf(now());
    var stats = Slots.dayStats(studioDate, config, activeBookings(), now());
    $("#studio-date").textContent = fmtDateFull(studioDate);

    var counts = $("#studio-counts");
    var wrap = $("#studio-grid-wrap");

    if (!stats.open) {
      counts.textContent = "";
      wrap.innerHTML = '<div class="studio-closed"><strong>' + esc(t("studio_closed")) + "</strong>" +
        fmtDateFull(studioDate) + "</div>";
      return;
    }

    counts.innerHTML =
      '<span class="count-chip"><span class="dot" aria-hidden="true"></span>' +
      esc(t("studio_counts_appts", { n: String(stats.appointments) })) + "</span>" +
      '<span class="count-chip count-chip--free"><span class="dot" aria-hidden="true"></span>' +
      esc(t("studio_counts_free", { h: fmtHours(stats.freeHours) })) + "</span>";

    var hours = Slots.getOpening(studioDate, config);
    var rowH = 30; /* px pro 30 Minuten */
    var rows = (hours.close - hours.open) / config.demo.slotGrid;
    var gridH = rows * rowH;

    var today = Slots.todayOf(now());
    var nowMin = new Date(now()).getHours() * 60 + new Date(now()).getMinutes();
    var showNow = studioDate === today && nowMin >= hours.open && nowMin <= hours.close;

    var html = '<div class="studio-scroll"><div class="studio-grid">';

    /* Zeitachse */
    html += '<div class="studio-axis"><div class="staff-col-head axis-head" aria-hidden="true"></div><div class="col-body" style="height:' + gridH + 'px">';
    for (var m = hours.open; m <= hours.close; m += 60) {
      html += '<span class="axis-label" style="top:' + ((m - hours.open) / 30 * rowH) + 'px">' + fmtTime(m) + "</span>";
    }
    html += "</div></div>";

    /* Spalten je Stylistin */
    config.staff.forEach(function (st) {
      html += '<div class="staff-col"><div class="staff-col-head">' + esc(st.name);
      if (st.owner) html += ' <span class="staff-tag">' + esc(t("staff_owner")) + "</span>";
      html += '</div><div class="col-body" style="height:' + gridH + 'px">';

      /* Gitterlinien */
      for (var i = 1; i < rows; i++) {
        html += '<span class="grid-line' + (i % 2 === 0 ? " grid-line--hour" : "") +
          '" style="top:' + (i * rowH) + 'px"></span>';
      }
      if (showNow) {
        html += '<span class="now-line" style="top:' + ((nowMin - hours.open) / 30 * rowH) + 'px"></span>';
      }

      Slots.dayBookings(studioDate, st.id, config, activeBookings()).forEach(function (bk) {
        var top = (bk.start - hours.open) / 30 * rowH;
        var height = Math.max(bk.duration / 30 * rowH - 4, 24);
        if (bk.demo) {
          html += '<div class="block block--demo' + (bk.duration <= 30 ? " block--short" : "") + '" style="top:' + top + "px;height:" + height + 'px">' +
            '<span class="block-title">' + esc(t("studio_demo_label")) + "</span>" +
            '<span class="block-sub">' + fmtRange(bk.start, bk.duration) + "</span></div>";
        } else {
          var bb = bk.ref;
          var svc = serviceById(bb.serviceId);
          html += '<button type="button" class="block block--local" data-booking="' + esc(bb.id) +
            '" style="top:' + top + "px;height:" + height + 'px">' +
            '<span class="block-title">' + esc(bb.first + " " + bb.last) + "</span>" +
            '<span class="block-sub">' + esc(svc ? svc.short : bb.serviceId) + " · " + fmtRange(bk.start, bk.duration) + "</span></button>";
        }
      });

      html += "</div></div>";
    });

    html += "</div></div>";
    wrap.innerHTML = html;
  }

  function studioBlockDialog(b) {
    var svc = serviceById(b.serviceId);
    var lines = [
      serviceName(svc) + " · " + fmtRange(b.start, b.duration),
      b.first + " " + b.last + (b.email ? " · " + b.email : "") + (b.phone ? " · " + b.phone : ""),
      t("s5_code") + ": " + b.code + " · " + t("sum_price") + ": " + fmtPrice(b.price)
    ];
    openDialog({
      title: t("studio_cancel_title"),
      lines: lines,
      ok: t("btn_cancel"),
      cancel: t("dlg_close"),
      danger: true,
      onOk: function () {
        b.status = "cancelled";
        save();
        showToast(t("toast_cancelled"));
        renderStudio();
        if (draft.confirmedId === b.id) draft.confirmedId = null;
      }
    });
  }

  /* ---------- Beispiel-Buchungen (?seed=1) ---------- */

  function makeSampleBooking(dateStr, start, serviceId, staffId, first, last, email) {
    var svc = serviceById(serviceId);
    return {
      id: "s" + now().toString(36) + Math.random().toString(36).slice(2, 7) + serviceId,
      code: makeCode(),
      serviceId: serviceId,
      staffId: staffId,
      date: dateStr,
      start: start,
      duration: svc.duration,
      price: svc.price,
      first: first,
      last: last,
      email: email,
      phone: "",
      note: "",
      consent: true,
      status: "booked",
      createdAt: now()
    };
  }

  function createSampleBookings() {
    if (activeBookings().length > 0) return;
    var days = Slots.horizon(now(), config);

    for (var i = 0; i < days.length; i++) {
      var day = days[i];
      var startA = Slots.freeStarts(day, "lashlift", "any", config, [], now());
      if (!startA.length) continue;
      var staffA = Slots.assignStaff(day, startA[0], "lashlift", config, [], now());
      if (!staffA) continue;
      var a = makeSampleBooking(day, startA[0], "lashlift", staffA, "Erika", "Mustermann", "erika@example.com");

      var startsB = Slots.freeStarts(day, "manikure", "any", config, [a], now());
      if (!startsB.length) continue;
      var pickB = startsB[Math.min(2, startsB.length - 1)];
      var staffB = Slots.assignStaff(day, pickB, "manikure", config, [a], now());
      if (!staffB) continue;
      var b = makeSampleBooking(day, pickB, "manikure", staffB, "Lena", "Beispiel", "lena@example.com");

      state.bookings.push(a, b);
      save();
      return;
    }
  }

  /* ---------- Deep-Links ---------- */

  function readParams() {
    var out = {};
    try {
      new URLSearchParams(window.location.search).forEach(function (v, k) { out[k] = v; });
    } catch (e) { /* keine Parameter */ }
    return out;
  }

  function applyDeepLink(p) {
    if (p.service && serviceById(p.service)) {
      draft.serviceId = p.service;
    }
    if (p.staff && (p.staff === "any" || Slots.eligibleStaff(draft.serviceId, config).indexOf(p.staff) !== -1)) {
      draft.staffId = p.staff;
    }
    if (p.day && draft.serviceId) {
      if (p.day === "next") {
        draft.date = Slots.nextFreeDate(draft.serviceId, draft.staffId, config, activeBookings(), now());
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(p.day)) {
        draft.date = p.day;
      }
    }
    if (p.time && draft.date) {
      var starts = Slots.freeStarts(draft.date, draft.serviceId, draft.staffId, config, activeBookings(), now());
      if (p.time === "first") {
        if (starts.length) draft.start = starts[0];
      } else if (/^\d{1,2}:\d{2}$/.test(p.time)) {
        var min = Slots.toMin(p.time);
        if (starts.indexOf(min) !== -1) draft.start = min;
      }
      if (draft.start == null && starts.length) draft.start = starts[0];
    }
    if (p.fill) {
      draft.customer = {
        first: "Erika", last: "Mustermann", email: "erika@example.com",
        phone: "", note: "", consent: true
      };
      formTouched = true;
    }

    if (p.view === "studio") {
      studioDate = p.day === "next" ? studioFirstDay() : Slots.todayOf(now());
    }

    var view = p.view || "book";
    setView(view, { noScroll: true });

    if (view === "book") {
      var step = p.step ? parseInt(p.step, 10) : 1;
      goStep(step, { silent: true });
    }
  }

  /* Erster Tag im Horizont, an dem beide Beispiel-Leistungen Zeit haben
     (dorthin setzt auch das Studio den Deep-Link day=next). */
  function studioFirstDay() {
    var days = Slots.horizon(now(), config);
    for (var i = 0; i < days.length; i++) {
      var a = Slots.dayHasFreeSlots(days[i], "lashlift", "any", config, activeBookings(), now());
      var b = Slots.dayHasFreeSlots(days[i], "manikure", "any", config, activeBookings(), now());
      if (a && b) return days[i];
    }
    return days[0];
  }

  /* ---------- Ereignisse ---------- */

  function bindEvents() {
    /* Sprache */
    $all(".lang-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setLang(btn.getAttribute("data-lang"));
      });
    });

    /* Ansichten */
    $all(".view-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        setView(tab.getAttribute("data-view"));
      });
    });

    /* Stepper */
    $all(".stepper button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        goStep(+btn.getAttribute("data-goto"));
      });
    });

    /* Schritt 1: Leistungen */
    $("#service-list").addEventListener("click", function (ev) {
      var card = ev.target.closest(".service-card");
      if (!card) return;
      selectService(card.getAttribute("data-service"));
      renderServices();
      renderSummary();
      updateNextButton();
    });

    /* Schritt 2: Stylistinnen */
    $("#staff-list").addEventListener("click", function (ev) {
      var card = ev.target.closest(".staff-card");
      if (!card) return;
      selectStaff(card.getAttribute("data-staff"));
      renderStaff();
      renderSummary();
      updateNextButton();
    });

    /* Schritt 3: Kalender */
    $("#cal-prev").addEventListener("click", function () {
      calCursor = Slots.addDays(calCursor + "-01", -1).slice(0, 7);
      renderCalendar();
    });
    $("#cal-next").addEventListener("click", function () {
      calCursor = Slots.addDays(calCursor + "-01", 32).slice(0, 7);
      renderCalendar();
    });
    $("#calendar").addEventListener("click", function (ev) {
      var day = ev.target.closest(".cal-day");
      if (!day || day.disabled) return;
      selectDay(day.getAttribute("data-date"));
    });
    $("#times-groups").addEventListener("click", function (ev) {
      var chip = ev.target.closest(".time-chip");
      if (!chip) return;
      selectStart(+chip.getAttribute("data-start"));
    });

    /* Verschieben abbrechen */
    $("#reschedule-cancel").addEventListener("click", cancelReschedule);

    /* Schritt 4: Formular */
    $("#customer-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      goNext();
    });
    $all("#customer-form input, #customer-form textarea").forEach(function (el) {
      el.addEventListener("input", function () {
        readForm();
        if (formTouched) showFormErrors(customerValid().errors);
        updateNextButton();
      });
    });

    /* Weiter / Zurück */
    $("#btn-next").addEventListener("click", goNext);
    $("#bar-next").addEventListener("click", goNext);
    $("#btn-back").addEventListener("click", goBack);
    $("#bar-back").addEventListener("click", goBack);

    /* Mein Termin */
    $("#mine-list").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-act]");
      if (!btn) return;
      var card = ev.target.closest(".mine-card");
      if (!card) return;
      var id = card.getAttribute("data-id");
      if (btn.getAttribute("data-act") === "cancel") {
        cancelBookingFlow(findBooking(id));
      } else {
        startReschedule(id);
      }
    });

    /* Studio-Ansicht */
    $("#studio-prev").addEventListener("click", function () {
      studioDate = Slots.addDays(studioDate, -1);
      renderStudio();
    });
    $("#studio-next").addEventListener("click", function () {
      studioDate = Slots.addDays(studioDate, 1);
      renderStudio();
    });
    $("#studio-today").addEventListener("click", function () {
      studioDate = Slots.todayOf(now());
      renderStudio();
    });
    $("#studio-grid-wrap").addEventListener("click", function (ev) {
      var block = ev.target.closest(".block--local");
      if (!block) return;
      var b = findBooking(block.getAttribute("data-booking"));
      if (b) studioBlockDialog(b);
    });

    /* Dialog */
    $("#dialog-cancel").addEventListener("click", closeDialog);
    $("#dialog-backdrop").addEventListener("click", function (ev) {
      if (ev.target === $("#dialog-backdrop")) closeDialog();
    });
    $("#dialog-ok").addEventListener("click", function () {
      var fn = dialogOnOk;
      closeDialog();
      if (fn) fn();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !$("#dialog-backdrop").hidden) {
        closeDialog();
      }
    });

    /* Demo zurücksetzen */
    $("#btn-reset").addEventListener("click", function () {
      openDialog({
        title: t("reset_title"),
        lines: [t("reset_text")],
        ok: t("reset_ok"),
        cancel: t("dlg_cancel"),
        danger: true,
        onOk: function () {
          try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* ignorieren */ }
          state.bookings = [];
          draft.serviceId = null;
          draft.staffId = "any";
          draft.date = null;
          draft.start = null;
          draft.confirmedId = null;
          draft.customer = { first: "", last: "", email: "", phone: "", note: "", consent: false };
          rescheduleId = null;
          formTouched = false;
          studioDate = Slots.todayOf(now());
          showToast(t("toast_reset"));
          setView("book");
          goStep(1, { silent: true });
        }
      });
    });
  }

  /* ---------- Start ---------- */

  function init() {
    var p = readParams();

    load();
    if (p.lang && dict[p.lang]) {
      state.lang = p.lang; /* URL-Parameter schlägt gespeicherte Sprache */
      save();
    }
    applyI18nStatics();

    if (p.seed && activeBookings().length === 0) {
      createSampleBookings();
    }

    bindEvents();
    applyDeepLink(p);
    announceStep();
  }

  init();
}());
