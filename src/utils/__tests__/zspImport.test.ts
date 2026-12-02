import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { STANDARD_TEMPLATES } from '../../data/defaultTemplates';
import {
  convertZspToProject,
  isZspFileName,
  parseZspBytes,
  readImageDimensionsFromBytes,
} from '../zspImport';

function encodeIso88591(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

/** Erzeugt einen minimalen gültigen PNG-Header mit vorgegebenen Pixelmaßen */
function makeMinimalPngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(32);
  // PNG-Signatur
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR Chunk-Länge (13) + "IHDR"
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

const SAMPLE_ZSP_XML = `<?xml version='1.0' encoding='ISO-8859-1'?>
<bundle xmlns:model="www.ist-dresden.de/xmlns/zsplayout/model">
  <declaration>
    <model:variant>
      <scalars name="Ist-Zustand Süd"/>
    </model:variant>
    <model:groundPlan>
      <scalars name="Grundrisse/halle.png" width="1000" height="500" imageScaleFactor="0.5"/>
    </model:groundPlan>
    <model:imageReference>
      <scalars centrePoint="x=500.0,y=250.0" width="1000.0" height="500.0"/>
    </model:imageReference>
    <model:imageFile>
      <scalars file="Grundrisse/halle.png" width="2000" height="1000"/>
    </model:imageFile>

    <!-- Zu ignorierende Elemente -->
    <model:linkNode><scalars centrePoint="x=10,y=10"/></model:linkNode>
    <model:route><scalars name="Route 1"/></model:route>
    <model:routeSection><scalars name="Abschnitt 1"/></model:routeSection>
    <model:employee><scalars name="Max Mustermann"/></model:employee>

    <!-- Dummy-Element (muss samt nodeShape verworfen werden) -->
    <model:inventory>
      <scalars name="Dummy" dummy="true" centrePoint="x=50,y=50" width="20" height="20"/>
    </model:inventory>
    <model:nodeShape>
      <scalars name="Dummy-Shape" centrePoint="x=50,y=50" width="20" height="20"/>
    </model:nodeShape>

    <!-- FOS-Regal 120x50 (60x25 ZSP-Einheiten bei 20 mm/E), um 90° gedreht: 25x60 -->
    <model:inventory>
      <scalars name="FOS-Regal" palette="inventory" centrePoint="x=100.0,y=200.0" width="25" height="60" transform="a=-90" inventoryFreeType="FOS-Regal"/>
    </model:inventory>
    <model:nodeShape>
      <scalars name="Regal-0" palette="inventory" centrePoint="x=100.0,y=200.0" width="25" height="60"/>
    </model:nodeShape>
    <model:textarea>
      <scalars centrePoint="x=100.2,y=199.8"/>
      <text>85591 - 50</text>
    </model:textarea>

    <!-- Transportmittel: Bügelwagen (1220x570 mm = 61 x 28.5 Einheiten) -->
    <model:cart>
      <scalars name="Bügelwagen" palette="cart" centrePoint="x=300,y=150" width="61" height="28.5" transform="a=450"/>
    </model:cart>

    <!-- Individuelles Sonderobjekt außerhalb der Toleranz mit AFF-0 -->
    <model:inventory>
      <scalars name="Sonderanlage" palette="inventory" centrePoint="x=400,y=300" width="220" height="140" transform="a=0" inventoryFreeType="Sonderanlage X"/>
    </model:inventory>
    <model:nodeShape>
      <scalars name="Body-0" palette="inventory" centrePoint="x=400,y=280" width="220" height="100"/>
    </model:nodeShape>
    <model:nodeShape>
      <scalars name="AFF-0" palette="workingFreeArea" centrePoint="x=400,y=350" width="220" height="40"/>
    </model:nodeShape>

    <!-- Zweite Variante -->
    <model:variant>
      <scalars name="Soll-Planung"/>
    </model:variant>
    <model:cart>
      <scalars name="Rollbehälter RBeh" palette="cart" centrePoint="x=120,y=80" width="64" height="50" transform="a=180"/>
    </model:cart>
  </declaration>
</bundle>`;

describe('zspImport', () => {
  it('erkennt .zsplayout- und .zip-Dateinamen zuverlässig', () => {
    expect(isZspFileName('Stuetzpunkt.zsplayout')).toBe(true);
    expect(isZspFileName('export_2026.ZIP')).toBe(true);
    expect(isZspFileName('plan.layouter')).toBe(false);
    expect(isZspFileName('bib.layouter-bib')).toBe(false);
  });

  it('liest PNG-Dimensionen direkt aus den Header-Bytes', () => {
    const png = makeMinimalPngHeader(2480, 1754);
    expect(readImageDimensionsFromBytes(png)).toEqual({ width: 2480, height: 1754 });
  });

  it('parst unkomprimiertes ISO-8859-1 XML korrekt inkl. Umlauten, Varianten, Labels und Filterung', async () => {
    const rawBytes = encodeIso88591(SAMPLE_ZSP_XML);
    const parsed = await parseZspBytes(rawBytes, 'TestStandort2026.zsplayout');

    expect(parsed.containerKind).toBe('raw-xml');
    expect(parsed.projectName).toBe('TestStandort2026');
    expect(parsed.variants).toHaveLength(2);
    expect(parsed.variants[0].name).toBe('Ist-Zustand Süd');
    expect(parsed.variants[1].name).toBe('Soll-Planung');

    // Dummy, linkNode, route, routeSection, employee wurden verworfen -> 3 echte Items in Var 1
    expect(parsed.variants[0].inventories).toHaveLength(3);
    expect(parsed.variants[0].inventories[0].label).toBe('85591 - 50');
    expect(parsed.variants[0].inventories[0].rotation).toBe(270); // -90 -> 270
    expect(parsed.variants[0].inventories[1].name).toBe('Bügelwagen');
    expect(parsed.variants[0].inventories[1].rotation).toBe(90); // 450 -> 90
  });

  it('entpackt verschachtelte Export-.zip mit gepackter .zsplayout und Grundriss-Bild', async () => {
    const innerZip = new JSZip();
    innerZip.file('Musterhalle.zsplayout', encodeIso88591(SAMPLE_ZSP_XML));
    const packedZsp = await innerZip.generateAsync({ type: 'uint8array' });

    const outerZip = new JSZip();
    outerZip.file('Musterhalle.zsplayout', packedZsp);
    outerZip.file('Grundrisse/halle.png', makeMinimalPngHeader(2048, 1024));
    const exportZipBytes = await outerZip.generateAsync({ type: 'uint8array' });

    const parsed = await parseZspBytes(exportZipBytes, 'Musterhalle_Export.zip');
    expect(parsed.containerKind).toBe('export-zip');
    expect(parsed.projectName).toBe('Musterhalle');
    expect(parsed.matchedArchiveImage).not.toBeNull();
    expect(parsed.matchedArchiveImage?.fullName).toBe('Grundrisse/halle.png');
    expect(parsed.matchedArchiveImage?.widthPx).toBe(2048);
    expect(parsed.matchedArchiveImage?.heightPx).toBe(1024);
    expect(parsed.matchedArchiveImage?.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('konvertiert Varianten, Layer-Baum, Koordinaten, Grundriss-Transform und Bibliotheks-Matches', async () => {
    const innerZip = new JSZip();
    innerZip.file('Musterhalle.zsplayout', encodeIso88591(SAMPLE_ZSP_XML));
    const packedZsp = await innerZip.generateAsync({ type: 'uint8array' });

    const outerZip = new JSZip();
    outerZip.file('Musterhalle.zsplayout', packedZsp);
    outerZip.file('Grundrisse/halle.png', makeMinimalPngHeader(2000, 1000));
    const exportZipBytes = await outerZip.generateAsync({ type: 'uint8array' });

    const parsed = await parseZspBytes(exportZipBytes, 'Musterhalle_Export.zip');
    const { project, stats } = convertZspToProject(parsed, STANDARD_TEMPLATES, {
      scaleMmPerUnit: 20,
      toleranceMm: 80,
    });

    expect(project.fileType).toBe('layouter-project');
    expect(project.version).toBe('2.1.0');

    // Grundriss-Transform: pxPerMm = 1 / (20 * 0.5) = 0.1, offsetX = (500 - 500)*20 = 0
    expect(project.floorPlan.mode).toBe('import');
    expect(project.floorPlan.pxPerMm).toBeCloseTo(0.1, 8);
    expect(project.floorPlan.offsetX).toBe(0);
    expect(project.floorPlan.offsetY).toBe(0);

    // Layer-Baum: 1 Floorplan + 2 Varianten * (1 Variant + 5 Sublayer) = 13 Layer
    expect(project.layers).toHaveLength(13);
    const variantLayers = project.layers.filter((l) => l.type === 'variant');
    expect(variantLayers).toHaveLength(2);
    expect(variantLayers[0].visible).toBe(true);
    expect(variantLayers[0].collapsed).toBe(false);
    expect(variantLayers[1].visible).toBe(false);
    expect(variantLayers[1].collapsed).toBe(true);

    // 4 Items gesamt (3 in Var 1, 1 in Var 2)
    expect(stats.totalItems).toBe(4);
    expect(project.items).toHaveLength(4);

    // Item 0: FOS-Regal (25x60 ZSP -> 500x1200 mm -> 90°-Match auf FOS-Regal 120x50!)
    const fosItem = project.items[0];
    expect(fosItem.layerId).toBe('layer-furniture');
    expect(fosItem.x).toBe(2000);
    expect(fosItem.y).toBe(4000);
    expect(fosItem.label).toBe('85591 - 50');
    expect(fosItem.rotation).toBe(0); // (270 + 90) % 360 = 0
    const fosTpl = project.embeddedTemplates[fosItem.templateId];
    expect(fosTpl.name.toLowerCase()).toContain('fos');

    // Item 1: Bügelwagen -> mobile-Layer + Transportmittel-Match
    const cartItem = project.items[1];
    expect(cartItem.layerId).toBe('layer-mobile');
    const cartTpl = project.embeddedTemplates[cartItem.templateId];
    expect(cartTpl.category).toBe('Transportmittel');

    // Item 2: Sonderanlage -> Fallback-Template mit AFF-0 als clearance (#fef9c3 / #ca8a04)
    const fallbackItem = project.items[2];
    const fallbackTpl = project.embeddedTemplates[fallbackItem.templateId];
    expect(fallbackTpl.name).toBe('Sonderanlage X');
    const clearancePart = fallbackTpl.parts.find((p) => p.role === 'clearance');
    expect(clearancePart).toBeDefined();
    expect(clearancePart?.fill).toBe('#fef9c3');
    expect(clearancePart?.stroke).toBe('#ca8a04');
    expect(stats.fallbackItems).toBe(1);
    expect(stats.matchedItems).toBe(3);
  });

  it('importiert gezeichneten Vektor-Grundriss (<model:groundPlanLayer>) inkl. Wänden, Türen (mit r=h), Fenstern, Texten und r=v-Möbeln', async () => {
    const vectorZspXml = `<?xml version='1.0' encoding='ISO-8859-1'?>
<bundle xmlns:model="www.ist-dresden.de/xmlns/zsplayout/model">
  <declaration>
    <model:variant>
      <scalars name="Basisvariante Erding_vorn"/>
    </model:variant>
    <model:groundPlan>
      <scalars name="Etagengrundriss1" width="1325.0" height="580.0" imageScaleFactor="1.0"/>
    </model:groundPlan>
    <model:groundPlanLayer>
      <scalars name="Grundrisse" visible="true" layerType="0"/>
    </model:groundPlanLayer>
    <model:nodeShape>
      <scalars resize="true" transform="" typeset="framed" centrePoint="x=637.5,y=290.0" width="1275.0" height="580.0" nodeShapeType="0"/>
    </model:nodeShape>
    <model:gndDoor>
      <scalars name="Tür" transform="r=h" centrePoint="x=1250.0,y=330.0" width="50.0" height="50.0"/>
    </model:gndDoor>
    <model:gndWindow>
      <scalars name="Fenster" transform="" centrePoint="x=50.0,y=150.0" width="5.0" height="100.0"/>
    </model:gndWindow>
    <model:textarea>
      <scalars name="Texteingabefeld" transform="" typeset="framed" centrePoint="x=860.0,y=80.0" width="30.0" height="18.0"/>
      <text>Zoll</text>
    </model:textarea>
    <model:layoutLayer>
      <scalars name="Transportnetzwerk und Möbel" active="true" visible="true" layerType="1"/>
    </model:layoutLayer>
    <model:inventory>
      <scalars name="Arbeitstisch" transform="r=v" palette="inventory" centrePoint="x=200.0,y=200.0" width="110.0" height="60.0" inventoryType="4"/>
    </model:inventory>
  </declaration>
</bundle>`;

    const parsed = await parseZspBytes(encodeIso88591(vectorZspXml), 'Erding_vorn.zsplayout');
    const { project, stats } = convertZspToProject(parsed, STANDARD_TEMPLATES, {
      scaleMmPerUnit: 20,
      toleranceMm: 80,
    });

    expect(stats.hasVectorFloorPlan).toBe(true);
    expect(stats.vectorShapesCount).toBe(1);
    expect(stats.vectorElementsCount).toBe(2);
    expect(stats.vectorTextsCount).toBe(1);

    // Raum/Wand als freies transparentes Rechteck auf layer-floorplan
    expect(project.polygons).toHaveLength(1);
    expect(project.polygons[0].layerId).toBe('layer-floorplan');
    expect(project.polygons[0].kind).toBe('rect');
    expect(project.polygons[0].width).toBe(25500);
    expect(project.polygons[0].height).toBe(11600);
    expect(project.polygons[0].fill).toBeNull();

    // Grundriss-Text als Annotation auf layer-floorplan
    expect(project.annotations).toHaveLength(1);
    expect(project.annotations[0].layerId).toBe('layer-floorplan');
    expect(project.annotations[0].text).toBe('Zoll');

    // Tür mit r=h -> flipX = true, Template = tpl-bau-tuer-100
    const door = project.items.find((i) => i.templateId === 'tpl-bau-tuer-100');
    expect(door).toBeDefined();
    expect(door?.layerId).toBe('layer-floorplan');
    expect(door?.flipX).toBe(true);
    expect(door?.customWidthMm).toBe(1000);
    expect(door?.customHeightMm).toBe(150);

    // Hochkant-Fenster (5x100 ZSP -> 100x2000 mm) -> rotiert auf +90° mit Länge 2000, Tiefe 100
    const win = project.items.find((i) => i.templateId === 'tpl-bau-fenster-120');
    expect(win).toBeDefined();
    expect(win?.layerId).toBe('layer-floorplan');
    expect(win?.customWidthMm).toBe(2000);
    expect(win?.customHeightMm).toBe(100);
    expect(win?.rotation).toBe(90);

    // Möbel mit r=v -> flipY = true (oder bei 90°-Match flipX)
    const invItem = project.items.find((i) => i.layerId === 'layer-furniture');
    expect(invItem).toBeDefined();
    expect(Boolean(invItem?.flipX || invItem?.flipY)).toBe(true);
  });
});
