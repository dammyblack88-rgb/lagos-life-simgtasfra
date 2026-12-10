import { CreatorStudioSite } from './CreatorStudioTypes';
import {
	CREATOR_STUDIO_SAVE_KEY,
	CreatorBusinessDraft,
	CreatorStudioManager,
	CreatorStudioSceneAdapter,
	parseCreatorStudioSave,
	PublishedCreatorBusiness
} from './CreatorStudioManager';
import { BuilderProgressManager, BuilderStorage } from './BuilderProgressManager';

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

class RecordingSceneAdapter implements CreatorStudioSceneAdapter
{
	public visible: { [businessId: string]: string } = {};

	public upsert(business: PublishedCreatorBusiness, site: CreatorStudioSite): void
	{
		this.visible[business.id] = site.id;
	}

	public remove(businessId: string): void
	{
		delete this.visible[businessId];
	}
}

const sites: CreatorStudioSite[] = [{
	id: 'way:shop-001',
	name: 'Maryland Corner Shop',
	kind: 'shop',
	position: { x: 22, z: 47 },
	width: 5,
	depth: 4,
	rotation: 0.3,
	elevation: 0
}];
const studioStorage = new MemoryStorage();
const builderStorage = new MemoryStorage();
const progress = new BuilderProgressManager(builderStorage);
const scene = new RecordingSceneAdapter();
const messages: string[] = [];
let availableSites = sites;
const manager = new CreatorStudioManager(
	scene,
	() => availableSites,
	progress,
	(message) => messages.push(message),
	studioStorage
);
const draft: CreatorBusinessDraft = {
	businessName: 'Neighbourhood Grocer',
	ownerName: 'Local Builder',
	category: 'food',
	primaryColor: '#24543b',
	accentColor: '#f0c45a',
	description: 'Fresh food and everyday essentials'
};

assertEqual(manager.getEligibleBuildings().map((site) => site.id), ['way:shop-001'],
	'only available approved shops are selectable');
assertEqual(manager.publishBusiness('missing-shop', draft).status, 'invalid_site',
	'unknown building cannot be published');
assertEqual(manager.publishBusiness(sites[0].id, Object.assign({}, draft, {
	primaryColor: 'not-a-color'
})).status, 'invalid_business', 'invalid signboard input is rejected');

const created = manager.publishBusiness(sites[0].id, draft);
assertEqual(created.status, 'published', 'shop business publishes');
assertEqual(created.reward, 'awarded', 'first approved publish awards builder XP once');
assertEqual(created.visibleInWorld, true, 'published signboard is attached to its selected shop');
const business = manager.getBusinessForSite(sites[0].id);
const businessId = business === undefined ? '' : business.id;
assertEqual(business === undefined ? undefined : business.businessName,
	'Neighbourhood Grocer', 'business data is available for signboard preview');
assertEqual(business === undefined ? undefined : business.logoPlaceholder, 'LOGO',
	'published signboard includes a lightweight logo placeholder');
assertEqual(scene.visible['creator-business:' + sites[0].id], sites[0].id,
	'signboard view is registered at the selected building');
assertEqual(progress.getProfile().xp, 35, 'eligible first publish awards local builder XP');
assertEqual(progress.getProfile().verification, 'device-local-unverified',
	'creator XP remains device-local and unverified');

assertEqual(manager.publishBusiness(sites[0].id, draft).status, 'updated',
	'publishing existing owner content edits it instead of creating duplicates');
assertEqual(progress.getProfile().xp, 35, 'editing an existing business awards no extra XP');
assertEqual(manager.publishBusiness(sites[0].id, draft, 'another-player').status,
	'business_owned_by_another', 'another local owner cannot edit the business');
assertEqual(manager.removeBusiness(businessId, 'another-player'), 'not_owner',
	'ownership is checked before removal');

const editedDraft = Object.assign({}, draft, {
	businessName: 'Neighbourhood Fresh Market',
	accentColor: '#ffffff'
});
assertEqual(manager.publishBusiness(sites[0].id, editedDraft).status, 'updated',
	'owner can edit signboard fields');
assertEqual(scene.visible['creator-business:' + sites[0].id], sites[0].id,
	'edited signboard remains attached to the selected shop');
availableSites = [];
manager.update(1, 1);
assertEqual(scene.visible['creator-business:' + sites[0].id], undefined,
	'unloaded shop removes its signboard from the active scene');
availableSites = sites;
manager.update(1, 1);
assertEqual(scene.visible['creator-business:' + sites[0].id], sites[0].id,
	'loaded shop restores its persisted signboard to the active scene');
const reloadedScene = new RecordingSceneAdapter();
const reloaded = new CreatorStudioManager(
	reloadedScene,
	() => availableSites,
	progress,
	(message) => messages.push(message),
	studioStorage
);
reloaded.update(1, 1);
assertEqual(reloaded.getPublishedBusinesses()[0].businessName,
	'Neighbourhood Fresh Market', 'edited creator business survives reload');
assertEqual(reloadedScene.visible['creator-business:' + sites[0].id], sites[0].id,
	'loaded signboard is attached to the world after its shop becomes available');
assertEqual(progress.getProfile().xp, 35, 'reload and edit do not re-award XP');

assertEqual(reloaded.removeBusiness(businessId), 'removed', 'owner can remove published business');
assertEqual(reloadedScene.visible['creator-business:' + sites[0].id], undefined,
	'removing business removes its world signboard');
assertEqual(reloaded.getPublishedBusinesses().length, 0,
	'removed business is removed from the local world save');
const afterRemovalReload = new CreatorStudioManager(
	new RecordingSceneAdapter(),
	() => sites,
	progress,
	() => undefined,
	studioStorage
);
assertEqual(afterRemovalReload.getPublishedBusinesses().length, 0,
	'removal persists after reload');
assertEqual(
	afterRemovalReload.publishBusiness(sites[0].id, draft).reward,
	'already_awarded',
	'removing and recreating a business cannot repeat the contribution reward'
);
assertEqual(progress.getProfile().xp, 35, 'duplicate publication keeps XP unchanged');
assertEqual(studioStorage.getItem(CREATOR_STUDIO_SAVE_KEY) !== null, true,
	'creator businesses use their own save key');
assertEqual(parseCreatorStudioSave('invalid'), undefined,
	'corrupted creator save is rejected without migration into other saves');
