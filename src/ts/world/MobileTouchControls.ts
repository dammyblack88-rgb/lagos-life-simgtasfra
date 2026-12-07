type TouchAction =
	{ label: string; codes: string[]; pulse: boolean };

export class MobileTouchControls
{
	private root: HTMLDivElement;
	private joystick: HTMLDivElement;
	private stick: HTMLDivElement;
	private enabled: boolean = false;
	private activePointer: number = -1;
	private pressedCodes: { [code: string]: boolean } = {};
	private pressedSources: { [code: string]: { [source: string]: boolean } } = {};
	private hideTimer: number = 0;
	private actionCodes: TouchAction[] = [
		{ label: 'GAS / RUN', codes: ['KeyW', 'ShiftLeft'], pulse: false },
		{ label: 'BRAKE / REV', codes: ['KeyS'], pulse: false },
		{ label: 'JUMP', codes: ['Space'], pulse: true },
		{ label: 'E · INTERACT', codes: ['KeyE'], pulse: true },
		{ label: 'F · VEHICLE', codes: ['KeyF'], pulse: true },
		{ label: 'P · PHONE', codes: ['KeyP'], pulse: true },
		{ label: 'B · SWAP / BUILD', codes: ['KeyB'], pulse: true }
	];

	constructor()
	{
		this.root = document.createElement('div');
		this.root.setAttribute('aria-label', 'Touch game controls');
		this.root.style.cssText =
			'position:fixed;inset:0;z-index:11000;display:none;pointer-events:none;' +
			'touch-action:none;font:700 11px/1 Arial,sans-serif;user-select:none;' +
			'transition:opacity .35s ease';
		const style = document.createElement('style');
		style.textContent =
			'.lagos-touch-pad{position:absolute;bottom:18px;pointer-events:auto;touch-action:none}' +
			'.lagos-touch-key{width:48px;min-height:48px;padding:3px;border-radius:15px;' +
			'border:1px solid rgba(237,207,127,.56);color:#fff8df;background:rgba(9,16,19,.68);' +
			'box-shadow:0 8px 24px rgba(0,0,0,.32);backdrop-filter:blur(8px);font:700 8px/1.1 Arial,sans-serif}' +
			'.lagos-touch-key:active{background:rgba(189,137,43,.82);transform:scale(.96)}';
		document.head.appendChild(style);
		this.joystick = document.createElement('div');
		this.joystick.className = 'lagos-touch-pad';
		this.joystick.style.cssText =
			'left:18px;width:112px;height:112px;border-radius:50%;border:1px solid rgba(255,255,255,.2);' +
			'background:radial-gradient(circle,rgba(255,255,255,.08),rgba(8,15,18,.5));';
		this.stick = document.createElement('div');
		this.stick.style.cssText =
			'position:absolute;left:33px;top:33px;width:46px;height:46px;border-radius:50%;' +
			'border:1px solid rgba(237,207,127,.62);background:rgba(9,16,19,.78);' +
			'box-shadow:0 5px 16px rgba(0,0,0,.35);';
		this.joystick.appendChild(this.stick);
		this.root.appendChild(this.joystick);
		this.bindJoystick();

		const actions = document.createElement('div');
		actions.className = 'lagos-touch-pad';
		actions.style.cssText =
			'right:12px;bottom:16px;display:grid;grid-template-columns:repeat(3,48px);' +
			'gap:5px;align-items:end;justify-items:center';
		this.actionCodes.forEach((action) =>
		{
			const button = document.createElement('button');
			button.type = 'button';
			button.textContent = action.label;
			button.setAttribute('aria-label', action.label);
			button.className = 'lagos-touch-key';
			button.addEventListener('pointerdown', (event) =>
			{
				event.preventDefault();
				event.stopPropagation();
				this.showControls();
				button.setPointerCapture(event.pointerId);
				if (action.pulse)
				{
					action.codes.forEach((code) =>
					{
						this.dispatch(code, true);
						this.dispatch(code, false);
					});
				}
				else
				{
					action.codes.forEach((code) =>
						this.setPressed(code, true, 'button:' + action.label)
					);
				}
			});
			const release = (event: PointerEvent): void =>
			{
				event.preventDefault();
				event.stopPropagation();
				if (!action.pulse)
				{
					action.codes.forEach((code) =>
						this.setPressed(code, false, 'button:' + action.label)
					);
				}
			};
			button.addEventListener('pointerup', release);
			button.addEventListener('pointercancel', release);
			button.addEventListener('pointerleave', release);
			actions.appendChild(button);
		});
		this.root.appendChild(actions);
		document.body.appendChild(this.root);

		let savedPreference: string = null;
		try
		{
			savedPreference = window.localStorage.getItem('lagos-open-world-touch-controls');
		}
		catch (error)
		{
			console.error('Unable to read touch-control preference.', error);
		}
		const touchCapable = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
		this.setEnabled(savedPreference === null ? touchCapable : savedPreference === 'true');
		window.addEventListener('blur', () => this.releaseAll(), false);
		document.addEventListener('visibilitychange', () =>
		{
			if (document.hidden)
			{
				this.releaseAll();
			}
		}, false);
	}

	public setEnabled(enabled: boolean): void
	{
		this.enabled = enabled;
		this.root.style.display = enabled ? 'block' : 'none';
		if (!enabled)
		{
			this.releaseAll();
			window.clearTimeout(this.hideTimer);
		}
		else
		{
			this.showControls();
		}
		try
		{
			window.localStorage.setItem('lagos-open-world-touch-controls', String(enabled));
		}
		catch (error)
		{
			console.error('Unable to save touch-control preference.', error);
		}
	}

	public isEnabled(): boolean
	{
		return this.enabled;
	}

	private bindJoystick(): void
	{
		this.joystick.addEventListener('pointerdown', (event) =>
		{
			event.preventDefault();
			this.showControls();
			this.activePointer = event.pointerId;
			this.joystick.setPointerCapture(event.pointerId);
			this.updateStick(event);
		});
		this.joystick.addEventListener('pointermove', (event) =>
		{
			if (event.pointerId === this.activePointer)
			{
				event.preventDefault();
				this.showControls();
				this.updateStick(event);
			}
		});
		const release = (event: PointerEvent): void =>
		{
			if (event.pointerId !== this.activePointer)
			{
				return;
			}
			event.preventDefault();
			this.activePointer = -1;
			this.stick.style.transform = 'translate(0,0)';
			this.setDirection('KeyW', false);
			this.setDirection('KeyA', false);
			this.setDirection('KeyS', false);
			this.setDirection('KeyD', false);
		};
		this.joystick.addEventListener('pointerup', release);
		this.joystick.addEventListener('pointercancel', release);
	}

	private updateStick(event: PointerEvent): void
	{
		const bounds = this.joystick.getBoundingClientRect();
		const centerX = bounds.left + bounds.width / 2;
		const centerY = bounds.top + bounds.height / 2;
		const dx = event.clientX - centerX;
		const dy = event.clientY - centerY;
		const radius = 32;
		const distance = Math.sqrt(dx * dx + dy * dy);
		const scale = distance > radius ? radius / distance : 1;
		const x = dx * scale;
		const y = dy * scale;
		this.stick.style.transform = 'translate(' + x + 'px,' + y + 'px)';
		this.setDirection('KeyA', x < -10);
		this.setDirection('KeyD', x > 10);
		this.setDirection('KeyW', y < -10);
		this.setDirection('KeyS', y > 10);
	}

	private setDirection(code: string, down: boolean): void
	{
		this.setPressed(code, down, 'joystick');
	}

	private setPressed(code: string, down: boolean, source: string): void
	{
		if (this.pressedSources[code] === undefined)
		{
			this.pressedSources[code] = {};
		}
		const sources = this.pressedSources[code];
		if (sources[source] === down)
		{
			return;
		}
		sources[source] = down;
		const isPressed = Object.keys(sources).some((key) => sources[key]);
		if (this.pressedCodes[code] !== isPressed)
		{
			this.pressedCodes[code] = isPressed;
			this.dispatch(code, isPressed);
		}
	}

	private dispatch(code: string, down: boolean): void
	{
		document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {
			bubbles: true,
			cancelable: true,
			code,
			key: code === 'Space' ? ' ' : code.replace(/^Key/, '').toLowerCase()
		}));
	}

	private releaseAll(): void
	{
		Object.keys(this.pressedSources).forEach((code) =>
		{
			Object.keys(this.pressedSources[code]).forEach((source) =>
			{
				this.setPressed(code, false, source);
			});
		});
		this.activePointer = -1;
		this.stick.style.transform = 'translate(0,0)';
	}

	private showControls(): void
	{
		if (!this.enabled)
		{
			return;
		}
		this.root.style.opacity = '1';
		window.clearTimeout(this.hideTimer);
		this.hideTimer = window.setTimeout(() =>
		{
			if (this.enabled)
			{
				this.root.style.opacity = '0.32';
			}
		}, 6000);
	}
}
