/**
 * Input.spec.ts — exercises the public contract of `Input.vue`.
 *
 * Covers task 11.8 + requirement 26.7 (aria-invalid on validation error)
 * and design §6.7 (text entry primitive):
 *   - native `<input>` defaults to `type="text"`
 *   - `v-model` round-trip (emit on input, reflect prop changes)
 *   - `error` truthy → `aria-invalid="true"`, falsy → attribute absent
 *   - `error` string renders as a sibling `role="alert"` message
 *   - `prefixIcon` wires through the shared `Icon` wrapper
 *   - `suffix` renders plain-text adornment
 *   - `disabled`, native `type`, and `placeholder` forward to the DOM
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { nextTick } from 'vue';

import Input from './Input.vue';

describe('Input.vue', () => {
  it('renders a native <input> with type="text" by default', () => {
    const wrapper = mount(Input);
    const input = wrapper.find('input');
    expect(input.exists()).toBe(true);
    expect(input.attributes('type')).toBe('text');
  });

  it('updates the DOM value when modelValue changes', async () => {
    const wrapper = mount(Input, { props: { modelValue: 'hola' } });
    expect(wrapper.find('input').element.value).toBe('hola');

    await wrapper.setProps({ modelValue: 'adiós' });
    expect(wrapper.find('input').element.value).toBe('adiós');
  });

  it('emits update:modelValue on input (v-model round-trip)', async () => {
    const wrapper = mount(Input, { props: { modelValue: '' } });
    const input = wrapper.find('input');
    await input.setValue('envío 123');

    const emitted = wrapper.emitted('update:modelValue');
    expect(emitted).toBeTruthy();
    // Last emission carries the full string the user typed.
    expect(emitted?.at(-1)).toEqual(['envío 123']);
  });

  it('sets aria-invalid="true" when error is truthy', () => {
    const wrapper = mount(Input, { props: { error: 'Campo requerido' } });
    expect(wrapper.find('input').attributes('aria-invalid')).toBe('true');
  });

  it('omits aria-invalid when error is falsy', async () => {
    const wrapper = mount(Input);
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined();

    await wrapper.setProps({ error: false });
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined();

    await wrapper.setProps({ error: '' });
    expect(wrapper.find('input').attributes('aria-invalid')).toBeUndefined();
  });

  it('sets aria-invalid="true" when error is boolean true (no message)', () => {
    const wrapper = mount(Input, { props: { error: true } });
    expect(wrapper.find('input').attributes('aria-invalid')).toBe('true');
    // A boolean-only error flags the field but does not render a message.
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('renders a role="alert" node with the error string', () => {
    const message = 'El correo es inválido';
    const wrapper = mount(Input, { props: { error: message } });
    const alert = wrapper.find('[role="alert"]');
    expect(alert.exists()).toBe(true);
    expect(alert.text()).toBe(message);
  });

  it('associates the error message via aria-describedby', () => {
    const wrapper = mount(Input, { props: { error: 'Falta este campo' } });
    const input = wrapper.find('input');
    const alert = wrapper.find('[role="alert"]');
    const describedBy = input.attributes('aria-describedby');
    expect(describedBy).toBeDefined();
    expect(describedBy).toBe(alert.attributes('id'));
  });

  it('renders an Icon for prefixIcon', () => {
    const wrapper = mount(Input, { props: { prefixIcon: 'Search' } });
    // Icon.vue renders a Lucide <svg> with a "lucide" class.
    const svg = wrapper.find('svg');
    expect(svg.exists()).toBe(true);
    expect(svg.attributes('class') ?? '').toContain('lucide');
  });

  it('renders plain-text prefix when prefixIcon is absent', () => {
    const wrapper = mount(Input, { props: { prefix: '$' } });
    expect(wrapper.find('svg').exists()).toBe(false);
    expect(wrapper.text()).toContain('$');
  });

  it('renders plain-text suffix', () => {
    const wrapper = mount(Input, { props: { suffix: 'kg' } });
    expect(wrapper.text()).toContain('kg');
  });

  it('forwards the disabled attribute to the native input', async () => {
    const wrapper = mount(Input, { props: { disabled: true } });
    expect(wrapper.find('input').attributes('disabled')).toBeDefined();

    await wrapper.setProps({ disabled: false });
    expect(wrapper.find('input').attributes('disabled')).toBeUndefined();
  });

  it('updates the native input type when the prop changes', async () => {
    const wrapper = mount(Input, { props: { type: 'text' } });
    expect(wrapper.find('input').attributes('type')).toBe('text');

    await wrapper.setProps({ type: 'password' });
    expect(wrapper.find('input').attributes('type')).toBe('password');

    await wrapper.setProps({ type: 'email' });
    expect(wrapper.find('input').attributes('type')).toBe('email');
  });

  it('forwards placeholder text to the native input', () => {
    const wrapper = mount(Input, { props: { placeholder: 'Escribe aquí' } });
    expect(wrapper.find('input').attributes('placeholder')).toBe('Escribe aquí');
  });

  it('respects an explicit id prop', async () => {
    const wrapper = mount(Input, {
      props: { id: 'email-field', error: 'Invalido' },
    });
    await nextTick();
    const input = wrapper.find('input');
    expect(input.attributes('id')).toBe('email-field');
    expect(input.attributes('aria-describedby')).toBe('email-field-error');
    expect(wrapper.find('[role="alert"]').attributes('id')).toBe(
      'email-field-error',
    );
  });

  it('forwards name and autocomplete attributes', () => {
    const wrapper = mount(Input, {
      props: { name: 'password', autocomplete: 'current-password' },
    });
    const input = wrapper.find('input');
    expect(input.attributes('name')).toBe('password');
    expect(input.attributes('autocomplete')).toBe('current-password');
  });
});
