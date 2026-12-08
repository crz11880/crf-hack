// ==UserScript==
// @name         Chatrandom Hack
// @namespace    christian/chatrandom
// @version      2.8
// @description  Auto-Weiter, Widen, Filter, Statistik, ÜSetsetzung, Recycling-Warner, VIP-Modus.
// @match        https://*.chatrandom.com/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/crz11880/crf-hack/main/chatrandom-hack.user.js
// @downloadURL  https://raw.githubusercontent.com/crz11880/crf-hack/main/chatrandom-hack.user.js
// ==/UserScript==

(() => {
  "use strict";

  // Doppel-Installationen (Drag&Drop + Sync-Import) überleben:
  // nur die erste Kopie darf laufen, sonst kämpfen sie um dieselben Popups:
  // (DOM-Marker statt window-Flag: TM-Kopien können getrennte Welten haben)
  if (location.hostname.startsWith("rest.")) return; // nur xhr-Relay, kein Chat-UI
  if (document.documentElement.dataset.crfLoaded) {
    console.log("[Chatrandom-Hack] Duplikat übersprungen");
    return;
  }
  document.documentElement.dataset.crfLoaded = "1";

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
    autoHerz: false,               // Herz automatisch? (Dock-♥ bleibt für manuell)
    haltBeiChatSekunden: 60,       // Partner schreibt -> Auto-Skip einfrieren
    // Schwebende Button-Leiste (unten rechts) statt nur Tastatur:
    dock: true,
    // Nach dem "Getrennt"-Zustand selbst wieder beitreten:
    autoStartBeiGetrennt: true,
    // Tab-Titel als Status-Heartbeat (wenn der Tab im Hintergrund läuft):
    titleHeartbeat: true,
    // Begrüßung automatisch mitschicken beim Verbinden ("" = aus):
    greeting: "",
    // Priorität 1: Partner-Messages automatisch ins Deutsche übersetzen:
    autoUebersetzen: true,
    // Priorität 2: warnen, wenn die Roulette dieselbe Region recycelt:
    recycleWarner: true,
    // 👑 Der Seite vorgaukeln, du wärst wichtig:
    // Likes automatisch verteilt, Begrüßung engagement-signalisierend,
    // Keep-Alive-Pings gegen Idle-Kick, VIP-Cookies gesetzt:
    vip: true,
    // Wochenend-Profil: Sa/So fließt der Welt-Pool dichter als der DE-Slice
    // -> am Wochenende sofort mit "Alle Länder" starten statt DE-zuerst-Warten:
    weekendLandAuto: true,
    // 🎯 Strikte-Land-Modus: bei aktivem Länderfilter ausländische Partner
    // nach kurzem Ansehen sofort wegswitchen (softes DE-first + Welt-Fallback
    // der Seite füllt sonst kontinuierlich mit Nicht-DE zu):
    strictLand: true,
    strictGraceSekunden: 4,          // Sekunden Ansehen, dann Weiter
  };
  // -----------------------------------

  const log = (...a) => CONFIG.log && console.log("[Chatrandom-Hack]", ...a);
  const bodyText = () => document.body ? document.body.innerText : "";

  // Dock-Toggle für strictLand überlebt Reloads:
  try {
    const v = localStorage.getItem("crf-strict");
    if (v !== null) CONFIG.strictLand = v === "1";
  } catch (e) {}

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

  // Länder-Picker: echtes UI-Element ".cntr_wrap" (der Globus-Jäger von
  // damals traf nur das dekorative Icon — daher landete niewas im Filter):
  function countryOptionEls() {
    const body = document.querySelector(".cntr_wrap .select-body") ||
      document.querySelector(".cntr_wrap");
    return body ? [...body.querySelectorAll("li,a,div,option,label")] : [];
  }

  const LAND_CODE = {
    "deutschland": "de", "vereinigte staaten": "us", "großbritannien": "gb",
    "frankreich": "fr", "österreich": "at", "schweiz": "ch", "ukraine": "ua",
    "mexiko": "mx", "kanada": "ca", "jamaika": "jm", "polen": "pl",
    "niederlande": "nl", "italien": "it", "spanien": "es", "türkei": "tr",
    "russland": "ru", "brasilien": "br", "indien": "in", "schweden": "se",
  };

  // Sa/So = Welt-Pool; Mi/Do & Co. = DE-Slice. Profil umschalten statt raten:
  function isWeekend() { const d = new Date().getDay(); return d === 0 || d === 6; }
  function effLand() {
    return (CONFIG.weekendLandAuto && isWeekend()) ? "" : CONFIG.land;
  }

  // 🎯 Strenge: Partner aus einem anderen Land als dem Ziel-Land:
  function partnerIsForeign() {
    const land = effLand();
    return !!(CONFIG.strictLand && land && currentPartner &&
      currentPartner.country && currentPartner.country !== land);
  }

  function landCode(name) {
    if (!name || /^(alle|all)$/i.test(name)) return "ALL";
    const c = LAND_CODE[String(name).toLowerCase()];
    return (c || String(name).toLowerCase().slice(0, 2)).toUpperCase();
  }

  function storedCountry() {
    try { return (localStorage.getItem("selCountry") || "").toUpperCase(); } catch (e) { return ""; }
  }

  function setCountry(name, what) {
    // Nur öffnen, wenn das Popup zu ist — sonst klickt der Toggle es wieder zu:
    const visibleOption = () => countryOptionEls().find(e =>
      (e.innerText || "").trim().toLowerCase() === name.toLowerCase() && e.offsetParent);
    if (!visibleOption()) {
      const w = document.querySelector("#cntr_sel") || document.querySelector(".cntr_wrap");
      if (w) w.click();
    }
    setTimeout(() => {
      let el = countryOptionEls().find(e =>
        (e.innerText || "").trim().toLowerCase() === name.toLowerCase() && e.offsetParent);
      if (!el) {
        const inp = (document.querySelector(".cntr_wrap .select-body") || {}).querySelector
          ? document.querySelector(".cntr_wrap .select-body input") : null;
        if (inp) {
          inp.value = name;
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        }
        el = countryOptionEls().find(e =>
          (e.innerText || "").trim().toLowerCase() === name.toLowerCase() && e.offsetParent);
      }
      if (el) clickEl(el, what || "Land: " + name);
      else log("Länder-Option nicht gefunden:", name);
      // Die Wahrheit der Seite lebt in localStorage.selCountry — mitziehen:
      try { localStorage.setItem("selCountry", landCode(name)); } catch (e) {}
    }, 600);
  }

  function startWiden() {
    if (!effLand()) return; // schon Welt-Pool (Wochenende) — nichts zu weiten
    widenActive = true;
    widenUntil = Date.now() + CONFIG.widenDauerSekunden * 1000;
    setCountry("Alle", "Widen: Alle Länder");
    toast("🌍 Keine Treffer mit „" + effLand() + "\" — suche 5 Min. in allen Ländern");
    log("WIDEN an bis", new Date(widenUntil).toLocaleTimeString());
  }

  function endWiden() {
    widenActive = false;
    toast("🇩🇪 Zurück im Filter: " + (effLand() || "Welt-Pool"));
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
    // (VIP-Modus liket automatisch — die Seite soll mich wichtig finden):
    if ((CONFIG.autoHerz || CONFIG.vip) && currentPartner && !hearted.has(currentPartner.key) &&
        !partnerIsForeign()) {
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

    // 1a) 🎯 Strenge Länder-Disziplin: ausländischer Partner -> nach kurzem
    //     Ansehen sofort weiter, damit die Roulette schneller Deutsche ausspuckt:
    if (partnerIsForeign() && !widenActive) {
      const foreignSince = (Date.now() - currentPartner.since) / 1000;
      if (foreignSince > CONFIG.strictGraceSekunden && !chatFresh) {
        clickEl(findByText("Weiter"), "Weiter (🎯 nicht " + effLand() + ")");
        stats.strictSkips = (stats.strictSkips || 0) + 1; saveStats();
      }
    }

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

    // 4) "Getrennt"-Zustand -> selbst wieder beitreten
    if (CONFIG.autoStartBeiGetrennt && /Getrennt\./.test(t)) {
      const sbtn = [...document.querySelectorAll("button,a,div,span")].find(e =>
        (e.innerText || "").trim() === "Start" && e.offsetParent);
      if (sbtn) clickEl(sbtn, "Getrennt: Start");
    }

    // 5) Begrüßung automatisch mitschicken (einmal pro Partner).
    //    VIP-Modus: ohne eigene greeting fällt "Hi 🙂" als Engagement-Signal draus:
    const greeting = CONFIG.greeting || (CONFIG.vip ? "Hi 🙂" : "");
    if (greeting && currentPartner && !greeted.has(currentPartner.key) &&
        !partnerIsForeign()) {
      const ta = document.querySelector("textarea, input[type=text]");
      if (ta) {
        ta.value = greeting;
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        const sb = findByText("Senden");
        if (sb) { clickEl(sb, "Begrüßung"); greeted.add(currentPartner.key); }
      }
    }

    // 6) Titel-Heartbeat: Match-Status auch bei minimiertem Tab
    if (CONFIG.titleHeartbeat) {
      if (!window.__crfTitle0) window.__crfTitle0 = document.title.replace(/^💬 .* · CRF$/, "").trim();
      const want = currentPartner ? "💬 " + currentPartner.country + " · CRF" : window.__crfTitle0;
      if (document.title !== want) document.title = want;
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

  function headerShowsLand(land) {
    land = land || effLand();
    // Wahrheitsquelle der Seite: localStorage.selCountry ("DE", "ALL", …):
    const cur = storedCountry();
    if (cur) return cur === landCode(land);
    // Fallback: Flaggen-Icon (#cntr_pref, class "flag-xx"):
    const pref = document.getElementById("cntr_pref");
    if (!pref) return false;
    const m = /flag-([a-z]{2})/i.exec(pref.className || "");
    return !!m && m[1].toUpperCase() === landCode(land);
  }

  function applyCountryFilter(attempt) {
    const land = effLand();
    if (!land) {
      // Wochenende/Welt: kein Filter nötig, aber ALL setzen falls noch DE drin klebt:
      if (storedCountry() && storedCountry() !== "ALL") setCountry("Alle Länder", "Wochenende: Welt-Pool");
      else log("Welt-Pool aktiv (kein Länderfilter)");
      return;
    }
    if (headerShowsLand(land)) {
      log("Land schon gesetzt:", land);
      return;
    }
    attempt = attempt || 1;
    setCountry(land, "Land: " + land);
    setTimeout(() => {
      if (!headerShowsLand(land)) {
        if (attempt < 3) { log("Land nicht übernommen, Versuch", attempt + 1); applyCountryFilter(attempt + 1); }
        else log("Land bleibt", "?");
      } else {
        log("Land ok:", land);
        setTimeout(closePopup, 400);
      }
    }, 1500);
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
  let stats = { matches: 0, byCountry: {}, byRegion: {}, totalSec: 0, skips: 0 };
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
      const prev = currentPartner;
      currentPartner = { key, country: m[1], region: m[2], since: Date.now() };
      // Priorität 2: Recycling-Warner bei gleicher Region:
      if (CONFIG.recycleWarner && prev &&
          prev.country === m[1] && prev.region === m[2]) {
        toast("♻️ " + m[1] + " · " + m[2] + " kam schon — die Roulette dreht im Kreis");
      }
      stats.matches++;
      stats.byCountry[m[1]] = (stats.byCountry[m[1]] || 0) + 1;
      // Trennung: Treffer aus dem echten Filter vs. aus dem Widen-Pool:
      if (widenActive) stats.widenHits = (stats.widenHits || 0) + 1;
      else stats.filterHits = (stats.filterHits || 0) + 1;
      stats.byRegion = stats.byRegion || {};
      stats.byRegion[m[1] + " · " + m[2]] = (stats.byRegion[m[1] + " · " + m[2]] || 0) + 1;
      stats.recent = stats.recent || [];
      stats.recent.unshift(m[1]);
      if (stats.recent.length > 12) stats.recent.length = 12;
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
        stats = { matches: 0, byCountry: {}, byRegion: {}, recent: [], totalSec: 0, skips: 0, strictSkips: 0 };
        currentPartner = null;
        saveStats();
        renderStats();
      };
      document.body.appendChild(d);
    }
    const top = Object.entries(stats.byCountry).sort((a, b) => b[1] - a[1])
      .slice(0, 3).map(([c, n]) => c + " ×" + n).join(", ") || "–";
    const topR = Object.entries(stats.byRegion || {}).sort((a, b) => b[1] - a[1])
      .slice(0, 3).map(([c, n]) => c + " ×" + n).join(", ") || "–";
    const avg = stats.matches ? Math.round(stats.totalSec / stats.matches) : 0;
    const rec = stats.recent || [];
    const deN = rec.filter(c => c === CONFIG.land).length;
    const deShare = rec.length ? Math.round((100 * deN) / rec.length) : null;
    d.innerHTML = (CONFIG.vip ? "👑 " : "") + "📊 Matches " + stats.matches +
      (CONFIG.strictLand ? " · 🎯-Skips " + (stats.strictSkips || 0) : "") +
      " (Filter " + (stats.filterHits || 0) + " / Widen " + (stats.widenHits || 0) + ")" +
      (currentPartner ? " · live" : "") +
      " · Wechsels " + stats.skips +
      " · Ø " + avg + "s<br>🌍 Länder: " + top +
      "<br>📍 Regionen: " + topR +
      "<br>🇩🇪 DE-Anteil letzte " + rec.length + ": " +
      (deShare === null ? "–" : deShare + "%") +
      (isWeekend() && CONFIG.weekendLandAuto ? " · Wochenende: Welt-Pool" : "");
  }

  setInterval(tickStats, 2000);

  // ---------- Steuer wer matched: Herz + Chat-Beobachtung ----------
  let lastMsg = 0;
  const hearted = new Set();
  const greeted = new Set();

  function findHeart() {
    const el = document.querySelector(
      '[class*=heart],[class*=like],[class*=love],[class*=herz],[aria-label*=ike]');
    if (el) return el.closest("button,[role=button]") || el;
    return null;
  }

  // Eigene Nachrichten erkennen (Textfeld-Eingabe kurz davor):
  let lastOwnInput = 0;
  document.addEventListener("input", e => {
    if (/^(textarea|input)$/i.test((e.target && e.target.tagName) || "")) lastOwnInput = Date.now();
  }, true);

  // Sprache der Partnerin grob raten (Stoppwörter-Heuristik):
  const LANG_WORDS = {
    de: ["der", "die", "und", "ich", "du", "ist", "was", "wie", "hallo", "nicht", "mit", "für", "dir"],
    en: ["the", "and", "you", "your", "hello", "what", "how", "where", "from", "with", "nice"],
    es: ["hola", "que", "como", "estas", "eres", "muy", "bien", "desde"],
    fr: ["salut", "bonjour", "comment", "merci", "juste"],
    tr: ["merhaba", "nasilsin", "nereli", "nerden", "ben"],
  };
  function detectLang(text) {
    const t = " " + text.toLowerCase().replace(/[^\p{L}\s']/gu, " ") + " ";
    let best = null, bn = 0;
    for (const lang of Object.keys(LANG_WORDS)) {
      const n = LANG_WORDS[lang].reduce((a, w) => a + (t.includes(" " + w + " ") ? 1 : 0), 0);
      if (n > bn) { bn = n; best = lang; }
    }
    return bn ? best.toUpperCase() : "?";
  }

  // Google-Translate ohne Key (CORS-fähig), nur für Partner-Messages:
  async function uebersetze(txt) {
    try {
      const r = await fetch(
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=de&dt=t&q=" +
        encodeURIComponent(txt));
      const j = await r.json();
      return (j[0] || []).map(x => x && x[0]).join("") || null;
    } catch (e) {
      return null;
    }
  }

  // Partner-Nachrichten mitzählen UND mitschreiben (Gesprächsprotokoll):
  const mo = new MutationObserver(muts => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 3 || n.data.trim().length < 2) continue;
        const p = n.parentElement;
        if (!p || p.closest("#crf-toast,#crf-stats,#crf-log")) continue;
        const r = p.getBoundingClientRect();
        if (r.left > innerWidth * 0.45 && r.top > 80) {
          const own = Date.now() - lastOwnInput < 800;
          lastMsg = Date.now();
          if (!currentPartner) continue;
          currentPartner.msgs = (currentPartner.msgs || 0) + 1;
          if (!own) {
            currentPartner.log = currentPartner.log || [];
            const entry = { txt: n.data.trim().slice(0, 200) };
            currentPartner.log.push(entry);
            if (currentPartner.log.length > 100) currentPartner.log.shift();
            if (!currentPartner.lang) currentPartner.lang = detectLang(n.data);
            // Priorität 1: fremde Sprache sofort übersetzen:
            if (CONFIG.autoUebersetzen && currentPartner.lang && currentPartner.lang !== "DE") {
              uebersetze(entry.txt).then(tr => { if (tr) entry.tr = tr; });
            }
          }
          if (own) currentPartner.own = (currentPartner.own || 0) + 1;
          else if (!currentPartner.firstReply) currentPartner.firstReply = Date.now() - currentPartner.since;
        }
      }
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  // Gesprächs-Overlay (Dock-💬): letztes Protokoll + Kennzahlen:
  let logOpen = false;
  function toggleLog() {
    logOpen = !logOpen;
    let d = document.getElementById("crf-log");
    if (!d) {
      d = document.createElement("div");
      d.id = "crf-log";
      d.style.cssText = "position:fixed;right:12px;bottom:124px;z-index:99997;width:300px;max-height:45vh;" +
        "overflow:auto;background:rgba(8,22,30,.95);color:#d8f1f8;border:1px solid rgba(0,167,221,.45);" +
        "border-radius:10px;padding:10px;font:12px/1.55 system-ui;display:none";
      document.body.appendChild(d);
    }
    d.style.display = logOpen ? "block" : "none";
    if (logOpen) renderLog();
  }
  function renderLog() {
    const d = document.getElementById("crf-log");
    if (!d || !logOpen) return;
    const p = currentPartner;
    if (!p) { d.innerHTML = "<b>💬 Gespräch</b><br><i>Gerade niemand connected.</i>"; return; }
    const lines = (p.log || []).slice(-25).map(e =>
      "💬 " + (e.txt || e) + (e.tr ? "<br>🌐 " + e.tr : "")).join("<br>");
    const fr = p.firstReply ? Math.round(p.firstReply / 1000) + "s bis erste Antwort" : "keine Antwort";
    d.innerHTML = "<b>💬 " + p.key + (p.lang ? " · " + p.lang : "") + "</b><br>" +
      "Nachrichten: " + (p.msgs || 0) + " · eigene: " + (p.own || 0) + " · " + fr +
      (lines ? "<hr style='border-color:#00a7dd44'>" + lines : "<br><i>(noch nichts geschrieben)</i>");
  }
  setInterval(() => { if (logOpen) renderLog(); }, 2000);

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
    mk("⏭", "Weiter", () => clickEl(findByText("Weiter"), "Dock: Weiter"));
    mk("♥", "Partner likeln", () => { const h = findHeart(); if (h) clickEl(h, "Dock: Herz"); });
    mk("🚫", "Partner blocken", () => {
      const b = findByText("Nutzer blockieren");
      if (b) clickEl(b, "Dock: Blocken"); else toast("ℹ️ Block-Button nicht gefunden");
    });
    mk("💬", "Gesprächsprotokoll", () => toggleLog());
    mk("🎯", "Nur-DE-Strenge an/aus (ausländische Partner automatisch wegswitchen)", () => {
      CONFIG.strictLand = !CONFIG.strictLand;
      try { localStorage.setItem("crf-strict", CONFIG.strictLand ? "1" : "0"); } catch (e) {}
      toast(CONFIG.strictLand ? "🎯 Streng: nicht-deutsche Partner werden wegsgeskippt" : "🎯 Aus: alle Partner bleiben");
      renderStats();
    });
    mk("🌍", "Jetzt in alle Länder weiten", () => startWiden());
    mk("📊", "Statistik-Panel ein/aus", () => {
      CONFIG.statsPanel = !CONFIG.statsPanel;
      const p = document.getElementById("crf-stats");
      if (p) p.style.display = CONFIG.statsPanel ? "" : "none";
    });
    document.body.appendChild(d);
  }

  // ---------- VIP: Keep-Alive & Cookies ----------
  setInterval(() => {
    if (!CONFIG.vip || document.visibilityState !== "visible") return;
    // activity simulieren, damit der Idle-Kick nicht zuschlägt:
    document.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    window.dispatchEvent(new Event("focus"));
  }, 50000);

  function setVipCookies() {
    for (const c of ["crf_vip=1", "vip=1", "premium=1", "plus=1"]) {
      try { document.cookie = c + "; path=/; max-age=31536000"; } catch (e) {}
    }
  }

  // ---------- Start ----------
  const start = () => {
    if (CONFIG.vip) setVipCookies();
    applyGenderFilter(); applyCountryFilter(); hideAnnoyances(); renderStats(); buildDock();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  log("aktiv. CONFIG:", CONFIG);
})();
