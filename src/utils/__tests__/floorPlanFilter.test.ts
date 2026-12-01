import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FLOORPLAN_BW_THRESHOLD,
  filterFloorPlanPixel,
} from '../floorPlanFilter';

describe('floorPlanFilter', () => {
  it('lässt Pixel im Original-Modus unverändert', () => {
    expect(filterFloorPlanPixel(120, 180, 240, 255, 'color')).toEqual([120, 180, 240, 255]);
  });

  it('berechnet gewichtete Graustufen korrekt', () => {
    const [r, g, b, a] = filterFloorPlanPixel(200, 100, 50, 255, 'grayscale');
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(100);
    expect(r).toBeLessThan(150);
  });

  it('wandelt helle Raumfüllungen (Hellblau/Hellgrün) im S/W-Modus in reinweiß und dunkle Wände in schwarz', () => {
    // Hellblaues Hallen-Fill (#d4eeff -> Lum ~ 233)
    expect(
      filterFloorPlanPixel(212, 238, 255, 255, 'bw', DEFAULT_FLOORPLAN_BW_THRESHOLD),
    ).toEqual([255, 255, 255, 255]);

    // Hellgrünes Sozialtrakt-Fill (#c7f4d3 -> Lum ~ 233)
    expect(
      filterFloorPlanPixel(199, 244, 211, 255, 'bw', DEFAULT_FLOORPLAN_BW_THRESHOLD),
    ).toEqual([255, 255, 255, 255]);

    // Dunkle Architektur-Wandlinie (#1e293b -> Lum ~ 40)
    expect(
      filterFloorPlanPixel(30, 41, 59, 255, 'bw', DEFAULT_FLOORPLAN_BW_THRESHOLD),
    ).toEqual([0, 0, 0, 255]);
  });

  it('macht im Blaupausen-Modus helle Flächen transparent und dunkle Linien leuchtend weiß-eisblau', () => {
    const [, , , bgAlpha] = filterFloorPlanPixel(212, 238, 255, 255, 'blueprint');
    expect(bgAlpha).toBe(0);

    const [lr, lg, lb, lineAlpha] = filterFloorPlanPixel(20, 20, 20, 255, 'blueprint');
    expect(lineAlpha).toBe(255);
    expect(lr).toBeGreaterThan(210);
    expect(lg).toBeGreaterThan(230);
    expect(lb).toBe(255);
  });
});
