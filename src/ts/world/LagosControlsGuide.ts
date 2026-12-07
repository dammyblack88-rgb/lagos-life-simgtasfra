export interface LagosControlsGuideActions
{
	canOpen(): boolean;
	setPaused(paused: boolean): void;
}

export class LagosControlsGuide
{
	private actions: LagosControlsGuideActions;
	private overlay: HTMLDivElement;
	private openState: boolean = false;

	constructor(actions: LagosControlsGuideActions)
	{
		this.actions = actions;
		this.overlay = document.createElement('div');
		this.overlay.style.cssText =
			'position:fixed;inset:0;z-index:15800;display:none;align-items:center;' +
			'justify-content:center;padding:16px;box-sizing:border-box;color:#f5f0e8;' +
			'font:13px/1.45 Arial,sans-serif;background:rgba(5,10,13,.58);backdrop-filter:blur(6px)';

		const panel = document.createElement('section');
		panel.style.cssText =
			'width:min(520px,100%);padding:22px;border:1px solid rgba(231,202,122,.35);' +
			'max-height:calc(100vh - 32px);overflow-y:auto;box-sizing:border-box;' +
			'border-radius:20px;background:linear-gradient(140deg,rgba(18,30,34,.97),rgba(7,12,16,.98));' +
			'box-shadow:0 24px 70px rgba(0,0,0,.55)';
		const heading = document.createElement('div');
		heading.textContent = 'FIELD GUIDE  /  CONTROLS';
		heading.style.cssText = 'color:#edcf7f;font-size:10px;font-weight:700;letter-spacing:1.6px';
		panel.appendChild(heading);

		const controls: Array<[string, string]> = [
			['WASD', 'Move and steer'],
			['SHIFT', 'Sprint while moving'],
			['SPACE', 'Jump'],
			['E', 'Interact / body-swap with a targeted resident'],
			['B', 'Quick body-swap near an NPC; otherwise build at home'],
			['F', 'Drive nearby vehicle'],
			['G', 'Board a Danfo or ride a Keke (fare applies)'],
			['V', 'Toggle vehicle interior / chase view'],
			['Q', 'Open the actions wheel; hold to block or tap to dodge in fight mode'],
			['LEFT CLICK / HUD PUNCH', 'Punch/kick combo after enabling Combat in the actions wheel'],
			['P', 'Open phone'],
			['M', 'Open Lagos map / set GPS waypoint'],
			['R', 'Hold while driving for radio wheel'],
			['T', 'Toggle club music while inside a club'],
			['J', 'Open journal; hold beside a stalled Danfo/Keke to repair'],
			['ESC', 'Pause, settings and origin status'],
			['F10', 'Developer tools']
		];
		controls.forEach((entry) =>
		{
			const row = document.createElement('div');
			row.style.cssText =
				'display:grid;grid-template-columns:94px 1fr;gap:12px;padding:9px 0;' +
				'border-bottom:1px solid rgba(255,255,255,.08)';
			const key = document.createElement('strong');
			key.textContent = entry[0];
			key.style.color = '#f0d48b';
			const description = document.createElement('span');
			description.textContent = entry[1];
			description.style.color = '#d1d9d6';
			row.appendChild(key);
			row.appendChild(description);
			panel.appendChild(row);
		});

		const closeButton = document.createElement('button');
		closeButton.type = 'button';
		closeButton.textContent = 'CLOSE  ·  H / F1';
		closeButton.style.cssText =
			'width:100%;margin-top:16px;padding:11px;color:#f5f0e8;background:rgba(190,145,54,.24);' +
			'border:1px solid rgba(237,207,127,.5);border-radius:9px;font-weight:700;cursor:pointer';
		closeButton.addEventListener('click', () => this.close());
		panel.appendChild(closeButton);
		this.overlay.appendChild(panel);
		document.body.appendChild(this.overlay);
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
	}

	public isOpen(): boolean
	{
		return this.openState;
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (event.repeat || this.isTypingTarget(event.target))
		{
			return;
		}
		if (event.code !== 'KeyH' && event.code !== 'F1')
		{
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		if (this.openState)
		{
			this.close();
		}
		else if (this.actions.canOpen())
		{
			this.open();
		}
	}

	private open(): void
	{
		this.openState = true;
		this.actions.setPaused(true);
		this.overlay.style.display = 'flex';
	}

	private close(): void
	{
		if (!this.openState)
		{
			return;
		}
		this.openState = false;
		this.overlay.style.display = 'none';
		this.actions.setPaused(false);
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null &&
			(element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
				element.tagName === 'SELECT' || element.isContentEditable);
	}
}
