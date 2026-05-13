/**
 * Shared injection key for RadioGroup → Radio communication.
 * @internal
 */
import type { InjectionKey } from 'vue';
import type { RadioGroupContext } from './types.js';

export const RADIO_GROUP_KEY: InjectionKey<RadioGroupContext> = Symbol('RadioGroup');
