'use strict';

class TestFailure extends Error {
  constructor(message) {
    super(message);
    this.name = 'TestFailure';
  }
}

function assert(cond, msg) {
  if (!cond) throw new TestFailure(msg || 'Assertion failed');
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new TestFailure(`${label || 'Expected equality'}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

function assertApprox(actual, expected, tol, label) {
  if (typeof actual !== 'number' || !Number.isFinite(actual) || Math.abs(actual - expected) > tol) {
    throw new TestFailure(`${label || 'Expected approx'}: got ${actual}, expected ${expected} ± ${tol}`);
  }
}

function assertRange(val, min, max, label) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max) {
    throw new TestFailure(`${label || 'Expected range'}: got ${val}, expected [${min}, ${max}]`);
  }
}

function fail(msg) {
  throw new TestFailure(msg);
}

module.exports = {
  TestFailure,
  assert,
  assertEqual,
  assertApprox,
  assertRange,
  fail
};
