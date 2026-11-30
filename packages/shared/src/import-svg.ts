import { snap, type Pt } from './geometry';
import { ImportError, parseXml, type XmlElement } from './import-qet';
import type { SymbolShape as Shape } from './symbols';

/**
 * Übernimmt nur Geometrie aus SVG (Linien, Rechtecke, Kreise, Pfade, Texte). Skripte, Verweise, Stile und
 * fremde Objekte gelangen so nie in ein Symbol. Eine Einheit gilt als 1 mm, mal `scale`.
 */
export function importSvg(source: string, scale = 1): { shapes: Shape[]; skipped: string[] } {
  const svg = parseXml(source).find((e) => e.tag === 'svg');
  if (!svg) throw new ImportError('Keine SVG-Datei');
  const shapes: Shape[] = [];
  const skipped = new Set<string>();
  const unit = 100 * scale;
  const value = (v: string | undefined, fallback = 0) => { const n = v === undefined ? fallback : parseFloat(v); if (!Number.isFinite(n) || Math.abs(n) > 10_000) throw new ImportError('Ungültige Zahl'); return n; };
  const at = (x: number, y: number): Pt => [Math.round(x * unit) + 0, Math.round(y * unit) + 0];
  const line = (pts: Pt[], closed = false) => { if (pts.length > 1) shapes.push({ t: 'line', pts: pts.slice(0, 500), ...(closed ? { closed } : {}) }); };

  const path = (d: string) => {
    const tokens = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
    let i = 0, x = 0, y = 0, command = '', pts: Pt[] = [], start: [number, number] = [0, 0];
    const next = () => value(tokens[i++]);
    const flush = (closed = false) => { line(pts, closed); pts = []; };
    while (i < tokens.length && i < 20_000) {
      if (/[a-zA-Z]/.test(tokens[i]!)) command = tokens[i++]!;
      const relative = command === command.toLowerCase(), c = command.toUpperCase();
      const px = () => next() + (relative ? x : 0), py = () => next() + (relative ? y : 0);
      if (c === 'M') { flush(); x = px(); y = py(); start = [x, y]; pts = [at(x, y)]; command = relative ? 'l' : 'L'; }
      else if (c === 'L') { x = px(); y = py(); pts.push(at(x, y)); }
      else if (c === 'H') { x = px(); pts.push(at(x, y)); }
      else if (c === 'V') { y = py(); pts.push(at(x, y)); }
      else if (c === 'C' || c === 'Q') {
        const control = Array.from({ length: c === 'C' ? 2 : 1 }, () => [px(), py()] as [number, number]);
        const end: [number, number] = [px(), py()];
        const points: [number, number][] = [[x, y], ...control, end];
        for (let step = 1; step <= 12; step++) {
          // De Casteljau
          let level = points;
          while (level.length > 1) level = level.slice(1).map((p, k) => [level[k]![0] + (p[0] - level[k]![0]) * (step / 12), level[k]![1] + (p[1] - level[k]![1]) * (step / 12)]);
          pts.push(at(level[0]![0], level[0]![1]));
        }
        [x, y] = end;
      } else if (c === 'Z') { flush(true); [x, y] = start; pts = [at(x, y)]; command = ''; if (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]!)) throw new ImportError('Ungültiger Pfad'); }
      else { skipped.add(`Pfadbefehl ${c.slice(0, 1) || '?'}`); break; }
    }
    flush();
  };

  const walk = (element: XmlElement) => {
    const a = element.attrs;
    if (a.transform) skipped.add('Transformationen');
    switch (element.tag) {
      case 'svg': case 'g': element.children.forEach(walk); return;
      case 'line': line([at(value(a.x1), value(a.y1)), at(value(a.x2), value(a.y2))]); return;
      case 'rect': { const x = value(a.x), y = value(a.y), w = value(a.width), h = value(a.height); line([at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)], true); return; }
      case 'circle': { const r = Math.round(value(a.r) * unit); if (r > 0) shapes.push({ t: 'circle', c: at(value(a.cx), value(a.cy)), r }); return; }
      case 'polyline': case 'polygon': { const n = (a.points ?? '').trim().split(/[\s,]+/).map((v) => value(v)); line(Array.from({ length: Math.floor(n.length / 2) }, (_, i) => at(n[2 * i]!, n[2 * i + 1]!)), element.tag === 'polygon'); return; }
      case 'path': path(a.d ?? ''); return;
      case 'text': if (element.text.trim()) shapes.push({ t: 'text', at: at(value(a.x), value(a.y)), text: element.text.trim().slice(0, 200), size: Math.min(2000, Math.max(100, Math.round(value(a['font-size'], 3) * unit))), anchor: a['text-anchor'] === 'middle' ? 'middle' : a['text-anchor'] === 'end' ? 'end' : 'start' }); return;
      case 'title': case 'desc': case 'metadata': case 'defs': return;
      default: skipped.add(`Element ${element.tag.slice(0, 30)}`);
    }
  };
  walk(svg);
  if (!shapes.length) throw new ImportError('Die Datei enthält keine übernehmbare Zeichnung');
  if (shapes.length > 500) throw new ImportError('Zu viele Formen (höchstens 500)');
  // Mittig um den Ursprung, aufs Raster.
  const all = shapes.flatMap((s) => (s.t === 'line' ? s.pts : s.t === 'text' ? [s.at] : [s.c]));
  const centre = (k: 0 | 1) => snap((Math.min(...all.map((p) => p[k])) + Math.max(...all.map((p) => p[k]))) / 2);
  const [cx, cy] = [centre(0), centre(1)];
  const move = (p: Pt): Pt => [p[0] - cx, p[1] - cy];
  return { shapes: shapes.map((s) => (s.t === 'line' ? { ...s, pts: s.pts.map(move) } : s.t === 'text' ? { ...s, at: move(s.at) } : { ...s, c: move(s.c) })), skipped: [...skipped] };
}
