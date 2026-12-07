// ==UserScript==
// @name         CRF Probe
// @namespace    christian/crf
// @version      1.0
// @description  Mini-Test: kommt Tampermonkey-Injection auf Chatrandom an?
// @match        https://de.chatrandom.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

// Titel-Marker nur für den Test — ab jetzt quiet:
console.log("[CRF-PROBE] alive at", location.href);
