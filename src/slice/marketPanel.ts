import { SliceSave } from './save';

export interface MarketPanelItem {
  id: string;
  name: string;
  cost: number;
  reason: string;
}

export function createMarketPanel(opts: {
  getItems: () => MarketPanelItem[];
  getSave: () => SliceSave;
  onBuy: (itemId: string) => { ok: boolean; reason?: string };
  onOpenChange?: (open: boolean, restorePointerLock: boolean) => void;
}) {
  const root = document.createElement('div');
  root.id = 'maryland-market-panel';
  root.style.cssText =
    'position:fixed;top:16px;right:16px;z-index:9999;width:280px;padding:12px;' +
    'background:rgba(16,18,20,0.96);color:#f5f2eb;font:14px/1.4 system-ui,sans-serif;' +
    'border:1px solid rgba(211,169,78,0.75);border-radius:8px;display:none;';
  const prompt = document.createElement('div');
  prompt.id = 'maryland-market-prompt';
  prompt.textContent = '[M] Open Maryland market';
  prompt.style.cssText =
    'position:fixed;left:50%;bottom:68px;transform:translateX(-50%);z-index:9998;' +
    'padding:8px 14px;background:rgba(16,18,20,0.94);color:#f5f2eb;' +
    'border:1px solid rgba(211,169,78,0.75);border-left:3px solid #d3a94e;' +
    'border-radius:5px;font:600 13px/1.3 system-ui,sans-serif;letter-spacing:.2px;';

  let open = false;
  let restorePointerLockOnClose = false;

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
              <div style="font-size:12px;opacity:0.8;">₦${item.cost.toLocaleString()} · ${item.reason} · Owned ${owned}</div>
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
    if (next === open) return;
    open = next;
    root.style.display = open ? 'block' : 'none';
    prompt.style.display = open ? 'none' : 'block';
    if (open) {
      restorePointerLockOnClose = document.pointerLockElement !== null;
      if (document.pointerLockElement) document.exitPointerLock();
      render();
    }
    opts.onOpenChange?.(open, !open && restorePointerLockOnClose);
    if (!open) restorePointerLockOnClose = false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (open && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ']
      .indexOf(e.key.toLowerCase()) >= 0)
    {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key.toLowerCase() !== 'm' || e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(!open);
  };

  document.body.appendChild(root);
  document.body.appendChild(prompt);
  document.addEventListener('keydown', onKeyDown, true);

  return {
    setOpen,
    refresh: () => open && render(),
    destroy: () => {
      document.removeEventListener('keydown', onKeyDown, true);
      root.remove();
      prompt.remove();
    },
  };
}
