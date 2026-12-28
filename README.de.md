<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
    <img src=".github/images/hero-light.webp" width="640" alt="Ein freundlicher Geist betrachtet durch eine Lupe eine Tafel mit bunten Blöcken">
  </picture>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · Deutsch · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

*Dies ist eine Übersetzung. Bei Abweichungen gilt das [englische README](README.md). Die Oberfläche und das Benutzerhandbuch sind auf Englisch.*

Sieh dir an, was das Kontextfenster einer Kiro-CLI-Sitzung füllt und was es kostet, während die Sitzung läuft.

Der Viewer liest die Sitzungsdateien, die Kiro CLI auf deinem Rechner schreibt. Er zeigt jeden Teil des Fensters als Block: Systemanweisungen, Steering-Dateien, Tool-Schemas, Skills, Prompts, Antworten, Tool-Aufrufe und Tool-Ergebnisse. Zu jedem Block siehst du die Größe und den Anteil am Fenster. Die Seite beginnt mit fünf Kennzahlen und einer Liste der Dinge, die du verbessern solltest. Ein Klick öffnet den Turn, die Anfrage oder den Block, der jeweils dahintersteckt.

Nutze ihn, wenn du einen Agenten änderst. Starte eine Sitzung mit der Änderung und vergleiche den Kontext und die verbrauchten Credits, bevor du sie pushst.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-view-dark.png">
  <img src="docs/images/session-view.png" alt="Das Dashboard einer Sitzung: fünf Kennzahlen, What to fix, ein Diagramm des Kontexts nach jeder Anfrage und was jeder Turn hinzugefügt hat">
</picture>

Öffne einen beliebigen Block, um zu sehen, warum er da ist, wie du ihn verkleinerst und was er enthält:

![Der Inspektor über dem Dashboard: ein Testlauf, der 55 % des belegten Fensters einnimmt, mit Ursache und Lösung](docs/images/inspector.png)

Die Screenshots zeigen Testdaten. Alle Namen und Zahlen darin sind erfunden.

## Bevor du anfängst

Du brauchst:

- **Node.js 22.12 oder neuer**, mit npm. Zum Prüfen führe `node --version` aus.
- **Kiro CLI 3.14** oder eine ähnliche Version. Der Viewer liest den Sitzungsspeicher in `~/.kiro/sessions/`. Den alten Speicher in `~/.kiro/sessions/cli/` liest er nicht.
- **Linux oder macOS** und einen aktuellen Browser: Chrome 123, Firefox 120, Safari 17.5 oder neuer.
- **Einen Rechner, den nur du benutzt.** Der Viewer hat keine Anmeldung. Siehe [Datenschutz und Sicherheit](docs/guide.md#privacy-and-security).

## Installation

1. Hol dir den Code:

   ```sh
   git clone https://github.com/praveenc/kirocli-context-viewer.git
   cd kirocli-context-viewer
   ```

2. Installiere die Abhängigkeiten. Dieser Schritt baut auch den Viewer.

   ```sh
   npm install
   ```

Für ein späteres Update führe im selben Ordner `git pull` und danach `npm install` aus.

## Start

1. Starte den Viewer im Repository-Ordner:

   ```sh
   npm start
   ```

   Der Befehl gibt die Adresse, auf der er lauscht, und eine URL aus:

   ```text
   kcv listening on 127.0.0.1:4680
   http://127.0.0.1:4680/
   ```

2. Öffne die URL in einem Browser.
3. Wähle eine Sitzung aus der Liste. Die zuletzt gestartete Sitzung steht oben.
   - Um eine Sitzung zu finden, tippe in das Suchfeld. Mit `/` springst du zum Suchfeld, mit der Eingabetaste öffnest du den einzigen Treffer.
   - Um die Liste einzugrenzen, wähle einen Agenten, einen Ordner, einen Zeitraum oder einen Status. Klicke in der Liste auf den Namen eines Agenten, um nur dessen Sitzungen zu sehen.
   - Klicke auf eine Spaltenüberschrift, um danach zu sortieren.
4. Benutze Kiro CLI wie gewohnt. Die Ansicht aktualisiert sich, während Kiro CLI in die Sitzung schreibt. Du musst die Seite nicht neu laden.
5. Um zur Sitzungsliste zurückzukehren, klicke oben links auf **Kiro context viewer**.
6. Um den Viewer zu beenden, drücke Strg+C.

Um `npm start` eine Option zu übergeben, setze `--` davor, zum Beispiel `npm start -- --port 4600`.

Um eine andere Sitzung zu öffnen, ohne zur Liste zurückzukehren, klicke in der oberen Leiste auf **Sessions**. Die Liste öffnet sich über der Ansicht und behält deine Filter. Mit Escape schließt du sie.

![Die Sitzungsliste mit Suchfeld und Filtern](docs/images/session-list.png)

Sitzungen, die noch keine Modellanfrage haben, sind ausgeblendet. Wähle *Show sessions with no model request*, um sie zu sehen.

### Optional: als `kcv` aus jedem Ordner starten

`npm start` funktioniert nur im Repository-Ordner. So startest du den Viewer mit dem kurzen Befehl `kcv` aus jedem Ordner:

1. Führe im Repository-Ordner Folgendes aus:

   ```sh
   npm link
   ```

   Der Befehl kann ohne Ausgabe enden. Das ist normal.

2. Öffne ein neues Terminalfenster.
3. Führe `kcv --version` aus. Der Befehl gibt die Version aus, zum Beispiel `0.4.0`.

Wenn Schritt 3 `command not found` ausgibt, ist der Ordner, in dem npm Befehle ablegt, nicht in deinem `PATH`:

1. Führe `npm prefix -g` aus. Der Befehl gibt einen Ordner aus, zum Beispiel `/opt/homebrew` oder `~/.nvm/versions/node/v22.12.0`.
2. Wenn du Node.js mit mise installiert hast, führe `mise reshim` aus. Wenn du es mit asdf installiert hast, führe `asdf reshim nodejs` aus. Wiederhole dann Schritt 3.
3. Andernfalls füge den Unterordner `bin` dieses Ordners zu deinem `PATH` hinzu. Für zsh, die Standard-Shell unter macOS, führe diesen Befehl aus und öffne ein neues Terminalfenster:

   ```sh
   echo 'export PATH="$(npm prefix -g)/bin:$PATH"' >> ~/.zshrc
   ```

Du kannst statt `kcv` immer auch `npm start --` verwenden. Im Rest dieses READMEs bewirken `kcv` und `npm start --` dasselbe.

### Optionen

| Option | Zweck |
|---|---|
| `--port 4680` | Auf einem anderen Port lauschen. `--port 0` wählt einen freien Port. |
| `--session sess_<id>` | Eine URL ausgeben, die diese Sitzung öffnet. |
| `--open` | Die URL im Standardbrowser öffnen. |
| `--kiro-home ~/.kiro` | Ein Kiro-CLI-Verzeichnis in einem anderen Ordner lesen. |
| `--help` | Alle Befehle und Optionen anzeigen. |

### Von einem anderen Computer aus ansehen

Der Viewer lauscht nur auf 127.0.0.1. Um ihn auf deinem Laptop zu sehen, während er auf einem entfernten Rechner läuft, leite den Port über SSH weiter. Gib den Port nicht im Netzwerk frei.

1. Führe auf deinem Laptop Folgendes aus:

   ```sh
   ssh -L 4680:127.0.0.1:4680 you@devbox
   ```

2. Wechsle auf dem entfernten Rechner in dieser SSH-Sitzung in den Repository-Ordner und führe `npm start` aus.
3. Öffne auf deinem Laptop `http://127.0.0.1:4680/`.

### Wenn etwas nicht klappt

| Meldung oder Symptom | Was zu tun ist |
|---|---|
| `kcv: port 4680 is in use` | Ein anderes Programm benutzt den Port. Führe `npm start -- --port 4700` aus, oder `npm start -- --port 0` für einen beliebigen freien Port. |
| `kcv: no session store at …/sessions` | Kiro CLI hat noch keine Sitzung geschrieben. Führe `kiro-cli` einmal aus. Wenn dein Kiro-CLI-Verzeichnis in einem anderen Ordner liegt, übergib `--kiro-home`. |
| `kcv: command not found` | Verwende `npm start --` im Repository-Ordner, oder siehe [Optional: als `kcv` aus jedem Ordner starten](#optional-als-kcv-aus-jedem-ordner-starten). |
| Die Sitzungsliste ist leer | Der Viewer zeigt nur V3-Sitzungen. Prüfe, ob in `~/.kiro/sessions/` Dateien liegen. |
| Die Seite meldet „This session does not exist“ | Der Link ist falsch, oder die Dateien der Sitzung sind nicht mehr da. Klicke auf *Show all sessions*. |
| Zahlen wirken nach einem Kiro-CLI-Upgrade falsch | Führe `kcv doctor` aus. Siehe [Nach einem Kiro-CLI-Upgrade](docs/guide.md#after-a-kiro-cli-upgrade). |

## Mehr erfahren

Alles Weitere steht im [Benutzerhandbuch](docs/guide.md) (auf Englisch):

- [Die Ansicht lesen](docs/guide.md#read-the-view): jeder Bereich und woher jede Zahl stammt.
- [Nach einem Kiro-CLI-Upgrade](docs/guide.md#after-a-kiro-cli-upgrade): den Viewer mit `kcv doctor` prüfen.
- [Einen Blocktyp hinzufügen](docs/guide.md#add-a-block-type): Blocktypen hinzufügen oder umbenennen, ohne den Code zu ändern.
- [Grenzen](docs/guide.md#limits): was Kiro CLI nicht aufzeichnet und was der Viewer nicht zeigen kann.
- [Datenschutz und Sicherheit](docs/guide.md#privacy-and-security): was der Viewer liest, speichert und maskiert.
- [Entwickeln](docs/guide.md#develop): die Tests und die vollständige Prüfung ausführen.

## Mitmachen

Fehlerberichte und Pull Requests sind willkommen. Lies zuerst [CONTRIBUTING.md](CONTRIBUTING.md). Veröffentliche niemals echte Sitzungsinhalte: Sie können Geheimnisse enthalten.

## Lizenz

MIT. Siehe [LICENSE](LICENSE). Die Seite verwendet die Schriften Inter und JetBrains Mono unter der [SIL Open Font License](src/web/fonts/).
