/**
 * Unit tests for {@link CarrierRegistry} (task 18.2).
 *
 * Requirement refs:
 *   - 7.1 — uniform adapter surface.
 *   - 7.2 — duplicate `carrierCode` registrations are rejected
 *     (the primary acceptance signal for this task).
 *
 * Drives in-memory stub adapters; no DB / HTTP / DI container.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import type { ICarrierAdapter } from '../../domain/carrier-adapter';
import {
  CarrierDuplicateRegistrationError,
  CarrierNotRegisteredError,
} from '../../domain/errors';
import { CarrierCapability } from '../../domain/types';
import { CarrierRegistry } from '../../services/carrier-registry.service';

function stubAdapter(
  carrierCode: string,
  capabilities: readonly CarrierCapability[] = [
    CarrierCapability.QUOTE,
    CarrierCapability.PURCHASE_LABEL,
  ],
): ICarrierAdapter {
  return {
    carrierCode,
    capabilities,
    quote: async () => [],
    purchaseLabel: async () => {
      throw new Error('not used in tests');
    },
    cancelLabel: async () => {
      // no-op
    },
    fetchTracking: async () => [],
    parseWebhook: async () => [],
  };
}

describe('CarrierRegistry', () => {
  let registry: CarrierRegistry;

  beforeEach(() => {
    registry = new CarrierRegistry([]);
    registry.onModuleInit();
  });

  describe('register', () => {
    it('accepts a fresh adapter and stores it', () => {
      const adapter = stubAdapter('yadron-internal');
      registry.register(adapter);

      expect(registry.size()).toBe(1);
      expect(registry.tryGetByCode('yadron-internal')).toBe(adapter);
    });

    it('rejects a duplicate carrierCode with a fatal error', () => {
      registry.register(stubAdapter('yadron-internal'));

      expect(() => registry.register(stubAdapter('yadron-internal'))).toThrow(
        CarrierDuplicateRegistrationError,
      );
      // The first adapter must remain the registered one.
      expect(registry.size()).toBe(1);
    });

    it('rejects empty or non-string carrierCode', () => {
      expect(() => registry.register(stubAdapter(''))).toThrow(TypeError);
      expect(registry.size()).toBe(0);
    });

    it('distinguishes unrelated adapters with different codes', () => {
      registry.register(stubAdapter('yadron-internal'));
      registry.register(stubAdapter('fedex'));

      expect(registry.size()).toBe(2);
      expect(registry.tryGetByCode('fedex')?.carrierCode).toBe('fedex');
      expect(registry.tryGetByCode('yadron-internal')?.carrierCode).toBe(
        'yadron-internal',
      );
    });
  });

  describe('getByCode', () => {
    it('returns the registered adapter by code', () => {
      const adapter = stubAdapter('fedex');
      registry.register(adapter);

      expect(registry.getByCode('fedex')).toBe(adapter);
    });

    it('throws CarrierNotRegisteredError when the code is unknown', () => {
      expect(() => registry.getByCode('does-not-exist')).toThrow(
        CarrierNotRegisteredError,
      );
    });

    it('tryGetByCode returns null instead of throwing', () => {
      expect(registry.tryGetByCode('does-not-exist')).toBeNull();
    });
  });

  describe('listRegistered / listForCapability', () => {
    it('lists every adapter in registration order', () => {
      const a = stubAdapter('a');
      const b = stubAdapter('b');
      const c = stubAdapter('c');
      registry.register(a);
      registry.register(b);
      registry.register(c);

      expect(registry.listRegistered()).toEqual([a, b, c]);
    });

    it('filters adapters by capability', () => {
      const quoter = stubAdapter('quoter', [CarrierCapability.QUOTE]);
      const tracker = stubAdapter('tracker', [CarrierCapability.TRACK]);
      const hybrid = stubAdapter('hybrid', [
        CarrierCapability.QUOTE,
        CarrierCapability.TRACK,
      ]);
      registry.register(quoter);
      registry.register(tracker);
      registry.register(hybrid);

      expect(
        registry
          .listForCapability(CarrierCapability.QUOTE)
          .map((a) => a.carrierCode),
      ).toEqual(['quoter', 'hybrid']);
      expect(
        registry
          .listForCapability(CarrierCapability.TRACK)
          .map((a) => a.carrierCode),
      ).toEqual(['tracker', 'hybrid']);
      expect(
        registry
          .listForCapability(CarrierCapability.CANCEL)
          .map((a) => a.carrierCode),
      ).toEqual([]);
    });

    it('list results cannot mutate the registry', () => {
      registry.register(stubAdapter('a'));
      const frozen = registry.listRegistered();

      expect(() => (frozen as ICarrierAdapter[]).push(stubAdapter('b'))).toThrow();
      expect(registry.size()).toBe(1);
    });
  });

  describe('onModuleInit', () => {
    it('registers every adapter passed through the injected array', () => {
      const pre = new CarrierRegistry([
        stubAdapter('one'),
        stubAdapter('two'),
        stubAdapter('three'),
      ]);
      pre.onModuleInit();

      expect(pre.size()).toBe(3);
      expect(pre.tryGetByCode('two')?.carrierCode).toBe('two');
    });

    it('duplicate adapter in the injected array surfaces at boot', () => {
      const pre = new CarrierRegistry([
        stubAdapter('dup'),
        stubAdapter('dup'),
      ]);
      expect(() => pre.onModuleInit()).toThrow(
        CarrierDuplicateRegistrationError,
      );
    });
  });
});
