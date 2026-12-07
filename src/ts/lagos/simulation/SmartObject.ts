import { NigerianNeedEffects, NigerianNeedsSystem } from './NigerianNeedsSystem';

export interface SmartObjectInteraction
{
	readonly id: string;
	readonly prompt: string;
	readonly animationKey: string;
	readonly durationSeconds: number;
	readonly cooldownSeconds: number;
	readonly effects: Readonly<NigerianNeedEffects>;
}

export type SmartObjectInteractionResult =
	| {
		ok: true;
		interactionId: string;
		animationKey: string;
		durationSeconds: number;
	}
	| {
		ok: false;
		reason: 'out_of_range' | 'cooldown' | 'unknown_interaction' | 'needs_unavailable';
	};

function isNonEmpty(value: string): boolean
{
	return typeof value === 'string' && value.trim().length > 0;
}

export class SmartObject
{
	private readonly interactions: SmartObjectInteraction[];
	private readonly cooldowns: Map<string, Map<string, number>> =
		new Map<string, Map<string, number>>();

	constructor(
		public readonly id: string,
		public readonly interactionRadius: number,
		interactions: SmartObjectInteraction[]
	)
	{
		if (!isNonEmpty(id))
		{
			throw new Error('SmartObject requires a non-empty id.');
		}
		if (!Number.isFinite(interactionRadius) || interactionRadius <= 0)
		{
			throw new Error('SmartObject interaction radius must be positive and finite.');
		}
		if (!Array.isArray(interactions) || interactions.length === 0)
		{
			throw new Error('SmartObject requires at least one interaction.');
		}

		const ids = new Set<string>();
		this.interactions = interactions.map((interaction) =>
		{
			if (interaction === undefined || interaction === null ||
				!isNonEmpty(interaction.id) || ids.has(interaction.id))
			{
				throw new Error('SmartObject interaction ids must be non-empty and unique.');
			}
			if (!isNonEmpty(interaction.prompt) || !isNonEmpty(interaction.animationKey))
			{
				throw new Error('SmartObject interactions require a prompt and animation key.');
			}
			if (!Number.isFinite(interaction.durationSeconds) ||
				interaction.durationSeconds <= 0 ||
				!Number.isFinite(interaction.cooldownSeconds) ||
				interaction.cooldownSeconds < 0)
			{
				throw new Error('Interaction duration and cooldown must be finite and valid.');
			}
			NigerianNeedsSystem.validateEffects(interaction.effects);

			ids.add(interaction.id);
			return Object.freeze({
				id: interaction.id,
				prompt: interaction.prompt,
				animationKey: interaction.animationKey,
				durationSeconds: interaction.durationSeconds,
				cooldownSeconds: interaction.cooldownSeconds,
				effects: Object.freeze(Object.assign({}, interaction.effects))
			});
		});
	}

	public getOffers(
		actorId: string,
		distance: number,
		nowSeconds: number
	): ReadonlyArray<SmartObjectInteraction>
	{
		this.validateRequest(actorId, distance, nowSeconds);
		if (distance > this.interactionRadius)
		{
			return [];
		}

		const actorCooldowns = this.cooldowns.get(actorId);
		return this.interactions.filter((interaction) =>
		{
			const availableAt = actorCooldowns === undefined ?
				undefined : actorCooldowns.get(interaction.id);
			return availableAt === undefined || nowSeconds >= availableAt;
		});
	}

	public interact(
		actorId: string,
		interactionId: string,
		distance: number,
		nowSeconds: number,
		needs: NigerianNeedsSystem
	): SmartObjectInteractionResult
	{
		this.validateRequest(actorId, distance, nowSeconds);
		if (needs === undefined || needs === null)
		{
			throw new Error('SmartObject interactions require a needs system.');
		}
		if (distance > this.interactionRadius)
		{
			return { ok: false, reason: 'out_of_range' };
		}

		const interaction = this.interactions.filter((entry) =>
			entry.id === interactionId
		)[0];
		if (interaction === undefined)
		{
			return { ok: false, reason: 'unknown_interaction' };
		}

		const actorCooldowns = this.cooldowns.get(actorId);
		const availableAt = actorCooldowns === undefined ?
			undefined : actorCooldowns.get(interaction.id);
		if (availableAt !== undefined && nowSeconds < availableAt)
		{
			return { ok: false, reason: 'cooldown' };
		}
		if (!needs.applyEffects(interaction.effects))
		{
			return { ok: false, reason: 'needs_unavailable' };
		}

		if (interaction.cooldownSeconds > 0)
		{
			let cooldowns = actorCooldowns;
			if (cooldowns === undefined)
			{
				cooldowns = new Map<string, number>();
				this.cooldowns.set(actorId, cooldowns);
			}
			cooldowns.set(interaction.id, nowSeconds + interaction.cooldownSeconds);
		}

		return {
			ok: true,
			interactionId: interaction.id,
			animationKey: interaction.animationKey,
			durationSeconds: interaction.durationSeconds
		};
	}

	public clearActor(actorId: string): void
	{
		if (!isNonEmpty(actorId))
		{
			throw new Error('SmartObject actor ids must be non-empty.');
		}
		this.cooldowns.delete(actorId);
	}

	private validateRequest(actorId: string, distance: number, nowSeconds: number): void
	{
		if (!isNonEmpty(actorId))
		{
			throw new Error('SmartObject requests require a non-empty actor id.');
		}
		if (!Number.isFinite(distance) || distance < 0)
		{
			throw new Error('SmartObject distance must be finite and non-negative.');
		}
		if (!Number.isFinite(nowSeconds) || nowSeconds < 0)
		{
			throw new Error('SmartObject time must be finite and non-negative.');
		}
	}
}
