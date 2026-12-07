import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { AtmosphereMood, GraphicsTier } from './GraphicsTierManager';
import { MobileTouchControls } from './MobileTouchControls';

export interface LagosPauseMenuActions
{
	getGraphicsTier(): GraphicsTier;
	setGraphicsTier(tier: GraphicsTier): void;
	isAutoQualityEnabled(): boolean;
	setAutoQualityEnabled(enabled: boolean): void;
	getAtmosphereMood(): AtmosphereMood;
	setAtmosphereMood(mood: AtmosphereMood): void;
	setMusicEnabled(enabled: boolean): void;
	isMusicEnabled(): boolean;
	getRadioVolume(): number;
	setRadioVolume(volume: number): void;
	getAmbienceVolume(): number;
	setAmbienceVolume(volume: number): void;
	setPaused(paused: boolean): void;
	isBusy(): boolean;
	getDistrict(): string;
	getJournalState(): {
		territory: string;
		origin: string;
		chapter: string;
		mission: string;
		objective: string;
		openingBrief: string;
		sideMissions: string[];
	};
	openMap(): void;
}

type PauseTab = 'map' | 'career' | 'missions' | 'controls' | 'settings';

export class LagosPauseMenu
{
	private life: GlobalLifeSystem;
	private actions: LagosPauseMenuActions;
	private touchControls: MobileTouchControls;
	private overlay: HTMLDivElement;
	private menu: HTMLDivElement;
	private openState: boolean = false;
	private confirmationVisible: boolean = false;
	private activeTab: PauseTab = 'career';

	constructor(
		life: GlobalLifeSystem,
		actions: LagosPauseMenuActions,
		touchControls: MobileTouchControls
	)
	{
		this.life = life;
		this.actions = actions;
		this.touchControls = touchControls;
		this.overlay = document.createElement('div');
		this.overlay.style.cssText =
			'position:fixed;inset:0;z-index:16000;display:none;align-items:center;' +
			'justify-content:center;padding:18px;box-sizing:border-box;color:#f5f0e8;' +
			'font:14px/1.45 Arial,sans-serif;background:radial-gradient(ellipse at 50% 20%,' +
			'rgba(34,66,72,.72),rgba(7,12,16,.91) 72%);backdrop-filter:blur(11px);pointer-events:auto';
		const style = document.createElement('style');
		style.textContent =
			'@keyframes lagos-menu-enter{from{opacity:0;transform:translateY(12px) scale(.99)}' +
			'to{opacity:1;transform:translateY(0) scale(1)}}' +
			'.lagos-menu-button:hover{filter:brightness(1.18);transform:translateY(-1px)}' +
			'.lagos-menu-button{transition:filter .18s ease,transform .18s ease}';
		document.head.appendChild(style);
		this.menu = document.createElement('div');
		this.menu.style.cssText =
			'width:min(760px,100%);max-height:calc(100vh - 36px);overflow:auto;' +
			'padding:clamp(20px,4vw,36px);box-sizing:border-box;border:1px solid rgba(231,202,122,.35);' +
			'border-radius:24px;background:linear-gradient(140deg,rgba(18,30,34,.97),rgba(7,12,16,.97));' +
			'box-shadow:0 28px 90px rgba(0,0,0,.62);animation:lagos-menu-enter .24s ease both';
		this.overlay.appendChild(this.menu);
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
		if (event.code === 'KeyJ')
		{
			if (this.openState)
			{
				this.activeTab = 'missions';
				this.render();
				event.preventDefault();
			}
			else if (!this.actions.isBusy())
			{
				event.preventDefault();
				this.open('missions');
			}
			return;
		}
		if (event.code === 'Escape' && !event.defaultPrevented)
		{
			if (this.openState)
			{
				event.preventDefault();
				this.close();
			}
			else if (!this.actions.isBusy())
			{
				event.preventDefault();
				this.open();
			}
		}
	}

	private open(tab: PauseTab = 'career'): void
	{
		this.openState = true;
		this.confirmationVisible = false;
		this.activeTab = tab;
		this.actions.setPaused(true);
		this.overlay.style.display = 'flex';
		this.render();
	}

	private close(): void
	{
		this.openState = false;
		this.confirmationVisible = false;
		this.overlay.style.display = 'none';
		this.actions.setPaused(false);
	}

	private render(): void
	{
		while (this.menu.firstChild !== null)
		{
			this.menu.removeChild(this.menu.firstChild);
		}
		const eyebrow = document.createElement('div');
		eyebrow.textContent = 'LAGOS OPEN WORLD  /  PAUSED';
		eyebrow.style.cssText =
			'color:#edcf7f;font-size:10px;font-weight:700;letter-spacing:2px';
		const title = document.createElement('h1');
		title.textContent = 'Take a breath, Dare.';
		title.style.cssText =
			'margin:10px 0 4px;font-size:clamp(28px,5vw,44px);line-height:1.04;letter-spacing:-1.6px';
		const subtitle = document.createElement('p');
		subtitle.textContent = 'Your Lagos is still moving when you are ready.';
		subtitle.style.cssText = 'margin:0 0 24px;color:#c6d0cc';
		this.menu.appendChild(eyebrow);
		this.menu.appendChild(title);
		this.menu.appendChild(subtitle);

		if (this.confirmationVisible)
		{
			this.renderResetConfirmation();
			return;
		}

		const tabs = document.createElement('div');
		tabs.style.cssText = 'display:flex;flex-wrap:wrap;gap:7px;margin:0 0 14px';
		const tabItems: Array<[PauseTab, string]> = [
			['map', 'MAP'],
			['career', 'CAREER & ORIGIN'],
			['missions', 'MISSIONS  ·  J'],
			['controls', 'CONTROLS'],
			['settings', 'GRAPHICS / AUDIO']
		];
		tabItems.forEach((entry) =>
		{
			const tabButton = this.makeButton(entry[1], () =>
			{
				this.activeTab = entry[0];
				this.render();
			}, this.activeTab === entry[0]);
			tabButton.style.width = 'auto';
			tabButton.style.flex = '1 1 auto';
			tabs.appendChild(tabButton);
		});
		this.menu.appendChild(tabs);
		this.renderActiveTab();
		const footer = document.createElement('div');
		footer.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:20px';
		const hint = document.createElement('span');
		hint.textContent = 'ESC  /  RESUME';
		hint.style.cssText = 'color:#aab8b4;font-size:10px;letter-spacing:1.3px';
		footer.appendChild(hint);
		footer.appendChild(this.makeButton('RESET SAVE', () =>
		{
			this.confirmationVisible = true;
			this.render();
		}, false));
		this.menu.appendChild(footer);
	}

	private renderActiveTab(): void
	{
		const state = this.actions.getJournalState();
		if (this.activeTab === 'map')
		{
			const mapCard = this.makeCard(
				'OFFLINE LAGOS MAP',
				'Browse Maryland, Oshodi, Surulere and the Third Mainland Bridge. Set GPS waypoints with M.'
			);
			mapCard.appendChild(this.makeButton('OPEN FIELD MAP  ·  M', () =>
			{
				this.close();
				this.actions.openMap();
			}, true));
			this.menu.appendChild(mapCard);
			return;
		}
		if (this.activeTab === 'career')
		{
			const profile = this.makeCard(
				state.territory + '  /  ' + state.origin,
				this.life.homeLabel + ' · ₦' + this.life.walletNgn.toLocaleString('en-NG') +
					' cash · prestige ' + this.life.socialPrestige +
					' · Street Cred ' + this.life.streetCred +
					' · bills ₦' + this.life.pendingBillsNgn.toLocaleString('en-NG') +
					' · district ' + this.actions.getDistrict().replace(/_/g, ' ')
			);
			this.menu.appendChild(profile);
			return;
		}
		if (this.activeTab === 'missions')
		{
			const mission = this.makeCard(state.chapter + '  /  ' + state.mission, state.objective);
			const briefing = document.createElement('p');
			briefing.textContent = state.openingBrief;
			briefing.style.cssText = 'margin:12px 0 0;color:#d2d9d4;font-size:12px';
			mission.appendChild(briefing);
			this.menu.appendChild(mission);
			if (state.sideMissions.length > 0)
			{
				this.menu.appendChild(this.makeCard(
					'UNLOCKED CROSSROADS OPPORTUNITIES',
					state.sideMissions.map((entry) => '- ' + entry).join('\n')
				));
			}
			return;
		}
		if (this.activeTab === 'controls')
		{
			const controls = this.makeCard(
				'FIELD CONTROLS',
				'WASD move · E interact / body-swap · B quick body-swap near a target (otherwise build) · ' +
					'F drive · G board Danfo / ride Keke · ' +
					'V vehicle interior / chase view · P phone · M map · ' +
					'Hold R while driving for radio · H / F1 guide · J journal'
			);
			this.menu.appendChild(controls);
			return;
		}

		const settings = document.createElement('div');
		settings.style.cssText =
			'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px';
		const graphics = this.makeCard('PICTURE QUALITY', 'Choose a look for this device.');
		const graphicsRow = document.createElement('div');
		graphicsRow.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-top:12px';
		graphicsRow.appendChild(this.makeButton('DEV MODE', () =>
		{
			this.actions.setGraphicsTier('Dev Mode');
			this.render();
		}, this.actions.getGraphicsTier() === 'Dev Mode'));
		graphicsRow.appendChild(this.makeButton('BALANCED', () =>
		{
			this.actions.setGraphicsTier('Balanced Mode');
			this.render();
		}, this.actions.getGraphicsTier() === 'Balanced Mode'));
		graphicsRow.appendChild(this.makeButton('ULTRA PBR', () =>
		{
			this.actions.setGraphicsTier('Ultra PBR Mode');
			this.render();
		}, this.actions.getGraphicsTier() === 'Ultra PBR Mode'));
		graphics.appendChild(graphicsRow);
		graphics.appendChild(this.makeButton(
			this.actions.isAutoQualityEnabled() ? 'AUTO QUALITY  /  ON' : 'AUTO QUALITY  /  OFF',
			() =>
			{
				this.actions.setAutoQualityEnabled(!this.actions.isAutoQualityEnabled());
				this.render();
			},
			this.actions.isAutoQualityEnabled()
		));
		const atmosphere = this.makeCard(
			'ATMOSPHERE',
			'Adjust the Lagos sky, haze and reflective environment.'
		);
		const moods: Array<[AtmosphereMood, string]> = [
			['golden_hour', 'GOLDEN HOUR'],
			['daylight', 'DAYLIGHT'],
			['dusk', 'DUSK'],
			['neon_night', 'NEON NIGHT']
		];
		const moodRow = document.createElement('div');
		moodRow.style.cssText =
			'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:12px';
		moods.forEach((entry) =>
		{
			moodRow.appendChild(this.makeButton(entry[1], () =>
			{
				this.actions.setAtmosphereMood(entry[0]);
				this.render();
			}, this.actions.getAtmosphereMood() === entry[0]));
		});
		atmosphere.appendChild(moodRow);
		settings.appendChild(graphics);
		settings.appendChild(atmosphere);
		const audio = this.makeCard('SOUND', 'Street music and ambience.');
		audio.appendChild(this.makeButton(
			this.actions.isMusicEnabled() ? 'MUSIC  /  ON' : 'MUSIC  /  OFF',
			() =>
			{
				this.actions.setMusicEnabled(!this.actions.isMusicEnabled());
				this.render();
			},
			this.actions.isMusicEnabled()
		));
		audio.appendChild(this.makeRangeSlider(
			'Radio music',
			this.actions.getRadioVolume(),
			0.5,
			(value) => this.actions.setRadioVolume(value)
		));
		audio.appendChild(this.makeRangeSlider(
			'Street ambience / horns',
			this.actions.getAmbienceVolume(),
			1,
			(value) => this.actions.setAmbienceVolume(value)
		));
		settings.appendChild(audio);
		const touch = this.makeCard('TOUCH CONTROLS', 'Virtual stick and action buttons.');
		touch.appendChild(this.makeButton(
			this.touchControls.isEnabled() ? 'TOUCH  /  ON' : 'TOUCH  /  OFF',
			() =>
			{
				this.touchControls.setEnabled(!this.touchControls.isEnabled());
				this.render();
			},
			this.touchControls.isEnabled()
		));
		settings.appendChild(touch);
		this.menu.appendChild(settings);
	}

	private renderResetConfirmation(): void
	{
		const confirmation = this.makeCard(
			'Start over?',
			'This clears local life progress and home layouts on this device. Your selected origin and district will be used again.'
		);
		const actions = document.createElement('div');
		actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px';
		actions.appendChild(this.makeButton('KEEP PLAYING', () =>
		{
			this.confirmationVisible = false;
			this.render();
		}, false));
		actions.appendChild(this.makeButton('ERASE LOCAL SAVE', () =>
		{
			this.life.clearSavedProgress();
			window.location.reload();
		}, false));
		confirmation.appendChild(actions);
		this.menu.appendChild(confirmation);
	}

	private makeCard(title: string, detail: string): HTMLDivElement
	{
		const card = document.createElement('div');
		card.style.cssText =
			'padding:14px;border:1px solid rgba(255,255,255,.11);border-radius:13px;' +
			'background:rgba(255,255,255,.035)';
		const heading = document.createElement('strong');
		heading.textContent = title;
		heading.style.cssText = 'display:block;color:#f0d48b;font-size:10px;letter-spacing:1px';
		const body = document.createElement('p');
		body.textContent = detail;
		body.style.cssText = 'margin:7px 0 0;color:#c5cfcc;font-size:12px';
		card.appendChild(heading);
		card.appendChild(body);
		return card;
	}

	private makeButton(label: string, action: () => void, active: boolean): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.className = 'lagos-menu-button';
		button.style.cssText =
			'width:100%;padding:12px 14px;color:#f5f0e8;background:' +
			(active ? 'rgba(190,145,54,.36)' : 'rgba(255,255,255,.055)') +
			';border:1px solid ' + (active ? 'rgba(237,207,127,.72)' : 'rgba(255,255,255,.15)') +
			';border-radius:9px;font:700 11px/1.2 Arial,sans-serif;letter-spacing:.7px;cursor:pointer';
		button.addEventListener('click', action);
		return button;
	}

	private makeRangeSlider(
		label: string,
		value: number,
		max: number,
		onChange: (value: number) => void
	): HTMLLabelElement
	{
		const wrapper = document.createElement('label');
		wrapper.style.cssText =
			'display:block;margin-top:12px;color:#d5dcd8;font-size:11px';
		const caption = document.createElement('span');
		caption.textContent = label;
		wrapper.appendChild(caption);
		const input = document.createElement('input');
		input.type = 'range';
		input.min = '0';
		input.max = String(max);
		input.step = '0.01';
		input.value = String(value);
		input.style.cssText =
			'display:block;width:100%;margin-top:5px;accent-color:#e2c36b';
		input.addEventListener('input', () => onChange(Number(input.value)));
		wrapper.appendChild(input);
		return wrapper;
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null &&
			(element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
				element.tagName === 'SELECT' || element.isContentEditable);
	}
}
