import { describe, expect, it } from 'vitest';
import {
  classifyParsedJsonPayload,
  isExternalFileDrag,
  loadOpenedFile,
} from '../projectFileLoader';

describe('projectFileLoader', () => {
  it('recognizes signed layouter projects', () => {
    const res = classifyParsedJsonPayload({
      fileType: 'layouter-project',
      meta: { name: 'ZSP Test', scaleLabel: '1:100' },
      items: [],
      layers: [],
      floorPlan: {},
    });
    expect(res.kind).toBe('project');
  });

  it('recognizes legacy layouter projects without fileType', () => {
    const res = classifyParsedJsonPayload({
      meta: { name: 'Altprojekt', scaleLabel: '1:100' },
      items: [],
      layers: [],
      floorPlan: {},
    });
    expect(res.kind).toBe('project');
  });

  it('recognizes library payloads (.layouter-bib)', () => {
    const res = classifyParsedJsonPayload({
      fileType: 'layouter-library',
      templates: [{ id: 't1', name: 'Test', category: 'Sonstiges', parts: [] }],
    });
    expect(res.kind).toBe('library');
    if (res.kind === 'library') {
      expect(res.templates).toHaveLength(1);
    }
  });

  it('rejects unknown objects', () => {
    expect(() => classifyParsedJsonPayload({ hello: 'world' })).toThrow();
  });

  it('detects ZSP archives and floorplan images by filename', async () => {
    const zsp = new File(['dummy'], 'halle.zsplayout', { type: 'application/zip' });
    const zspRes = await loadOpenedFile(zsp);
    expect(zspRes.kind).toBe('zsp');

    const pdf = new File(['dummy'], 'grundriss.pdf', { type: 'application/pdf' });
    const pdfRes = await loadOpenedFile(pdf);
    expect(pdfRes.kind).toBe('floorplan-hint');
  });

  it('distinguishes OS file drags from internal panel/template drags', () => {
    expect(
      isExternalFileDrag({ types: ['Files'] }, ['application/x-layouter-panel-id']),
    ).toBe(true);
    expect(
      isExternalFileDrag(
        { types: ['Files', 'application/x-layouter-panel-id'] },
        ['application/x-layouter-panel-id'],
      ),
    ).toBe(false);
    expect(isExternalFileDrag({ types: ['text/plain'] }, [])).toBe(false);
  });
});
