/**
 * Unit tests for the `Result` helpers (task 4.3).
 */

import { describe, expect, it } from 'vitest';

import {
  err,
  flatMap,
  fromPromise,
  fromThrowing,
  isErr,
  isOk,
  map,
  mapErr,
  ok,
  unwrap,
  unwrapOr,
  unwrapOrElse,
} from '../result';

describe('Result constructors + narrowing', () => {
  it('ok() produces a success and isOk narrows to `value`', () => {
    const r = ok(42);
    expect(r.ok).toBe(true);
    if (isOk(r)) {
      expect(r.value).toBe(42);
    }
  });

  it('err() produces a failure and isErr narrows to `error`', () => {
    const e = new Error('boom');
    const r = err<number>(e);
    expect(r.ok).toBe(false);
    if (isErr(r)) {
      expect(r.error).toBe(e);
    }
  });
});

describe('map / mapErr / flatMap', () => {
  it('map transforms the value side only', () => {
    const r = map(ok(2), (n) => n * 3);
    expect(r).toEqual({ ok: true, value: 6 });
  });

  it('map is a no-op on err', () => {
    const e = new Error('boom');
    const r = map(err<number>(e), (n) => n * 3);
    expect(r).toEqual({ ok: false, error: e });
  });

  it('mapErr transforms the error side only', () => {
    const r = mapErr(err<number, string>('oops'), (s) => s.toUpperCase());
    expect(r).toEqual({ ok: false, error: 'OOPS' });
  });

  it('mapErr is a no-op on ok', () => {
    const r = mapErr(ok<number, string>(1), (s) => s.toUpperCase());
    expect(r).toEqual({ ok: true, value: 1 });
  });

  it('flatMap short-circuits on err', () => {
    const chain = flatMap(err<number, string>('bad'), (n) => ok(n + 1));
    expect(chain).toEqual({ ok: false, error: 'bad' });
  });

  it('flatMap continues on ok', () => {
    const chain = flatMap(ok(2), (n) => ok(n + 1));
    expect(chain).toEqual({ ok: true, value: 3 });
  });
});

describe('unwrap / unwrapOr / unwrapOrElse', () => {
  it('unwrap returns the value for ok', () => {
    expect(unwrap(ok('hello'))).toBe('hello');
  });

  it('unwrap throws for err', () => {
    expect(() => unwrap(err(new Error('boom')))).toThrow('boom');
  });

  it('unwrapOr returns the fallback for err', () => {
    expect(unwrapOr(err<string, string>('nope'), 'fallback')).toBe('fallback');
  });

  it('unwrapOrElse computes a fallback from the error', () => {
    expect(unwrapOrElse(err<string, string>('nope'), (e) => e + '!')).toBe(
      'nope!',
    );
  });
});

describe('fromThrowing / fromPromise', () => {
  it('fromThrowing wraps a successful call', () => {
    const r = fromThrowing(() => 1 + 1);
    expect(r).toEqual({ ok: true, value: 2 });
  });

  it('fromThrowing wraps a throw into err', () => {
    const r = fromThrowing<number>(() => {
      throw new Error('boom');
    });
    expect(r.ok).toBe(false);
  });

  it('fromPromise resolves ok for a resolving promise', async () => {
    const r = await fromPromise(Promise.resolve('hi'));
    expect(r).toEqual({ ok: true, value: 'hi' });
  });

  it('fromPromise resolves err for a rejecting promise', async () => {
    const r = await fromPromise(Promise.reject(new Error('boom')));
    expect(r.ok).toBe(false);
  });
});
