import * as THREE from 'three';
import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { IUpdatable } from '../interfaces/IUpdatable';

export type BillboardTrafficTier = 'low' | 'medium' | 'high';

interface BillboardScreen
{
	assetTag: string;
	mesh: THREE.Mesh;
	baseMaterial: THREE.Material | THREE.Material[];
	chunkKey: string;
	trafficTier: BillboardTrafficTier;
	dailyRentNgn: number;
	claimSponsorReward?: () => void;
}

interface SavedBillboardAd
{
	asset_tag: string;
	owner: string;
	headline: string;
	image_data_url: string;
	traffic_tier: BillboardTrafficTier;
	daily_rent_ngn: number;
	started_at: string;
	expires_at: string;
}

const storageKey = 'oneworld-billboard-ads-v1';

export class BillboardAdManager implements IUpdatable
{
	public updateOrder: number = 7;

	private life: GlobalLifeSystem;
	private notify: (message: string) => void;
	private setPaused: (paused: boolean) => void;
	private setPrompt: (prompt: string) => void;
	private screens: BillboardScreen[] = [];
	private ads: { [assetTag: string]: SavedBillboardAd } = {};
	private materials: { [assetTag: string]: THREE.MeshBasicMaterial } = {};
	private panel?: HTMLDivElement;
	private activeObject?: THREE.Object3D;
	private currentPrompt: string = '';

	constructor(
		life: GlobalLifeSystem,
		notify: (message: string) => void,
		setPaused: (paused: boolean) => void,
		setPrompt: (prompt: string) => void
	)
	{
		this.life = life;
		this.notify = notify;
		this.setPaused = setPaused;
		this.setPrompt = setPrompt;
		this.ads = this.loadAds();
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
	}

	public setActiveObject(object: THREE.Object3D): void
	{
		this.activeObject = object;
	}

	public registerScreen(
		mesh: THREE.Mesh,
		assetTag: string,
		chunkKey: string,
		trafficTier: BillboardTrafficTier,
		dailyRentNgn: number,
		claimSponsorReward?: () => void
	): void
	{
		this.screens.push({
			mesh,
			assetTag,
			chunkKey,
			baseMaterial: mesh.material,
			trafficTier,
			dailyRentNgn,
			claimSponsorReward
		});
		const ad = this.getActiveAd(assetTag);
		if (ad !== undefined)
		{
			this.applyAd(ad);
		}
	}

	public unregisterChunk(chunkKey: string): void
	{
		this.screens = this.screens.filter((screen) => screen.chunkKey !== chunkKey);
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		const nearest = this.findNearestScreen();
		const prompt = nearest === undefined ?
			'' :
			'[E] Lagos Billboard Publicity · ' + nearest.screen.assetTag.replace(/_/g, ' ');
		if (prompt !== this.currentPrompt)
		{
			this.currentPrompt = prompt;
			this.setPrompt(prompt);
		}

		const now = Date.now();
		const expiredTags = Object.keys(this.ads).filter((assetTag) =>
			Date.parse(this.ads[assetTag].expires_at) <= now
		);
		if (expiredTags.length === 0)
		{
			return;
		}
		expiredTags.forEach((assetTag) =>
		{
			delete this.ads[assetTag];
			this.restoreBaseMaterials(assetTag);
			this.disposeMaterial(assetTag);
		});
		try
		{
			this.saveAds();
		}
		catch (error)
		{
			console.error('Unable to persist expired billboard ad cleanup.', error);
			this.notify('Expired ads were removed for this session but could not be saved.');
		}
	}

	public tryInteractNearby(object: THREE.Object3D): boolean
	{
		const nearest = this.findNearestScreen(object);
		if (nearest === undefined)
		{
			return false;
		}
		this.open(
			nearest.screen.mesh,
			nearest.screen.assetTag,
			nearest.screen.chunkKey,
			nearest.screen.trafficTier,
			nearest.screen.dailyRentNgn,
			nearest.screen.claimSponsorReward
		);
		return true;
	}

	public open(
		mesh: THREE.Mesh,
		assetTag: string,
		chunkKey: string,
		trafficTier: BillboardTrafficTier,
		dailyRentNgn: number,
		claimSponsorReward?: () => void
	): void
	{
		if (this.panel !== undefined)
		{
			this.panel.remove();
		}
		let screen = this.screens.filter((entry) =>
			entry.mesh === mesh && entry.assetTag === assetTag
		)[0];
		if (screen === undefined)
		{
			this.registerScreen(mesh, assetTag, chunkKey, trafficTier, dailyRentNgn);
			screen = this.screens[this.screens.length - 1];
		}

		const panel = document.createElement('div');
		panel.style.cssText =
			'position:fixed;inset:0;z-index:19000;display:flex;align-items:center;justify-content:center;' +
			'padding:16px;box-sizing:border-box;color:#f5f0e8;font:13px/1.45 Arial,sans-serif;' +
			'background:rgba(3,8,11,.78)';
		const card = document.createElement('section');
		card.style.cssText =
			'width:min(560px,100%);max-height:90vh;overflow:auto;padding:20px;box-sizing:border-box;' +
			'border:1px solid rgba(206,177,116,.72);border-radius:8px;' +
			'background:linear-gradient(145deg,rgba(74,67,54,.98),rgba(17,21,21,.98) 48%,rgba(38,40,36,.98));' +
			'box-shadow:0 24px 70px rgba(0,0,0,.62),inset 0 1px rgba(245,224,175,.22),inset 0 0 0 3px rgba(0,0,0,.24)';
		const title = document.createElement('h2');
		title.textContent = 'Lagos Billboard Publicity';
		title.style.margin = '0 0 8px';
		card.appendChild(title);
		const details = document.createElement('p');
		details.style.color = '#c9d2ce';
		const currentAd = this.getActiveAd(assetTag);
		details.textContent =
			'Location slot: ' + assetTag.replace(/_/g, ' ') +
			' · ' + trafficTier.toUpperCase() + ' traffic · ₦' +
			dailyRentNgn.toLocaleString('en-NG') + ' per 24 hours' +
			(currentAd === undefined ? ' · Unclaimed' :
				' · Current owner: ' + currentAd.owner +
				' · Expires: ' + new Date(currentAd.expires_at).toLocaleString());
		card.appendChild(details);

		const ownerInput = this.makeInput('Advertiser / owner name', 'text', 60);
		const headlineInput = this.makeInput('Poster headline', 'text', 80);
		const imageInput = document.createElement('input');
		imageInput.type = 'file';
		imageInput.accept = 'image/jpeg,image/png';
		imageInput.style.cssText = 'display:block;width:100%;margin:12px 0;color:#dce1dc';
		const uploadButton = this.makeButton('Upload Poster · ₦' +
			dailyRentNgn.toLocaleString('en-NG') + ' / 24h', () =>
		{
			const file = imageInput.files === null ? undefined : imageInput.files[0];
			const owner = ownerInput.value.trim();
			const headline = headlineInput.value.trim();
			if (file === undefined || (file.type !== 'image/png' && file.type !== 'image/jpeg') ||
				file.size > 1500000 || owner.length === 0 || headline.length === 0)
			{
				this.notify('Choose a JPG/PNG under 1.5 MB and enter an owner name and headline.');
				return;
			}
			const reader = new FileReader();
			reader.onerror = () => this.notify('The selected poster could not be read.');
			reader.onload = () =>
			{
				if (typeof reader.result !== 'string')
				{
					this.notify('The selected poster did not produce image data.');
					return;
				}
				this.createPoster(reader.result, headline, (posterDataUrl) =>
				{
					if (!this.life.spend(dailyRentNgn))
					{
						this.notify('You need ₦' + dailyRentNgn.toLocaleString('en-NG') +
							' to rent this billboard for 24 hours.');
						return;
					}
					const previous = this.ads[assetTag];
					const now = new Date();
					const ad: SavedBillboardAd = {
						asset_tag: assetTag,
						owner,
						headline,
						image_data_url: posterDataUrl,
						traffic_tier: trafficTier,
						daily_rent_ngn: dailyRentNgn,
						started_at: now.toISOString(),
						expires_at: new Date(now.getTime() + 86400000).toISOString()
					};
					this.ads[assetTag] = ad;
					try
					{
						this.saveAds();
					}
					catch (error)
					{
						if (previous === undefined)
						{
							delete this.ads[assetTag];
						}
						else
						{
							this.ads[assetTag] = previous;
						}
						this.life.earn(dailyRentNgn);
						console.error('Unable to persist the rented billboard ad.', error);
						this.notify('Billboard ad was not charged because it could not be saved locally.');
						return;
					}
					this.applyAd(ad);
					this.notify('Billboard poster is live for 24 hours at ' + assetTag + '.');
					this.close();
				});
			};
			reader.readAsDataURL(file);
		});
		const sponsorButton = this.makeButton(
			'Sponsor real brand / music promo · checkout not configured',
			() => this.notify('Sponsor checkout is not connected; no payment was attempted.')
		);
		sponsorButton.disabled = true;
		sponsorButton.style.opacity = '0.55';
		const claimButton = this.makeButton('Claim in-game sponsor bonus', () =>
		{
			if (claimSponsorReward !== undefined)
			{
				claimSponsorReward();
			}
			this.close();
		});
		claimButton.disabled = claimSponsorReward === undefined;
		claimButton.style.opacity = claimSponsorReward === undefined ? '0.55' : '1';
		const closeButton = this.makeButton('Close', () => this.close());
		card.appendChild(ownerInput);
		card.appendChild(headlineInput);
		card.appendChild(imageInput);
		card.appendChild(uploadButton);
		card.appendChild(sponsorButton);
		card.appendChild(claimButton);
		card.appendChild(closeButton);
		panel.appendChild(card);
		this.panel = panel;
		document.body.appendChild(panel);
		this.setPaused(true);
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (event.code === 'Escape' && this.panel !== undefined)
		{
			event.preventDefault();
			event.stopPropagation();
			this.close();
		}
	}

	private close(): void
	{
		if (this.panel === undefined)
		{
			return;
		}
		this.panel.remove();
		this.panel = undefined;
		this.setPaused(false);
	}

	private createPoster(
		imageDataUrl: string,
		headline: string,
		onReady: (posterDataUrl: string) => void
	): void
	{
		const image = new Image();
		image.onerror = () => this.notify('The uploaded image could not be decoded.');
		image.onload = () =>
		{
			const canvas = document.createElement('canvas');
			canvas.width = 768;
			canvas.height = 384;
			const context = canvas.getContext('2d');
			if (context === null)
			{
				throw new Error('Unable to create the billboard poster canvas.');
			}
			context.fillStyle = '#101719';
			context.fillRect(0, 0, canvas.width, canvas.height);
			const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
			const width = image.width * scale;
			const height = image.height * scale;
			context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
			const gradient = context.createLinearGradient(0, 240, 0, 384);
			gradient.addColorStop(0, 'rgba(0,0,0,0)');
			gradient.addColorStop(1, 'rgba(0,0,0,.82)');
			context.fillStyle = gradient;
			context.fillRect(0, 220, canvas.width, 164);
			context.fillStyle = '#fff7df';
			context.textAlign = 'center';
			context.textBaseline = 'middle';
			context.font = 'bold 34px Arial,sans-serif';
			context.fillText(headline, canvas.width / 2, 330, 700);
			onReady(canvas.toDataURL('image/jpeg', 0.82));
		};
		image.src = imageDataUrl;
	}

	private applyAd(ad: SavedBillboardAd): void
	{
		this.disposeMaterial(ad.asset_tag);
		const image = new Image();
		image.onerror = () =>
		{
			console.error('Unable to restore the saved poster for ' + ad.asset_tag + '.');
			this.notify('A saved billboard poster could not be restored; the board has been reset.');
			delete this.ads[ad.asset_tag];
			this.restoreBaseMaterials(ad.asset_tag);
			this.saveAds();
		};
		image.onload = () =>
		{
			const canvas = document.createElement('canvas');
			canvas.width = 768;
			canvas.height = 384;
			const context = canvas.getContext('2d');
			if (context === null)
			{
				throw new Error('Unable to create the billboard texture canvas.');
			}
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			const texture = new THREE.CanvasTexture(canvas);
			texture.minFilter = THREE.LinearFilter;
			texture.magFilter = THREE.LinearFilter;
			texture.generateMipmaps = false;
			const material = new THREE.MeshBasicMaterial({
				map: texture,
				side: THREE.DoubleSide,
				toneMapped: false
			});
			this.materials[ad.asset_tag] = material;
			this.screens.filter((screen) => screen.assetTag === ad.asset_tag)
				.forEach((screen) => screen.mesh.material = material);
		};
		image.src = ad.image_data_url;
	}

	private restoreBaseMaterials(assetTag: string): void
	{
		this.screens.filter((screen) => screen.assetTag === assetTag)
			.forEach((screen) => screen.mesh.material = screen.baseMaterial);
	}

	private getActiveAd(assetTag: string): SavedBillboardAd | undefined
	{
		const ad = this.ads[assetTag];
		return ad !== undefined && Date.parse(ad.expires_at) > Date.now() ? ad : undefined;
	}

	private findNearestScreen(
		object: THREE.Object3D = this.activeObject
	): { screen: BillboardScreen; distance: number } | undefined
	{
		if (object === undefined)
		{
			return undefined;
		}
		const position = object.getWorldPosition(new THREE.Vector3());
		let nearest: { screen: BillboardScreen; distance: number };
		this.screens.forEach((screen) =>
		{
			const screenPosition = screen.mesh.getWorldPosition(new THREE.Vector3());
			screenPosition.y = position.y;
			const distance = screenPosition.distanceTo(position);
			if (distance <= 3 &&
				(nearest === undefined || distance < nearest.distance))
			{
				nearest = { screen, distance };
			}
		});
		return nearest;
	}

	private loadAds(): { [assetTag: string]: SavedBillboardAd }
	{
		try
		{
			const serialized = window.localStorage.getItem(storageKey);
			if (serialized === null)
			{
				return {};
			}
			const parsed: unknown = JSON.parse(serialized);
			if (typeof parsed !== 'object' || parsed === null)
			{
				throw new Error('Saved billboard ads must be a JSON object.');
			}
			const ads = (parsed as { [key: string]: unknown }).ads;
			if (typeof ads !== 'object' || ads === null)
			{
				throw new Error('Saved billboard ad data is missing its ads object.');
			}
			const result: { [assetTag: string]: SavedBillboardAd } = {};
			Object.keys(ads).forEach((key) =>
			{
				const value = (ads as { [key: string]: unknown })[key];
				if (typeof value !== 'object' || value === null)
				{
					throw new Error('Saved billboard ad "' + key + '" is invalid.');
				}
				const ad = value as SavedBillboardAd;
				if (ad.asset_tag !== key || typeof ad.owner !== 'string' ||
					typeof ad.headline !== 'string' || typeof ad.image_data_url !== 'string' ||
					(ad.traffic_tier !== 'low' && ad.traffic_tier !== 'medium' &&
						ad.traffic_tier !== 'high') ||
					typeof ad.daily_rent_ngn !== 'number' ||
					typeof ad.started_at !== 'string' || typeof ad.expires_at !== 'string')
				{
					throw new Error('Saved billboard ad "' + key + '" has invalid fields.');
				}
				if (Date.parse(ad.expires_at) > Date.now())
				{
					result[key] = ad;
				}
			});
			return result;
		}
		catch (error)
		{
			console.error('Unable to load saved billboard ads.', error);
			this.notify('Saved billboard ads could not be loaded; check the browser console.');
			return {};
		}
	}

	private saveAds(): void
	{
		window.localStorage.setItem(storageKey, JSON.stringify({
			schema_version: 1,
			ads: this.ads
		}));
	}

	private disposeMaterial(assetTag: string): void
	{
		const material = this.materials[assetTag];
		if (material !== undefined)
		{
			if (material.map !== null)
			{
				material.map.dispose();
			}
			material.dispose();
			delete this.materials[assetTag];
		}
	}

	private makeInput(placeholder: string, type: string, maxLength: number): HTMLInputElement
	{
		const input = document.createElement('input');
		input.type = type;
		input.placeholder = placeholder;
		input.maxLength = maxLength;
		input.autocomplete = 'off';
		input.style.cssText =
			'box-sizing:border-box;width:100%;padding:8px;margin:5px 0;color:#f5f0e8;' +
			'background:#252a2e;border:1px solid #687077;border-radius:4px';
		return input;
	}

	private makeButton(label: string, action: () => void): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.cssText =
			'display:block;width:100%;margin-top:7px;padding:9px;color:#f5f0e8;' +
			'background:#29363a;border:1px solid rgba(255,255,255,.18);border-radius:7px;' +
			'font:700 11px Arial,sans-serif;cursor:pointer';
		button.addEventListener('click', action);
		return button;
	}
}
