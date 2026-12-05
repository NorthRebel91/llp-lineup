# Trainingsteams Eishockey

Web-App (PWA) zum Einteilen der Trainingsteams Schwarz / Weiss.
Alle Daten bleiben lokal auf dem Gerät (IndexedDB). Backups über den Tab «Daten».

## Entwickeln

```bash
npm install
npm run dev
```

## Veröffentlichen

Die App läuft auf **GitHub Pages**. Jede Änderung, die auf den Branch `main` gepusht wird,
baut und veröffentlicht die Workflow-Datei `.github/workflows/deploy.yml` automatisch
(ca. 1–2 Minuten). Den Status siehst du im Repository unter «Actions».

Einmalig im Repository einstellen: **Settings → Pages → Source: «GitHub Actions»**.

Auf dem Handy die Pages-Adresse öffnen → «Zum Home-Bildschirm hinzufügen».
Die Spielerdaten liegen nur lokal auf dem Gerät (Backup im Tab «Daten»).

## Aufbau

- `src/lib/balance.ts` – automatische Einteilung (Position, Stärke, Paar-Regeln)
- `src/lib/learning.ts` – lernt aus Resultaten (Elo-ähnlich, max. ±1 Stufe)
- `src/lib/store.ts` – Speichern im Browser
- `src/views/` – Oberfläche (Training, Spieler, Verlauf, Daten)
