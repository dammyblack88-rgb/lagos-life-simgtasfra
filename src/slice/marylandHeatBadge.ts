export function createMarylandHeatBadge(): (wantedLevel: number) => void {
  const badge = document.createElement('div');
  badge.id = 'maryland-heat-badge';
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-live', 'polite');
  badge.style.cssText =
    'position:fixed;left:12px;top:230px;z-index:10002;padding:3px 7px;' +
    'border:1px solid rgba(211,169,78,.65);border-radius:12px;' +
    'background:rgba(16,18,20,.92);color:#f5f2eb;' +
    'font:700 9px/1.2 Arial,sans-serif;letter-spacing:.5px;pointer-events:none';
  document.body.appendChild(badge);

  return (wantedLevel: number): void => {
    const level = Math.max(0, Math.floor(wantedLevel));
    const label = level === 0 ? 'Clear' : level === 1 ? 'LASTMA' :
      level === 2 ? 'Patrol' : 'RRS';
    badge.textContent = `LAGOS · ${label}`;
    badge.style.color = level === 0 ? '#8bd49b' : level === 1 ? '#f0d48b' :
      level === 2 ? '#9ccaff' : '#ff9388';
  };
}
