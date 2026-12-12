# qudinav – quick and dirty navigation

Raster-Routing für Fußgänger. Prototyp: Navigation direkt im Browser auf Pixeln statt auf einem Straßengraphen.
Rahmen: nur Fußgänger, Strecken bis 5 km Luftlinie.

## Starten

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # Vitest, testet die Routing-Pipeline ohne Browser
```

Auf die Karte klicken: erster Klick = Start, zweiter = Ziel, dritter = neu anfangen.
Die Checkbox „Kostenraster anzeigen“ zeigt, was der Algorithmus „sieht“.

## Ablauf

1. **Sichtbare Karte** (`src/main.ts`): MapLibre mit dem OpenFreeMap-Stil „Liberty“.
2. **Routing-Renderer** (`src/render.ts`): rendert den Korridor um Start und Ziel mit
   `public/routing-style.json` in ein unsichtbares Canvas (Zoom 15 in MapLibre ≈ klassisch 16,
   etwa 1,5 m/px in Mitteleuropa) und liest die Pixel aus.
3. **Web Worker** (`src/worker/router.worker.ts` → `src/routing/route.ts`):
   - `decode.ts`: R-Kanal → Kosten pro Pixel (Klassen aus `metadata["routing:classes"]` im Stil)
   - `morph.ts`: 1-Pixel-Lücken schließen, Start/Ziel auf den nächsten Weg einrasten
   - `astar.ts`: A* mit 8 Nachbarn, ohne Ecken zu schneiden, Oktil-Heuristik
   - `simplify.ts`: Douglas-Peucker
4. **Route anzeigen**: Pixel → Lat/Lng → GeoJSON-Layer. Findet A* nichts, wird der Korridor
   einmal verbreitert.

`src/routing/` hat keine DOM-Abhängigkeit und lässt sich später 1:1 nach Rust/WASM portieren.

## Kostenklassen (R-Kanal)

| R   | Klasse  | Kosten       |
| --- | ------- | ------------ |
| 0   | blocked | unpassierbar |
| 80  | grass   | 2,0          |
| 120 | main    | 1,5          |
| 160 | minor   | 1,1          |
| 200 | foot    | 1,0          |

Die Kosten sind von Hand gesetzt und nicht hergeleitet. Vergleichswerte stehen unter
[Quellen und Annahmen](#quellen-und-annahmen).

## Bekannte Lücken

- Eine Straße unter einer Brücke sieht aus wie eine Kreuzung.
- MapLibre glättet Linienkanten leicht, deshalb wird beim Dekodieren gerundet.
- Der Korridor ist auf 4096 × 4096 px begrenzt.
- OpenFreeMap-Vektordaten reichen bis etwa Zoom 14; MapLibre rendert per Overzoom.

## Quellen und Annahmen

Stand der Recherche: 12.12.2026. Router-Profile jeweils vom Hauptzweig des Repositorys.

### Verfahren

- **A\***: P. E. Hart, N. J. Nilsson, B. Raphael (1968): A Formal Basis for the Heuristic
  Determination of Minimum Cost Paths. *IEEE Transactions on Systems Science and Cybernetics*
  4(2), 100–107. [doi:10.1109/TSSC.1968.300136](https://doi.org/10.1109/TSSC.1968.300136)
- **Oktil-Heuristik und Diagonalen ohne Eckenschneiden**: übliche Varianten für Raster mit
  8 Nachbarn, siehe A. Patel: [Heuristics](https://theory.stanford.edu/~amitp/GameProgramming/Heuristics.html).
  Die Heuristik bleibt zulässig, weil sie mit den kleinsten Pixelkosten multipliziert wird.
- **Douglas-Peucker**: D. H. Douglas, T. K. Peucker (1973): Algorithms for the reduction of the
  number of points required to represent a digitized line or its caricature. *Cartographica*
  10(2), 112–122. [doi:10.3138/FM57-6770-U75U-7727](https://doi.org/10.3138/FM57-6770-U75U-7727)
- **Lücken schließen** (`morph.ts`): morphologisches Closing, J. Serra (1982): *Image Analysis
  and Mathematical Morphology*. Academic Press.
- **Bug2** (verworfene Alternative): V. J. Lumelsky, A. A. Stepanov (1987): Path-planning
  strategies for a point mobile automaton moving amidst unknown obstacles of arbitrary shape.
  *Algorithmica* 2, 403–430. [doi:10.1007/BF01840369](https://doi.org/10.1007/BF01840369)

### Karte und Auflösung

- **Meter pro Pixel** in Web Mercator: 156 543 m · cos(Breite) / 2^z bei 256-px-Kacheln
  ([OSM-Wiki: Zoom levels](https://wiki.openstreetmap.org/wiki/Zoom_levels)). Bei klassisch
  Zoom 16 sind das am Äquator 2,4 m/px, bei 50° N 1,5 m/px und bei 60° N 1,2 m/px.
  Die Angabe „1,5 m/px“ gilt also nur für Mitteleuropa.
- **Zoom 15 in MapLibre ≈ klassisch 16**: MapLibre rechnet mit 512-px-Kacheln, das verschiebt
  die Zoomstufen um eins (ebenfalls im OSM-Wiki beschrieben).
- **Daten bis Zoom 14**: OpenFreeMap liefert das [OpenMapTiles-Schema](https://openmaptiles.org/schema/),
  dessen Vektorkacheln bei Zoom 14 enden.

### Kostenwerte im Vergleich

Zum Vergleich drei verbreitete Fußgänger-Router, umgerechnet auf Kosten relativ zum Fußweg
(Fußweg = 1,0, höher = gemieden):

| Klasse in qudinav           | qudinav | GraphHopper foot¹                            | Valhalla pedestrian²                  | OSRM foot³ |
| --------------------------- | ------- | -------------------------------------------- | ------------------------------------- | ---------- |
| foot (Fußweg, Pfad, Treppe) | 1,0     | 1,0                                          | 1,0                                   | 1,0        |
| minor (Wohnstraße, Service) | 1,1     | 1,0; Radweg mit `bicycle=designated` 1,33    | 1,0; Gasse 2,0; Grundstückszufahrt 5,0 | 1,0        |
| main: Tertiary              | 1,5     | 1,2 mit Gehweg, 1,5 ohne                     | keine Option                          | 1,0        |
| main: Primary, Secondary    | 1,5     | 1,5 mit Gehweg, 2,4 ohne                     | keine Option                          | 1,0        |
| grass (Park, Wiese, Sand)   | 2,0     | keine Flächen                                | keine Flächen                         | Sand, Schlamm 2,0; Kies 1,33 |

Für Gelände ohne Weg gibt es Werte aus Geographie und Physiologie:

- **Tobler (1993)**: abseits von Wegen 3/5 der Gehgeschwindigkeit, also Kosten 1,67.
  W. Tobler: Three presentations on geographical analysis and modeling. NCGIA Technical
  Report 93-1. Überblick: [Wikipedia: Tobler's hiking function](https://en.wikipedia.org/wiki/Tobler%27s_hiking_function).
- **Geländefaktoren für den Energieverbrauch**: Asphalt 1,0, Feldweg 1,1, leichtes Gestrüpp 1,2,
  dichtes Gestrüpp 1,5. Sie messen Energie, nicht Zeit. B. Soule, R. F. Goldman (1972): Terrain
  coefficients for energy cost prediction. *Journal of Applied Physiology* 32(5), 706–708;
  verwendet in der Pandolf-Gleichung, K. B. Pandolf, B. Givoni, R. F. Goldman (1977),
  *Journal of Applied Physiology* 43(4), 577–581.

¹ GraphHopper bewertet Wege mit einer Priorität (`FootPriorityParser`, `PriorityCode`):
Fußweg, Pfad, Treppe, Wohnstraße, Service und Track = PREFER (1,2), Tertiary ohne Gehweg =
AVOID (0,8), Primary und Secondary ohne Gehweg = BAD (0,5); ein Gehweg hebt die Stufe um eins.
Umgerechnet als 1,2 / Priorität. Das ist eine Näherung, weil GraphHopper zusätzlich
`distance_influence` einrechnet.
Quellen: [foot.json](https://github.com/graphhopper/graphhopper/blob/master/core/src/main/resources/com/graphhopper/custom_models/foot.json),
[FootPriorityParser.java](https://github.com/graphhopper/graphhopper/blob/master/core/src/main/java/com/graphhopper/routing/util/parsers/FootPriorityParser.java),
[PriorityCode.java](https://github.com/graphhopper/graphhopper/blob/master/core/src/main/java/com/graphhopper/routing/util/PriorityCode.java).

² Standardwerte aus der [Valhalla-API-Referenz](https://valhalla.github.io/valhalla/api/route/api-reference/):
`walkway_factor` und `sidewalk_factor` 1,0, `alley_factor` 2,0, `driveway_factor` 5,0,
Gehgeschwindigkeit 5,1 km/h. Für Straßenklassen ist keine Fußgänger-Option dokumentiert.

³ [foot.lua](https://github.com/Project-OSRM/osrm-backend/blob/master/profiles/foot.lua): alle
begehbaren Straßenklassen mit 5 km/h, Kies 0,75 ×, Sand und Schlamm 0,5 × Gehgeschwindigkeit.
Autobahnen und Trunk sind gesperrt, Hauptstraßen werden nicht gemieden.

**Was daraus folgt:**

- **foot und minor** liegen im Rahmen der Router.
- **main = 1,5** entspricht GraphHopper für Primary *mit* Gehweg. Ohne Gehweg ist GraphHopper
  strenger (2,4). Der Routing-Stil kann das nicht unterscheiden, weil das OpenMapTiles-Schema
  soweit ersichtlich keine Gehweg-Angabe enthält. OSRM und Valhalla meiden Hauptstraßen gar
  nicht. 1,5 ist damit eine Vorliebe, keine Zeitangabe.
- **grass = 2,0** entspricht OSRM für Sand und Schlamm und liegt etwas über Tobler (1,67).
  Der kleine Aufschlag gegenüber Tobler lässt Wege leicht bevorzugt. Bis 12.12.2026 stand
  der Wert auf 3,0, ohne Begründung.

### Noch nicht belegt

- Die Kostenwerte sind nicht an echtem Gehverhalten geeicht. Ein Ansatz dafür sind
  Routenwahl-Studien mit GPS-Spuren, z. B. R. Basu, A. Sevtsuk (2022): How do street attributes
  affect willingness-to-walk? *Transportation Research Part A* 163, 1–19.
  [doi:10.1016/j.tra.2022.06.007](https://doi.org/10.1016/j.tra.2022.06.007)
- Die Laufzeit von A* auf einem vollen Korridor (4096 × 4096 px) ist nicht gemessen;
  die Tests enthalten keinen Benchmark.