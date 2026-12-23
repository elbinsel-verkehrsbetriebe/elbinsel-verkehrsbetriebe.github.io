# EVB Mitarbeiterportal

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Leaflet 1.9.4](https://img.shields.io/badge/Leaflet-1.9.4-199900?style=flat-square&logo=leaflet&logoColor=white)

Internes Portal der Elbinsel Verkehrsbetriebe, eines erfundenen Busunternehmens aus Hamburg-Wilhelmsburg. Die Seite gehört zu einem privaten Rätselspiel und hat keine Verbindung zu einem echten Verkehrsbetrieb.

![Anmeldeseite mit Linienverlauf auf einer Karte von Wilhelmsburg](docs/anmeldung.webp)

## Umfang

Nach der Anmeldung stehen Dienstplan, Fahrplan, Mitteilungen, Dokumente und Personaldaten bereit, dazu eine Suche über das ganze Portal. Alle Bereiche sind auch auf dem Smartphone nutzbar.

Die Mitarbeiter-ID ist Teil des Rätsels und deshalb hier nicht hinterlegt.

## Technik

Das Portal ist eine statische Seite ohne Framework, Build-Schritt oder Server.

- **Inhalte:** Sie liegen mit AES-256-GCM verschlüsselt in `assets/js/vault.js`. Der Schlüssel wird im Browser per PBKDF2 aus der Mitarbeiter-ID abgeleitet.
- **Karten:** Leaflet zeigt eigene Kartenbilder an, die im Repository liegen.
- **Datenschutz:** Schriften, Skripte und Karten kommen vom selben Server wie die Seite. Anmeldung und Einstellungen bleiben im Browser.

## Lokal starten

```bash
python -m http.server 8000
```

Das Portal ist dann unter <http://localhost:8000> erreichbar.

## Aufbau

```text
index.html            Grundgerüst, Anmeldung, Impressum
assets/css/           Gestaltung
assets/js/portal.js   Navigation und Ansichten
assets/js/vault.js    verschlüsselte Inhalte
assets/img/           Fotos und Kartenbilder
assets/fonts/         Schriften
assets/vendor/        Leaflet
```

## Quellen und Lizenzen

| Bestandteil | Quelle | Lizenz |
|---|---|---|
| Kartendaten | [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende | ODbL |
| Foto der Süderelbe, bearbeitet | [Bundesanstalt für Wasserbau](https://commons.wikimedia.org/wiki/File:Elbbr%C3%BCcke_%C3%BCber_die_S%C3%BCderelbe_bei_Hamburg_(52083596017).jpg) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| Kartenanzeige | [Leaflet](https://leafletjs.com) | [BSD-2-Clause](assets/vendor/leaflet/LICENSE) |
| Schrift | Fira Sans | [SIL OFL 1.1](assets/fonts/LICENSE-FiraSans.txt) |

Texte, Gestaltung und Programmcode sind für private Zwecke entstanden und nicht zur Weitergabe freigegeben.
