export interface OfflineMapCoordinate
{
	lat: number;
	lon: number;
}

export interface OfflineMapMember
{
	type: string;
	role: string;
	geometry?: OfflineMapCoordinate[];
}

export interface OfflineMapElement
{
	type: string;
	id: number;
	tags?: { [key: string]: string };
	geometry?: OfflineMapCoordinate[];
	center?: OfflineMapCoordinate;
	lat?: number;
	lon?: number;
	members?: OfflineMapMember[];
}

export interface OfflineMapGroundTile
{
	chunkX: number;
	chunkZ: number;
	path: string;
}

export interface OfflineLagosMapPack
{
	district?: string;
	center?: { latitude: number; longitude: number };
	source?: string;
	groundTiles?: OfflineMapGroundTile[];
	elements: OfflineMapElement[];
}

export interface OfflineMapLocation
{
	streetName: string;
	landmarkName: string;
	streetDistanceMeters?: number;
	landmarkDistanceMeters?: number;
}

interface NearbyFeature
{
	element: OfflineMapElement;
	name: string;
	distanceMeters: number;
}

export class OfflineMapInspector
{
	private map: OfflineLagosMapPack;

	constructor(map: OfflineLagosMapPack)
	{
		if (!Array.isArray(map.elements))
		{
			throw new Error('Offline Lagos map packs must contain an elements array.');
		}
		this.map = map;
	}

	public findStreetsByName(name: string): OfflineMapElement[]
	{
		const query = this.normalize(name);
		if (query.length === 0)
		{
			return [];
		}
		return this.map.elements.filter((element) =>
			typeof element.tags?.highway === 'string' &&
			this.normalize(element.tags.name || element.tags.ref || '').indexOf(query) !== -1
		);
	}

	public findBuildingsByName(name: string): OfflineMapElement[]
	{
		const query = this.normalize(name);
		if (query.length === 0)
		{
			return [];
		}
		return this.map.elements.filter((element) =>
			(typeof element.tags?.building === 'string' ||
				typeof element.tags?.amenity === 'string') &&
			this.normalize(element.tags.name || '').indexOf(query) !== -1
		);
	}

	public findByName(name: string): OfflineMapElement[]
	{
		const query = this.normalize(name);
		if (query.length === 0)
		{
			return [];
		}
		return this.map.elements.filter((element) =>
		{
			const tags = element.tags;
			if (tags === undefined)
			{
				return false;
			}
			return this.normalize(
				[
					tags.name,
					tags.ref,
					tags['addr:street'],
					tags['addr:housenumber']
				].filter((value) => typeof value === 'string').join(' ')
			).indexOf(query) !== -1;
		});
	}

	public inspectCoordinates(
		latitude: number,
		longitude: number,
		maxStreetDistanceMeters: number = 250,
		maxLandmarkDistanceMeters: number = 450
	): OfflineMapLocation
	{
		const street = this.findNearestStreet(latitude, longitude);
		const landmark = this.findNearestLandmark(latitude, longitude);
		return {
			streetName: street !== undefined && street.distanceMeters <= maxStreetDistanceMeters ?
				street.name :
				'Unnamed street',
			landmarkName: landmark !== undefined &&
				landmark.distanceMeters <= maxLandmarkDistanceMeters ?
				landmark.name :
				'No named landmark nearby',
			streetDistanceMeters: street === undefined ? undefined : street.distanceMeters,
			landmarkDistanceMeters: landmark === undefined ? undefined : landmark.distanceMeters
		};
	}

	public inspectWorldPosition(x: number, z: number): OfflineMapLocation
	{
		const center = this.map.center;
		if (center === undefined)
		{
			return {
				streetName: 'Unnamed street',
				landmarkName: 'No named landmark nearby'
			};
		}
		const latitude = center.latitude + (64 - z) / 111320;
		const longitude = center.longitude +
			(x - 64) / (111320 * Math.cos(center.latitude * Math.PI / 180));
		return this.inspectCoordinates(latitude, longitude);
	}

	private findNearestStreet(latitude: number, longitude: number): NearbyFeature | undefined
	{
		let nearest: NearbyFeature;
		this.map.elements.forEach((element) =>
		{
			const tags = element.tags;
			const points = this.getGeometry(element);
			if (tags === undefined || typeof tags.highway !== 'string' || points.length < 2)
			{
				return;
			}
			const name = tags.name || tags.ref;
			if (typeof name !== 'string' || name.trim().length === 0)
			{
				return;
			}
			const distanceMeters = this.distanceToGeometry(latitude, longitude, points);
			if (nearest === undefined || distanceMeters < nearest.distanceMeters)
			{
				nearest = { element, name, distanceMeters };
			}
		});
		return nearest;
	}

	private findNearestLandmark(latitude: number, longitude: number): NearbyFeature | undefined
	{
		let nearest: NearbyFeature;
		this.map.elements.forEach((element) =>
		{
			const tags = element.tags;
			if (tags === undefined || typeof tags.name !== 'string' ||
				(typeof tags.building !== 'string' && typeof tags.amenity !== 'string' &&
					typeof tags.leisure !== 'string' && typeof tags.tourism !== 'string' &&
					typeof tags.shop !== 'string'))
			{
				return;
			}
			const point = this.getCenter(element);
			if (point === undefined)
			{
				return;
			}
			const distanceMeters = this.distanceBetween(latitude, longitude, point.lat, point.lon);
			if (nearest === undefined || distanceMeters < nearest.distanceMeters)
			{
				nearest = { element, name: tags.name, distanceMeters };
			}
		});
		return nearest;
	}

	private getGeometry(element: OfflineMapElement): OfflineMapCoordinate[]
	{
		if (element.geometry !== undefined && element.geometry.length > 0)
		{
			return element.geometry;
		}
		if (element.members !== undefined)
		{
			const outer = element.members.filter((member) =>
				member.role === 'outer' && member.geometry !== undefined
			);
			if (outer.length > 0)
			{
				return outer[0].geometry || [];
			}
		}
		return [];
	}

	private getCenter(element: OfflineMapElement): OfflineMapCoordinate | undefined
	{
		if (element.center !== undefined)
		{
			return element.center;
		}
		if (typeof element.lat === 'number' && typeof element.lon === 'number')
		{
			return { lat: element.lat, lon: element.lon };
		}
		const points = this.getGeometry(element);
		if (points.length === 0)
		{
			return undefined;
		}
		let latitude = 0;
		let longitude = 0;
		points.forEach((point) =>
		{
			latitude += point.lat;
			longitude += point.lon;
		});
		return { lat: latitude / points.length, lon: longitude / points.length };
	}

	private distanceToGeometry(
		latitude: number,
		longitude: number,
		points: OfflineMapCoordinate[]
	): number
	{
		const longitudeScale = 111320 * Math.cos(latitude * Math.PI / 180);
		const localPoints = points.map((point) => ({
			x: (point.lon - longitude) * longitudeScale,
			y: (point.lat - latitude) * 111320
		}));
		let nearest = Number.POSITIVE_INFINITY;
		for (let index = 1; index < localPoints.length; index++)
		{
			const start = localPoints[index - 1];
			const end = localPoints[index];
			const dx = end.x - start.x;
			const dy = end.y - start.y;
			const lengthSquared = dx * dx + dy * dy;
			const projection = lengthSquared === 0 ? 0 :
				Math.max(0, Math.min(1, -(start.x * dx + start.y * dy) / lengthSquared));
			const x = start.x + projection * dx;
			const y = start.y + projection * dy;
			nearest = Math.min(nearest, Math.sqrt(x * x + y * y));
		}
		return nearest;
	}

	private distanceBetween(
		latitudeA: number,
		longitudeA: number,
		latitudeB: number,
		longitudeB: number
	): number
	{
		const longitudeScale = 111320 * Math.cos(latitudeA * Math.PI / 180);
		const east = (longitudeB - longitudeA) * longitudeScale;
		const north = (latitudeB - latitudeA) * 111320;
		return Math.sqrt(east * east + north * north);
	}

	private normalize(value: string): string
	{
		return value.trim().toLocaleLowerCase();
	}
}
