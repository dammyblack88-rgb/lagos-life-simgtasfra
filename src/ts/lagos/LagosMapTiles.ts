export interface GeographicBounds
{
	minLatitude: number;
	maxLatitude: number;
	minLongitude: number;
	maxLongitude: number;
}

export interface SatelliteMosaic
{
	canvas: HTMLCanvasElement;
	loadedTiles: number;
	totalTiles: number;
}

interface TileCoordinate
{
	x: number;
	y: number;
	zoom: number;
	url: string;
}

interface TileRange
{
	zoom: number;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}

export class LagosMapTiles
{
	private static readonly cacheName: string = 'one-world-open-map-tiles-v1';
	private static readonly imageryEndpoint: string =
		'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
	private static readonly elevationEndpoint: string =
		'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/';
	private static imagePromises: { [url: string]: Promise<HTMLImageElement> } = {};
	private static elevationPixels: { [url: string]: Uint8ClampedArray } = {};
	private static cachePromise: Promise<Cache | undefined>;

	public static loadSatelliteMosaic(
		bounds: GeographicBounds,
		width: number,
		height: number,
		maxTiles: number = 20
	): Promise<SatelliteMosaic>
	{
		if (!this.isValidBounds(bounds) || width <= 0 || height <= 0)
		{
			return Promise.reject(new Error('Satellite imagery requires valid geographic bounds and dimensions.'));
		}

		const range = this.getTileRange(bounds, 16, maxTiles);
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			return Promise.reject(new Error('Unable to create a satellite imagery canvas.'));
		}

		const tiles = this.getTiles(range, false);
		let loadedTiles = 0;
		let failedTiles = 0;
		const requests = tiles.map((tile) =>
			this.loadImage(tile.url).then((image) =>
			{
				const tileBounds = this.getTileBounds(tile);
				const left = (tileBounds.west - bounds.minLongitude) /
					(bounds.maxLongitude - bounds.minLongitude) * width;
				const right = (tileBounds.east - bounds.minLongitude) /
					(bounds.maxLongitude - bounds.minLongitude) * width;
				const top = (bounds.maxLatitude - tileBounds.north) /
					(bounds.maxLatitude - bounds.minLatitude) * height;
				const bottom = (bounds.maxLatitude - tileBounds.south) /
					(bounds.maxLatitude - bounds.minLatitude) * height;
				context.drawImage(image, left, top, right - left, bottom - top);
				loadedTiles++;
			}).catch(() =>
			{
				failedTiles++;
			})
		);

		return Promise.all(requests).then(() =>
		{
			if (failedTiles > 0)
			{
				console.warn('Some free satellite tiles were unavailable; the map keeps its vector fallback.');
			}
			return { canvas, loadedTiles, totalTiles: tiles.length };
		});
	}

	public static loadElevationGrid(
		bounds: GeographicBounds,
		segments: number,
		reference: { latitude: number; longitude: number }
	): Promise<Float32Array>
	{
		if (!this.isValidBounds(bounds) || !Number.isInteger(segments) || segments < 1 ||
			!Number.isFinite(reference.latitude) || !Number.isFinite(reference.longitude))
		{
			return Promise.reject(new Error('Elevation sampling requires valid bounds, grid segments, and reference coordinates.'));
		}

		const range = this.getTileRange(bounds, 13, 8);
		const tiles = this.getTiles(range, true);
		const referenceTile = this.getTile(reference.latitude, reference.longitude, range.zoom, true);
		if (!tiles.some((tile) => tile.url === referenceTile.url))
		{
			tiles.push(referenceTile);
		}

		const images: { [url: string]: HTMLImageElement } = {};
		return Promise.all(tiles.map((tile) =>
			this.loadImage(tile.url).then((image) =>
			{
				images[tile.url] = image;
			})
		)).then(() =>
		{
			const referenceHeight = this.sampleElevation(
				images[referenceTile.url],
				referenceTile,
				reference.longitude,
				reference.latitude
			);
			const columns = segments + 1;
			const samples = new Float32Array(columns * columns);
			for (let row = 0; row < columns; row++)
			{
				const latitude = bounds.maxLatitude -
					row / segments * (bounds.maxLatitude - bounds.minLatitude);
				for (let column = 0; column < columns; column++)
				{
					const longitude = bounds.minLongitude +
						column / segments * (bounds.maxLongitude - bounds.minLongitude);
					const tile = this.getTile(latitude, longitude, range.zoom, true);
					const image = images[tile.url];
					if (image === undefined)
					{
						throw new Error('An elevation tile was not available for a terrain sample.');
					}
					samples[row * columns + column] =
						this.sampleElevation(image, tile, longitude, latitude) - referenceHeight;
				}
			}
			return samples;
		});
	}

	private static isValidBounds(bounds: GeographicBounds): boolean
	{
		return Number.isFinite(bounds.minLatitude) &&
			Number.isFinite(bounds.maxLatitude) &&
			Number.isFinite(bounds.minLongitude) &&
			Number.isFinite(bounds.maxLongitude) &&
			bounds.minLatitude < bounds.maxLatitude &&
			bounds.minLongitude < bounds.maxLongitude;
	}

	private static getTileRange(
		bounds: GeographicBounds,
		preferredZoom: number,
		maxTiles: number
	): TileRange
	{
		let zoom = preferredZoom;
		let range: TileRange;
		do
		{
			range = this.rangeAtZoom(bounds, zoom);
			const count = (range.maxX - range.minX + 1) * (range.maxY - range.minY + 1);
			if (count <= maxTiles || zoom === 0)
			{
				return range;
			}
			zoom--;
		}
		while (zoom >= 0);
		return range;
	}

	private static rangeAtZoom(bounds: GeographicBounds, zoom: number): TileRange
	{
		const northWest = this.tileIndex(bounds.maxLatitude, bounds.minLongitude, zoom);
		const southEast = this.tileIndex(bounds.minLatitude, bounds.maxLongitude, zoom);
		return {
			zoom,
			minX: Math.min(northWest.x, southEast.x),
			maxX: Math.max(northWest.x, southEast.x),
			minY: Math.min(northWest.y, southEast.y),
			maxY: Math.max(northWest.y, southEast.y)
		};
	}

	private static getTiles(range: TileRange, elevation: boolean): TileCoordinate[]
	{
		const tiles: TileCoordinate[] = [];
		for (let y = range.minY; y <= range.maxY; y++)
		{
			for (let x = range.minX; x <= range.maxX; x++)
			{
				tiles.push({
					x,
					y,
					zoom: range.zoom,
					url: this.getTileUrl(x, y, range.zoom, elevation)
				});
			}
		}
		return tiles;
	}

	private static getTile(
		latitude: number,
		longitude: number,
		zoom: number,
		elevation: boolean
	): TileCoordinate
	{
		const index = this.tileIndex(latitude, longitude, zoom);
		return {
			x: index.x,
			y: index.y,
			zoom,
			url: this.getTileUrl(index.x, index.y, zoom, elevation)
		};
	}

	private static tileIndex(
		latitude: number,
		longitude: number,
		zoom: number
	): { x: number; y: number }
	{
		const latitudeLimit = 85.05112878;
		const clampedLatitude = Math.max(-latitudeLimit, Math.min(latitudeLimit, latitude));
		const scale = Math.pow(2, zoom);
		const latitudeRadians = clampedLatitude * Math.PI / 180;
		return {
			x: Math.max(0, Math.min(scale - 1, Math.floor((longitude + 180) / 360 * scale))),
			y: Math.max(0, Math.min(scale - 1, Math.floor(
				(1 - Math.log(Math.tan(latitudeRadians) + 1 / Math.cos(latitudeRadians)) /
					Math.PI) / 2 * scale
			)))
		};
	}

	private static getTileUrl(x: number, y: number, zoom: number, elevation: boolean): string
	{
		return elevation ?
			this.elevationEndpoint + zoom + '/' + x + '/' + y + '.png' :
			this.imageryEndpoint + zoom + '/' + y + '/' + x;
	}

	private static getTileBounds(tile: TileCoordinate): {
		west: number;
		east: number;
		north: number;
		south: number;
	}
	{
		const scale = Math.pow(2, tile.zoom);
		const longitude = (x: number): number => x / scale * 360 - 180;
		const latitude = (y: number): number =>
			(2 * Math.atan(Math.exp(Math.PI * (1 - 2 * y / scale))) -
				Math.PI / 2) * 180 / Math.PI;
		return {
			west: longitude(tile.x),
			east: longitude(tile.x + 1),
			north: latitude(tile.y),
			south: latitude(tile.y + 1)
		};
	}

	private static sampleElevation(
		image: HTMLImageElement,
		tile: TileCoordinate,
		longitude: number,
		latitude: number
	): number
	{
		const pixels = this.getElevationPixels(image, tile.url);
		const scale = Math.pow(2, tile.zoom);
		const latitudeRadians = Math.max(-85.05112878, Math.min(85.05112878, latitude)) *
			Math.PI / 180;
		const tileX = (longitude + 180) / 360 * scale;
		const tileY = (1 - Math.log(Math.tan(latitudeRadians) + 1 / Math.cos(latitudeRadians)) /
			Math.PI) / 2 * scale;
		const pixelX = Math.max(0, Math.min(255, (tileX - tile.x) * 255));
		const pixelY = Math.max(0, Math.min(255, (tileY - tile.y) * 255));
		const x0 = Math.floor(pixelX);
		const y0 = Math.floor(pixelY);
		const x1 = Math.min(255, x0 + 1);
		const y1 = Math.min(255, y0 + 1);
		const tx = pixelX - x0;
		const ty = pixelY - y0;
		const top = this.decodeTerrarium(pixels, x0, y0) * (1 - tx) +
			this.decodeTerrarium(pixels, x1, y0) * tx;
		const bottom = this.decodeTerrarium(pixels, x0, y1) * (1 - tx) +
			this.decodeTerrarium(pixels, x1, y1) * tx;
		return top * (1 - ty) + bottom * ty;
	}

	private static decodeTerrarium(pixels: Uint8ClampedArray, x: number, y: number): number
	{
		const offset = (y * 256 + x) * 4;
		return pixels[offset] * 256 + pixels[offset + 1] +
			pixels[offset + 2] / 256 - 32768;
	}

	private static getElevationPixels(image: HTMLImageElement, url: string): Uint8ClampedArray
	{
		const cached = this.elevationPixels[url];
		if (cached !== undefined)
		{
			return cached;
		}
		const canvas = document.createElement('canvas');
		canvas.width = 256;
		canvas.height = 256;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to read an elevation tile.');
		}
		context.drawImage(image, 0, 0, 256, 256);
		const pixels = context.getImageData(0, 0, 256, 256).data;
		this.elevationPixels[url] = pixels;
		return pixels;
	}

	private static loadImage(url: string): Promise<HTMLImageElement>
	{
		const pending = this.imagePromises[url];
		if (pending !== undefined)
		{
			return pending;
		}
		const request = this.getCache().then((cache) =>
		{
			if (cache === undefined)
			{
				return fetch(url, { mode: 'cors', cache: 'force-cache' });
			}
			return cache.match(url).then((cached) =>
			{
				if (cached !== undefined)
				{
					return cached;
				}
				return fetch(url, { mode: 'cors', cache: 'force-cache' }).then((response) =>
				{
					if (!response.ok)
					{
						throw new Error('HTTP ' + response.status + ' loading open map tile.');
					}
					cache.put(url, response.clone()).catch((error: Error) =>
						console.warn('Open map tile could not be persisted for offline use.', error)
					);
					return response;
				});
			});
		}).then((response) =>
		{
			if (!response.ok)
			{
				throw new Error('HTTP ' + response.status + ' loading open map tile.');
			}
			return response.blob();
		}).then((blob) => new Promise<HTMLImageElement>((resolve, reject) =>
		{
			const image = new Image();
			const objectUrl = URL.createObjectURL(blob);
			image.onload = () =>
			{
				URL.revokeObjectURL(objectUrl);
				resolve(image);
			};
			image.onerror = () =>
			{
				URL.revokeObjectURL(objectUrl);
				reject(new Error('Open map tile image could not be decoded.'));
			};
			image.src = objectUrl;
		})).then((image) =>
		{
			this.trimMemoryCache();
			return image;
		}).catch((error: Error) =>
		{
			delete this.imagePromises[url];
			throw error;
		});
		this.imagePromises[url] = request;
		return request;
	}

	private static getCache(): Promise<Cache | undefined>
	{
		if (this.cachePromise !== undefined)
		{
			return this.cachePromise;
		}
		if (typeof caches === 'undefined')
		{
			this.cachePromise = Promise.resolve(undefined);
			return this.cachePromise;
		}
		this.cachePromise = caches.open(this.cacheName).then((cache) => cache).catch((error: Error) =>
		{
			console.warn('Persistent browser tile cache is unavailable; using the browser HTTP cache.', error);
			return undefined;
		});
		return this.cachePromise;
	}

	private static trimMemoryCache(): void
	{
		const keys = Object.keys(this.imagePromises);
		if (keys.length > 96)
		{
			keys.slice(0, keys.length - 96).forEach((key) =>
			{
				delete this.imagePromises[key];
				delete this.elevationPixels[key];
			});
		}
	}
}
