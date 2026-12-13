/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Безопасный компонент отображения векторных SVG-схем и графиков с кнопками скачивания SVG / PNG / DWG
 */

import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { extractSvgDimensions, svgStringToPngBytes } from './EcologyDiagrams';
import { exportSvgToDwg } from '../export/dwgExport';

interface SvgDiagramFrameProps {
  title: string;
  subtitle?: string;
  svg: string;
  fileName: string;
  pngWidth?: number;
  pngHeight?: number;
  dwgWidthMm?: number;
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

export const SvgDiagramFrame: React.FC<SvgDiagramFrameProps> = ({
  title,
  subtitle,
  svg,
  fileName,
  pngWidth,
  pngHeight,
  dwgWidthMm,
}) => {
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingDwg, setIsExportingDwg] = useState(false);

  const dataUri = useMemo(() => {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [svg]);

  const naturalDims = useMemo(() => extractSvgDimensions(svg), [svg]);

  const handleDownloadSvg = () => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `${fileName}.svg`);
  };

  const handleDownloadPng = async () => {
    if (isExportingPng) return;
    setIsExportingPng(true);
    try {
      const targetW = pngWidth ?? naturalDims.width;
      const targetH = pngHeight ?? naturalDims.height;
      const bytes = await svgStringToPngBytes(svg, targetW, targetH, 2);
      if (!bytes) return;
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
      triggerBlobDownload(blob, `${fileName}.png`);
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleDownloadDwg = () => {
    if (isExportingDwg) return;
    setIsExportingDwg(true);
    try {
      exportSvgToDwg(svg, `${fileName}.dwg`, dwgWidthMm);
    } finally {
      setIsExportingDwg(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white">{title}</h3>
          {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            disabled={isExportingPng}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-50 text-blue-300 border border-blue-500/40 text-[11px] font-medium transition cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>{isExportingPng ? 'PNG...' : 'PNG'}</span>
          </button>
          <button
            type="button"
            disabled={isExportingDwg}
            onClick={handleDownloadDwg}
            title="Скачать чертёж в формате AutoCAD (.dwg)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 disabled:opacity-50 text-amber-300 border border-amber-500/40 text-[11px] font-medium transition cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>{isExportingDwg ? 'DWG...' : 'DWG'}</span>
          </button>
        </div>
      </div>
      <div className="rounded-xl overflow-hidden bg-white border border-slate-300">
        <img
          src={dataUri}
          alt={title}
          className="w-full h-auto block select-none"
        />
      </div>
    </div>
  );
};
