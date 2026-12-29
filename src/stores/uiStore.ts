/**
 * Nexus Agents Studio — UI Store (Zustand)
 * Preferências de interface gravadas no navegador.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
  onboardingComplete: boolean;
  setOnboardingComplete: (done: boolean) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      onboardingComplete: false,
      setOnboardingComplete: (done) => set({ onboardingComplete: done }),
    }),
    { name: 'nexus-ui-preferences' }
  )
);
