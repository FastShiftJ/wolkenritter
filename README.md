# Wolkenritter

3D-Luftkampf im Browser von Fast-Shift_J Studios: 5 gegen 5 über Inseln, Meer und Wolken, allein oder mit bis zu vier Personen.

## Mehrspieler

Ohne Anmeldung. **Das geht nur auf der Adresse, auf der auch der Cloudflare-Worker läuft**, nicht über GitHub Pages. Dort meldet
das Spiel „Vermittler nicht erreichbar“ und bleibt allein spielbar.

1. „Mehrspieler“, dann „Raum erstellen“ antippen und den Link teilen oder den vierstelligen Raumcode nennen.
2. Wer den Link öffnet, steht mit Namen und Flugzeug in der Lobby.
3. Der Gastgeber wählt Spielart, Stärke der KI-Piloten und Licht und startet für alle.

- **Zusammen:** alle Menschen in einem Team gegen fünf KI-Piloten.
- **Gegeneinander:** zwei Seiten, frei wählbar, mit KI-Piloten auf fünf aufgefüllt.

Wer später kommt, übernimmt den Platz eines KI-Piloten. Geht jemand, fliegt ein KI-Pilot weiter. Das Gefecht rechnet der Browser
des Gastgebers: Schließt er den Tab oder wechselt er ihn während des Gefechts, ist es für alle vorbei. In der Lobby darf er wechseln.
Das Menü hält das gemeinsame Gefecht nicht an, solange fliegt ein KI-Pilot die eigene Maschine (ohne zu schießen).

## Auf Cloudflare veröffentlichen

Nötig sind Node.js und ein Cloudflare-Konto. Im Projektordner nacheinander:

```bash
npm install
```

```bash
npm run build
```

```bash
npx wrangler deploy
```

Der Name in `wrangler.jsonc` ist `wolkenritter`. Er darf nicht `letzte-zone` heißen, sonst überschreibt das Deployment jenes Spiel.

Lokal ausprobieren, dann <http://localhost:8787> öffnen:

```bash
npm run dev
```

## Was übertragen wird

| Was | Wer entscheidet | Wann |
|---|---|---|
| Namen, Seiten, Flugzeugwahl, Vorgaben | Gastgeber | bei Änderung |
| Lage der eigenen Maschine, „feuert gerade“ | jeder selbst | etwa 10-mal je Sekunde |
| Lage der KI-Piloten und Wracks | Gastgeber | etwa 10-mal je Sekunde |
| Schaden, Abschüsse, Punkte, Uhr, Wiedereinstieg | Gastgeber | bei Änderung |
| Treffer, Bruch, Explosion, Aufschlag, Fallschirm, Funk, Ende | Gastgeber | sofort |
| Anfragen: `hit`, `crash`, `break`, `ram`, `bail`, `spawn`, `radio` | Mitspieler fragt, Gastgeber prüft | bei Bedarf |

Inseln und Wolken sind überall gleich und werden nicht übertragen, einzelne Geschosse auch nicht. Ob ein Schuss trifft, stellt das
Gerät des Schützen fest; der Gastgeber prüft Reichweite, Feuerrate und Höchstschaden. Bei Änderungen am Format `PROTOCOL` in
`js/net/codec.js` erhöhen.

## Aufbau

```
js/            Spiel: Physik (flight), KI (ai), Gefecht (battle), Grafik, Ton, Anzeige, Ablauf (main)
js/net/        Mehrspieler: relaySocket (Leitung), room (Raum), party (Lobby), hostSession, remoteSession, puppet, codec
worker/        Vermittler: Cloudflare Worker und ein Durable Object je Raumcode
tools/         build.mjs stellt dist/ zusammen
tests/         multiplayer und actions laufen ohne Browser, browser mit Playwright gegen npm run dev
```

## Tests

```bash
npm test
```

Im Browser, während `npm run dev` läuft (braucht ein installiertes Playwright): `node tests/browser.mjs ws`, ebenso `http`, `poll`
und `gemischt`.
