/**
 * Public barrel for the `src/modules/quoting` module (tasks 20.1 –
 * 20.6, 20.10).
 *
 * Design refs:
 *   - §3.3 — the module owns the multi-carrier fanout, effective-
 *     rate application, and the persisted `Quote` + `QuoteOption`
 *     surface. The `QuotingService` + `QuoteExpiryService` are the
 *     two consumers other modules talk to (shipments module calls
 *     `assertNotExpired(...)` at purchase time, requirement 10.2).
 *   - §1.8 / §5 — the `boundaries/no-private` ESLint rule forbids
 *     imports that reach inside the module's folder structure;
 *     every consumer imports from this barrel.
 *
 * Requirement refs: 29.2 (module boundaries), 29.8 / 29.9
 * (`CONTRACT.md` + `README.md` live alongside this barrel
 * document the public surface).
 */

export { QuotingModule } from './quoting.module';

// ---- Domain value types + constants --------------------------------------

export type {
  Quote,
  QuoteOption,
  QuoteStatus,
} from './domain/quote-types';
export { QUOTE_EXPIRY_MINUTES } from './domain/quote-types';

// ---- Expiry helpers (pure + service facade) ------------------------------

export {
  assertNotExpired,
  isExpired,
  type QuoteExpirable,
} from './domain/quote-expiry';

// ---- Fanout helpers (pure) -----------------------------------------------

export {
  fanoutQuote,
  runOneAdapter,
  QUOTE_FANOUT_TIMEOUT_MS,
  type AdapterFanoutResult,
} from './domain/quote-fanout';

// ---- Error taxonomy ------------------------------------------------------

export {
  QuoteExpiredError,
  QuoteNoCarriersAvailableError,
  QuoteNotFoundError,
} from './domain/errors';

// ---- Services ------------------------------------------------------------

export {
  QuotingService,
  type QuoteRequest,
  type QuoteResult,
} from './services/quoting.service';
export {
  EligibilityService,
  type EligibleCarrier,
} from './services/eligibility.service';
export { QuoteExpiryService } from './services/quote-expiry.service';

// ---- Repositories --------------------------------------------------------

export {
  QuoteRepository,
  type CreateQuoteInput,
  type CreateQuoteOptionInput,
} from './repositories/quote.repository';

// ---- DTOs ----------------------------------------------------------------

export {
  QuoteInputDto,
  QuoteInputSchema,
  toCarrierQuoteInput,
  type QuoteInputDtoInput,
} from './dto/quote-input.dto';

// ---- Controllers (Nest instantiates; exported for test scaffolding) ------

export { QuotesController } from './controllers/quotes.controller';
