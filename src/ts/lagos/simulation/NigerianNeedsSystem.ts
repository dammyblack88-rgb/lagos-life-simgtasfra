export interface NigerianNeedsOwner
{
	walletNgn: number;
	health: number;
	hunger: number;
	energy: number;
	fun: number;
	respect: number;
	earn(amountNgn: number): void;
	spend(amountNgn: number): boolean;
	saveProgress?(): void;
}

export interface NigerianNeedsSnapshot
{
	cashflowNgn: number;
	energy: number;
	hunger: number;
	mood: number;
	nepaStress: number;
	socialClout: number;
	trafficPatience: number;
}

export interface NigerianNeedEffects
{
	cashflowNgn?: number;
	energy?: number;
	health?: number;
	hunger?: number;
	mood?: number;
	nepaStress?: number;
	socialClout?: number;
	trafficPatience?: number;
}

export interface LagosEnvironmentPressure
{
	generatorRunning: boolean;
	gridPowerAvailable: boolean;
	inTrafficJam: boolean;
}

function clamp(value: number, minimum: number, maximum: number): number
{
	return Math.max(minimum, Math.min(maximum, value));
}

export class NigerianNeedsSystem
{
	private nepaStress: number = 0;
	private trafficPatience: number = 100;

	constructor(private readonly owner: NigerianNeedsOwner)
	{
		if (owner === undefined || owner === null)
		{
			throw new Error('NigerianNeedsSystem requires a needs owner.');
		}
	}

	public getSnapshot(): NigerianNeedsSnapshot
	{
		return {
			cashflowNgn: this.owner.walletNgn,
			energy: this.owner.energy,
			hunger: this.owner.hunger,
			mood: this.owner.fun,
			nepaStress: this.nepaStress,
			socialClout: this.owner.respect,
			trafficPatience: this.trafficPatience
		};
	}

	public update(elapsedSeconds: number, environment: LagosEnvironmentPressure): void
	{
		if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0)
		{
			throw new Error('Nigerian needs require a finite non-negative elapsed time.');
		}
		if (environment === undefined || environment === null ||
			typeof environment.generatorRunning !== 'boolean' ||
			typeof environment.gridPowerAvailable !== 'boolean' ||
			typeof environment.inTrafficJam !== 'boolean')
		{
			throw new Error('Nigerian needs require explicit Lagos environment pressure.');
		}

		const trafficRate = environment.inTrafficJam ? -7 : 1.5;
		const powerRate = environment.gridPowerAvailable || environment.generatorRunning ?
			-0.5 : 1;

		this.trafficPatience = clamp(
			this.trafficPatience + trafficRate * elapsedSeconds,
			0,
			100
		);
		this.nepaStress = clamp(
			this.nepaStress + powerRate * elapsedSeconds,
			0,
			100
		);
	}

	public applyEffects(effects: Readonly<NigerianNeedEffects>): boolean
	{
		NigerianNeedsSystem.validateEffects(effects);

		if (effects.cashflowNgn !== undefined)
		{
			if (effects.cashflowNgn < 0)
			{
				if (!this.owner.spend(-effects.cashflowNgn))
				{
					return false;
				}
			}
			else if (effects.cashflowNgn > 0)
			{
				this.owner.earn(effects.cashflowNgn);
			}
		}

		if (effects.hunger !== undefined)
		{
			this.owner.hunger = clamp(this.owner.hunger + effects.hunger, 0, 100);
		}
		if (effects.energy !== undefined)
		{
			this.owner.energy = clamp(this.owner.energy + effects.energy, 0, 100);
		}
		if (effects.health !== undefined)
		{
			this.owner.health = clamp(this.owner.health + effects.health, 0, 100);
		}
		if (effects.mood !== undefined)
		{
			this.owner.fun = clamp(this.owner.fun + effects.mood, 0, 100);
		}
		if (effects.socialClout !== undefined)
		{
			this.owner.respect = Math.max(0, this.owner.respect + effects.socialClout);
		}
		if (effects.trafficPatience !== undefined)
		{
			this.trafficPatience = clamp(
				this.trafficPatience + effects.trafficPatience,
				0,
				100
			);
		}
		if (effects.nepaStress !== undefined)
		{
			this.nepaStress = clamp(this.nepaStress + effects.nepaStress, 0, 100);
		}

		if (this.owner.saveProgress !== undefined)
		{
			this.owner.saveProgress();
		}
		return true;
	}

	public static validateEffects(effects: Readonly<NigerianNeedEffects>): void
	{
		if (effects === undefined || effects === null)
		{
			throw new Error('Need effects must be provided.');
		}

		const values = [
			effects.cashflowNgn,
			effects.energy,
			effects.health,
			effects.hunger,
			effects.mood,
			effects.nepaStress,
			effects.socialClout,
			effects.trafficPatience
		];

		for (let i = 0; i < values.length; i++)
		{
			const value = values[i];
			if (value !== undefined && !Number.isFinite(value))
			{
				throw new Error('Need effects must contain only finite numbers.');
			}
		}
	}
}
