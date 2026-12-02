import { describe, expect, it } from 'vitest';
import { liveStep, type LiveEvent, type LiveState } from '../src/useLiveText';

/** Spielt Ereignisse ab und sammelt die Übernahmen. */
function run(events: LiveEvent[], opts: { required?: boolean } = {}) {
  let state: LiveState = { start: '', draft: null, committed: null };
  const commits: string[] = [];
  for (const e of events) {
    const r = liveStep(state, e, opts);
    state = r.state;
    if (r.commit !== undefined) commits.push(r.commit);
  }
  return { state, commits };
}
const focus = (value: string): LiveEvent => ({ type: 'focus', value });
const input = (text: string): LiveEvent => ({ type: 'input', text });

describe('liveStep', () => {
  it('übernimmt nach der Pause und bei weiterem Tippen erneut', () => {
    expect(run([focus(''), input('Kü'), { type: 'pause' }]).commits).toEqual(['Kü']);
    expect(run([focus(''), input('Kü'), { type: 'pause' }, input('Küche'), { type: 'pause' }]).commits).toEqual(['Kü', 'Küche']);
  });
  it('Escape stellt den Startwert her, wenn schon übernommen wurde', () => {
    const r = run([focus('K1'), input('Kü'), { type: 'pause' }, { type: 'escape' }]);
    expect(r.commits).toEqual(['Kü', 'K1']);
    expect(r.state.draft).toBeNull();
  });
  it('Escape ohne vorherige Übernahme übernimmt nichts', () => {
    expect(run([focus('K1'), input('Kü'), { type: 'escape' }]).commits).toEqual([]);
  });
  it('Pflichtfeld: leere Eingabe wird nie übernommen', () => {
    expect(run([focus('K1'), input(''), { type: 'pause' }, { type: 'blur' }], { required: true }).commits).toEqual([]);
    expect(run([focus('K1'), input(''), { type: 'blur' }]).commits).toEqual(['']);
  });
  it('trimmt und übernimmt denselben Text nicht zweimal', () => {
    expect(run([focus(''), input('Küche '), { type: 'pause' }, input('Küche  '), { type: 'pause' }, { type: 'blur' }]).commits).toEqual(['Küche']);
  });
  it('Enter übernimmt sofort, unveränderter Text nicht', () => {
    expect(run([focus(''), input('Küche'), { type: 'enter' }]).commits).toEqual(['Küche']);
    expect(run([focus('Küche'), input('Küche'), { type: 'enter' }]).commits).toEqual([]);
  });
});
