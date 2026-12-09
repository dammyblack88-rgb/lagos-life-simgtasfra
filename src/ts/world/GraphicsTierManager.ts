import * as THREE from 'three';
import { Sky } from './Sky';
import { IUpdatable } from '../interfaces/IUpdatable';

export type GraphicsTier = 'Dev Mode' | 'Balanced Mode' | 'Ultra PBR Mode';
export type LagosDistrictProfile = 'oshodi' | 'maryland' | 'surulere' | 'third_mainland_bridge';
export type AtmosphereMood = 'golden_hour' | 'daylight' | 'dusk' | 'neon_night';

interface AtmospherePreset
{
	skyTop: string;
	skyHorizon: string;
	skyGround: string;
	sunColor: string;
	fogColor: number;
	fogDensity: number;
	sunElevation: number;
	hemisphereIntensity: number;
	exposure: number;
}

const atmospherePresets: { [mood: string]: AtmospherePreset } = {
	golden_hour: {
		skyTop: '#3e6685',
		skyHorizon: '#f5bc83',
		skyGround: '#403a3b',
		sunColor: '#ffcf87',
		fogColor: 0xd4b48e,
		fogDensity: 0.00028,
		sunElevation: 18,
		hemisphereIntensity: 0.92,
		exposure: 1.15
	},
	daylight: {
		skyTop: '#3980b4',
		skyHorizon: '#b5d3dd',
		skyGround: '#65736f',
		sunColor: '#fff8e4',
		fogColor: 0xb9c7c0,
		fogDensity: 0.00034,
		sunElevation: 54,
		hemisphereIntensity: 1.05,
		exposure: 1.1
	},
	dusk: {
		skyTop: '#292c50',
		skyHorizon: '#df8067',
		skyGround: '#292b39',
		sunColor: '#ffb17a',
		fogColor: 0x9d747c,
		fogDensity: 0.00044,
		sunElevation: 5,
		hemisphereIntensity: 0.62,
		exposure: 0.94
	},
	neon_night: {
		skyTop: '#11182d',
		skyHorizon: '#402b54',
		skyGround: '#171c2a',
		sunColor: '#ed8bd5',
		fogColor: 0x443a58,
		fogDensity: 0.00038,
		sunElevation: -7,
		hemisphereIntensity: 0.46,
		exposure: 0.82
	}
};

interface DistrictAtmosphere
{
	fogColor: number;
	fogDensity: number;
	sunElevation: number;
	sunRotation: number;
	hemisphereIntensity: number;
}

const districtAtmospheres: { [district: string]: DistrictAtmosphere } = {
	oshodi: {
		fogColor: 0xc49b78,
		fogDensity: 0.00062,
		sunElevation: 28,
		sunRotation: 148,
		hemisphereIntensity: 0.86
	},
	maryland: {
		fogColor: 0xc5a58b,
		fogDensity: 0.00058,
		sunElevation: 31,
		sunRotation: 137,
		hemisphereIntensity: 0.9
	},
	surulere: {
		fogColor: 0xb9957f,
		fogDensity: 0.00068,
		sunElevation: 26,
		sunRotation: 158,
		hemisphereIntensity: 0.82
	},
	third_mainland_bridge: {
		fogColor: 0xafa99a,
		fogDensity: 0.00054,
		sunElevation: 29,
		sunRotation: 145,
		hemisphereIntensity: 0.9
	}
};

interface WetSurfaceMaterial
{
	material: THREE.MeshStandardMaterial;
}

interface TierMaterial
{
	mesh: THREE.Mesh;
	devMaterial: THREE.Material | THREE.Material[];
	ultraMaterial: THREE.Material | THREE.Material[];
}

export class GraphicsTierManager implements IUpdatable
{
	public updateOrder: number = 6;
	public tier: GraphicsTier = 'Balanced Mode';

	private renderer: THREE.WebGLRenderer;
	private scene: THREE.Scene;
	private sky: Sky;
	private onPixelRatioChange: (pixelRatio: number, tier: GraphicsTier) => void;
	private streetlights: THREE.Group = new THREE.Group();
	private wetSurfaceMaterials: WetSurfaceMaterial[] = [];
	private tierMaterials: TierMaterial[] = [];
	private tierListeners: Array<(tier: GraphicsTier) => void> = [];
	private previousEnvironment: THREE.Texture;
	private wetEnvironment: THREE.Texture;
	private wetEnvironmentTarget: THREE.WebGLRenderTarget;
	private district: LagosDistrictProfile = 'maryland';
	private atmosphereMood: AtmosphereMood = 'golden_hour';
	private dynamicShadowCasters: THREE.Object3D[] = [];
	private shadowUpdateTimer: number = 0;
	private autoQualityEnabled: boolean = false;
	private autoQualityElapsed: number = 0;
	private autoQualityFrameSeconds: number = 0;
	private autoQualityFrameCount: number = 0;
	private autoQualityCooldown: number = 0;
	public warmHazeEnabled: boolean = true;

	constructor(
		renderer: THREE.WebGLRenderer,
		scene: THREE.Scene,
		sky: Sky,
		onPixelRatioChange: (pixelRatio: number, tier: GraphicsTier) => void
	)
	{
		this.renderer = renderer;
		this.scene = scene;
		this.sky = sky;
		this.onPixelRatioChange = onPixelRatioChange;
		this.previousEnvironment = scene.environment;
		this.wetEnvironment = this.createWetEnvironment();

		const firstStreetlight = new THREE.PointLight(0xffad5a, 2, 48, 2);
		firstStreetlight.position.set(-8, 4, 0);
		this.streetlights.add(firstStreetlight);

		const secondStreetlight = new THREE.PointLight(0xffc078, 2, 48, 2);
		secondStreetlight.position.set(8, 4, 0);
		this.streetlights.add(secondStreetlight);

		this.scene.add(this.streetlights);
		this.setTier('Balanced Mode');
	}

	public setTier(tier: GraphicsTier): void
	{
		this.autoQualityEnabled = false;
		this.applyTier(tier);
	}

	public setWarmHazeEnabled(enabled: boolean): void
	{
		this.warmHazeEnabled = enabled;
		this.applyAtmosphere();
	}

	public isAutoQualityEnabled(): boolean
	{
		return this.autoQualityEnabled;
	}

	public setAutoQualityEnabled(enabled: boolean): void
	{
		this.autoQualityEnabled = enabled;
		this.autoQualityElapsed = 0;
		this.autoQualityFrameSeconds = 0;
		this.autoQualityFrameCount = 0;
		this.autoQualityCooldown = 8;
	}

	private applyTier(tier: GraphicsTier): void
	{
		this.tier = tier;

		const isUltra = tier === 'Ultra PBR Mode';
		const isBalanced = tier === 'Balanced Mode';
		const shadowMapSize = isUltra ? 1024 : 512;
		const pixelRatio = isUltra ? Math.min(window.devicePixelRatio, 1.25) :
			isBalanced ? Math.min(window.devicePixelRatio, 1.25) :
				Math.min(window.devicePixelRatio, 1.0);

		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = atmospherePresets[this.atmosphereMood].exposure;
		this.renderer.shadowMap.enabled = isUltra || isBalanced;
		this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
		this.sky.csm.lights.forEach((light) =>
		{
			light.castShadow = isUltra || isBalanced;
			light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
			if (light.shadow.map !== null)
			{
				light.shadow.map.dispose();
				light.shadow.map = null;
			}
		});

		this.applyAtmosphere();
		this.streetlights.visible = isUltra &&
			(this.atmosphereMood === 'dusk' || this.atmosphereMood === 'neon_night');
		this.scene.environment = tier === 'Dev Mode' ?
			this.previousEnvironment : this.getWetEnvironment();
		this.scene.traverse((object) =>
		{
			if (object.userData.graphicsTierOnly === true)
			{
				object.visible = isUltra;
			}
		});
		this.tierMaterials.forEach((entry) =>
		{
			entry.mesh.material = isUltra ? entry.ultraMaterial : entry.devMaterial;
		});
		this.onPixelRatioChange(pixelRatio, tier);
		this.updateWetSurfaceMaterials(tier);
		this.tierListeners.slice().forEach((listener) => listener(tier));
	}

	public update(_timeStep: number, unscaledTimeStep: number): void
	{
		this.updateAutoQuality(unscaledTimeStep);
		this.shadowUpdateTimer += unscaledTimeStep;
		if (this.shadowUpdateTimer < 0.25)
		{
			return;
		}
		this.shadowUpdateTimer = 0;
		const shadowRangeSq = 72 * 72;
		const cameraPosition = this.sky.position;
		this.dynamicShadowCasters.forEach((root) =>
		{
			const position = root.getWorldPosition(new THREE.Vector3());
			const castsNearbyShadow = this.tier !== 'Dev Mode' &&
				position.distanceToSquared(cameraPosition) <= shadowRangeSq;
			root.traverse((object) =>
			{
				const mesh = object as THREE.Mesh;
				if (mesh.isMesh === true)
				{
					mesh.castShadow = castsNearbyShadow;
					mesh.receiveShadow = false;
				}
			});
		});
	}

	private updateAutoQuality(unscaledTimeStep: number): void
	{
		if (!this.autoQualityEnabled || document.visibilityState === 'hidden' ||
			!Number.isFinite(unscaledTimeStep) || unscaledTimeStep <= 0)
		{
			return;
		}

		this.autoQualityCooldown = Math.max(0, this.autoQualityCooldown - unscaledTimeStep);
		this.autoQualityElapsed += unscaledTimeStep;
		this.autoQualityFrameSeconds += unscaledTimeStep;
		this.autoQualityFrameCount++;
		if (this.autoQualityElapsed < 5)
		{
			return;
		}

		const averageFrameSeconds = this.autoQualityFrameSeconds /
			this.autoQualityFrameCount;
		this.autoQualityElapsed = 0;
		this.autoQualityFrameSeconds = 0;
		this.autoQualityFrameCount = 0;
		if (this.autoQualityCooldown > 0)
		{
			return;
		}

		const tiers: GraphicsTier[] = [
			'Dev Mode',
			'Balanced Mode',
			'Ultra PBR Mode'
		];
		const currentIndex = tiers.indexOf(this.tier);
		if (averageFrameSeconds > 1 / 30 && currentIndex > 0)
		{
			this.applyTier(tiers[currentIndex - 1]);
			this.autoQualityCooldown = 12;
		}
		else if (averageFrameSeconds < 1 / 50 && currentIndex < tiers.length - 1)
		{
			this.applyTier(tiers[currentIndex + 1]);
			this.autoQualityCooldown = 20;
		}
	}

	public registerDynamicShadowCaster(root: THREE.Object3D): void
	{
		if (this.dynamicShadowCasters.indexOf(root) === -1)
		{
			this.dynamicShadowCasters.push(root);
		}
	}

	public unregisterDynamicShadowCaster(root: THREE.Object3D): void
	{
		const index = this.dynamicShadowCasters.indexOf(root);
		if (index !== -1)
		{
			this.dynamicShadowCasters.splice(index, 1);
		}
		root.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh === true)
			{
				mesh.castShadow = false;
			}
		});
	}

	public setDistrict(district: LagosDistrictProfile): void
	{
		this.district = district;
		this.applyAtmosphere();
	}

	public getAtmosphereMood(): AtmosphereMood
	{
		return this.atmosphereMood;
	}

	public setAtmosphereMood(mood: AtmosphereMood): void
	{
		if (atmospherePresets[mood] === undefined || mood === this.atmosphereMood)
		{
			return;
		}
		this.atmosphereMood = mood;
		this.wetEnvironment.dispose();
		this.wetEnvironment = this.createWetEnvironment();
		if (this.wetEnvironmentTarget !== undefined)
		{
			this.wetEnvironmentTarget.dispose();
			this.wetEnvironmentTarget = undefined;
		}
		this.applyAtmosphere();
		this.streetlights.visible = this.tier === 'Ultra PBR Mode' &&
			(mood === 'dusk' || mood === 'neon_night');
		this.renderer.toneMappingExposure = atmospherePresets[mood].exposure;
		if (this.tier !== 'Dev Mode')
		{
			this.scene.environment = this.getWetEnvironment();
		}
	}

	public onTierChanged(listener: (tier: GraphicsTier) => void): void
	{
		if (this.tierListeners.indexOf(listener) === -1)
		{
			this.tierListeners.push(listener);
		}
		listener(this.tier);
	}

	public registerWetSurfaceMaterial(material: THREE.MeshStandardMaterial): void
	{
		if (!this.wetSurfaceMaterials.some((entry) => entry.material === material))
		{
			this.wetSurfaceMaterials.push({ material });
		}

		this.updateWetSurfaceMaterial(material, this.tier);
	}

	public registerTierMaterial(
		mesh: THREE.Mesh,
		devMaterial: THREE.Material | THREE.Material[],
		ultraMaterial: THREE.Material | THREE.Material[]
	): void
	{
		const ultraMaterials = Array.isArray(ultraMaterial) ?
			ultraMaterial : [ultraMaterial];
		ultraMaterials.forEach((material) =>
		{
			if (material instanceof THREE.MeshStandardMaterial &&
				material.map !== null && material.map.name === 'Lagos_facade')
			{
				material.roughness = 0.85;
			}
		});
		this.tierMaterials.push({ mesh, devMaterial, ultraMaterial });
		mesh.material = this.tier === 'Ultra PBR Mode' ? ultraMaterial : devMaterial;
	}

	public registerAdaptiveMaterials(root: THREE.Object3D): void
	{
		const devMaterials: { [materialId: string]: THREE.Material } = {};
		root.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh !== true)
			{
				return;
			}

			const ultraMaterials = Array.isArray(mesh.material) ?
				mesh.material :
				[mesh.material];
			const hasPBRMaterial = ultraMaterials.some((material) =>
				material instanceof THREE.MeshStandardMaterial
			);
			if (!hasPBRMaterial)
			{
				return;
			}

			const basicMaterials = ultraMaterials.map((material) =>
			{
				if (!(material instanceof THREE.MeshStandardMaterial))
				{
					return material;
				}

				const key = String(material.id);
				if (devMaterials[key] === undefined)
				{
					devMaterials[key] = new THREE.MeshBasicMaterial({
						color: material.color,
						map: material.map,
						transparent: material.transparent,
						opacity: material.opacity,
						side: material.side,
						alphaTest: material.alphaTest,
						skinning: object instanceof THREE.SkinnedMesh || material.skinning,
						morphTargets: material.morphTargets
					});
				}
				this.sky.csm.setupMaterial(material);
				return devMaterials[key];
			});

			this.registerTierMaterial(
				mesh,
				Array.isArray(mesh.material) ? basicMaterials : basicMaterials[0],
				Array.isArray(mesh.material) ? ultraMaterials : ultraMaterials[0]
			);
		});
	}

	public unregisterTierMaterials(root: THREE.Object3D): void
	{
		const meshIds: number[] = [];
		root.traverse((object) =>
		{
			if ((object as THREE.Mesh).isMesh)
			{
				meshIds.push(object.id);
			}
		});
		this.tierMaterials = this.tierMaterials.filter((entry) => meshIds.indexOf(entry.mesh.id) === -1);
	}

	private updateWetSurfaceMaterials(tier: GraphicsTier): void
	{
		this.wetSurfaceMaterials.forEach((entry) =>
		{
			this.updateWetSurfaceMaterial(entry.material, tier);
		});
	}

	private updateWetSurfaceMaterial(material: THREE.MeshStandardMaterial, tier: GraphicsTier): void
	{
		material.roughness = tier === 'Ultra PBR Mode' ? 0.28 :
			tier === 'Balanced Mode' ? 0.72 : 0.88;
		material.metalness = tier === 'Ultra PBR Mode' ? 0.08 : 0;
		material.envMapIntensity = tier === 'Ultra PBR Mode' ? 0.85 :
			tier === 'Balanced Mode' ? 0.28 : 0;
		material.needsUpdate = true;
	}

	private createWetEnvironment(): THREE.Texture
	{
		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 256;

		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the Lagos reflection environment texture.');
		}
		const preset = atmospherePresets[this.atmosphereMood];
		const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
		gradient.addColorStop(0, preset.skyTop);
		gradient.addColorStop(0.46, preset.skyHorizon);
		gradient.addColorStop(0.75, preset.skyGround);
		gradient.addColorStop(1, '#11171b');
		context.fillStyle = gradient;
		context.fillRect(0, 0, canvas.width, canvas.height);

		const sunX = canvas.width * 0.69;
		const sunY = canvas.height * (this.atmosphereMood === 'daylight' ? 0.27 : 0.44);
		const glow = context.createRadialGradient(sunX, sunY, 2, sunX, sunY, 76);
		glow.addColorStop(0, preset.sunColor + 'd9');
		glow.addColorStop(0.18, preset.sunColor + '65');
		glow.addColorStop(1, preset.sunColor + '00');
		context.fillStyle = glow;
		context.fillRect(sunX - 80, sunY - 80, 160, 160);
		context.fillStyle = preset.sunColor;
		context.beginPath();
		context.arc(sunX, sunY, this.atmosphereMood === 'daylight' ? 16 : 11, 0, Math.PI * 2);
		context.fill();

		context.globalAlpha = this.atmosphereMood === 'neon_night' ? 0.12 : 0.18;
		context.fillStyle = '#fff2d6';
		for (let index = 0; index < 24; index++)
		{
			const x = (index * 83 + 17) % canvas.width;
			const y = 42 + (index * 29) % 80;
			context.beginPath();
			context.ellipse(x, y, 24 + index % 17, 3 + index % 4, 0, 0, Math.PI * 2);
			context.fill();
		}
		context.globalAlpha = 1;

		context.fillStyle = this.atmosphereMood === 'neon_night' ? '#171a28' : '#292a2b';
		context.beginPath();
		context.moveTo(0, 202);
		for (let x = 0; x <= canvas.width; x += 24)
		{
			const height = 184 + (x * 37 % 42);
			context.lineTo(x, height);
			context.lineTo(x, 256);
		}
		context.lineTo(canvas.width, 256);
		context.closePath();
		context.fill();
		for (let index = 0; index < 52; index++)
		{
			const x = (index * 71 + 9) % canvas.width;
			const y = 206 + (index * 13) % 42;
			context.fillStyle = this.atmosphereMood === 'neon_night' ?
				(index % 3 === 0 ? '#ee64c8' : '#e8b85b') :
				'rgba(255,208,138,.72)';
			context.fillRect(x, y, 2 + index % 3, 3);
		}

		const texture = new THREE.CanvasTexture(canvas);
		texture.mapping = THREE.EquirectangularReflectionMapping;
		texture.encoding = THREE.sRGBEncoding;
		texture.needsUpdate = true;
		return texture;
	}

	private getWetEnvironment(): THREE.Texture
	{
		if (this.wetEnvironmentTarget === undefined)
		{
			const generator = new THREE.PMREMGenerator(this.renderer);
			generator.compileEquirectangularShader();
			this.wetEnvironmentTarget = generator.fromEquirectangular(this.wetEnvironment);
			generator.dispose();
		}
		return this.wetEnvironmentTarget.texture;
	}

	/** Strength of the additive street-lamp glow: faint by day, strong at dusk and night. */
	public getLampGlow(): number
	{
		const glow: { [mood: string]: number } = {
			golden_hour: 0.42,
			daylight: 0.08,
			dusk: 0.62,
			neon_night: 0.85
		};
		return glow[this.atmosphereMood] !== undefined ? glow[this.atmosphereMood] : 0.4;
	}

	private applyAtmosphere(): void
	{
		const district = districtAtmospheres[this.district];
		const preset = atmospherePresets[this.atmosphereMood];
		if (!this.warmHazeEnabled)
		{
			this.scene.fog = null;
			return;
		}
		const fogColor = new THREE.Color(preset.fogColor)
			.lerp(new THREE.Color(district.fogColor), 0.22);
		this.sky.phi = preset.sunElevation;
		this.sky.theta = district.sunRotation;
		this.sky.setDistrictLighting(
			preset.hemisphereIntensity,
			fogColor.getHex(),
			new THREE.Color(preset.sunColor).getHex()
		);
		// Readable golden-hour haze. It also hides the edge of the streamed 3 x 3 chunk ring.
		// Oshodi is dustiest; Surulere cleaner. Dev Mode stays lighter than Ultra PBR.
		const hazeScale = this.tier === 'Ultra PBR Mode' ? 2.3 :
			this.tier === 'Balanced Mode' ? 1.9 : 1.55;
		const districtFactor = district.fogDensity / 0.0006;
		this.scene.fog = new THREE.FogExp2(
			fogColor.getHex(),
			preset.fogDensity * hazeScale * districtFactor
		);
	}
}
