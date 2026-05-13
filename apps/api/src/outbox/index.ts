/**
 * Public barrel for the `src/outbox` module (task 7.1).
 *
 * Feature modules should import `OutboxPublisher` from
 * `@/outbox` (or `../../outbox`) — never from
 * `../../outbox/outbox-publisher.service` — so the
 * `boundaries/no-private` ESLint rule keeps the module surface small.
 */

export { OutboxPublisher, MAX_PAYLOAD_BYTES } from './outbox-publisher.service';
export { OutboxModule } from './outbox.module';
export type {
  OutboxInsertInput,
  OutboxEventRow,
} from './outbox-publisher.service';
