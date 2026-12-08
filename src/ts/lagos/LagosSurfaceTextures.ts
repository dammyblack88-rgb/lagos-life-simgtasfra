import * as THREE from 'three';
import { GraphicsTier, GraphicsTierManager } from '../world/GraphicsTierManager';

type SurfaceTextureName = 'asphalt' | 'sidewalk' | 'facade' | 'roof_terracotta' | 'roof_metal';

export class LagosSurfaceTextures
{
	public asphalt: THREE.CanvasTexture;
	public concrete: THREE.CanvasTexture;
	public facade: THREE.CanvasTexture;
	public groundFallback: THREE.CanvasTexture;
	public roofTerracotta: THREE.CanvasTexture;
	public roofMetal: THREE.CanvasTexture;
	public asphaltNormal: THREE.CanvasTexture;
	public concreteNormal: THREE.CanvasTexture;
	public facadeNormal: THREE.CanvasTexture;
	public asphaltRoughness: THREE.CanvasTexture;
	public concreteRoughness: THREE.CanvasTexture;
	public facadeRoughness: THREE.CanvasTexture;

	private seed: number = 1;
	private currentTier: GraphicsTier = 'Dev Mode';
	private externalImages: { [textureName: string]: HTMLImageElement } = {};

	constructor(graphics: GraphicsTierManager)
	{
		this.asphalt = this.createTexture('asphalt');
		this.concrete = this.createTexture('concrete');
		this.facade = this.createTexture('facade');
		this.groundFallback = this.createGroundFallbackTexture();
		this.roofTerracotta = this.createTexture('roof_terracotta');
		this.roofMetal = this.createTexture('roof_metal');
		this.asphaltNormal = this.createDetailTexture();
		this.concreteNormal = this.createDetailTexture();
		this.facadeNormal = this.createDetailTexture();
		this.asphaltRoughness = this.createDetailTexture();
		this.concreteRoughness = this.createDetailTexture();
		this.facadeRoughness = this.createDetailTexture();
		graphics.onTierChanged((tier) => this.updateForTier(tier));
		this.loadOptionalTextures();
	}

	public applyWorldScaledUVs(
		geometry: THREE.Geometry,
		tileSize: number,
		seed: number = 0
	): void
	{
		if (geometry.faces === undefined || geometry.vertices === undefined || tileSize <= 0)
		{
			throw new Error('World-scaled UVs require positioned geometry and a positive tile size.');
		}

		const offsetU = this.randomOffset(seed + 11);
		const offsetV = this.randomOffset(seed + 37);
		const uvForVertex = (vertexIndex: number, normal: THREE.Vector3): THREE.Vector2 =>
		{
			const vertex = geometry.vertices[vertexIndex];
			const normalY = Math.abs(normal.y);
			const normalX = Math.abs(normal.x);
			let u = vertex.x;
			let v = vertex.y;

			if (normalY > 0.7)
			{
				u = vertex.x;
				v = vertex.z;
			}
			else if (normalX > 0.7)
			{
				u = vertex.z;
				v = vertex.y;
			}
			else
			{
				u = vertex.x;
				v = vertex.y;
			}

			return new THREE.Vector2(u / tileSize + offsetU, v / tileSize + offsetV);
		};
		geometry.faces.forEach((face, index) =>
		{
			geometry.faceVertexUvs[0][index] = [
				uvForVertex(face.a, face.normal),
				uvForVertex(face.b, face.normal),
				uvForVertex(face.c, face.normal)
			];
		});
		geometry.uvsNeedUpdate = true;
	}

	private createTexture(kind: 'asphalt' | 'concrete' | 'facade' | 'roof_terracotta' | 'roof_metal'): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		const texture = new THREE.CanvasTexture(canvas);
		texture.wrapS = THREE.RepeatWrapping;
		texture.wrapT = THREE.RepeatWrapping;
		texture.minFilter = THREE.LinearMipmapLinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = true;
		texture.anisotropy = 1;
		texture.encoding = THREE.sRGBEncoding;
		texture.name = 'Lagos_' + kind;
		return texture;
	}

	private updateForTier(tier: GraphicsTier): void
	{
		this.currentTier = tier;
		const size = tier === 'Ultra PBR Mode' ? 1024 : 512;
		this.updateTexture(this.asphalt, this.canvasForTexture('asphalt', size, tier));
		this.updateTexture(this.concrete, this.canvasForTexture('sidewalk', size, tier));
		this.updateTexture(this.facade, this.canvasForTexture('facade', size, tier));
		this.updateTexture(
			this.groundFallback,
			this.drawGround(tier === 'Ultra PBR Mode' ? 512 : 256)
		);
		this.updateTexture(this.roofTerracotta, this.canvasForTexture('roof_terracotta', size, tier));
		this.updateTexture(this.roofMetal, this.canvasForTexture('roof_metal', size, tier));
		const detailSize = tier === 'Ultra PBR Mode' ? 512 : 256;
		this.updateTexture(this.asphaltNormal, this.detailCanvas('asphalt', detailSize, true));
		this.updateTexture(this.concreteNormal, this.detailCanvas('concrete', detailSize, true));
		this.updateTexture(this.facadeNormal, this.detailCanvas('facade', detailSize, true));
		this.updateTexture(this.asphaltRoughness, this.detailCanvas('asphalt', detailSize, false));
		this.updateTexture(this.concreteRoughness, this.detailCanvas('concrete', detailSize, false));
		this.updateTexture(this.facadeRoughness, this.detailCanvas('facade', detailSize, false));
	}

	private updateTexture(texture: THREE.CanvasTexture, canvas: HTMLCanvasElement): void
	{
		texture.image = canvas;
		texture.needsUpdate = true;
	}

	private createDetailTexture(): THREE.CanvasTexture
	{
		const canvas = document.createElement('canvas');
		const texture = new THREE.CanvasTexture(canvas);
		texture.wrapS = THREE.RepeatWrapping;
		texture.wrapT = THREE.RepeatWrapping;
		texture.minFilter = THREE.LinearMipmapLinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = true;
		texture.anisotropy = 1;
		texture.name = 'Lagos_Surface_Detail';
		return texture;
	}

	private createGroundFallbackTexture(): THREE.CanvasTexture
	{
		const texture = new THREE.CanvasTexture(this.drawGround(256));
		texture.wrapS = THREE.RepeatWrapping;
		texture.wrapT = THREE.RepeatWrapping;
		texture.repeat.set(2, 2);
		texture.encoding = THREE.sRGBEncoding;
		texture.name = 'Lagos_Ground_Procedural_Fallback';
		texture.needsUpdate = true;
		return texture;
	}

	private drawGround(size: number): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		context.fillStyle = '#75634c';
		context.fillRect(0, 0, canvas.width, canvas.height);
		let seed = 41;
		for (let index = 0; index < 1400; index++)
		{
			seed = (seed * 48271) % 2147483647;
			const x = seed % canvas.width;
			seed = (seed * 48271) % 2147483647;
			const y = seed % canvas.height;
			context.fillStyle = index % 2 === 0 ?
				'rgba(220,190,145,0.07)' :
				'rgba(24,22,18,0.08)';
			context.fillRect(x, y, 2, 2);
		}
		return canvas;
	}

	private detailCanvas(
		kind: 'asphalt' | 'concrete' | 'facade',
		size: number,
		normalMap: boolean
	): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		const image = context.createImageData(size, size);
		const base = kind === 'asphalt' ? 178 : kind === 'concrete' ? 194 : 213;
		for (let y = 0; y < size; y++)
		{
			for (let x = 0; x < size; x++)
			{
				const value = (x * 73856093 ^ y * 19349663 ^ (kind === 'asphalt' ? 83492791 : 4928761)) & 255;
				const index = (y * size + x) * 4;
				if (normalMap)
				{
					const tireBand = kind === 'asphalt' &&
						Math.abs(Math.sin((x + y * 0.18) / size * Math.PI * 12)) < 0.045;
					const crack = kind === 'asphalt' && value > 251 ? 20 : 0;
					image.data[index] = 128 + ((value & 15) - 7) - crack;
					image.data[index + 1] = 128 + (((value >> 4) & 15) - 7) - crack -
						(tireBand ? 5 : 0);
					image.data[index + 2] = 255;
				}
				else
				{
					const grain = (value & 31) - 15;
					const tireBand = kind === 'asphalt' &&
						Math.abs(Math.sin((x + y * 0.18) / size * Math.PI * 12)) < 0.045;
					const stain = kind === 'concrete' && value > 245 ? -28 :
						tireBand ? -32 : 0;
					const roughness = Math.max(0, Math.min(255, base + grain + stain));
					image.data[index] = roughness;
					image.data[index + 1] = roughness;
					image.data[index + 2] = roughness;
				}
				image.data[index + 3] = 255;
			}
		}
		context.putImageData(image, 0, 0);
		return canvas;
	}

	private canvasForTexture(
		textureName: SurfaceTextureName,
		size: number,
		tier: GraphicsTier
	): HTMLCanvasElement
	{
		const image = this.externalImages[textureName];
		if (image !== undefined)
		{
			const canvas = this.createCanvas(size);
			this.getContext(canvas).drawImage(image, 0, 0, size, size);
			return canvas;
		}
		return textureName === 'asphalt' ?
			this.drawAsphalt(size, tier) :
			textureName === 'sidewalk' ?
				this.drawConcrete(size) :
				textureName === 'facade' ?
					this.drawFacade(size, tier) :
					textureName === 'roof_terracotta' ?
						this.drawTerracottaRoof(size) :
						this.drawMetalRoof(size);
	}

	private loadOptionalTextures(): void
	{
		const request = new XMLHttpRequest();
		request.open('GET', 'build/assets/textures/manifest.json', true);
		request.onload = () =>
		{
			if (request.status === 404)
			{
				return;
			}
			if (request.status < 200 || request.status >= 300)
			{
				console.warn('Optional Lagos surface-texture manifest could not be loaded.');
				return;
			}

			let manifest: unknown;
			try
			{
				manifest = JSON.parse(request.responseText);
			}
			catch (error)
			{
				console.error('Optional Lagos surface-texture manifest is invalid.', error);
				return;
			}
			const paths = this.getTexturePaths(manifest);
			const loader = new THREE.TextureLoader();
			const textureNames: SurfaceTextureName[] = ['asphalt', 'sidewalk', 'facade'];
			textureNames.forEach((textureName) =>
			{
				const path = paths[textureName];
				if (path === undefined)
				{
					return;
				}
				loader.load(
					path,
					(loadedTexture) =>
					{
						const image = loadedTexture.image as HTMLImageElement;
						if (image === undefined || image.width === 0 || image.height === 0)
						{
							loadedTexture.dispose();
							console.error('Optional Lagos surface texture has no image data: ' + path);
							return;
						}
						this.externalImages[textureName] = image;
						const size = this.currentTier === 'Ultra PBR Mode' ? 1024 : 512;
						const texture = textureName === 'asphalt' ?
							this.asphalt :
							textureName === 'sidewalk' ?
								this.concrete :
								this.facade;
						this.updateTexture(texture, this.canvasForTexture(textureName, size, this.currentTier));
						loadedTexture.dispose();
					},
					undefined,
					() => console.warn(
						'Optional Lagos surface texture failed to load; procedural fallback remains active: ' + path
					)
				);
			});
		};
		request.onerror = () =>
			console.warn('Optional Lagos surface-texture manifest could not be loaded.');
		request.send();
	}

	private getTexturePaths(manifest: unknown): { [textureName: string]: string }
	{
		if (typeof manifest !== 'object' || manifest === null)
		{
			console.error('Optional Lagos surface-texture manifest has an invalid shape.');
			return {};
		}
		const textures = (manifest as { textures?: unknown }).textures;
		if (typeof textures !== 'object' || textures === null)
		{
			console.error('Optional Lagos surface-texture manifest has no texture map.');
			return {};
		}

		const candidates = textures as { [textureName: string]: unknown };
		const expectedPaths: { [textureName: string]: string } = {
			asphalt: 'build/assets/textures/asphalt.jpg',
			sidewalk: 'build/assets/textures/sidewalk.jpg',
			facade: 'build/assets/textures/facade.jpg'
		};
		const paths: { [textureName: string]: string } = {};
		Object.keys(expectedPaths).forEach((textureName) =>
		{
			if (candidates[textureName] === expectedPaths[textureName])
			{
				paths[textureName] = expectedPaths[textureName];
			}
			else if (candidates[textureName] !== undefined)
			{
				console.warn('Ignoring unsupported path in optional Lagos texture manifest: ' + textureName);
			}
		});
		return paths;
	}

	private drawAsphalt(size: number, tier: GraphicsTier): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		context.fillStyle = tier === 'Ultra PBR Mode' ? '#373b3d' : '#45494a';
		context.fillRect(0, 0, size, size);
		this.drawAggregate(context, size, 3200, '#d3c7a8', 'rgba(18,19,18,.2)');

		context.globalAlpha = tier === 'Ultra PBR Mode' ? 0.18 : 0.1;
		context.fillStyle = '#b7a785';
		for (let index = 0; index < 14; index++)
		{
			const x = this.random(size);
			const y = this.random(size);
			context.beginPath();
			context.ellipse(x, y, 4 + this.random(30), 1 + this.random(3), this.random(3), 0, Math.PI * 2);
			context.fill();
		}
		context.globalAlpha = 1;

		context.globalAlpha = tier === 'Ultra PBR Mode' ? 0.3 : 0.2;
		context.strokeStyle = '#202325';
		context.lineWidth = Math.max(3, size * 0.012);
		[-0.22, 0.2].forEach((offset) =>
		{
			context.beginPath();
			context.moveTo(size * 0.08, size * (0.5 + offset));
			context.bezierCurveTo(
				size * 0.35, size * (0.47 + offset),
				size * 0.67, size * (0.53 + offset),
				size * 0.94, size * (0.5 + offset)
			);
			context.stroke();
		});
		context.globalAlpha = 1;
		for (let index = 0; index < 9; index++)
		{
			const x = this.random(size);
			const y = this.random(size);
			context.fillStyle = 'rgba(20,25,26,.17)';
			context.beginPath();
			context.ellipse(x, y, 14 + this.random(48), 3 + this.random(12), this.random(3), 0, Math.PI * 2);
			context.fill();
			context.strokeStyle = 'rgba(229,219,192,.16)';
			context.lineWidth = Math.max(1, size * 0.0015);
			context.beginPath();
			context.moveTo(x, y);
			context.lineTo(x + 20 + this.random(44), y + 1 + this.random(4));
			context.stroke();
		}

		context.strokeStyle = tier === 'Ultra PBR Mode' ?
			'rgba(21,22,22,.35)' : 'rgba(21,22,22,.22)';
		context.lineWidth = Math.max(2, size * 0.003);
		for (let index = 0; index < 12; index++)
		{
			const x = this.random(size);
			const y = this.random(size);
			context.beginPath();
			context.moveTo(x, y);
			context.bezierCurveTo(
				x + 15 + this.random(40),
				y - 3,
				x + 30 + this.random(55),
				y + 4,
				x + 50 + this.random(80),
				y + (this.random(2) - 1) * 6
			);
			context.stroke();
		}
		return canvas;
	}

	private drawConcrete(size: number): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		context.fillStyle = '#8b877d';
		context.fillRect(0, 0, size, size);
		this.drawAggregate(context, size, 2400, '#e1d7c3', 'rgba(46,43,38,.22)');
		context.strokeStyle = 'rgba(57,53,47,.24)';
		context.lineWidth = Math.max(1, size * 0.002);
		context.beginPath();
		context.moveTo(0, size * 0.52);
		context.lineTo(size, size * 0.52);
		context.moveTo(size * 0.17, 0);
		context.lineTo(size * 0.17, size * 0.52);
		context.moveTo(size * 0.81, size * 0.52);
		context.lineTo(size * 0.81, size);
		context.stroke();
		context.fillStyle = 'rgba(39,36,32,.14)';
		context.fillRect(0, 0, size, size * 0.04);
		for (let index = 0; index < 24; index++)
		{
			const x = this.random(size);
			const y = this.random(size);
			context.fillStyle = index % 2 === 0 ?
				'rgba(37,34,30,.12)' : 'rgba(224,211,185,.11)';
			context.beginPath();
			context.ellipse(x, y, 3 + this.random(22), 2 + this.random(11), this.random(3), 0, Math.PI * 2);
			context.fill();
		}
		return canvas;
	}

	private drawFacade(size: number, tier: GraphicsTier): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		const plaster = context.createLinearGradient(0, 0, 0, size);
		plaster.addColorStop(0, '#a08f78');
		plaster.addColorStop(0.7, '#92806b');
		plaster.addColorStop(1, '#756351');
		context.fillStyle = plaster;
		context.fillRect(0, 0, size, size);
		this.drawAggregate(
			context,
			size,
			tier === 'Ultra PBR Mode' ? 2200 : 1400,
			'#d9c4a4',
			'rgba(38,33,28,.15)'
		);
		const columns = 2;
		const rows = 4;
		const cellWidth = size / columns;
		const cellHeight = size / rows;
		for (let row = 0; row < rows; row++)
		{
			for (let column = 0; column < columns; column++)
			{
				const x = column * cellWidth + cellWidth * 0.23;
				const y = row * cellHeight + cellHeight * 0.17;
				const width = cellWidth * 0.54;
				const height = cellHeight * 0.58;
				context.fillStyle = 'rgba(48,39,32,.64)';
				context.fillRect(x - 4, y - 4, width + 8, height + 8);
				context.fillStyle = '#655747';
				context.fillRect(x - 2, y - 2, width + 4, height + 4);
				const lit = (row * 7 + column * 11) % 13 === 0;
				const glass = context.createLinearGradient(x, y, x + width, y + height);
				glass.addColorStop(0, lit ? '#827760' : '#71818a');
				glass.addColorStop(0.48, '#4b5c63');
				glass.addColorStop(1, '#28363b');
				context.fillStyle = glass;
				context.fillRect(x, y, width, height);
				context.fillStyle = lit ?
					'rgba(208,170,113,.25)' : 'rgba(190,211,211,.2)';
				context.fillRect(x + width * 0.08, y + height * 0.08, width * 0.76, height * 0.045);
				context.fillStyle = 'rgba(30,34,35,.58)';
				context.fillRect(x + width * 0.48, y, Math.max(2, width * 0.035), height);
				context.fillRect(x, y + height * 0.72, width, Math.max(2, height * 0.035));
				context.fillStyle = 'rgba(222,207,181,.28)';
				context.fillRect(x - 5, y + height + 3, width + 10, Math.max(2, size * 0.007));
			}
		}
		context.fillStyle = 'rgba(47,37,29,.18)';
		context.fillRect(0, size * 0.94, size, size * 0.06);

		const streakCount = tier === 'Ultra PBR Mode' ? 24 : 14;
		for (let index = 0; index < streakCount; index++)
		{
			const x = 12 + this.random(Math.max(1, size - 24));
			const y = this.random(Math.floor(size * 0.62));
			const width = 1 + this.random(Math.max(2, Math.floor(size * 0.008)));
			const height = size * (0.08 + this.random(24) / 100);
			const stain = context.createLinearGradient(x, y, x + width, y + height);
			stain.addColorStop(0, 'rgba(47,37,29,.12)');
			stain.addColorStop(0.72, 'rgba(47,37,29,.06)');
			stain.addColorStop(1, 'rgba(47,37,29,0)');
			context.fillStyle = stain;
			context.fillRect(x, y, width, height);
		}

		context.globalAlpha = 0.42;
		context.strokeStyle = '#514437';
		context.lineWidth = Math.max(1, size * 0.0015);
		for (let index = 0; index < 8; index++)
		{
			const x = this.random(size);
			const y = size * (0.18 + this.random(66) / 100);
			context.beginPath();
			context.moveTo(x, y);
			context.lineTo(x + 2 + this.random(6), y + 3 + this.random(size * 0.07));
			context.stroke();
		}
		context.globalAlpha = 1;
		return canvas;
	}

	private drawTerracottaRoof(size: number): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		context.fillStyle = '#713e2e';
		context.fillRect(0, 0, size, size);
		this.drawAggregate(context, size, 1200, '#9d5a3b', 'rgba(45,28,23,.32)');
		const rows = 12;
		const columns = 10;
		const tileWidth = size / columns;
		const tileHeight = size / rows;
		for (let row = 0; row < rows; row++)
		{
			const offset = row % 2 === 0 ? 0 : tileWidth / 2;
			for (let column = -1; column < columns; column++)
			{
				const x = column * tileWidth + offset;
				const y = row * tileHeight;
				context.fillStyle = (row + column) % 3 === 0 ? '#79402d' : '#a75d3c';
				context.fillRect(x + 2, y + 2, tileWidth - 4, tileHeight - 4);
				context.strokeStyle = 'rgba(235,157,101,.36)';
				context.lineWidth = Math.max(1, size * 0.0014);
				context.beginPath();
				context.moveTo(x + tileWidth * 0.22, y + 3);
				context.lineTo(x + tileWidth * 0.22, y + tileHeight - 3);
				context.stroke();
				context.fillStyle = 'rgba(42,30,26,.2)';
				context.fillRect(x + 1, y + tileHeight - 4, tileWidth - 2, 3);
			}
		}
		return canvas;
	}

	private drawMetalRoof(size: number): HTMLCanvasElement
	{
		const canvas = this.createCanvas(size);
		const context = this.getContext(canvas);
		context.fillStyle = '#424b4d';
		context.fillRect(0, 0, size, size);
		this.drawAggregate(context, size, 900, '#758080', 'rgba(18,23,24,.24)');
		const ribWidth = size / 20;
		for (let x = 0; x < size; x += ribWidth)
		{
			context.fillStyle = 'rgba(13,20,22,.28)';
			context.fillRect(x, 0, ribWidth * 0.23, size);
			context.fillStyle = 'rgba(206,195,170,.2)';
			context.fillRect(x + ribWidth * 0.62, 0, ribWidth * 0.12, size);
		}
		for (let index = 0; index < 12; index++)
		{
			const x = this.random(size);
			const y = this.random(size);
			context.strokeStyle = index % 2 === 0 ?
				'rgba(151,74,45,.4)' : 'rgba(22,29,30,.3)';
			context.lineWidth = Math.max(3, size * 0.008);
			context.beginPath();
			context.moveTo(x, y);
			context.lineTo(x + 12 + this.random(80), y + 2 + this.random(24));
			context.stroke();
		}
		return canvas;
	}

	private drawAggregate(
		context: CanvasRenderingContext2D,
		size: number,
		count: number,
		lightColor: string,
		darkColor: string
	): void
	{
		for (let index = 0; index < count; index++)
		{
			context.fillStyle = index % 2 === 0 ? lightColor : darkColor;
			const width = 1 + this.random(3);
			const height = 1 + this.random(3);
			context.fillRect(this.random(size), this.random(size), width, height);
		}
	}

	private createCanvas(size: number): HTMLCanvasElement
	{
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;
		return canvas;
	}

	private getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D
	{
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create a Lagos surface texture canvas.');
		}
		return context;
	}

	private random(maximum: number): number
	{
		this.seed = (this.seed * 48271) % 2147483647;
		return this.seed % maximum;
	}

	private randomOffset(seed: number): number
	{
		return (Math.abs(seed * 48271) % 997) / 997;
	}
}
