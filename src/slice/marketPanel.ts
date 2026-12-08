import { SliceSave } from './save';

export interface MarketPanelItem {
  id: string;
  name: string;
  cost: number;
}

export function createMarketPanel(opts: {
  getItems: () => MarketPanelItem[];
  getSave: () => SliceSave;
  onBuy: (itemId: string) => { ok: boolean; reason?: string };
  onOpenChange?: (open: boolean) => void;
}) {
  const root = document.createElement('div');
  root.id = 'maryland-market-panel';
  root.style.cssText =
    'position:fixed;top:16px;right:16px;z-index:9999;width:280px;padding:12px;' +
    'background:rgba(16,18,20,0.92);color:#f5f2eb;font:14px/1.4 system-ui,sans-serif;' +
    'border:1px solid rgba(255,255,255,0.16);border-radius:8px;display:none;';

  let open = false;

  const render = (status = '') => {
    const save = opts.getSave();
    const rows = opts
      .getItems()
      .map((item) => {
        const owned = save.inventory[item.id] ?? 0;
        const disabled = save.naira < item.cost ? 'disabled' : '';
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-top:1px solid rgba(255,255,255,0.1);">
            <div>
              <div><strong>${item.name}</strong></div>
              <div style="font-size:12px;opacity:0.8;">₦${item.cost.toLocaleString()} · Owned ${owned}</div>
            </div>
            <button data-buy="${item.id}" ${disabled} style="padding:4px 10px;cursor:pointer;">Buy</button>
          </div>`;
      })
      .join('');

    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong>Maryland Market</strong>
        <span>₦${save.naira.toLocaleString()}</span>
      </div>
      ${rows || '<div>No items</div>'}
      ${status ? `<div style="margin-top:8px;font-size:12px;color:#f3c669;">${status}</div>` : ''}`;

    root.querySelectorAll<HTMLButtonElement>('button[data-buy]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.buy!;
        const res = opts.onBuy(id);
        render(res.ok ? 'Saved.' : res.reason ?? 'Failed.');
      };
    });
  };

  const setOpen = (next: boolean) => {
    open = next;
    root.style.display = open ? 'block' : 'none';
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      render();
    }
    opts.onOpenChange?.(open);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'm' || e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(!open);
  };

  document.body.appendChild(root);
  document.addEventListener('keydown', onKeyDown, true);

  return {
    setOpen,
    refresh: () => open && render(),
    destroy: () => {
      document.removeEventListener('keydown', onKeyDown, true);
      root.remove();
    },
  };
}
