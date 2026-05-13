/**
 * Public barrel for the `src/modules/accounts` module
 * (tasks 15.1 – 15.7).
 *
 * Design refs:
 *   - §3.2 — the module's documented public surface is
 *     `AccountService.create`, `ancestorsOf`, `subtreeOf`,
 *     `moveSubtree`, `getSettings`, `updateSettings`, plus the
 *     `account.created`, `account.moved`, `account.settings_updated`
 *     outbox events.
 *   - §1.8 / §5 — the `boundaries/no-private` ESLint rule forbids
 *     imports that reach inside a module's folder structure; every
 *     consumer imports from this barrel.
 *
 * Requirement refs: 29.2 (module boundaries), 29.8 / 29.9 (CONTRACT
 * and README live alongside the barrel).
 */

export { AccountsModule } from './accounts.module';

export {
  AccountService,
  ACCOUNTS_TOPIC,
  type CreateAccountInput,
  type MoveSubtreeInput,
} from './services/account.service';

export {
  DepthWarningService,
  DEFAULT_SOFT_DEPTH_LIMIT,
} from './services/depth-warning.service';

export {
  AccountRepository,
  HIERARCHY_CYCLE_SENTINEL,
  type InsertAccountInput,
} from './repositories/account.repository';

export type {
  Account,
  AccountSettings,
  AccountSettingsPatch,
  BillingModality,
  CreateAccountOutput,
  InvoiceFrequency,
  MoveSubtreeOutput,
  SoftDepthWarning,
  TaxDataSharingPolicy,
} from './domain/account-types';

export {
  HierarchyCycleForbiddenError,
  HierarchyCrossTenantMoveForbiddenError,
  HierarchySoftDepthWarningError,
} from './domain/errors';

export { CreateAccountDto, CreateAccountSchema } from './dto/create-account.dto';
export { MoveSubtreeDto, MoveSubtreeSchema } from './dto/move-subtree.dto';
export {
  UpdateAccountSettingsDto,
  UpdateAccountSettingsSchema,
} from './dto/update-account-settings.dto';

export { AccountsController } from './controllers/accounts.controller';
