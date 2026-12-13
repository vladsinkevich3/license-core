/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODA-совместимый бинарный писатель AutoCAD .dwg (AC1024 / AutoCAD 2010–2012).
 * Исправляет дефекты сериализации заголовков, PageMap, битовых потоков и объектов Layout в @node-projects/acad-ts.
 */

import {
  ACadVersion,
  CadDocument,
  DwgCheckSumCalculator,
  DwgClassesWriter,
  DwgFileHeaderWriterAC18,
  DwgHeaderWriter,
  DwgLocalSectionMap,
  DwgMergedStreamWriter,
  DwgObjectWriter,
  DwgOutputBufferTooSmallError,
  DwgReferenceType,
  DwgSectionDefinition,
  DwgStreamWriterAC24,
  DwgStreamWriterBase,
  DwgWriter,
  DwgWriterConfiguration,
  Layout,
  NotificationEventHandler,
  OrthographicType,
} from '@node-projects/acad-ts';

/** Потоковый писатель AC24 с очисткой остаточных битов при сбросе и перемотке буфера. */
export class OdaStreamWriterAC24 extends DwgStreamWriterAC24 {
  override resetStream(): void {
    const clearLen = Math.min(this._buffer.length, Math.max(this._position + 16, 64));
    this._buffer.fill(0, 0, clearLen);
    super.resetStream();
  }

  override setPositionInBits(posInBits: number): void {
    super.setPositionInBits(posInBits);
    if (this.bitShift > 0) {
      const priv = this as unknown as { _lastByte: number };
      priv._lastByte &= (0xff << (8 - this.bitShift)) & 0xff;
    }
  }
}

function createOdaMergedWriter(stream: Uint8Array, encoding: string): DwgMergedStreamWriter {
  const auxSize = Math.max(1024, stream.length);
  const main = new OdaStreamWriterAC24(stream, encoding);
  const text = new OdaStreamWriterAC24(new Uint8Array(auxSize), encoding);
  const handle = new OdaStreamWriterAC24(new Uint8Array(auxSize), encoding);
  return new DwgMergedStreamWriter(stream, main, text, handle);
}

interface AC18HeaderWriterInternals {
  _localSectionsMaps: DwgLocalSectionMap[];
  _descriptors: Map<string, { localSections: DwgLocalSectionMap[] }>;
  _writeDescriptors(): void;
  _addSectionMap(section: DwgLocalSectionMap): void;
  _compressChecksum(section: DwgLocalSectionMap, stream: Uint8Array): void;
  _buildFileHeader(): Uint8Array;
}

/** Исправленный файловый заголовок AC1018–AC1032: выравнивание 0x20, точный размер PageMap и версия файла. */
export class OdaFileHeaderWriterAC18 extends DwgFileHeaderWriterAC18 {
  protected override writeMagicNumber(): void {
    const mod = this._streamPosition % 0x20;
    const pad = (0x20 - mod) % 0x20;
    if (pad > 0) {
      this.ensureCapacity(pad);
      for (let i = 0; i < pad; i++) {
        this._stream[this._streamPosition++] = DwgCheckSumCalculator.magicSequence[i];
      }
    }
  }

  override writeFile(): void {
    const priv = this as unknown as AC18HeaderWriterInternals;
    this.fileHeader.sectionArrayPageSize = priv._localSectionsMaps.length + 2;
    this.fileHeader.sectionPageMapId = this.fileHeader.sectionArrayPageSize;
    this.fileHeader.sectionMapId = this.fileHeader.sectionArrayPageSize - 1;
    priv._writeDescriptors();
    this._writeOdaRecords();
    this.writeFileMetaData();
  }

  private _buildPageMapStreamData(maps: DwgLocalSectionMap[]): Uint8Array {
    const streamArr: number[] = [];
    for (const item of maps) {
      if (item != null) {
        const pn = item.pageNumber;
        streamArr.push(pn & 0xff, (pn >>> 8) & 0xff, (pn >>> 16) & 0xff, (pn >>> 24) & 0xff);
        const sz = item.size;
        streamArr.push(sz & 0xff, (sz >>> 8) & 0xff, (sz >>> 16) & 0xff, (sz >>> 24) & 0xff);
      }
    }
    return new Uint8Array(streamArr);
  }

  private _writeOdaRecords(): void {
    const priv = this as unknown as AC18HeaderWriterInternals;
    this.writeMagicNumber();

    const section = new DwgLocalSectionMap();
    section.sectionMap = 0x41630e3b;
    priv._addSectionMap(section);
    section.seeker = this._streamPosition;

    // Фиксированная точка для точного физического размера самой страницы PageMap с выравниванием 0x20
    section.size = 0;
    for (let iter = 0; iter < 8; iter++) {
      const candidateData = this._buildPageMapStreamData(priv._localSectionsMaps);
      const compressed: number[] = [];
      this.compressor.compress(candidateData, 0, candidateData.length, compressed);
      const rawLen = 20 + compressed.length;
      const pad = (0x20 - (rawLen % 0x20)) % 0x20;
      const nextSize = rawLen + pad;
      if (nextSize === section.size) {
        break;
      }
      section.size = nextSize;
    }

    const finalStreamData = this._buildPageMapStreamData(priv._localSectionsMaps);
    priv._compressChecksum(section, finalStreamData);

    const writtenSoFar = this._streamPosition - section.seeker;
    const pad = (0x20 - (writtenSoFar % 0x20)) % 0x20;
    if (pad > 0) {
      this.writeToStream(DwgCheckSumCalculator.magicSequence, 0, pad);
    }
    section.size = this._streamPosition - section.seeker;

    this.fileHeader.gapAmount = 0;
    this.fileHeader.lastPageId = section.pageNumber;
    this.fileHeader.lastSectionAddr = section.seeker + section.size - 256;
    this.fileHeader.sectionAmount = priv._localSectionsMaps.length - 1;
    this.fileHeader.pageMapAddress = section.seeker;
  }

  protected override writeFileMetaData(): void {
    const priv = this as unknown as AC18HeaderWriterInternals;
    this.fileHeader.secondHeaderAddr = this._streamPosition;
    const fileHeaderData = priv._buildFileHeader();
    this.writeToStream(fileHeaderData);

    const savedPos = this._streamPosition;
    this._streamPosition = 0;

    const docHeader = this._document.header!;
    // 0x00: Строка версии "AC1024" (6 байт) + 5 нулевых байт
    const versionBytes = new TextEncoder().encode(docHeader.versionString);
    this.writeToStream(versionBytes, 0, 6);
    this.writeToStream(new Uint8Array(5));

    // 0x0B: Maintenance release version
    this.writeByteToStream(docHeader.maintenanceVersion);
    // 0x0C: Флаг 0x03
    this.writeByteToStream(3);

    // 0x0D: Адрес секции предпросмотра
    const previewDesc = priv._descriptors.get(DwgSectionDefinition.preview);
    this.writeUint32ToStream(
      previewDesc?.localSections?.[0] ? previewDesc.localSections[0].seeker + 0x20 : 0
    );

    // 0x11: Код версии DWG (29 для AC1024 вместо зашитого 33 в acad-ts)
    this.writeByteToStream(this._version & 0xff);
    // 0x12: App maintenance version
    this.writeByteToStream(docHeader.maintenanceVersion);
    // 0x13: Кодовая страница
    this.writeUint16ToStream(this.getFileCodePage());
    // 0x15: 3 нулевых байта
    this.writeToStream(new Uint8Array(3));
    // 0x18: SecurityType, 0x1C: Unknown
    this.writeInt32ToStream(0);
    this.writeInt32ToStream(0);

    // 0x20: Адрес SummaryInfo
    const summaryDesc = priv._descriptors.get(DwgSectionDefinition.summaryInfo);
    this.writeUint32ToStream(
      summaryDesc?.localSections?.[0] ? summaryDesc.localSections[0].seeker + 0x20 : 0
    );
    // 0x24: VBA Project Addr
    this.writeUint32ToStream(0);
    // 0x28: 0x00000080
    this.writeUint32ToStream(0x00000080);

    // 0x2C: Адрес AppInfo
    const appInfoDesc = priv._descriptors.get(DwgSectionDefinition.appInfo);
    this.writeUint32ToStream(
      appInfoDesc?.localSections?.[0] ? appInfoDesc.localSections[0].seeker + 0x20 : 0
    );

    // 0x30..0x7F: 80 нулевых байт
    this.writeToStream(new Uint8Array(80));
    // 0x80..0xEB: Замаскированный блок AcFssFcAJMB (0x6C байт)
    this.writeToStream(fileHeaderData);
    // 0xEC..0xFF: Хвост magicSequence[236..255]
    this.writeToStream(DwgCheckSumCalculator.magicSequence, 236, 20);

    this._streamPosition = savedPos;
  }
}

/** Писатель AcDb:Header с чистыми битовыми потоками OdaStreamWriterAC24. */
export class OdaHeaderWriter extends DwgHeaderWriter {
  constructor(stream: Uint8Array, document: CadDocument, encoding: string) {
    super(stream, document, encoding);
    const priv = this as unknown as {
      _startWriter: OdaStreamWriterAC24;
      _msmain: Uint8Array;
      _writer: OdaStreamWriterAC24;
    };
    priv._startWriter = new OdaStreamWriterAC24(stream, encoding);
    priv._writer = new OdaStreamWriterAC24(priv._msmain, encoding);
  }

  override write(): void {
    // DwgHeaderWriter.write() внутри вызывает DwgStreamWriterBase.getMergedWriter;
    // подменяем статический метод локально на время синхронного вызова, чтобы не оставлять глобальных побочных эффектов.
    const streamBaseCtor = DwgStreamWriterBase as unknown as {
      getMergedWriter: (v: ACadVersion, s: Uint8Array, enc: string) => DwgMergedStreamWriter;
    };
    const origGetMerged = streamBaseCtor.getMergedWriter;
    streamBaseCtor.getMergedWriter = (_v, s, enc) => createOdaMergedWriter(s, enc);
    try {
      super.write();
    } finally {
      streamBaseCtor.getMergedWriter = origGetMerged;
    }
  }
}

/** Писатель AcDb:Classes с чистыми битовыми потоками OdaStreamWriterAC24. */
export class OdaClassesWriter extends DwgClassesWriter {
  constructor(stream: Uint8Array, document: CadDocument, encoding: string) {
    super(stream, document, encoding);
    const priv = this as unknown as {
      _startWriter: OdaStreamWriterAC24;
      _writer: DwgMergedStreamWriter;
    };
    priv._startWriter = new OdaStreamWriterAC24(stream, encoding);
    priv._writer = createOdaMergedWriter(new Uint8Array(4096), encoding);
  }
}

/** Писатель AcDb:AcDbObjects с чистыми битовыми потоками и исправленной записью Layout.maxLimits. */
export class OdaObjectWriter extends DwgObjectWriter {
  constructor(
    stream: Uint8Array,
    document: CadDocument,
    encoding: string,
    writeXRecords = true,
    writeXData = true,
    writeShapes = true,
    writeDynamicBlockData = false
  ) {
    super(stream, document, encoding, writeXRecords, writeXData, writeShapes, writeDynamicBlockData);
    const priv = this as unknown as {
      _msmain: Uint8Array;
      _writer: DwgMergedStreamWriter;
      _writePlotSettings(plot: Layout): void;
      _writeLayout(layout: Layout): void;
      r2004Plus: boolean;
    };
    priv._writer = createOdaMergedWriter(priv._msmain, encoding);
    // В @node-projects/acad-ts DwgObjectWriter._writeLayout дважды записывал layout.minLimits вместо minLimits и maxLimits.
    priv._writeLayout = function (layout: Layout) {
      priv._writePlotSettings(layout);
      priv._writer.writeVariableText(layout.name);
      priv._writer.writeBitLong(layout.tabOrder);
      priv._writer.writeBitShort(layout.layoutFlags);
      priv._writer.write3BitDouble(layout.origin);
      priv._writer.write2RawDouble(layout.minLimits);
      priv._writer.write2RawDouble(layout.maxLimits);
      priv._writer.write3BitDouble(layout.insertionBasePoint);
      priv._writer.write3BitDouble(layout.xAxis);
      priv._writer.write3BitDouble(layout.yAxis);
      priv._writer.writeBitDouble(layout.elevation);
      priv._writer.writeBitShort(layout.ucsOrthographicType);
      priv._writer.write3BitDouble(layout.minExtents);
      priv._writer.write3BitDouble(layout.maxExtents);
      if (priv.r2004Plus) {
        priv._writer.writeBitLong(layout.viewports?.length ?? 0);
      }
      priv._writer.handleReferenceTyped(DwgReferenceType.SoftPointer, layout.associatedBlock!);
      priv._writer.handleReferenceTyped(DwgReferenceType.SoftPointer, layout.lastActiveViewport!);
      if (layout.ucsOrthographicType === OrthographicType.None) {
        priv._writer.handleReferenceTyped(DwgReferenceType.HardPointer, null!);
        priv._writer.handleReferenceTyped(DwgReferenceType.HardPointer, layout.ucs!);
      } else {
        priv._writer.handleReferenceTyped(DwgReferenceType.HardPointer, layout.baseUCS!);
        priv._writer.handleReferenceTyped(DwgReferenceType.HardPointer, null!);
      }
      if (priv.r2004Plus) {
        for (const viewport of layout.viewports ?? []) {
          priv._writer.handleReferenceTyped(DwgReferenceType.SoftPointer, viewport);
        }
      }
    };
  }
}

interface DwgWriterInternals {
  _version: ACadVersion;
  _encoding: string;
  _stream: ArrayBuffer | Uint8Array;
  _document: CadDocument;
  _fileHeader: { acadVersion: ACadVersion };
  _fileHeaderWriter: OdaFileHeaderWriterAC18;
  _handlesMap: Map<number, number>;
  _writeSummaryInfo(): void;
  _writePreview(): void;
  _writeAppInfo(): void;
  _writeFileDepList(): void;
  _writeRevHistory(): void;
  _writeAuxHeader(): void;
  _writeObjFreeSpace(): void;
  _writeTemplate(): void;
  _writeHandles(): void;
}

/** Полностью ODA-совместимый DWG-писатель (AC1024 / AutoCAD 2010–2012). */
export class OdaDwgWriter extends DwgWriter {
  constructor(stream: ArrayBuffer | Uint8Array, document: CadDocument) {
    super(stream, document);
  }

  override write(): void {
    const priv = this as unknown as DwgWriterInternals;
    if (priv._version !== ACadVersion.AC1024) {
      super.write();
      return;
    }

    const output =
      priv._stream instanceof Uint8Array ? priv._stream : new Uint8Array(priv._stream);
    priv._fileHeaderWriter = new OdaFileHeaderWriterAC18(
      output,
      priv._encoding,
      priv._document
    );

    // 1. Header
    const headerWriter = new OdaHeaderWriter(
      new Uint8Array(0),
      priv._document,
      priv._encoding
    );
    headerWriter.onNotification = (sender, e) => this.triggerNotification(sender, e);
    headerWriter.write();
    const headerData = new Uint8Array(headerWriter.startWriterStream).slice(
      0,
      headerWriter.bytesWritten
    );
    priv._fileHeaderWriter.addSection(DwgSectionDefinition.header, headerData, true);

    // 2. Classes
    const classesWriter = new OdaClassesWriter(
      new Uint8Array(0),
      priv._document,
      priv._encoding
    );
    classesWriter.write();
    const classesData = new Uint8Array(classesWriter.startWriterStream).slice(
      0,
      classesWriter.bytesWritten
    );
    priv._fileHeaderWriter.addSection(DwgSectionDefinition.classes, classesData, true);

    // 3. Служебные секции
    priv._writeSummaryInfo();
    priv._writePreview();
    priv._writeAppInfo();
    priv._writeFileDepList();
    priv._writeRevHistory();

    // 4. Объекты базы чертежа (AcDbObjects) — пишем до AuxHeader/HandleWriter
    const objWriter = new OdaObjectWriter(
      new Uint8Array(0),
      priv._document,
      priv._encoding,
      this.configuration.writeXRecords,
      this.configuration.writeXData,
      this.configuration.writeShapes,
      this.configuration.writeDynamicBlockData
    );
    objWriter.onNotification = (sender, e) => this.triggerNotification(sender, e);
    objWriter.writeLegacyAsmData = this.configuration.writeLegacyAsmData;
    objWriter.write();
    priv._handlesMap = objWriter.map;
    priv._fileHeaderWriter.addSection(
      DwgSectionDefinition.acDbObjects,
      objWriter.getWrittenData(),
      true
    );

    // 5. AuxHeader, ObjFreeSpace, Template, Handles, сборка PageMap/Header
    priv._writeAuxHeader();
    priv._writeObjFreeSpace();
    priv._writeTemplate();
    priv._writeHandles();
    priv._fileHeaderWriter.writeFile();
  }

  static override writeToStream(
    stream: ArrayBuffer | Uint8Array,
    document: CadDocument,
    configuration: DwgWriterConfiguration | null = null,
    notification: NotificationEventHandler | null = null
  ): number {
    const writer = new OdaDwgWriter(stream, document);
    if (configuration) {
      writer.configuration = configuration;
    }
    writer.onNotification = notification;
    writer.write();
    const bytesWritten = writer.bytesWritten;
    writer.dispose();
    return bytesWritten;
  }

  static override writeToBuffer(
    document: CadDocument,
    configuration: DwgWriterConfiguration | null = null,
    notification: NotificationEventHandler | null = null
  ): Uint8Array {
    let capacity = 1024 * 1024;
    while (true) {
      const stream = new Uint8Array(capacity);
      try {
        const bytesWritten = OdaDwgWriter.writeToStream(
          stream,
          document,
          configuration,
          notification
        );
        return stream.slice(0, bytesWritten);
      } catch (error) {
        if (!(error instanceof DwgOutputBufferTooSmallError)) {
          throw error;
        }
        capacity = Math.max(capacity * 2, error.requiredLength * 2);
      }
    }
  }
}
