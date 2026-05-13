/**
 * `CarrierRegistry` — in-memory catalogue of every registered
 * {@link ICarrierAdapter} (task 18.2).
 *
 * Design refs:
 *   - §3.3 — "a new carrier = new adapter file + two catalog rows
 *     + configure rate card. Zero core code changes." The registry
 *     is the place the adapter surfaces at runtime.
 *   - §1.8 — tables that belong to a single module are accessed
 *     through that module's public surface; the registry is the
 *     `carriers` module's single adapter-lookup surface.
 *
 * Requirement refs:
 *   - 7.2 — the registry rejects duplicate registrations. Double-
 *     registering the same `carrierCode` is a fatal error the boot
 *     path surfaces loudly so a misconfigured module cannot silently
 *     shadow another carrier's behaviour.
 *
 * Lifecycle:
 *   - Adapters are supplied through the {@link CARRIER_ADAPTERS} DI
 *     token as an array; the registry's `onModuleInit` hook
 *     registers each one. Adapters that want to self-register at
 *     runtime (e.g. Phase 3 tenant-uploaded manual carriers) call
 *     {@link register} directly.
 *   - The registry does NOT persist anything to the DB — the
 *     `carrier_catalog` table is the persistent view, this map is
 *     the runtime dispatch table.
 */

import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';

import {
  CARRIER_ADAPTERS,
  type ICarrierAdapter,
} from '../domain/carrier-adapter';
import {
  CarrierDuplicateRegistrationError,
  CarrierNotRegisteredError,
} from '../domain/errors';
import { CarrierCapability } from '../domain/types';

@Injectable()
export class CarrierRegistry implements OnModuleInit {
  private readonly logger = new Logger(CarrierRegistry.name);

  /**
   * Primary storage. Keyed on `carrierCode` so the registry rejects
   * duplicate registrations in O(1). Values are the adapter
   * instances themselves — we never copy; adapters are stateless
   * in the MVP and adding state is a later-task concern.
   */
  private readonly adapters = new Map<string, ICarrierAdapter>();

  constructor(
    @Optional()
    @Inject(CARRIER_ADAPTERS)
    private readonly injected: readonly ICarrierAdapter[] = [],
  ) {}

  onModuleInit(): void {
    for (const adapter of this.injected) {
      this.register(adapter);
    }
  }

  /**
   * Register a single adapter. Throws
   * {@link CarrierDuplicateRegistrationError} when the `carrierCode`
   * is already taken — a hard fail is correct here because silent
   * replacement could flip an in-flight quoting run onto a stale
   * implementation (requirement 7.2).
   */
  register(adapter: ICarrierAdapter): void {
    const code = adapter.carrierCode;
    if (typeof code !== 'string' || code.length === 0) {
      throw new TypeError(
        'CarrierRegistry.register: adapter.carrierCode must be a non-empty string.',
      );
    }
    if (this.adapters.has(code)) {
      throw new CarrierDuplicateRegistrationError(code);
    }
    this.adapters.set(code, adapter);
    this.logger.log(
      `Registered carrier "${code}" with capabilities [${adapter.capabilities.join(', ')}].`,
    );
  }

  /**
   * Lookup an adapter by `carrierCode`. Throws
   * {@link CarrierNotRegisteredError} (HTTP 404) when the code is
   * unknown so the quoting orchestrator fails fast instead of
   * silently dropping the carrier from a quote list.
   */
  getByCode(code: string): ICarrierAdapter {
    const adapter = this.adapters.get(code);
    if (adapter === undefined) {
      throw new CarrierNotRegisteredError(code);
    }
    return adapter;
  }

  /**
   * Non-throwing variant of {@link getByCode}. Returns `null` when
   * the code is unknown. Tests + observability endpoints use this
   * to inspect the registry without catching an exception.
   */
  tryGetByCode(code: string): ICarrierAdapter | null {
    return this.adapters.get(code) ?? null;
  }

  /**
   * Snapshot of every registered adapter, in registration order.
   * Returned as a frozen array so callers cannot mutate the
   * registry through the return value. Quoting uses this when the
   * caller did not pre-filter by capability.
   */
  listRegistered(): readonly ICarrierAdapter[] {
    return Object.freeze([...this.adapters.values()]);
  }

  /**
   * Filter adapters that advertise a specific capability. Quoting
   * uses `listForCapability(CarrierCapability.QUOTE)` to fan out;
   * the tracking workers use `TRACK`; the webhook router uses
   * `WEBHOOK`.
   */
  listForCapability(
    capability: CarrierCapability,
  ): readonly ICarrierAdapter[] {
    const out: ICarrierAdapter[] = [];
    for (const adapter of this.adapters.values()) {
      if (adapter.capabilities.includes(capability)) {
        out.push(adapter);
      }
    }
    return Object.freeze(out);
  }

  /**
   * Number of adapters currently registered. Exposed so boot-time
   * health checks can assert "at least one carrier is available".
   */
  size(): number {
    return this.adapters.size;
  }
}
