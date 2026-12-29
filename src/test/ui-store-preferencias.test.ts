import { describe, expect, it } from 'vitest';
import { useUIStore } from '@/stores/uiStore';

describe('useUIStore', () => {
  it('grava no navegador só o que a aplicação lê, sem estado de menu ou modal', () => {
    useUIStore.getState().setOnboardingComplete(true);

    const salvo = JSON.parse(localStorage.getItem('nexus-ui-preferences') ?? '{}');

    expect(salvo.state).toEqual({ onboardingComplete: true });
  });
});
