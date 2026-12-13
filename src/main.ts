import maplibregl, { type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { corridorBounds, distanceMeters, renderCostRaster, type CostRaster } from './render';
import type { CostClass, RouteRequest, RouteResponse } from './worker/protocol';

const MAX_DISTANCE_M = 5_000;
/** Korridor-Rand in Metern pro Versuch: Findet A* nichts, wird der Korridor breiter. */
const MARGINS = (d: number) => [Math.max(300, d * 0.3), Math.max(800, d * 0.8)];

const statusEl = document.getElementById('status')!;
const debugCanvas = document.getElementById('debug') as HTMLCanvasElement;
const showDebug = document.getElementById('showDebug') as HTMLInputElement;
const setStatus = (text: string) => (statusEl.textContent = text);

const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [8.6821, 50.1109],
  zoom: 14,
});

const worker = new Worker(new URL('./worker/router.worker.ts', import.meta.url), { type: 'module' });
let requestId = 0;

function runWorker(req: RouteRequest): Promise<RouteResponse> {
  return new Promise((resolve) => {
    const onMessage = (e: MessageEvent<RouteResponse>) => {
      if (e.data.id !== req.id) return;
      worker.removeEventListener('message', onMessage);
      resolve(e.data);
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage(req, [req.rgba]);
  });
}

const routingStyle: Promise<StyleSpecification> = fetch(`${import.meta.env.BASE_URL}routing-style.json`).then((r) => r.json());

let start: maplibregl.Marker | null = null;
let goal: maplibregl.Marker | null = null;
let busy = false;

map.on('load', () => {
  map.addSource('route', { type: 'geojson', data: emptyLine() });
  map.addLayer({
    id: 'route',
    type: 'line',
    source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#1f6feb', 'line-width': 5 },
  });
});

map.on('click', async (e) => {
  if (busy) return;
  const p: [number, number] = [e.lngLat.lng, e.lngLat.lat];

  if (!start || goal) {
    start?.remove();
    goal?.remove();
    goal = null;
    (map.getSource('route') as GeoJSONSource | undefined)?.setData(emptyLine());
    start = new maplibregl.Marker({ color: '#2da44e' }).setLngLat(p).addTo(map);
    setStatus('Jetzt das Ziel setzen.');
    return;
  }

  const s = start.getLngLat().toArray() as [number, number];
  const d = distanceMeters(s, p);
  if (d > MAX_DISTANCE_M) {
    setStatus(`Luftlinie ${(d / 1000).toFixed(1)} km, erlaubt sind maximal 5 km.`);
    return;
  }

  goal = new maplibregl.Marker({ color: '#cf222e' }).setLngLat(p).addTo(map);
  busy = true;
  try {
    await computeRoute(s, p, d);
  } catch (err) {
    console.error(err);
    setStatus(`Fehler: ${(err as Error).message}`);
  } finally {
    busy = false;
  }
});

async function computeRoute(s: [number, number], g: [number, number], airline: number) {
  const style = await routingStyle;
  const classes = (style.metadata as Record<string, unknown>)['routing:classes'] as CostClass[];

  for (const margin of MARGINS(airline)) {
    setStatus(`Rendere Korridor (Rand ${Math.round(margin)} m) …`);
    const t0 = performance.now();
    const raster = await renderCostRaster(style, corridorBounds(s, g, margin));
    const tRender = performance.now() - t0;
    if (showDebug.checked) drawDebug(raster);

    setStatus(`Suche Route in ${raster.width}×${raster.height} px …`);
    const res = await runWorker({
      id: ++requestId,
      width: raster.width,
      height: raster.height,
      rgba: raster.rgba.slice().buffer,
      classes,
      start: raster.toPixel(s),
      goal: raster.toPixel(g),
    });

    if (res.ok) {
      const coords = res.path.map(([x, y]) => raster.toLngLat(x, y));
      (map.getSource('route') as GeoJSONSource).setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      });
      const length = coords.reduce((sum, c, i) => (i ? sum + distanceMeters(coords[i - 1], c) : 0), 0);
      const t = res.timings;
      setStatus(
        `${(length / 1000).toFixed(2)} km · Render ${ms(tRender)}, Dekodieren ${ms(t.decode)}, ` +
          `Lücken ${ms(t.fill)}, A* ${ms(t.search)} (${res.expanded.toLocaleString('de')} Pixel)`,
      );
      return;
    }

    if (res.reason !== 'no-path') {
      setStatus(res.reason === 'start-blocked' ? 'Start liegt nicht an einem Weg.' : 'Ziel liegt nicht an einem Weg.');
      return;
    }
  }
  setStatus('Keine Route gefunden, auch nicht im erweiterten Korridor.');
}

function drawDebug(raster: CostRaster) {
  debugCanvas.hidden = false;
  debugCanvas.width = raster.width;
  debugCanvas.height = raster.height;
  const img = new ImageData(raster.width, raster.height);
  // R-Kanal verstärkt als Graustufen darstellen
  for (let i = 0; i < raster.rgba.length; i += 4) {
    const v = raster.rgba[i];
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  debugCanvas.getContext('2d')!.putImageData(img, 0, 0);
}

showDebug.addEventListener('change', () => {
  if (!showDebug.checked) debugCanvas.hidden = true;
});

function emptyLine(): GeoJSON.Feature<GeoJSON.LineString> {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } };
}

function ms(v: number): string {
  return `${Math.round(v)} ms`;
}
