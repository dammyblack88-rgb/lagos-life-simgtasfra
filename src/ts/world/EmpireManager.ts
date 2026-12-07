import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { IUpdatable } from '../interfaces/IUpdatable';
import { LagosRadio, LagosRadioTrack } from './LagosRadio';
import { World } from './World';

export type LagosBusinessId =
	'danfo_transport_fleet' |
	'mainland_tech_hub' |
	'afrobeats_record_label' |
	'lagos_real_estate';

export interface EmpireBusinessStatus
{
	id: LagosBusinessId;
	name: string;
	description: string;
	acquisitionCostNgn: number;
	owned: boolean;
	level: number;
	staff: number;
	staffCapacity: number;
	hireCostNgn: number;
	upgradeCostNgn: number;
	hourlyIncomeNgn: number;
	fleetSize: number;
}

export interface LabelArtist
{
	id: string;
	name: string;
}

export interface LabelTrack extends LagosRadioTrack
{
	id: string;
	artistId: string;
}

export interface TechContract
{
	id: string;
	title: string;
	workType: 'Remote' | 'Office';
	description: string;
	payoutNgn: number;
	completed: boolean;
}

interface BusinessDefinition
{
	id: LagosBusinessId;
	name: string;
	description: string;
	acquisitionCostNgn: number;
	upgradeCostNgn: number;
	hireCostNgn: number;
	staffCapacityPerLevel: number;
	incomePerStaffPerHourNgn: number;
}

interface BusinessState
{
	owned: boolean;
	level: number;
	staff: number;
}

interface SavedEmpireState
{
	version: number;
	businesses: { [id: string]: BusinessState };
	perks: string[];
	signedArtistIds: string[];
	releasedTrackIds: string[];
	completedTechContractIds: string[];
	incomeRemainderNgn: number;
	concertCooldownSeconds: number;
}

const maximumBusinessLevel = 4;
const empireStorageKey = 'oneworld-empire-v1';

const businessDefinitions: BusinessDefinition[] = [
	{
		id: 'danfo_transport_fleet',
		name: 'Danfo Transport Fleet',
		description: 'Yellow buses running fares and fictional local ad wraps along installed roads.',
		acquisitionCostNgn: 250000,
		upgradeCostNgn: 180000,
		hireCostNgn: 16000,
		staffCapacityPerLevel: 3,
		incomePerStaffPerHourNgn: 20000
	},
	{
		id: 'mainland_tech_hub',
		name: 'Mainland Tech Hub',
		description: 'Yaba and Ikeja software contracts, remote work and office shifts.',
		acquisitionCostNgn: 420000,
		upgradeCostNgn: 240000,
		hireCostNgn: 22000,
		staffCapacityPerLevel: 4,
		incomePerStaffPerHourNgn: 18000
	},
	{
		id: 'afrobeats_record_label',
		name: 'Afrobeats Record Label',
		description: 'Sign original local talent, release tracks and build a concert roster.',
		acquisitionCostNgn: 360000,
		upgradeCostNgn: 210000,
		hireCostNgn: 18000,
		staffCapacityPerLevel: 3,
		incomePerStaffPerHourNgn: 11500
	},
	{
		id: 'lagos_real_estate',
		name: 'Lagos Real Estate Portfolio',
		description: 'Collect rent from Mainland apartments and Island waterfront units.',
		acquisitionCostNgn: 700000,
		upgradeCostNgn: 350000,
		hireCostNgn: 20000,
		staffCapacityPerLevel: 3,
		incomePerStaffPerHourNgn: 14500
	}
];

const labelArtists: LabelArtist[] = [
	{ id: 'moyo-skyline', name: 'Moyo Skyline' },
	{ id: 'tobi-afterglow', name: 'Tobi Afterglow' },
	{ id: 'eko-collective', name: 'Eko Collective' }
];

const labelTracks: LabelTrack[] = [
	{ id: 'morning-on-ikoyi-road', title: 'Morning on Ikoyi Road', artist: 'Moyo Skyline', artistId: 'moyo-skyline' },
	{ id: 'blue-hour-mainland', title: 'Blue Hour Mainland', artist: 'Tobi Afterglow', artistId: 'tobi-afterglow' },
	{ id: 'lagoon-lights', title: 'Lagoon Lights', artist: 'Eko Collective', artistId: 'eko-collective' }
];

const techContracts: TechContract[] = [
	{
		id: 'remote-inventory-dashboard',
		title: 'Inventory dashboard fixes',
		workType: 'Remote',
		description: 'Resolve a client reporting issue from the Mainland Tech Hub.',
		payoutNgn: 45000,
		completed: false
	},
	{
		id: 'ikeja-office-network',
		title: 'Ikeja office network setup',
		workType: 'Office',
		description: 'Configure a small office workstation and local network.',
		payoutNgn: 80000,
		completed: false
	},
	{
		id: 'yaba-payment-integration',
		title: 'Yaba payment integration',
		workType: 'Remote',
		description: 'Deliver a tested payment flow for a local startup.',
		payoutNgn: 60000,
		completed: false
	}
];

function createBusinessState(): { [id: string]: BusinessState }
{
	const result: { [id: string]: BusinessState } = {};
	businessDefinitions.forEach((definition) =>
	{
		result[definition.id] = { owned: false, level: 0, staff: 0 };
	});
	return result;
}

export class EmpireManager implements IUpdatable
{
	public updateOrder: number = 12;

	private world: World;
	private life: GlobalLifeSystem;
	private radio: LagosRadio;
	private notify: (message: string) => void;
	private businesses: { [id: string]: BusinessState } = createBusinessState();
	private perks: string[] = [];
	private signedArtistIds: string[] = [];
	private releasedTrackIds: string[] = [];
	private completedTechContractIds: string[] = [];
	private incomeRemainderNgn: number = 0;
	private payoutTimer: number = 0;
	private incomeNotificationTimer: number = 0;
	private concertCooldownSeconds: number = 0;

	constructor(
		world: World,
		life: GlobalLifeSystem,
		radio: LagosRadio,
		notify: (message: string) => void
	)
	{
		this.world = world;
		this.life = life;
		this.radio = radio;
		this.notify = notify;
		this.restore();
		this.reconcileDanfoFleet();
		this.getReleasedTracks().forEach((track) =>
			this.radio.addLabelTrack(track.title, track.artist)
		);
		this.world.registerUpdatable(this);
	}

	public update(timeStep: number): void
	{
		if (!Number.isFinite(timeStep) || timeStep <= 0)
		{
			return;
		}
		this.concertCooldownSeconds = Math.max(0, this.concertCooldownSeconds - timeStep);
		const hourlyIncome = this.getTotalHourlyIncomeNgn();
		if (hourlyIncome <= 0)
		{
			return;
		}
		this.incomeRemainderNgn += hourlyIncome * timeStep / 3600;
		this.payoutTimer += timeStep;
		this.incomeNotificationTimer += timeStep;
		if (this.payoutTimer < 30)
		{
			return;
		}
		this.payoutTimer %= 30;
		const payout = Math.floor(this.incomeRemainderNgn);
		if (payout > 0)
		{
			this.incomeRemainderNgn -= payout;
			this.life.earn(payout);
			this.world.lagosStoryController.onGameplayEvent('income_earned');
			if (this.incomeNotificationTimer >= 1200)
			{
				this.incomeNotificationTimer %= 1200;
				this.notify('Business income received: ₦' + payout.toLocaleString('en-NG') + '.');
			}
		}
		this.save();
	}

	public getBusinesses(): EmpireBusinessStatus[]
	{
		return businessDefinitions.map((definition) =>
		{
			const state = this.businesses[definition.id];
			const level = state.owned ? state.level : 0;
			return {
				id: definition.id,
				name: definition.name,
				description: definition.description,
				acquisitionCostNgn: definition.acquisitionCostNgn,
				owned: state.owned,
				level,
				staff: state.staff,
				staffCapacity: state.owned ?
					level * definition.staffCapacityPerLevel : 0,
				hireCostNgn: definition.hireCostNgn,
				upgradeCostNgn: definition.upgradeCostNgn * Math.max(1, level),
				hourlyIncomeNgn: this.getBusinessHourlyIncome(definition, state),
				fleetSize: definition.id === 'danfo_transport_fleet' && state.owned ?
					state.level : 0
			};
		});
	}

	public getTotalHourlyIncomeNgn(): number
	{
		return this.getBusinesses().reduce((total, business) =>
			total + business.hourlyIncomeNgn, 0
		);
	}

	public buyBusiness(id: LagosBusinessId): boolean
	{
		const definition = this.getDefinition(id);
		const state = this.businesses[id];
		if (state.owned || !this.life.spend(definition.acquisitionCostNgn))
		{
			return false;
		}
		state.owned = true;
		state.level = 1;
		this.reconcileDanfoFleet();
		this.life.awardLoyaltyMilestone('empire-level:' + id + ':1', 40);
		this.save();
		this.notify(definition.id === 'danfo_transport_fleet' ?
			'Danfo fleet acquired. Fictional ad wraps now earn passive income; staffing adds fare revenue.' :
			definition.name + ' acquired. Staff the business to start hourly income.');
		return true;
	}

	public hireStaff(id: LagosBusinessId): boolean
	{
		const definition = this.getDefinition(id);
		const state = this.businesses[id];
		const capacity = state.level * definition.staffCapacityPerLevel;
		if (!state.owned || state.staff >= capacity ||
			!this.life.spend(definition.hireCostNgn))
		{
			return false;
		}
		state.staff++;
		this.save();
		return true;
	}

	public upgradeBusiness(id: LagosBusinessId): boolean
	{
		const definition = this.getDefinition(id);
		const state = this.businesses[id];
		if (!state.owned || state.level >= maximumBusinessLevel ||
			!this.life.spend(definition.upgradeCostNgn * state.level))
		{
			return false;
		}
		state.level++;
		this.reconcileDanfoFleet();
		this.life.awardLoyaltyMilestone(
			'empire-level:' + id + ':' + state.level,
			40
		);
		this.save();
		return true;
	}

	public getLabelArtists(): LabelArtist[]
	{
		return labelArtists.slice();
	}

	public getTechContracts(): TechContract[]
	{
		return techContracts.map((contract) => Object.assign({}, contract, {
			completed: this.completedTechContractIds.indexOf(contract.id) !== -1
		}));
	}

	public completeTechContract(contractId: string): boolean
	{
		const contract = techContracts.filter((entry) => entry.id === contractId)[0];
		if (!this.businesses.mainland_tech_hub.owned || contract === undefined ||
			this.completedTechContractIds.indexOf(contractId) !== -1)
		{
			return false;
		}
		this.completedTechContractIds.push(contractId);
		this.life.earn(contract.payoutNgn);
		this.life.addStreetCred(3);
		this.world.lagosStoryController.onGameplayEvent('income_earned');
		this.save();
		this.notify(contract.title + ' complete · ₦' +
			contract.payoutNgn.toLocaleString('en-NG') + ' earned · +3 Street Cred.');
		return true;
	}

	public getSignedArtistIds(): string[]
	{
		return this.signedArtistIds.slice();
	}

	public signArtist(artistId: string): boolean
	{
		if (!this.businesses.afrobeats_record_label.owned ||
			!labelArtists.some((artist) => artist.id === artistId) ||
			this.signedArtistIds.indexOf(artistId) !== -1 ||
			!this.life.spend(45000))
		{
			return false;
		}
		this.signedArtistIds.push(artistId);
		this.save();
		return true;
	}

	public getAvailableLabelTracks(): LabelTrack[]
	{
		return labelTracks.filter((track) =>
			this.signedArtistIds.indexOf(track.artistId) !== -1 &&
			this.releasedTrackIds.indexOf(track.id) === -1
		);
	}

	public getReleasedTracks(): LabelTrack[]
	{
		return labelTracks.filter((track) => this.releasedTrackIds.indexOf(track.id) !== -1);
	}

	public releaseTrack(trackId: string): boolean
	{
		const track = labelTracks.filter((entry) => entry.id === trackId)[0];
		if (!this.businesses.afrobeats_record_label.owned || track === undefined ||
			this.signedArtistIds.indexOf(track.artistId) === -1 ||
			this.releasedTrackIds.indexOf(trackId) !== -1)
		{
			return false;
		}
		this.releasedTrackIds.push(trackId);
		this.radio.addLabelTrack(track.title, track.artist);
		this.life.addStreetCred(4);
		this.save();
		this.notify(track.title + ' released on Eko Pulse. +4 Street Cred.');
		return true;
	}

	public canHostConcert(): boolean
	{
		return this.businesses.afrobeats_record_label.owned &&
			this.getReleasedTracks().length > 0 &&
			this.concertCooldownSeconds <= 0;
	}

	public hostConcert(): boolean
	{
		if (!this.canHostConcert() || !this.life.spend(60000))
		{
			return false;
		}
		this.concertCooldownSeconds = 1800;
		this.life.earn(125000);
		this.life.addStreetCred(15);
		this.world.lagosStoryController.onGameplayEvent('income_earned');
		this.save();
		this.notify('Detty December concert cleared its costs: +₦65,000 net and +15 Street Cred.');
		return true;
	}

	public buyDanfoAssetFromCrossroads(costNgn: number): boolean
	{
		const state = this.businesses.danfo_transport_fleet;
		if (state.level >= maximumBusinessLevel || !this.life.spend(costNgn))
		{
			return false;
		}
		if (!state.owned)
		{
			state.owned = true;
			state.level = 1;
		}
		else
		{
			state.level++;
		}
		state.staff = Math.max(1, state.staff);
		this.reconcileDanfoFleet();
		this.save();
		return true;
	}

	public applyCrossroadsPerk(perkId: string): void
	{
		if (perkId.length === 0 || this.perks.indexOf(perkId) !== -1)
		{
			return;
		}
		this.perks.push(perkId);
		this.save();
	}

	public hasPerk(perkId: string): boolean
	{
		return this.perks.indexOf(perkId) !== -1;
	}

	public getConcertCooldownSeconds(): number
	{
		return this.concertCooldownSeconds;
	}

	private getBusinessHourlyIncome(
		definition: BusinessDefinition,
		state: BusinessState
	): number
	{
		if (!state.owned)
		{
			return 0;
		}
		let income = 0;
		let staffedCount = state.staff;
		let levelMultiplier = 1 + (state.level - 1) * 0.3;
		if (definition.id === 'danfo_transport_fleet')
		{
			staffedCount = Math.min(state.staff, state.level);
		}
		income += staffedCount * definition.incomePerStaffPerHourNgn * levelMultiplier;
		if (definition.id === 'danfo_transport_fleet')
		{
			income += state.level * 2500;
		}
		if (definition.id === 'afrobeats_record_label')
		{
			income += this.releasedTrackIds.length * 3500;
			if (this.hasPerk('nightlife-expansion'))
			{
				income *= 1.2;
			}
		}
		if (definition.id === 'mainland_tech_hub' && this.hasPerk('tech-startup-network'))
		{
			income *= 1.2;
		}
		if (definition.id === 'lagos_real_estate' && this.hasPerk('community-network'))
		{
			income *= 1.15;
		}
		return Math.round(income);
	}

	private reconcileDanfoFleet(): void
	{
		const state = this.businesses.danfo_transport_fleet;
		this.world.lagosTrafficManager.setOwnedDanfoFleetSize(state.owned ? state.level : 0);
	}

	private getDefinition(id: LagosBusinessId): BusinessDefinition
	{
		const definition = businessDefinitions.filter((entry) => entry.id === id)[0];
		if (definition === undefined)
		{
			throw new Error('Unknown Lagos business id "' + id + '".');
		}
		return definition;
	}

	private restore(): void
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem(empireStorageKey);
		}
		catch (error)
		{
			console.error('Unable to read Lagos business progress.', error);
			return;
		}
		if (serialized === null)
		{
			return;
		}
		let saved: unknown;
		try
		{
			saved = JSON.parse(serialized);
		}
		catch (error)
		{
			console.error('Saved Lagos business progress is not valid JSON.', error);
			return;
		}
		if (typeof saved !== 'object' || saved === null)
		{
			console.warn('Saved Lagos business progress has an invalid root value.');
			return;
		}
		const record = saved as { [key: string]: unknown };
		if (record.version !== 1 || typeof record.businesses !== 'object' ||
			record.businesses === null)
		{
			console.warn('Saved Lagos business progress has an unsupported format.');
			return;
		}
		const savedBusinesses = record.businesses as { [id: string]: unknown };
		businessDefinitions.forEach((definition) =>
		{
			const value = savedBusinesses[definition.id];
			if (typeof value !== 'object' || value === null)
			{
				return;
			}
			const state = value as { [key: string]: unknown };
			if (typeof state.owned !== 'boolean' || typeof state.level !== 'number' ||
				typeof state.staff !== 'number' || !Number.isInteger(state.level) ||
				!Number.isInteger(state.staff) || state.level < 0 ||
				state.level > maximumBusinessLevel || state.staff < 0 ||
				(!state.owned && (state.level !== 0 || state.staff !== 0)) ||
				(state.owned && state.level < 1))
			{
				console.warn('Ignoring invalid saved business state for "' + definition.id + '".');
				return;
			}
			this.businesses[definition.id] = {
				owned: state.owned,
				level: state.level,
				staff: Math.min(
					state.staff,
					state.level * definition.staffCapacityPerLevel
				)
			};
		});
		if (Array.isArray(record.perks) &&
			record.perks.every((item) => typeof item === 'string'))
		{
			this.perks = (record.perks as string[]).slice();
		}
		if (Array.isArray(record.signedArtistIds))
		{
			this.signedArtistIds = (record.signedArtistIds as unknown[]).filter((id) =>
				typeof id === 'string' && labelArtists.some((artist) => artist.id === id)
			) as string[];
		}
		if (Array.isArray(record.releasedTrackIds))
		{
			this.releasedTrackIds = (record.releasedTrackIds as unknown[]).filter((id) =>
				typeof id === 'string' && labelTracks.some((track) => track.id === id)
			) as string[];
		}
		if (Array.isArray(record.completedTechContractIds))
		{
			this.completedTechContractIds = (record.completedTechContractIds as unknown[]).filter((id) =>
				typeof id === 'string' && techContracts.some((contract) => contract.id === id)
			) as string[];
		}
		if (typeof record.incomeRemainderNgn === 'number' &&
			Number.isFinite(record.incomeRemainderNgn) && record.incomeRemainderNgn >= 0)
		{
			this.incomeRemainderNgn = record.incomeRemainderNgn;
		}
		if (typeof record.concertCooldownSeconds === 'number' &&
			Number.isFinite(record.concertCooldownSeconds) && record.concertCooldownSeconds >= 0)
		{
			this.concertCooldownSeconds = record.concertCooldownSeconds;
		}
	}

	private save(): void
	{
		const state: SavedEmpireState = {
			version: 1,
			businesses: this.businesses,
			perks: this.perks,
			signedArtistIds: this.signedArtistIds,
			releasedTrackIds: this.releasedTrackIds,
			completedTechContractIds: this.completedTechContractIds,
			incomeRemainderNgn: this.incomeRemainderNgn,
			concertCooldownSeconds: this.concertCooldownSeconds
		};
		try
		{
			window.localStorage.setItem(empireStorageKey, JSON.stringify(state));
		}
		catch (error)
		{
			console.error('Unable to save Lagos business progress.', error);
			this.notify('Business changes could not be saved on this device.');
		}
	}
}
