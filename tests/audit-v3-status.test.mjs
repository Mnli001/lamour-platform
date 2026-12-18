import test from 'node:test';
import assert from 'node:assert/strict';
import { verdict } from '../audit-v3-status.mjs';

const base = () => ({ errors: [], exceptions: [], shots: [] });
const fx = (o) => ({ ...base(), fix02: o });

test('all requested checks PASS -> PASS, exit 0', () => {
  const v = verdict(fx({ F01: { status: 'PASS' }, F03: { status: 'PASS' } }), { fix02: true });
  assert.equal(v.status, 'PASS'); assert.equal(v.code, 0);
});
test('one FAIL hidden behind zero errors -> FAIL, exit 1', () => {
  const v = verdict(fx({ F01: { status: 'FAIL' }, F03: { status: 'PASS' } }), { fix02: true });
  assert.equal(v.status, 'FAIL'); assert.equal(v.code, 1); assert.match(v.reasons.join(), /F01: FAIL/);
});
test('BLOCKED keeps its reason and is not a PASS', () => {
  const v = verdict(fx({ F01: { status: 'PASS' }, F03: { status: 'BLOCKED', why: 'no AudioContext' } }), { fix02: true });
  assert.equal(v.status, 'BLOCKED'); assert.equal(v.code, 2); assert.match(v.reasons.join(), /no AudioContext/);
});
test('missing or empty result -> NOT RUN, non-zero', () => {
  assert.equal(verdict(fx({ F01: { status: 'PASS' } }), { fix02: true }).code, 2);
  assert.equal(verdict(fx({ F01: {}, F03: { status: 'PASS' } }), { fix02: true }).code, 2);
  assert.equal(verdict(base(), { fix02v: true }).code, 2);
});
test('FAIL wins over BLOCKED', () => {
  assert.equal(verdict(fx({ F01: { status: 'FAIL' }, F03: { status: 'BLOCKED' } }), { fix02: true }).status, 'FAIL');
});
test('shots only: needs every file and each one non-empty', () => {
  const T = { ...base(), shots: [{ bytes: 50000 }, { bytes: 40000 }] };
  assert.equal(verdict(T, { shots: 'hall', expectedShots: 2 }).status, 'PASS');
  assert.equal(verdict({ ...T, shots: [{ bytes: 50000 }, { bytes: 0 }] }, { shots: 'hall', expectedShots: 2 }).status, 'FAIL');
  assert.equal(verdict({ ...T, shots: [{ bytes: 50000 }] }, { shots: 'hall', expectedShots: 2 }).status, 'FAIL');
});
test('errors or page exceptions always FAIL', () => {
  assert.equal(verdict({ ...base(), errors: ['x'] }).status, 'FAIL');
  assert.equal(verdict({ ...base(), exceptions: ['y'] }).status, 'FAIL');
});
test('scenario script must return PASS itself', () => {
  assert.equal(verdict({ ...base(), script: { status: 'PASS' } }, { script: true }).code, 0);
  assert.equal(verdict({ ...base(), script: { status: 'FAIL', why: 'board fills frame' } }, { script: true }).code, 1);
  assert.equal(verdict({ ...base(), script: { status: 'BLOCKED' } }, { script: true }).code, 2);
  assert.equal(verdict(base(), { script: true }).code, 2);
});
test('perf and load need real numbers', () => {
  assert.equal(verdict({ ...base(), perf: [] }, { perf: true }).status, 'FAIL');
  assert.equal(verdict({ ...base(), perf: [{ frames: 400 }] }, { perf: true }).status, 'PASS');
  assert.equal(verdict({ ...base(), loadMedian: { cold: 8000, warm: undefined } }, { load: true }).status, 'FAIL');
});
