import { SliceSave, writeSave } from './save';

export interface CatalogPurchaseResult {
  ok: boolean;
  cost: number;
  apply: (save: SliceSave) => void;
}

export function buyCatalogItem(
  itemId: string,
  catalogBuy: (id: string) => CatalogPurchaseResult,
  save: SliceSave,
): { ok: boolean; reason?: string; save: SliceSave } {
  const res = catalogBuy(itemId);
  if (!res.ok) return { ok: false, reason: 'unavailable', save };
  if (save.naira < res.cost) return { ok: false, reason: 'insufficient_naira', save };

  const next: SliceSave = {
    ...save,
    naira: save.naira - res.cost,
    inventory: { ...save.inventory, [itemId]: (save.inventory[itemId] ?? 0) + 1 },
    activeEffects: { ...save.activeEffects },
  };
  res.apply(next);
  writeSave(next);
  return { ok: true, save: next };
}
