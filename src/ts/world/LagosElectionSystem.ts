import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { LagosDistrict } from '../lagos/RealLagosChunkBuilder';

export type LagosElectionOffice = 'LGA' | 'State Governor' | 'Presidential';

export interface LagosElectionCandidate
{
	id: string;
	name: string;
	party: string;
	office: LagosElectionOffice;
	support: number;
	campaignFundingNgn: number;
}

export interface LagosPollingUnit
{
	id: string;
	name: string;
	district: LagosDistrict;
	latitude: number;
	longitude: number;
}

export interface LagosElectionStanding extends LagosElectionCandidate
{
	supportPercent: number;
}

const pollingUnits: LagosPollingUnit[] = [
	{ id: 'maryland-hall-a', name: 'Maryland Community Pavilion · simulated', district: 'maryland', latitude: 6.5752, longitude: 3.3654 },
	{ id: 'maryland-hall-b', name: 'Anthony Village Civic Room · simulated', district: 'maryland', latitude: 6.5688, longitude: 3.3593 },
	{ id: 'oshodi-hall-a', name: 'Oshodi Neighbourhood Centre · simulated', district: 'oshodi', latitude: 6.5545, longitude: 3.3478 },
	{ id: 'oshodi-hall-b', name: 'Bolade Community Hall · simulated', district: 'oshodi', latitude: 6.5488, longitude: 3.3424 },
	{ id: 'surulere-hall-a', name: 'Surulere Civic Pavilion · simulated', district: 'surulere', latitude: 6.5004, longitude: 3.3543 },
	{ id: 'surulere-hall-b', name: 'Lawanson Community Room · simulated', district: 'surulere', latitude: 6.4922, longitude: 3.3632 },
	{ id: 'bridge-hall-a', name: 'Waterfront Transit Pavilion · simulated', district: 'third_mainland_bridge', latitude: 6.4872, longitude: 3.3971 },
	{ id: 'bridge-hall-b', name: 'Island Causeway Civic Room · simulated', district: 'third_mainland_bridge', latitude: 6.51, longitude: 3.389 }
];

const initialCandidates: LagosElectionCandidate[] = [
	{ id: 'lga-aina', name: 'Aina Balogun', party: 'Neighbourhood Forward', office: 'LGA', support: 1240, campaignFundingNgn: 0 },
	{ id: 'lga-kola', name: 'Kola Adebayo', party: 'People First Lagos', office: 'LGA', support: 980, campaignFundingNgn: 0 },
	{ id: 'state-kemi', name: 'Kemi Ojo', party: 'Forward Lagos', office: 'State Governor', support: 5800, campaignFundingNgn: 0 },
	{ id: 'state-tunde', name: 'Tunde Eze', party: 'New Dawn Coalition', office: 'State Governor', support: 5100, campaignFundingNgn: 0 },
	{ id: 'pres-dara', name: 'Dara Okafor', party: 'Civic Alliance', office: 'Presidential', support: 18200, campaignFundingNgn: 0 },
	{ id: 'pres-sola', name: 'Sola Adeyemi', party: 'Unity Tomorrow', office: 'Presidential', support: 16700, campaignFundingNgn: 0 }
];

export class LagosElectionSystem
{
	private life: GlobalLifeSystem;
	private notify: (message: string) => void;
	private candidates: LagosElectionCandidate[] = initialCandidates.map((candidate) =>
		Object.assign({}, candidate)
	);

	constructor(life: GlobalLifeSystem, notify: (message: string) => void)
	{
		this.life = life;
		this.notify = notify;
		this.restore();
	}

	public getPollingUnits(): LagosPollingUnit[]
	{
		return pollingUnits.slice();
	}

	public getStandings(office: LagosElectionOffice): LagosElectionStanding[]
	{
		const candidates = this.candidates.filter((candidate) => candidate.office === office);
		const totalSupport = candidates.reduce((total, candidate) => total + candidate.support, 0);
		return candidates.map((candidate) => Object.assign({}, candidate, {
			supportPercent: totalSupport === 0 ? 0 : candidate.support * 100 / totalSupport
		})).sort((first, second) => second.support - first.support);
	}

	public fundCampaign(candidateId: string, amountNgn: number): boolean
	{
		if (!Number.isFinite(amountNgn) || amountNgn < 5000 || amountNgn % 1000 !== 0)
		{
			return false;
		}
		const candidate = this.candidates.filter((entry) => entry.id === candidateId)[0];
		if (candidate === undefined || !this.life.spend(amountNgn))
		{
			return false;
		}
		candidate.campaignFundingNgn += amountNgn;
		candidate.support += Math.floor(amountNgn / 1000);
		this.save();
		return true;
	}

	private restore(): void
	{
		let serialized: string;
		try
		{
			serialized = window.localStorage.getItem('oneworld-lagos-elections-v1');
		}
		catch (error)
		{
			console.error('Unable to read Lagos election simulation progress.', error);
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
			console.error('Saved Lagos election simulation is not valid JSON.', error);
			return;
		}
		if (!Array.isArray(saved))
		{
			console.warn('Saved Lagos election simulation has an invalid root value.');
			return;
		}
		saved.forEach((value: unknown) =>
		{
			if (typeof value !== 'object' || value === null)
			{
				return;
			}
			const entry = value as { [key: string]: unknown };
			const candidate = this.candidates.filter((item) => item.id === entry.id)[0];
			if (candidate !== undefined && typeof entry.support === 'number' &&
				Number.isFinite(entry.support) && entry.support >= candidate.support &&
				typeof entry.campaignFundingNgn === 'number' &&
				Number.isFinite(entry.campaignFundingNgn) && entry.campaignFundingNgn >= 0)
			{
				candidate.support = entry.support;
				candidate.campaignFundingNgn = entry.campaignFundingNgn;
			}
		});
	}

	private save(): void
	{
		try
		{
			window.localStorage.setItem(
				'oneworld-lagos-elections-v1',
				JSON.stringify(this.candidates)
			);
		}
		catch (error)
		{
			console.error('Unable to save Lagos election simulation progress.', error);
			this.notify('Campaign funding was applied this session but could not be saved on this device.');
		}
	}
}
