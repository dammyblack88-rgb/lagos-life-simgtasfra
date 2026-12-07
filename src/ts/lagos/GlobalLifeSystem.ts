export interface CityRegion
{
	id: string;
	name: string;
	map_pack: string;
	available: boolean;
}

export interface CountryProfile
{
	id: string;
	name: string;
	flag: string;
	currency: string;
	currency_symbol: string;
	regions: CityRegion[];
}

export interface LifePathProfile
{
	id: string;
	name: string;
	description: string;
	starting_balance_ngn: number;
	starting_job: string;
	construction_permit: boolean;
	starting_hunger: number;
	starting_energy: number;
	starting_fun: number;
	home_label: string;
	home_furniture: string[];
	periodic_allowance_ngn: number;
	housing_bill_ngn: number;
	property_tax_ngn: number;
	social_prestige: number;
	owns_fast_car: boolean;
}

export interface CityJob
{
	id: string;
	title: string;
	company: string;
	shift_pay_ngn: number;
	duration_seconds: number;
}

export interface GlobalFlight
{
	id: string;
	destination: string;
	country_id: string;
	region_id: string;
	fare_ngn: number;
	map_pack: string;
	available: boolean;
}

export type LoyaltyRewardTier = 'airtime_100' | 'data_200' | 'cash_drop_500';

export interface LoyaltyMilestoneVerification
{
	milestone_id: string;
	points_earned: number;
	verified_at: string;
}

export interface LoyaltyPayoutRequest
{
	request_id: string;
	schema_version: 1;
	tier: LoyaltyRewardTier;
	amount_ngn: number;
	points_reserved: number;
	method: 'mobile_network' | 'bank_transfer';
	provider: string;
	account_id: string;
	requested_at: string;
	status: 'pending';
	milestone_verification: LoyaltyMilestoneVerification[];
}

export interface CityRegionManifest
{
	countries: CountryProfile[];
	life_paths: LifePathProfile[];
	jobs: CityJob[];
	flights: GlobalFlight[];
	exchange_rates_ngn: { usd: number; gbp: number };
}

export interface GlobalIdentityOptions
{
	countryId?: string;
	regionId?: string;
	lifePathId?: string;
	territory?: 'mainland' | 'island';
}

export type LifestyleStatus = 'Peaceful' | 'Hardworking' | 'Wealthy' | 'Gangster/Wanted';

export class GlobalLifeSystem
{
	public readonly manifest: CityRegionManifest;
	public country: CountryProfile;
	public region: CityRegion;
	public lifePath: LifePathProfile;
	public territory: 'mainland' | 'island';
	public walletNgn: number;
	public bankUsd: number = 0;
	public bankGbp: number = 0;
	public lifestyle: LifestyleStatus = 'Peaceful';
	public wantedStars: number = 0;
	public completedShifts: number = 0;
	public hunger: number = 78;
	public energy: number = 62;
	public fun: number = 36;
	public health: number = 100;
	public medicalDebtNgn: number = 0;
	public hygiene: number = 78;
	public generatorFuelSeconds: number = 0;
	public homeLabel: string;
	public homeFurniture: string[];
	public periodicAllowanceNgn: number;
	public housingBillNgn: number;
	public propertyTaxNgn: number;
	public socialPrestige: number;
	public ownsFastCar: boolean;
	public completedRemoteTaskIds: string[] = [];
	public mobileDataMb: number = 0;
	public cvPrepared: boolean = false;
	public submittedCvJobIds: string[] = [];
	public pendingBillsNgn: number = 0;
	public respect: number = 0;
	public charisma: number = 0;
	public peacefulReputation: number = 0;
	public gangsterReputation: number = 0;
	public streetCred: number = 0;
	public crossroadsChoices: string[] = [];
	public unlockedSideMissions: string[] = [];
	public loyaltyPoints: number = 0;
	public dailyCheckInStreak: number = 0;
	public lastCheckInDate: string = '';
	public lastBriefcaseDate: string = '';
	public pendingLoyaltyPayouts: LoyaltyPayoutRequest[] = [];
	public outfitStyle: string = 'Mainland Casual';
	public constructionPermit: boolean;
	public activeJobId: string = '';
	private propertyValueNgn: number = 0;
	private experience: number = 0;
	private loyaltyMilestoneIds: string[] = [];
	private loyaltyMilestoneRecords: LoyaltyMilestoneVerification[] = [];

	constructor(manifest: CityRegionManifest, options: GlobalIdentityOptions = {})
	{
		this.manifest = manifest;
		this.country = this.findCountry(options.countryId || 'NG');
		this.region = this.findRegion(this.country, options.regionId || 'ng_lagos');
		this.lifePath = this.findLifePath(options.lifePathId || 'street_hustler');
		this.territory = options.territory || 'mainland';
		this.walletNgn = this.lifePath.starting_balance_ngn;
		this.constructionPermit = this.lifePath.construction_permit;
		this.activeJobId = this.lifePath.starting_job;
		this.hunger = this.lifePath.starting_hunger;
		this.energy = this.lifePath.starting_energy;
		this.fun = this.lifePath.starting_fun;
		this.homeLabel = this.lifePath.home_label;
		this.homeFurniture = this.lifePath.home_furniture.slice();
		this.periodicAllowanceNgn = this.lifePath.periodic_allowance_ngn;
		this.housingBillNgn = this.lifePath.housing_bill_ngn;
		this.propertyTaxNgn = this.lifePath.property_tax_ngn;
		this.socialPrestige = this.lifePath.social_prestige;
		this.ownsFastCar = this.lifePath.owns_fast_car;
		this.restoreLocalProgress();
		this.recalculateLifestyle();
	}

	public get identityBadge(): string
	{
		return this.country.flag + ' ' + this.country.name + ' · ' + this.region.name;
	}

	public get netWorthNgn(): number
	{
		return this.walletNgn + this.propertyValueNgn +
			this.bankUsd * this.manifest.exchange_rates_ngn.usd +
			this.bankGbp * this.manifest.exchange_rates_ngn.gbp;
	}

	public get experiencePoints(): number
	{
		return this.experience;
	}

	public changeIdentity(countryId: string, regionId: string): boolean
	{
		const country = this.manifest.countries.filter((entry) => entry.id === countryId)[0];
		if (country === undefined)
		{
			return false;
		}
		const region = country.regions.filter((entry) => entry.id === regionId)[0];
		if (region === undefined)
		{
			return false;
		}
		this.country = country;
		this.region = region;
		this.saveLocalProgress();
		return true;
	}

	public spend(amountNgn: number): boolean
	{
		if (!Number.isFinite(amountNgn) || amountNgn < 0 || this.walletNgn < amountNgn)
		{
			return false;
		}
		this.walletNgn -= amountNgn;
		this.recalculateLifestyle();
		this.saveLocalProgress();
		return true;
	}

	public earn(amountNgn: number): void
	{
		if (!Number.isFinite(amountNgn) || amountNgn < 0)
		{
			throw new Error('Income must be a finite non-negative amount.');
		}
		this.walletNgn += amountNgn;
		this.recalculateLifestyle();
		this.saveLocalProgress();
	}

	public buyMobileData(): boolean
	{
		if (this.mobileDataMb >= 5000 || !this.spend(100))
		{
			return false;
		}
		this.mobileDataMb = Math.min(5000, this.mobileDataMb + 100);
		this.saveLocalProgress();
		return true;
	}

	public prepareCV(): void
	{
		this.cvPrepared = true;
		this.saveLocalProgress();
	}

	public hasSubmittedCV(jobId: string): boolean
	{
		return this.submittedCvJobIds.indexOf(jobId) !== -1;
	}

	public submitCV(jobId: string): boolean
	{
		if (this.getJob(jobId) === undefined || !this.cvPrepared ||
			this.mobileDataMb < 50 || this.hasSubmittedCV(jobId))
		{
			return false;
		}
		this.mobileDataMb -= 50;
		this.submittedCvJobIds.push(jobId);
		this.saveLocalProgress();
		return true;
	}

	public addBill(amountNgn: number): void
	{
		if (!Number.isFinite(amountNgn) || amountNgn < 0)
		{
			throw new Error('Bills must be a finite non-negative amount.');
		}
		this.pendingBillsNgn += amountNgn;
		this.saveLocalProgress();
	}

	public payBills(): boolean
	{
		if (this.pendingBillsNgn <= 0 || !this.spend(this.pendingBillsNgn))
		{
			return false;
		}
		this.pendingBillsNgn = 0;
		this.saveLocalProgress();
		return true;
	}

	public applyInjury(amount: number): void
	{
		if (!Number.isFinite(amount) || amount < 0)
		{
			throw new Error('Injury must be a finite non-negative amount.');
		}
		this.health = Math.max(0, this.health - amount);
		this.saveLocalProgress();
	}

	public restoreHealth(amount: number): void
	{
		if (!Number.isFinite(amount) || amount < 0)
		{
			throw new Error('Health recovery must be a finite non-negative amount.');
		}
		this.health = Math.min(100, this.health + amount);
		this.saveLocalProgress();
	}

	public addMedicalDebt(amountNgn: number): void
	{
		if (!Number.isFinite(amountNgn) || amountNgn < 0)
		{
			throw new Error('Medical debt must be a finite non-negative amount.');
		}
		this.medicalDebtNgn += amountNgn;
		this.saveLocalProgress();
	}

	public payMedicalDebt(): boolean
	{
		if (this.medicalDebtNgn <= 0 || !this.spend(this.medicalDebtNgn))
		{
			return false;
		}
		this.medicalDebtNgn = 0;
		this.saveLocalProgress();
		return true;
	}

	public setWantedStars(stars: number): void
	{
		this.wantedStars = Math.max(0, Math.min(5, Math.floor(stars)));
		this.recalculateLifestyle();
		this.saveLocalProgress();
	}

	public completedShift(payNgn: number): void
	{
		this.earn(payNgn);
		this.completedShifts++;
		this.lifestyle = this.wantedStars > 0 ? 'Gangster/Wanted' : 'Hardworking';
	}

	public purchaseProperty(valueNgn: number): void
	{
		this.propertyValueNgn += Math.max(0, valueNgn);
		this.recalculateLifestyle();
	}

	public buyConstructionPermit(): boolean
	{
		const permitCost = 10000;
		if (this.constructionPermit || !this.spend(permitCost))
		{
			return this.constructionPermit;
		}
		this.constructionPermit = true;
		return true;
	}

	public exchangeToUsd(amount: number): boolean
	{
		const cost = Math.floor(amount * this.manifest.exchange_rates_ngn.usd);
		if (amount <= 0 || !this.spend(cost))
		{
			return false;
		}
		this.bankUsd += amount;
		return true;
	}

	public exchangeToGbp(amount: number): boolean
	{
		const cost = Math.floor(amount * this.manifest.exchange_rates_ngn.gbp);
		if (amount <= 0 || !this.spend(cost))
		{
			return false;
		}
		this.bankGbp += amount;
		return true;
	}

	public addExperience(amount: number): void
	{
		this.experience += Math.max(0, Math.floor(amount));
	}

	public updateNeeds(elapsedSeconds: number): void
	{
		if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0)
		{
			throw new Error('Need decay requires a finite non-negative elapsed time.');
		}
		this.hunger = Math.max(0, this.hunger - elapsedSeconds * 0.035);
		this.energy = Math.max(0, this.energy - elapsedSeconds * 0.022);
		this.fun = Math.max(0, this.fun - elapsedSeconds * 0.018);
		this.hygiene = Math.max(0, this.hygiene - elapsedSeconds * 0.002);
	}

	public completeRemoteTask(taskId: string, payoutNgn: number): boolean
	{
		if (taskId.length === 0 || !Number.isFinite(payoutNgn) || payoutNgn < 0 ||
			this.completedRemoteTaskIds.indexOf(taskId) !== -1)
		{
			return false;
		}
		this.completedRemoteTaskIds.push(taskId);
		this.earn(payoutNgn);
		return true;
	}

	public saveProgress(): void
	{
		this.saveLocalProgress();
	}

	public addStreetCred(amount: number): void
	{
		if (!Number.isFinite(amount) || amount < 0)
		{
			throw new Error('Street Cred must be a finite non-negative amount.');
		}
		this.streetCred += Math.floor(amount);
		this.saveLocalProgress();
	}

	public recordCrossroadsChoice(choiceId: string, sideMission: string, credReward: number): boolean
	{
		if (choiceId.length === 0 || sideMission.length === 0 ||
			this.crossroadsChoices.indexOf(choiceId) !== -1)
		{
			return false;
		}
		this.crossroadsChoices.push(choiceId);
		if (this.unlockedSideMissions.indexOf(sideMission) === -1)
		{
			this.unlockedSideMissions.push(sideMission);
		}
		this.addStreetCred(credReward);
		this.saveLocalProgress();
		return true;
	}

	public awardLoyaltyMilestone(milestoneId: string, points: number): boolean
	{
		if (milestoneId.length === 0 || !Number.isFinite(points) || points <= 0 ||
			this.loyaltyMilestoneIds.indexOf(milestoneId) !== -1)
		{
			return false;
		}
		this.loyaltyMilestoneIds.push(milestoneId);
		const pointsEarned = Math.floor(points);
		this.loyaltyPoints += pointsEarned;
		this.loyaltyMilestoneRecords.push({
			milestone_id: milestoneId,
			points_earned: pointsEarned,
			verified_at: new Date().toISOString()
		});
		this.saveLocalProgress();
		return true;
	}

	public claimDailyCheckIn(): { claimed: boolean; streak: number; milestoneAwarded: boolean }
	{
		const today = this.getUtcDateKey();
		if (this.lastCheckInDate === today)
		{
			return { claimed: false, streak: this.dailyCheckInStreak, milestoneAwarded: false };
		}
		const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86400000)
			.toISOString().slice(0, 10);
		this.dailyCheckInStreak = this.lastCheckInDate === yesterday ?
			this.dailyCheckInStreak + 1 : 1;
		this.lastCheckInDate = today;
		const milestoneAwarded = this.dailyCheckInStreak % 7 === 0 &&
			this.awardLoyaltyMilestone('check-in-7-day:' + today, 50);
		this.saveLocalProgress();
		return { claimed: true, streak: this.dailyCheckInStreak, milestoneAwarded };
	}

	public claimDailyLandmarkBriefcase(): boolean
	{
		const today = this.getUtcDateKey();
		if (this.lastBriefcaseDate === today)
		{
			return false;
		}
		this.lastBriefcaseDate = today;
		this.awardLoyaltyMilestone('landmark-briefcase:' + today, 75);
		this.saveLocalProgress();
		return true;
	}

	public createLoyaltyPayoutRequest(
		tier: LoyaltyRewardTier,
		method: 'mobile_network' | 'bank_transfer',
		provider: string,
		accountId: string
	): LoyaltyPayoutRequest | undefined
	{
		const tiers: { [key: string]: { amount: number; points: number; method: string } } = {
			airtime_100: { amount: 100, points: 100, method: 'mobile_network' },
			data_200: { amount: 200, points: 200, method: 'mobile_network' },
			cash_drop_500: { amount: 500, points: 500, method: 'bank_transfer' }
		};
		const selectedTier = tiers[tier];
		if (selectedTier === undefined || method !== selectedTier.method ||
			provider.trim().length === 0 || accountId.trim().length < 5 ||
			this.loyaltyPoints < selectedTier.points)
		{
			return undefined;
		}

		this.loyaltyPoints -= selectedTier.points;
		const request: LoyaltyPayoutRequest = {
			request_id: 'ow-' + Date.now().toString(36) + '-' +
				(this.pendingLoyaltyPayouts.length + 1),
			schema_version: 1,
			tier,
			amount_ngn: selectedTier.amount,
			points_reserved: selectedTier.points,
			method,
			provider: provider.trim(),
			account_id: accountId.trim(),
			requested_at: new Date().toISOString(),
			status: 'pending',
			milestone_verification: this.loyaltyMilestoneRecords.map((record) =>
				Object.assign({}, record)
			)
		};
		this.pendingLoyaltyPayouts.push(request);
		this.saveLocalProgress();
		return request;
	}

	public getLoyaltyMilestoneIds(): string[]
	{
		return this.loyaltyMilestoneIds.slice();
	}

	public clearSavedProgress(): void
	{
		try
		{
			window.localStorage.removeItem('lagos-life-progress');
			window.localStorage.removeItem('lagos-open-world-homes-v1');
			window.localStorage.removeItem('lagos-open-world-story-v1');
			window.localStorage.removeItem('oneworld-home-upgrades-v1');
			window.localStorage.removeItem('oneworld-home-storage-v1');
			window.localStorage.removeItem('oneworld-empire-v1');
			window.localStorage.removeItem('oneworld-lagos-elections-v1');
			window.localStorage.removeItem('oneworld-billboard-ads-v1');
		}
		catch (error)
		{
			console.error('Unable to clear saved Lagos progress from local storage.', error);
			throw error;
		}
	}

	public eatMeal(costNgn: number = 250, hungerRestore: number = 35): boolean
	{
		if (!this.spend(costNgn))
		{
			return false;
		}
		this.hunger = Math.min(100, this.hunger + hungerRestore);
		this.saveLocalProgress();
		return true;
	}

	public eatSafehouseMeal(): void
	{
		this.hunger = Math.min(100, this.hunger + 42);
		this.energy = Math.min(100, this.energy + 18);
		this.fun = Math.min(100, this.fun + 15);
		this.health = Math.min(100, this.health + 8);
		this.saveLocalProgress();
	}

	public freshenUp(): void
	{
		this.hygiene = 100;
		this.saveLocalProgress();
	}

	public sleep(): void
	{
		this.energy = 100;
		this.hunger = Math.max(0, this.hunger - 8);
		this.saveLocalProgress();
	}

	public boostFun(amount: number): void
	{
		this.fun = Math.min(100, this.fun + Math.max(0, amount));
		this.saveLocalProgress();
	}

	public getFreshFade(): boolean
	{
		if (!this.spend(300))
		{
			return false;
		}
		this.charisma++;
		this.respect++;
		return true;
	}

	public changeOutfit(): string
	{
		const outfits = ['Mainland Casual', 'Office Smart', 'Danfo Conductor', 'Streetwear'];
		const current = outfits.indexOf(this.outfitStyle);
		this.outfitStyle = outfits[(current + 1) % outfits.length];
		this.saveLocalProgress();
		return this.outfitStyle;
	}

	public rewardBreakdownRepair(): void
	{
		this.earn(1000);
		this.completedShifts++;
		this.lifestyle = this.wantedStars > 0 ? 'Gangster/Wanted' : 'Hardworking';
	}

	public choosePeacefulAction(): void
	{
		this.peacefulReputation++;
		this.recalculateLifestyle();
	}

	public chooseGangsterAction(): void
	{
		this.gangsterReputation++;
		this.setWantedStars(this.wantedStars + 1);
	}

	private saveLocalProgress(): void
	{
		const progress = {
			version: 5,
			countryId: this.country.id,
			regionId: this.region.id,
			lifePathId: this.lifePath.id,
			walletNgn: this.walletNgn,
			hunger: this.hunger,
			energy: this.energy,
			fun: this.fun,
			health: this.health,
			medicalDebtNgn: this.medicalDebtNgn,
			hygiene: this.hygiene,
			generatorFuelSeconds: this.generatorFuelSeconds,
			homeFurniture: this.homeFurniture,
			completedRemoteTaskIds: this.completedRemoteTaskIds,
			mobileDataMb: this.mobileDataMb,
			cvPrepared: this.cvPrepared,
			submittedCvJobIds: this.submittedCvJobIds,
			pendingBillsNgn: this.pendingBillsNgn,
			respect: this.respect,
			charisma: this.charisma,
			socialPrestige: this.socialPrestige,
			streetCred: this.streetCred,
			crossroadsChoices: this.crossroadsChoices,
			unlockedSideMissions: this.unlockedSideMissions,
			loyaltyPoints: this.loyaltyPoints,
			loyaltyMilestoneIds: this.loyaltyMilestoneIds,
			loyaltyMilestoneRecords: this.loyaltyMilestoneRecords,
			dailyCheckInStreak: this.dailyCheckInStreak,
			lastCheckInDate: this.lastCheckInDate,
			lastBriefcaseDate: this.lastBriefcaseDate,
			pendingLoyaltyPayouts: this.pendingLoyaltyPayouts,
			ownsFastCar: this.ownsFastCar,
			outfitStyle: this.outfitStyle
		};
		try
		{
			window.localStorage.setItem('lagos-life-progress', JSON.stringify(progress));
		}
		catch (error)
		{
			console.error('Unable to save Lagos life progress to local storage.', error);
		}
	}

	private restoreLocalProgress(): void
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem('lagos-life-progress');
		}
		catch (error)
		{
			console.error('Unable to read Lagos life progress from local storage.', error);
			return;
		}
		if (serialized === null)
		{
			return;
		}
		let progress: { [key: string]: unknown };
		try
		{
			progress = JSON.parse(serialized) as { [key: string]: unknown };
		}
		catch (error)
		{
			console.error('Saved Lagos life progress is not valid JSON.', error);
			return;
		}
		if (progress.countryId !== this.country.id ||
			progress.regionId !== this.region.id ||
			progress.lifePathId !== this.lifePath.id)
		{
			return;
		}
		const keys = ['walletNgn', 'hunger', 'energy', 'fun', 'respect', 'charisma'];
		const numericValues: { [key: string]: number } = {};
		for (const key of keys)
		{
			const value = progress[key];
			if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
			{
				console.warn('Saved Lagos life progress has an invalid "' + key + '" value.');
				return;
			}
			numericValues[key] = value;
		}
		this.walletNgn = numericValues.walletNgn;
		this.hunger = Math.min(100, numericValues.hunger);
		this.energy = Math.min(100, numericValues.energy);
		this.fun = Math.min(100, numericValues.fun);
		this.respect = numericValues.respect;
		this.charisma = numericValues.charisma;
		if (typeof progress.health === 'number' &&
			Number.isFinite(progress.health) && progress.health >= 0)
		{
			this.health = Math.min(100, progress.health);
		}
		else if (progress.health !== undefined)
		{
			console.warn('Saved Lagos life progress has an invalid "health" value.');
		}
		if (typeof progress.medicalDebtNgn === 'number' &&
			Number.isFinite(progress.medicalDebtNgn) && progress.medicalDebtNgn >= 0)
		{
			this.medicalDebtNgn = progress.medicalDebtNgn;
		}
		else if (progress.medicalDebtNgn !== undefined)
		{
			console.warn('Saved Lagos life progress has an invalid "medicalDebtNgn" value.');
		}
		if (typeof progress.hygiene === 'number' &&
			Number.isFinite(progress.hygiene) && progress.hygiene >= 0)
		{
			this.hygiene = Math.min(100, progress.hygiene);
		}
		else if (progress.hygiene !== undefined)
		{
			console.warn('Saved Lagos life progress has an invalid "hygiene" value.');
		}
		if (typeof progress.generatorFuelSeconds === 'number' &&
			Number.isFinite(progress.generatorFuelSeconds) &&
			progress.generatorFuelSeconds >= 0)
		{
			this.generatorFuelSeconds = Math.min(
				180,
				Math.floor(progress.generatorFuelSeconds)
			);
		}
		else if (progress.generatorFuelSeconds !== undefined)
		{
			console.warn('Saved Lagos life progress has an invalid "generatorFuelSeconds" value.');
		}
		if (Array.isArray(progress.homeFurniture) &&
			progress.homeFurniture.every((item) => typeof item === 'string'))
		{
			this.homeFurniture = (progress.homeFurniture as string[]).slice();
		}
		if (Array.isArray(progress.completedRemoteTaskIds) &&
			progress.completedRemoteTaskIds.every((item) => typeof item === 'string'))
		{
			this.completedRemoteTaskIds = (progress.completedRemoteTaskIds as string[]).slice();
		}
		if (typeof progress.mobileDataMb === 'number' &&
			Number.isFinite(progress.mobileDataMb) && progress.mobileDataMb >= 0)
		{
			this.mobileDataMb = Math.min(5000, Math.floor(progress.mobileDataMb));
		}
		if (typeof progress.cvPrepared === 'boolean')
		{
			this.cvPrepared = progress.cvPrepared;
		}
		if (Array.isArray(progress.submittedCvJobIds) &&
			progress.submittedCvJobIds.every((item) =>
				typeof item === 'string' && this.getJob(item) !== undefined
			))
		{
			this.submittedCvJobIds = (progress.submittedCvJobIds as string[]).slice();
		}
		if (typeof progress.socialPrestige === 'number' &&
			Number.isFinite(progress.socialPrestige) && progress.socialPrestige >= 0)
		{
			this.socialPrestige = progress.socialPrestige;
		}
		if (typeof progress.streetCred === 'number' &&
			Number.isFinite(progress.streetCred) && progress.streetCred >= 0)
		{
			this.streetCred = Math.floor(progress.streetCred);
		}
		if (Array.isArray(progress.crossroadsChoices) &&
			progress.crossroadsChoices.every((item) => typeof item === 'string'))
		{
			this.crossroadsChoices = (progress.crossroadsChoices as string[]).slice();
		}
		if (Array.isArray(progress.unlockedSideMissions) &&
			progress.unlockedSideMissions.every((item) => typeof item === 'string'))
		{
			this.unlockedSideMissions = (progress.unlockedSideMissions as string[]).slice();
		}
		if (typeof progress.loyaltyPoints === 'number' &&
			Number.isFinite(progress.loyaltyPoints) && progress.loyaltyPoints >= 0)
		{
			this.loyaltyPoints = Math.floor(progress.loyaltyPoints);
		}
		if (Array.isArray(progress.loyaltyMilestoneIds) &&
			progress.loyaltyMilestoneIds.every((item) => typeof item === 'string'))
		{
			this.loyaltyMilestoneIds = (progress.loyaltyMilestoneIds as string[]).slice();
		}
		if (Array.isArray(progress.loyaltyMilestoneRecords))
		{
			this.loyaltyMilestoneRecords =
				(progress.loyaltyMilestoneRecords as LoyaltyMilestoneVerification[]).filter((record) =>
					typeof record === 'object' && record !== null &&
					typeof record.milestone_id === 'string' &&
					typeof record.points_earned === 'number' &&
					Number.isFinite(record.points_earned) && record.points_earned > 0 &&
					typeof record.verified_at === 'string'
				);
		}
		if (typeof progress.dailyCheckInStreak === 'number' &&
			Number.isFinite(progress.dailyCheckInStreak) && progress.dailyCheckInStreak >= 0)
		{
			this.dailyCheckInStreak = Math.floor(progress.dailyCheckInStreak);
		}
		if (typeof progress.lastCheckInDate === 'string')
		{
			this.lastCheckInDate = progress.lastCheckInDate;
		}
		if (typeof progress.lastBriefcaseDate === 'string')
		{
			this.lastBriefcaseDate = progress.lastBriefcaseDate;
		}
		if (Array.isArray(progress.pendingLoyaltyPayouts))
		{
			this.pendingLoyaltyPayouts = (progress.pendingLoyaltyPayouts as LoyaltyPayoutRequest[])
				.filter((request) =>
					typeof request === 'object' && request !== null &&
					typeof request.request_id === 'string' &&
					request.schema_version === 1 &&
					(request.tier === 'airtime_100' || request.tier === 'data_200' ||
						request.tier === 'cash_drop_500') &&
					typeof request.amount_ngn === 'number' &&
					typeof request.points_reserved === 'number' &&
					(request.method === 'mobile_network' || request.method === 'bank_transfer') &&
					typeof request.provider === 'string' &&
					typeof request.account_id === 'string' &&
					typeof request.requested_at === 'string' &&
					request.status === 'pending' &&
					Array.isArray(request.milestone_verification) &&
					request.milestone_verification.every((record) =>
						typeof record.milestone_id === 'string' &&
						typeof record.points_earned === 'number' &&
						typeof record.verified_at === 'string'
					)
				);
		}
		if (typeof progress.ownsFastCar === 'boolean')
		{
			this.ownsFastCar = progress.ownsFastCar;
		}
		if (typeof progress.pendingBillsNgn === 'number' &&
			Number.isFinite(progress.pendingBillsNgn) && progress.pendingBillsNgn >= 0)
		{
			this.pendingBillsNgn = progress.pendingBillsNgn;
		}
		if (typeof progress.outfitStyle === 'string')
		{
			this.outfitStyle = progress.outfitStyle;
		}
	}

	public getJob(jobId: string): CityJob
	{
		return this.manifest.jobs.filter((job) => job.id === jobId)[0];
	}

	private findCountry(countryId: string): CountryProfile
	{
		const country = this.manifest.countries.filter((entry) => entry.id === countryId)[0];
		if (country === undefined)
		{
			throw new Error('Unknown country id "' + countryId + '" in city-region manifest.');
		}
		return country;
	}

	private findRegion(country: CountryProfile, regionId: string): CityRegion
	{
		const region = country.regions.filter((entry) => entry.id === regionId)[0];
		if (region !== undefined)
		{
			return region;
		}
		const availableRegion = country.regions.filter((entry) => entry.available)[0];
		if (availableRegion === undefined)
		{
			throw new Error('Country "' + country.id + '" has no available home region.');
		}
		return availableRegion;
	}

	private findLifePath(lifePathId: string): LifePathProfile
	{
		const path = this.manifest.life_paths.filter((entry) => entry.id === lifePathId)[0];
		if (path === undefined)
		{
			throw new Error('Unknown life path id "' + lifePathId + '" in city-region manifest.');
		}
		return path;
	}

	private recalculateLifestyle(): void
	{
		if (this.wantedStars > 0)
		{
			this.lifestyle = 'Gangster/Wanted';
		}
		else if (this.netWorthNgn >= 100000)
		{
			this.lifestyle = 'Wealthy';
		}
		else if (this.completedShifts > 0 || this.activeJobId !== '')
		{
			this.lifestyle = 'Hardworking';
		}
		else
		{
			this.lifestyle = 'Peaceful';
		}
	}

	private getUtcDateKey(): string
	{
		return new Date().toISOString().slice(0, 10);
	}
}
