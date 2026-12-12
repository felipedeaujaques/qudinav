import maplibregl, { type StyleSpecification } from 'maplibre-gl';

/**
 * Rendert einen Kartenausschnitt mit dem Routing-Stil in ein unsichtbares Canvas
 * und liest die Pixel aus.
 *
 * Zoom in MapLibre-Einheiten (512er-Tiles): Zoom 15 entspricht dem klassischen
 * Zoom 16, in Deutschland also etwa 1,5 m pro Pixel.
 */
export const ROUTING_ZOOM = 15;
export const MAX_RASTER_SIDE = 4096;

export interface CostRaster {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  /** Pixel (Ursprung oben links) → [lng, lat] */
  toLngLat(x: number, y: number): [number, number];
  /** [lng, lat] → Pixel */
  toPixel(lngLat: [number, number]): [number, number];
  dispose(): void;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

// --- Web-Mercator in Pixeln bei gegebenem Zoom (512er-Tiles) ---
function worldSize(zoom: number): number {
  return 512 * 2 ** zoom;
}
function mercX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * worldSize(zoom);
}
function mercY(lat: number, zoom: number): number {
  const phi = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * worldSize(zoom);
}
function unmercX(x: number, zoom: number): number {
  return (x / worldSize(zoom)) * 360 - 180;
}
function unmercY(y: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / worldSize(zoom);
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}

export async function renderCostRaster(
  style: StyleSpecification,
  bounds: Bounds,
  zoom = ROUTING_ZOOM,
): Promise<CostRaster> {
  const x0 = Math.floor(mercX(bounds.west, zoom));
  const x1 = Math.ceil(mercX(bounds.east, zoom));
  const y0 = Math.floor(mercY(bounds.north, zoom));
  const y1 = Math.ceil(mercY(bounds.south, zoom));
  const width = x1 - x0;
  const height = y1 - y0;

  if (width > MAX_RASTER_SIDE || height > MAX_RASTER_SIDE) {
    throw new Error(`Korridor zu groß: ${width}×${height} px (max. ${MAX_RASTER_SIDE})`);
  }

  const container = document.createElement('div');
  Object.assign(container.style, {
    position: 'absolute',
    left: '-100000px',
    top: '0',
    width: `${width}px`,
    height: `${height}px`,
  });
  document.body.appendChild(container);

  const center: [number, number] = [unmercX(x0 + width / 2, zoom), unmercY(y0 + height / 2, zoom)];

  const map = new maplibregl.Map({
    container,
    style,
    center,
    zoom,
    pixelRatio: 1,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    canvasContextAttributes: { antialias: false, preserveDrawingBuffer: true },
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Rendern hat zu lange gedauert')), 30_000);
      map.once('idle', () => {
        clearTimeout(timer);
        resolve();
      });
      map.once('error', (e) => {
        clearTimeout(timer);
        reject(e.error ?? new Error('MapLibre-Fehler'));
      });
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(map.getCanvas(), 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;

    return {
      width,
      height,
      rgba,
      toLngLat: (x, y) => [unmercX(x0 + x + 0.5, zoom), unmercY(y0 + y + 0.5, zoom)],
      toPixel: ([lng, lat]) => [mercX(lng, zoom) - x0, mercY(lat, zoom) - y0],
      dispose: () => {},
    };
  } finally {
    map.remove();
    container.remove();
  }
}

/** Rechteck um Start und Ziel, um `margin` Meter erweitert. */
export function corridorBounds(a: [number, number], b: [number, number], marginMeters: number): Bounds {
  const latMid = (a[1] + b[1]) / 2;
  const dLat = marginMeters / 111_320;
  const dLng = marginMeters / (111_320 * Math.cos((latMid * Math.PI) / 180));
  return {
    west: Math.min(a[0], b[0]) - dLng,
    east: Math.max(a[0], b[0]) + dLng,
    south: Math.min(a[1], b[1]) - dLat,
    north: Math.max(a[1], b[1]) + dLat,
  };
}

/** Haversine-Distanz in Metern. */
export function distanceMeters(a: [number, number], b: [number, number]): number {
  const R = 6_371_008.8;
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLng = (b[0] - a[0]) * toRad;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
