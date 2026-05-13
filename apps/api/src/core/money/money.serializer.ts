/**
 * Thin facade around `Money.toJSON` / `Money.fromJSON` so DTO layers
 * can import the serializer without pulling the full value-object
 * into every call site (design §4.2 — keep `core/` light).
 *
 * Task 4.1.
 */

import { Money, type MoneyJson } from './money';

export const MoneySerializer = {
  toJSON(money: Money): MoneyJson {
    return money.toJSON();
  },
  fromJSON(json: MoneyJson): Money {
    return Money.fromJSON(json);
  },
} as const;
