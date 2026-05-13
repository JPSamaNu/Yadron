<script setup lang="ts">
  /**
   * ToastContainer.vue — fixed-position container that stacks toasts
   * at the top-right of the viewport (design §6.7, requirement 31.1).
   *
   * Mount this component once at the app root (e.g. in App.vue or
   * AppLayout). It reads from the shared reactive state managed by
   * `useToast()` and renders each active toast with proper stacking.
   */
  import Toast from './Toast.vue';
  import { useToast } from './useToast.js';

  const { toasts, dismiss } = useToast();

  function handleClose(id: string) {
    dismiss(id);
  }

  function handleAction(id: string) {
    const toast = toasts.value.find((t) => t.id === id);
    if (toast?.onAction) {
      toast.onAction();
    }
    dismiss(id);
  }
</script>

<template>
  <Teleport to="body">
    <div
      v-if="toasts.length > 0"
      class="toast-container"
      aria-label="Notificaciones"
    >
      <Toast
        v-for="toast in toasts"
        :key="toast.id"
        :id="toast.id"
        :variant="toast.variant"
        :title="toast.title"
        :description="toast.description"
        :duration="toast.duration"
        :action-label="toast.actionLabel"
        @close="handleClose"
        @action="handleAction"
      />
    </div>
  </Teleport>
</template>

<style scoped>
  .toast-container {
    position: fixed;
    top: var(--space-4);
    right: var(--space-4);
    z-index: 9999;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    pointer-events: none;
  }
</style>
