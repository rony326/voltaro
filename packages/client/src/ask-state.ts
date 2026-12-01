/**
 * Rückfragen in der Oberfläche statt der Fenster des Browsers: Sie sehen aus wie der Rest, lassen sich beschriften und
 * in Tests bedienen. Eine Frage zur Zeit, weitere warten in der Reihenfolge des Eintreffens.
 */
export interface Field { label: string; value: string }
export type Request =
  | { kind: 'confirm'; message: string; action: string; resolve: (ok: boolean) => void }
  | { kind: 'form'; title: string; fields: Field[]; action: string; resolve: (values: string[] | null) => void };

let queue: Request[] = [];
const listeners = new Set<() => void>();
const notify = () => { for (const l of listeners) l(); };

export const current = (): Request | null => queue[0] ?? null;
export const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Nur für Tests: verwirft alle Fragen. */
export const reset = () => { queue = []; listeners.clear(); };

/** Beantwortet die aktuelle Frage: `true` oder `false` bei Rückfragen, die Werte oder `null` bei Formularen. */
export function settle(answer: boolean | string[] | null): void {
  const request = queue.shift();
  if (!request) return;
  if (request.kind === 'confirm') request.resolve(answer === true);
  else request.resolve(Array.isArray(answer) ? answer : null);
  notify();
}

const push = (request: Request) => { queue.push(request); notify(); };

export const ask = {
  /** `action` benennt die Handlung auf dem Knopf («Löschen», nicht «OK»). */
  confirm: (message: string, action: string) => new Promise<boolean>((resolve) => push({ kind: 'confirm', message, action, resolve })),
  /** Fragt und führt `task` nur nach «Ja» aus. */
  run: async (message: string, action: string, task: () => unknown): Promise<void> => { if (await ask.confirm(message, action)) await task(); },
  form: (title: string, fields: Field[], action: string) => new Promise<string[] | null>((resolve) => push({ kind: 'form', title, fields, action, resolve })),
};
