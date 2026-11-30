import type { Readable } from 'node:stream';

export interface TarLimits { total: number; entry: number; entries: number }
const BLOCK = 512;

/** Liest ein entpacktes Tar-Archiv im Durchlauf. Es wird nie etwas auf die Platte geschrieben. */
export async function readTar(stream: Readable, wanted: (path: string) => boolean, onEntry: (path: string, data: Buffer, tooLarge: boolean) => void, limits: TarLimits): Promise<void> {
  let buffer: Buffer = Buffer.alloc(0);
  let total = 0, entries = 0;
  let current: { path: string; type: string; size: number; padded: number; keep: boolean; parts: Buffer[]; got: number } | null = null;
  let longPath: string | null = null;
  const text = (b: Buffer) => { const end = b.indexOf(0); return b.subarray(0, end < 0 ? b.length : end).toString('utf8'); };
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    total += chunk.length;
    if (total > limits.total) throw new Error('Das Archiv ist zu gross.');
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    for (;;) {
      if (!current) {
        if (buffer.length < BLOCK) break;
        const header = buffer.subarray(0, BLOCK);
        buffer = buffer.subarray(BLOCK);
        if (header.every((v) => v === 0)) continue;
        const sum = parseInt(text(header.subarray(148, 156)).trim(), 8);
        let actual = 256;
        for (let i = 0; i < BLOCK; i++) if (i < 148 || i >= 156) actual += header[i]!;
        const size = parseInt(text(header.subarray(124, 136)).trim() || '0', 8);
        if (sum !== actual || !Number.isFinite(size) || size < 0) throw new Error('Das Archiv ist beschädigt.');
        if (++entries > limits.entries) throw new Error('Das Archiv enthält zu viele Dateien.');
        const type = String.fromCharCode(header[156]!);
        const prefix = text(header.subarray(345, 500));
        const path: string = longPath ?? `${prefix ? `${prefix}/` : ''}${text(header.subarray(0, 100))}`;
        if (type !== 'x' && type !== 'L') longPath = null;
        const meta = type === 'x' || type === 'L';
        const file = type === '0' || type === '\0';
        const keep = (meta || (file && wanted(path))) && size <= limits.entry;
        if (file && wanted(path) && size > limits.entry) onEntry(path, Buffer.alloc(0), true);
        current = { path, type, size, padded: Math.ceil(size / BLOCK) * BLOCK, keep, parts: [], got: 0 };
      }
      const take = Math.min(buffer.length, current.padded - current.got);
      if (current.keep && take) current.parts.push(buffer.subarray(0, take));
      current.got += take;
      buffer = buffer.subarray(take);
      if (current.got < current.padded) break;
      if (current.keep) {
        const data = Buffer.concat(current.parts).subarray(0, current.size);
        if (current.type === 'L') longPath = text(data);
        else if (current.type === 'x') longPath = /\d+ path=([^\n]*)\n/.exec(data.toString('utf8'))?.[1] ?? null;
        else onEntry(current.path, data, false);
      }
      current = null;
    }
  }
  if (current) throw new Error('Das Archiv ist unvollständig.');
}
