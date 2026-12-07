// ==UserScript==
// @name         Chatrandom Hack
// @namespace    christian/chatrandom
// @version      1.0
// @description  Schaltet bei "Kein Video verfügbar" selbst weiter, klickt den Zufalls-Partner-Link wenn die Filtersuche zu lange dauert, und wendet die Filter automatisch an.
// @match        https://*.chatrandom.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  // ---------- Einstellungen ----------
  const CONFIG = {
    // Auto-Weiterschalten, wenn der Partner keine Kamera hat / sucht:
    autoWeiterSekunden: 20,        // 0 = aus
    // Wenn die Filtersuche ("... läuft ...") LAUFEND bleibt, dann
    // auf "Zufalls-Chatpartnerin" klicken (ignoriert Land, ist aber schnell):
    zufallsPartnerNachSekunden: 45, // 0 = aus
    // Filter beim Laden automatisch setzen (leer "" = nicht anfassen):
    geschlecht: "Nur Weiblich",    // "Jeder" | "Nur Weiblich" | "Nur Männlich" | "Nur Paare" | ""
    land: "Deutschland",           // z.B. "Deutschland", "Vereinigte Staaten" | "" = egal
    // Widen-Mode: wenn die Filtersuche ohne Treffer hängen bleibt,
    // das Land zeitweise auf "Alle" öffnen und danach zurück:
    widenNachSekunden: 60,         // 0 = aus
    widenDauerSekunden: 300,       // wie lange "Alle Länder" offen bleibt
    widenToastr: true,             // kleine Meldung oben einblenden
    hideNerviges: true,            // Cookie-/Werbe-Banner wegkultern
    log: true,                     // Konsolen-Logs für Fehlersuche
  };
  // -----------------------------------

  const log = (...a) => CONFIG.log && console.log("[Chatrandom-Hack]", ...a);
  const bodyText = () => document.body ? document.body.innerText : "";

  // Finde ein klickbares Element, dessen Text STARTET mit `text`
  function findByText(text, exact = false) {
    const all = [...document.querySelectorAll("a,button,li,span,div,p,label,i")];
    const cand = all.filter(el => {
      const t = (el.innerText || "").trim();
      if (!t) return false;
      const hit = exact ? t === text : t.startsWith(text);
      if (!hit) return false;
      // kleinstes Element nehmen (kein Elternelement mit gleichem Text)
      return ![...el.children].some(c => (c.innerText || "").trim().startsWith(text));
    });
    if (!cand.length) return null;
    return cand[cand.length - 1]; // letztes = tiefstes/i.d.R. das eigentliche Element
  }

  function clickEl(el, what) {
    if (!el) return false;
    const target = el.closest("a,button,li,[role=button],[onclick]") || el;
    target.click();
    log("geklickt:", what);
    return true;
  }

  // ---------- Widen-Mode (mehr Matches bei enger Suche) ----------
  let widenActive = false;
  let widenUntil = 0;

  function toast(msg) {
    if (!CONFIG.widenToastr) return;
    let d = document.getElementById("crf-toast");
    if (!d) {
      d = document.createElement("div");
      d.id = "crf-toast";
      d.style.cssText = "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;" +
        "background:#00a7dd;color:#fff;padding:8px 16px;border-radius:8px;font:600 14px system-ui;" +
        "box-shadow:0 4px 14px rgba(0,0,0,.35);transition:opacity .4s";
      document.body.appendChild(d);
    }
    d.textContent = msg;
    d.style.opacity = "1";
    clearTimeout(d._t);
    d._t = setTimeout(() => { d.style.opacity = "0"; }, 4000);
  }

  function setCountry(name, what) {
    const globe = [...document.querySelectorAll("span,i,div,button,a")].find(el =>
      el.children.length === 0 && /globe|country|land|flag/i.test(el.className || ""));
    if (globe) globe.click();
    setTimeout(() => {
      const opt = findByText(name, true) || findByText(name);
      if (opt) clickEl(opt, what);
    }, 700);
  }

  function startWiden() {
    widenActive = true;
    widenUntil = Date.now() + CONFIG.widenDauerSekunden * 1000;
    setCountry("Alle", "Widen: Alle Länder");
    toast("🌍 Keine Treffer mit „" + CONFIG.land + "\" — suche 5 Min. in allen Ländern");
    log("WIDEN an bis", new Date(widenUntil).toLocaleTimeString());
  }

  function endWiden() {
    widenActive = false;
    toast("🇩🇪 Zurück im Filter: " + CONFIG.land);
    applyCountryFilter(1);
    log("WIDEN aus");
  }

  // ---------- Auto-Weiter bei "Kein Video verfügbar" ----------
  let stuckSince = Date.now();
  let lastText = "";

  setInterval(() => {
    const t = bodyText();
    // animierte Punkte ("läuft… ...") dürfen den Timer nicht zurücksetzen:
    const norm = t.replace(/[.…]+/g, "").replace(/\s+/g, " ");
    if (norm !== lastText) { lastText = norm; stuckSince = Date.now(); }

    const noVideo = /Kein Video verfügbar/i.test(t);
    const searching = /l\b|Suche nach/i.test(t) && /läuft/i.test(t);

    // 1) Partner ohne Video -> sofort weiter
    if (noVideo && clickEl(findByText("Weiter"), "Weiter (kein Video)")) {
      stuckSince = Date.now();
      return;
    }

    if (!CONFIG.autoWeiterSekunden) return;
    const waited = (Date.now() - stuckSince) / 1000;

    // 1b) Widen-Mode: zu lange ohne Treffer -> Land kurz öffnen
    if (CONFIG.widenNachSekunden) {
      if (widenActive) {
        if (Date.now() > widenUntil) endWiden();
      } else if (searching && waited > CONFIG.widenNachSekunden) {
        startWiden();
        return;
      }
    }

    // 2) Filtersuche klemmt -> Zufalls-Partner-Link
    if (CONFIG.zufallsPartnerNachSekunden &&
        searchedLongEnough(waited) &&
        clickEl(findByText("Zufalls-Chatpartnerin"), "Zufalls-Chatpartnerin")) {
      return;
    }

    // 3) Irgendwo festgesteckt -> Weiter
    if (searching && waited > CONFIG.autoWeiterSekunden) {
      clickEl(findByText("Weiter"), "Weiter (Suche hängt)");
    }
  }, 1500);

  function searchedLongEnough(sec) {
    return CONFIG.zufallsPartnerNachSekunden && sec > CONFIG.zufallsPartnerNachSekunden;
  }

  // ---------- Filter automatisch anwenden ----------
  function applyGenderFilter() {
    if (!CONFIG.geschlecht) return;
    // Popup öffnen: am Element mit "Chat-Filter" bzw. dem Geschlecht-Icon klicken
    const openers = [...document.querySelectorAll("*")].filter(el => {
      const c = (el.className && el.className.toString) ? el.className.toString() : "";
      return /filter|geschlecht|gender|female|woman/i.test(c) && el.offsetParent;
    });
    // Versuch 1: sichtbares Icon mit ♀-Symbol
    const fem = [...document.querySelectorAll("span,i,div,button,a")].find(el =>
      el.children.length === 0 && /♀|female|woman/i.test(el.innerText || el.className || ""));
    if (fem) { fem.click(); log("Filter-Popup via ♀-Icon geöffnet"); }
    else if (openers.length) { openers[0].click(); log("Filter-Popup via class geöffnet"); }

    setTimeout(() => {
      const opt = findByText(CONFIG.geschlecht, true) || findByText(CONFIG.geschlecht);
      if (opt && clickEl(opt, "Geschlecht: " + CONFIG.geschlecht)) {
        // Popup evtl. schließen
        setTimeout(() => clickEl(findByText("×") || findByText("Schließen"), "Popup zu"), 300);
      }
    }, 600);
  }

  function headerShowsLand() {
    // Der Filter-Balken ("Chat-Filter:") muss den Ländernamen zeigen
    const bar = [...document.querySelectorAll("*")].find(el =>
      el.children.length === 0 && /Chat-Filter/i.test(el.innerText || ""));
    const scope = bar ? (bar.parentElement.parentElement || bar.parentElement) : document;
    return (scope.innerText || "").includes(CONFIG.land);
  }

  function applyCountryFilter(attempt) {
    if (!CONFIG.land) return;
    attempt = attempt || 1;
    setTimeout(() => {
      // Länder-Dropdown öffnen (Flagge / Globus-Icon)
      const globe = [...document.querySelectorAll("span,i,div,button,a")].find(el =>
        el.children.length === 0 && /globe|country|land|flag/i.test(el.className || ""));
      if (globe) globe.click();
      setTimeout(() => {
        const opt = findByText(CONFIG.land, true) || findByText(CONFIG.land);
        if (opt) clickEl(opt, "Land: " + CONFIG.land);
        setTimeout(() => {
          if (!headerShowsLand()) {
            if (attempt < 3) { log("Land nicht übernommen, Versuch", attempt + 1); applyCountryFilter(attempt + 1); }
            else log("Land bleibt", "?");
          } else log("Land ok:", CONFIG.land);
        }, 800);
      }, 700);
    }, attempt === 1 ? 2000 : 800);
  }

  // ---------- Banner weg ----------
  function hideAnnoyances() {
    if (!CONFIG.hideNerviges) return;
    const s = document.createElement("style");
    s.textContent = `
      [class*=cookie], [id*=cookie], [class*=gdpr], [id*=gdpr],
      [class*=consent], [id*=consent], iframe[src*=doubleclick] { display:none !important; }
    `;
    document.head.appendChild(s);
  }

  // ---------- Start ----------
  const start = () => { applyGenderFilter(); applyCountryFilter(); hideAnnoyances(); };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  log("aktiv. CONFIG:", CONFIG);
})();
