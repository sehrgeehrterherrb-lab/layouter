import JSZip from 'jszip';
import type {
  Annotation,
  EquipmentTemplate,
  FreePolygon,
  Layer,
  PlacedItem,
  Project,
  ShapePart,
} from '../types/layout';
import { centerPartsOnBody } from './geometry';
import { ROOT_FLOORPLAN_LAYER_ID } from './layerTree';

export const DEFAULT_ZSP_SCALE_MM_PER_UNIT = 20;
export const DEFAULT_ZSP_TOLERANCE_MM = 80;

export interface ZspSubShape {
  name: string;
  palette: string;
  centreX: number;
  centreY: number;
  width: number;
  height: number;
}

export interface ZspInventoryItem {
  tagName: 'inventory' | 'cart';
  name: string;
  palette: string;
  centreX: number;
  centreY: number;
  width: number;
  height: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  inventoryType: string;
  inventoryFreeType: string;
  subShapes: ZspSubShape[];
  label: string;
}

export interface ZspGroundShape {
  name: string;
  palette: string;
  typeset: string;
  centreX: number;
  centreY: number;
  width: number;
  height: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export interface ZspGroundElement {
  kind: 'door' | 'window' | 'column';
  name: string;
  centreX: number;
  centreY: number;
  width: number;
  height: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export interface ZspGroundText {
  centreX: number;
  centreY: number;
  width: number;
  height: number;
  rotation: number;
  text: string;
}

export interface ZspGroundPlan {
  name: string;
  width: number;
  height: number;
  imageScaleFactor: number;
}

export interface ZspImageRef {
  centreX: number;
  centreY: number;
  width: number;
  height: number;
}

export interface ZspImageFile {
  file: string;
  width: number;
  height: number;
}

export interface ZspTextArea {
  centreX: number;
  centreY: number;
  text: string;
}

export interface ZspParsedVariant {
  name: string;
  groundPlan: ZspGroundPlan | null;
  imageRef: ZspImageRef | null;
  imageFile: ZspImageFile | null;
  groundShapes: ZspGroundShape[];
  groundElements: ZspGroundElement[];
  groundTexts: ZspGroundText[];
  inventories: ZspInventoryItem[];
  textAreas: ZspTextArea[];
}

export interface ZspArchiveImage {
  fullName: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
}

export interface ZspParsedDocument {
  projectName: string;
  sourceFileName: string;
  containerKind: 'export-zip' | 'packed-zsplayout' | 'raw-xml';
  variants: ZspParsedVariant[];
  referencedImageName: string;
  matchedArchiveImage: ZspArchiveImage | null;
  archiveImages: ZspArchiveImage[];
}

export interface ZspImportOptions {
  scaleMmPerUnit: number;
  toleranceMm: number;
  location?: string;
  author?: string;
  overrideImage?: {
    dataUrl: string;
    widthPx: number;
    heightPx: number;
    fileName?: string;
  } | null;
}

export interface ZspImportStats {
  variantCount: number;
  variantNames: string[];
  totalItems: number;
  matchedItems: number;
  fallbackItems: number;
  embeddedTemplateCount: number;
  matchBreakdown: { templateName: string; count: number }[];
  hasFloorPlanImage: boolean;
  floorPlanImageName: string | null;
  hasVectorFloorPlan: boolean;
  vectorShapesCount: number;
  vectorElementsCount: number;
  vectorTextsCount: number;
}

export interface ZspImportResult {
  project: Project;
  stats: ZspImportStats;
}

// ---------------------------------------------------------------------------
// Dateinamen- & Binär-Hilfsfunktionen
// ---------------------------------------------------------------------------

export function isZspFileName(filename: string): boolean {
  return /\.(zsplayout|zip)$/i.test(filename.trim());
}

function isZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function stripExtension(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

function getFileExtension(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot).toLowerCase() : '';
}

function getImageMimeType(filename: string): string {
  switch (getFileExtension(filename)) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.bmp':
      return 'image/bmp';
    default:
      return 'image/png';
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Liest Bildabmessungen direkt aus PNG/JPEG/GIF/BMP/WebP-Headern (funktioniert synchron
 * sowohl im Browser als auch in Node/Vitest ohne DOM-Image-Decoding).
 */
export function readImageDimensionsFromBytes(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16, height@20 (big-endian)
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      width: view.getUint32(16, false),
      height: view.getUint32(20, false),
    };
  }

  // GIF: GIF87a / GIF89a, width@6, height@8 (little-endian)
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      width: view.getUint16(6, true),
      height: view.getUint16(8, true),
    };
  }

  // BMP: BM, width@18, height@22 (signed little-endian)
  if (bytes[0] === 0x42 && bytes[1] === 0x4d && bytes.length >= 26) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      width: Math.abs(view.getInt32(18, true)),
      height: Math.abs(view.getInt32(22, true)),
    };
  }

  // JPEG: FF D8 ... SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      const len = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (len < 2) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 8 < bytes.length) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        return { width, height };
      }
      offset += 2 + len;
    }
  }

  return null;
}

function decodeIso88591(bytes: Uint8Array): string {
  try {
    return new TextDecoder('iso-8859-1').decode(bytes);
  } catch {
    // Manueller Latin-1-Fallback (Codepoints 0x00..0xFF entsprechen direkt Unicode)
    let out = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      out += String.fromCharCode(...chunk);
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Leichtgewichtiger, deterministischer XML-Parser (Browser & Vitest/Node)
// ---------------------------------------------------------------------------

interface XmlElementNode {
  tagName: string;
  localName: string;
  attributes: Record<string, string>;
  children: XmlElementNode[];
  text: string;
}

function decodeXmlEntities(raw: string): string {
  return raw.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g,
    (match, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default:
          if (entity.startsWith('#x') || entity.startsWith('#X')) {
            const cp = parseInt(entity.slice(2), 16);
            return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
          }
          if (entity.startsWith('#')) {
            const cp = parseInt(entity.slice(1), 10);
            return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
          }
          return match;
      }
    },
  );
}

function parseXmlTree(xml: string): XmlElementNode | null {
  const root: XmlElementNode = {
    tagName: '#root',
    localName: '#root',
    attributes: {},
    children: [],
    text: '',
  };
  const stack: XmlElementNode[] = [root];
  const len = xml.length;
  let pos = 0;

  while (pos < len) {
    const lt = xml.indexOf('<', pos);
    if (lt === -1) {
      if (stack.length > 1) {
        stack[stack.length - 1].text += decodeXmlEntities(xml.slice(pos));
      }
      break;
    }

    if (lt > pos && stack.length > 1) {
      stack[stack.length - 1].text += decodeXmlEntities(xml.slice(pos, lt));
    }

    // Kommentar <!-- ... -->
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      if (end === -1) break;
      pos = end + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (end === -1) break;
      if (stack.length > 1) {
        stack[stack.length - 1].text += xml.slice(lt + 9, end);
      }
      pos = end + 3;
      continue;
    }

    // Processing instruction <? ... ?> oder DOCTYPE <! ... >
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      if (end === -1) break;
      pos = end + 2;
      continue;
    }
    if (xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2);
      if (end === -1) break;
      pos = end + 1;
      continue;
    }

    // Schließendes Tag </...>
    if (xml[lt + 1] === '/') {
      const gt = xml.indexOf('>', lt + 2);
      if (gt === -1) break;
      if (stack.length > 1) {
        stack.pop();
      }
      pos = gt + 1;
      continue;
    }

    // Öffnendes oder selbstschließendes Tag
    let cursor = lt + 1;
    while (cursor < len && !/[\s/>]/.test(xml[cursor])) {
      cursor++;
    }
    const tagName = xml.slice(lt + 1, cursor);
    if (!tagName) {
      pos = lt + 1;
      continue;
    }
    const colonIdx = tagName.indexOf(':');
    const localName = colonIdx >= 0 ? tagName.slice(colonIdx + 1) : tagName;

    const attributes: Record<string, string> = {};
    let selfClosing = false;

    while (cursor < len) {
      while (cursor < len && /\s/.test(xml[cursor])) cursor++;
      if (cursor >= len) break;
      if (xml[cursor] === '>') {
        cursor++;
        break;
      }
      if (xml[cursor] === '/' && xml[cursor + 1] === '>') {
        selfClosing = true;
        cursor += 2;
        break;
      }

      // Attributname lesen
      const attrStart = cursor;
      while (cursor < len && !/[\s=/>]/.test(xml[cursor])) cursor++;
      const attrName = xml.slice(attrStart, cursor);
      while (cursor < len && /\s/.test(xml[cursor])) cursor++;

      let attrValue = '';
      if (xml[cursor] === '=') {
        cursor++;
        while (cursor < len && /\s/.test(xml[cursor])) cursor++;
        const quote = xml[cursor];
        if (quote === '"' || quote === "'") {
          cursor++;
          const valStart = cursor;
          const valEnd = xml.indexOf(quote, cursor);
          if (valEnd === -1) {
            attrValue = decodeXmlEntities(xml.slice(valStart));
            cursor = len;
          } else {
            attrValue = decodeXmlEntities(xml.slice(valStart, valEnd));
            cursor = valEnd + 1;
          }
        } else {
          const valStart = cursor;
          while (cursor < len && !/[\s/>]/.test(xml[cursor])) cursor++;
          attrValue = decodeXmlEntities(xml.slice(valStart, cursor));
        }
      }

      if (attrName) {
        attributes[attrName] = attrValue;
      }
    }

    const elem: XmlElementNode = {
      tagName,
      localName,
      attributes,
      children: [],
      text: '',
    };
    stack[stack.length - 1].children.push(elem);
    if (!selfClosing) {
      stack.push(elem);
    }
    pos = cursor;
  }

  return root.children[0] ?? null;
}

function findChildByLocalName(
  node: XmlElementNode,
  localName: string,
): XmlElementNode | null {
  return node.children.find((c) => c.localName === localName) ?? null;
}

function getScalarAttr(
  node: XmlElementNode,
  scalars: XmlElementNode | null,
  attrName: string,
): string {
  if (scalars && scalars.attributes[attrName] !== undefined) {
    return scalars.attributes[attrName];
  }
  return node.attributes[attrName] ?? '';
}

function parseDouble(raw: string, fallback = 0): number {
  if (!raw) return fallback;
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function parseCentrePoint(raw: string): { x: number; y: number } {
  if (!raw) return { x: 0, y: 0 };
  const mx = /x\s*=\s*([-+]?\d+(?:[.,]\d+)?)/i.exec(raw);
  const my = /y\s*=\s*([-+]?\d+(?:[.,]\d+)?)/i.exec(raw);
  return {
    x: mx ? parseDouble(mx[1], 0) : 0,
    y: my ? parseDouble(my[1], 0) : 0,
  };
}

function parseTransform(transformRaw: string): {
  rotation: number;
  flipX: boolean;
  flipY: boolean;
} {
  if (!transformRaw) return { rotation: 0, flipX: false, flipY: false };
  const angleMatch = /a\s*=\s*([-+]?\d+(?:[.,]\d+)?)/i.exec(transformRaw);
  const angle = angleMatch ? parseDouble(angleMatch[1], 0) : 0;
  const rotation = ((Math.round(angle) % 360) + 360) % 360;
  const refMatch = /r\s*=\s*([hv]+)/i.exec(transformRaw);
  const refFlags = refMatch ? refMatch[1].toLowerCase() : '';
  return {
    rotation,
    flipX: refFlags.includes('h'),
    flipY: refFlags.includes('v'),
  };
}

// ---------------------------------------------------------------------------
// Schritt 1 & 2: Container entpacken + ZSP-XML parsen
// ---------------------------------------------------------------------------

export async function parseZspBytes(
  bytes: Uint8Array,
  sourceFileName: string,
): Promise<ZspParsedDocument> {
  let xmlContent = '';
  let projectName = stripExtension(sourceFileName);
  let containerKind: ZspParsedDocument['containerKind'] = 'raw-xml';
  const archiveImages: ZspArchiveImage[] = [];

  if (isZipSignature(bytes)) {
    const outerZip = await JSZip.loadAsync(bytes);
    const entries = Object.values(outerZip.files).filter((f) => !f.dir);

    let zspEntry = entries.find((f) => /\.(zsplayout|xml)$/i.test(f.name));
    if (!zspEntry) {
      zspEntry = entries.find((f) => !/\.(png|jpg|jpeg|webp|bmp|gif)$/i.test(f.name));
    }
    if (!zspEntry) {
      throw new Error(`Das Archiv „${sourceFileName}“ enthält keine lesbare .zsplayout-Datei.`);
    }

    const zspBaseName = zspEntry.name.split('/').pop() ?? zspEntry.name;
    projectName = stripExtension(zspBaseName);

    const innerBytes = await zspEntry.async('uint8array');
    if (isZipSignature(innerBytes)) {
      containerKind = 'export-zip';
      const innerZip = await JSZip.loadAsync(innerBytes);
      const innerEntries = Object.values(innerZip.files).filter((f) => !f.dir);
      const innerXmlEntry =
        innerEntries.find((f) => /\.(zsplayout|xml)$/i.test(f.name)) ?? innerEntries[0];
      if (!innerXmlEntry) {
        throw new Error('Die verschachtelte .zsplayout-Datei im ZIP-Archiv ist leer.');
      }
      const xmlBytes = await innerXmlEntry.async('uint8array');
      xmlContent = decodeIso88591(xmlBytes);
    } else {
      const hasImages = entries.some((f) => /\.(png|jpg|jpeg|webp|bmp|gif)$/i.test(f.name));
      containerKind = hasImages || /\.zip$/i.test(sourceFileName) ? 'export-zip' : 'packed-zsplayout';
      xmlContent = decodeIso88591(innerBytes);
    }

    for (const entry of entries) {
      if (!/\.(png|jpg|jpeg|webp|bmp|gif)$/i.test(entry.name)) continue;
      const imgBytes = await entry.async('uint8array');
      if (imgBytes.length === 0) continue;
      const normPath = entry.name.replace(/\\/g, '/');
      const fileName = normPath.split('/').pop() ?? normPath;
      const mimeType = getImageMimeType(fileName);
      const dims = readImageDimensionsFromBytes(imgBytes);
      archiveImages.push({
        fullName: normPath,
        fileName,
        mimeType,
        dataUrl: `data:${mimeType};base64,${bytesToBase64(imgBytes)}`,
        widthPx: dims?.width ?? 0,
        heightPx: dims?.height ?? 0,
      });
    }
  } else {
    containerKind = 'raw-xml';
    xmlContent = decodeIso88591(bytes);
  }

  const root = parseXmlTree(xmlContent);
  if (!root || root.localName !== 'bundle') {
    throw new Error('Ungültige .zsplayout-Struktur: Wurzelelement <bundle> nicht gefunden.');
  }

  const declNode = findChildByLocalName(root, 'declaration');
  if (!declNode) {
    throw new Error('Ungültige .zsplayout-Struktur: <declaration> nicht gefunden.');
  }

  const variants: ZspParsedVariant[] = [];
  let currentVariant: ZspParsedVariant | null = null;
  let lastInventory: ZspInventoryItem | null = null;
  let inGroundPlanLayer = false;

  for (const node of declNode.children) {
    const localName = node.localName;
    const scalars = findChildByLocalName(node, 'scalars');

    if (localName === 'variant') {
      const rawName = getScalarAttr(node, scalars, 'name').trim();
      currentVariant = {
        name: rawName || `Variante ${variants.length + 1}`,
        groundPlan: null,
        imageRef: null,
        imageFile: null,
        groundShapes: [],
        groundElements: [],
        groundTexts: [],
        inventories: [],
        textAreas: [],
      };
      variants.push(currentVariant);
      lastInventory = null;
      inGroundPlanLayer = false;
      continue;
    }

    if (!currentVariant) continue;

    switch (localName) {
      case 'groundPlan': {
        lastInventory = null;
        currentVariant.groundPlan = {
          name: getScalarAttr(node, scalars, 'name'),
          width: parseDouble(getScalarAttr(node, scalars, 'width'), 0),
          height: parseDouble(getScalarAttr(node, scalars, 'height'), 0),
          imageScaleFactor: parseDouble(getScalarAttr(node, scalars, 'imageScaleFactor'), 1.0) || 1.0,
        };
        break;
      }
      case 'groundPlanLayer': {
        lastInventory = null;
        inGroundPlanLayer = true;
        break;
      }
      case 'layoutLayer':
      case 'layout': {
        lastInventory = null;
        inGroundPlanLayer = false;
        break;
      }
      case 'imageReference': {
        lastInventory = null;
        const cp = parseCentrePoint(getScalarAttr(node, scalars, 'centrePoint'));
        currentVariant.imageRef = {
          centreX: cp.x,
          centreY: cp.y,
          width: parseDouble(getScalarAttr(node, scalars, 'width'), 0),
          height: parseDouble(getScalarAttr(node, scalars, 'height'), 0),
        };
        break;
      }
      case 'imageFile': {
        lastInventory = null;
        currentVariant.imageFile = {
          file: getScalarAttr(node, scalars, 'file'),
          width: parseDouble(getScalarAttr(node, scalars, 'width'), 0),
          height: parseDouble(getScalarAttr(node, scalars, 'height'), 0),
        };
        break;
      }
      case 'gndDoor':
      case 'gndWindow':
      case 'gndColumn': {
        lastInventory = null;
        const cp = parseCentrePoint(getScalarAttr(node, scalars, 'centrePoint'));
        const tf = parseTransform(getScalarAttr(node, scalars, 'transform'));
        const kind =
          localName === 'gndDoor'
            ? 'door'
            : localName === 'gndWindow'
              ? 'window'
              : 'column';
        currentVariant.groundElements.push({
          kind,
          name: getScalarAttr(node, scalars, 'name'),
          centreX: cp.x,
          centreY: cp.y,
          width: parseDouble(getScalarAttr(node, scalars, 'width'), 0),
          height: parseDouble(getScalarAttr(node, scalars, 'height'), 0),
          rotation: tf.rotation,
          flipX: tf.flipX,
          flipY: tf.flipY,
        });
        break;
      }
      case 'inventory':
      case 'cart': {
        const isDummy = getScalarAttr(node, scalars, 'dummy').toLowerCase() === 'true';
        if (isDummy) {
          lastInventory = null;
          break;
        }
        const cp = parseCentrePoint(getScalarAttr(node, scalars, 'centrePoint'));
        const tf = parseTransform(getScalarAttr(node, scalars, 'transform'));
        const objName = getScalarAttr(node, scalars, 'name');
        const inv: ZspInventoryItem = {
          tagName: localName,
          name: objName,
          palette: getScalarAttr(node, scalars, 'palette'),
          centreX: cp.x,
          centreY: cp.y,
          width: parseDouble(getScalarAttr(node, scalars, 'width'), 0),
          height: parseDouble(getScalarAttr(node, scalars, 'height'), 0),
          rotation: tf.rotation,
          flipX: tf.flipX,
          flipY: tf.flipY,
          inventoryType: getScalarAttr(node, scalars, 'inventoryType'),
          inventoryFreeType: getScalarAttr(node, scalars, 'inventoryFreeType'),
          subShapes: [],
          label: objName,
        };
        currentVariant.inventories.push(inv);
        lastInventory = inv;
        break;
      }
      case 'nodeShape': {
        const cp = parseCentrePoint(getScalarAttr(node, scalars, 'centrePoint'));
        const w = parseDouble(getScalarAttr(node, scalars, 'width'), 0);
        const h = parseDouble(getScalarAttr(node, scalars, 'height'), 0);
        if (lastInventory) {
          lastInventory.subShapes.push({
            name: getScalarAttr(node, scalars, 'name'),
            palette: getScalarAttr(node, scalars, 'palette'),
            centreX: cp.x,
            centreY: cp.y,
            width: w,
            height: h,
          });
        } else if (inGroundPlanLayer && w > 0 && h > 0) {
          const tf = parseTransform(getScalarAttr(node, scalars, 'transform'));
          currentVariant.groundShapes.push({
            name: getScalarAttr(node, scalars, 'name'),
            palette: getScalarAttr(node, scalars, 'palette'),
            typeset: getScalarAttr(node, scalars, 'typeset'),
            centreX: cp.x,
            centreY: cp.y,
            width: w,
            height: h,
            rotation: tf.rotation,
            flipX: tf.flipX,
            flipY: tf.flipY,
          });
        }
        break;
      }
      case 'textarea': {
        lastInventory = null;
        const cp = parseCentrePoint(getScalarAttr(node, scalars, 'centrePoint'));
        const textNode = findChildByLocalName(node, 'text');
        const text = (textNode?.text ?? node.text ?? '').trim();
        if (inGroundPlanLayer && text.length > 0) {
          const tf = parseTransform(getScalarAttr(node, scalars, 'transform'));
          currentVariant.groundTexts.push({
            centreX: cp.x,
            centreY: cp.y,
            width: parseDouble(getScalarAttr(node, scalars, 'width'), 0),
            height: parseDouble(getScalarAttr(node, scalars, 'height'), 0),
            rotation: tf.rotation,
            text,
          });
        } else {
          currentVariant.textAreas.push({
            centreX: cp.x,
            centreY: cp.y,
            text,
          });
        }
        break;
      }
      default:
        // linkNode, route, routeSection, employee etc. bewusst ignorieren
        lastInventory = null;
        break;
    }
  }

  if (variants.length === 0) {
    throw new Error(`Keine <model:variant>-Einträge in „${sourceFileName}“ gefunden.`);
  }

  // Beschriftungen (<model:textarea>) über Mittelpunkts-Koordinaten zuordnen
  for (const variant of variants) {
    for (const inv of variant.inventories) {
      const matched = variant.textAreas.find(
        (ta) =>
          ta.text.length > 0 &&
          Math.abs(ta.centreX - inv.centreX) < 0.5 &&
          Math.abs(ta.centreY - inv.centreY) < 0.5,
      );
      if (matched) {
        inv.label = matched.text;
      }
    }
  }

  // Verknüpftes Grundrissbild auflösen
  const firstVar = variants[0];
  const referencedImageName =
    firstVar.imageFile?.file?.trim() || firstVar.groundPlan?.name?.trim() || '';

  let matchedArchiveImage: ZspArchiveImage | null = null;
  if (archiveImages.length > 0) {
    const refNorm = referencedImageName.replace(/\\/g, '/').toLowerCase();
    const refBase = refNorm.split('/').pop() ?? refNorm;

    matchedArchiveImage =
      (refNorm
        ? archiveImages.find((img) => img.fullName.toLowerCase() === refNorm)
        : undefined) ??
      (refBase
        ? archiveImages.find((img) => img.fileName.toLowerCase() === refBase)
        : undefined) ??
      archiveImages[0];
  }

  return {
    projectName,
    sourceFileName,
    containerKind,
    variants,
    referencedImageName,
    matchedArchiveImage,
    archiveImages,
  };
}

export async function parseZspFile(file: File): Promise<ZspParsedDocument> {
  const buffer = await file.arrayBuffer();
  return parseZspBytes(new Uint8Array(buffer), file.name);
}

// ---------------------------------------------------------------------------
// Schritt 3–5: Intelligentes Template-Matching & Layouter-Projekt erzeugen
// ---------------------------------------------------------------------------

interface LibraryIndexEntry {
  id: string;
  name: string;
  nameLower: string;
  category: string;
  bodyWidth: number;
  bodyHeight: number;
  bodyCount: number;
  template: EquipmentTemplate;
}

function makeShortId(prefix: string, counter: { value: number }): string {
  counter.value += 1;
  return `${prefix}-${counter.value.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Normalisiert ein Template (inkl. älterer parametrischer Objekte mit widthMm/depthMm)
 * auf das einheitliche `parts[]`-Format und berechnet die reine Body-Bounding-Box.
 */
function normalizeTemplateForEmbedding(tpl: EquipmentTemplate): EquipmentTemplate {
  const raw = tpl as EquipmentTemplate & {
    widthMm?: number;
    depthMm?: number;
    clearanceDepthMm?: number;
    fill?: string;
    stroke?: string;
    clearanceFill?: string;
    clearanceStroke?: string;
  };

  if (Array.isArray(raw.parts) && raw.parts.length > 0) {
    return {
      ...tpl,
      parts: raw.parts.map((p) => ({ ...p })),
    };
  }

  const w = raw.widthMm ?? 1000;
  const d = raw.depthMm ?? 600;
  const parts: ShapePart[] = [
    {
      id: `${tpl.id}-body`,
      kind: 'rect',
      role: 'body',
      x: 0,
      y: 0,
      width: w,
      height: d,
      rotation: 0,
      fill: raw.fill ?? '#cbd5e1',
      stroke: raw.stroke ?? '#334155',
    },
  ];
  if (raw.clearanceDepthMm && raw.clearanceDepthMm > 0) {
    parts.push({
      id: `${tpl.id}-clearance`,
      kind: 'rect',
      role: 'clearance',
      x: 0,
      y: d,
      width: w,
      height: raw.clearanceDepthMm,
      rotation: 0,
      fill: raw.clearanceFill ?? '#fef9c3',
      stroke: raw.clearanceStroke ?? '#ca8a04',
    });
  }

  return {
    id: tpl.id,
    name: tpl.name,
    category: tpl.category,
    scope: tpl.scope ?? 'global',
    resizable: tpl.resizable,
    clearanceScalesWithWidth: tpl.clearanceScalesWithWidth,
    createdAt: tpl.createdAt || new Date().toISOString(),
    parts: centerPartsOnBody(parts),
  };
}

function buildLibraryIndex(templates: EquipmentTemplate[]): LibraryIndexEntry[] {
  const index: LibraryIndexEntry[] = [];

  for (const rawTpl of templates) {
    if (rawTpl.category === 'Bauelemente') continue;
    const tpl = normalizeTemplateForEmbedding(rawTpl);
    const bodyParts = tpl.parts.filter((p) => p.role === 'body');
    if (bodyParts.length === 0) continue;

    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const part of bodyParts) {
      const rot = ((Math.round(part.rotation ?? 0) % 360) + 360) % 360;
      const w = part.width;
      const h = part.height;
      let px1: number;
      let py1: number;
      let px2: number;
      let py2: number;

      if (rot === 90) {
        px1 = part.x - h;
        py1 = part.y;
        px2 = part.x;
        py2 = part.y + w;
      } else if (rot === 180) {
        px1 = part.x - w;
        py1 = part.y - h;
        px2 = part.x;
        py2 = part.y;
      } else if (rot === 270) {
        px1 = part.x;
        py1 = part.y - w;
        px2 = part.x + h;
        py2 = part.y;
      } else {
        px1 = part.x;
        py1 = part.y;
        px2 = part.x + w;
        py2 = part.y + h;
      }

      if (px1 < minX) minX = px1;
      if (py1 < minY) minY = py1;
      if (px2 > maxX) maxX = px2;
      if (py2 > maxY) maxY = py2;
    }

    const bodyWidth = Math.round(maxX - minX);
    const bodyHeight = Math.round(maxY - minY);
    if (bodyWidth <= 0 || bodyHeight <= 0) continue;

    index.push({
      id: tpl.id,
      name: tpl.name,
      nameLower: tpl.name.toLowerCase(),
      category: tpl.category,
      bodyWidth,
      bodyHeight,
      bodyCount: bodyParts.length,
      template: tpl,
    });
  }

  return index;
}

function isClearanceSubShape(sub: ZspSubShape): boolean {
  return sub.palette === 'workingFreeArea' || /^aff/i.test(sub.name);
}

function getZspBodyDimensionsMm(
  inv: ZspInventoryItem,
  scaleMmPerUnit: number,
): { widthMm: number; heightMm: number; shapeCount: number } {
  const bodyShapes = inv.subShapes.filter(
    (s) => !isClearanceSubShape(s) && s.width > 0 && s.height > 0,
  );

  if (bodyShapes.length > 0) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const s of bodyShapes) {
      const x1 = s.centreX - s.width / 2;
      const x2 = s.centreX + s.width / 2;
      const y1 = s.centreY - s.height / 2;
      const y2 = s.centreY + s.height / 2;
      if (x1 < minX) minX = x1;
      if (x2 > maxX) maxX = x2;
      if (y1 < minY) minY = y1;
      if (y2 > maxY) maxY = y2;
    }

    return {
      widthMm: Math.round((maxX - minX) * scaleMmPerUnit),
      heightMm: Math.round((maxY - minY) * scaleMmPerUnit),
      shapeCount: bodyShapes.length,
    };
  }

  return {
    widthMm: Math.round(inv.width * scaleMmPerUnit),
    heightMm: Math.round(inv.height * scaleMmPerUnit),
    shapeCount: 1,
  };
}

function findBestLibraryMatch(
  inv: ZspInventoryItem,
  scaleMmPerUnit: number,
  maxToleranceMm: number,
  libraryIndex: LibraryIndexEntry[],
): { entry: LibraryIndexEntry; extraRotation: 0 | 90 } | null {
  if (libraryIndex.length === 0) return null;

  const isCart = inv.tagName === 'cart' || inv.palette === 'cart';
  const freeType = inv.inventoryFreeType.toLowerCase();
  const nameLow = inv.name.toLowerCase();
  const invType = inv.inventoryType;

  const dims = getZspBodyDimensionsMm(inv, scaleMmPerUnit);
  const zW = dims.widthMm;
  const zH = dims.heightMm;

  let allowedCategories: string[];
  const preferredKeywords: string[] = [];

  if (isCart) {
    allowedCategories = ['Transportmittel'];
    if (/buegel|bügel/.test(nameLow)) preferredKeywords.push('bügelwagen');
    else if (/rbeh/.test(nameLow)) preferredKeywords.push('rbeh');
    else if (/etagen/.test(nameLow)) preferredKeywords.push('etagenwagen');
    else preferredKeywords.push('paketwagen');
  } else if (/regal/.test(freeType) || /regal/.test(nameLow)) {
    allowedCategories = ['Regale', 'Möbel'];
    if (/fos/.test(freeType) || /fos/.test(nameLow)) preferredKeywords.push('fos');
    else preferredKeywords.push('regal');
  } else if (/formblattschrank|aktenschrank|schrank/.test(nameLow)) {
    allowedCategories = ['Möbel', 'Allgemein'];
    preferredKeywords.push('formblattschrank');
  } else if (invType === '14' || /verteilung|zor|pidgeon/.test(nameLow)) {
    allowedCategories = ['Möbel', 'Regale'];
    preferredKeywords.push('verteilregal');
  } else if (
    invType === '4' ||
    /tisch|arbeitsplatz/.test(freeType) ||
    /tisch/.test(nameLow)
  ) {
    allowedCategories = ['Tische', 'Möbel'];
    if (dims.shapeCount >= 3) {
      preferredKeywords.push('u-arbeitstisch', 'gen4', 'klassisch');
    } else if (dims.shapeCount === 2) {
      preferredKeywords.push('gen3', 'l-form');
    } else {
      preferredKeywords.push('tisch');
    }
  } else {
    allowedCategories = ['Möbel', 'Tische', 'Regale', 'Allgemein'];
  }

  let bestEntry: LibraryIndexEntry | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestExtraRot: 0 | 90 = 0;

  for (const entry of libraryIndex) {
    if (!allowedCategories.includes(entry.category)) continue;

    const lW = entry.bodyWidth;
    const lH = entry.bodyHeight;

    const diffDirect = Math.max(Math.abs(zW - lW), Math.abs(zH - lH));
    const diffRotated = Math.max(Math.abs(zW - lH), Math.abs(zH - lW));

    const extraRot: 0 | 90 = diffRotated < diffDirect ? 90 : 0;
    const minDiff = extraRot === 90 ? diffRotated : diffDirect;

    if (minDiff > maxToleranceMm) continue;

    let score =
      Math.abs(zW - (extraRot === 0 ? lW : lH)) +
      Math.abs(zH - (extraRot === 0 ? lH : lW));

    if (preferredKeywords.some((kw) => entry.nameLower.includes(kw))) {
      score -= 40;
    }
    if (entry.bodyCount === dims.shapeCount) {
      score -= 25;
    }

    if (score < bestScore) {
      bestScore = score;
      bestEntry = entry;
      bestExtraRot = extraRot;
    }
  }

  if (!bestEntry) return null;
  return { entry: bestEntry, extraRotation: bestExtraRot };
}

function createFallbackTemplate(
  inv: ZspInventoryItem,
  scaleMmPerUnit: number,
  embeddedTemplates: Record<string, EquipmentTemplate>,
  cache: Map<string, string>,
  nowIso: string,
  idCounter: { value: number },
): string {
  const wMm = Math.max(10, Math.round(inv.width * scaleMmPerUnit));
  const hMm = Math.max(10, Math.round(inv.height * scaleMmPerUnit));

  const title = inv.inventoryFreeType.trim()
    ? inv.inventoryFreeType.trim()
    : inv.inventoryType === '4'
      ? `ZSP-Arbeitstisch (${wMm}x${hMm})`
      : inv.tagName === 'cart'
        ? `ZSP-Wagen (${wMm}x${hMm})`
        : `ZSP-Objekt (${wMm}x${hMm})`;

  const subKey = inv.subShapes
    .map((s) => `${s.palette}:${Math.round(s.width)}x${Math.round(s.height)}`)
    .join(',');
  const cacheKey = `${inv.tagName}|${title}|${wMm}|${hMm}|${subKey}`;
  const existing = cache.get(cacheKey);
  if (existing) return existing;

  const tplId = makeShortId('tpl', idCounter);
  const isCart = inv.tagName === 'cart' || inv.palette === 'cart';
  const category = isCart ? 'Transportmittel' : 'Möbel';
  const fillColor = isCart ? '#bbf7d0' : '#fde68a';
  const strokeColor = isCart ? '#166534' : '#92400e';

  const parts: ShapePart[] = [];

  for (const sub of inv.subShapes) {
    const subW = Math.round(sub.width * scaleMmPerUnit);
    const subH = Math.round(sub.height * scaleMmPerUnit);
    if (subW <= 0 || subH <= 0) continue;

    const relCenterX = (sub.centreX - inv.centreX) * scaleMmPerUnit;
    const relCenterY = (sub.centreY - inv.centreY) * scaleMmPerUnit;
    const partX = Math.round(relCenterX - subW / 2);
    const partY = Math.round(relCenterY - subH / 2);
    const clearance = isClearanceSubShape(sub);

    parts.push({
      id: makeShortId('part', idCounter),
      kind: 'rect',
      role: clearance ? 'clearance' : 'body',
      x: partX,
      y: partY,
      width: subW,
      height: subH,
      rotation: 0,
      fill: clearance ? '#fef9c3' : fillColor,
      stroke: clearance ? '#ca8a04' : strokeColor,
    });
  }

  if (parts.length === 0) {
    parts.push({
      id: makeShortId('part', idCounter),
      kind: 'rect',
      role: 'body',
      x: Math.round(-wMm / 2),
      y: Math.round(-hMm / 2),
      width: wMm,
      height: hMm,
      rotation: 0,
      fill: fillColor,
      stroke: strokeColor,
    });
  }

  embeddedTemplates[tplId] = {
    id: tplId,
    name: title,
    category,
    scope: 'local',
    createdAt: nowIso,
    parts,
  };

  cache.set(cacheKey, tplId);
  return tplId;
}

export function convertZspToProject(
  parsed: ZspParsedDocument,
  libraryTemplates: EquipmentTemplate[],
  options?: Partial<ZspImportOptions>,
): ZspImportResult {
  const scaleMmPerUnit =
    options?.scaleMmPerUnit && options.scaleMmPerUnit > 0
      ? options.scaleMmPerUnit
      : DEFAULT_ZSP_SCALE_MM_PER_UNIT;
  const toleranceMm =
    options?.toleranceMm !== undefined && options.toleranceMm >= 0
      ? options.toleranceMm
      : DEFAULT_ZSP_TOLERANCE_MM;

  const nowIso = new Date().toISOString();
  const idCounter = { value: 0 };
  const libraryIndex = buildLibraryIndex(libraryTemplates);

  const embeddedTemplates: Record<string, EquipmentTemplate> = {};
  const fallbackCache = new Map<string, string>();
  const matchCounts = new Map<string, number>();
  let matchedItems = 0;
  let fallbackItems = 0;

  const layers: Layer[] = [
    {
      id: ROOT_FLOORPLAN_LAYER_ID,
      parentId: null,
      name: 'Grundriss',
      type: 'floorplan',
      visible: true,
      locked: true,
      opacity: 1,
      order: 0,
      collapsed: false,
    },
  ];

  const items: PlacedItem[] = [];
  const polygons: FreePolygon[] = [];
  const annotations: Annotation[] = [];

  // Gezeichneten Vektor-Grundriss (<model:groundPlanLayer>) in Root-Ebene `layer-floorplan` übernehmen
  const structuralById = new Map<string, EquipmentTemplate>();
  for (const t of libraryTemplates) {
    if (t.category === 'Bauelemente') {
      structuralById.set(t.id, normalizeTemplateForEmbedding(t));
    }
  }

  const floorPlanVariant =
    parsed.variants.find(
      (v) =>
        v.groundShapes.length > 0 ||
        v.groundElements.length > 0 ||
        v.groundTexts.length > 0,
    ) ?? null;

  let vectorShapesCount = 0;
  let vectorElementsCount = 0;
  let vectorTextsCount = 0;

  if (floorPlanVariant) {
    for (const shape of floorPlanVariant.groundShapes) {
      const wMm = Math.max(50, Math.round(shape.width * scaleMmPerUnit));
      const hMm = Math.max(50, Math.round(shape.height * scaleMmPerUnit));
      polygons.push({
        id: makeShortId('poly', idCounter),
        layerId: ROOT_FLOORPLAN_LAYER_ID,
        kind: 'rect',
        role: 'body',
        points: [],
        x: Math.round(shape.centreX * scaleMmPerUnit),
        y: Math.round(shape.centreY * scaleMmPerUnit),
        width: wMm,
        height: hMm,
        rotation: shape.rotation,
        closed: true,
        fill: shape.typeset === 'filled' ? '#f1f5f9' : null,
        fillOpacity: shape.typeset === 'filled' ? 0.5 : 0.15,
        stroke: '#334155',
        strokeWidthMm: 140,
      });
      vectorShapesCount += 1;
    }

    for (const el of floorPlanVariant.groundElements) {
      const rawWMm = Math.max(100, Math.round(el.width * scaleMmPerUnit));
      const rawHMm = Math.max(100, Math.round(el.height * scaleMmPerUnit));

      let targetTplId: string | null = null;
      let customWidthMm = rawWMm;
      let customHeightMm = rawHMm;
      let rotation = el.rotation;

      if (el.kind === 'door') {
        const isDouble =
          rawWMm >= 1500 &&
          Math.abs(rawWMm - rawHMm) > 300 &&
          structuralById.has('tpl-bau-doppeltuer-180');
        targetTplId = isDouble ? 'tpl-bau-doppeltuer-180' : 'tpl-bau-tuer-100';
        customWidthMm = Math.max(600, rawWMm);
        customHeightMm = 150;
      } else if (el.kind === 'window') {
        targetTplId = 'tpl-bau-fenster-120';
        if (rawHMm > rawWMm) {
          customWidthMm = Math.max(300, rawHMm);
          customHeightMm = Math.max(100, rawWMm);
          rotation = (rotation + 90) % 360;
        } else {
          customWidthMm = Math.max(300, rawWMm);
          customHeightMm = Math.max(100, rawHMm);
        }
      } else if (el.kind === 'column') {
        targetTplId = 'tpl-bau-saeule-40';
        customWidthMm = Math.max(150, rawWMm);
        customHeightMm = Math.max(150, rawHMm);
      }

      const structuralTpl = targetTplId ? structuralById.get(targetTplId) : undefined;
      if (structuralTpl) {
        if (!embeddedTemplates[structuralTpl.id]) {
          embeddedTemplates[structuralTpl.id] = structuralTpl;
        }
        const floorItem: PlacedItem = {
          id: makeShortId('item', idCounter),
          templateId: structuralTpl.id,
          layerId: ROOT_FLOORPLAN_LAYER_ID,
          x: Math.round(el.centreX * scaleMmPerUnit),
          y: Math.round(el.centreY * scaleMmPerUnit),
          rotation,
          customWidthMm,
          customHeightMm,
        };
        if (el.flipX) floorItem.flipX = true;
        if (el.flipY) floorItem.flipY = true;
        items.push(floorItem);
        vectorElementsCount += 1;
      }
    }

    for (const gt of floorPlanVariant.groundTexts) {
      const text = gt.text.trim();
      if (!text) continue;
      const boxWMm = Math.max(800, Math.round(gt.width * scaleMmPerUnit));
      const boxHMm = Math.round(gt.height * scaleMmPerUnit);
      const fontSizeMm = Math.max(200, Math.min(460, Math.round((boxHMm || 400) * 0.48)));
      annotations.push({
        id: makeShortId('ann', idCounter),
        layerId: ROOT_FLOORPLAN_LAYER_ID,
        kind: 'text',
        text,
        x: Math.round(gt.centreX * scaleMmPerUnit),
        y: Math.round(gt.centreY * scaleMmPerUnit),
        width: boxWMm,
        fontFamily: 'sans',
        fontSizeMm,
        bold: true,
        italic: false,
        align: 'center',
        verticalAlign: 'middle',
        textColor: '#1e293b',
        backgroundColor: null,
        borderColor: null,
        borderWidth: 0,
        rotation: gt.rotation,
      });
      vectorTextsCount += 1;
    }
  }

  parsed.variants.forEach((variant, idx) => {
    const isFirst = idx === 0;
    const variantLayerId = isFirst ? 'layer-variant-1' : makeShortId('layer', idCounter);
    const zonesLayerId = isFirst ? 'layer-zones' : makeShortId('layer', idCounter);
    const mobileLayerId = isFirst ? 'layer-mobile' : makeShortId('layer', idCounter);
    const furnitureLayerId = isFirst ? 'layer-furniture' : makeShortId('layer', idCounter);
    const dimensionsLayerId = isFirst ? 'layer-dimensions' : makeShortId('layer', idCounter);
    const annotationsLayerId = isFirst ? 'layer-annotations' : makeShortId('layer', idCounter);

    layers.push({
      id: variantLayerId,
      parentId: 'layer-floorplan',
      name: variant.name,
      type: 'variant',
      visible: isFirst,
      locked: false,
      opacity: 1,
      order: idx,
      collapsed: !isFirst,
    });

    const subLayers: { id: string; name: string; type: Layer['type']; order: number }[] = [
      { id: zonesLayerId, name: 'Bereiche/Zonen', type: 'zones', order: 1 },
      { id: mobileLayerId, name: 'Transportmittel', type: 'mobile', order: 2 },
      { id: furnitureLayerId, name: 'Betriebsmittel', type: 'furniture', order: 3 },
      { id: dimensionsLayerId, name: 'Maßlinien', type: 'dimensions', order: 4 },
      { id: annotationsLayerId, name: 'Beschriftungen', type: 'annotations', order: 5 },
    ];

    for (const sl of subLayers) {
      layers.push({
        id: sl.id,
        parentId: variantLayerId,
        name: sl.name,
        type: sl.type,
        visible: true,
        locked: false,
        opacity: 1,
        order: sl.order,
        collapsed: false,
      });
    }

    for (const inv of variant.inventories) {
      const isCart = inv.tagName === 'cart' || inv.palette === 'cart';
      const targetLayerId = isCart ? mobileLayerId : furnitureLayerId;

      const match = findBestLibraryMatch(inv, scaleMmPerUnit, toleranceMm, libraryIndex);
      let templateId: string;
      let rotation = inv.rotation;

      if (match) {
        templateId = match.entry.id;
        rotation = (rotation + match.extraRotation) % 360;
        if (!embeddedTemplates[templateId]) {
          embeddedTemplates[templateId] = match.entry.template;
        }
        matchCounts.set(match.entry.name, (matchCounts.get(match.entry.name) ?? 0) + 1);
        matchedItems += 1;
      } else {
        templateId = createFallbackTemplate(
          inv,
          scaleMmPerUnit,
          embeddedTemplates,
          fallbackCache,
          nowIso,
          idCounter,
        );
        fallbackItems += 1;
      }

      const item: PlacedItem = {
        id: makeShortId('item', idCounter),
        templateId,
        layerId: targetLayerId,
        x: Math.round(inv.centreX * scaleMmPerUnit),
        y: Math.round(inv.centreY * scaleMmPerUnit),
        rotation,
      };
      const effFlipX = match?.extraRotation === 90 ? inv.flipY : inv.flipX;
      const effFlipY = match?.extraRotation === 90 ? inv.flipX : inv.flipY;
      if (effFlipX) item.flipX = true;
      if (effFlipY) item.flipY = true;
      if (inv.label.trim()) {
        item.label = inv.label.trim();
      }
      items.push(item);
    }
  });

  // Grundriss-Transformation
  const firstVar = parsed.variants[0];
  const imgScale = firstVar.groundPlan?.imageScaleFactor || 1.0;
  const pxPerMm = Number((1 / (scaleMmPerUnit * imgScale)).toFixed(12));

  let offsetX = 0;
  let offsetY = 0;
  if (firstVar.imageRef) {
    offsetX = Math.round(
      (firstVar.imageRef.centreX - firstVar.imageRef.width / 2) * scaleMmPerUnit,
    );
    offsetY = Math.round(
      (firstVar.imageRef.centreY - firstVar.imageRef.height / 2) * scaleMmPerUnit,
    );
  }

  const chosenImage = options?.overrideImage
    ? {
        dataUrl: options.overrideImage.dataUrl,
        widthPx:
          options.overrideImage.widthPx || Math.round(firstVar.imageFile?.width ?? 0),
        heightPx:
          options.overrideImage.heightPx || Math.round(firstVar.imageFile?.height ?? 0),
        fileName: options.overrideImage.fileName ?? 'Benutzerdefiniertes Bild',
      }
    : parsed.matchedArchiveImage
      ? {
          dataUrl: parsed.matchedArchiveImage.dataUrl,
          widthPx:
            parsed.matchedArchiveImage.widthPx ||
            Math.round(firstVar.imageFile?.width ?? 0),
          heightPx:
            parsed.matchedArchiveImage.heightPx ||
            Math.round(firstVar.imageFile?.height ?? 0),
          fileName: parsed.matchedArchiveImage.fullName,
        }
      : null;

  const defaultLocation = parsed.projectName.replace(/\d+$/, '').trim();

  const project: Project = {
    fileType: 'layouter-project',
    version: '2.1.0',
    meta: {
      name: parsed.projectName,
      location: options?.location?.trim() || defaultLocation || undefined,
      author: options?.author?.trim() || undefined,
      updatedAt: nowIso,
    },
    floorPlan: chosenImage
      ? {
          mode: 'import',
          opacity: 0.85,
          locked: true,
          offsetX,
          offsetY,
          imageDataUrl: chosenImage.dataUrl,
          imageWidthPx: chosenImage.widthPx,
          imageHeightPx: chosenImage.heightPx,
          pxPerMm,
        }
      : {
          mode: 'none',
          opacity: 0.85,
          locked: true,
          offsetX,
          offsetY,
          pxPerMm,
        },
    layers,
    embeddedTemplates,
    items,
    workstations: [],
    zones: {
      cellSizeMm: 200,
      opacity: 0.1,
      visible: true,
      definitions: [],
    },
    dimensions: [],
    annotations,
    polygons,
  };

  const matchBreakdown = Array.from(matchCounts.entries())
    .map(([templateName, count]) => ({ templateName, count }))
    .sort((a, b) => b.count - a.count || a.templateName.localeCompare(b.templateName, 'de'));

  return {
    project,
    stats: {
      variantCount: parsed.variants.length,
      variantNames: parsed.variants.map((v) => v.name),
      totalItems: items.length,
      matchedItems,
      fallbackItems,
      embeddedTemplateCount: Object.keys(embeddedTemplates).length,
      matchBreakdown,
      hasFloorPlanImage: Boolean(chosenImage),
      floorPlanImageName: chosenImage?.fileName ?? null,
      hasVectorFloorPlan:
        vectorShapesCount + vectorElementsCount + vectorTextsCount > 0,
      vectorShapesCount,
      vectorElementsCount,
      vectorTextsCount,
    },
  };
}
