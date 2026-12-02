import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';
import { A, plant } from './plant';

describe('Merker «selbsttätig geführt», Schemaversion 11', () => {
  it('liest Version 10 unverändert, Leitungen ohne Merker', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v10.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], S.SCHEMA_VERSION]);
    let wires = 0;
    for (const page of docs.pages.values()) {
      const model = S.readPage(page);
      expect(model.invalid).toEqual([]);
      for (const c of model.connections.values()) { expect(c.routed).toBeNull(); wires++; }
    }
    expect(wires).toBeGreaterThan(10);
  });

  it('speichert den Merker, behält ihn beim Teilen und im Ausschnitt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const [k1, k2, k3] = [page.place('klemme', 50, 50), page.place('klemme', 50, 100), page.place('klemme', 100, 150)];
    const symbols = S.readSymbols(p.index);
    const pin = (placement: string, id = '1'): S.WireTarget => ({ type: 'pin', placement, pin: id });
    const made = S.connect(page.doc, A, symbols, pin(k1, '2'), pin(k2), [], undefined, { routed: true })!;
    const plainWire = S.connect(page.doc, A, symbols, pin(k2, '2'), pin(k3), [])!;
    const routed = () => [...page.model().connections.values()].map((c) => c.routed);
    expect(routed().sort()).toEqual(['auto', null]);
    expect(made && plainWire).toBeTruthy();
    // Teilen: Beide Hälften behalten den Merker der geteilten Leitung.
    const first = [...page.model().connections.values()].find((c) => c.routed === 'auto')!;
    const path = S.connectionRoute(page.model(), symbols, first)!;
    S.connect(page.doc, A, symbols, { type: 'wire', connection: first.id, point: [path[0]![0], path[0]![1] + 1000] }, { type: 'free', point: [20000, 7000] });
    expect(routed().filter((r) => r === 'auto')).toHaveLength(2);
    // Ausschnitt: Der Merker reist mit.
    const ids = [k1, k2, ...[...page.model().connections.values()].map((c) => c.id), ...page.model().junctions.keys()];
    const fragment = S.extractFragment(page.model(), symbols, new Set(ids), S.readDevices(p.s1.doc));
    expect(fragment.connections.some((c) => c.routed === 'auto')).toBe(true);
    const other = p.page(p.s1, '2');
    S.insertFragment(other.target, A, fragment, [10000, 10000]);
    expect([...other.model().connections.values()].some((c) => c.routed === 'auto')).toBe(true);
  });
});

describe('Wegsuche', () => {
  const setup = () => {
    const p = plant(), page = p.page(p.s1, '1');
    const symbols = () => S.readSymbols(p.index);
    const put = (def: S.SymbolDef, x: number, y: number) => S.insertFragment(page.target, A, S.symbolFragment(def), [x, y]).ids[0]!;
    const end = (placement: string, name: string): S.RouteEnd => {
      const s = symbols().get(page.model().placements.get(placement)!.symbol)!;
      const r = S.resolveEndpoint(page.model(), symbols(), { placement, pin: s.pins.find((x) => x.name === name)!.id })!;
      return { at: r.pos, dir: r.dir };
    };
    const labels: S.RouteLabels = (pl) => ({ tag: pl.deviceId ? S.readDevices(p.s1.doc).get(pl.deviceId)?.tag.value ?? '' : '', rating: '' });
    const field = () => S.routeField(page.model(), symbols(), labels, undefined);
    return { p, page, symbols, put, end, field };
  };
  /** Schneidet oder berührt der Weg das Rechteck (ausser an den erlaubten Punkten)? */
  const hits = (path: S.Pt[], [x1, y1, x2, y2]: S.Box, allowed: S.Pt[] = []) => {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!];
      const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 250;
      for (let k = 0; k <= steps; k++) {
        const q: S.Pt = [a[0] + Math.sign(b[0] - a[0]) * k * 250, a[1] + Math.sign(b[1] - a[1]) * k * 250];
        if (allowed.some((x) => x[0] === q[0] && x[1] === q[1])) continue;
        if (q[0] >= x1 && q[0] <= x2 && q[1] >= y1 && q[1] <= y2) return true;
      }
    }
    return false;
  };
  const frameOf = (t: ReturnType<typeof setup>, id: string): S.Box => {
    const pl = t.page.model().placements.get(id)!;
    const s = t.symbols().get(pl.symbol)!;
    const f = s.geometry.find((g) => g.t === 'line' && g.closed) as Extract<S.SymbolShape, { t: 'line' }>;
    const xs = f.pts.map((q) => q[0] + pl.pos[0]), ys = f.pts.map((q) => q[1] + pl.pos[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const power = S.POWER_LIBRARY.find((s) => s.name.startsWith('Weidmüller PRO TOP3 480W'))!;
  const miniserver = S.LOXONE_LIBRARY.find((s) => s.id === 'loxone:miniserver')!;

  it('Bildschirmfoto: Netzteil unten an Miniserver oben, aussen herum und nie durch einen Kasten', () => {
    const t = setup();
    const psu = t.put(power, 5000, 15000), mini = t.put(miniserver, 25000, 13000);
    for (const [name, target] of [['1+', '+24V'], ['1-', 'GND']] as const) {
      const [a, b] = [t.end(psu, name), t.end(mini, target)];
      const path = S.findRoute(t.field(), a, b)!;
      expect(path, name).not.toBeNull();
      // Zuerst nach unten aus dem Netzteil, zuletzt von oben in den Miniserver.
      expect([path[1]![0] === a.at[0] && path[1]![1] > a.at[1], path.at(-2)![0] === b.at[0] && path.at(-2)![1] < b.at[1]], name).toEqual([true, true]);
      expect(hits(path, frameOf(t, psu), [a.at]), name).toBe(false);
      expect(hits(path, frameOf(t, mini), [b.at]), name).toBe(false);
      expect(S.routeAllowed(t.field(), path, a, b), name).toBe(true);
    }
  });

  it('läuft nicht auf einer anderen Leitung entlang und überquert keine Kennzeichen', () => {
    const t = setup();
    const psu = t.put(power, 5000, 15000), mini = t.put(miniserver, 25000, 13000);
    const [a, b] = [t.end(psu, '1+'), t.end(mini, '+24V')];
    const first = S.findRoute(t.field(), a, b)!;
    S.connect(t.page.doc, A, t.symbols(), { type: 'pin', placement: psu, pin: '1+' }, { type: 'pin', placement: mini, pin: '+24V' }, first.slice(1, -1), undefined, { routed: true });
    const [c, d] = [t.end(psu, '1-'), t.end(mini, 'GND')];
    const second = S.findRoute(t.field(), c, d)!;
    const segs = (path: S.Pt[]) => path.slice(1).map((q, i) => [path[i]!, q] as const);
    for (const [p1, q1] of segs(first)) for (const [p2, q2] of segs(second)) {
      const sameLine = (p1[0] === q1[0] && p2[0] === q2[0] && p1[0] === p2[0]) || (p1[1] === q1[1] && p2[1] === q2[1] && p1[1] === p2[1]);
      if (!sameLine) continue;
      const axis = p1[0] === q1[0] ? 1 : 0;
      const [lo1, hi1, lo2, hi2] = [Math.min(p1[axis], q1[axis]), Math.max(p1[axis], q1[axis]), Math.min(p2[axis], q2[axis]), Math.max(p2[axis], q2[axis])];
      expect(Math.min(hi1, hi2) - Math.max(lo1, lo2), JSON.stringify([first, second])).toBeLessThan(0);
    }
    // Kennzeichen der beiden Geräte bleiben frei.
    const labels = S.routeField(t.page.model(), t.symbols(), (pl) => ({ tag: pl.deviceId ? S.readDevices(t.p.s1.doc).get(pl.deviceId)?.tag.value ?? '' : '', rating: '' }));
    const tags = [psu, mini].map((id) => {
      const pl = t.page.model().placements.get(id)!;
      const shape = S.placementShapes(pl, t.symbols().get(pl.symbol), S.readDevices(t.p.s1.doc).get(pl.deviceId!)!.tag.value).find((s) => s.t === 'text' && s.label === 'tag') as Extract<S.SymbolShape, { t: 'text' }>;
      const inside = labels.boxes.filter((bx) => bx[0] <= shape.at[0] && shape.at[0] <= bx[2] + 1 && bx[1] <= shape.at[1] && shape.at[1] <= bx[3]);
      // Das kleinste: Das Rechteck des Symbols enthält den Anker ebenfalls.
      return inside.sort((x, y) => (x[2] - x[0]) * (x[3] - x[1]) - (y[2] - y[0]) * (y[3] - y[1]))[0]!;
    });
    for (const tag of tags) { expect(tag).toBeDefined(); expect(hits(second, tag)).toBe(false); expect(hits(first, tag)).toBe(false); }
  });

  it('weicht Hinweisen aus der Auswertung aus (Zweck der Klemme)', () => {
    const t = setup();
    // Ein Symbol weit weg, damit `labels` aufgerufen wird; der Hinweis liegt quer über dem geraden Weg.
    const psu = t.put(power, 5000, 30000);
    const note: Extract<S.Shape, { t: 'text' }> = { t: 'text', at: [12000, 20100], text: 'Licht Küche', size: 220, anchor: 'start' };
    const field = S.routeField(t.page.model(), t.symbols(), (pl) => ({ tag: '', rating: '', ...(pl.id === psu ? { notes: [note] } : {}) }));
    const a: S.RouteEnd = { at: [10000, 20000], dir: null }, b: S.RouteEnd = { at: [20000, 20000], dir: null };
    const path = S.findRoute(field, a, b)!;
    expect(path).not.toBeNull();
    expect(path.length).toBeGreaterThan(2);
    expect(hits(path, [12000, 19800, 13500, 20200])).toBe(false);
  });

  it('behält die einfache Führung, wenn sie den Regeln genügt', () => {
    const t = setup();
    t.put(power, 5000, 15000);
    const mini = t.put(miniserver, 25000, 13000), below = t.put(power, 5000, 30000);
    // Miniserver unten (LAN) an Netzteil weiter unten (L1): Die Z-Form mit dem Querstück auf halber Höhe ist frei.
    const [top, c] = [t.end(mini, 'LAN'), t.end(below, 'L1')];
    const simple = S.route(top.at, top.dir, c.at, c.dir);
    expect([simple.length, S.routeAllowed(t.field(), simple, top, c)]).toEqual([4, true]);
    expect(S.findRoute(t.field(), top, c)).toEqual(simple);
  });

  it('gibt immer denselben Weg, folgt Zwischenpunkten und meldet null, wenn nichts geht', () => {
    const t = setup();
    const psu = t.put(power, 5000, 15000), mini = t.put(miniserver, 25000, 13000);
    const [a, b] = [t.end(psu, '1+'), t.end(mini, '+24V')];
    expect(S.findRoute(t.field(), a, b)).toEqual(S.findRoute(t.field(), a, b));
    const via: S.Pt = [12000, 25000];
    const viaPath = S.findRoute(t.field(), a, b, [via])!;
    expect(viaPath.some((q) => q[0] === via[0] && q[1] === via[1]) || viaPath.slice(1).some((q, i) => {
      const p0 = viaPath[i]!; return (p0[0] === q[0] && q[0] === via[0] && Math.min(p0[1], q[1]) <= via[1] && via[1] <= Math.max(p0[1], q[1])) || (p0[1] === q[1] && q[1] === via[1] && Math.min(p0[0], q[0]) <= via[0] && via[0] <= Math.max(p0[0], q[0]));
    })).toBe(true);
    // Eingeschlossen: vier Balken rund um das Ziel.
    const field = t.field();
    const closed: S.RouteField = { ...field, boxes: [...field.boxes, [b.at[0] - 3000, b.at[1] - 3000, b.at[0] + 3000, b.at[1] - 2500], [b.at[0] - 3000, b.at[1] - 3000, b.at[0] - 2500, b.at[1] + 3000], [b.at[0] + 2500, b.at[1] - 3000, b.at[0] + 3000, b.at[1] + 3000], [b.at[0] - 3000, b.at[1] + 2500, b.at[0] + 3000, b.at[1] + 3000]] };
    expect(S.findRoute(closed, a, b)).toBeNull();
    // Nicht im Raster: einfache Führung.
    expect(S.findRoute(field, { at: [a.at[0] + 10, a.at[1]], dir: 'down' }, b)).toBeNull();
  });
});

describe('Wegsuche in den Befehlen', () => {
  const power = S.POWER_LIBRARY.find((s) => s.name.startsWith('Weidmüller PRO TOP3 480W'))!;
  const miniserver = S.LOXONE_LIBRARY.find((s) => s.id === 'loxone:miniserver')!;
  const setup = () => {
    const p = plant(), page = p.page(p.s1, '1');
    const symbols = () => S.readSymbols(p.index);
    const put = (def: S.SymbolDef, x: number, y: number) => S.insertFragment(page.target, A, S.symbolFragment(def), [x, y]).ids[0]!;
    const psu = put(power, 5000, 15000), mini = put(miniserver, 25000, 13000);
    // Nach dem Setzen: Erst dann kennt die Symboltabelle die eingefrorenen Fassungen.
    const routing: S.Routing = { symbols: symbols(), field: (model, skip) => S.routeField(model, symbols(), undefined, undefined, skip) };
    const ends = (c: S.Connection) => [c.a, c.b].map((e) => { const r = S.resolveEndpoint(page.model(), symbols(), e)!; return { at: r.pos, dir: r.dir }; }) as [S.RouteEnd, S.RouteEnd];
    /** Leitung 1+ → +24V, gesucht und mit Merker. */
    const wire = (from = '1+', to = '+24V', routed = true) => {
      const pin = (placement: string, id: string): S.WireTarget => ({ type: 'pin', placement, pin: id });
      const c0 = { a: { placement: psu, pin: from }, b: { placement: mini, pin: to } } as S.Connection;
      const [a, b] = ends(c0);
      const path = S.findRoute(routing.field(page.model(), new Set()), a, b)!;
      S.connect(page.doc, A, symbols(), pin(psu, from), pin(mini, to), path.slice(1, -1), undefined, { routed });
      return [...page.model().connections.values()].find((c) => 'placement' in c.a && c.a.pin === from)!.id;
    };
    const valid = (id: string) => {
      const c = page.model().connections.get(id)!;
      const path = S.connectionRoute(page.model(), symbols(), c)!;
      return S.routeAllowed(routing.field(page.model(), new Set([id])), path, ...ends(c));
    };
    return { p, page, symbols, routing, psu, mini, wire, valid };
  };

  it('Verschieben sucht angehängte auto-Leitungen neu, von Hand geführte bleiben; Rückgängig stellt alles her', () => {
    const t = setup();
    const auto = t.wire('1+', '+24V'), manual = t.wire('1-', 'GND', false);
    const before = t.page.model();
    const viaManual = before.connections.get(manual)!.via;
    const moved = S.moveElements(t.page.doc, A, [t.psu], [0, 5000], t.routing);
    const after = t.page.model();
    expect(after.connections.get(auto)!.via).not.toEqual(before.connections.get(auto)!.via);
    expect(t.valid(auto)).toBe(true);
    expect([after.connections.get(manual)!.via, after.connections.get(manual)!.routed]).toEqual([viaManual, null]);
    S.undoCommand(A, moved);
    expect(t.page.model().connections.get(auto)!.via).toEqual(before.connections.get(auto)!.via);
    expect(t.page.model().placements.get(t.psu)!.pos).toEqual(before.placements.get(t.psu)!.pos);
  });

  it('Drehen sucht neu; ohne Wegsuche bleibt alles wie bisher', () => {
    const t = setup();
    const auto = t.wire();
    const via = t.page.model().connections.get(auto)!.via;
    S.moveElements(t.page.doc, A, [t.mini], [2500, 0]);
    expect(t.page.model().connections.get(auto)!.via).toEqual(via);
    S.orientElements(t.page.doc, A, [t.psu], 'rotate', t.routing);
    expect(t.valid(auto)).toBe(true);
  });

  it('Verlauf zurücksetzen sucht neu und setzt den Merker; Ziehen eines Teilstücks nimmt ihn weg', () => {
    const t = setup();
    const id = t.wire('1+', '+24V', false);
    S.resetRoute(t.page.doc, A, [id], t.routing);
    expect([t.page.model().connections.get(id)!.routed, t.valid(id)]).toEqual(['auto', true]);
    S.moveSegment(t.page.doc, A, t.symbols(), id, 1, 1000);
    expect(t.page.model().connections.get(id)!.routed).toBeNull();
    // Ohne Wegsuche wie bisher: Zwischenpunkte weg, Merker weg.
    S.resetRoute(t.page.doc, A, [id]);
    expect([t.page.model().connections.get(id)!.via, t.page.model().connections.get(id)!.routed]).toEqual([[], null]);
  });
});

describe('Wegsuche beim mehrpoligen Verbinden', () => {
  it('Netzteil L1, L2, L3, PE an Schienen: alle Pole gesucht oder parallel, regelgerecht, mit Merker', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const rails = Object.fromEntries(['L1', 'L2', 'L3', 'N', 'PE'].map((n, i) => [n, p.rail(page, n, 3000 + i * 500)]));
    const power = S.POWER_LIBRARY.find((s) => s.name.startsWith('Weidmüller PRO TOP3 480W'))!;
    // Ein Hindernis zwischen Netzteil und Schienen: ein zweites Netzteil genau darüber.
    const psu = S.insertFragment(page.target, A, S.symbolFragment(power), [10000, 15000]).ids[0]!;
    S.insertFragment(page.target, A, S.symbolFragment(power), [10000, 9000]);
    const symbols = S.readSymbols(p.index);
    const field = S.routeField(page.model(), symbols);
    const from: S.WireTarget = { type: 'pin', placement: psu, pin: 'L1' }, to: S.WireTarget = { type: 'rail', rail: rails.L1!, x: 9500 };
    const plan = S.planPoles(page.model(), symbols, S.readIndex(p.index), S.readTerminals(p.s1.doc), from, to, 4, [], field);
    expect(plan.pairs).toHaveLength(4);
    expect(plan.pairs.every((pair) => pair.routed)).toBe(true);
    let planned = field;
    for (const pair of plan.pairs) {
      const dir = (t: S.WireTarget) => (t.type === 'pin' ? S.resolveEndpoint(page.model(), symbols, t)!.dir : null);
      const path = S.route(pair.from.at, dir(pair.from.target), pair.to.at, dir(pair.to.target), pair.via);
      expect(S.routeAllowed(planned, path, { at: pair.from.at, dir: dir(pair.from.target) }, { at: pair.to.at, dir: dir(pair.to.target) }), JSON.stringify(path)).toBe(true);
      planned = S.withPaths(planned, [path]);
    }
    S.connectPoles(page.doc, A, symbols, plan);
    expect([...page.model().connections.values()].map((c) => c.routed)).toEqual(['auto', 'auto', 'auto', 'auto']);
    // Ohne Feld wie bisher: ohne Merker.
    const old = S.planPoles(page.model(), symbols, S.readIndex(p.index), S.readTerminals(p.s1.doc), { type: 'pin', placement: psu, pin: '1+' }, { type: 'rail', rail: rails.L1!, x: 30000 }, 1, []);
    expect(old.pairs.map((pair) => pair.routed)).toEqual([false]);
  });
});
