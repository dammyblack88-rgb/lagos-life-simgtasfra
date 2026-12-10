import { ConstructionPartId } from './ConstructionSave';

export interface BuilderStorage
{
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export interface ConstructionProgressEvidence
{
	plotId: string;
	owned: boolean;
	stage: number;
	structuralParts: string[];
}

export interface BuilderProjectDefinition
{
	id: string;
	title: string;
	description: string;
	requiredStage: number;
	requiredParts: ConstructionPartId[];
	prerequisiteId?: string;
	xpReward: number;
	pointsReward: number;
	achievementId: string;
}

export type BuilderProjectStatus = 'available' | 'locked' | 'in_progress' | 'completed';

export interface BuilderProjectCard extends BuilderProjectDefinition
{
	status: BuilderProjectStatus;
}

export interface BuilderContribution
{
	id: string;
	kind: 'construction_project' | 'coding_challenge' | 'creator_business';
	referenceId: string;
	description: string;
	xpAwarded: number;
	pointsAwarded: number;
	occurredAt: string;
	verification: 'device-local-unverified';
}

export interface BuilderIdea
{
	id: string;
	title: string;
	description: string;
	createdAt: string;
	status: 'saved-on-device-only';
}

export interface BuilderPortfolioProject
{
	id: string;
	title: string;
	description: string;
	html: string;
	css: string;
	javascript: string;
	createdAt: string;
	status: 'saved-on-device-only';
}

export interface PlaygroundDraft
{
	html: string;
	css: string;
	javascript: string;
}

export interface BuilderProgressSave
{
	version: 1;
	profileName: string;
	xp: number;
	virtualPoints: number;
	activeProjectId: string | null;
	completedProjectIds: string[];
	completedCreatorContributionIds: string[];
	achievements: string[];
	completedChallengeIds: string[];
	history: BuilderContribution[];
	ideas: BuilderIdea[];
	portfolio: BuilderPortfolioProject[];
	draft: PlaygroundDraft;
	draftSaved: boolean;
}

export type PlaygroundDraftSaveResult =
	'saved' |
	'unchanged' |
	'overwrite_confirmation_required' |
	'storage_unavailable' |
	'storage_full' |
	'storage_error' |
	'invalid_draft';

export const DEFAULT_PLAYGROUND_DRAFT: PlaygroundDraft = {
	html: '<main class="project-card"><h1>ONE WORLD</h1>' +
		'<p>Build a stronger neighbourhood together.</p>' +
		'<button class="builder-button">Build together</button>' +
		'<button id="counter">Count: 0</button></main>',
	css: 'body { font-family: Arial, sans-serif; padding: 16px; } ' +
		'.project-card { background: #e8f4ec; border-radius: 12px; padding: 18px; } ' +
		'.builder-button { background: #20734a; color: white; padding: 8px; }',
	javascript: 'const counter = document.querySelector("#counter"); ' +
		'counter.addEventListener("click", () => { ' +
		'const count = Number(counter.dataset.count || 0) + 1; ' +
		'counter.dataset.count = String(count); counter.textContent = "Count: " + count; });'
};

export interface BuilderProfile
{
	displayName: string;
	level: number;
	xp: number;
	virtualPoints: number;
	activeProjectId: string | null;
	completedProjectCount: number;
	achievements: string[];
	verification: 'device-local-unverified';
}

export type ProjectAcceptanceResult =
	'accepted' |
	'completed' |
	'invalid_project' |
	'already_completed' |
	'project_locked' |
	'project_in_progress' |
	'save_failed';

export const BUILDER_SAVE_KEY = 'oneworld-builder-progress-v1';
export const BUILDER_CHALLENGE_IDS = [
	'welcome-button',
	'project-card',
	'interactive-card'
];

export const BUILDER_PROJECTS: BuilderProjectDefinition[] = [
	{
		id: 'community-foundation',
		title: 'Lay a Safe Foundation',
		description: 'Build a foundation on a plot you own using the existing construction system.',
		requiredStage: 1,
		requiredParts: ['foundation'],
		xpReward: 40,
		pointsReward: 20,
		achievementId: 'foundation-builder'
	},
	{
		id: 'community-walls',
		title: 'Raise the Walls and Windows',
		description: 'Complete the wall and window stage on an owned plot.',
		requiredStage: 2,
		requiredParts: ['wall_left', 'wall_right', 'window_left', 'window_right'],
		prerequisiteId: 'community-foundation',
		xpReward: 60,
		pointsReward: 30,
		achievementId: 'neighbourhood-builder'
	},
	{
		id: 'community-roof',
		title: 'Make the Home Weather-Ready',
		description: 'Finish the roof stage on an owned plot.',
		requiredStage: 3,
		requiredParts: ['roof'],
		prerequisiteId: 'community-walls',
		xpReward: 80,
		pointsReward: 40,
		achievementId: 'roof-raiser'
	}
];

const challengeRewards: { [id: string]: { xp: number; points: number; achievement: string } } = {
	'welcome-button': { xp: 20, points: 10, achievement: 'first-code-challenge' },
	'project-card': { xp: 25, points: 12, achievement: 'first-code-challenge' },
	'interactive-card': { xp: 30, points: 15, achievement: 'creative-coder' }
};

const maximumNameLength = 32;
const maximumTextLength = 12000;
const maximumHistoryLength = 50;
const maximumIdeaCount = 20;
const maximumPortfolioCount = 10;
const maximumRewardBalance = 1000000000;

function createDefaultSave(): BuilderProgressSave
{
	return {
		version: 1,
		profileName: 'Local Builder',
		xp: 0,
		virtualPoints: 0,
		activeProjectId: null,
		completedProjectIds: [],
		completedCreatorContributionIds: [],
		achievements: [],
		completedChallengeIds: [],
		history: [],
		ideas: [],
		portfolio: [],
		draftSaved: false,
		draft: {
			html: DEFAULT_PLAYGROUND_DRAFT.html,
			css: DEFAULT_PLAYGROUND_DRAFT.css,
			javascript: DEFAULT_PLAYGROUND_DRAFT.javascript
		}
	};
}

function isKnownProjectId(value: unknown): value is string
{
	return typeof value === 'string' &&
		BUILDER_PROJECTS.some((project) => project.id === value);
}

function isKnownChallengeId(value: unknown): value is string
{
	return typeof value === 'string' &&
		Object.prototype.hasOwnProperty.call(challengeRewards, value);
}

function isSafeCount(value: unknown): value is number
{
	return typeof value === 'number' && Number.isFinite(value) &&
		Number.isInteger(value) && value >= 0 && value <= maximumRewardBalance;
}

function isRecord(value: unknown): value is { [key: string]: unknown }
{
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseBuilderProgressSave(serialized: string | null): BuilderProgressSave | undefined
{
	if (serialized === null)
	{
		return createDefaultSave();
	}

	let parsed: unknown;
	try
	{
		parsed = JSON.parse(serialized);
	}
	catch (error)
	{
		return undefined;
	}
	if (!isRecord(parsed) || parsed.version !== 1)
	{
		return undefined;
	}

	const result = createDefaultSave();
	if (typeof parsed.profileName === 'string' && parsed.profileName.trim().length > 0)
	{
		result.profileName = parsed.profileName.trim().slice(0, maximumNameLength);
	}
	if (isSafeCount(parsed.xp))
	{
		result.xp = parsed.xp;
	}
	if (isSafeCount(parsed.virtualPoints))
	{
		result.virtualPoints = parsed.virtualPoints;
	}

	if (parsed.activeProjectId === null || isKnownProjectId(parsed.activeProjectId))
	{
		result.activeProjectId = parsed.activeProjectId;
	}
	if (Array.isArray(parsed.completedProjectIds))
	{
		result.completedProjectIds = Array.from(new Set(
			parsed.completedProjectIds.filter(isKnownProjectId)
		));
	}
	if (Array.isArray(parsed.completedCreatorContributionIds))
	{
		result.completedCreatorContributionIds = Array.from(new Set(
			parsed.completedCreatorContributionIds.filter((item) =>
				typeof item === 'string' && item.length > 0 && item.length <= 160
			)
		));
	}
	if (result.activeProjectId !== null &&
		result.completedProjectIds.indexOf(result.activeProjectId) !== -1)
	{
		result.activeProjectId = null;
	}
	if (Array.isArray(parsed.achievements))
	{
		result.achievements = Array.from(new Set(
			parsed.achievements.filter((item) =>
				typeof item === 'string' && item.length <= 64
			)
		));
	}
	if (Array.isArray(parsed.completedChallengeIds))
	{
		result.completedChallengeIds = Array.from(new Set(
			parsed.completedChallengeIds.filter(isKnownChallengeId)
		));
	}
	if (Array.isArray(parsed.history))
	{
		result.history = parsed.history
			.filter((item) => isRecord(item) &&
				typeof item.id === 'string' &&
				(item.kind === 'construction_project' ||
					item.kind === 'coding_challenge' || item.kind === 'creator_business') &&
				typeof item.referenceId === 'string' &&
				typeof item.description === 'string' &&
				isSafeCount(item.xpAwarded) &&
				isSafeCount(item.pointsAwarded) &&
				typeof item.occurredAt === 'string' &&
				item.verification === 'device-local-unverified')
			.slice(-maximumHistoryLength) as BuilderContribution[];
	}
	if (Array.isArray(parsed.ideas))
	{
		result.ideas = parsed.ideas
			.filter((item) => isRecord(item) &&
				typeof item.id === 'string' &&
				typeof item.title === 'string' &&
				item.title.length > 0 && item.title.length <= maximumNameLength &&
				typeof item.description === 'string' &&
				item.description.length <= maximumTextLength &&
				typeof item.createdAt === 'string' &&
				item.status === 'saved-on-device-only')
			.slice(-maximumIdeaCount) as BuilderIdea[];
	}
	if (Array.isArray(parsed.portfolio))
	{
		result.portfolio = parsed.portfolio
			.filter((item) => isRecord(item) &&
				typeof item.id === 'string' &&
				typeof item.title === 'string' &&
				item.title.length > 0 && item.title.length <= maximumNameLength &&
				typeof item.description === 'string' &&
				item.description.length <= 1000 &&
				typeof item.html === 'string' && item.html.length <= maximumTextLength &&
				typeof item.css === 'string' && item.css.length <= maximumTextLength &&
				typeof item.javascript === 'string' &&
				item.javascript.length <= maximumTextLength &&
				typeof item.createdAt === 'string' &&
				item.status === 'saved-on-device-only')
			.slice(-maximumPortfolioCount) as BuilderPortfolioProject[];
	}
	if (isRecord(parsed.draft))
	{
		result.draft = {
			html: typeof parsed.draft.html === 'string' ?
				parsed.draft.html.slice(0, maximumTextLength) : '',
			css: typeof parsed.draft.css === 'string' ?
				parsed.draft.css.slice(0, maximumTextLength) : '',
			javascript: typeof parsed.draft.javascript === 'string' ?
				parsed.draft.javascript.slice(0, maximumTextLength) : ''
		};
		result.draftSaved = typeof parsed.draftSaved === 'boolean' ?
			parsed.draftSaved : true;
	}
	else if (typeof parsed.draftSaved === 'boolean')
	{
		result.draftSaved = parsed.draftSaved;
	}
	return result;
}

export class BuilderProgressManager
{
	private storage?: BuilderStorage;
	private save: BuilderProgressSave;

	constructor(storage?: BuilderStorage)
	{
		this.storage = storage || this.getBrowserStorage();
		this.save = this.load();
	}

	public getProfile(): BuilderProfile
	{
		return {
			displayName: this.save.profileName,
			level: Math.floor(this.save.xp / 100) + 1,
			xp: this.save.xp,
			virtualPoints: this.save.virtualPoints,
			activeProjectId: this.save.activeProjectId,
			completedProjectCount: this.save.completedProjectIds.length,
			achievements: this.save.achievements.slice(),
			verification: 'device-local-unverified'
		};
	}

	public setProfileName(name: string): boolean
	{
		const normalized = name.trim();
		if (normalized.length === 0 || normalized.length > maximumNameLength)
		{
			return false;
		}
		const next = this.copySave();
		next.profileName = normalized;
		return this.persist(next);
	}

	public getProjectBoard(): BuilderProjectCard[]
	{
		return BUILDER_PROJECTS.map((project) =>
		{
			const completed = this.save.completedProjectIds.indexOf(project.id) !== -1;
			const locked = project.prerequisiteId !== undefined &&
				this.save.completedProjectIds.indexOf(project.prerequisiteId) === -1;
			const status: BuilderProjectStatus = completed ? 'completed' :
				this.save.activeProjectId === project.id ? 'in_progress' :
					locked ? 'locked' : 'available';
			return Object.assign({}, project, {
				requiredParts: project.requiredParts.slice(),
				status
			});
		});
	}

	public acceptProject(
		projectId: string,
		existingPlots: ConstructionProgressEvidence[] = []
	): ProjectAcceptanceResult
	{
		const project = BUILDER_PROJECTS.filter((item) => item.id === projectId)[0];
		if (project === undefined)
		{
			return 'invalid_project';
		}
		if (this.save.completedProjectIds.indexOf(projectId) !== -1)
		{
			return 'already_completed';
		}
		if (this.save.activeProjectId !== null)
		{
			return 'project_in_progress';
		}
		if (project.prerequisiteId !== undefined &&
			this.save.completedProjectIds.indexOf(project.prerequisiteId) === -1)
		{
			return 'project_locked';
		}

		const next = this.copySave();
		next.activeProjectId = projectId;
		if (!this.persist(next))
		{
			return 'save_failed';
		}
		for (const plot of existingPlots)
		{
			if (this.recordConstructionProgress(plot))
			{
				return 'completed';
			}
		}
		return 'accepted';
	}

	public recordConstructionProgress(evidence: ConstructionProgressEvidence): boolean
	{
		const project = BUILDER_PROJECTS.filter((item) =>
			item.id === this.save.activeProjectId
		)[0];
		if (project === undefined || !this.isValidConstructionEvidence(evidence) ||
			evidence.stage < project.requiredStage ||
			!project.requiredParts.every((part) => evidence.structuralParts.indexOf(part) !== -1))
		{
			return false;
		}

		const next = this.copySave();
		next.activeProjectId = null;
		next.completedProjectIds.push(project.id);
		next.xp = Math.min(maximumRewardBalance, next.xp + project.xpReward);
		next.virtualPoints = Math.min(
			maximumRewardBalance,
			next.virtualPoints + project.pointsReward
		);
		this.addAchievement(next, project.achievementId);
		this.addContribution(next, {
			kind: 'construction_project',
			referenceId: project.id,
			description: project.title + ' · ' + evidence.plotId,
			xpAwarded: project.xpReward,
			pointsAwarded: project.pointsReward
		});
		return this.persist(next);
	}

	public completeCodingChallenge(challengeId: string): boolean
	{
		const reward = challengeRewards[challengeId];
		if (reward === undefined || this.save.completedChallengeIds.indexOf(challengeId) !== -1)
		{
			return false;
		}
		const next = this.copySave();
		next.completedChallengeIds.push(challengeId);
		next.xp = Math.min(maximumRewardBalance, next.xp + reward.xp);
		next.virtualPoints = Math.min(maximumRewardBalance, next.virtualPoints + reward.points);
		this.addAchievement(next, reward.achievement);
		this.addContribution(next, {
			kind: 'coding_challenge',
			referenceId: challengeId,
			description: 'Completed coding challenge: ' + challengeId,
			xpAwarded: reward.xp,
			pointsAwarded: reward.points
		});
		return this.persist(next);
	}

	public recordCreatorStudioContribution(siteId: string): boolean
	{
		if (typeof siteId !== 'string' || siteId.trim().length === 0 ||
			siteId.length > 160 ||
			this.save.completedCreatorContributionIds.indexOf(siteId) !== -1)
		{
			return false;
		}
		const next = this.copySave();
		next.completedCreatorContributionIds.push(siteId);
		next.xp = Math.min(maximumRewardBalance, next.xp + 35);
		this.addAchievement(next, 'creator-business-publisher');
		this.addContribution(next, {
			kind: 'creator_business',
			referenceId: siteId,
			description: 'Published an approved local shop signboard: ' + siteId,
			xpAwarded: 35,
			pointsAwarded: 0
		});
		return this.persist(next);
	}

	public hasCreatorStudioContribution(siteId: string): boolean
	{
		return this.save.completedCreatorContributionIds.indexOf(siteId) !== -1;
	}

	public savePlaygroundDraft(
		draft: PlaygroundDraft,
		allowOverwrite: boolean = false
	): PlaygroundDraftSaveResult
	{
		if (!this.isValidDraft(draft))
		{
			return 'invalid_draft';
		}
		if (this.storage === undefined)
		{
			return 'storage_unavailable';
		}
		let latestSave: BuilderProgressSave;
		try
		{
			latestSave = parseBuilderProgressSave(
				this.storage.getItem(BUILDER_SAVE_KEY)
			);
			if (latestSave === undefined)
			{
				return 'storage_error';
			}
		}
		catch (error)
		{
			console.error('Unable to check the saved programming draft.', error);
			return this.isStorageUnavailableError(error) ?
				'storage_unavailable' : 'storage_error';
		}
		if (latestSave.draftSaved)
		{
			if (this.areDraftsEqual(draft, latestSave.draft))
			{
				this.save = latestSave;
				return 'unchanged';
			}
			if (!allowOverwrite)
			{
				return 'overwrite_confirmation_required';
			}
		}
		const next = this.copySave(latestSave);
		next.draft = {
			html: draft.html,
			css: draft.css,
			javascript: draft.javascript
		};
		next.draftSaved = true;
		try
		{
			this.storage.setItem(BUILDER_SAVE_KEY, JSON.stringify(next));
		}
		catch (error)
		{
			console.error('Unable to save programming draft to browser storage.', error);
			return this.isStorageQuotaError(error) ? 'storage_full' :
				this.isStorageUnavailableError(error) ? 'storage_unavailable' :
					'storage_error';
		}
		this.save = next;
		return 'saved';
	}

	public getPlaygroundDraft(): PlaygroundDraft
	{
		return {
			html: this.save.draft.html,
			css: this.save.draft.css,
			javascript: this.save.draft.javascript
		};
	}

	public hasSavedPlaygroundDraft(): boolean
	{
		return this.save.draftSaved;
	}

	public submitIdea(title: string, description: string): boolean
	{
		const normalizedTitle = title.trim();
		const normalizedDescription = description.trim();
		if (normalizedTitle.length === 0 || normalizedTitle.length > maximumNameLength ||
			normalizedDescription.length === 0 ||
			normalizedDescription.length > maximumTextLength ||
			this.save.ideas.length >= maximumIdeaCount)
		{
			return false;
		}
		const next = this.copySave();
		next.ideas.push({
			id: this.createEntryId('idea', next.ideas.length),
			title: normalizedTitle,
			description: normalizedDescription,
			createdAt: new Date().toISOString(),
			status: 'saved-on-device-only'
		});
		return this.persist(next);
	}

	public savePortfolioProject(
		title: string,
		description: string,
		draft: PlaygroundDraft
	): boolean
	{
		const normalizedTitle = title.trim();
		const normalizedDescription = description.trim();
		if (normalizedTitle.length === 0 || normalizedTitle.length > maximumNameLength ||
			normalizedDescription.length > 1000 || this.save.portfolio.length >= maximumPortfolioCount ||
			!this.isValidDraft(draft))
		{
			return false;
		}
		const next = this.copySave();
		next.portfolio.push({
			id: this.createEntryId('portfolio', next.portfolio.length),
			title: normalizedTitle,
			description: normalizedDescription,
			html: draft.html,
			css: draft.css,
			javascript: draft.javascript,
			createdAt: new Date().toISOString(),
			status: 'saved-on-device-only'
		});
		return this.persist(next);
	}

	public getContributionHistory(): BuilderContribution[]
	{
		return this.save.history.map((item) => Object.assign({}, item));
	}

	public getIdeas(): BuilderIdea[]
	{
		return this.save.ideas.map((item) => Object.assign({}, item));
	}

	public getPortfolio(): BuilderPortfolioProject[]
	{
		return this.save.portfolio.map((item) => Object.assign({}, item));
	}

	private isValidConstructionEvidence(evidence: ConstructionProgressEvidence): boolean
	{
		return typeof evidence === 'object' && evidence !== null &&
			typeof evidence.plotId === 'string' && evidence.plotId.length > 0 &&
			evidence.plotId.length <= 100 && evidence.owned === true &&
			Number.isInteger(evidence.stage) && evidence.stage >= 0 && evidence.stage <= 4 &&
			Array.isArray(evidence.structuralParts) &&
			evidence.structuralParts.every((part) => typeof part === 'string');
	}

	private isValidDraft(draft: PlaygroundDraft): boolean
	{
		return typeof draft === 'object' && draft !== null &&
			typeof draft.html === 'string' && draft.html.length <= maximumTextLength &&
			typeof draft.css === 'string' && draft.css.length <= maximumTextLength &&
			typeof draft.javascript === 'string' &&
			draft.javascript.length <= maximumTextLength;
	}

	private addAchievement(save: BuilderProgressSave, achievementId: string): void
	{
		if (save.achievements.indexOf(achievementId) === -1)
		{
			save.achievements.push(achievementId);
		}
	}

	private addContribution(
		save: BuilderProgressSave,
		contribution: Omit<BuilderContribution, 'id' | 'occurredAt' | 'verification'>
	): void
	{
		save.history.push({
			id: this.createEntryId(contribution.kind, save.history.length),
			kind: contribution.kind,
			referenceId: contribution.referenceId,
			description: contribution.description.slice(0, 180),
			xpAwarded: contribution.xpAwarded,
			pointsAwarded: contribution.pointsAwarded,
			occurredAt: new Date().toISOString(),
			verification: 'device-local-unverified'
		});
		save.history = save.history.slice(-maximumHistoryLength);
	}

	private createEntryId(kind: string, index: number): string
	{
		return kind + '-' + Date.now().toString(36) + '-' + index.toString(36);
	}

	private copySave(source: BuilderProgressSave = this.save): BuilderProgressSave
	{
		return {
			version: 1,
			profileName: source.profileName,
			xp: source.xp,
			virtualPoints: source.virtualPoints,
			activeProjectId: source.activeProjectId,
			completedProjectIds: source.completedProjectIds.slice(),
			completedCreatorContributionIds:
				source.completedCreatorContributionIds.slice(),
			achievements: source.achievements.slice(),
			completedChallengeIds: source.completedChallengeIds.slice(),
			history: source.history.map((item) => Object.assign({}, item)),
			ideas: source.ideas.map((item) => Object.assign({}, item)),
			portfolio: source.portfolio.map((item) => Object.assign({}, item)),
			draftSaved: source.draftSaved,
			draft: {
				html: source.draft.html,
				css: source.draft.css,
				javascript: source.draft.javascript
			}
		};
	}

	private areDraftsEqual(first: PlaygroundDraft, second: PlaygroundDraft): boolean
	{
		return first.html === second.html &&
			first.css === second.css &&
			first.javascript === second.javascript;
	}

	private isStorageQuotaError(error: unknown): boolean
	{
		if (typeof error !== 'object' || error === null)
		{
			return false;
		}
		const candidate = error as { name?: string; code?: number };
		return candidate.name === 'QuotaExceededError' ||
			candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
			candidate.code === 22 ||
			candidate.code === 1014;
	}

	private isStorageUnavailableError(error: unknown): boolean
	{
		return typeof error === 'object' && error !== null &&
			(error as { name?: string }).name === 'SecurityError';
	}

	private load(): BuilderProgressSave
	{
		if (this.storage === undefined)
		{
			return createDefaultSave();
		}
		try
		{
			const parsed = parseBuilderProgressSave(this.storage.getItem(BUILDER_SAVE_KEY));
			if (parsed !== undefined)
			{
				return parsed;
			}
			console.warn('Saved builder progress is invalid; using a new local profile.');
		}
		catch (error)
		{
			console.error('Unable to read builder progress from local storage.', error);
		}
		return createDefaultSave();
	}

	private persist(next: BuilderProgressSave): boolean
	{
		if (this.storage === undefined)
		{
			console.error('Builder progress cannot be saved because local storage is unavailable.');
			return false;
		}
		try
		{
			this.storage.setItem(BUILDER_SAVE_KEY, JSON.stringify(next));
		}
		catch (error)
		{
			console.error('Unable to save builder progress to local storage.', error);
			return false;
		}
		this.save = next;
		return true;
	}

	private getBrowserStorage(): BuilderStorage | undefined
	{
		try
		{
			return typeof window === 'undefined' ? undefined : window.localStorage;
		}
		catch (error)
		{
			console.error('Browser local storage is unavailable for builder progress.', error);
			return undefined;
		}
	}
}
