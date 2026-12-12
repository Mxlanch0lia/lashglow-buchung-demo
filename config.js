/* ============================================================
   Lash & Glow – Buchungs-Demo · Konfiguration
   Diese Datei ist die EINZIGE, die eine Inhaberin bearbeiten
   muss: Leistungen, Preise, Öffnungszeiten, Stylistinnen.
   ============================================================ */

var LG_CONFIG = {

  /* ---------- Studio-Fakten ---------- */

  studio: {
    name: "Lash & Glow",
    owner: "Daria Wolf",
    street: "Osterstraße 00",
    city: "20259 Hamburg",
    phone: "+49 40 000000",

    /* Öffnungszeiten: 0 = Sonntag … 6 = Samstag, null = geschlossen. */
    hours: {
      0: null, // So
      1: null, // Mo
      2: { open: "10:00", close: "19:00" }, // Di
      3: { open: "10:00", close: "19:00" }, // Mi
      4: { open: "10:00", close: "19:00" }, // Do
      5: { open: "10:00", close: "19:00" }, // Fr
      6: { open: "10:00", close: "16:00" }  // Sa
    },

    /* Storno: kostenlos bis 24 Stunden vorher, später 50 % des Preises. */
    cancellationFreeHours: 24,
    cancellationFeePercent: 50,

    /* Zahlung vor Ort – keine Online-Zahlung. */
    payment: ["bar", "ec", "applepay"],

    /* Vorbereitung (nur Wimpern-Leistungen): ohne Augen-Make-up,
       ohne Kontaktlinsen. (Fakt, wird pro Leistung über lash:true zugeordnet.) */
    lashPreparation: "lash_prep"
  },

  /* Leistungen: id · Name · Dauer (Min.) · Preis (€) · lash = Wimpern-Vorbereitung nötig. */
  services: [
    { id: "classic",     name: "Wimpernverlängerung Classic (Neuset)",  short: "Wimpern Classic", duration: 90,  price: 79, lash: true },
    { id: "volumen",     name: "Wimpernverlängerung Volumen (Neuset)",  short: "Wimpern Volumen", duration: 120, price: 99, lash: true },
    { id: "auffuellen",  name: "Auffüllen bis 3 Wochen",                short: "Auffüllen",       duration: 60,  price: 49, lash: true },
    { id: "lashlift",    name: "Lash Lifting inkl. Färben",             short: "Lash Lifting",    duration: 60,  price: 59, lash: true },
    { id: "browlift",    name: "Brow Lifting inkl. Färben & Zupfen",    short: "Brow Lifting",    duration: 45,  price: 45, lash: false },
    { id: "manikure",    name: "Maniküre mit Shellac",                  short: "Maniküre",        duration: 60,  price: 39, lash: false }
  ],

  /* Stylistinnen (Vorname genügt für die Ansicht, Inhaberin ist Daria). */
  staff: [
    { id: "daria", name: "Daria", owner: true },
    { id: "mila",  name: "Mila" },
    { id: "sofia", name: "Sofia" }
  ],

  /* Wer bietet welche Leistung an (IDs aus services). */
  staffServices: {
    daria: ["classic", "volumen", "auffuellen", "lashlift", "browlift", "manikure"],
    mila:  ["classic", "volumen", "auffuellen", "lashlift"],
    sofia: ["browlift", "manikure"]
  },

  /* ---------- Demo-Annahmen ----------
     Keine Fakten des Studios – reine Demo-Einstellungen.
     (Mila und Sofia sind zwei erfundene Vornamen; die Zuordnung
     der Leistungen ist Demo-Daten.) */
  demo: {
    /* Raster der Startzeiten in Minuten */
    slotGrid: 30,
    /* Buchungshorizont: so viele Tage ab heute sind buchbar */
    horizonDays: 28,
    /* Vorlauf: frühestens ab jetzt + 2 Stunden buchen */
    leadTimeMinutes: 120,
    /* Keine Pufferzeit zwischen zwei Terminen */
    bufferMinutes: 0,
    /* Deterministische Beispiel-Belegung pro Stylistin und Tag
       (ca. 35–50 % des Tages gefüllt, immer identisch bei Reload) */
    demoOccupancy: true
  }
};

/* Für Node (Tests) exportieren; im Browser bleibt LG_CONFIG global. */
if (typeof module === "object" && module.exports) {
  module.exports = LG_CONFIG;
}
