import { LagosDistrict } from '../lagos/RealLagosChunkBuilder';
import { LagosOSMData } from '../lagos/RealLagosChunkBuilder';
import { LagosMapTiles, SatelliteMosaic } from '../lagos/LagosMapTiles';
import { LagosPollingUnit } from './LagosElectionSystem';

export interface LagosWaypoint
{
	latitude: number;
	longitude: number;
	district: LagosDistrict;
}

export interface LagosMapFrameActions
{
	canOpen(): boolean;
	setPaused(paused: boolean): void;
	getPlayerPosition(): { x: number; z: number };
	setWaypoint(waypoint: LagosWaypoint | undefined): void;
	getPollingUnits(): LagosPollingUnit[];
	travelToDistrict(district: LagosDistrict, fareNgn: number): boolean;
}

interface MapBounds
{
	minLatitude: number;
	maxLatitude: number;
	minLongitude: number;
	maxLongitude: number;
}

const districts: Array<{ id: LagosDistrict; name: string }> = [
	{ id: 'maryland', name: 'Maryland' },
	{ id: 'oshodi', name: 'Oshodi' },
	{ id: 'surulere', name: 'Surulere' },
	{ id: 'third_mainland_bridge', name: 'Third Mainland Bridge' }
];

const districtCenters: { [district: string]: { latitude: number; longitude: number } } = {
	oshodi: { latitude: 6.5568, longitude: 3.3488 },
	maryland: { latitude: 6.5712865, longitude: 3.3645255 },
	surulere: { latitude: 6.4972, longitude: 3.3614 },
	third_mainland_bridge: { latitude: 6.4955, longitude: 3.3985 }
};

function isMapFrameRecord(value: unknown): value is { [key: string]: unknown }
{
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function convertMapRoadFeature(feature: unknown): LagosOSMData['elements'][number] | undefined
{
	if (!isMapFrameRecord(feature) || !isMapFrameRecord(feature.properties) ||
		!isMapFrameRecord(feature.geometry) || feature.geometry.type !== 'LineString')
	{
		return undefined;
	}

	const properties = feature.properties;
	const coordinates = feature.geometry.coordinates;
	if (properties.element !== 'way' || typeof properties.id !== 'number' ||
		!Number.isFinite(properties.id) || typeof properties.highway !== 'string' ||
		!Array.isArray(coordinates))
	{
		return undefined;
	}

	const geometry = coordinates.filter((coordinate: unknown): coordinate is number[] =>
		Array.isArray(coordinate) && coordinate.length >= 2 &&
		typeof coordinate[0] === 'number' && Number.isFinite(coordinate[0]) &&
		typeof coordinate[1] === 'number' && Number.isFinite(coordinate[1])
	).map((coordinate: number[]) => ({
		lat: coordinate[1],
		lon: coordinate[0]
	}));
	if (geometry.length < 2)
	{
		return undefined;
	}

	const tags: { [key: string]: string } = {};
	Object.keys(properties).forEach((key) =>
	{
		const value = properties[key];
		if (typeof value === 'string' || typeof value === 'number')
		{
			tags[key] = String(value);
		}
	});

	return {
		type: 'way',
		id: properties.id,
		tags,
		geometry
	};
}

export class LagosMapFrame
{
	private actions: LagosMapFrameActions;
	private currentDistrict: LagosDistrict;
	private activeDistrict: LagosDistrict;
	private overlay: HTMLDivElement;
	private mapCanvas: HTMLCanvasElement;
	private context: CanvasRenderingContext2D;
	private status: HTMLDivElement;
	private waypointLabel: HTMLDivElement;
	private attribution: HTMLDivElement;
	private satelliteToggle: HTMLButtonElement;
	private travelButton: HTMLButtonElement;
	private districtButtons: HTMLButtonElement[] = [];
	private mapCache: { [district: string]: LagosOSMData } = {};
	private satelliteMosaics: { [district: string]: SatelliteMosaic } = {};
	private satelliteRequests: { [district: string]: boolean } = {};
	private satelliteFailures: { [district: string]: boolean } = {};
	private bounds: MapBounds;
	private active: boolean = false;
	private loadingDistrict: LagosDistrict;
	private waypoint: LagosWaypoint;
	private viewMode: 'vector' | 'satellite' = 'vector';

	constructor(currentDistrict: LagosDistrict, actions: LagosMapFrameActions)
	{
		this.currentDistrict = currentDistrict;
		this.activeDistrict = currentDistrict;
		this.actions = actions;
		this.overlay = document.createElement('div');
		this.overlay.style.cssText =
			'position:fixed;inset:0;z-index:15900;display:none;padding:clamp(12px,3vw,34px);' +
			'box-sizing:border-box;color:#f4f1e8;font:13px/1.4 Arial,sans-serif;' +
			'background:radial-gradient(ellipse at 50% 8%,rgba(35,67,72,.72),rgba(5,10,13,.96) 76%)';

		const frame = document.createElement('section');
		frame.style.cssText =
			'height:100%;display:flex;flex-direction:column;gap:12px;padding:clamp(14px,2.4vw,26px);' +
			'box-sizing:border-box;border:1px solid rgba(231,202,122,.3);border-radius:22px;' +
			'background:rgba(9,16,19,.78);box-shadow:0 26px 90px rgba(0,0,0,.48)';
		const header = document.createElement('div');
		header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px';
		const titleGroup = document.createElement('div');
		const eyebrow = document.createElement('div');
		eyebrow.textContent = 'LAGOS FIELD MAP  /  OFFLINE GPS';
		eyebrow.style.cssText = 'color:#edcf7f;font-size:10px;font-weight:700;letter-spacing:1.6px';
		const title = document.createElement('h2');
		title.textContent = 'Find your way through Lagos.';
		title.style.cssText = 'margin:4px 0 0;font-size:clamp(19px,3vw,28px)';
		titleGroup.appendChild(eyebrow);
		titleGroup.appendChild(title);
		const close = this.makeButton('CLOSE  ·  M / ESC', () => this.close());
		const headerActions = document.createElement('div');
		headerActions.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';
		this.satelliteToggle = this.makeButton('SATELLITE VIEW', () =>
		{
			this.viewMode = this.viewMode === 'vector' ? 'satellite' : 'vector';
			if (this.viewMode === 'satellite')
			{
				delete this.satelliteFailures[this.activeDistrict];
			}
			this.updateViewControls();
			this.updateStatusForView();
			this.draw();
		});
		headerActions.appendChild(this.satelliteToggle);
		headerActions.appendChild(close);
		header.appendChild(titleGroup);
		header.appendChild(headerActions);
		frame.appendChild(header);

		const tabs = document.createElement('div');
		tabs.style.cssText = 'display:flex;flex-wrap:wrap;gap:7px';
		districts.forEach((district) =>
		{
			const button = this.makeButton(district.name, () => this.selectDistrict(district.id));
			button.dataset.district = district.id;
			this.districtButtons.push(button);
			tabs.appendChild(button);
		});
		frame.appendChild(tabs);

		this.mapCanvas = document.createElement('canvas');
		this.mapCanvas.style.cssText =
			'display:block;flex:1;min-height:180px;width:100%;border:1px solid rgba(255,255,255,.12);' +
			'border-radius:14px;background:#111b1c;cursor:crosshair;touch-action:manipulation';
		this.context = this.mapCanvas.getContext('2d');
		if (this.context === null)
		{
			throw new Error('Unable to create the Lagos offline map canvas.');
		}
		this.mapCanvas.addEventListener('click', (event) => this.setWaypointFromClick(event));
		frame.appendChild(this.mapCanvas);

		const footer = document.createElement('div');
		footer.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap';
		this.status = document.createElement('div');
		this.status.style.color = '#c9d2ce';
		this.waypointLabel = document.createElement('div');
		this.waypointLabel.style.cssText = 'color:#f0d48b;font-variant-numeric:tabular-nums';
		const clearWaypoint = this.makeButton('CLEAR WAYPOINT', () =>
		{
			this.waypoint = undefined;
			this.actions.setWaypoint(undefined);
			this.updateWaypointLabel();
			this.draw();
		});
		this.travelButton = this.makeButton('TRAVEL HERE  ·  ₦1,500', () => this.travel());
		footer.appendChild(this.status);
		footer.appendChild(this.waypointLabel);
		footer.appendChild(clearWaypoint);
		footer.appendChild(this.travelButton);
		frame.appendChild(footer);
		this.attribution = document.createElement('div');
		this.attribution.textContent =
			'Imagery: Esri, Maxar, Earthstar Geographics · Terrain elevation: AWS Terrain Tiles / Mapzen · © OpenStreetMap contributors';
		this.attribution.style.cssText =
			'display:none;color:rgba(220,226,217,.68);font-size:10px;line-height:1.35';
		frame.appendChild(this.attribution);
		this.overlay.appendChild(frame);
		document.body.appendChild(this.overlay);
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
		window.addEventListener('resize', () => this.resize(), false);
		this.updateWaypointLabel();
		this.updateViewControls();
	}

	public isOpen(): boolean
	{
		return this.active;
	}

	public show(): void
	{
		if (!this.active && this.actions.canOpen())
		{
			this.open();
		}
	}

	public getWaypointWorldPosition(): { x: number; z: number } | undefined
	{
		if (this.waypoint === undefined)
		{
			return undefined;
		}
		const center = districtCenters[this.currentDistrict];
		const metersPerDegree = 111320;
		return {
			x: 64 + (this.waypoint.longitude - center.longitude) *
				metersPerDegree * Math.cos(center.latitude * Math.PI / 180),
			z: 64 + (center.latitude - this.waypoint.latitude) * metersPerDegree
		};
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (event.repeat || this.isTypingTarget(event.target))
		{
			return;
		}
		if (event.code === 'Escape' && this.active)
		{
			event.preventDefault();
			event.stopPropagation();
			this.close();
			return;
		}
		if (event.code !== 'KeyM')
		{
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		if (this.active)
		{
			this.close();
		}
		else if (this.actions.canOpen())
		{
			this.open();
		}
	}

	private open(): void
	{
		this.active = true;
		this.activeDistrict = this.currentDistrict;
		this.overlay.style.display = 'block';
		this.actions.setPaused(true);
		this.updateDistrictButtons();
		this.updateTravelButton();
		this.resize();
		this.loadDistrict(this.activeDistrict);
	}

	private close(): void
	{
		if (!this.active)
		{
			return;
		}
		this.active = false;
		this.overlay.style.display = 'none';
		this.actions.setPaused(false);
	}

	private selectDistrict(district: LagosDistrict): void
	{
		this.activeDistrict = district;
		this.updateDistrictButtons();
		this.updateTravelButton();
		this.loadDistrict(district);
	}

	private loadDistrict(district: LagosDistrict): void
	{
		this.loadingDistrict = district;
		const cached = this.mapCache[district];
		if (cached !== undefined)
		{
			this.setMapData(cached);
			return;
		}
		this.status.textContent = 'Loading local ' + this.getDistrictName(district) + ' map…';
		const paths = [
			'/build/assets/map-data/' + district + '/map.json',
			'/build/assets/lagos/osm/' + district + '.json',
			'/public/data/lagos/osm/' + district + '.json'
		];
		const loadAt = (index: number): Promise<LagosOSMData> =>
			fetch(paths[index]).then((response) =>
			{
				if (!response.ok)
				{
					throw new Error('HTTP ' + response.status + ' loading ' + district + ' offline map.');
				}
				return response.json();
			}).then((data: unknown) =>
			{
				if (typeof data !== 'object' || data === null ||
					!Array.isArray((data as LagosOSMData).elements) ||
					typeof (data as LagosOSMData).source !== 'string' ||
					(data as LagosOSMData).source.indexOf('openstreetmap-') !== 0)
				{
					throw new Error('The saved ' + district + ' map is not a verified offline OSM pack.');
				}
				return data as LagosOSMData;
			}).catch((error: Error) =>
			{
				if (index + 1 < paths.length)
				{
					return loadAt(index + 1);
				}
				throw error;
			});
		this.loadVerifiedMapPack(district).catch(() => loadAt(0)).then((data) =>
		{
			this.mapCache[district] = data;
			if (this.active && this.loadingDistrict === district)
			{
				this.setMapData(data);
			}
		}).catch((error: Error) =>
		{
			console.error('Unable to load the ' + district + ' offline map.', error);
			this.status.textContent = this.getDistrictName(district) + ' offline map is unavailable.';
		});
	}

	private loadVerifiedMapPack(district: LagosDistrict): Promise<LagosOSMData>
	{
		return fetch('/map_packs/manifest.json').then((response) =>
		{
			if (!response.ok)
			{
				throw new Error('HTTP ' + response.status + ' loading the local OSM map manifest.');
			}
			return response.json();
		}).then((value: unknown) =>
		{
			if (!isMapFrameRecord(value) || value.data_source !== 'osm_verified' ||
				typeof value.attribution !== 'string' ||
				value.attribution.indexOf('OpenStreetMap') === -1 ||
				typeof value.license !== 'string' ||
				value.license.indexOf('ODbL') === -1 ||
				!isMapFrameRecord(value.districts) ||
				!isMapFrameRecord(value.districts[district]))
			{
				throw new Error('The local map manifest is not verified OSM/ODbL data.');
			}

			const entry = value.districts[district] as { [key: string]: unknown };
			const center = entry.center;
			if (!isMapFrameRecord(center) ||
				typeof center.latitude !== 'number' || !Number.isFinite(center.latitude) ||
				typeof center.longitude !== 'number' || !Number.isFinite(center.longitude))
			{
				throw new Error('The local ' + district + ' OSM map pack has no valid center.');
			}
			const latitude = center.latitude;
			const longitude = center.longitude;

			const path = district === 'third_mainland_bridge' ?
				'/map_packs/third_mainland_bridge.playable.geojson' :
				'/map_packs/' + district + '.geojson';
			return fetch(path).then((response) =>
			{
				if (!response.ok)
				{
					throw new Error('HTTP ' + response.status + ' loading ' + district + ' OSM GeoJSON.');
				}
				return response.json();
			}).then((geoValue: unknown) =>
			{
				if (!isMapFrameRecord(geoValue) || geoValue.type !== 'FeatureCollection' ||
					!Array.isArray(geoValue.features))
				{
					throw new Error('The local ' + district + ' OSM data is not a GeoJSON feature collection.');
				}
				const elements = geoValue.features.map(convertMapRoadFeature).filter((element) =>
					element !== undefined
				);
				if (elements.length === 0)
				{
					throw new Error('The local ' + district + ' OSM pack contains no road geometry.');
				}
				return {
					district,
					center: {
						latitude,
						longitude
					},
					source: 'openstreetmap-map-packs',
					elements
				};
			});
		});
	}

	private setMapData(data: LagosOSMData): void
	{
		this.bounds = this.getBounds(data);
		this.updateStatusForView();
		this.resize();
		this.draw();
	}

	private getBounds(data: LagosOSMData): MapBounds
	{
		const bounds: MapBounds = {
			minLatitude: Number.POSITIVE_INFINITY,
			maxLatitude: Number.NEGATIVE_INFINITY,
			minLongitude: Number.POSITIVE_INFINITY,
			maxLongitude: Number.NEGATIVE_INFINITY
		};
		data.elements.forEach((element) =>
		{
			if (typeof element.tags?.highway !== 'string' ||
				!Array.isArray(element.geometry))
			{
				return;
			}
			element.geometry.forEach((point) =>
			{
				bounds.minLatitude = Math.min(bounds.minLatitude, point.lat);
				bounds.maxLatitude = Math.max(bounds.maxLatitude, point.lat);
				bounds.minLongitude = Math.min(bounds.minLongitude, point.lon);
				bounds.maxLongitude = Math.max(bounds.maxLongitude, point.lon);
			});
		});
		if (!Number.isFinite(bounds.minLatitude) || !Number.isFinite(bounds.minLongitude))
		{
			throw new Error('The offline map contains no road geometry.');
		}
		const latitudePadding = Math.max(0.001, (bounds.maxLatitude - bounds.minLatitude) * 0.06);
		const longitudePadding = Math.max(0.001, (bounds.maxLongitude - bounds.minLongitude) * 0.06);
		bounds.minLatitude -= latitudePadding;
		bounds.maxLatitude += latitudePadding;
		bounds.minLongitude -= longitudePadding;
		bounds.maxLongitude += longitudePadding;
		return bounds;
	}

	private draw(): void
	{
		if (this.bounds === undefined || !this.active)
		{
			return;
		}
		const data = this.mapCache[this.activeDistrict];
		if (data === undefined)
		{
			return;
		}
		const context = this.context;
		const width = this.mapCanvas.width;
		const height = this.mapCanvas.height;
		context.clearRect(0, 0, width, height);
		const gradient = context.createLinearGradient(0, 0, width, height);
		gradient.addColorStop(0, '#172527');
		gradient.addColorStop(1, '#101819');
		context.fillStyle = gradient;
		context.fillRect(0, 0, width, height);
		if (this.viewMode === 'satellite')
		{
			const mosaic = this.satelliteMosaics[this.activeDistrict];
			if (mosaic !== undefined && mosaic.loadedTiles > 0)
			{
				context.drawImage(mosaic.canvas, 0, 0, width, height);
			}
			else if (!this.satelliteFailures[this.activeDistrict])
			{
				this.loadSatelliteDistrict(this.activeDistrict, this.bounds);
			}
		}
		context.strokeStyle = 'rgba(255,255,255,.035)';
		context.lineWidth = 1;
		for (let x = 0; x < width; x += 44)
		{
			context.beginPath();
			context.moveTo(x, 0);
			context.lineTo(x, height);
			context.stroke();
		}
		for (let y = 0; y < height; y += 44)
		{
			context.beginPath();
			context.moveTo(0, y);
			context.lineTo(width, y);
			context.stroke();
		}
		const padding = 22;
		const drawPoint = (latitude: number, longitude: number): { x: number; y: number } =>
		{
			return {
				x: padding + (longitude - this.bounds.minLongitude) /
					(this.bounds.maxLongitude - this.bounds.minLongitude) * (width - padding * 2),
				y: padding + (this.bounds.maxLatitude - latitude) /
					(this.bounds.maxLatitude - this.bounds.minLatitude) * (height - padding * 2)
			};
		};
		data.elements.forEach((element) =>
		{
			if (typeof element.tags?.highway !== 'string' ||
				!Array.isArray(element.geometry) || element.geometry.length < 2)
			{
				return;
			}
			const highway = element.tags.highway;
			context.beginPath();
			element.geometry.forEach((point, index) =>
			{
				const screen = drawPoint(point.lat, point.lon);
				if (index === 0)
				{
					context.moveTo(screen.x, screen.y);
				}
				else
				{
					context.lineTo(screen.x, screen.y);
				}
			});
			context.strokeStyle = highway === 'motorway' || highway === 'trunk' ?
				'#e5bb57' : highway === 'primary' || highway === 'secondary' ?
					'#d1d5cc' : 'rgba(181,195,185,.62)';
			context.lineWidth = highway === 'motorway' || highway === 'trunk' ? 3.2 :
				highway === 'primary' || highway === 'secondary' ? 2.2 : 1.1;
			context.lineCap = 'round';
			context.lineJoin = 'round';
			context.stroke();
		});
		this.actions.getPollingUnits().filter((unit) =>
			unit.district === this.activeDistrict
		).forEach((unit) =>
		{
			this.drawMarker(
				drawPoint(unit.latitude, unit.longitude),
				'#71d9d4',
				'POLL SIM'
			);
		});
		if (this.waypoint !== undefined && this.waypoint.district === this.activeDistrict)
		{
			this.drawMarker(drawPoint(this.waypoint.latitude, this.waypoint.longitude), '#ff665b', 'GPS');
		}
		if (this.activeDistrict === this.currentDistrict)
		{
			const position = this.actions.getPlayerPosition();
			const center = districtCenters[this.currentDistrict];
			const playerLatitude = center.latitude - (position.z - 64) / 111320;
			const playerLongitude = center.longitude + (position.x - 64) /
				(111320 * Math.cos(center.latitude * Math.PI / 180));
			this.drawMarker(drawPoint(playerLatitude, playerLongitude), '#f5f0e8', 'YOU');
		}
	}

	private loadSatelliteDistrict(district: LagosDistrict, bounds: MapBounds): void
	{
		if (this.satelliteRequests[district])
		{
			return;
		}
		this.satelliteRequests[district] = true;
		this.status.textContent = this.getDistrictName(district) +
			' · loading free satellite imagery; vector roads remain available';
		LagosMapTiles.loadSatelliteMosaic(bounds, 768, 768).then((mosaic) =>
		{
			this.satelliteRequests[district] = false;
			if (mosaic.loadedTiles === 0)
			{
				this.satelliteFailures[district] = true;
				if (this.active && this.activeDistrict === district)
				{
					this.updateStatusForView();
					this.draw();
				}
				return;
			}
			this.satelliteMosaics[district] = mosaic;
			if (this.active && this.activeDistrict === district)
			{
				this.updateStatusForView();
				this.draw();
			}
		}).catch((error: Error) =>
		{
			this.satelliteRequests[district] = false;
			this.satelliteFailures[district] = true;
			console.warn('Unable to render satellite imagery for ' +
				this.getDistrictName(district) + '; retaining the vector map.', error);
			if (this.active && this.activeDistrict === district)
			{
				this.updateStatusForView();
				this.draw();
			}
		});
	}

	private updateViewControls(): void
	{
		this.satelliteToggle.textContent = this.viewMode === 'vector' ?
			'SATELLITE VIEW' : 'VECTOR MAP';
		this.satelliteToggle.style.borderColor = this.viewMode === 'satellite' ?
			'rgba(237,207,127,.72)' : 'rgba(255,255,255,.15)';
		this.attribution.style.display = this.viewMode === 'satellite' ? 'block' : 'none';
	}

	private updateStatusForView(): void
	{
		const districtName = this.getDistrictName(this.activeDistrict);
		if (this.viewMode === 'satellite')
		{
			const mosaic = this.satelliteMosaics[this.activeDistrict];
			if (mosaic !== undefined && mosaic.loadedTiles > 0)
			{
				this.status.textContent = districtName + ' · satellite imagery with local OSM roads' +
					(mosaic.loadedTiles < mosaic.totalTiles ? ' · some imagery tiles unavailable' : '') +
					' · © OpenStreetMap contributors · click to place a GPS waypoint';
				return;
			}
			if (this.satelliteFailures[this.activeDistrict])
			{
				this.status.textContent = districtName +
					' · satellite imagery unavailable; showing the offline vector map';
				return;
			}
			this.status.textContent = districtName +
				' · loading satellite imagery; click to place a GPS waypoint';
			return;
		}
		this.status.textContent = districtName +
			' · local OSM road network · © OpenStreetMap contributors · click to place a GPS waypoint';
	}

	private drawMarker(point: { x: number; y: number }, color: string, label: string): void
	{
		this.context.save();
		this.context.fillStyle = color;
		this.context.shadowColor = color;
		this.context.shadowBlur = 12;
		this.context.beginPath();
		this.context.arc(point.x, point.y, 6, 0, Math.PI * 2);
		this.context.fill();
		this.context.shadowBlur = 0;
		this.context.font = 'bold 9px Arial,sans-serif';
		this.context.fillText(label, point.x + 9, point.y - 7);
		this.context.restore();
	}

	private setWaypointFromClick(event: MouseEvent): void
	{
		if (this.bounds === undefined)
		{
			return;
		}
		const rect = this.mapCanvas.getBoundingClientRect();
		const x = (event.clientX - rect.left) / rect.width;
		const y = (event.clientY - rect.top) / rect.height;
		const latitude = this.bounds.maxLatitude -
			y * (this.bounds.maxLatitude - this.bounds.minLatitude);
		const longitude = this.bounds.minLongitude +
			x * (this.bounds.maxLongitude - this.bounds.minLongitude);
		this.waypoint = {
			latitude,
			longitude,
			district: this.activeDistrict
		};
		this.actions.setWaypoint(this.waypoint);
		this.updateWaypointLabel();
		this.draw();
	}

	private updateWaypointLabel(): void
	{
		this.waypointLabel.textContent = this.waypoint === undefined ?
			'GPS  ·  no waypoint set' :
			'GPS  ·  ' + this.getDistrictName(this.waypoint.district) + '  ' +
				this.waypoint.latitude.toFixed(5) + ', ' + this.waypoint.longitude.toFixed(5);
	}

	private updateDistrictButtons(): void
	{
		this.districtButtons.forEach((button) =>
		{
			const active = button.dataset.district === this.activeDistrict;
			button.style.background = active ? 'rgba(190,145,54,.34)' : 'rgba(255,255,255,.06)';
			button.style.borderColor = active ?
				'rgba(237,207,127,.72)' : 'rgba(255,255,255,.15)';
		});
	}

	private updateTravelButton(): void
	{
		const atActiveDistrict = this.activeDistrict === this.currentDistrict;
		this.travelButton.disabled = atActiveDistrict;
		this.travelButton.style.opacity = atActiveDistrict ? '0.48' : '1';
		this.travelButton.textContent = atActiveDistrict ?
			'YOU ARE HERE' :
			'TRAVEL HERE  ·  ₦1,500';
	}

	private travel(): void
	{
		if (this.activeDistrict === this.currentDistrict)
		{
			this.status.textContent = 'You are already in ' + this.getDistrictName(this.activeDistrict) + '.';
			return;
		}
		const destination = this.getDistrictName(this.activeDistrict);
		if (!window.confirm('Pay ₦1,500 to travel to ' + destination + '?'))
		{
			return;
		}
		if (!this.actions.travelToDistrict(this.activeDistrict, 1500))
		{
			this.status.textContent = 'You need ₦1,500 for transport to ' + destination + '.';
		}
	}

	private resize(): void
	{
		const rect = this.mapCanvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0)
		{
			return;
		}
		const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
		this.mapCanvas.width = Math.round(rect.width * ratio);
		this.mapCanvas.height = Math.round(rect.height * ratio);
		this.draw();
	}

	private getDistrictName(district: LagosDistrict): string
	{
		const entry = districts.filter((candidate) => candidate.id === district)[0];
		return entry === undefined ? district : entry.name;
	}

	private makeButton(label: string, action: () => void): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.cssText =
			'padding:9px 12px;color:#f5f0e8;background:rgba(255,255,255,.06);' +
			'border:1px solid rgba(255,255,255,.15);border-radius:9px;' +
			'font:700 10px Arial,sans-serif;letter-spacing:.5px;cursor:pointer';
		button.addEventListener('click', action);
		return button;
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null &&
			(element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
				element.tagName === 'SELECT' || element.isContentEditable);
	}
}
