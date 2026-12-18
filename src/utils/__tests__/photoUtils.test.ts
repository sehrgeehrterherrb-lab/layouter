import { describe, expect, it } from 'vitest';
import { computeFitDimensions, computeInitialPhotoSizeMm } from '../photoUtils';

describe('photoUtils', () => {
  it('skaliert große Fotos proportional auf die maximale Kantenlänge herunter', () => {
    expect(computeFitDimensions(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(computeFitDimensions(2000, 4000, 1280)).toEqual({ width: 640, height: 1280 });
    expect(computeFitDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600 });
  });

  it('berechnet sinnvolle initiale Weltmaße in mm unter Beibehaltung des Seitenverhältnisses', () => {
    const land = computeInitialPhotoSizeMm(1600, 800, 3200);
    expect(land).toEqual({ widthMm: 3200, heightMm: 1600 });

    const port = computeInitialPhotoSizeMm(600, 1200, 3200);
    expect(port).toEqual({ widthMm: 1600, heightMm: 3200 });
  });
});
