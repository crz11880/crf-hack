# CRF — Chatrandom-Filter-Hack

Tampermonkey-Userscript, das Chatrandom angenehmer macht:

- **„Kein Video verfügbar"** → schaltet automatisch mit „Weiter" weiter
- **Filtersuche klemmt** (> 45 s) → klickt den „Zufalls-Chatpartnerin"-Link
- **Filter automatisch anwenden**: Geschlecht + Land (per `CONFIG` einstellbar)
- **Cookie-/Banner** werden ausgeblendet

## Installation

1. Tampermonkey in Chrome installieren
2. `chatrandom-hack.user.js` in Tampermonkey importieren
   (Extensions-Icon → Tampermonkey → Utilities → „Add from file",
   oder neues Skript anlegen und Inhalt reinkopieren)
3. https://de.chatrandom.com/ neu laden

## Einstellungen

Oben in der Datei im `CONFIG`-Objekt:

| Option | Bedeutung |
|---|---|
| `autoWeiterSekunden` | Wartezeit bis Auto-Weiter (0 = aus) |
| `zufallsPartnerNachSekunden` | Wartezeit bis Zufalls-Partner-Klick (0 = aus) |
| `geschlecht` | `""` \| `"Jeder"` \| `"Nur Weiblich"` \| `"Nur Männlich"` \| `"Nur Paare"` |
| `land` | z. B. `"Deutschland"`, `"Vereinigte Staaten"` oder `""` |
| `hideNerviges` | Banner/Consent ausblenden |
| `log` | Konsolen-Logs (`[Chatrandom-Hack] …` in F12) |
