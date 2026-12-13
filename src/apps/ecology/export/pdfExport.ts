/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Экспорт академического расчетно-пояснительного отчета в PDF
 * согласно требованиям ГОСТ 2.105-95.
 *
 * Особенности реализации:
 * 1. Безопасная работа с Tailwind CSS v4 (oklch / oklab / color-mix / nested parens):
 *    - html2canvas 1.4.x не умеет парсить oklch() и color-mix() напрямую.
 *    - В клонированном документе удаляются все <style> и <link rel="stylesheet">
 *      (включая собранные Vite CSS-файлы в production) и заменяются единым очищенным
 *      <style>, где все функции цвета любой глубины вложенности приведены к rgba(...).
 *    - Дополнительно переносятся вычисленные RGB-цвета каждого элемента живого DOM.
 * 2. Все встроенные векторные SVG-диаграммы предварительно растрируются в PNG,
 *    а Лист А3 (420×297 мм) помещается напрямую в высоком разрешении.
 */

import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { FullCourseworkCalculation } from '../logic/calculations';
import { extractSvgDimensions, svgStringToPngDataUrl } from '../components/EcologyDiagrams';

const UNSUPPORTED_COLOR_PREFIXES = [
  'color-mix(',
  'light-dark(',
  'oklch(',
  'oklab(',
  'color(',
  'lab(',
  'lch(',
] as const;

const COLOR_STYLE_PROPS = [
  'color',
  'backgroundColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'outlineColor',
  'textDecorationColor',
  'caretColor',
] as const;

type ColorProp = (typeof COLOR_STYLE_PROPS)[number];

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

/**
 * Сбалансированная по скобкам очистка неподдерживаемых в html2canvas CSS-функций цвета
 * (oklch, oklab, color-mix, lab, lch, color, light-dark) с любой глубиной вложенности скобок.
 */
export function scrubUnsupportedCssColorFunctions(
  cssText: string,
  resolveColor?: (fnCall: string) => string
): string {
  if (!cssText) return cssText;
  const lower = cssText.toLowerCase();
  const hasAny = UNSUPPORTED_COLOR_PREFIXES.some((p) => lower.includes(p));
  if (!hasAny) return cssText;

  let out = '';
  let i = 0;

  while (i < cssText.length) {
    let matchedPrefix: string | null = null;
    const prevChar = i > 0 ? lower[i - 1] : '';
    const isWordBoundary = !prevChar || !/[a-z0-9_-]/.test(prevChar);

    if (isWordBoundary) {
      for (const prefix of UNSUPPORTED_COLOR_PREFIXES) {
        if (lower.startsWith(prefix, i)) {
          matchedPrefix = prefix;
          break;
        }
      }
    }

    if (!matchedPrefix) {
      out += cssText[i];
      i++;
      continue;
    }

    // Ищем парную закрывающую скобку с учётом вложенности
    let depth = 0;
    let j = i + matchedPrefix.length - 1; // индекс открывающей '('
    let quote: string | null = null;

    while (j < cssText.length) {
      const ch = cssText[j];
      if (quote) {
        if (ch === '\\') {
          j += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '(') {
          depth++;
        } else if (ch === ')') {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
        }
      }
      j++;
    }

    const rawFnCall = cssText.slice(i, j);
    const fnLower = rawFnCall.toLowerCase();

    let replacement = 'rgb(15, 23, 42)';
    if (
      resolveColor &&
      !matchedPrefix.startsWith('color-mix') &&
      !matchedPrefix.startsWith('light-dark') &&
      !fnLower.includes('var(') &&
      !fnLower.includes('currentcolor')
    ) {
      replacement = resolveColor(rawFnCall);
    } else if (matchedPrefix.startsWith('color-mix')) {
      replacement = 'rgba(15, 23, 42, 0.12)';
    }

    out += replacement;
    i = j;
  }

  return out;
}

/** Преобразует любую поддерживаемую браузером CSS-строку цвета (включая oklch) в стандартный rgba(...) */
function createColorResolver(): (cssColor: string) => string {
  const cache = new Map<string, string>();
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  const ctx = probe.getContext('2d', { willReadFrequently: true });

  return (cssColor: string): string => {
    if (!cssColor || cssColor === 'transparent' || cssColor === 'none') {
      return 'rgba(0, 0, 0, 0)';
    }
    const cached = cache.get(cssColor);
    if (cached) return cached;

    const lower = cssColor.toLowerCase();
    const hasUnsupported = UNSUPPORTED_COLOR_PREFIXES.some((p) => lower.includes(p));
    if (!hasUnsupported) {
      cache.set(cssColor, cssColor);
      return cssColor;
    }

    if (!ctx) {
      return 'rgb(15, 23, 42)';
    }

    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const alpha = +(data[3] / 255).toFixed(4);
      const resolved = `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${alpha})`;
      cache.set(cssColor, resolved);
      return resolved;
    } catch {
      return 'rgb(15, 23, 42)';
    }
  };
}

/** Собирает все активные таблицы стилей (в т.ч. <link rel="stylesheet"> в Vite prod) и очищает их от oklch/color-mix */
function collectScrubbedDocumentCss(resolveColor: (c: string) => string): string {
  const chunks: string[] = [];

  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      const sheetCss = Array.from(rules)
        .map((r) => r.cssText)
        .join('\n');
      if (sheetCss) {
        chunks.push(scrubUnsupportedCssColorFunctions(sheetCss, resolveColor));
      }
    } catch {
      // Кросс-доменный <link> (например, Google Fonts): пропускаем без ошибки
      const owner = sheet.ownerNode as HTMLElement | null;
      if (owner && owner.tagName === 'STYLE' && owner.textContent) {
        chunks.push(scrubUnsupportedCssColorFunctions(owner.textContent, resolveColor));
      }
    }
  }

  return chunks.join('\n');
}

/** Ожидает полной загрузки всех изображений (включая встроенные SVG data-URL чертежей) */
async function waitForImagesLoaded(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) {
        return typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
}

/** Снимает карту точных вычисленных RGB-цветов со всех элементов поддерева живого DOM */
function snapshotResolvedColors(
  section: HTMLElement,
  resolveColor: (c: string) => string
): Map<number, Record<ColorProp, string>> {
  const map = new Map<number, Record<ColorProp, string>>();
  const allEls = [section, ...Array.from(section.querySelectorAll<HTMLElement>('*'))];
  allEls.forEach((el, idx) => {
    const cs = window.getComputedStyle(el);
    const entry = {} as Record<ColorProp, string>;
    for (const prop of COLOR_STYLE_PROPS) {
      entry[prop] = resolveColor(cs[prop]);
    }
    map.set(idx, entry);
  });
  return map;
}

/** Полностью очищает клонированный документ от oklch/oklab/color-mix и внешних CSS-ссылок */
function sanitizeClonedSection(
  clonedDoc: Document,
  clonedSection: HTMLElement,
  colorSnapshot: Map<number, Record<ColorProp, string>>,
  scrubbedCss: string,
  resolveColor: (c: string) => string
): void {
  // 1. Удаляем ВСЕ <style> и <link rel="stylesheet">, чтобы html2canvas не пытался парсить
  //    необработанные CSS-файлы сборки (dist/assets/index-*.css) с oklch()/color-mix()
  const existingStyles = Array.from(
    clonedDoc.querySelectorAll('style, link[rel="stylesheet"]')
  );
  for (const node of existingStyles) {
    node.parentNode?.removeChild(node);
  }

  // 2. Вставляем единый очищенный <style> с уже резолвнутыми RGB-цветами
  if (scrubbedCss) {
    const cleanStyle = clonedDoc.createElement('style');
    cleanStyle.setAttribute('data-pdf-clean-css', '1');
    cleanStyle.textContent = scrubbedCss;
    (clonedDoc.head || clonedDoc.documentElement).appendChild(cleanStyle);
  }

  // 3. Применяем точные вычисленные цвета к элементам клонированной секции
  const clonedEls = [clonedSection, ...Array.from(clonedSection.querySelectorAll<HTMLElement>('*'))];
  clonedEls.forEach((el, idx) => {
    const rawInlineStyle = el.getAttribute('style');
    if (rawInlineStyle) {
      el.setAttribute('style', scrubUnsupportedCssColorFunctions(rawInlineStyle, resolveColor));
    }

    const colors = colorSnapshot.get(idx);
    if (colors) {
      el.style.color = colors.color;
      el.style.backgroundColor = colors.backgroundColor;
      el.style.borderTopColor = colors.borderTopColor;
      el.style.borderRightColor = colors.borderRightColor;
      el.style.borderBottomColor = colors.borderBottomColor;
      el.style.borderLeftColor = colors.borderLeftColor;
      el.style.outlineColor = colors.outlineColor;
      el.style.textDecorationColor = colors.textDecorationColor;
      el.style.caretColor = colors.caretColor;
    }

    el.style.boxShadow = 'none';
    el.style.textShadow = 'none';
    el.style.backgroundImage = 'none';

    if (idx === 0) {
      el.style.borderRadius = '0';
      el.style.margin = '0';
      el.style.padding = '0';
      el.style.border = 'none';
    } else if (el.getAttribute('data-testid') === 'gost-sheet-frame') {
      el.style.border = 'none';
      el.style.padding = el.getAttribute('data-no-frame') === '1' ? '0' : '6px 8px';
    }
  });
}

function decodeSvgDataUri(src: string): string | null {
  const prefix = 'data:image/svg+xml';
  if (!src.startsWith(prefix)) return null;
  const commaIdx = src.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = src.slice(0, commaIdx);
  const payload = src.slice(commaIdx + 1);
  if (meta.includes(';base64')) {
    try {
      return decodeURIComponent(escape(atob(payload)));
    } catch {
      return atob(payload);
    }
  }
  try {
    return decodeURIComponent(payload);
  } catch {
    return payload;
  }
}

/** Предварительно растеризует встроенные SVG-изображения (вкл. штриховки <pattern> и маркеры) в PNG */
async function preRasterizeSectionSvgImages(section: HTMLElement): Promise<Map<number, string>> {
  const imgs = Array.from(section.querySelectorAll<HTMLImageElement>('img'));
  const replacements = new Map<number, string>();
  await Promise.all(
    imgs.map(async (img, idx) => {
      const src = img.getAttribute('src') || '';
      const svgText = decodeSvgDataUri(src);
      if (!svgText) return;
      const dims = extractSvgDimensions(svgText);
      const pngDataUrl = await svgStringToPngDataUrl(svgText, dims.width, dims.height, 2);
      if (pngDataUrl) {
        replacements.set(idx, pngDataUrl);
      }
    })
  );
  return replacements;
}

async function captureSectionToCanvas(
  section: HTMLElement,
  resolveColor: (c: string) => string,
  scrubbedCss: string
): Promise<HTMLCanvasElement> {
  const colorSnapshot = snapshotResolvedColors(section, resolveColor);
  const svgPngReplacements = await preRasterizeSectionSvgImages(section);
  const markerAttr = 'data-pdf-capture-target';
  section.setAttribute(markerAttr, '1');

  try {
    return await html2canvas(section, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#ffffff',
      onclone: (clonedDoc) => {
        const clonedTarget = clonedDoc.querySelector<HTMLElement>(`[${markerAttr}="1"]`);
        if (clonedTarget) {
          sanitizeClonedSection(clonedDoc, clonedTarget, colorSnapshot, scrubbedCss, resolveColor);
          const clonedImgs = Array.from(clonedTarget.querySelectorAll<HTMLImageElement>('img'));
          clonedImgs.forEach((img, idx) => {
            const pngUrl = svgPngReplacements.get(idx);
            if (pngUrl) {
              img.setAttribute('src', pngUrl);
            } else if (img.complete && img.naturalWidth === 0) {
              img.style.display = 'none';
            }
          });
        }
      },
    });
  } finally {
    section.removeAttribute(markerAttr);
  }
}

/** Рисует стандартную рамку ГОСТ 2.104-2006 / ЕСКД на текущем листе A4 (20 мм слева, 5 мм сверху/справа/снизу) */
function drawGostPageFrame(pdf: jsPDF): void {
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.5);
  pdf.rect(20, 5, 185, 287);
}

export async function buildReportPdfDocument(
  elementId: string
): Promise<jsPDF> {
  const element = document.getElementById(elementId);
  if (!element) {
    throw new Error(`Элемент отчета #${elementId} не найден на странице`);
  }

  await waitForImagesLoaded(element);

  const resolveColor = createColorResolver();
  const scrubbedCss = collectScrubbedDocumentCss(resolveColor);
  const sections = Array.from(element.querySelectorAll<HTMLElement>(':scope > section'));
  const targets = sections.length > 0 ? sections : [element];

  const firstIsA3 = targets[0]?.getAttribute('data-page-format') === 'a3-landscape';
  const pdf = new jsPDF({
    orientation: firstIsA3 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: firstIsA3 ? [420, 297] : 'a4',
    compress: true,
  });

  let isFirstPage = true;

  for (const section of targets) {
    const isA3Landscape = section.getAttribute('data-page-format') === 'a3-landscape';

    if (isA3Landscape) {
      if (!isFirstPage) {
        pdf.addPage([420, 297], 'landscape');
      }
      isFirstPage = false;

      // Лист А3 (420×297 мм): напрямую растеризуем векторный ЕСКД чертёж в высоком разрешении (3360×2376)
      const a3Img = section.querySelector<HTMLImageElement>('img');
      const a3SvgText = a3Img ? decodeSvgDataUri(a3Img.getAttribute('src') || '') : null;
      if (a3SvgText) {
        const dims = extractSvgDimensions(a3SvgText);
        const pngDataUrl = await svgStringToPngDataUrl(a3SvgText, dims.width, dims.height, 2);
        if (pngDataUrl) {
          const boxX = 4;
          const boxY = 4;
          const boxW = 412;
          const boxH = 289;
          const scale = Math.min(boxW / dims.width, boxH / dims.height);
          const drawW = dims.width * scale;
          const drawH = dims.height * scale;
          const offsetX = boxX + (boxW - drawW) / 2;
          const offsetY = boxY + (boxH - drawH) / 2;
          pdf.addImage(pngDataUrl, 'PNG', offsetX, offsetY, drawW, drawH);
          continue;
        }
      }

      const canvas = await captureSectionToCanvas(section, resolveColor, scrubbedCss);
      if (canvas.width === 0 || canvas.height === 0) continue;
      const boxX = 4;
      const boxY = 4;
      const boxW = 412;
      const boxH = 289;
      const scale = Math.min(boxW / canvas.width, boxH / canvas.height);
      const drawW = canvas.width * scale;
      const drawH = canvas.height * scale;
      const offsetX = boxX + (boxW - drawW) / 2;
      const offsetY = boxY + (boxH - drawH) / 2;

      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', offsetX, offsetY, drawW, drawH);
      continue;
    }

    const canvas = await captureSectionToCanvas(section, resolveColor, scrubbedCss);
    if (canvas.width === 0 || canvas.height === 0) continue;

    // Стандартный портретный лист А4 (210×297 мм) с рамкой ГОСТ (20 мм слева, 5 мм по остальным краям)
    const contentX = 24;
    const contentY = 9;
    const contentWidthMm = 177; // 185 - 8 мм
    const contentHeightMm = 279; // 287 - 8 мм
    const totalRenderHeightMm = (canvas.height * contentWidthMm) / canvas.width;

    if (totalRenderHeightMm <= contentHeightMm * 1.03) {
      if (!isFirstPage) pdf.addPage('a4', 'portrait');
      isFirstPage = false;

      const scaleFit = totalRenderHeightMm > contentHeightMm ? contentHeightMm / totalRenderHeightMm : 1;
      const drawW = contentWidthMm * scaleFit;
      const drawH = totalRenderHeightMm * scaleFit;
      const offsetX = contentX + (contentWidthMm - drawW) / 2;

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      pdf.addImage(imgData, 'JPEG', offsetX, contentY, drawW, drawH);
      drawGostPageFrame(pdf);
    } else {
      // Длинная секция — нарезаем по высоте листа A4 с рамкой ГОСТ на каждой странице
      const slicePxHeight = Math.floor((contentHeightMm * canvas.width) / contentWidthMm);
      let srcY = 0;

      while (srcY < canvas.height) {
        const curSliceH = Math.min(slicePxHeight, canvas.height - srcY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = curSliceH;
        const sCtx = sliceCanvas.getContext('2d');
        if (sCtx) {
          sCtx.fillStyle = '#ffffff';
          sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          sCtx.drawImage(canvas, 0, srcY, canvas.width, curSliceH, 0, 0, canvas.width, curSliceH);
        }

        if (!isFirstPage) pdf.addPage('a4', 'portrait');
        isFirstPage = false;

        const sliceHeightMm = (curSliceH * contentWidthMm) / canvas.width;
        const imgData = sliceCanvas.toDataURL('image/jpeg', 0.94);
        pdf.addImage(imgData, 'JPEG', contentX, contentY, contentWidthMm, sliceHeightMm);
        drawGostPageFrame(pdf);

        srcY += curSliceH;
      }
    }
  }

  return pdf;
}

export async function exportReportToPdf(
  elementId: string,
  calc: FullCourseworkCalculation
): Promise<void> {
  const pdf = await buildReportPdfDocument(elementId);
  const fileName = `Пояснительная_записка_Экология_${calc.cipher.cityCode}_${calc.cipher.wallCode}.pdf`;
  const pdfBlob = pdf.output('blob');
  triggerBlobDownload(pdfBlob, fileName);
}
