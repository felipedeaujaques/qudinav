/** Eine Kostenklasse aus dem `metadata["routing:classes"]` des Routing-Stils. */
export interface CostClass {
  /** Wert im Rotkanal, der diese Klasse codiert. */
  r: number;
  name: string;
  /** Kosten pro Pixel; `null` = unpassierbar. */
  cost: number | null;
}

export interface RouteRequest {
  id: number;
  width: number;
  height: number;
  /** RGBA-Pixel des Kostenrasters, als Transferable übergeben. */
  rgba: ArrayBuffer;
  classes: CostClass[];
  /** Start und Ziel in Pixelkoordinaten des Rasters. */
  start: [number, number];
  goal: [number, number];
}

export interface RouteTimings {
  decode: number;
  fill: number;
  search: number;
}

export type RouteResponse =
  | {
      id: number;
      ok: true;
      /** Vereinfachter Pfad in Pixelkoordinaten, vom Start zum Ziel. */
      path: [number, number][];
      /** Summe der Kosten entlang des Pfads (Pixel × Kostenfaktor). */
      cost: number;
      /** Anzahl der von A* abgeschlossenen Pixel. */
      expanded: number;
      timings: RouteTimings;
    }
  | {
      id: number;
      ok: false;
      reason: 'start-blocked' | 'goal-blocked' | 'no-path';
      timings: RouteTimings;
    };
