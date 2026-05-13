/**
 * Stepper.spec.ts — exercises the public contract of `Stepper.vue`.
 *
 * Covers requirements 31.1 (MVP component vocabulary), 21.4 (onboarding
 * stepper non-interactive), and 32.1 (key-screen layout).
 *
 *   - renders an ordered list with the correct number of steps
 *   - derives step statuses from `currentStep` prop
 *   - respects explicit `StepItem.status` overrides
 *   - applies `aria-current="step"` on the active step only
 *   - completed steps render a check Icon
 *   - pending/active steps render a step number
 *   - descriptions render when provided
 *   - orientation class is applied correctly
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Stepper from './Stepper.vue';

import type { StepItem } from './types.js';

const THREE_STEPS: StepItem[] = [
  { label: 'Cuenta' },
  { label: 'Verificación' },
  { label: 'Completado' },
];

const FIVE_STEPS: StepItem[] = [
  { label: 'Email', description: 'Correo electrónico' },
  { label: 'Verificación', description: 'Confirma tu email' },
  { label: 'Contraseña', description: 'Crea tu contraseña' },
  { label: 'Dirección', description: 'Dirección del remitente' },
  { label: 'Listo', description: 'Primera cotización' },
];

describe('Stepper.vue', () => {
  it('renders an <ol> with role="list" and the correct number of <li> items', () => {
    const wrapper = mount(Stepper, {
      props: { items: THREE_STEPS, currentStep: 0 },
    });
    const ol = wrapper.find('ol');
    expect(ol.exists()).toBe(true);
    expect(ol.attributes('role')).toBe('list');
    expect(wrapper.findAll('li')).toHaveLength(3);
  });

  it('defaults to horizontal orientation', () => {
    const wrapper = mount(Stepper, {
      props: { items: THREE_STEPS },
    });
    expect(wrapper.find('ol').classes()).toContain('stepper--horizontal');
  });

  it('applies vertical orientation class when specified', () => {
    const wrapper = mount(Stepper, {
      props: { items: THREE_STEPS, orientation: 'vertical' },
    });
    expect(wrapper.find('ol').classes()).toContain('stepper--vertical');
  });

  describe('step status derivation from currentStep', () => {
    it('marks steps before currentStep as done', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 2 },
      });
      const items = wrapper.findAll('li');
      expect(items[0].classes()).toContain('stepper-item--done');
      expect(items[1].classes()).toContain('stepper-item--done');
    });

    it('marks the step at currentStep as active', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 1 },
      });
      const items = wrapper.findAll('li');
      expect(items[1].classes()).toContain('stepper-item--active');
    });

    it('marks steps after currentStep as pending', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 0 },
      });
      const items = wrapper.findAll('li');
      expect(items[1].classes()).toContain('stepper-item--pending');
      expect(items[2].classes()).toContain('stepper-item--pending');
    });

    it('marks all steps as done when currentStep exceeds last index', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 3 },
      });
      const items = wrapper.findAll('li');
      items.forEach((item) => {
        expect(item.classes()).toContain('stepper-item--done');
      });
    });
  });

  describe('explicit status overrides', () => {
    it('respects StepItem.status over currentStep derivation', () => {
      const items: StepItem[] = [
        { label: 'A', status: 'done' },
        { label: 'B', status: 'error' },
        { label: 'C' },
      ];
      const wrapper = mount(Stepper, {
        props: { items, currentStep: 0 },
      });
      const lis = wrapper.findAll('li');
      expect(lis[0].classes()).toContain('stepper-item--done');
      expect(lis[1].classes()).toContain('stepper-item--error');
      // Step C has no override, so it derives from currentStep (0 → pending since idx > 0)
      expect(lis[2].classes()).toContain('stepper-item--pending');
    });
  });

  describe('accessibility', () => {
    it('sets aria-current="step" on the active step only', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 1 },
      });
      const items = wrapper.findAll('li');
      expect(items[0].attributes('aria-current')).toBeUndefined();
      expect(items[1].attributes('aria-current')).toBe('step');
      expect(items[2].attributes('aria-current')).toBeUndefined();
    });

    it('does not set aria-current on any step when all are done', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 3 },
      });
      const items = wrapper.findAll('li');
      items.forEach((item) => {
        expect(item.attributes('aria-current')).toBeUndefined();
      });
    });
  });

  describe('indicator content', () => {
    it('renders a check Icon for completed steps', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 2 },
      });
      const items = wrapper.findAll('li');
      // First two steps are done
      const icon0 = items[0].findComponent({ name: 'Icon' });
      expect(icon0.exists()).toBe(true);
      expect(icon0.props('name')).toBe('Check');

      const icon1 = items[1].findComponent({ name: 'Icon' });
      expect(icon1.exists()).toBe(true);
      expect(icon1.props('name')).toBe('Check');
    });

    it('renders step numbers for active and pending steps', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 0 },
      });
      const items = wrapper.findAll('li');
      expect(items[0].find('.stepper-indicator-number').text()).toBe('1');
      expect(items[1].find('.stepper-indicator-number').text()).toBe('2');
      expect(items[2].find('.stepper-indicator-number').text()).toBe('3');
    });
  });

  describe('labels and descriptions', () => {
    it('renders step labels', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 0 },
      });
      const labels = wrapper.findAll('.stepper-label');
      expect(labels[0].text()).toBe('Cuenta');
      expect(labels[1].text()).toBe('Verificación');
      expect(labels[2].text()).toBe('Completado');
    });

    it('renders descriptions when provided', () => {
      const wrapper = mount(Stepper, {
        props: { items: FIVE_STEPS, currentStep: 0 },
      });
      const descriptions = wrapper.findAll('.stepper-description');
      expect(descriptions).toHaveLength(5);
      expect(descriptions[0].text()).toBe('Correo electrónico');
    });

    it('does not render description elements when not provided', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 0 },
      });
      expect(wrapper.findAll('.stepper-description')).toHaveLength(0);
    });
  });

  describe('connector lines', () => {
    it('renders connector lines between steps (not before the first)', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 1 },
      });
      const connectors = wrapper.findAll('.stepper-connector');
      // 3 steps → 2 connectors (not before first step)
      expect(connectors).toHaveLength(2);
    });

    it('marks connectors as done when the step they lead to is done or active', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 2 },
      });
      const connectors = wrapper.findAll('.stepper-connector');
      // Both connectors should be done (step 1 is done, step 2 is active)
      expect(connectors[0].classes()).toContain('stepper-connector--done');
      expect(connectors[1].classes()).toContain('stepper-connector--done');
    });

    it('does not mark connector as done for pending steps', () => {
      const wrapper = mount(Stepper, {
        props: { items: THREE_STEPS, currentStep: 0 },
      });
      const connectors = wrapper.findAll('.stepper-connector');
      connectors.forEach((connector) => {
        expect(connector.classes()).not.toContain('stepper-connector--done');
      });
    });
  });
});
