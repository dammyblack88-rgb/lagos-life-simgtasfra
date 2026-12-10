import {
	BUILDER_SAVE_KEY,
	BuilderProgressManager,
	BuilderStorage,
	parseBuilderProgressSave
} from './BuilderProgressManager';

function assertEqual(actual: unknown, expected: unknown, label: string): void
{
	if (JSON.stringify(actual) !== JSON.stringify(expected))
	{
		throw new Error(label + ': expected ' + JSON.stringify(expected) +
			', received ' + JSON.stringify(actual) + '.');
	}
}

class MemoryStorage implements BuilderStorage
{
	public values: { [key: string]: string } = {};

	public getItem(key: string): string | null
	{
		return this.values[key] === undefined ? null : this.values[key];
	}

	public setItem(key: string, value: string): void
	{
		this.values[key] = value;
	}
}

class QuotaStorage extends MemoryStorage
{
	public setItem(key: string, value: string): void
	{
		const error = new Error('Storage quota exceeded.');
		error.name = 'QuotaExceededError';
		throw error;
	}
}

const storage = new MemoryStorage();
storage.values['lagos-life-progress'] = '{"walletNgn":5000}';
storage.values['lagos-open-world-story-v1'] = '{"missionId":"old-story"}';
storage.values['oneworld-construction-v1'] = '{"version":1,"plots":{}}';

const manager = new BuilderProgressManager(storage);
assertEqual(manager.getProfile().displayName, 'Local Builder', 'default builder profile');
assertEqual(manager.getProfile().virtualPoints, 0, 'separate virtual balance starts at zero');
assertEqual(
	manager.acceptProject('unknown-project'),
	'invalid_project',
	'unknown project rejection'
);
assertEqual(
	manager.acceptProject('community-walls'),
	'project_locked',
	'project prerequisite enforcement'
);
assertEqual(
	manager.acceptProject('community-foundation'),
	'accepted',
	'valid project acceptance'
);
assertEqual(
	manager.acceptProject('community-roof'),
	'project_in_progress',
	'only one active project at a time'
);

const invalidEvidence = {
	plotId: 'maryland_plot_1',
	owned: true,
	stage: 1,
	structuralParts: []
};
assertEqual(
	manager.recordConstructionProgress(invalidEvidence),
	false,
	'construction without required structure is rejected'
);
assertEqual(
	manager.recordConstructionProgress({
		plotId: 'maryland_plot_1',
		owned: false,
		stage: 1,
		structuralParts: ['foundation']
	}),
	false,
	'unowned plot is rejected'
);

const foundationEvidence = {
	plotId: 'maryland_plot_1',
	owned: true,
	stage: 1,
	structuralParts: ['foundation']
};
assertEqual(
	manager.recordConstructionProgress(foundationEvidence),
	true,
	'valid construction evidence completes project'
);
assertEqual(
	manager.recordConstructionProgress(foundationEvidence),
	false,
	'duplicate construction event earns no second reward'
);
assertEqual(
	manager.getProfile().xp,
	40,
	'duplicate construction event does not award XP twice'
);
assertEqual(
	manager.acceptProject('community-foundation'),
	'already_completed',
	'completed project cannot be claimed again'
);
assertEqual(
	manager.acceptProject('community-walls'),
	'accepted',
	'next approved project unlocks'
);

assertEqual(manager.completeCodingChallenge('not-a-challenge'), false, 'unknown challenge rejection');
assertEqual(manager.completeCodingChallenge('welcome-button'), true, 'known challenge completion');
assertEqual(manager.completeCodingChallenge('welcome-button'), false, 'duplicate challenge reward rejection');
assertEqual(
	manager.recordCreatorStudioContribution('approved-shop-1'),
	true,
	'eligible Creator Studio contribution awards XP'
);
assertEqual(
	manager.recordCreatorStudioContribution('approved-shop-1'),
	false,
	'Creator Studio contribution reward is protected against duplicates'
);
assertEqual(manager.getProfile().xp, 95, 'Creator Studio award adds XP once');

assertEqual(manager.setProfileName('   '), false, 'blank builder name rejection');
assertEqual(manager.setProfileName('Local Builder Two'), true, 'builder name persistence');
assertEqual(manager.submitIdea('', 'No title'), false, 'untitled idea rejection');
assertEqual(manager.submitIdea('Safer street', 'Add marked crossings.'), true, 'local idea submission');
assertEqual(
	manager.savePortfolioProject('First page', 'A local sample.', {
		html: '<h1>Hello</h1>',
		css: 'h1 { color: green; }',
		javascript: ''
	}),
	true,
	'portfolio project save'
);
assertEqual(
	manager.savePlaygroundDraft({ html: 'a'.repeat(12001), css: '', javascript: '' }),
	'invalid_draft',
	'oversized editor draft rejected'
);
assertEqual(manager.hasSavedPlaygroundDraft(), false, 'default workspace is not an existing saved draft');
const savedDraft = { html: '<h1>Saved</h1>', css: 'h1 { color: green; }', javascript: '' };
assertEqual(manager.savePlaygroundDraft(savedDraft), 'saved', 'first manual draft save');
assertEqual(manager.hasSavedPlaygroundDraft(), true, 'manual draft save is tracked');
assertEqual(
	manager.savePlaygroundDraft({ html: '<h1>New</h1>', css: '', javascript: '' }),
	'overwrite_confirmation_required',
	'existing draft cannot be silently overwritten'
);
assertEqual(manager.getPlaygroundDraft(), savedDraft, 'declined overwrite leaves saved draft intact');
assertEqual(
	manager.savePlaygroundDraft({ html: '<h1>New</h1>', css: '', javascript: '' }, true),
	'saved',
	'explicitly confirmed overwrite'
);
assertEqual(
	manager.getPlaygroundDraft(),
	{ html: '<h1>New</h1>', css: '', javascript: '' },
	'confirmed overwrite becomes the saved draft'
);
assertEqual(
	manager.savePlaygroundDraft(manager.getPlaygroundDraft()),
	'unchanged',
	'saving an identical draft does not ask for overwrite'
);

const unavailableManager = new BuilderProgressManager();
assertEqual(
	unavailableManager.savePlaygroundDraft(savedDraft),
	'storage_unavailable',
	'unavailable browser storage is reported'
);
const fullManager = new BuilderProgressManager(new QuotaStorage());
const originalConsoleError = console.error;
let fullStorageResult = '';
console.error = () => undefined;
try
{
	fullStorageResult = fullManager.savePlaygroundDraft(savedDraft);
}
finally
{
	console.error = originalConsoleError;
}
assertEqual(fullStorageResult, 'storage_full', 'full browser storage is reported');

const sharedStorage = new MemoryStorage();
const firstTabManager = new BuilderProgressManager(sharedStorage);
const secondTabManager = new BuilderProgressManager(sharedStorage);
assertEqual(firstTabManager.setProfileName('Saved from another tab'), true, 'other tab writes profile');
assertEqual(firstTabManager.savePlaygroundDraft(savedDraft), 'saved', 'other tab saves initial draft');
assertEqual(
	secondTabManager.savePlaygroundDraft({ html: '<h1>Another</h1>', css: '', javascript: '' }),
	'overwrite_confirmation_required',
	'stale tab detects a newer saved draft before writing'
);
assertEqual(
	secondTabManager.savePlaygroundDraft(
		{ html: '<h1>Another</h1>', css: '', javascript: '' },
		true
	),
	'saved',
	'stale tab overwrites only after explicit confirmation'
);
const sharedReload = new BuilderProgressManager(sharedStorage);
assertEqual(
	sharedReload.getProfile().displayName,
	'Saved from another tab',
	'confirmed draft overwrite preserves newer builder profile data'
);

const reloaded = new BuilderProgressManager(storage);
assertEqual(reloaded.getProfile().displayName, 'Local Builder Two', 'profile survives reload');
assertEqual(reloaded.getProfile().xp, 95, 'project, challenge and creator XP survive reload');
assertEqual(
	reloaded.recordCreatorStudioContribution('approved-shop-1'),
	false,
	'creator reward duplicate protection survives reload'
);
assertEqual(reloaded.getProfile().virtualPoints, 30, 'virtual points persist separately');
assertEqual(reloaded.getProfile().completedProjectCount, 1, 'completed projects survive reload');
assertEqual(reloaded.getContributionHistory().length, 3, 'history survives reload');
assertEqual(reloaded.getIdeas().length, 1, 'ideas survive reload');
assertEqual(reloaded.getPortfolio().length, 1, 'portfolio survives reload');
assertEqual(reloaded.getProfile().verification, 'device-local-unverified', 'local status is explicit');
assertEqual(
	reloaded.getPlaygroundDraft(),
	{ html: '<h1>New</h1>', css: '', javascript: '' },
	'saved draft survives reload'
);
assertEqual(reloaded.hasSavedPlaygroundDraft(), true, 'saved draft state survives reload');
assertEqual(
	reloaded.getContributionHistory().map((entry) => entry.kind),
	['construction_project', 'coding_challenge', 'creator_business'],
	'construction, coding and Creator Studio contributions retain distinct categories'
);
assertEqual(
	[
		storage.values['lagos-life-progress'],
		storage.values['lagos-open-world-story-v1'],
		storage.values['oneworld-construction-v1']
	],
	['{"walletNgn":5000}', '{"missionId":"old-story"}', '{"version":1,"plots":{}}'],
	'existing game saves are left untouched'
);
assertEqual(
	parseBuilderProgressSave(JSON.stringify({ version: 1, profileName: 'Older Builder', xp: 10 })),
	{
		version: 1,
		profileName: 'Older Builder',
		xp: 10,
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
			html: '<main class="project-card"><h1>ONE WORLD</h1><p>Build a stronger neighbourhood together.</p><button class="builder-button">Build together</button><button id="counter">Count: 0</button></main>',
			css: 'body { font-family: Arial, sans-serif; padding: 16px; } .project-card { background: #e8f4ec; border-radius: 12px; padding: 18px; } .builder-button { background: #20734a; color: white; padding: 8px; }',
			javascript: 'const counter = document.querySelector("#counter"); counter.addEventListener("click", () => { const count = Number(counter.dataset.count || 0) + 1; counter.dataset.count = String(count); counter.textContent = "Count: " + count; });'
		}
	},
	'older partial v1 builder save is migrated with defaults'
);
assertEqual(
	parseBuilderProgressSave(JSON.stringify({ version: 99, profileName: 'Unknown' })),
	undefined,
	'unknown future save version rejected'
);
const legacyDraftSave = parseBuilderProgressSave(JSON.stringify({
	version: 1,
	draft: { html: '<h1>Older saved work</h1>', css: '', javascript: '' }
}));
assertEqual(
	legacyDraftSave === undefined ? undefined : legacyDraftSave.draftSaved,
	true,
	'previously persisted draft is treated as existing and requires overwrite confirmation'
);
assertEqual(
	storage.getItem(BUILDER_SAVE_KEY) !== null,
	true,
	'builder data is stored in its own save key'
);
