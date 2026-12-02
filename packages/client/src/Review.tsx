import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { can, FIELD_NAMES, hasRevisionEntry, KIND_NAMES, nextRevision, revisionFromSnapshot, setSetting, SHEETS, T, type Comparison, type Difference, type Id, type LocationNode, type QrCode } from '@voltaro/shared';
import { api, errorText, type ReviewOverview, type Revision, type Version } from './api';
import { Shapes } from './editor/elements';
import type { ProjectSession } from './session';
import { ask } from './ask-state';

/** `to`: Kennung eines Stands oder `current`. */
type CompareRequest = { from: Id; to: string; location?: Id };
const when = (value: string) => new Date(value).toLocaleString('de-CH');

export function Review({ session }: { session: ProjectSession }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useSyncExternalStore(session.main.subscribe, session.main.getRevision);
  const base = `/projects/${session.project.id}`;
  const [data, setData] = useState<ReviewOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState<CompareRequest | null>(null);
  const load = useCallback(async () => { try { setData(await api<ReviewOverview>('GET', `${base}/review`)); } catch (e) { setError(errorText(e)); } }, [base]);
  useEffect(() => { void load(); }, [load, snap.reviewRevision]);
  const run = async (task: () => Promise<unknown>) => {
    setError(null); setBusy(true);
    try { await task(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); await load(); }
  };
  const may = (p: Parameters<typeof can>[1]) => can(session.role, p);
  const cabinets = snap.tree.plants.flatMap((p) => p.locations.map((l) => ({ location: l, name: `${p.tag.value}${l.tag.value} ${l.name.value}` })));
  const cabinetName = (id: Id | null) => cabinets.find((c) => c.location.id === id)?.name ?? '?';
  if (!data) return error ? <p className="alert" role="alert">{error}</p> : <p>{T.loading}</p>;
  const adopt = (s: Version | Revision) => {
    const { key, value } = revisionFromSnapshot({ ...s, kind: 'locationId' in s ? 'revision' : 'version', locationId: 'locationId' in s ? s.locationId : null, decidedAt: 'decidedAt' in s ? s.decidedAt : null });
    session.run(() => setSetting(session.doc, session.ctx, key, value));
  };
  const adoptButton = (s: Version | Revision) => {
    if (!may('edit')) return null;
    const state = hasRevisionEntry(session.doc, s.id);
    return state === 'present' ? <span className="muted">{T.reviewAdopted}</span> : <button onClick={() => adopt(s)}>{T.reviewAdopt}</button>;
  };
  const restore = (id: Id, label: string, location?: Id) => {
    void ask.run(T.reviewConfirmRestore(label), T.askRestore, () => run(async () => {
      const { skipped } = await api<{ skipped: Id[] }>('POST', `${base}/snapshots/${id}/restore`, location ? { locationId: location } : {});
      if (skipped.length) setError(T.reviewSkipped(skipped.map(cabinetName).join(', ')));
    }));
  };
  return (
    <div className="review">
      {error && <p className="alert" role="alert">{error}</p>}
      <h3>{T.reviewCabinets}</h3>
      <table className="grid"><thead><tr><th>{T.location}</th><th>{T.reviewState}</th><th>{T.reviewActions}</th></tr></thead>
        <tbody>{cabinets.map((c) => <Cabinet key={c.location.id} location={c.location} name={c.name} data={data} busy={busy} unsaved={snap.unsynced > 0} may={may}
          submit={(label, note) => run(() => api('POST', `${base}/revisions`, { locationId: c.location.id, label, note }))}
          approve={(id) => run(() => api('POST', `${base}/revisions/${id}/approve`))}
          reject={(id, reason) => run(() => api('POST', `${base}/revisions/${id}/reject`, { reason }))}
          base={base}
          reopen={() => { void ask.run(T.reviewConfirmReopen, T.askProceed, () => run(() => api('POST', `${base}/locations/${c.location.id}/reopen`))); }}
          compare={(from) => setCompare({ from, to: 'current', location: c.location.id })} />)}</tbody></table>
      {snap.unsynced > 0 && <p className="muted">{T.reviewWaitSaved}</p>}

      <h3>{T.reviewRevisions}</h3>
      {data.revisions.length === 0 ? <p className="muted">{T.reviewNone}</p> : <ul className="list">{data.revisions.map((r) => (
        <li key={r.id}><span><b>{cabinetName(r.locationId)} · {r.label}</b> {T.reviewStatus[r.status]} <span className="muted">{r.note} · {r.createdBy}, {when(r.createdAt)}{r.decidedBy && ` · ${r.decidedBy}, ${when(r.decidedAt!)}`}{r.reason && ` · ${r.reason}`}</span></span>
          <span><a className="button" href={`/api${base}/snapshots/${r.id}/file`} download>{T.reviewFile}</a>
            {r.status === 'approved' && <a className="button" href={`/api${base}/snapshots/${r.id}/pdf`} download>PDF</a>}
            <button onClick={() => setCompare({ from: r.id, to: 'current', location: r.locationId })}>{T.reviewCompare}</button>
            {adoptButton(r)}
            {may('edit') && <button disabled={busy} onClick={() => restore(r.id, r.label, r.locationId)}>{T.reviewRestore}</button>}</span></li>))}</ul>}

      <h3>{T.reviewVersions}</h3>
      {may('edit') && <NewVersion busy={busy || snap.unsynced > 0} create={(name, note) => run(() => api('POST', `${base}/versions`, { name, note }))} />}
      {data.versions.length === 0 ? <p className="muted">{T.reviewNone}</p> : <ul className="list">{data.versions.map((v) => (
        <li key={v.id}><span><b>{v.label}</b> <span className="muted">{v.note} · {v.createdBy}, {when(v.createdAt)}</span></span>
          <span><a className="button" href={`/api${base}/snapshots/${v.id}/file`} download>{T.reviewFile}</a>
            <button onClick={() => setCompare({ from: v.id, to: 'current' })}>{T.reviewCompare}</button>
            {adoptButton(v)}
            {may('edit') && <button disabled={busy} onClick={() => restore(v.id, v.label)}>{T.reviewRestore}</button>}</span></li>))}</ul>}
      {compare && <Compare key={JSON.stringify(compare)} base={base} request={compare} snapshots={[...data.versions, ...data.revisions]} cabinets={cabinets} cabinetName={cabinetName} change={setCompare} />}
    </div>
  );
}

interface CabinetProps {
  location: LocationNode; name: string; data: ReviewOverview; busy: boolean; unsaved: boolean; may: (p: 'edit' | 'approve') => boolean;
  submit: (label: string, note: string) => Promise<boolean>; approve: (id: Id) => Promise<boolean>; reject: (id: Id, reason: string) => Promise<boolean>; base: string; reopen: () => void; compare: (from: Id) => void;
}
function Cabinet({ location, name, data, busy, unsaved, may, submit, approve, reject, base, reopen, compare }: CabinetProps) {
  const revisions = data.revisions.filter((r) => r.locationId === location.id);
  const lock = data.locks.find((l) => l.locationId === location.id);
  const open = revisions.find((r) => r.status === 'submitted');
  const last = revisions.find((r) => r.status === 'approved');
  const [label, setLabel] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const suggestion = nextRevision(revisions.filter((r) => r.status === 'approved').map((r) => r.label));
  return (<>
    <tr data-testid={`cabinet-${location.tag.value}`}>
      <td>{name}</td>
      <td>{lock ? T.reviewReleased(lock.label) : open ? T.reviewWaiting(open.label, open.createdBy) : last ? T.reviewEditingAfter(last.label) : T.reviewOpen}</td>
      <td>
        {!lock && !open && may('edit') && <form className="row" onSubmit={(e) => { e.preventDefault(); void submit(label ?? suggestion, note).then((ok) => { if (ok) { setLabel(null); setNote(''); } }); }}>
          <input aria-label={T.reviewIndex} className="short" required maxLength={20} value={label ?? suggestion} onChange={(e) => setLabel(e.target.value)} />
          <input aria-label={T.reviewNote} placeholder={T.reviewNote} required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={busy || unsaved}>{T.reviewSubmit}</button>
        </form>}
        {open && may('approve') && <div className="row">
          <button className="primary" disabled={busy} onClick={() => void approve(open.id)}>{T.reviewApprove}</button>
          <input aria-label={T.reviewReason} placeholder={T.reviewReason} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button disabled={busy || !reason.trim()} onClick={() => void reject(open.id, reason).then((ok) => ok && setReason(''))}>{T.reviewReject}</button>
        </div>}
        {open && <button onClick={() => compare(open.id)}>{T.reviewSinceSubmit}</button>}
        {lock && <button onClick={() => compare(lock.snapshotId)}>{T.reviewDeviation(lock.label)}</button>}
        {lock && may('edit') && <button disabled={busy} onClick={reopen}>{T.reviewReopen}</button>}
      </td>
    </tr>
    {may('edit') && <tr><td colSpan={3}><ShareLink base={base} locationId={location.id} name={name} busy={busy} /></td></tr>}
  </>);
}

interface ShareStatus { active: boolean; url?: string; qr?: QrCode; lastUsedAt?: string | null }
/** QR-Code als Rechtecke aus dem Zahlenraster, mit vier Modulen Ruhezone. Kein HTML aus fremden Daten. */
function QrImage({ qr, label }: { qr: QrCode; label: string }) {
  const quiet = 4, side = qr.size + 2 * quiet;
  return (
    <svg className="share-qr" role="img" aria-label={label} viewBox={`0 0 ${side} ${side}`} width={160} height={160} shapeRendering="crispEdges">
      <rect width={side} height={side} fill="#fff" />
      {qr.dark.map((on, i) => on ? <rect key={i} x={quiet + (i % qr.size)} y={quiet + Math.floor(i / qr.size)} width={1} height={1} fill="#000" /> : null)}
    </svg>
  );
}
function ShareLink({ base, locationId, name, busy }: { base: string; locationId: Id; name: string; busy: boolean }) {
  const path = `${base}/locations/${locationId}/share-link`;
  const [status, setStatus] = useState<ShareStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => { try { setStatus(await api<ShareStatus>('GET', path)); } catch (e) { setError(errorText(e)); } }, [path]);
  useEffect(() => { void load(); }, [load]);
  const act = async (method: 'POST' | 'DELETE') => {
    setError(null); setNote(null); setWorking(true);
    try { await api(method, path); } catch (e) { setError(errorText(e)); } finally { setWorking(false); await load(); }
  };
  const copy = async () => {
    setError(null);
    try { await navigator.clipboard.writeText(status!.url!); setNote(T.shareCopied); } catch {
      input.current?.focus(); input.current?.select(); setNote(T.shareCopyFailed);
    }
  };
  const off = busy || working;
  return (
    <section className="share" aria-label={`${T.shareTitle} ${name}`}>
      <h4>{T.shareTitle}</h4>
      {error && <p className="alert" role="alert">{error}</p>}
      {status?.active && status.url && status.qr ? <>
        <div className="row">
          <input ref={input} readOnly aria-label={T.shareLink} value={status.url} onFocus={(e) => e.currentTarget.select()} />
          <button disabled={off} onClick={() => void copy()}>{T.shareCopy}</button>
          <button disabled={off} onClick={() => { void ask.run(T.shareConfirmReissue, T.shareReissue, () => act('POST')); }}>{T.shareReissue}</button>
          <button disabled={off} onClick={() => { void ask.run(T.shareConfirmRevoke, T.shareRevoke, () => act('DELETE')); }}>{T.shareRevoke}</button>
        </div>
        {note && <p className="muted" role="status">{note}</p>}
        <QrImage qr={status.qr} label={T.shareQr} />
        <p className="muted">{status.lastUsedAt ? T.shareLastUsed(when(status.lastUsedAt)) : T.shareNeverUsed}</p>
      </> : status && <div className="row"><span className="muted">{T.shareNone}</span><button disabled={off} onClick={() => void act('POST')}>{T.shareIssue}</button></div>}
      <p className="muted">{T.shareHint}</p>
    </section>
  );
}

function NewVersion({ busy, create }: { busy: boolean; create: (name: string, note: string) => Promise<boolean> }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); void create(name, note).then((ok) => { if (ok) { setName(''); setNote(''); } }); }}>
      <input aria-label={T.reviewVersionName} placeholder={T.reviewVersionName} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      <input aria-label={T.reviewVersionNote} placeholder={T.reviewVersionNote} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <button disabled={busy}>{T.reviewCreateVersion}</button>
    </form>
  );
}

interface CompareProps {
  base: string; request: CompareRequest; snapshots: (Version | Revision)[]; cabinets: { location: LocationNode; name: string }[];
  cabinetName: (id: Id) => string; change: (request: CompareRequest) => void;
}
function Compare({ base, request, snapshots, cabinets, cabinetName, change }: CompareProps) {
  const [result, setResult] = useState<(Comparison & { truncated: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    const query = new URLSearchParams({ from: request.from, to: request.to, ...(request.location ? { location: request.location } : {}) });
    api<Comparison & { truncated: boolean }>('GET', `${base}/compare?${query}`).then((r) => { if (!stale) setResult(r); }, (e: unknown) => { if (!stale) setError(errorText(e)); });
    return () => { stale = true; };
  }, [base, request]);
  const title = (s: Version | Revision) => ('locationId' in s && s.locationId ? `${cabinetName(s.locationId)} · ${s.label}` : s.label);
  const options = snapshots.map((s) => <option key={s.id} value={s.id}>{title(s)}</option>);
  const line = (c: Difference) => (c.kind === 'setting' ? `${T.reviewSetting} ${c.label}` : `${KIND_NAMES[c.kind]} ${c.label}`);
  const value = (field: string, text: string) => (['pos', 'via', 'a', 'b', 'order'].includes(field) ? '' : text || '–');
  return (
    <section className="compare" aria-label={T.reviewComparison}>
      <h3>{T.reviewComparison}</h3>
      <div className="row">
        <label className="plain">{T.reviewFrom}<select value={request.from} onChange={(e) => change({ ...request, from: e.target.value })}>{options}</select></label>
        <label className="plain">{T.reviewTo}<select value={request.to} onChange={(e) => change({ ...request, to: e.target.value })}><option value="current">{T.reviewCurrent}</option>{options}</select></label>
        <label className="plain">{T.scope}<select value={request.location ?? ''} onChange={(e) => change({ from: request.from, to: request.to, ...(e.target.value ? { location: e.target.value } : {}) })}>
          <option value="">{T.scopeAll}</option>{cabinets.map((c) => <option key={c.location.id} value={c.location.id}>{c.name}</option>)}
        </select></label>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {!result && !error && <p>{T.loading}</p>}
      {result && result.changes.length === 0 && result.pages.length === 0 && <p role="status">{T.reviewNoDifference}</p>}
      {result?.truncated && <p className="alert">{T.reviewTruncated}</p>}
      {result && result.changes.length > 0 && <table className="grid" data-testid="changes"><tbody>{result.changes.map((c) => (
        <tr key={`${c.kind}${c.id}`}><td>{T.reviewChange[c.change]}</td><td>{line(c)}</td>
          <td>{c.fields.map((f) => <div key={f.field}>{FIELD_NAMES[f.field] ?? f.field}{value(f.field, f.before) || value(f.field, f.after) ? `: ${value(f.field, f.before)} → ${value(f.field, f.after)}` : ''}</div>)}</td></tr>))}</tbody></table>}
      {result?.pages.map((p) => (
        <figure key={p.pageId} data-testid="page-diff">
          <figcaption>{T.reviewPage} {p.number} {p.name} · {T.reviewChange[p.status]} · <span className="diff-removed">{T.reviewLegendRemoved}</span> <span className="diff-added">{T.reviewLegendAdded}</span></figcaption>
          <svg viewBox={`0 0 ${SHEETS[p.format].width} ${SHEETS[p.format].height}`} role="img" aria-label={`${T.reviewPage} ${p.number}`} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <g className="diff-same"><Shapes shapes={p.same} /></g><g className="diff-removed"><Shapes shapes={p.removed} /></g><g className="diff-added"><Shapes shapes={p.added} /></g>
          </svg>
        </figure>))}
    </section>
  );
}
