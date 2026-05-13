/**
 * Unit tests for {@link RequirePermission} (task 9.6).
 *
 * The decorator is a thin wrapper over `SetMetadata` — we pin:
 *   - the reflected metadata key matches the documented constant
 *     (`permissions:code`) so a drifted refactor surfaces here;
 *   - the reflected value is exactly the permission code passed in
 *     (no wrapping / transformation);
 *   - the decorator works as both a method and class decorator so the
 *     guard's `getAllAndOverride` lookup order (handler → class) can
 *     rely on metadata being present at either level.
 *
 * We read the reflection metadata directly through Nest's `Reflector`,
 * mirroring the call the global guard performs.
 */

import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import {
  PERMISSION_METADATA_KEY,
  RequirePermission,
} from '../decorators/require-permission.decorator';

describe('@RequirePermission — metadata shape', () => {
  it('PERMISSION_METADATA_KEY matches the guard contract string', () => {
    expect(PERMISSION_METADATA_KEY).toBe('permissions:code');
  });

  it('attaches the code to the method via SetMetadata', () => {
    class Ctrl {
      @RequirePermission('shipment.label.purchase')
      purchase(): void {
        // handler body irrelevant — decorator sets metadata at decoration time
      }
    }

    const reflector = new Reflector();
    const code = reflector.get<string>(
      PERMISSION_METADATA_KEY,
      Ctrl.prototype.purchase,
    );
    expect(code).toBe('shipment.label.purchase');
  });

  it('attaches the code to the class when applied at the class level', () => {
    @RequirePermission('backoffice.rates.edit')
    class Ctrl {
      edit(): void {
        // class-level metadata is read via `getClass()` in the guard
      }
    }

    const reflector = new Reflector();
    const code = reflector.get<string>(PERMISSION_METADATA_KEY, Ctrl);
    expect(code).toBe('backoffice.rates.edit');
  });

  it('lets handler-level metadata override class-level metadata (guard lookup order)', () => {
    @RequirePermission('backoffice.rates.edit')
    class Ctrl {
      @RequirePermission('audit.log.read')
      readLog(): void {
        // the guard uses getAllAndOverride(..., [handler, class])
        // so the handler value wins over the class value
      }
    }

    const reflector = new Reflector();
    const resolved = reflector.getAllAndOverride<string>(
      PERMISSION_METADATA_KEY,
      [Ctrl.prototype.readLog, Ctrl],
    );
    expect(resolved).toBe('audit.log.read');
  });
});
