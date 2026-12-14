import test from 'node:test';
import assert from 'node:assert/strict';
import { gateStatus } from './pipeline';

const doc = (path: string, required: boolean, status: 'empty' | 'draft' | 'review' | 'approved') => ({
  path,
  title: path,
  required,
  status,
});

test('unapproved required documents block development', () => {
  const gate = gateStatus([doc('a', true, 'approved'), doc('b', true, 'draft'), doc('c', false, 'empty')]);
  assert.equal(gate.open, false);
  assert.equal(gate.approved, 1);
  assert.equal(gate.required, 2);
  assert.deepEqual(gate.missing, ['b']);
});

test('approving all required documents unlocks development', () => {
  const gate = gateStatus([doc('a', true, 'approved'), doc('b', true, 'approved'), doc('c', false, 'draft')]);
  assert.equal(gate.open, true);
  assert.deepEqual(gate.missing, []);
});

test('an empty required list does not unlock development', () => {
  assert.equal(gateStatus([]).open, false);
  assert.equal(gateStatus([doc('a', false, 'approved')]).open, false);
});
