// Overall verdict for an audit-v3 run. Pure, so tests can feed it fake telemetry.
// Every check the command line asked for must come back with status PASS; anything else is not a PASS.
// Exit codes: 0 PASS, 1 FAIL, 2 BLOCKED / NOT RUN (asked for, but no proof).
export function expectedChecks(flags) {
  const out = [];
  if (flags.fix02) out.push('F01', 'F03');
  if (flags.fix02v) out.push('F02');
  return out;
}

export function verdict(T, flags = {}) {
  const reasons = [];
  let fail = false, blocked = false;
  if (T.errors?.length) { fail = true; reasons.push(`${T.errors.length} error(s)`); }
  if (T.exceptions?.length) { fail = true; reasons.push(`${T.exceptions.length} page exception(s)`); }
  for (const id of expectedChecks(flags)) {
    const r = T.fix02?.[id];
    if (!r || typeof r !== 'object' || !r.status) { blocked = true; reasons.push(`${id}: NOT RUN (no result)`); continue; }
    if (r.status === 'PASS') continue;
    if (r.status === 'BLOCKED' || r.status === 'NOT RUN') { blocked = true; reasons.push(`${id}: ${r.status}${r.why ? ' - ' + r.why : ''}`); }
    else { fail = true; reasons.push(`${id}: ${r.status}`); }
  }
  if (flags.script) {
    const r = T.script;
    if (!r || !r.status) { blocked = true; reasons.push('script: NOT RUN (no result)'); }
    else if (r.status === 'FAIL') { fail = true; reasons.push('script: FAIL' + (r.why ? ' - ' + r.why : '')); }
    else if (r.status !== 'PASS') { blocked = true; reasons.push(`script: ${r.status}${r.why ? ' - ' + r.why : ''}`); }
  }
  if (flags.shots) {
    const want = flags.expectedShots ?? 0, got = (T.shots || []).filter(s => s.bytes > 1000).length;
    if (!want) { blocked = true; reasons.push(`shots "${flags.shots}": unknown set`); }
    else if (got < want) { fail = true; reasons.push(`shots: ${got}/${want} non-empty files`); }
  }
  if (flags.perf) {
    const routes = T.perf?.routes || T.perf || [];
    if (!Array.isArray(routes) || !routes.length || routes.some(r => !(r.frames > 0))) { fail = true; reasons.push('perf: missing or empty routes'); }
  }
  if (flags.load) {
    if (!T.loadMedian || !(T.loadMedian.cold > 0) || !(T.loadMedian.warm > 0)) { fail = true; reasons.push('load: no median'); }
  }
  const status = fail ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS';
  return { status, code: status === 'PASS' ? 0 : status === 'FAIL' ? 1 : 2, reasons };
}
