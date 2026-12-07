import * as THREE from 'three';
import { Character } from '../characters/Character';
import { IUpdatable } from '../interfaces/IUpdatable';
import { BillboardTrafficTier } from './BillboardAdManager';
import { World } from './World';

export type AdRewardType =
	'in_game_phone_data' |
	'in_game_outfit_discount' |
	'in_game_food_voucher' |
	'vehicle_test_drive_unlock' |
	'in_game_xp';

export type AdCampaignReward =
	{ type: 'in_game_phone_data'; amount: number } |
	{ type: 'in_game_outfit_discount'; amount: number } |
	{ type: 'in_game_food_voucher'; amount: number } |
	{ type: 'vehicle_test_drive_unlock'; unlock_id: string } |
	{ type: 'in_game_xp'; amount: number };

export interface AdCampaign
{
	campaign_id: string;
	asset_tag: string;
	screen_type: 'billboard' | 'digital_screen';
	display_name: string;
	cta: string;
	reward: AdCampaignReward;
	disclaimer: string;
	traffic_tier?: BillboardTrafficTier;
	daily_rent_ngn?: number;
}

interface AdCampaignConfig
{
	interaction_range_m: number;
	campaigns: AdCampaign[];
}

interface CampaignScreen
{
	assetTag: string;
	mesh: THREE.Mesh;
	chunkKey: string;
}

interface AdRewardBalances
{
	phoneDataMb: number;
	outfitDiscountPercent: number;
	foodVoucherNgn: number;
	experience: number;
	testDriveUnlocks: string[];
}

export class AdCampaignManager implements IUpdatable
{
	public updateOrder: number = 8;

	private static readonly storageKey: string = 'lagos_claimed_ad_campaigns';
	private world: World;
	private notify: (message: string, durationMs?: number) => void;
	private setPrompt: (message: string) => void;
	private campaigns: AdCampaign[] = [];
	private screens: CampaignScreen[] = [];
	private materials: { [assetTag: string]: THREE.MeshBasicMaterial } = {};
	private claimedCampaignIds: string[] = [];
	private readyListeners: Array<() => void> = [];
	private player: Character;
	private interactionRange: number = 3;
	private loaded: boolean = false;
	private currentPrompt: string = '';
	private playerPosition: THREE.Vector3 = new THREE.Vector3();
	private screenPosition: THREE.Vector3 = new THREE.Vector3();
	public readonly rewards: AdRewardBalances = {
		phoneDataMb: 0,
		outfitDiscountPercent: 0,
		foodVoucherNgn: 0,
		experience: 0,
		testDriveUnlocks: []
	};

	constructor(
		world: World,
		notify: (message: string, durationMs?: number) => void,
		setPrompt: (message: string) => void
	)
	{
		this.world = world;
		this.notify = notify;
		this.setPrompt = setPrompt;
		this.claimedCampaignIds = this.loadCampaignProgress();
		this.world.registerUpdatable(this);
		this.loadConfig();
	}

	public get isReady(): boolean
	{
		return this.loaded;
	}

	public getCampaigns(): AdCampaign[]
	{
		return this.campaigns.slice();
	}

	public onCampaignsLoaded(listener: () => void): void
	{
		if (this.loaded)
		{
			listener();
		}
		else
		{
			this.readyListeners.push(listener);
		}
	}

	public setPlayer(player: Character): void
	{
		this.player = player;
	}

	public getDisplayMaterial(assetTag: string): THREE.MeshBasicMaterial
	{
		const material = this.materials[assetTag];
		if (material === undefined)
		{
			throw new Error('No ad campaign is configured for asset tag "' + assetTag + '".');
		}
		return material;
	}

	public registerScreen(assetTag: string, mesh: THREE.Mesh, chunkKey: string): void
	{
		if (!this.campaigns.some((campaign) => campaign.asset_tag === assetTag))
		{
			throw new Error('Cannot register an ad screen for unknown asset tag "' + assetTag + '".');
		}
		this.screens.push({ assetTag, mesh, chunkKey });
	}

	public unregisterChunk(chunkKey: string): void
	{
		this.screens = this.screens.filter((screen) => screen.chunkKey !== chunkKey);
		if (this.world.billboardAdManager !== undefined)
		{
			this.world.billboardAdManager.unregisterChunk(chunkKey);
		}
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		const nearest = this.findNearestCampaign();
		const prompt = nearest === undefined ?
			'' :
			'Press E — ' + this.getCampaign(nearest.assetTag).cta;

		if (prompt !== this.currentPrompt)
		{
			this.currentPrompt = prompt;
			this.setPrompt(prompt);
		}
	}

	public tryClaimNearby(player: Character): boolean
	{
		const nearest = this.findNearestCampaign();
		if (player !== this.player || nearest === undefined ||
			nearest.distance > this.interactionRange)
		{
			return false;
		}

		return this.claimCampaignReward(this.getCampaign(nearest.assetTag));
	}

	public tryInteractNearby(player: Character): boolean
	{
		const nearest = this.findNearestCampaign();
		if (player !== this.player || nearest === undefined ||
			nearest.distance > this.interactionRange)
		{
			return false;
		}
		const campaign = this.getCampaign(nearest.assetTag);
		return this.claimCampaignReward(campaign);
	}

	public claimCampaignBonus(assetTag: string): void
	{
		const campaign = this.getCampaign(assetTag);
		if (!this.claimCampaignReward(campaign))
		{
			this.notify('This in-game sponsor reward has already been claimed.');
		}
	}

	private claimCampaignReward(campaign: AdCampaign): boolean
	{
		if (this.claimedCampaignIds.indexOf(campaign.campaign_id) !== -1)
		{
			return false;
		}

		this.claimedCampaignIds.push(campaign.campaign_id);
		this.applyReward(campaign.reward);
		this.saveClaimedCampaignIds();
		this.notify(
			'Reward claimed: ' + this.describeReward(campaign.reward) +
			'\nDisclaimer: ' + campaign.disclaimer,
			8000
		);
		this.currentPrompt = '';
		this.setPrompt('');
		return true;
	}

	private loadConfig(): void
	{
		fetch('/ads-config.json')
			.then((response) =>
			{
				if (!response.ok)
				{
					throw new Error('HTTP ' + response.status + ' while loading ads-config.json.');
				}
				return response.json();
			})
			.then((data: unknown) =>
			{
				const config = this.parseConfig(data);
				this.interactionRange = config.interaction_range_m;
				this.campaigns = config.campaigns;
				this.campaigns.forEach((campaign) => this.createDisplayMaterial(campaign));
				this.loaded = true;
				this.readyListeners.forEach((listener) => listener());
				this.readyListeners = [];
			})
			.catch((error: Error) =>
			{
				console.error('Unable to load ad campaigns from ads-config.json.', error);
				this.notify('Ad campaign data failed to load; check the browser console.');
			});
	}

	private parseConfig(data: unknown): AdCampaignConfig
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('ads-config.json must contain a JSON object.');
		}

		const record = data as { [key: string]: unknown };
		const interactionRange = record.interaction_range_m;
		if (typeof interactionRange !== 'number' || interactionRange <= 0 ||
			!Array.isArray(record.campaigns))
		{
			throw new Error('ads-config.json requires a positive interaction_range_m and campaigns array.');
		}

		const campaigns = record.campaigns.map((value: unknown) => this.parseCampaign(value));
		const campaignIds: string[] = [];
		const assetTags: string[] = [];
		campaigns.forEach((campaign) =>
		{
			if (campaignIds.indexOf(campaign.campaign_id) !== -1 ||
				assetTags.indexOf(campaign.asset_tag) !== -1)
			{
				throw new Error('Ad campaign IDs and asset tags must be unique.');
			}
			campaignIds.push(campaign.campaign_id);
			assetTags.push(campaign.asset_tag);
		});

		return { interaction_range_m: interactionRange, campaigns };
	}

	private parseCampaign(data: unknown): AdCampaign
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each ads-config.json campaign must be an object.');
		}

		const record = data as { [key: string]: unknown };
		const campaignId = record.campaign_id;
		const assetTag = record.asset_tag;
		const screenType = record.screen_type;
		const displayName = record.display_name;
		const cta = record.cta;
		const disclaimer = record.disclaimer;
		const trafficTier = record.traffic_tier;
		const dailyRent = record.daily_rent_ngn;

		if (typeof campaignId !== 'string' || campaignId.length === 0 ||
			typeof assetTag !== 'string' || assetTag.length === 0 ||
			(screenType !== 'billboard' && screenType !== 'digital_screen') ||
			typeof displayName !== 'string' || typeof cta !== 'string' ||
			typeof disclaimer !== 'string' || disclaimer.length === 0 ||
			(screenType === 'billboard' &&
				((trafficTier !== 'low' && trafficTier !== 'medium' && trafficTier !== 'high') ||
					typeof dailyRent !== 'number' || dailyRent <= 0)))
		{
			throw new Error('Ad campaign fields are missing or invalid.');
		}

		return {
			campaign_id: campaignId,
			asset_tag: assetTag,
			screen_type: screenType,
			display_name: displayName,
			cta,
			reward: this.parseReward(record.reward),
			disclaimer,
			traffic_tier: screenType === 'billboard' ?
				trafficTier as BillboardTrafficTier : undefined,
			daily_rent_ngn: screenType === 'billboard' ? dailyRent as number : undefined
		};
	}

	private parseReward(data: unknown): AdCampaignReward
	{
		if (typeof data !== 'object' || data === null)
		{
			throw new Error('Each ad campaign requires a reward object.');
		}

		const record = data as { [key: string]: unknown };
		const type = record.type;
		if (type === 'vehicle_test_drive_unlock')
		{
			if (typeof record.unlock_id !== 'string' || record.unlock_id.length === 0)
			{
				throw new Error('Vehicle test-drive rewards require an unlock_id.');
			}
			return { type, unlock_id: record.unlock_id };
		}

		if (type !== 'in_game_phone_data' && type !== 'in_game_outfit_discount' &&
			type !== 'in_game_food_voucher' && type !== 'in_game_xp')
		{
			throw new Error('Unsupported ad campaign reward type.');
		}
		if (typeof record.amount !== 'number' || record.amount <= 0)
		{
			throw new Error('Numeric ad campaign rewards require a positive amount.');
		}

		return { type, amount: record.amount };
	}

	private createDisplayMaterial(campaign: AdCampaign): void
	{
		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 512;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the 512x512 canvas for "' + campaign.campaign_id + '".');
		}

		context.fillStyle = '#171a1d';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = '#f2c400';
		context.fillRect(0, 0, canvas.width, 22);
		context.fillRect(0, canvas.height - 18, canvas.width, 18);
		context.fillStyle = '#f7f2e7';
		context.textAlign = 'center';
		context.font = 'bold 25px sans-serif';
		context.fillText(campaign.display_name.toUpperCase(), 256, 96, 450);
		context.fillStyle = '#f2c400';
		context.font = 'bold 19px sans-serif';
		context.fillText(campaign.asset_tag, 256, 142, 450);
		context.fillStyle = '#ffffff';
		context.font = 'bold 31px sans-serif';
		this.drawWrappedText(context, campaign.cta, 256, 225, 430, 42, 4);
		context.fillStyle = '#d4d0c8';
		context.font = '15px sans-serif';
		this.drawWrappedText(context, campaign.disclaimer, 256, 414, 440, 20, 3);

		const texture = new THREE.CanvasTexture(canvas);
		texture.minFilter = THREE.LinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = false;
		texture.needsUpdate = true;
		const material = new THREE.MeshBasicMaterial({
			map: texture,
			side: THREE.DoubleSide,
			toneMapped: false
		});
		this.world.smartChunkQueue.registerPersistentResource(texture);
		this.world.smartChunkQueue.registerPersistentResource(material);
		this.materials[campaign.asset_tag] = material;
	}

	private drawWrappedText(
		context: CanvasRenderingContext2D,
		text: string,
		centerX: number,
		startY: number,
		maxWidth: number,
		lineHeight: number,
		maxLines: number
	): void
	{
		const words = text.split(/\s+/);
		let line = '';
		let lineNumber = 0;
		words.forEach((word) =>
		{
			const candidate = line.length === 0 ? word : line + ' ' + word;
			if (context.measureText(candidate).width > maxWidth && line.length > 0)
			{
				if (lineNumber < maxLines)
				{
					context.fillText(line, centerX, startY + lineNumber * lineHeight, maxWidth);
				}
				line = word;
				lineNumber++;
			}
			else
			{
				line = candidate;
			}
		});
		if (line.length > 0 && lineNumber < maxLines)
		{
			context.fillText(line, centerX, startY + lineNumber * lineHeight, maxWidth);
		}
	}

	private findNearestCampaign(): { assetTag: string; distance: number; screen: CampaignScreen }
	{
		if (this.player === undefined || !this.loaded)
		{
			return undefined;
		}

		const playerPosition = this.player.getWorldPosition(this.playerPosition);
		let nearest: { assetTag: string; distance: number; screen: CampaignScreen };
		this.screens.forEach((screen) =>
		{
			const campaign = this.getCampaign(screen.assetTag);
			if (campaign.screen_type === 'billboard')
			{
				return;
			}
			if (this.claimedCampaignIds.indexOf(campaign.campaign_id) !== -1)
			{
				return;
			}
			const screenPosition = screen.mesh.getWorldPosition(this.screenPosition);
			screenPosition.y = playerPosition.y;
			const distance = screenPosition.distanceTo(playerPosition);
			if (distance <= this.interactionRange &&
				(nearest === undefined || distance < nearest.distance))
			{
				nearest = { assetTag: screen.assetTag, distance, screen };
			}
		});
		return nearest;
	}

	private getCampaign(assetTag: string): AdCampaign
	{
		const campaign = this.campaigns.filter((entry) => entry.asset_tag === assetTag)[0];
		if (campaign === undefined)
		{
			throw new Error('Campaign data for asset tag "' + assetTag + '" was not found.');
		}
		return campaign;
	}

	private applyReward(reward: AdCampaignReward): void
	{
		switch (reward.type)
		{
			case 'in_game_phone_data':
				this.rewards.phoneDataMb += reward.amount;
				break;
			case 'in_game_outfit_discount':
				this.rewards.outfitDiscountPercent += reward.amount;
				break;
			case 'in_game_food_voucher':
				this.rewards.foodVoucherNgn += reward.amount;
				break;
			case 'in_game_xp':
				this.rewards.experience += reward.amount;
				break;
			case 'vehicle_test_drive_unlock':
				if (this.rewards.testDriveUnlocks.indexOf(reward.unlock_id) === -1)
				{
					this.rewards.testDriveUnlocks.push(reward.unlock_id);
				}
				break;
			default:
				throw new Error('Cannot apply unsupported campaign reward.');
		}
	}

	private describeReward(reward: AdCampaignReward): string
	{
		if (reward.type === 'vehicle_test_drive_unlock')
		{
			return 'test drive unlocked (' + reward.unlock_id + ')';
		}
		const units: { [key: string]: string } = {
			in_game_phone_data: 'MB phone data',
			in_game_outfit_discount: '% outfit discount',
			in_game_food_voucher: 'Naira food voucher',
			in_game_xp: 'XP'
		};
		return reward.amount + ' ' + units[reward.type];
	}

	private loadCampaignProgress(): string[]
	{
		try
		{
			const stored = window.localStorage.getItem(AdCampaignManager.storageKey);
			if (stored === null) return [];
			const parsed: unknown = JSON.parse(stored);
			if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string'))
			{
				return parsed;
			}
			if (typeof parsed !== 'object' || parsed === null)
			{
				throw new Error('Saved ad campaign claim data has an invalid format.');
			}

			const record = parsed as { [key: string]: unknown };
			const campaignIds = record.claimedCampaignIds;
			const rewardData = record.rewards;
			if (!Array.isArray(campaignIds) ||
				!campaignIds.every((item) => typeof item === 'string') ||
				typeof rewardData !== 'object' || rewardData === null)
			{
				throw new Error('Saved ad campaign progress has an invalid format.');
			}

			const balances = rewardData as { [key: string]: unknown };
			if (typeof balances.phoneDataMb !== 'number' ||
				typeof balances.outfitDiscountPercent !== 'number' ||
				typeof balances.foodVoucherNgn !== 'number' ||
				typeof balances.experience !== 'number' ||
				!Array.isArray(balances.testDriveUnlocks) ||
				!balances.testDriveUnlocks.every((item) => typeof item === 'string'))
			{
				throw new Error('Saved ad campaign reward balances have an invalid format.');
			}

			this.rewards.phoneDataMb = balances.phoneDataMb;
			this.rewards.outfitDiscountPercent = balances.outfitDiscountPercent;
			this.rewards.foodVoucherNgn = balances.foodVoucherNgn;
			this.rewards.experience = balances.experience;
			this.rewards.testDriveUnlocks = balances.testDriveUnlocks;
			return campaignIds;
		}
		catch (error)
		{
			console.warn('Unable to restore claimed ad campaign rewards.', error);
			return [];
		}
	}

	private saveClaimedCampaignIds(): void
	{
		try
		{
			window.localStorage.setItem(
				AdCampaignManager.storageKey,
				JSON.stringify({
					claimedCampaignIds: this.claimedCampaignIds,
					rewards: this.rewards
				})
			);
		}
		catch (error)
		{
			console.error('Unable to persist claimed ad campaign rewards.', error);
			this.notify('Reward is claimed for this session, but could not be saved between sessions.');
		}
	}
}
