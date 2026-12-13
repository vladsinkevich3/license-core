/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Экспорт инженерных векторных чертежей и Листа А3 (ЕСКД) в бинарный формат AutoCAD .dwg (AC1024 / AutoCAD 2010–2012).
 * Поддерживает кириллицу в UTF-16LE, кодовую страницу ANSI_1251, слои, цвета ACI, окружности, полилинии, кривые Безье, стрелки и штриховку.
 */

import {
  ACadVersion,
  CadDocument,
  Circle,
  Color,
  Layer,
  Layout,
  Line,
  LwPolyline,
  LwPolylineVertex,
  MeasurementUnits,
  TextEntity,
  TextHorizontalAlignment,
  TextVerticalAlignmentType,
  UnitsType,
  XY,
  XYZ,
} from '@node-projects/acad-ts';
import { extractSvgDimensions } from '../components/EcologyDiagrams';
import { OdaDwgWriter } from './odaDwgWriter';

interface Point2D {
  x: number;
  y: number;
}

interface ParsedSvgTag {
  tag: string;
  attrs: Record<string, string>;
  textContent: string;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(rawAttrs)) !== null) {
    attrs[match[1]] = match[2] ?? match[3] ?? '';
  }
  return attrs;
}

/** Извлекает плоский поток графических примитивов SVG (игнорируя <defs>, <pattern>, <marker>) */
function parseSvgPrimitives(svgString: string): ParsedSvgTag[] {
  // Удаляем <defs>...</defs>, чтобы не рисовать служебные маркеры и паттерны как геометрию
  const cleaned = svgString
    .replace(/<defs\b[^>]*>[\s\S]*?<\/defs>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const results: ParsedSvgTag[] = [];
  const tagRe = /<(text)\b([^>]*)>([\s\S]*?)<\/text>|<(line|rect|circle|polygon|polyline|path)\b([^>]*?)\/?>(?:\s*<\/\4>)?/gi;

  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(cleaned)) !== null) {
    if (match[1]) {
      results.push({
        tag: 'text',
        attrs: parseAttributes(match[2] || ''),
        textContent: decodeXmlEntities(match[3] || ''),
      });
    } else if (match[4]) {
      results.push({
        tag: match[4].toLowerCase(),
        attrs: parseAttributes(match[5] || ''),
        textContent: '',
      });
    }
  }

  return results;
}

function mapHexToAci(colorStr?: string): number {
  if (!colorStr) return 7;
  const c = colorStr.trim().toLowerCase();
  if (c === '#000' || c === '#000000' || c === '#0f172a' || c === '#1e293b') return 7;
  if (c === '#dc2626' || c === '#ef4444' || c === '#b91c1c') return 1; // Red
  if (c === '#d97706' || c === '#f59e0b' || c === '#b45309') return 2; // Yellow/Amber
  if (c === '#16a34a' || c === '#15803d' || c === '#22c55e' || c === '#059669') return 3; // Green
  if (c === '#0891b2' || c === '#06b6d4') return 4; // Cyan
  if (c === '#0284c7' || c === '#2563eb' || c === '#1d4ed8' || c === '#0369a1') return 5; // Blue
  if (c === '#7c3aed' || c === '#9333ea') return 6; // Magenta
  if (c === '#64748b' || c === '#94a3b8' || c === '#475569' || c === '#cbd5e1') return 8; // Gray
  return 7;
}

function parsePointsList(pointsStr: string): Point2D[] {
  const nums = (pointsStr.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number);
  const pts: Point2D[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    if (Number.isFinite(nums[i]) && Number.isFinite(nums[i + 1])) {
      pts.push({ x: nums[i], y: nums[i + 1] });
    }
  }
  return pts;
}

interface ParsedSubpath {
  points: Point2D[];
  closed: boolean;
}

function parseSvgPathData(d: string): ParsedSubpath[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  const subpaths: ParsedSubpath[] = [];
  let current: ParsedSubpath | null = null;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let i = 0;
  let cmd = '';

  const readNum = (): number => {
    const val = parseFloat(tokens[i++] || '0');
    return Number.isFinite(val) ? val : 0;
  };
  const hasMoreNums = (): boolean => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      i++;
      continue;
    }

    switch (cmd) {
      case 'M':
      case 'm': {
        const isRel = cmd === 'm';
        const nx = readNum() + (isRel ? cx : 0);
        const ny = readNum() + (isRel ? cy : 0);
        cx = nx;
        cy = ny;
        sx = nx;
        sy = ny;
        current = { points: [{ x: cx, y: cy }], closed: false };
        subpaths.push(current);
        cmd = isRel ? 'l' : 'L';
        break;
      }
      case 'L':
      case 'l': {
        const isRel = cmd === 'l';
        while (hasMoreNums()) {
          cx = readNum() + (isRel ? cx : 0);
          cy = readNum() + (isRel ? cy : 0);
          if (!current) {
            current = { points: [], closed: false };
            subpaths.push(current);
          }
          current.points.push({ x: cx, y: cy });
        }
        break;
      }
      case 'H':
      case 'h': {
        const isRel = cmd === 'h';
        while (hasMoreNums()) {
          cx = readNum() + (isRel ? cx : 0);
          if (!current) {
            current = { points: [], closed: false };
            subpaths.push(current);
          }
          current.points.push({ x: cx, y: cy });
        }
        break;
      }
      case 'V':
      case 'v': {
        const isRel = cmd === 'v';
        while (hasMoreNums()) {
          cy = readNum() + (isRel ? cy : 0);
          if (!current) {
            current = { points: [], closed: false };
            subpaths.push(current);
          }
          current.points.push({ x: cx, y: cy });
        }
        break;
      }
      case 'Q':
      case 'q': {
        const isRel = cmd === 'q';
        while (hasMoreNums()) {
          const x1 = readNum() + (isRel ? cx : 0);
          const y1 = readNum() + (isRel ? cy : 0);
          const x2 = readNum() + (isRel ? cx : 0);
          const y2 = readNum() + (isRel ? cy : 0);
          if (!current) {
            current = { points: [{ x: cx, y: cy }], closed: false };
            subpaths.push(current);
          }
          const steps = 14;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            current.points.push({
              x: mt * mt * cx + 2 * mt * t * x1 + t * t * x2,
              y: mt * mt * cy + 2 * mt * t * y1 + t * t * y2,
            });
          }
          cx = x2;
          cy = y2;
        }
        break;
      }
      case 'C':
      case 'c': {
        const isRel = cmd === 'c';
        while (hasMoreNums()) {
          const x1 = readNum() + (isRel ? cx : 0);
          const y1 = readNum() + (isRel ? cy : 0);
          const x2 = readNum() + (isRel ? cx : 0);
          const y2 = readNum() + (isRel ? cy : 0);
          const x3 = readNum() + (isRel ? cx : 0);
          const y3 = readNum() + (isRel ? cy : 0);
          if (!current) {
            current = { points: [{ x: cx, y: cy }], closed: false };
            subpaths.push(current);
          }
          const steps = 16;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            current.points.push({
              x: mt ** 3 * cx + 3 * mt ** 2 * t * x1 + 3 * mt * t ** 2 * x2 + t ** 3 * x3,
              y: mt ** 3 * cy + 3 * mt ** 2 * t * y1 + 3 * mt * t ** 2 * y2 + t ** 3 * y3,
            });
          }
          cx = x3;
          cy = y3;
        }
        break;
      }
      case 'Z':
      case 'z': {
        if (current) {
          current.closed = true;
        }
        cx = sx;
        cy = sy;
        cmd = '';
        break;
      }
      default: {
        // Пропуск неизвестных параметров других команд
        while (hasMoreNums()) readNum();
        cmd = '';
        break;
      }
    }
  }

  return subpaths.filter((sp) => sp.points.length >= 2);
}

/** Генерирует штриховку 45° внутри произвольного замкнутого многоугольника (в SVG координатах) */
function computePolygonHatchSegments(
  poly: Point2D[],
  spacing: number
): Array<[Point2D, Point2D]> {
  if (poly.length < 3 || spacing <= 0) return [];
  let minU = Infinity;
  let maxU = -Infinity;
  for (const pt of poly) {
    const u = pt.x + pt.y;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
  }

  const segments: Array<[Point2D, Point2D]> = [];
  for (let c = minU + spacing * 0.5; c < maxU; c += spacing) {
    const hits: Point2D[] = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      const fa = a.x + a.y - c;
      const fb = b.x + b.y - c;
      if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) {
        const t = fa / (fa - fb);
        hits.push({
          x: a.x + t * (b.x - a.x),
          y: a.y + t * (b.y - a.y),
        });
      }
    }
    hits.sort((p1, p2) => p1.x - p2.x);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      segments.push([hits[k], hits[k + 1]]);
    }
  }
  return segments;
}

/** Конвертирует любую инженерную SVG-схему приложения (включая Лист А3 ЕСКД) в бинарный AutoCAD .dwg (AC1024) */
export function buildCourseworkDwgBuffer(
  svgString: string,
  targetWidthMm?: number
): Uint8Array {
  const { width: svgW, height: svgH } = extractSvgDimensions(svgString);
  const sheetWidthMm = targetWidthMm ?? (svgW >= 1500 ? 420 : 297);
  const scale = sheetWidthMm / svgW;
  const sheetHeightMm = +(svgH * scale).toFixed(4);

  const toCadX = (x: number): number => +(x * scale).toFixed(4);
  const toCadY = (y: number): number => +((svgH - y) * scale).toFixed(4);

  const doc = new CadDocument(ACadVersion.AC1024);
  if (doc.header) {
    doc.header.codePage = 'ANSI_1251';
    doc.header.insUnits = UnitsType.Millimeters;
    doc.header.measurementUnits = MeasurementUnits.Metric;
    doc.header.modelSpaceExtMin = new XYZ(0, 0, 0);
    doc.header.modelSpaceExtMax = new XYZ(sheetWidthMm, sheetHeightMm, 0);
    doc.header.modelSpaceLimitsMin = new XY(0, 0);
    doc.header.modelSpaceLimitsMax = new XY(sheetWidthMm, sheetHeightMm);
    doc.header.paperSpaceExtMin = new XYZ(0, 0, 0);
    doc.header.paperSpaceExtMax = new XYZ(sheetWidthMm, sheetHeightMm, 0);
    doc.header.paperSpaceLimitsMin = new XY(0, 0);
    doc.header.paperSpaceLimitsMax = new XY(sheetWidthMm, sheetHeightMm);
  }

  doc.updateCollections(true, true);

  if (doc.modelSpace) {
    let modelLayout = doc.modelSpace.layout;
    if (!modelLayout) {
      modelLayout = new Layout(Layout.modelLayoutName);
      modelLayout.associatedBlock = doc.modelSpace;
    }
    modelLayout.tabOrder = 0;
    modelLayout.minLimits = new XY(0, 0);
    modelLayout.maxLimits = new XY(sheetWidthMm, sheetHeightMm);
    modelLayout.minExtents = new XYZ(0, 0, 0);
    modelLayout.maxExtents = new XYZ(sheetWidthMm, sheetHeightMm, 0);
    doc.layouts?.add(modelLayout);
  }

  if (doc.paperSpace) {
    let paperLayout = doc.paperSpace.layout;
    if (!paperLayout) {
      paperLayout = new Layout(Layout.paperLayoutName);
      paperLayout.associatedBlock = doc.paperSpace;
    }
    paperLayout.tabOrder = 1;
    paperLayout.paperWidth = sheetWidthMm;
    paperLayout.paperHeight = Math.max(1, Math.round(sheetHeightMm));
    paperLayout.minLimits = new XY(0, 0);
    paperLayout.maxLimits = new XY(sheetWidthMm, paperLayout.paperHeight);
    paperLayout.minExtents = new XYZ(0, 0, 0);
    paperLayout.maxExtents = new XYZ(sheetWidthMm, paperLayout.paperHeight, 0);
    paperLayout.updatePaperViewport();
    doc.layouts?.add(paperLayout);
  }

  const activeVPort = doc.vPorts?.tryGetValue('*Active');
  if (activeVPort) {
    activeVPort.center = new XY(sheetWidthMm / 2, sheetHeightMm / 2);
    activeVPort.viewHeight = Math.max(1, sheetHeightMm * 1.05);
    activeVPort.aspectRatio = sheetHeightMm > 0 ? sheetWidthMm / sheetHeightMm : 1.414;
    activeVPort.gridSpacing = new XY(10, 10);
  }

  const contourLayer = new Layer('CONTOUR');
  contourLayer.color = new Color(7);
  const curvesLayer = new Layer('CURVES');
  curvesLayer.color = new Color(5);
  const dashedLayer = new Layer('DASHED');
  dashedLayer.color = new Color(8);
  const hatchLayer = new Layer('HATCH');
  hatchLayer.color = new Color(8);
  const textLayer = new Layer('TEXT');
  textLayer.color = new Color(7);

  doc.layers?.add(contourLayer);
  doc.layers?.add(curvesLayer);
  doc.layers?.add(dashedLayer);
  doc.layers?.add(hatchLayer);
  doc.layers?.add(textLayer);

  const addLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    layer: Layer,
    aciColor = 7
  ) => {
    const line = new Line(
      new XYZ(toCadX(x1), toCadY(y1), 0),
      new XYZ(toCadX(x2), toCadY(y2), 0)
    );
    line.layer = layer;
    line.color = new Color(aciColor);
    doc.entities?.add(line);
  };

  const addArrowhead = (
    tipX: number,
    tipY: number,
    fromX: number,
    fromY: number,
    layer: Layer,
    aciColor = 7
  ) => {
    const dx = tipX - fromX;
    const dy = tipY - fromY;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ux = dx / len;
    const uy = dy / len;
    const arrowLen = Math.min(10, Math.max(5, len * 0.18));
    const spread = 0.32;
    const cosA = Math.cos(spread);
    const sinA = Math.sin(spread);

    const bx1 = tipX - arrowLen * (ux * cosA - uy * sinA);
    const by1 = tipY - arrowLen * (ux * sinA + uy * cosA);
    const bx2 = tipX - arrowLen * (ux * cosA + uy * sinA);
    const by2 = tipY - arrowLen * (-ux * sinA + uy * cosA);

    addLine(tipX, tipY, bx1, by1, layer, aciColor);
    addLine(tipX, tipY, bx2, by2, layer, aciColor);
  };

  const addPolyline = (
    pts: Point2D[],
    closed: boolean,
    layer: Layer,
    aciColor = 7
  ) => {
    if (pts.length < 2) return;
    const poly = new LwPolyline();
    poly.isClosed = closed;
    poly.layer = layer;
    poly.color = new Color(aciColor);
    for (const pt of pts) {
      poly.vertices.push(new LwPolylineVertex(new XY(toCadX(pt.x), toCadY(pt.y))));
    }
    doc.entities?.add(poly);
  };

  const primitives = parseSvgPrimitives(svgString);

  for (const item of primitives) {
    const { tag, attrs } = item;
    const stroke = attrs.stroke;
    const fill = attrs.fill;
    const isDashed = Boolean(attrs['stroke-dasharray']);
    const strokeAci = mapHexToAci(stroke);
    const targetLayer = isDashed
      ? dashedLayer
      : strokeAci !== 7
      ? curvesLayer
      : contourLayer;

    if (tag === 'line') {
      const x1 = parseFloat(attrs.x1 || '0');
      const y1 = parseFloat(attrs.y1 || '0');
      const x2 = parseFloat(attrs.x2 || '0');
      const y2 = parseFloat(attrs.y2 || '0');
      if ([x1, y1, x2, y2].every(Number.isFinite)) {
        addLine(x1, y1, x2, y2, targetLayer, strokeAci);
        if (attrs['marker-end']) {
          addArrowhead(x2, y2, x1, y1, targetLayer, strokeAci);
        }
        if (attrs['marker-start']) {
          addArrowhead(x1, y1, x2, y2, targetLayer, strokeAci);
        }
      }
      continue;
    }

    if (tag === 'rect') {
      const x = parseFloat(attrs.x || '0');
      const y = parseFloat(attrs.y || '0');
      const w = parseFloat(attrs.width || '0');
      const h = parseFloat(attrs.height || '0');
      if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;

      // Пропускаем фоновый белый лист SVG во весь холст
      if (
        x <= 1 &&
        y <= 1 &&
        w >= svgW * 0.98 &&
        h >= svgH * 0.98 &&
        (!stroke || stroke === 'none')
      ) {
        continue;
      }

      const rectPts: Point2D[] = [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ];

      if (stroke && stroke !== 'none') {
        addPolyline(rectPts, true, targetLayer, strokeAci);
      } else if (fill && fill !== 'none' && fill !== '#ffffff' && !fill.startsWith('url(')) {
        addPolyline(rectPts, true, curvesLayer, mapHexToAci(fill));
      }

      if (fill && fill.startsWith('url(')) {
        const spacing = Math.max(6, Math.min(12, Math.min(w, h) / 4));
        const segments = computePolygonHatchSegments(rectPts, spacing);
        for (const [p1, p2] of segments) {
          addLine(p1.x, p1.y, p2.x, p2.y, hatchLayer, 8);
        }
      }
      continue;
    }

    if (tag === 'circle') {
      const cx = parseFloat(attrs.cx || '0');
      const cy = parseFloat(attrs.cy || '0');
      const r = parseFloat(attrs.r || '0');
      if (![cx, cy, r].every(Number.isFinite) || r <= 0) continue;
      const circle = new Circle();
      circle.center = new XYZ(toCadX(cx), toCadY(cy), 0);
      circle.radius = +(r * scale).toFixed(4);
      circle.layer = stroke && stroke !== 'none' ? targetLayer : curvesLayer;
      circle.color = new Color(
        stroke && stroke !== 'none' ? strokeAci : mapHexToAci(fill)
      );
      doc.entities?.add(circle);
      continue;
    }

    if (tag === 'polygon') {
      const pts = parsePointsList(attrs.points || '');
      if (pts.length < 3) continue;
      const useColor = stroke && stroke !== 'none' ? strokeAci : mapHexToAci(fill);
      addPolyline(pts, true, targetLayer, useColor);
      if (fill && fill.startsWith('url(')) {
        const segments = computePolygonHatchSegments(pts, 9);
        for (const [p1, p2] of segments) {
          addLine(p1.x, p1.y, p2.x, p2.y, hatchLayer, 8);
        }
      }
      continue;
    }

    if (tag === 'polyline') {
      const pts = parsePointsList(attrs.points || '');
      if (pts.length >= 2) {
        addPolyline(pts, false, targetLayer, strokeAci);
      }
      continue;
    }

    if (tag === 'path') {
      const d = attrs.d || '';
      if (!d) continue;
      const subpaths = parseSvgPathData(d);
      const useColor = stroke && stroke !== 'none' ? strokeAci : mapHexToAci(fill);
      for (const sp of subpaths) {
        addPolyline(sp.points, sp.closed, targetLayer, useColor);
      }
      continue;
    }

    if (tag === 'text') {
      const value = item.textContent;
      if (!value) continue;
      const x = parseFloat(attrs.x || '0');
      const y = parseFloat(attrs.y || '0');
      const fontSize = parseFloat(attrs['font-size'] || '12');
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

      const txt = new TextEntity();
      txt.value = value;
      txt.layer = textLayer;
      txt.color = new Color(mapHexToAci(fill));
      txt.height = Math.max(1.2, +((Number.isFinite(fontSize) ? fontSize : 12) * scale * 0.72).toFixed(3));

      const cadPt = new XYZ(toCadX(x), toCadY(y), 0);
      txt.insertPoint = cadPt;

      const anchor = (attrs['text-anchor'] || 'start').toLowerCase();
      if (anchor === 'middle') {
        txt.horizontalAlignment = TextHorizontalAlignment.Center;
        txt.alignmentPoint = cadPt;
      } else if (anchor === 'end') {
        txt.horizontalAlignment = TextHorizontalAlignment.Right;
        txt.alignmentPoint = cadPt;
      } else {
        txt.horizontalAlignment = TextHorizontalAlignment.Left;
        txt.alignmentPoint = XYZ.zero;
      }
      txt.verticalAlignment = TextVerticalAlignmentType.Baseline;

      const rotMatch = (attrs.transform || '').match(/rotate\(\s*([-+]?[\d.]+)/i);
      if (rotMatch) {
        const degSvg = parseFloat(rotMatch[1]);
        if (Number.isFinite(degSvg)) {
          // В SVG поворот по часовой стрелке, в AutoCAD — против часовой в радианах
          txt.rotation = (-degSvg * Math.PI) / 180;
        }
      }

      doc.entities?.add(txt);
    }
  }

  doc.restoreHandles();
  doc.updateDxfClasses(true);
  return OdaDwgWriter.writeToBuffer(doc);
}

/** Скачивает векторный чертёж или Лист А3 ЕСКД в формате AutoCAD .dwg */
export function exportSvgToDwg(
  svgString: string,
  fileName: string,
  targetWidthMm?: number
): void {
  const bytes = buildCourseworkDwgBuffer(svgString, targetWidthMm);
  const safeName = fileName.endsWith('.dwg') ? fileName : `${fileName}.dwg`;
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/acad' });
  triggerBlobDownload(blob, safeName);
}
