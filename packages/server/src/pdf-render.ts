import PDFDocument from 'pdfkit';
import { arcPath, LINE_WIDTH, lineStrokes, PAPER, printScale, type Image, type PageFormat, type PageScale, type Shape } from '@voltaro/shared';

/** `scale`: Massstabsnenner einer Front-Seite, deren Zeichnung `scale`-mal grösser ist; ohne Angabe 1. */
export interface PdfPage { format: PageFormat; scale?: PageScale; bookmark: string; section: string; pageId?: string; shapes: Shape[]; images: Image[] }
/** `blackWhite`: Farben der Potenziale und Leitungen übergehen, alles schwarz; zweifarbige Linien im ursprünglichen Muster. */
export interface PdfInput { title: string; fontPath: string; pages: Iterable<PdfPage>; destinations: ReadonlySet<string>; blackWhite?: boolean }

/** 1/100 mm in PDF-Punkte. */
const UNIT = 72 / 2540;

export function renderPdf({ title, fontPath, pages, destinations, blackWhite = false }: PdfInput): Promise<Buffer> {
  // `font` verhindert, dass pdfkit eine nicht eingebettete Standardschrift lädt.
  const doc = new PDFDocument({ autoFirstPage: false, font: fontPath, margin: 0, info: { Title: title }, displayTitle: true, lang: 'de-CH' });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const sections = new Map<string, PDFKit.PDFOutline>();
  const images = new Map<string, PDFKit.Mixins.ImageSrc | null>();
  for (const page of pages) {
    // Blattgrösse aus dem Papier; die Zeichnung (A4: A3-grosse Fläche, Front: `scale`-mal grösser) wird mit dem Druckmassstab verkleinert.
    const { width, height } = PAPER[page.format];
    const k = UNIT * printScale(page.format, page.scale);
    doc.addPage({ size: [width * UNIT, height * UNIT], margin: 0 });
    if (page.pageId) doc.addNamedDestination(page.pageId);
    let section = sections.get(page.section);
    if (!section) sections.set(page.section, (section = doc.outline.addItem(page.section)));
    section.addItem(page.bookmark);
    doc.save().scale(k);
    doc.strokeColor('black').fillColor('black').lineCap('round').lineJoin('round');
    /** Klickflächen in Zeichenkoordinaten; sie werden ohne Skalierung eingetragen und mit `k` umgerechnet. */
    const links: { x: number; y: number; w: number; h: number; to: string }[] = [];
    for (const s of page.shapes) {
      const color = !blackWhite && s.t !== 'arc' ? s.color : undefined;
      if (color) doc.save().strokeColor(color).fillColor(color);
      if (s.t === 'text') {
        doc.fontSize(s.size);
        const w = doc.widthOfString(s.text);
        const offset = s.anchor === 'middle' ? w / 2 : s.anchor === 'end' ? w : 0;
        if (s.vertical) doc.save().rotate(-90, { origin: s.at });
        // Die y-Angabe ist wie in SVG die Grundlinie.
        doc.text(s.text, s.at[0] - offset, s.at[1], { lineBreak: false, baseline: 'alphabetic' });
        if (s.vertical) doc.restore();
        if (s.to && destinations.has(s.to)) {
          const [x, y] = s.at;
          links.push(s.vertical ? { x: x - s.size, y: y + offset - w, w: s.size * 1.25, h: w, to: s.to } : { x: x - offset, y: y - s.size, w, h: s.size * 1.25, to: s.to });
        }
      } else if (s.t === 'circle') {
        doc.lineWidth(s.w ?? LINE_WIDTH).circle(s.c[0], s.c[1], s.r);
        if (s.fill) doc.fillAndStroke(); else doc.stroke();
      } else if (s.t === 'arc') doc.lineWidth(s.w ?? LINE_WIDTH).path(arcPath(s)).stroke();
      else {
        doc.lineWidth(s.w ?? LINE_WIDTH);
        for (const [j, stroke] of lineStrokes(s, blackWhite).entries()) {
          // Die erste Farbe setzt `color` oben; weitere Striche tragen ihre eigene.
          if (j > 0 && stroke.color) doc.save().strokeColor(stroke.color);
          if (stroke.dash) doc.dash(stroke.dash, { phase: stroke.offset });
          const [first, ...rest] = s.pts;
          doc.moveTo(first![0], first![1]);
          for (const p of rest) doc.lineTo(p[0], p[1]);
          if (s.closed) doc.closePath();
          if (s.fill && j === 0) doc.fillAndStroke(); else doc.stroke();
          if (stroke.dash) doc.undash();
          if (j > 0 && stroke.color) doc.restore();
        }
      }
      if (color) doc.restore();
    }
    for (const image of page.images) {
      let source = images.get(image.data);
      if (source === undefined) {
        // Ein beschädigtes Logo darf den Export nicht verhindern.
        try { source = (doc as unknown as { openImage: (d: string) => PDFKit.Mixins.ImageSrc }).openImage(image.data); } catch { source = null; }
        images.set(image.data, source);
      }
      if (source) doc.image(source, image.x, image.y, { width: image.w, height: image.h });
    }
    doc.restore();
    for (const l of links) doc.goTo(l.x * k, l.y * k, l.w * k, l.h * k, l.to);
  }
  doc.end();
  return done;
}
