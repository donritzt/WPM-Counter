# WPM Counter

Een lichtgewicht, privacyvriendelijke typsnelheidsmeter voor Windows. Een transparante overlay toont je live **WPM (woorden per minuut)** op elk scherm, ook als je in een ander programma typt. Daarnaast is er een dashboard op `http://localhost:3000` met instellingen en een uurgrafiek.

## Functies

- **Live WPM-overlay** die boven andere vensters blijft staan, sleepbaar en vast te zetten aan elke schermrand.
- **Meerdere schermen**: dezelfde randpijl of sneltoets nogmaals gebruiken verplaatst de widget naar het volgende scherm.
- **Vloeiende weergave**: rolling window van 10 seconden, soepel terugzakken naar 0 na 3 seconden inactiviteit.
- **Effecten**: instelbaar vuur, bliksem, neon of ijs bij twee WPM-drempels, met kleur en intensiteit.
- **Thema's en stijlen**: acht kleurthema's en vijf stijlen.
- **Dashboard** met grafiek en tabel van het uurgemiddelde (laatste 24 uur).
- **Privacy-first**: alleen tijdstempels in het werkgeheugen, nooit de toetsen zelf.

## Installatie en starten

Vereist: Windows en Node.js 22.12 of nieuwer.

Dubbelklik op **`Start WPM.cmd`**: dit installeert ontbrekende pakketten en start server en overlay.

Of via de terminal:

```powershell
npm install
npm start
```

Blokkeert PowerShell `npm.ps1`? Gebruik `npm.cmd install` en `npm.cmd start`. Stop met **Ctrl+C**. In VS Code start **Ctrl+Shift+B** de server ook.

## Bediening

| Actie | Resultaat |
| --- | --- |
| Slepen aan de balk | Widget verplaatsen |
| Muis over de widget | Knoppen tonen (pauze, reset, instellingen, randpijlen) |
| Randpijl (twee keer) | Naar de rand, daarna naar het volgende scherm |
| **Ctrl + ← / → / ↑ / ↓** | Zelfde als de randpijlen, ook vanuit andere programma's |
| **Ctrl + klik** op de widget | Dashboard openen in je browser |
| **Ctrl + 1** | Widget verbergen of tonen (meting loopt door) |
| Tandwiel | Thema, stijl en effecten |

Sneltoetsen worden niet geblokkeerd en kunnen ook in het actieve programma een actie uitvoeren.

## Meting

`WPM = afgerond((aanslagen in 10 s / 5) * 6)`

Alleen letters, cijfers, leestekens en spatie tellen mee. Sneltoetsen met Ctrl, Alt of Windows worden genegeerd (Ctrl+Alt voor AltGr blijft toegestaan). Standaard verschijnt vuur boven 80 WPM en bliksem boven 100 WPM.

## Privacy

- Er worden nooit tekens of toetsen opgeslagen of verstuurd, alleen tijdstempels en samengevoegde uurstatistieken, uitsluitend in het geheugen.
- De server luistert alleen op de lokale computer.
- Alles verdwijnt bij een herstart. Instellingen blijven lokaal bewaard.
- Omdat toetsen systeembreed worden gemeten: pauzeer of stop de app als je dat niet wilt.

## Techniek

Node.js, `uiohook-napi` (globale toetsen en muis), `ws` (WebSockets), Electron (overlay) en vanilla HTML/CSS/JS.

| Bestand | Doel |
| --- | --- |
| `server.js` | HTTP, WebSocket, meting en globale sneltoetsen |
| `desktop.js`, `preload.js` | Electron-overlay en docking |
| `launch.js`, `Start WPM.cmd` | Start en supervisie |
| `public/` | Dashboard, overlay, stijlen en iconen |
| `test/` | Tests |

## Tests

```powershell
npm test
```

## Beperkingen

Exclusieve volledig-schermprogramma's kunnen overlays blokkeren. Wijzigingen aan server- of desktopcode herstarten de app, waarbij meting en positie resetten.
