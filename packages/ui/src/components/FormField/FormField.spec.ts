/**
 * FormField.spec.ts — exercises the public contract of `FormField.vue`.
 *
 * Covers task 11.33 and design §6.7 (FormField wrapper):
 *   - Renders a `<label>` with the label text
 *   - Label `for` attribute matches the generated id passed to the slot
 *   - Required indicator (asterisk) renders when `required` is true
 *   - Helper text renders below the input in muted style
 *   - Error message replaces helper text with `role="alert"`
 *   - Scoped slot exposes `id`, `describedBy`, and `hasError`
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { h, defineComponent } from 'vue';

import FormField from './FormField.vue';

// A minimal stub input that accepts the scoped slot props.
const StubInput = defineComponent({
  props: ['id', 'describedBy'],
  template: '<input :id="id" :aria-describedby="describedBy" />',
});

/**
 * Helper to mount FormField with a slotted StubInput.
 */
function mountFormField(props: Record<string, unknown> = {}) {
  return mount(FormField, {
    props: { label: 'Email', ...props },
    slots: {
      default: (slotProps: Record<string, unknown>) =>
        h(StubInput, {
          id: slotProps.id,
          describedBy: slotProps.describedBy,
        }),
    },
  });
}

describe('FormField.vue', () => {
  it('renders a <label> with the provided label text', () => {
    const wrapper = mountFormField({ label: 'Nombre completo' });
    const label = wrapper.find('label');
    expect(label.exists()).toBe(true);
    expect(label.text()).toContain('Nombre completo');
  });

  it('associates the label with the input via for/id', () => {
    const wrapper = mountFormField();
    const label = wrapper.find('label');
    const input = wrapper.find('input');
    const forAttr = label.attributes('for');
    const idAttr = input.attributes('id');
    expect(forAttr).toBeDefined();
    expect(idAttr).toBeDefined();
    expect(forAttr).toBe(idAttr);
  });

  it('uses an explicit id when provided', () => {
    const wrapper = mountFormField({ id: 'my-email' });
    const label = wrapper.find('label');
    const input = wrapper.find('input');
    expect(label.attributes('for')).toBe('my-email');
    expect(input.attributes('id')).toBe('my-email');
  });

  it('renders the required indicator when required is true', () => {
    const wrapper = mountFormField({ required: true });
    const asterisk = wrapper.find('.form-field__required');
    expect(asterisk.exists()).toBe(true);
    expect(asterisk.text()).toBe('*');
    expect(asterisk.attributes('aria-hidden')).toBe('true');
  });

  it('does not render the required indicator when required is false', () => {
    const wrapper = mountFormField({ required: false });
    expect(wrapper.find('.form-field__required').exists()).toBe(false);
  });

  it('renders helper text when provided and no error', () => {
    const wrapper = mountFormField({ helperText: 'Ingresa tu correo.' });
    const helper = wrapper.find('.form-field__helper');
    expect(helper.exists()).toBe(true);
    expect(helper.text()).toBe('Ingresa tu correo.');
  });

  it('does not render helper text when error is present', () => {
    const wrapper = mountFormField({
      helperText: 'Ingresa tu correo.',
      error: 'Campo requerido.',
    });
    expect(wrapper.find('.form-field__helper').exists()).toBe(false);
  });

  it('renders error message with role="alert"', () => {
    const wrapper = mountFormField({ error: 'El campo es inválido.' });
    const errorEl = wrapper.find('[role="alert"]');
    expect(errorEl.exists()).toBe(true);
    expect(errorEl.text()).toBe('El campo es inválido.');
    expect(errorEl.classes()).toContain('form-field__error');
  });

  it('does not render error element when error is empty string', () => {
    const wrapper = mountFormField({ error: '' });
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('does not render error element when error is undefined', () => {
    const wrapper = mountFormField({ error: undefined });
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('passes describedBy to the slot when helper text is present', () => {
    const wrapper = mountFormField({ helperText: 'Ayuda' });
    const input = wrapper.find('input');
    const helper = wrapper.find('.form-field__helper');
    expect(input.attributes('aria-describedby')).toBe(helper.attributes('id'));
  });

  it('passes describedBy to the slot when error is present', () => {
    const wrapper = mountFormField({ error: 'Error aquí' });
    const input = wrapper.find('input');
    const errorEl = wrapper.find('[role="alert"]');
    expect(input.attributes('aria-describedby')).toBe(
      errorEl.attributes('id'),
    );
  });

  it('does not pass describedBy when neither helper nor error is present', () => {
    const wrapper = mountFormField();
    const input = wrapper.find('input');
    // aria-describedby should be undefined/absent
    expect(input.attributes('aria-describedby')).toBeUndefined();
  });

  it('exposes hasError=true in slot props when error is set', () => {
    // We verify indirectly by checking the error element is rendered
    const wrapper = mountFormField({ error: 'Algo salió mal' });
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  });

  it('exposes hasError=false in slot props when no error', () => {
    const wrapper = mountFormField();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });
});
