import * as THREE from 'three';
import { CreatorStudioSite } from './CreatorStudioTypes';
import { BuilderProgressManager, BuilderStorage } from './BuilderProgressManager';
import { IUpdatable } from '../interfaces/IUpdatable';

export type CreatorBusinessCategory =
	'food' | 'fashion' | 'technology' | 'services' | 'general';

export interface CreatorBusinessDraft
{
	businessName: string;
	ownerName: string;
	category: CreatorBusinessCategory;
	primaryColor: string;
	accentColor: string;
	description: string;
}

export interface PublishedCreatorBusiness extends CreatorBusinessDraft
{
	id: string;
	siteId: string;
	ownerId: string;
	logoPlaceholder: 'LOGO';
	createdAt: string;
	updatedAt: string;
}

export interface CreatorStudioSave
{
	version: 1;
	businesses: PublishedCreatorBusiness[];
}

export interface CreatorStudioSceneAdapter
{
	upsert(business: PublishedCreatorBusiness, site: CreatorStudioSite): void;
	remove(businessId: string): void;
}

export type CreatorPublishStatus =
	'published' |
	'updated' |
	'invalid_site' |
	'invalid_business' |
	'business_owned_by_another' |
	'storage_unavailable' |
	'storage_error';

export type CreatorRemovalStatus =
	'removed' |
	'not_found' |
	'not_owner' |
	'storage_unavailable' |
	'storage_error';

export interface CreatorPublishResult
{
	status: CreatorPublishStatus;
	reward: 'awarded' | 'already_awarded' | 'save_failed' | 'not_applicable';
	visibleInWorld: boolean;
}

export const CREATOR_STUDIO_SAVE_KEY = 'oneworld-creator-studio-v1';
export const LOCAL_CREATOR_OWNER_ID = 'local-player';
export const CREATOR_BUSINESS_CATEGORIES: CreatorBusinessCategory[] = [
	'food',
	'fashion',
	'technology',
	'services',
	'general'
];

const maximumBusinessNameLength = 48;
const maximumOwnerNameLength = 32;
const maximumDescriptionLength = 160;
const validColor = /^#[0-9a-f]{6}$/i;

function isRecord(value: unknown): value is { [key: string]: unknown }
{
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCreatorCategory(value: unknown): value is CreatorBusinessCategory
{
	return value === 'food' || value === 'fashion' || value === 'technology' ||
		value === 'services' || value === 'general';
}

function isBusinessDraft(value: unknown): value is CreatorBusinessDraft
{
	if (!isRecord(value))
	{
		return false;
	}
	return typeof value.businessName === 'string' &&
		value.businessName.trim().length > 0 &&
		value.businessName.trim().length <= maximumBusinessNameLength &&
		typeof value.ownerName === 'string' &&
		value.ownerName.trim().length > 0 &&
		value.ownerName.trim().length <= maximumOwnerNameLength &&
		isCreatorCategory(value.category) &&
		typeof value.primaryColor === 'string' && validColor.test(value.primaryColor) &&
		typeof value.accentColor === 'string' && validColor.test(value.accentColor) &&
		typeof value.description === 'string' &&
		value.description.trim().length <= maximumDescriptionLength;
}

function parseBusiness(value: unknown): PublishedCreatorBusiness | undefined
{
	if (!isRecord(value) || !isBusinessDraft(value) ||
		typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 220 ||
		typeof value.siteId !== 'string' || value.siteId.length === 0 || value.siteId.length > 160 ||
		typeof value.ownerId !== 'string' || value.ownerId.length === 0 || value.ownerId.length > 100 ||
		value.logoPlaceholder !== 'LOGO' ||
		typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string')
	{
		return undefined;
	}
	return {
		id: value.id,
		siteId: value.siteId,
		ownerId: value.ownerId,
		businessName: value.businessName.trim(),
		ownerName: value.ownerName.trim(),
		category: value.category,
		primaryColor: value.primaryColor,
		accentColor: value.accentColor,
		description: value.description.trim(),
		logoPlaceholder: 'LOGO',
		createdAt: value.createdAt,
		updatedAt: value.updatedAt
	};
}

export function parseCreatorStudioSave(serialized: string | null): CreatorStudioSave | undefined
{
	if (serialized === null)
	{
		return { version: 1, businesses: [] };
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
	if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.businesses))
	{
		return undefined;
	}
	const businesses: PublishedCreatorBusiness[] = [];
	const seenSites: string[] = [];
	parsed.businesses.forEach((value) =>
	{
		const business = parseBusiness(value);
		if (business !== undefined && seenSites.indexOf(business.siteId) === -1)
		{
			seenSites.push(business.siteId);
			businesses.push(business);
		}
	});
	return { version: 1, businesses };
}

export class CreatorStudioThreeSceneAdapter implements CreatorStudioSceneAdapter
{
	private scene: THREE.Scene;
	private signboards: { [businessId: string]: THREE.Group } = {};

	constructor(scene: THREE.Scene)
	{
		this.scene = scene;
	}

	public upsert(business: PublishedCreatorBusiness, site: CreatorStudioSite): void
	{
		this.remove(business.id);
		const width = Math.max(2.4, Math.min(4.2, site.width * 0.82 || 3.2));
		const height = 1.05;
		const panel = new THREE.Group();
		panel.name = 'CreatorStudioSignboard_' + business.id;
		panel.userData.creatorBusinessId = business.id;
		panel.userData.creatorSiteId = site.id;

		const board = new THREE.Mesh(
			new THREE.BoxGeometry(width, height, 0.12),
			new THREE.MeshBasicMaterial({ color: business.primaryColor })
		);
		board.position.z = 0.015;
		panel.add(board);

		const labelCanvas = this.createLabelCanvas(business, width, height);
		const labelTexture = new THREE.CanvasTexture(labelCanvas);
		labelTexture.needsUpdate = true;
		const label = new THREE.Mesh(
			new THREE.PlaneGeometry(width - 0.1, height - 0.1),
			new THREE.MeshBasicMaterial({
				map: labelTexture,
				side: THREE.DoubleSide,
				toneMapped: false
			})
		);
		label.position.z = 0.081;
		panel.add(label);

		const frontOffset = Math.max(0.35, site.depth * 0.5 + 0.08);
		panel.position.set(
			site.position.x + Math.sin(site.rotation) * frontOffset,
			site.elevation + 2.45,
			site.position.z + Math.cos(site.rotation) * frontOffset
		);
		panel.rotation.y = site.rotation;
		panel.renderOrder = 2;
		this.signboards[business.id] = panel;
		this.scene.add(panel);
	}

	public remove(businessId: string): void
	{
		const panel = this.signboards[businessId];
		if (panel === undefined)
		{
			return;
		}
		panel.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh !== true)
			{
				return;
			}
			mesh.geometry.dispose();
			const materials = Array.isArray(mesh.material) ?
				mesh.material : [mesh.material];
			materials.forEach((material) =>
			{
				if (material instanceof THREE.MeshBasicMaterial &&
					material.map !== null)
				{
					material.map.dispose();
				}
				material.dispose();
			});
		});
		this.scene.remove(panel);
		delete this.signboards[businessId];
	}

	private createLabelCanvas(
		business: PublishedCreatorBusiness,
		width: number,
		height: number
	): HTMLCanvasElement
	{
		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 192;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Canvas drawing is unavailable for the business signboard.');
		}
		context.fillStyle = business.primaryColor;
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = business.accentColor;
		context.fillRect(0, 0, 10, canvas.height);
		context.fillRect(28, 148, 468, 5);
		context.fillStyle = '#ffffff';
		context.font = 'bold 22px Arial';
		context.textAlign = 'center';
		context.fillText(business.logoPlaceholder, 82, 102, 120);
		context.textAlign = 'left';
		const fontScale = Math.min(width / 3.2, height / 1.05);
		context.font = 'bold ' + Math.max(23, Math.floor(39 * fontScale)) + 'px Arial';
		context.fillText(business.businessName, 150, 58, 342);
		context.font = '20px Arial';
		context.fillText(
			business.ownerName + ' · ' + business.category.toUpperCase(),
			150,
			91,
			342
		);
		context.font = '16px Arial';
		context.fillText(business.description, 150, 132, 342);
		return canvas;
	}
}

export class CreatorStudioManager implements IUpdatable
{
	public updateOrder: number = 12;

	private sceneAdapter: CreatorStudioSceneAdapter;
	private getSites: () => CreatorStudioSite[];
	private progress: BuilderProgressManager;
	private notify: (message: string) => void;
	private storage?: BuilderStorage;
	private businesses: PublishedCreatorBusiness[] = [];
	private renderedUpdatedAt: { [businessId: string]: string } = {};
	private renderErrors: { [businessId: string]: string } = {};
	private reconcileElapsed: number = 0;

	constructor(
		sceneAdapter: CreatorStudioSceneAdapter,
		getSites: () => CreatorStudioSite[],
		progress: BuilderProgressManager,
		notify: (message: string) => void,
		storage?: BuilderStorage
	)
	{
		this.sceneAdapter = sceneAdapter;
		this.getSites = getSites;
		this.progress = progress;
		this.notify = notify;
		this.storage = storage || this.getBrowserStorage();
		this.businesses = this.load();
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		this.reconcileElapsed += unscaledTimeStep;
		if (this.reconcileElapsed < 1)
		{
			return;
		}
		this.reconcileElapsed = 0;
		this.reconcileWorldObjects();
	}

	public getEligibleBuildings(): CreatorStudioSite[]
	{
		return this.getSites().filter((site) => this.isEligibleSite(site))
			.map((site) => Object.assign({}, site, {
				position: { x: site.position.x, z: site.position.z }
			}));
	}

	public getPublishedBusinesses(): PublishedCreatorBusiness[]
	{
		return this.businesses.map((business) => Object.assign({}, business));
	}

	public getBusinessForSite(siteId: string): PublishedCreatorBusiness | undefined
	{
		const business = this.businesses.filter((entry) => entry.siteId === siteId)[0];
		return business === undefined ? undefined : Object.assign({}, business);
	}

	public canManageBusiness(
		businessId: string,
		ownerId: string = LOCAL_CREATOR_OWNER_ID
	): boolean
	{
		const business = this.businesses.filter((entry) => entry.id === businessId)[0];
		return business !== undefined && business.ownerId === ownerId;
	}

	public publishBusiness(
		siteId: string,
		draft: CreatorBusinessDraft,
		ownerId: string = LOCAL_CREATOR_OWNER_ID
	): CreatorPublishResult
	{
		const site = this.getEligibleBuildings().filter((entry) => entry.id === siteId)[0];
		if (site === undefined)
		{
			return this.publishResult('invalid_site');
		}
		if (!isBusinessDraft(draft))
		{
			return this.publishResult('invalid_business');
		}
		const existing = this.businesses.filter((entry) => entry.siteId === siteId)[0];
		const now = new Date().toISOString();
		const business: PublishedCreatorBusiness = existing === undefined ? {
			id: 'creator-business:' + siteId,
			siteId,
			ownerId,
			logoPlaceholder: 'LOGO',
			businessName: draft.businessName.trim(),
			ownerName: draft.ownerName.trim(),
			category: draft.category,
			primaryColor: draft.primaryColor,
			accentColor: draft.accentColor,
			description: draft.description.trim(),
			createdAt: now,
			updatedAt: now
		} : {
			...existing,
			businessName: draft.businessName.trim(),
			ownerName: draft.ownerName.trim(),
			category: draft.category,
			primaryColor: draft.primaryColor,
			accentColor: draft.accentColor,
			description: draft.description.trim(),
			updatedAt: now
		};
		if (existing !== undefined && existing.ownerId !== ownerId)
		{
			return this.publishResult('business_owned_by_another');
		}
		const next = existing === undefined ?
			this.businesses.concat([business]) :
			this.businesses.map((entry) => entry.id === business.id ? business : entry);
		const saveResult = this.persist(next);
		if (saveResult !== 'saved')
		{
			return this.publishResult(saveResult);
		}
		this.businesses = next;
		this.reconcileBusiness(business, site);
		let reward: CreatorPublishResult['reward'] = 'not_applicable';
		if (existing === undefined)
		{
			if (this.progress.recordCreatorStudioContribution(siteId))
			{
				reward = 'awarded';
			}
			else
			{
				reward = this.progress.hasCreatorStudioContribution(siteId) ?
					'already_awarded' : 'save_failed';
			}
		}
		return {
			status: existing === undefined ? 'published' : 'updated',
			reward,
			visibleInWorld: this.renderedUpdatedAt[business.id] === business.updatedAt
		};
	}

	public removeBusiness(
		businessId: string,
		ownerId: string = LOCAL_CREATOR_OWNER_ID
	): CreatorRemovalStatus
	{
		const business = this.businesses.filter((entry) => entry.id === businessId)[0];
		if (business === undefined)
		{
			return 'not_found';
		}
		if (business.ownerId !== ownerId)
		{
			return 'not_owner';
		}
		const next = this.businesses.filter((entry) => entry.id !== businessId);
		const saveResult = this.persist(next);
		if (saveResult !== 'saved')
		{
			return saveResult;
		}
		this.businesses = next;
		this.sceneAdapter.remove(businessId);
		delete this.renderedUpdatedAt[businessId];
		delete this.renderErrors[businessId];
		return 'removed';
	}

	private publishResult(status: CreatorPublishStatus): CreatorPublishResult
	{
		return { status, reward: 'not_applicable', visibleInWorld: false };
	}

	private reconcileWorldObjects(): void
	{
		const siteMap: { [siteId: string]: CreatorStudioSite } = {};
		this.getEligibleBuildings().forEach((site) => siteMap[site.id] = site);
		this.businesses.forEach((business) =>
		{
			const site = siteMap[business.siteId];
			if (site === undefined)
			{
				if (this.renderedUpdatedAt[business.id] !== undefined)
				{
					this.sceneAdapter.remove(business.id);
					delete this.renderedUpdatedAt[business.id];
				}
				return;
			}
			if (this.renderedUpdatedAt[business.id] !== business.updatedAt)
			{
				this.reconcileBusiness(business, site);
			}
		});
	}

	private reconcileBusiness(
		business: PublishedCreatorBusiness,
		site: CreatorStudioSite
	): void
	{
		try
		{
			this.sceneAdapter.upsert(business, site);
			this.renderedUpdatedAt[business.id] = business.updatedAt;
			delete this.renderErrors[business.id];
		}
		catch (error)
		{
			const message = error instanceof Error ? error.message : String(error);
			console.error('Unable to render a Creator Studio signboard.', error);
			if (this.renderErrors[business.id] !== message)
			{
				this.notify(
					'Signboard is saved locally, but its world preview could not be drawn: ' +
					message
				);
				this.renderErrors[business.id] = message;
			}
		}
	}

	private isEligibleSite(site: CreatorStudioSite): boolean
	{
		return typeof site.id === 'string' && site.id.length > 0 &&
			site.id.length <= 160 && site.kind === 'shop' &&
			typeof site.name === 'string' &&
			Number.isFinite(site.position.x) && Number.isFinite(site.position.z) &&
			Number.isFinite(site.width) && Number.isFinite(site.depth) &&
			Number.isFinite(site.rotation) && Number.isFinite(site.elevation);
	}

	private persist(
		next: PublishedCreatorBusiness[]
	): 'saved' | 'storage_unavailable' | 'storage_error'
	{
		if (this.storage === undefined)
		{
			return 'storage_unavailable';
		}
		try
		{
			this.storage.setItem(CREATOR_STUDIO_SAVE_KEY, JSON.stringify({
				version: 1,
				businesses: next
			}));
		}
		catch (error)
		{
			console.error('Unable to save Creator Studio businesses.', error);
			return this.isStorageUnavailableError(error) ?
				'storage_unavailable' : 'storage_error';
		}
		return 'saved';
	}

	private load(): PublishedCreatorBusiness[]
	{
		if (this.storage === undefined)
		{
			return [];
		}
		try
		{
			const save = parseCreatorStudioSave(
				this.storage.getItem(CREATOR_STUDIO_SAVE_KEY)
			);
			if (save !== undefined)
			{
				return save.businesses;
			}
			console.warn('Saved Creator Studio data is invalid; ignoring the corrupted save.');
		}
		catch (error)
		{
			console.error('Unable to read Creator Studio data.', error);
		}
		return [];
	}

	private getBrowserStorage(): BuilderStorage | undefined
	{
		try
		{
			return typeof window === 'undefined' ? undefined : window.localStorage;
		}
		catch (error)
		{
			console.error('Browser storage is unavailable for Creator Studio.', error);
			return undefined;
		}
	}

	private isStorageUnavailableError(error: unknown): boolean
	{
		return typeof error === 'object' && error !== null &&
			(error as { name?: string }).name === 'SecurityError';
	}
}
