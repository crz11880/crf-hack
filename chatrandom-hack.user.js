// ==UserScript==
// @name         Chatrandom Hack
// @namespace    christian/chatrandom
// @version      1.4
// @description  Auto-Weiter, Widen, Filter, Statistik, Herz, Shortcuts N/H/B, Button-Dock.
// @match        https://*.chatrandom.com/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/crz11880/crf-hack/main/chatrandom-hack.user.js
// @downloadURL  https://raw.githubusercontent.com/crz11880/crf-hack/main/chatrandom-hack.user.js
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
    // Match-Statistik: liest die Partner-Kopfzeile ("Land - Region")
    // und führt Buch über Matches, Länder und Chatdauern (localStorage):
    stats: true,
    statsPanel: true,              // kleines Eck-Panel mit den Zahlen
    // Steuer wer dich matched:
    autoHerz: true,                // Herz bei jedem neuen Partner klicken (likes)
    haltBeiChatSekunden: 60,       // Partner schreibt -> Auto-Skip einfrieren
    // Schwebende Button-Leiste (unten rechts) statt nur Tastatur:
    dock: true,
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
    if (/^Weiter/.test(what)) { stats.skips++; saveStats(); }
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

    // Herz bei jedem neuen Partner: Likesinfluence auf den Algorithmus
    if (CONFIG.autoHerz && currentPartner && !hearted.has(currentPartner.key)) {
      const h = findHeart();
      if (h) {
        clickEl(h, "Herz");
        hearted.add(currentPartner.key);
        stats.hearts = (stats.hearts || 0) + 1;
        saveStats();
      }
    }

    if (!CONFIG.autoWeiterSekunden) return;
    const waited = (Date.now() - stuckSince) / 1000;
    // Partner schreibt fröhlich -> nichts automatisch wegschalten:
    const chatFresh = CONFIG.haltBeiChatSekunden &&
      (Date.now() - lastMsg) < CONFIG.haltBeiChatSekunden * 1000;

    // 1b) Widen-Mode: zu lange ohne Treffer -> Land kurz öffnen
    if (CONFIG.widenNachSekunden) {
      if (widenActive) {
        if (Date.now() > widenUntil) endWiden();
      } else if (searching && !chatFresh && waited > CONFIG.widenNachSekunden) {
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
        // Popup schließen, notfalls zweiter Versuch + Escape
        setTimeout(() => {
          if (!closePopup()) setTimeout(() => closePopup(), 400);
        }, 400);
      }
    }, 600);
  }

  function closePopup() {
    const pop = [...document.querySelectorAll("div")].find(d =>
      /Geschlechterfilter|Länderfilter/.test(d.innerText || "") && d.offsetParent);
    if (!pop) return true;
    const x = [...pop.querySelectorAll("*")].find(e =>
      /^[×✕✖x]$/i.test((e.innerText || "").trim()) ||
      /close|schlie/i.test((e.className || "").toString()));
    if (x) { clickEl(x, "Popup zu"); return true; }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return false;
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
        setTimeout(closePopup, 400);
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

  // ---------- Match-Statistik ----------
  const STATS_KEY = "crf-stats";
  let stats = { matches: 0, byCountry: {}, totalSec: 0, skips: 0 };
  let currentPartner = null; // {key, country, region, since}
  try { stats = Object.assign(stats, JSON.parse(localStorage.getItem(STATS_KEY) || "{}")); } catch (e) {}

  function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}
  }

  function readPartnerLine() {
    // Kopfzeile im verbundenen Chat, z.B. "Vereinigte Staaten - Hawaii"
    const re = /^([A-ZÄÖÜ][\wäöüÄÖÜß' .-]{2,40}) - ([A-ZÄÖÜ][\wäöüÄÖÜß' .-]{2,40})$/;
    for (const el of document.querySelectorAll("div,span,p")) {
      if (el.children.length > 6) continue;
      const t = (el.innerText || "").trim();
      const m = t && re.exec(t);
      if (m) return m;
    }
    return null;
  }

  function tickStats() {
    if (!CONFIG.stats) return;
    const m = readPartnerLine();
    const key = m ? m[1] + " - " + m[2] : null;
    if (key && (!currentPartner || currentPartner.key !== key)) {
      if (currentPartner) stats.totalSec += (Date.now() - currentPartner.since) / 1000;
      currentPartner = { key, country: m[1], region: m[2], since: Date.now() };
      stats.matches++;
      stats.byCountry[m[1]] = (stats.byCountry[m[1]] || 0) + 1;
      saveStats();
      log("Match:", key, "(#" + stats.matches + ")");
    } else if (!key && currentPartner) {
      stats.totalSec += (Date.now() - currentPartner.since) / 1000;
      currentPartner = null;
      saveStats();
    }
    renderStats();
  }

  function renderStats() {
    if (!CONFIG.statsPanel) return;
    let d = document.getElementById("crf-stats");
    if (!d) {
      d = document.createElement("div");
      d.id = "crf-stats";
      d.style.cssText = "position:fixed;bottom:10px;left:10px;z-index:99998;background:rgba(10,25,35,.85);" +
        "color:#cfeef7;font:12px/1.5 system-ui;padding:8px 10px;border-radius:8px;cursor:pointer;" +
        "border:1px solid rgba(0,167,221,.4)";
      d.title = "Klick = Statistik zurücksetzen";
      d.onclick = () => {
        stats = { matches: 0, byCountry: {}, totalSec: 0, skips: 0 };
        currentPartner = null;
        saveStats();
        renderStats();
      };
      document.body.appendChild(d);
    }
    const top = Object.entries(stats.byCountry).sort((a, b) => b[1] - a[1])
      .slice(0, 3).map(([c, n]) => c + " ×" + n).join(", ") || "–";
    const avg = stats.matches ? Math.round(stats.totalSec / stats.matches) : 0;
    d.textContent = "📊 Matches " + stats.matches +
      (currentPartner ? " · live" : "") +
      " · Wechsels " + stats.skips +
      " · Ø " + avg + "s · Top: " + top;
  }

  setInterval(tickStats, 2000);

  // ---------- Steuer wer matched: Herz + Chat-Beobachtung ----------
  let lastMsg = 0;
  const hearted = new Set();

  function findHeart() {
    const el = document.querySelector(
      '[class*=heart],[class*=like],[class*=love],[class*=herz],[aria-label*=ike]');
    if (el) return el.closest("button,[role=button]") || el;
    return null;
  }

  // Partner-Nachrichten mitzählen (rechte Chat-Spalte, echte Textknoten):
  const mo = new MutationObserver(muts => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 3 || n.data.trim().length < 2) continue;
        const p = n.parentElement;
        if (!p || p.closest("#crf-toast,#crf-stats")) continue;
        const r = p.getBoundingClientRect();
        if (r.left > innerWidth * 0.45 && r.top > 80) {
          lastMsg = Date.now();
          if (currentPartner) currentPartner.msgs = (currentPartner.msgs || 0) + 1;
        }
      }
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  // ---------- Schwebende Button-Leiste ----------
  function buildDock() {
    if (!CONFIG.dock) return;
    let d = document.getElementById("crf-dock");
    if (d) return;
    d = document.createElement("div");
    d.id = "crf-dock";
    d.style.cssText = "position:fixed;right:12px;bottom:76px;z-index:99997;display:flex;gap:6px;";
    const mk = (label, title, fn) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.title = title;
      b.style.cssText = "width:40px;height:40px;border-radius:10px;" +
        "border:1px solid rgba(0,167,221,.5);background:#0b2733;color:#cfeef7;" +
        "font:18px system-ui;cursor:pointer";
      b.onclick = fn;
      d.appendChild(b);
    };
    mk("⏭", "Weiter (Taste N)", () => clickEl(findByText("Weiter"), "Dock: Weiter"));
    mk("♥", "Herz (Taste H)", () => { const h = findHeart(); if (h) clickEl(h, "Dock: Herz"); });
    mk("🚫", "Partner blocken (Taste B)", () => {
      const b = findByText("Nutzer blockieren");
      if (b) clickEl(b, "Dock: Blocken"); else toast("ℹ️ Block-Button nicht gefunden");
    });
    mk("🌍", "Jetzt in alle Länder weiten", () => startWiden());
    mk("📊", "Statistik-Panel ein/aus", () => {
      CONFIG.statsPanel = !CONFIG.statsPanel;
      const p = document.getElementById("crf-stats");
      if (p) p.style.display = CONFIG.statsPanel ? "" : "none";
    });
    document.body.appendChild(d);
  }

  // ---------- Tastatur-Steuerung (wer dich matched) ----------
  addEventListener("keydown", e => {
    if (e.target && /^(input|textarea)$/i.test(e.target.tagName || "")) return;
    const k = (e.key || "").toLowerCase();
    if (k === "n") clickEl(findByText("Weiter"), "Shortcut: Weiter");
    else if (k === "h") { const h = findHeart(); if (h) clickEl(h, "Shortcut: Herz"); }
    else if (k === "b") {
      const b = findByText("Nutzer blockieren");
      if (b) clickEl(b, "Shortcut: Blocken");
      else toast("ℹ️ Kein Block-Button gefunden (Modal zu?)");
    }
  });

  // ---------- Start ----------
  const start = () => {
    applyGenderFilter(); applyCountryFilter(); hideAnnoyances(); renderStats(); buildDock();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  log("aktiv. CONFIG:", CONFIG);
})();
