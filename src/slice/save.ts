export const SAVE_KEY = 'lagos_slice_v1';
const LEGACY_SAVE_KEY = 'lagos-life-progress';

export interface SliceSave {
  version: 1;
  naira: number;
  inventory: Record<string, number>;
  marylandTurfPassPaid?: boolean;
  activeEffects: {
    staminaBoostUntil?: number;
    generatorFuel?: number;
  };
}

export function loadSave(fallbackNaira = 15000): SliceSave {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { version: 1, naira: fallbackNaira, inventory: {}, activeEffects: {} };
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || typeof parsed.naira !== 'number') {
      return { version: 1, naira: fallbackNaira, inventory: {}, activeEffects: {} };
    }
    return {
      version: 1,
      naira: Math.max(0, Math.floor(parsed.naira)),
      inventory: parsed.inventory ?? {},
      marylandTurfPassPaid: parsed.marylandTurfPassPaid === true,
      activeEffects: parsed.activeEffects ?? {},
    };
  } catch {
    return { version: 1, naira: fallbackNaira, inventory: {}, activeEffects: {} };
  }
}

export function hasExistingWalletSave(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null ||
      localStorage.getItem(LEGACY_SAVE_KEY) !== null;
  } catch {
    return true;
  }
}

export function writeSave(save: SliceSave): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
}
