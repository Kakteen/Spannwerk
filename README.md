<div align="center">

# Spannwerk

### Baue Brücken. Verstehe Kräfte. Erreiche das andere Ufer.

Ein 2D-Brückenbausimulator mit Echtzeit-Statik, interaktiver Bauphysik und einer Reise durch **300 Level in 30 Kapiteln**.

[![Build](https://img.shields.io/github/actions/workflow/status/Kakteen/Spannwerk/ci.yml?style=flat-square&label=build)](https://github.com/Kakteen/Spannwerk/actions)
[![License](https://img.shields.io/github/license/Kakteen/Spannwerk?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite)](https://vite.dev/)

</div>

---

## Überblick

Spannwerk ist ein physikbasiertes Brückenbau-Spiel für den Browser. Plane eine Konstruktion aus verschiedenen Materialien, teste sie mit Fahrzeugen und beobachte, wie sich Kräfte und Belastungen auf deine Brücke auswirken.

Das Ziel ist einfach: **Baue eine Brücke, die hält.** Der Weg dorthin erfordert jedoch etwas Planung, Kreativität und ein Gefühl für Statik.

## Screenshots

> **Screenshot-Galerie folgt.** Im Repository sind aktuell noch keine echten Gameplay-Screenshots enthalten. Sobald Bilder verfügbar sind, können sie unter `docs/screenshots/` abgelegt und hier eingebunden werden.

<!--
Beispiel für die Galerie (Dateinamen bei Bedarf anpassen):

<div align="center">
  <img src="docs/screenshots/title-screen.png" alt="Spannwerk – Titelbildschirm" width="48%">
  <img src="docs/screenshots/bridge-builder.png" alt="Spannwerk – Brückenbau" width="48%">
  <img src="docs/screenshots/simulation.png" alt="Spannwerk – Simulation" width="48%">
</div>
-->

## Features

| Feature | Beschreibung |
| --- | --- |
| **300 Level** | 30 Kapitel mit unterschiedlichen Herausforderungen und Umgebungen. |
| **Brückenbau** | Konstruiere mit verfügbaren Baumaterialien und verbinde Knoten zu tragenden Strukturen. |
| **Echtzeit-Statik** | Teste deine Konstruktion und beobachte Kräfte, Belastungen und strukturelles Versagen. |
| **Hydraulik** | Nutze bewegliche hydraulische Verbindungen, sofern ein Level sie erlaubt. |
| **Bauwerkzeuge** | Baue, verschiebe und entferne Bauteile; Undo und Redo helfen beim Experimentieren. |
| **Fortschritt** | Freigeschaltete Level und Spielfortschritt werden lokal gespeichert. |
| **Browser-Spiel** | Keine native Installation nötig – Spannwerk läuft als Web-App. |

## Schnellstart

### Voraussetzungen

- [Bun](https://bun.sh/) (empfohlen) oder eine aktuelle Node.js-Version mit npm
- Git

### Installation

```bash
git clone https://github.com/Kakteen/Spannwerk.git
cd Spannwerk
bun install
bun run dev
```

Öffne anschließend die von Vite angezeigte lokale Adresse (standardmäßig [http://localhost:3000](http://localhost:3000)).

### Verfügbare Befehle

| Befehl | Zweck |
| --- | --- |
| `bun run dev` | Entwicklungsserver starten |
| `bun run build` | Produktions-Build erstellen |
| `bun run preview` | Produktions-Build lokal ansehen |
| `bun run lint` | TypeScript-Prüfung ausführen |
| `bun run test` | Game-Tests ausführen |
| `bun run clean` | Build-Ausgabe entfernen |

Mit npm funktionieren die entsprechenden Befehle ebenfalls, zum Beispiel `npm run dev`.

## Steuerung

Die Steuerung wird im Spiel über die Werkzeugleiste und die jeweiligen HUD-Elemente angeboten. Wähle ein Baumaterial, setze Verbindungspunkte und ziehe Bauteile zwischen ihnen. Starte anschließend die Simulation, um deine Brücke zu testen.

## Technologie

- **React** – Benutzeroberfläche
- **TypeScript** – typisierte Spiellogik
- **Vite** – Entwicklungsserver und Build
- **Canvas** – 2D-Spielfeld und Darstellung
- **Bun** – Paketverwaltung und lokale Entwicklungsbefehle

## Projektstruktur

```text
src/
├── components/   # Menüs, HUD und Spieloberfläche
├── game/         # Engine, Physik, Level, Materialien und Speicherlogik
└── App.tsx       # App-Einstieg und Verknüpfung der Spielansichten
public/           # Statische Dateien
```

## Konfiguration

Die lokale Spielnutzung benötigt standardmäßig keinen API-Key. Eine optionale Vorlage liegt in `.env.example`. Trage dort nur dann einen `GEMINI_API_KEY` ein, wenn du serverseitige Gemini-Funktionen verwendest bzw. ergänzt. Committe niemals echte API-Schlüssel.

## Mitwirken

Fehlerberichte, Ideen und Verbesserungen sind willkommen. Erstelle dafür gern ein [Issue](https://github.com/Kakteen/Spannwerk/issues) oder einen Pull Request.

Bitte beschreibe bei Bugreports möglichst:
- Was du erwartet hast
- Was tatsächlich passiert ist
- Wie sich der Fehler reproduzieren lässt
- Browser und Betriebssystem

---

<div align="center">

**Spannwerk** · Ein Browser-Spiel von [Kakteen](https://github.com/Kakteen)

[Repository](https://github.com/Kakteen/Spannwerk) · [Issues](https://github.com/Kakteen/Spannwerk/issues)

</div>
