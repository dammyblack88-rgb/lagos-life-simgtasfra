export interface LagosHUDNeeds
{
	health: number;
	hunger: number;
	energy: number;
	mood: number;
	hygiene: number;
}

export type LagosHUDAction =
	'combat' | 'weapons' | 'inventory' | 'phone' |
	'vehicles' | 'home' | 'food' | 'style';

export interface LagosRadarContact
{
	x: number;
	z: number;
	type: 'danfo' | 'plot' | 'mission';
}

export interface LagosHUDState
{
	wallet: number;
	streetCred: number;
	wanted: number;
	wantedLimit: number;
	grip: number;
	archetype: string;
	identity: string;
	countryFlag: string;
	countryCode: string;
	district: string;
	lifePath: string;
	streetName: string;
	landmarkName: string;
	mission: string;
	needs: LagosHUDNeeds;
	position: { x: number; z: number };
	waypoint?: { x: number; z: number };
	waypointDistance?: number;
	heading: number;
	radarContacts: LagosRadarContact[];
}

export class LagosHUD
{
	private cluster: HTMLDivElement;
	private hudDetails: HTMLDivElement;
	private hudToggle: HTMLButtonElement;
	private flagBadge: HTMLDivElement;
	private countryCodeLabel: HTMLSpanElement;
	private balance: HTMLDivElement;
	private streetCredBalance: HTMLDivElement;
	private pepperMeter: HTMLDivElement;
	private pepperLabel: HTMLSpanElement;
	private pepperIcons: SVGSVGElement[] = [];
	private needs: { [key: string]: HTMLDivElement } = {};
	private fills: { [key: string]: HTMLDivElement } = {};
	private interactionPrompt: HTMLDivElement;
	private interactionLabel: HTMLSpanElement;
	private interactionProgressTrack: HTMLDivElement;
	private interactionProgressFill: HTMLDivElement;
	private campaignPrompt: HTMLDivElement;
	private story: HTMLDivElement;
	private storyObjective: HTMLDivElement;
	private subtitle: HTMLDivElement;
	private notice: HTMLDivElement;
	private radar: HTMLCanvasElement;
	private radarContext: CanvasRenderingContext2D;
	private weatherClock: HTMLDivElement;
	private neighborhoodBadge: HTMLDivElement;
	private opportunityBadge: HTMLDivElement;
	private opportunityTitle: HTMLDivElement;
	private opportunityDistance: HTMLDivElement;
	private statusLabel: HTMLDivElement;
	private actionRoot: HTMLDivElement;
	private actionWheel: HTMLDivElement;
	private actionToggle: HTMLButtonElement;
	private clipRecordButton: HTMLButtonElement;
	private combatAttackButton: HTMLButtonElement;
	private combatDefenseButton: HTMLButtonElement;
	private actionHandler: (action: LagosHUDAction) => void = () => undefined;
	private clipRecordHandler: () => void = () => undefined;
	private combatAttackHandler: () => void = () => undefined;
	private combatDefenseHandler: (pressed: boolean) => void = () => undefined;
	private visible: boolean;
	private hudExpanded: boolean = true;
	private cutsceneMode: boolean = false;
	private combatMode: boolean = false;
	private combatDefensePressed: boolean = false;
	private lastRadarDraw: number = 0;
	private lastClockMinute: number = -1;
	private subtitleTimeout: number;

	constructor(visible: boolean = true)
	{
		this.visible = visible;
		this.cluster = document.createElement('div');
		this.cluster.style.cssText =
			'position:fixed;left:12px;top:12px;z-index:10001;width:min(250px,calc(100vw - 24px));' +
			'padding:8px 10px;color:#f5f0e8;' +
			'background:linear-gradient(145deg,rgba(74,68,56,.94),rgba(17,21,21,.94) 46%,rgba(38,40,36,.94));' +
			'border:1px solid rgba(206,177,116,.7);border-left:3px solid #d5b66e;' +
			'border-radius:7px;box-shadow:0 3px 14px rgba(0,0,0,.42),inset 0 1px rgba(245,224,175,.2),inset 0 0 0 3px rgba(0,0,0,.2);' +
			'font:11px/1.25 Arial,sans-serif;pointer-events:none';
		this.cluster.style.display = visible ? 'block' : 'none';

		const topLine = document.createElement('div');
		topLine.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px';
		this.flagBadge = document.createElement('div');
		this.flagBadge.style.cssText =
			'display:flex;align-items:center;min-height:22px;padding:0 7px;' +
			'border:1px solid rgba(255,255,255,.16);border-radius:7px;' +
			'background:rgba(255,255,255,.06);font-weight:700;letter-spacing:.6px';
		this.countryCodeLabel = document.createElement('span');
		this.countryCodeLabel.style.fontSize = '9px';
		this.flagBadge.appendChild(this.countryCodeLabel);
		this.balance = document.createElement('div');
		this.balance.style.cssText =
			'font:800 17px/1.05 Arial,sans-serif;font-variant-numeric:tabular-nums;' +
			'color:#f7f4e9;text-shadow:0 2px 3px #000;letter-spacing:.1px';
		topLine.appendChild(this.flagBadge);
		topLine.appendChild(this.balance);
		this.hudToggle = document.createElement('button');
		this.hudToggle.type = 'button';
		this.hudToggle.textContent = '−';
		this.hudToggle.title = 'Collapse HUD details';
		this.hudToggle.setAttribute('aria-expanded', 'true');
		this.hudToggle.style.cssText =
			'width:25px;height:24px;padding:0;color:#f1d28c;background:rgba(0,0,0,.3);' +
			'border:1px solid rgba(221,194,139,.45);border-radius:3px;font:700 16px/1 Arial,sans-serif;' +
			'cursor:pointer;pointer-events:auto';
		topLine.appendChild(this.hudToggle);
		this.cluster.appendChild(topLine);
		const tagline = document.createElement('div');
		tagline.textContent = 'LIVE  ·  EXPLORE  ·  BELONG';
		tagline.style.cssText =
			'margin-top:5px;color:#edcf7f;font:700 8px/1.2 Arial,sans-serif;letter-spacing:1.55px';
		this.cluster.appendChild(tagline);
		this.hudDetails = document.createElement('div');
		this.hudDetails.style.display = 'block';
		this.cluster.appendChild(this.hudDetails);
		this.hudToggle.addEventListener('click', () =>
		{
			this.hudExpanded = !this.hudExpanded;
			this.hudDetails.style.display = this.hudExpanded ? 'block' : 'none';
			this.hudToggle.textContent = this.hudExpanded ? '−' : '+';
			this.hudToggle.title = this.hudExpanded ? 'Collapse HUD details' : 'Expand HUD details';
			this.hudToggle.setAttribute('aria-expanded', String(this.hudExpanded));
		});
		this.streetCredBalance = document.createElement('div');
		this.streetCredBalance.style.cssText =
			'margin-top:3px;color:#d9c37c;font:700 9px/1.1 Arial,sans-serif;letter-spacing:.55px';
		this.hudDetails.appendChild(this.streetCredBalance);

		const pepperStyles = document.createElement('style');
		pepperStyles.textContent =
			'@keyframes lagos-pepper-pulse{0%,100%{transform:scale(1);filter:drop-shadow(0 0 2px #ff3828)}' +
			'50%{transform:scale(1.13);filter:drop-shadow(0 0 7px #ff3828)}}';
		document.head.appendChild(pepperStyles);
		this.pepperMeter = document.createElement('div');
		this.pepperMeter.setAttribute('role', 'img');
		this.pepperMeter.style.cssText =
			'display:flex;align-items:center;gap:6px;margin-top:5px;min-height:23px;' +
			'color:#f1c84b;font:700 11px/1 Arial,sans-serif;text-shadow:0 1px 3px #000';
		this.pepperLabel = document.createElement('span');
		this.pepperLabel.style.cssText = 'letter-spacing:.8px;min-width:76px';
		this.pepperMeter.appendChild(this.pepperLabel);
		for (let index = 0; index < 5; index++)
		{
			const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			icon.setAttribute('viewBox', '0 0 24 24');
			icon.setAttribute('width', '19');
			icon.setAttribute('height', '19');
			icon.style.cssText = 'overflow:visible;flex:none;transform-origin:center';
			const pepperBody = document.createElementNS('http://www.w3.org/2000/svg', 'path');
			pepperBody.setAttribute('class', 'pepper-body');
			pepperBody.setAttribute(
				'd',
				'M12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.5 ' +
				'12 17.4 6.2 20.5 7.3 13.9 2.6 9.3 9.1 8.4Z'
			);
			pepperBody.setAttribute('stroke-width', '1.2');
			pepperBody.setAttribute('stroke-linejoin', 'round');
			icon.appendChild(pepperBody);
			this.pepperIcons.push(icon);
			this.pepperMeter.appendChild(icon);
		}
		this.hudDetails.appendChild(this.pepperMeter);

		const needsPanel = document.createElement('div');
		needsPanel.style.cssText =
			'display:grid;grid-template-columns:30px 1fr;align-items:center;gap:6px;margin-top:7px';
		const silhouette = document.createElement('div');
		silhouette.setAttribute('aria-hidden', 'true');
		silhouette.style.cssText = 'width:28px;height:76px;color:#d9c37c';
		silhouette.innerHTML =
			'<svg viewBox="0 0 32 88" width="28" height="76" fill="none" xmlns="http://www.w3.org/2000/svg">' +
			'<circle cx="16" cy="8" r="6" fill="currentColor"/>' +
			'<path d="M11 18h10l4 24-5 2-1 18 5 22h-6l-3-18-3 18H6l5-22-1-18-5-2 4-24Z" ' +
			'fill="currentColor" opacity=".8"/><path d="m8 25-6 21m22-21 6 21" stroke="currentColor" ' +
			'stroke-width="4" stroke-linecap="round"/></svg>';
		needsPanel.appendChild(silhouette);
		const vitalRows = document.createElement('div');
		vitalRows.style.cssText = 'display:grid;gap:3px';
		['Health', 'Hunger', 'Energy', 'Mood', 'Hygiene'].forEach((label) =>
		{
			const row = document.createElement('div');
			row.style.cssText = 'display:grid;grid-template-columns:46px 1fr;align-items:center;gap:6px';
			const name = document.createElement('span');
			name.textContent = label;
			name.style.cssText = 'color:#d8d2c8;font-size:10px';
			const track = document.createElement('div');
			track.style.cssText =
				'height:4px;overflow:hidden;border-radius:4px;background:rgba(255,255,255,.18)';
			const fill = document.createElement('div');
			fill.style.cssText = 'height:100%;width:100%;background:#76c68b;transition:width .18s linear';
			track.appendChild(fill);
			this.needs[label.toLowerCase()] = track;
			this.fills[label.toLowerCase()] = fill;
			row.appendChild(name);
			row.appendChild(track);
			vitalRows.appendChild(row);
		});
		needsPanel.appendChild(vitalRows);
		this.hudDetails.appendChild(needsPanel);
		this.statusLabel = document.createElement('div');
		this.statusLabel.style.cssText =
			'margin:5px 0 2px;color:#f0d48b;font:700 9px/1.2 Arial,sans-serif;letter-spacing:.7px';
		this.hudDetails.appendChild(this.statusLabel);

		document.body.appendChild(this.cluster);

		this.radar = document.createElement('canvas');
		this.radar.width = 192;
		this.radar.height = 192;
		this.radar.style.cssText =
			'position:fixed;left:12px;bottom:12px;width:132px;height:132px;z-index:10001;' +
			'border:2px solid rgba(206,177,116,.8);border-radius:50%;' +
			'box-shadow:0 3px 14px rgba(0,0,0,.5),inset 0 0 0 2px rgba(0,0,0,.4);pointer-events:none';
		this.radarContext = this.radar.getContext('2d');
		if (this.radarContext === null)
		{
			throw new Error('Unable to create the Lagos minimap radar canvas.');
		}
		this.radar.style.display = visible ? 'block' : 'none';
		document.body.appendChild(this.radar);

		this.weatherClock = this.makePanel(
			'position:fixed;right:12px;top:12px;padding:8px 11px;text-align:right;' +
			'border-radius:8px;color:#f5f0e8;font-weight:700;letter-spacing:.4px'
		);
		this.weatherClock.setAttribute('aria-label', 'Lagos weather and local time');
		this.neighborhoodBadge = this.makePanel(
			'position:fixed;left:154px;bottom:15px;max-width:min(280px,calc(100vw - 170px));' +
			'padding:8px 11px;border-radius:8px;color:#f5f0e8;font-weight:700;letter-spacing:.5px'
		);
		this.opportunityBadge = this.makePanel(
			'position:fixed;right:14px;bottom:16px;width:min(245px,calc(100vw - 32px));' +
			'padding:10px 12px;border-radius:8px;border-color:rgba(241,200,75,.7)'
		);
		const opportunityLabel = document.createElement('div');
		opportunityLabel.textContent = 'NEXT OPPORTUNITY';
		opportunityLabel.style.cssText =
			'color:#edcf7f;font-size:9px;font-weight:700;letter-spacing:1.4px';
		this.opportunityTitle = document.createElement('div');
		this.opportunityTitle.style.cssText = 'margin-top:4px;font-size:12px;font-weight:700';
		this.opportunityDistance = document.createElement('div');
		this.opportunityDistance.style.cssText =
			'margin-top:3px;color:#d6d7cd;font-size:10px;font-variant-numeric:tabular-nums';
		this.opportunityBadge.appendChild(opportunityLabel);
		this.opportunityBadge.appendChild(this.opportunityTitle);
		this.opportunityBadge.appendChild(this.opportunityDistance);

		this.actionRoot = document.createElement('div');
		this.actionRoot.style.cssText =
			'position:fixed;right:14px;bottom:122px;z-index:10003;display:flex;' +
			'flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none';
		this.actionWheel = document.createElement('div');
		this.actionWheel.setAttribute('role', 'menu');
		this.actionWheel.setAttribute('aria-label', 'ONE WORLD radial action wheel');
		this.actionWheel.style.cssText =
			'position:absolute;right:-2px;bottom:48px;width:272px;height:272px;display:none;' +
			'border:1px solid rgba(230,197,107,.55);border-radius:50%;' +
			'background:radial-gradient(circle,rgba(8,13,15,.98) 0 30%,transparent 31%),' +
			'repeating-conic-gradient(from -22.5deg,rgba(40,47,44,.94) 0deg 43deg,' +
			'rgba(230,197,107,.92) 43deg 45deg);' +
			'box-shadow:0 10px 28px rgba(0,0,0,.5);pointer-events:auto';
		const wheelCenter = document.createElement('div');
		wheelCenter.textContent = 'ONE WORLD';
		wheelCenter.style.cssText =
			'position:absolute;left:50%;top:50%;width:68px;height:68px;transform:translate(-50%,-50%);' +
			'display:flex;align-items:center;justify-content:center;text-align:center;' +
			'color:#edcf7f;background:rgba(8,13,15,.96);border:1px solid rgba(230,197,107,.55);' +
			'border-radius:50%;font:700 8px/1.2 Arial,sans-serif;letter-spacing:1px;pointer-events:none';
		this.actionWheel.appendChild(wheelCenter);
		const actions: Array<{ id: LagosHUDAction; label: string; icon: string }> = [
			{ id: 'combat', label: 'Combat', icon: '✦' },
			{ id: 'weapons', label: 'Weapons', icon: '⌁' },
			{ id: 'inventory', label: 'Inventory', icon: '▣' },
			{ id: 'phone', label: 'Phone', icon: '▤' },
			{ id: 'vehicles', label: 'Vehicles', icon: '◈' },
			{ id: 'home', label: 'Home', icon: '⌂' },
			{ id: 'food', label: 'Food', icon: '◉' },
			{ id: 'style', label: 'Style', icon: '◇' }
		];
		actions.forEach((action, index) =>
		{
			const angle = index * 45;
			const button = document.createElement('button');
			button.type = 'button';
			button.setAttribute('role', 'menuitem');
			button.setAttribute('aria-label', action.label);
			button.title = action.label;
			button.style.cssText =
				'position:absolute;left:50%;top:50%;width:76px;height:52px;padding:4px 2px;' +
				'transform:translate(-50%,-50%) rotate(' + angle + 'deg) translateY(-104px) rotate(-' +
				angle + 'deg);display:flex;flex-direction:column;align-items:center;justify-content:center;' +
				'gap:2px;color:#f5f0e8;background:rgba(15,22,22,.95);border:1px solid rgba(230,197,107,.72);' +
				'border-radius:9px;box-shadow:0 0 12px rgba(231,188,77,.18);font:700 9px/1 Arial,sans-serif;' +
				'cursor:pointer';
			const icon = document.createElement('span');
			icon.textContent = action.icon;
			icon.style.cssText = 'color:#f0d48b;font-size:16px';
			const label = document.createElement('span');
			label.textContent = action.label;
			button.appendChild(icon);
			button.appendChild(label);
			button.addEventListener('click', () =>
			{
				this.actionWheel.style.display = 'none';
				this.actionToggle.setAttribute('aria-expanded', 'false');
				this.actionHandler(action.id);
			});
			this.actionWheel.appendChild(button);
		});
		this.actionToggle = document.createElement('button');
		this.actionToggle.type = 'button';
		this.actionToggle.textContent = 'ACTIONS  ·  Q';
		this.actionToggle.setAttribute('aria-expanded', 'false');
		this.actionToggle.setAttribute('aria-controls', 'one-world-action-wheel');
		this.actionWheel.id = 'one-world-action-wheel';
		this.actionToggle.style.cssText =
			'min-width:118px;padding:9px 12px;color:#f3d87c;background:rgba(8,13,15,.92);' +
			'border:1px solid rgba(230,197,107,.7);border-radius:18px;font:700 10px Arial,sans-serif;' +
			'letter-spacing:.8px;cursor:pointer;pointer-events:auto';
		this.actionToggle.addEventListener('click', () => this.toggleActionWheel());
		this.combatAttackButton = document.createElement('button');
		this.combatAttackButton.type = 'button';
		this.combatAttackButton.textContent = 'PUNCH / COMBO';
		this.combatAttackButton.style.cssText =
			'min-width:118px;padding:9px 12px;color:#f5f0e8;background:rgba(8,13,15,.92);' +
			'border:1px solid rgba(230,197,107,.7);border-radius:18px;font:700 10px Arial,sans-serif;' +
			'letter-spacing:.5px;cursor:pointer;pointer-events:auto;display:none';
		this.combatAttackButton.addEventListener('click', () => this.combatAttackHandler());
		this.combatDefenseButton = document.createElement('button');
		this.combatDefenseButton.type = 'button';
		this.combatDefenseButton.textContent = 'HOLD DEFEND · Q';
		this.combatDefenseButton.style.cssText =
			'min-width:118px;padding:9px 12px;color:#f5f0e8;background:rgba(8,13,15,.92);' +
			'border:1px solid rgba(230,197,107,.7);border-radius:18px;font:700 10px Arial,sans-serif;' +
			'letter-spacing:.5px;cursor:pointer;pointer-events:auto;display:none;touch-action:none';
		this.combatDefenseButton.addEventListener('pointerdown', (event) =>
		{
			event.preventDefault();
			this.setCombatDefensePressed(true);
		});
		this.combatDefenseButton.addEventListener('pointerup', () =>
			this.setCombatDefensePressed(false));
		this.combatDefenseButton.addEventListener('pointercancel', () =>
			this.setCombatDefensePressed(false));
		this.combatDefenseButton.addEventListener('lostpointercapture', () =>
			this.setCombatDefensePressed(false));
		window.addEventListener('pointerup', () => this.setCombatDefensePressed(false));
		window.addEventListener('pointercancel', () => this.setCombatDefensePressed(false));
		window.addEventListener('blur', () => this.setCombatDefensePressed(false));
		this.clipRecordButton = document.createElement('button');
		this.clipRecordButton.type = 'button';
		this.clipRecordButton.textContent = 'RECORD CLIP';
		this.clipRecordButton.setAttribute('aria-pressed', 'false');
		this.clipRecordButton.title =
			'Record up to 30 seconds of gameplay video. The clip stays on this device.';
		this.clipRecordButton.style.cssText =
			'min-width:118px;padding:9px 12px;color:#f5f0e8;background:rgba(8,13,15,.92);' +
			'border:1px solid rgba(230,197,107,.7);border-radius:18px;font:700 10px Arial,sans-serif;' +
			'letter-spacing:.5px;cursor:pointer;pointer-events:auto';
		this.clipRecordButton.addEventListener('click', () => this.clipRecordHandler());
		this.actionRoot.appendChild(this.actionWheel);
		this.actionRoot.appendChild(this.combatAttackButton);
		this.actionRoot.appendChild(this.combatDefenseButton);
		this.actionRoot.appendChild(this.clipRecordButton);
		this.actionRoot.appendChild(this.actionToggle);
		document.body.appendChild(this.actionRoot);
		document.addEventListener('keydown', (event) =>
		{
			if (event.repeat || event.target instanceof HTMLInputElement ||
				event.target instanceof HTMLTextAreaElement)
			{
				return;
			}
			if (event.code === 'KeyQ')
			{
				event.preventDefault();
				if (this.combatMode)
				{
					this.setCombatDefensePressed(true);
				}
				else
				{
					this.toggleActionWheel();
				}
			}
			else if (event.code === 'Escape' && this.actionWheel.style.display !== 'none')
			{
				this.actionWheel.style.display = 'none';
				this.actionToggle.setAttribute('aria-expanded', 'false');
			}
		}, false);
		document.addEventListener('keyup', (event) =>
		{
			if (event.code === 'KeyQ' && this.combatDefensePressed)
			{
				event.preventDefault();
				this.setCombatDefensePressed(false);
			}
		}, false);

		this.interactionPrompt = this.makePanel(
			'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);' +
			'min-width:150px;padding:9px 16px;text-align:center;color:#fff4c4;' +
			'border:1px solid rgba(241,200,75,.55);border-radius:20px;font-weight:700'
		);
		this.interactionPrompt.style.display = 'none';
		this.interactionPrompt.style.gap = '6px';
		this.interactionPrompt.style.flexDirection = 'column';
		this.interactionLabel = document.createElement('span');
		this.interactionProgressTrack = document.createElement('div');
		this.interactionProgressTrack.style.cssText =
			'display:none;height:4px;overflow:hidden;border-radius:4px;' +
			'background:rgba(255,255,255,.2)';
		this.interactionProgressFill = document.createElement('div');
		this.interactionProgressFill.style.cssText =
			'width:0;height:100%;background:#e4b928;transition:width .12s linear';
		this.interactionProgressTrack.appendChild(this.interactionProgressFill);
		this.interactionPrompt.appendChild(this.interactionLabel);
		this.interactionPrompt.appendChild(this.interactionProgressTrack);
		this.campaignPrompt = this.makePanel(
			'position:fixed;left:50%;top:16px;transform:translateX(-50%);' +
			'max-width:min(460px,calc(100vw - 32px));padding:9px 14px;color:#f3d87c;' +
			'border:1px solid rgba(241,200,75,.7);border-radius:8px;text-align:center;font-weight:700'
		);
		this.campaignPrompt.style.display = 'none';
		this.story = this.makePanel(
			'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);' +
			'width:min(560px,calc(100vw - 32px));padding:7px 12px;text-align:center;' +
			'border:1px solid rgba(255,255,255,.12);border-radius:12px;' +
			'background:rgba(8,12,15,.62)'
		);
		this.storyObjective = document.createElement('div');
		this.storyObjective.style.display = 'none';
		this.subtitle = document.createElement('div');
		this.subtitle.style.cssText = 'color:#fff;font-size:13px;font-weight:700;text-shadow:0 2px 4px #000';
		this.story.appendChild(this.storyObjective);
		this.story.appendChild(this.subtitle);
		this.story.style.display = 'none';

		this.notice = this.makePanel(
			'position:fixed;left:50%;top:66px;transform:translateX(-50%);' +
			'max-width:min(500px,calc(100vw - 28px));padding:8px 14px;color:#fff4c4;' +
			'border:1px solid rgba(241,200,75,.45);border-radius:6px;text-align:center'
		);
		this.notice.style.display = 'none';

		this.resize();
		window.addEventListener('resize', () => this.resize(), false);
	}

	public update(state: LagosHUDState): void
	{
		this.countryCodeLabel.textContent = state.countryCode;
		this.flagBadge.title = state.identity;
		this.balance.textContent = '₦' + state.wallet.toLocaleString('en-NG', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
		this.streetCredBalance.textContent = 'STREET CRED  ' +
			state.streetCred.toLocaleString('en-NG');
		this.balance.title = state.archetype;
		const pepperLevel = Math.max(0, Math.min(5, Math.floor(state.wanted)));
		const pepperState = pepperLevel === 0 ?
			'Calm streets' :
			pepperLevel === 1 ?
				'Mild Wahala — LASTMA / agbero attention' :
				pepperLevel === 2 ?
					'Hot Kata-Kata — Lagos Patrol pursuit' :
					pepperLevel < 5 ?
						'RRS pursuit — roadblocks and patrols' :
						'Maximum Heat — full Lagos Patrol response';
		const pepperClass = pepperLevel === 0 ?
			'pepper-calm' :
			pepperLevel === 1 ?
				'pepper-mild' :
				pepperLevel === 2 ?
					'pepper-hot' :
					'pepper-maximum';
		this.pepperLabel.textContent = 'HEAT ' + pepperLevel + '/5';
		this.pepperMeter.title = pepperState;
		this.pepperMeter.setAttribute('aria-label', 'HEAT ' + pepperLevel + ' of 5 — ' + pepperState);
		this.pepperIcons.forEach((icon, index) =>
		{
			const pepperBody = icon.querySelector('.pepper-body');
			const active = index < pepperLevel;
			icon.setAttribute('class', active ? pepperClass : 'pepper-unlit');
			if (pepperBody !== null)
			{
				pepperBody.setAttribute('fill', active ?
					pepperLevel === 1 ? '#f5a623' :
						pepperLevel === 2 ? '#f13228' : '#ff3928' :
					'rgba(125,132,132,.08)');
				pepperBody.setAttribute('stroke', active ?
					pepperLevel === 1 ? '#ffd178' :
						pepperLevel === 2 ? '#ff7868' : '#ffad72' :
					'#7d8484');
			}
			icon.style.animation = active && pepperLevel === 3 ?
				'lagos-pepper-pulse 1.15s ease-in-out infinite' :
				'none';
			icon.style.filter = active && pepperLevel === 3 ?
				'drop-shadow(0 0 3px #ff3828)' :
				'none';
		});
		this.setNeed('hunger', state.needs.hunger);
		this.setNeed('energy', state.needs.energy);
		this.setNeed('mood', state.needs.mood);
		this.setNeed('health', state.needs.health);
		this.setNeed('hygiene', state.needs.hygiene);
		this.statusLabel.textContent = this.getStatusText(state.needs);
		this.neighborhoodBadge.textContent = state.streetName.length > 0 &&
			state.streetName !== 'Unnamed street' ?
			state.streetName.toUpperCase() + '  ·  ' +
				state.district.replace(/_/g, ' ').toUpperCase() + ', LAGOS' :
			state.district.replace(/_/g, ' ').toUpperCase() + ', LAGOS';
		this.opportunityTitle.textContent = state.mission;
		this.opportunityDistance.textContent = state.waypointDistance === undefined ?
			'Set a GPS waypoint on your phone map' :
			Math.round(state.waypointDistance).toLocaleString('en-NG') + ' m  ·  GPS ROUTE';
		const clockMinute = Math.floor(Date.now() / 60000);
		if (clockMinute !== this.lastClockMinute)
		{
			this.lastClockMinute = clockMinute;
			this.weatherClock.textContent = '28°C  ·  LAGOS  ·  ' +
				new Date().toLocaleTimeString('en-NG', {
					timeZone: 'Africa/Lagos',
					hour: '2-digit',
					minute: '2-digit',
					hour12: false
				});
		}

		const now = performance.now();
		if (now - this.lastRadarDraw >= 180)
		{
			this.drawRadar(state);
			this.lastRadarDraw = now;
		}
	}

	public setInteractionPrompt(prompt: string): void
	{
		const progressMatch = /^Cash grab \[(\d+)%\]/.exec(prompt);
		this.interactionLabel.textContent = progressMatch === null ?
			prompt : 'Cash grab — stay nearby';
		this.interactionProgressTrack.style.display =
			progressMatch === null ? 'none' : 'block';
		if (progressMatch !== null)
		{
			const progress = Math.max(0, Math.min(100, Number(progressMatch[1])));
			this.interactionProgressFill.style.width = progress + '%';
		}
		this.interactionPrompt.style.display =
			!this.cutsceneMode && prompt.length > 0 ? 'flex' : 'none';
	}

	public setCutsceneMode(active: boolean): void
	{
		this.cutsceneMode = active;
		this.cluster.style.display = active || !this.visible ? 'none' : 'block';
		this.radar.style.display = active || !this.visible ? 'none' : 'block';
		this.weatherClock.style.display = active || !this.visible ? 'none' : 'block';
		this.neighborhoodBadge.style.display = active || !this.visible ? 'none' : 'block';
		this.opportunityBadge.style.display = active || !this.visible ? 'none' : 'block';
		this.actionRoot.style.display = active || !this.visible ? 'none' : 'block';
		if (active)
		{
			this.actionWheel.style.display = 'none';
			this.actionToggle.setAttribute('aria-expanded', 'false');
		}
		this.interactionPrompt.style.display =
			!active && this.interactionPrompt.textContent.length > 0 ? 'flex' : 'none';
		this.campaignPrompt.style.display = !active &&
			this.campaignPrompt.textContent.length > 0 ? 'block' : 'none';
		this.notice.style.display = active || this.notice.textContent.length === 0 ?
			'none' : 'block';
		this.story.style.display = !active &&
			this.subtitle.textContent.length > 0 ?
			'block' : 'none';
	}

	public setActionHandler(handler: (action: LagosHUDAction) => void): void
	{
		this.actionHandler = handler;
	}

	public setCombatMode(active: boolean): void
	{
		this.combatMode = active;
		this.actionToggle.textContent = active ? 'FIGHT MODE' : 'ACTIONS  ·  Q';
		this.combatAttackButton.style.display = active ? 'block' : 'none';
		this.combatDefenseButton.style.display = active ? 'block' : 'none';
		this.combatAttackButton.setAttribute('aria-pressed', String(active));
		this.combatDefenseButton.setAttribute('aria-label',
			active ? 'Hold to block; tap briefly to dodge' : 'Combat defence unavailable');
		if (!active)
		{
			this.setCombatDefensePressed(false);
		}
	}

	public setCombatAttackHandler(handler: () => void): void
	{
		this.combatAttackHandler = handler;
	}

	public setCombatDefenseHandler(handler: (pressed: boolean) => void): void
	{
		this.combatDefenseHandler = handler;
	}

	public setClipRecordHandler(handler: () => void): void
	{
		this.clipRecordHandler = handler;
	}

	public setClipRecording(recording: boolean): void
	{
		this.clipRecordButton.textContent = recording ? 'STOP & SAVE CLIP' : 'RECORD CLIP';
		this.clipRecordButton.setAttribute('aria-pressed', String(recording));
		this.clipRecordButton.style.color = recording ? '#fff1ed' : '#f5f0e8';
		this.clipRecordButton.style.borderColor = recording ? '#f07862' : 'rgba(230,197,107,.7)';
		this.clipRecordButton.style.background = recording ?
			'rgba(100,30,25,.94)' : 'rgba(8,13,15,.92)';
	}

	public setCampaignPrompt(prompt: string): void
	{
		this.setPanelText(this.campaignPrompt, prompt);
	}

	public setStoryDisplay(
		chapter: string,
		mission: string,
		objective: string,
		speaker: string,
		language: string,
		dialogue: string
	): void
	{
		if (chapter.length === 0)
		{
			window.clearTimeout(this.subtitleTimeout);
			this.subtitle.textContent = '';
			this.story.style.display = 'none';
			return;
		}
		const dialogueLines = dialogue.split('\n');
		const spokenLine = dialogueLines[0] || '';
		const translatedLine = dialogueLines.length > 1 ? dialogueLines[1] : '';
		if (speaker.length > 0 && spokenLine.length > 0)
		{
			this.setSubtitle(speaker, spokenLine, translatedLine);
		}
		else
		{
			window.clearTimeout(this.subtitleTimeout);
			this.subtitle.textContent = '';
			this.story.style.display = 'none';
		}
	}

	public setSubtitle(speaker: string, line: string, translation: string = ''): void
	{
		window.clearTimeout(this.subtitleTimeout);
		this.subtitle.textContent = speaker + ': "' + line + '"' +
			(translation.length > 0 && translation !== line ? '  ·  ' + translation : '');
		this.story.style.display = this.cutsceneMode ? 'none' : 'block';
		this.subtitleTimeout = window.setTimeout(() =>
		{
			this.subtitle.textContent = '';
			this.story.style.display = 'none';
		}, 4000);
	}

	public notify(message: string, durationMs: number = 2500): void
	{
		this.notice.textContent = message;
		this.notice.style.display = 'block';
		window.setTimeout(() =>
		{
			if (this.notice.textContent === message)
			{
				this.notice.textContent = '';
				this.notice.style.display = 'none';
			}
		}, durationMs);
	}

	private makePanel(style: string): HTMLDivElement
	{
		const panel = document.createElement('div');
		panel.style.cssText =
			'display:none;z-index:10002;color:#f5f0e8;' +
			'background:linear-gradient(145deg,rgba(70,65,54,.96),rgba(14,18,19,.96) 48%,rgba(37,39,35,.96));' +
			'border:1px solid rgba(206,177,116,.58);font:12px/1.4 Arial,sans-serif;' +
			'box-shadow:0 3px 14px rgba(0,0,0,.42),inset 0 1px rgba(245,224,175,.16);' +
			'pointer-events:none;' + style;
		document.body.appendChild(panel);
		return panel;
	}

	private setPanelText(panel: HTMLDivElement, text: string): void
	{
		panel.textContent = text;
		panel.style.display = text.length > 0 ? 'block' : 'none';
	}

	private setNeed(name: string, value: number): void
	{
		const clamped = Math.max(0, Math.min(100, value));
		this.fills[name].style.width = clamped + '%';
		this.fills[name].style.background = clamped < 20 ? '#e66553' :
			clamped < 45 ? '#e7a74f' : '#76c68b';
		this.needs[name].title = name + ' ' + Math.round(clamped) + '%';
	}

	private getStatusText(needs: LagosHUDNeeds): string
	{
		if (needs.health < 25)
		{
			return 'STATUS  ·  INJURED';
		}
		if (needs.hunger < 20)
		{
			return 'STATUS  ·  HUNGRY';
		}
		if (needs.energy < 20)
		{
			return 'STATUS  ·  EXHAUSTED';
		}
		if (needs.hygiene < 20)
		{
			return 'STATUS  ·  NEEDS A WASH';
		}
		if (needs.mood < 20)
		{
			return 'STATUS  ·  LOW MOOD';
		}
		return 'STATUS  ·  READY IN LAGOS';
	}

	private toggleActionWheel(): void
	{
		if (this.cutsceneMode || !this.visible)
		{
			return;
		}
		const open = this.actionWheel.style.display === 'none';
		this.actionWheel.style.display = open ? 'block' : 'none';
		this.actionToggle.setAttribute('aria-expanded', String(open));
	}

	private setCombatDefensePressed(pressed: boolean): void
	{
		if (pressed === this.combatDefensePressed || (pressed && !this.combatMode))
		{
			return;
		}
		this.combatDefensePressed = pressed;
		this.combatDefenseHandler(pressed);
		this.combatDefenseButton.setAttribute('aria-pressed', String(pressed));
	}

	private drawRadar(state: LagosHUDState): void
	{
		const context = this.radarContext;
		const size = this.radar.width;
		const center = size / 2;
		const radius = center - 4;
		context.clearRect(0, 0, size, size);
		context.save();
		context.beginPath();
		context.arc(center, center, radius, 0, Math.PI * 2);
		context.clip();
		context.fillStyle = 'rgba(10,18,19,.94)';
		context.fillRect(0, 0, size, size);

		context.strokeStyle = 'rgba(210,218,204,.18)';
		context.lineWidth = 6;
		context.beginPath();
		context.moveTo(0, center - 35);
		context.lineTo(size, center - 35);
		context.moveTo(0, center + 40);
		context.lineTo(size, center + 40);
		context.moveTo(center - 48, 0);
		context.lineTo(center - 48, size);
		context.moveTo(center + 48, 0);
		context.lineTo(center + 48, size);
		context.stroke();
		context.strokeStyle = 'rgba(245,204,86,.32)';
		context.lineWidth = 2;
		context.beginPath();
		context.moveTo(center - 2, 0);
		context.lineTo(center - 2, size);
		context.stroke();

		const rotation = -state.heading;
		state.radarContacts.forEach((contact) =>
		{
			const dx = contact.x - state.position.x;
			const dz = contact.z - state.position.z;
			const rotatedX = dx * Math.cos(rotation) - dz * Math.sin(rotation);
			const rotatedZ = dx * Math.sin(rotation) + dz * Math.cos(rotation);
			const scale = 1.15;
			const x = center + rotatedX * scale;
			const y = center + rotatedZ * scale;
			if (x < 4 || x > size - 4 || y < 4 || y > size - 4)
			{
				return;
			}
			context.fillStyle = contact.type === 'danfo' ? '#ffd84e' :
				contact.type === 'plot' ? '#68d7a1' : '#ff6b5b';
			context.beginPath();
			context.arc(x, y, contact.type === 'mission' ? 5 : 4, 0, Math.PI * 2);
			context.fill();
		});
		if (state.waypoint !== undefined)
		{
			const dx = state.waypoint.x - state.position.x;
			const dz = state.waypoint.z - state.position.z;
			const rotatedX = dx * Math.cos(rotation) - dz * Math.sin(rotation);
			const rotatedZ = dx * Math.sin(rotation) + dz * Math.cos(rotation);
			const distance = Math.sqrt(rotatedX * rotatedX + rotatedZ * rotatedZ);
			const markerDistance = Math.min(radius - 14, distance * 1.15);
			const markerX = center + (distance === 0 ? 0 : rotatedX / distance * markerDistance);
			const markerY = center + (distance === 0 ? 0 : rotatedZ / distance * markerDistance);
			context.strokeStyle = 'rgba(255,104,94,.8)';
			context.lineWidth = 2;
			context.setLineDash([5, 4]);
			context.beginPath();
			context.moveTo(center, center);
			context.lineTo(markerX, markerY);
			context.stroke();
			context.setLineDash([]);
			context.fillStyle = '#ff685e';
			context.beginPath();
			context.arc(markerX, markerY, 5, 0, Math.PI * 2);
			context.fill();
		}

		context.fillStyle = '#f6f3e7';
		context.beginPath();
		context.moveTo(center, center - 9);
		context.lineTo(center - 6, center + 6);
		context.lineTo(center, center + 3);
		context.lineTo(center + 6, center + 6);
		context.closePath();
		context.fill();
		context.restore();
	}

	private resize(): void
	{
		const mobile = window.innerWidth <= 760;
		this.radar.style.width = mobile ? '102px' : '132px';
		this.radar.style.height = mobile ? '102px' : '132px';
		this.radar.style.left = mobile ? '10px' : '12px';
		this.radar.style.bottom = mobile ? '10px' : '12px';
		this.story.style.bottom = mobile ? '58px' : '72px';
		if (!this.visible)
		{
			this.cluster.style.display = 'none';
			this.radar.style.display = 'none';
		}
	}
}
