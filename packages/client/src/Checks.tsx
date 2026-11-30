import { useState } from 'react';
import { T, type CheckIssue } from '@voltaro/shared';

const PAGE_SIZE = 100;

export function Checks({ issues, onSelect, text }: { issues: CheckIssue[]; onSelect: (issue: CheckIssue) => void; text: (issue: CheckIssue) => string }) {
  const open = issues.filter((i) => !i.overridden);
  const [limit, setLimit] = useState(PAGE_SIZE);
  return (
    <section aria-label={T.checks}><h2>{T.checks} {open.length > 0 && <span className="count">{open.length}</span>}</h2>
      {issues.length === 0 && <p className="muted">{T.noIssues}</p>}
      <ul className="issues">{issues.slice(0, limit).map((i) => <li key={`${i.code}${i.id}${i.field}${i.pageId}`} className={i.overridden ? 'over' : i.code}><button onClick={() => onSelect(i)}>{text(i)}{i.overridden && ` (${T.overridden})`}</button></li>)}</ul>
      {issues.length > limit && <button onClick={() => setLimit(limit + PAGE_SIZE)}>{T.more} ({issues.length - limit})</button>}
    </section>
  );
}
