import * as THREE from 'three';
import { Character } from '../characters/Character';
import { LagosCharacter } from '../characters/LagosCharacter';
import { ICharacterAI } from '../interfaces/ICharacterAI';
import { IUpdatable } from '../interfaces/IUpdatable';
import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { NigerianNeedsSystem } from '../lagos/simulation/NigerianNeedsSystem';
import { SmartObject } from '../lagos/simulation/SmartObject';
import {
	createLocomotionClips,
	createProceduralHuman,
	withRequiredCharacterAnimations
} from '../lagos/ProceduralHuman';
import { LagosRadarContact } from './LagosHUD';
import { Vehicle } from '../vehicles/Vehicle';
import { World } from './World';

type StreetActivityKind =
	'barber' | 'shop' | 'breakdown' | 'fight' | 'club' | 'fuel_station' |
	'chemist' | 'clinic';

interface StreetActivity
{
	id: string;
	kind: StreetActivityKind;
	position: THREE.Vector3;
	radius: number;
	prompt: string;
}

interface StreetFoodItem
{
	id: string;
	name: string;
	cost: number;
	hungerRestore: number;
	energyRestore: number;
	moodRestore: number;
	healthRestore: number;
}

const streetFoodItems: StreetFoodItem[] = [
	{
		id: 'soaked_garri',
		name: 'Soaked garri & groundnuts',
		cost: 150,
		hungerRestore: 22,
		energyRestore: 0,
		moodRestore: 0,
		healthRestore: 0
	},
	{
		id: 'bread_beans',
		name: 'Bread & beans',
		cost: 350,
		hungerRestore: 28,
		energyRestore: 0,
		moodRestore: 0,
		healthRestore: 0
	},
	{
		id: 'akara_agege_bread',
		name: 'Akara & Agege bread',
		cost: 400,
		hungerRestore: 34,
		energyRestore: 3,
		moodRestore: 5,
		healthRestore: 1
	},
	{
		id: 'moi_moi_beans',
		name: 'Moi-Moi & beans',
		cost: 500,
		hungerRestore: 42,
		energyRestore: 4,
		moodRestore: 5,
		healthRestore: 2
	},
	{
		id: 'suya',
		name: 'Suya wrap',
		cost: 650,
		hungerRestore: 34,
		energyRestore: 0,
		moodRestore: 0,
		healthRestore: 0
	},
	{
		id: 'jollof',
		name: 'Jollof rice',
		cost: 800,
		hungerRestore: 46,
		energyRestore: 0,
		moodRestore: 0,
		healthRestore: 0
	},
	{
		id: 'market_groceries',
		name: 'Market groceries',
		cost: 1500,
		hungerRestore: 55,
		energyRestore: 0,
		moodRestore: 0,
		healthRestore: 0
	},
	{
		id: 'energy_drink',
		name: 'Black Stallion Energy Drink · NEW KING IN TOWN!',
		cost: 450,
		hungerRestore: 0,
		energyRestore: 28,
		moodRestore: 0,
		healthRestore: 0
	},
	{
		id: 'pure_water',
		name: 'Cold pure water sachet',
		cost: 100,
		hungerRestore: 0,
		energyRestore: 2,
		moodRestore: 1,
		healthRestore: 0
	},
	{
		id: 'sausage_citrus_soda',
		name: 'Sausage roll & cold citrus soda',
		cost: 350,
		hungerRestore: 12,
		energyRestore: 3,
		moodRestore: 2,
		healthRestore: 0
	},
	{
		id: 'plantain_chips',
		name: 'Plantain chips',
		cost: 250,
		hungerRestore: 8,
		energyRestore: 0,
		moodRestore: 2,
		healthRestore: 0
	}
];

class MedicalDebtCollectorBehaviour implements ICharacterAI
{
	public character: Character;

	private getTarget: () => THREE.Vector3 | undefined;
	private onConfront: () => void;
	private alerted: boolean = false;
	private direction: THREE.Vector3 = new THREE.Vector3();
	private characterPosition: THREE.Vector3 = new THREE.Vector3();

	constructor(getTarget: () => THREE.Vector3 | undefined, onConfront: () => void)
	{
		this.getTarget = getTarget;
		this.onConfront = onConfront;
	}

	public update(timeStep: number): void
	{
		const target = this.getTarget();
		if (target === undefined)
		{
			this.character.triggerAction('up', false);
			this.character.triggerAction('run', false);
			return;
		}
		this.character.getWorldPosition(this.characterPosition);
		this.direction.copy(target).sub(this.characterPosition).setY(0);
		const distance = this.direction.length();
		if (distance > 2.4)
		{
			this.direction.normalize();
			this.character.setViewVector(this.direction);
			this.character.triggerAction('run', distance > 9);
			this.character.triggerAction('up', true);
			return;
		}
		this.character.triggerAction('run', false);
		this.character.triggerAction('up', false);
		if (!this.alerted)
		{
			this.alerted = true;
			this.onConfront();
		}
	}
}

export class LagosStreetLifeAndStory implements IUpdatable
{
	public updateOrder: number = 12;

	private world: World;
	private life: GlobalLifeSystem;
	private needsSystem: NigerianNeedsSystem;
	private foodSmartObject: SmartObject;
	private notify: (message: string) => void;
	private activities: StreetActivity[] = [];
	private openingPanel: HTMLDivElement;
	private openingActive: boolean = false;
	private openingStarted: boolean = false;
	private openingElapsed: number = 0;
	private openingLine: number = -1;
	private activeClubId: string = '';
	private musicEnabled: boolean = false;
	private audioContext: AudioContext;
	private audioSource: AudioBufferSourceNode;
	private audioGain: GainNode;
	private audioBuffer: AudioBuffer;
	private sharedMaterials: { [key: string]: THREE.Material } = {};
	private smokePuffs: THREE.Object3D[] = [];
	private animatedPeople: THREE.Object3D[] = [];
	private time: number = 0;
	private activeClubExit: THREE.Vector3;
	private foodPanel: HTMLDivElement;
	private fuelPanel: HTMLDivElement;
	private medicalPanel: HTMLDivElement;
	private fuelQueue: THREE.Group;
	private fuelShortage: boolean = false;
	private medicalDebtReminderSeconds: number = 60;
	private medicalDebtCollector?: LagosCharacter;
	private medicalDebtCollectorCount: number = 0;

	constructor(
		world: World,
		life: GlobalLifeSystem,
		notify: (message: string) => void
	)
	{
		this.world = world;
		this.life = life;
		this.needsSystem = new NigerianNeedsSystem(life);
		this.foodSmartObject = new SmartObject(
			'roadside_food_menu',
			2.5,
			streetFoodItems.map((meal) => ({
				id: meal.id,
				prompt: 'Buy ' + meal.name,
				animationKey: 'eat_at_stall',
				durationSeconds: 3,
				cooldownSeconds: 0,
				effects: {
					cashflowNgn: -meal.cost,
					hunger: meal.hungerRestore,
					energy: meal.energyRestore,
					mood: meal.moodRestore,
					health: meal.healthRestore
				}
			}))
		);
		this.notify = notify;
		this.createSharedMaterials();
		this.createBarberStall();
		this.createMorningShops();
		this.createMedicalServices();
		this.createBreakdown();
		this.createStreetArgument();
		this.createNightclubs();
		if (world.district === 'oshodi' || world.district === 'maryland' ||
			world.district === 'surulere')
		{
			this.createFuelStation();
		}
		this.openingPanel = this.createOpeningPanel();
		this.openingPanel.style.display = 'none';
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
		world.registerUpdatable(this);
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		this.time += unscaledTimeStep;
		this.updateFuelScarcity();
		if (this.life.medicalDebtNgn > 0)
		{
			this.ensureMedicalDebtCollector();
			this.medicalDebtReminderSeconds -= unscaledTimeStep;
			if (this.medicalDebtReminderSeconds <= 0)
			{
				this.medicalDebtReminderSeconds = 60;
				this.notify(
					'Public Clinic debt collectors are asking around · outstanding ₦' +
					this.life.medicalDebtNgn.toLocaleString() + '.'
				);
			}
		}
		else
		{
			this.medicalDebtReminderSeconds = 60;
			this.removeMedicalDebtCollector();
		}
		if (this.openingActive && !this.openingStarted)
		{
			const receiver = this.world.inputManager.inputReceiver;
			if (receiver instanceof Character)
			{
				this.world.constructionManager.beginOpeningSequence(receiver);
				this.openingStarted = true;
			}
		}
		this.updateOpening(unscaledTimeStep);
		this.smokePuffs.forEach((smoke, index) =>
		{
			smoke.position.y = 2.4 + ((this.time * 0.7 + index * 0.4) % 1.8);
			(smoke as THREE.Mesh).scale.setScalar(0.7 + ((this.time + index) % 1) * 0.35);
		});
		this.animatedPeople.forEach((person, index) =>
		{
			person.position.y = Math.sin(this.time * 2.2 + index) * 0.025;
			person.rotation.y = Math.sin(this.time * 1.4 + index) * 0.06;
		});

		const player = this.getPlayerPosition();
		if (player === undefined)
		{
			this.world.lagosGameplayManager.setInteractionPrompt('', 'street');
			return;
		}
		const nearest = this.findNearestActivity(player);
		if (this.activeClubId.length > 0)
		{
			this.world.lagosGameplayManager.setInteractionPrompt(
				'[E] Leave club  ·  [T] Music  ·  [V] VIP drink ₦500',
				'street'
			);
		}
		else
		{
			this.world.lagosGameplayManager.setInteractionPrompt(
				nearest === undefined ? '' :
					nearest.kind === 'fuel_station' ? this.getFuelStationPrompt() : nearest.prompt,
				'street'
			);
		}
	}

	public getRadarContacts(): LagosRadarContact[]
	{
		return this.activities.map((activity) => ({
			x: activity.position.x,
			z: activity.position.z,
			type: activity.kind === 'club' ? 'mission' : 'plot'
		}));
	}

	public isOpeningSequenceActive(): boolean
	{
		return this.openingActive;
	}

	public isModalOpen(): boolean
	{
		return (this.foodPanel !== undefined && this.foodPanel.style.display !== 'none') ||
			(this.fuelPanel !== undefined && this.fuelPanel.style.display !== 'none') ||
			(this.medicalPanel !== undefined && this.medicalPanel.style.display !== 'none');
	}

	public openNearbyFoodMenu(): void
	{
		this.openFoodMenu();
	}

	public isMusicEnabled(): boolean
	{
		return this.musicEnabled;
	}

	public setMusicEnabled(enabled: boolean): void
	{
		if (enabled !== this.musicEnabled)
		{
			this.toggleMusic();
		}
	}

	private createSharedMaterials(): void
	{
		const palette: { [key: string]: number } = {
			wood: 0x795335,
			woodLight: 0xa57948,
			metal: 0x3e4548,
			fuelYellow: 0xd5ad13,
			fuelRed: 0xa54035,
			orange: 0xe87528,
			cream: 0xe1d2b2,
			red: 0xb83f34,
			blue: 0x326c91,
			green: 0x287a4a,
			neon: 0xeb3c9c,
			glass: 0x22414b
		};
		Object.keys(palette).forEach((key) =>
		{
			const material = new THREE.MeshStandardMaterial({
				color: palette[key],
				roughness: key === 'neon' ? 0.35 : 0.88,
				emissive: key === 'neon' ? palette[key] : 0x000000,
				emissiveIntensity: key === 'neon' ? 0.7 : 0
			});
			this.sharedMaterials[key] = material;
			this.world.smartChunkQueue.registerPersistentResource(material);
			this.world.sky.csm.setupMaterial(material);
		});
	}

	private createBarberStall(): void
	{
		const root = this.createActivityRoot('Dawn_Street_Barber', 'barber', 50, 64, '[E] Fresh fade ₦300');
		this.addBox(root, 'Barber_Chair_Seat', new THREE.Vector3(0.65, 0.18, 0.65),
			new THREE.Vector3(0, 0.65, 0), 'red');
		this.addBox(root, 'Barber_Chair_Back', new THREE.Vector3(0.65, 0.8, 0.14),
			new THREE.Vector3(0, 1.05, -0.25), 'red');
		this.addBox(root, 'Barber_Mirror', new THREE.Vector3(0.75, 1.05, 0.06),
			new THREE.Vector3(-1.3, 1.4, -0.6), 'glass');
		this.addBox(root, 'Barber_Table', new THREE.Vector3(1.2, 0.12, 0.55),
			new THREE.Vector3(-1.25, 0.9, -0.6), 'woodLight');
		this.addBox(root, 'Barber_Radio', new THREE.Vector3(0.3, 0.2, 0.18),
			new THREE.Vector3(-1.2, 1.08, -0.6), 'metal');
		const umbrella = new THREE.Mesh(
			new THREE.ConeGeometry(1.8, 0.58, 8),
			this.sharedMaterials.orange
		);
		umbrella.name = 'Barber_Orange_Umbrella';
		umbrella.position.set(0, 2.55, 0);
		root.add(umbrella);
		this.addPerson(root, 'Barber_NPC', 'Barber', 0.9, 0, -0.7);
	}

	private createMorningShops(): void
	{
		const first = this.createActivityRoot(
			'Dawn_Shopkeeper_Table_01',
			'shop',
			57,
			58,
			'[E] Buy roadside food & snacks · from the car window'
		);
		this.addShopProps(first);
		this.addPerson(first, 'Shopkeeper_Mainland_01', 'Shopkeeper', 1.5, 0, 0.8);
		const second = this.createActivityRoot(
			'Dawn_Shopkeeper_Table_02',
			'shop',
			79,
			59,
			'[E] Buy roadside food & snacks · from the car window'
		);
		this.addShopProps(second);
		this.addPerson(second, 'Shopkeeper_Mainland_02', 'Shopkeeper', 1.3, 0, 0.8);
	}

	private createMedicalServices(): void
	{
		const chemist = this.createActivityRoot(
			'Mainland_Street_Chemist',
			'chemist',
			45,
			79,
			'[E] Visit chemist · first aid'
		);
		this.addBox(chemist, 'Chemist_Kiosk', new THREE.Vector3(3.2, 2.2, 2.4),
			new THREE.Vector3(0, 1.1, 0), 'cream');
		this.addBox(chemist, 'Chemist_Sign', new THREE.Vector3(3.3, 0.55, 0.12),
			new THREE.Vector3(0, 2.45, 1.25), 'green');
		this.addPerson(chemist, 'Chemist_Attendant', 'Chemist', -1.6, 0, 0.7);

		const clinic = this.createActivityRoot(
			'Mainland_Public_Clinic',
			'clinic',
			88,
			79,
			'[E] Visit Public Clinic · treatment and billing'
		);
		this.addBox(clinic, 'Clinic_Exterior', new THREE.Vector3(5.2, 2.8, 3.8),
			new THREE.Vector3(0, 1.4, 0), 'cream');
		this.addBox(clinic, 'Clinic_Entrance', new THREE.Vector3(1.1, 2.1, 0.18),
			new THREE.Vector3(0, 1.05, 1.95), 'green');
		this.addBox(clinic, 'Clinic_Sign', new THREE.Vector3(4.5, 0.55, 0.12),
			new THREE.Vector3(0, 3.1, 1.95), 'red');
		this.addPerson(clinic, 'Clinic_Health_Worker', 'Clinic Health Worker', -1.6, 0, 2.2);
	}

	private createFuelStation(): void
	{
		const root = this.createActivityRoot(
			'Eko_Road_Fuel_Stop',
			'fuel_station',
			112,
			67,
			this.getFuelStationPrompt()
		);
		root.name = 'Eko_Road_Fuel_Stop_Fictional';
		this.addBox(root, 'Fuel_Stop_Canopy', new THREE.Vector3(10, 0.32, 6),
			new THREE.Vector3(0, 4.1, 0), 'fuelYellow');
		this.addBox(root, 'Fuel_Stop_Canopy_Underside', new THREE.Vector3(9.6, 0.12, 5.7),
			new THREE.Vector3(0, 3.86, 0), 'trim');
		[-4.2, 4.2].forEach((x) =>
		{
			[-2.2, 2.2].forEach((z) =>
				this.addBox(root, 'Fuel_Stop_Canopy_Pillar',
					new THREE.Vector3(0.24, 3.8, 0.24),
					new THREE.Vector3(x, 1.9, z), 'metal')
			);
		});
		[-2.5, 2.5].forEach((x) =>
		{
			this.addBox(root, 'Fuel_Pump_Base', new THREE.Vector3(0.95, 1.25, 0.72),
				new THREE.Vector3(x, 0.75, 0), 'fuelRed');
			this.addBox(root, 'Fuel_Pump_Display', new THREE.Vector3(0.68, 0.28, 0.08),
				new THREE.Vector3(x, 1.45, 0.38), 'glass');
			this.addBox(root, 'Fuel_Pump_Hose', new THREE.Vector3(0.08, 0.9, 0.08),
				new THREE.Vector3(x + 0.53, 0.93, 0.1), 'trim');
		});
		this.addFuelPriceBoard(root);
		this.addFuelQueue(root);
		this.addPerson(root, 'Eko_Road_Fuel_Attendant', 'Fuel Attendant', 3.4, 0, 1.1);
	}

	private addFuelPriceBoard(root: THREE.Group): void
	{
		const canvas = document.createElement('canvas');
		canvas.width = 512;
		canvas.height = 192;
		const context = canvas.getContext('2d');
		if (context === null)
		{
			throw new Error('Unable to create the fuel stop price board.');
		}
		context.fillStyle = '#17251e';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = '#f2c400';
		context.fillRect(0, 0, canvas.width, 16);
		context.fillStyle = '#f7f3e7';
		context.textAlign = 'center';
		context.font = 'bold 42px Arial';
		context.fillText('EKO ROAD FUEL STOP', 256, 83);
		context.fillStyle = '#f2c400';
		context.font = 'bold 32px Arial';
		context.fillText('PETROL  ·  JERRYCANS', 256, 143);
		const texture = new THREE.CanvasTexture(canvas);
		texture.minFilter = THREE.LinearFilter;
		texture.magFilter = THREE.LinearFilter;
		texture.generateMipmaps = false;
		const board = new THREE.Mesh(
			new THREE.PlaneGeometry(5.5, 2.1),
			new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
		);
		board.name = 'Eko_Road_Fuel_Stop_Price_Board';
		board.position.set(0, 3.25, 3.2);
		root.add(board);
	}

	private addFuelQueue(root: THREE.Group): void
	{
		this.fuelQueue = new THREE.Group();
		this.fuelQueue.name = 'Fuel_Scarcity_Queue';
		const yellow = new THREE.MeshStandardMaterial({ color: 0xd7ae12, roughness: 0.9 });
		const dark = this.sharedMaterials.metal;
		[-7, -11, -15].forEach((z, index) =>
		{
			const vehicle = new THREE.Group();
			vehicle.name = 'Fuel_Queue_Vehicle_' + index;
			const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 3.5), index === 1 ? yellow : dark);
			body.position.y = 0.72;
			vehicle.add(body);
			const roof = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.45, 1.8),
				new THREE.MeshStandardMaterial({ color: index === 1 ? 0x35312a : 0x466878, roughness: 0.55 }));
			roof.position.set(0, 1.28, -0.15);
			vehicle.add(roof);
			[-1, 1].forEach((side) =>
			{
				[-1, 1].forEach((axle) =>
				{
					const wheel = new THREE.Mesh(
						new THREE.CylinderGeometry(0.28, 0.28, 0.16, 8),
						this.sharedMaterials.trim
					);
					wheel.position.set(side * 0.86, 0.3, axle * 1.1);
					wheel.rotation.z = Math.PI / 2;
					vehicle.add(wheel);
				});
			});
			vehicle.position.set(index % 2 === 0 ? -1.6 : 1.6, 0, z);
			this.fuelQueue.add(vehicle);
		});
		const jerrycan = this.addBox(
			this.fuelQueue,
			'Queue_Yellow_Jerrycan',
			new THREE.Vector3(0.42, 0.68, 0.32),
			new THREE.Vector3(-3.3, 0.35, -8),
			'fuelYellow'
		);
		jerrycan.rotation.z = -0.12;
		this.fuelQueue.visible = this.fuelShortage;
		root.add(this.fuelQueue);
	}

	private updateFuelScarcity(): void
	{
		const shortage = this.time % 600 >= 360 && this.time % 600 < 480;
		if (shortage === this.fuelShortage)
		{
			return;
		}
		this.fuelShortage = shortage;
		if (this.fuelQueue !== undefined)
		{
			this.fuelQueue.visible = shortage;
		}
		this.notify(shortage ?
			'Fuel is scarce on this route. Expect a queue and higher jerrycan prices.' :
			'Fuel supply is moving again at the Eko Road stop.');
	}

	private getFuelStationPrompt(): string
	{
		const cost = this.fuelShortage ? 1000 : 650;
		return '[E] Buy generator petrol jerrycan · ₦' + cost +
			(this.fuelShortage ? ' · fuel queue' : '');
	}

	private addShopProps(root: THREE.Group): void
	{
		this.addBox(root, 'Shop_Wooden_Table', new THREE.Vector3(2.4, 0.15, 1.1),
			new THREE.Vector3(0, 0.8, 0), 'wood');
		[-0.8, 0.8].forEach((x) =>
		{
			this.addBox(root, 'Shop_Table_Leg', new THREE.Vector3(0.12, 0.8, 0.12),
				new THREE.Vector3(x, 0.4, 0.4), 'wood');
		});
		[-0.55, 0, 0.55].forEach((x) =>
		{
			this.addBox(root, 'Shop_Crate', new THREE.Vector3(0.42, 0.3, 0.42),
				new THREE.Vector3(x, 1.03, -0.12), 'woodLight');
		});
	}

	private createBreakdown(): void
	{
		const root = this.createActivityRoot(
			'Smoking_Roadside_Breakdown',
			'breakdown',
			76,
			74,
			'[E] Help repair the car'
		);
		this.addBox(root, 'Breakdown_Car_Body', new THREE.Vector3(1.7, 0.65, 3.2),
			new THREE.Vector3(0, 0.65, 0), 'blue');
		this.addBox(root, 'Breakdown_Car_Roof', new THREE.Vector3(1.35, 0.48, 1.5),
			new THREE.Vector3(0, 1.18, -0.25), 'glass');
		[-1, 1].forEach((side) =>
		{
			[-1, 1].forEach((axle) =>
			{
				const wheel = new THREE.Mesh(
					new THREE.CylinderGeometry(0.28, 0.28, 0.14, 8),
					this.sharedMaterials.metal
				);
				wheel.position.set(side * 0.82, 0.31, axle * 1.05);
				wheel.rotation.z = Math.PI / 2;
				root.add(wheel);
			});
		});
		for (let index = 0; index < 3; index++)
		{
			const smoke = new THREE.Mesh(
				new THREE.SphereGeometry(0.38, 6, 4),
				new THREE.MeshBasicMaterial({ color: 0x75797b, transparent: true, opacity: 0.43 })
			);
			smoke.position.set(0.35 + index * 0.1, 2.5, 0.1);
			root.add(smoke);
			this.smokePuffs.push(smoke);
		}
	}

	private createStreetArgument(): void
	{
		const root = this.createActivityRoot(
			'Street_Argument',
			'fight',
			68,
			50,
			'[E] Break up argument · [J] Join in'
		);
		this.addPerson(root, 'Street_Argument_NPC_01', 'Hawker', -0.55, 0, 0);
		this.addPerson(root, 'Street_Argument_NPC_02', 'Conductor', 0.55, 0, 0);
	}

	private createNightclubs(): void
	{
		this.createNightclub('Surulere_Nightclub', -30, 18, 'SURULERE');
		this.createNightclub('Victoria_Island_Nightclub', 142, -18, 'VI');
	}

	private createNightclub(name: string, x: number, z: number, label: string): void
	{
		const root = this.createActivityRoot(
			name,
			'club',
			x,
			z,
			'[E] Enter ' + label + ' nightclub'
		);
		this.addBox(root, name + '_Venue', new THREE.Vector3(12, 5, 8),
			new THREE.Vector3(0, 2.5, 0), 'metal');
		this.addBox(root, name + '_Entrance', new THREE.Vector3(3, 2.8, 0.25),
			new THREE.Vector3(0, 1.6, 4.12), 'neon');
		this.addBox(root, name + '_Sign', new THREE.Vector3(8, 0.8, 0.25),
			new THREE.Vector3(0, 5.2, 4.15), 'neon');
		const neon = new THREE.PointLight(0xef3d9b, 0.55, 14, 2);
		neon.position.set(0, 4.6, 3.5);
		root.add(neon);
		this.addPerson(root, name + '_Dancer_01', 'Corporate Worker', -2.2, 0, -0.5);
		this.addPerson(root, name + '_Dancer_02', 'Hawker', 2.2, 0, -0.5);
	}

	private createActivityRoot(
		name: string,
		kind: StreetActivityKind,
		x: number,
		z: number,
		prompt: string
	): THREE.Group
	{
		const root = new THREE.Group();
		root.name = name;
		const groundY = this.world.getGroundY(x, z, 5, 10);
		root.position.set(x, groundY === undefined ? 0 : groundY, z);
		root.userData.radarType = kind === 'club' ? 'mission' : 'plot';
		this.world.graphicsWorld.add(root);
		this.activities.push({
			id: name,
			kind,
			position: new THREE.Vector3(x, 0, z),
			radius: kind === 'club' ? 7 : 3.8,
			prompt
		});
		return root;
	}

	private addBox(
		root: THREE.Object3D,
		name: string,
		size: THREE.Vector3,
		position: THREE.Vector3,
		materialKey: string
	): THREE.Mesh
	{
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(size.x, size.y, size.z),
			this.sharedMaterials[materialKey]
		);
		mesh.name = name;
		mesh.position.copy(position);
		mesh.castShadow = false;
		mesh.receiveShadow = false;
		root.add(mesh);
		return mesh;
	}

	private addPerson(
		root: THREE.Object3D,
		name: string,
		archetype: string,
		x: number,
		y: number,
		z: number
	): void
	{
		const person = createProceduralHuman(archetype, name.length);
		person.name = name;
		person.position.set(x, y, z);
		person.traverse((object) =>
		{
			const mesh = object as THREE.Mesh;
			if (mesh.isMesh)
			{
				mesh.castShadow = false;
				mesh.receiveShadow = false;
				this.world.graphicsTierManager.registerAdaptiveMaterials(mesh);
				(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) =>
					this.world.smartChunkQueue.registerPersistentResource(material)
				);
				this.world.smartChunkQueue.registerPersistentResource(mesh.geometry);
			}
		});
		root.add(person);
		this.animatedPeople.push(person);
	}

	private createOpeningPanel(): HTMLDivElement
	{
		const panel = document.createElement('div');
		panel.setAttribute('role', 'status');
		panel.style.cssText =
			'position:fixed;left:50%;bottom:160px;transform:translateX(-50%);z-index:10003;' +
			'width:min(580px,calc(100vw - 32px));padding:12px 16px;text-align:center;' +
			'color:#fff;background:rgba(8,12,15,.9);border:1px solid rgba(241,200,75,.8);' +
			'border-radius:8px;font:700 14px/1.45 Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5)';
		const title = document.createElement('div');
		title.textContent = '5:45 AM  ·  MAINLAND WAKE-UP';
		title.style.cssText = 'color:#f3d87c;font-size:10px;letter-spacing:1px;margin-bottom:5px';
		const line = document.createElement('div');
		line.textContent = 'Mama Sade: "Dare, wake up o. Oshodi no dey wait for anybody!"';
		panel.appendChild(title);
		panel.appendChild(line);
		const skip = document.createElement('button');
		skip.type = 'button';
		skip.textContent = 'Skip  ·  Esc';
		skip.style.cssText =
			'margin-top:8px;padding:4px 10px;color:#f5f0e8;background:#283138;' +
			'border:1px solid #687077;border-radius:4px;font:11px Arial,sans-serif;cursor:pointer';
		skip.addEventListener('click', () => this.finishOpening());
		panel.appendChild(skip);
		document.body.appendChild(panel);
		return panel;
	}

	private updateOpening(elapsedSeconds: number): void
	{
		if (!this.openingActive)
		{
			return;
		}
		this.openingElapsed += elapsedSeconds;
		const lineIndex = this.openingElapsed < 2.5 ? 0 :
			this.openingElapsed < 5 ? 1 :
			this.openingElapsed < 7.5 ? 2 : 3;
		if (lineIndex !== this.openingLine)
		{
			this.openingLine = lineIndex;
			const openingLines = [
				['Mama Sade', 'Dare, wake up o. Oshodi no dey wait for anybody!', 'Dare, wake up. Oshodi waits for no one!'],
				['Dare', 'Five forty-five already? I need check my phone balance.', 'It is already 5:45? I should check my phone balance.'],
				['Street Voice', 'Eko don dey wake. Make I comot before traffic start.', 'Lagos is waking up. I should leave before traffic begins.'],
				['Mama Sade', 'Take your chance today, ọmọ mi.', 'Make the most of today, my child.']
			];
			const dialogue = openingLines[lineIndex];
			this.world.lagosGameplayManager.setOpeningSubtitle(
				dialogue[0],
				dialogue[1],
				dialogue[2]
			);
			const lineElement = this.openingPanel.children[1] as HTMLDivElement;
			lineElement.textContent = dialogue[0] + ': "' + dialogue[1] + '"';
		}
		if (this.openingElapsed >= 10)
		{
			this.finishOpening();
		}
	}

	private finishOpening(): void
	{
		if (!this.openingActive)
		{
			return;
		}
		this.openingActive = false;
		this.openingPanel.style.display = 'none';
		this.world.lagosGameplayManager.setCutsceneMode(false);
		const receiver = this.world.inputManager.inputReceiver;
		if (receiver instanceof Character)
		{
			this.world.constructionManager.finishOpeningSequence(receiver);
		}
		this.world.lagosGameplayManager.setStoryDisplay(
			'Oshodi No Dey Wait',
			'Catch the Danfo',
			'Check your phone and step out to the waking street.',
			'Mama Sade',
			'Nigerian Pidgin',
			'Oshodi no dey wait for anybody!\nOshodi waits for no one!'
		);
		this.notify('Dawn in Lagos · ₦' + this.life.walletNgn.toLocaleString() + ' in Dare\'s phone.');
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (event.repeat || this.isTypingTarget(event.target))
		{
			return;
		}
		if (event.code === 'Escape' && this.isModalOpen())
		{
			if (this.foodPanel !== undefined)
			{
				this.foodPanel.style.display = 'none';
			}
			if (this.fuelPanel !== undefined)
			{
				this.fuelPanel.style.display = 'none';
			}
			if (this.medicalPanel !== undefined)
			{
				this.medicalPanel.style.display = 'none';
			}
			event.preventDefault();
			return;
		}
		if (this.isModalOpen())
		{
			return;
		}
		if (this.openingActive && (event.code === 'Escape' || event.code === 'Space'))
		{
			event.preventDefault();
			this.finishOpening();
			return;
		}
		if (event.code === 'KeyT' && this.activeClubId.length > 0)
		{
			event.preventDefault();
			this.toggleMusic();
			return;
		}
		if (event.code === 'KeyV' && this.activeClubId.length > 0)
		{
			event.preventDefault();
			if (this.life.spend(500))
			{
				this.life.boostFun(22);
				this.notify('VIP drink ordered · Fun +22.');
			}
			else
			{
				this.notify('You need ₦500 for a VIP drink.');
			}
			return;
		}
		if (event.code !== 'KeyE' && event.code !== 'KeyJ')
		{
			return;
		}
		const receiver = this.world.inputManager.inputReceiver;
		if (receiver instanceof Vehicle)
		{
			const velocity = receiver.collision.velocity;
			if (Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y +
				velocity.z * velocity.z) > 0.5)
			{
				return;
			}
		}
		const playerPosition = this.getPlayerPosition();
		if (playerPosition === undefined)
		{
			return;
		}
		if (this.activeClubId.length > 0)
		{
			if (event.code === 'KeyE')
			{
				const receiver = this.world.inputManager.inputReceiver;
				if (receiver instanceof Character && this.activeClubExit !== undefined)
				{
					receiver.setPosition(
						this.activeClubExit.x,
						this.activeClubExit.y,
						this.activeClubExit.z
					);
				}
				this.activeClubId = '';
				this.activeClubExit = undefined;
				this.notify('You stepped back onto the street.');
			}
			event.preventDefault();
			return;
		}
		const activity = this.findNearestActivity(playerPosition);
		if (activity === undefined)
		{
			return;
		}
		if (activity.kind === 'fight')
		{
			event.preventDefault();
			if (event.code === 'KeyJ')
			{
				this.life.chooseGangsterAction();
				this.world.lagosGameplayManager.reportWantedAction();
				this.world.lagosGameplayManager.applyInjury(15, 'Street fight');
				this.notify(
					'You joined the street fight · Gangster reputation +1 · Wanted +1.'
				);
			}
			else
			{
				this.life.choosePeacefulAction();
				this.notify('You calmed the argument · Peaceful reputation +1.');
			}
			this.world.lagosGameplayManager.refreshIdentity();
			this.world.lagosStoryController.onGameplayEvent('street_conflict');
			return;
		}
		if (event.code !== 'KeyE')
		{
			return;
		}
		event.preventDefault();
		this.performActivity(activity);
	}

	private performActivity(activity: StreetActivity): void
	{
		switch (activity.kind)
		{
			case 'barber':
				if (this.life.getFreshFade())
				{
					this.world.lagosGameplayManager.refreshIdentity();
					this.notify('Fresh fade · ₦300 paid · Respect and Charisma +1.');
					this.world.lagosStoryController.onGameplayEvent('barber_fade');
				}
				else
				{
					this.notify('You need ₦300 for a fresh fade.');
				}
				break;
			case 'shop':
				this.openFoodMenu();
				break;
			case 'fuel_station':
				this.openFuelMenu();
				break;
			case 'chemist':
			case 'clinic':
				this.openMedicalMenu(activity.kind);
				break;
			case 'breakdown':
				this.life.rewardBreakdownRepair();
				this.world.lagosGameplayManager.refreshIdentity();
				this.notify('Car repaired · ₦1,000 earned · Hardworking reputation +1.');
				this.world.lagosStoryController.onGameplayEvent('income_earned');
				this.world.lagosStoryController.onGameplayEvent('breakdown_helped');
				break;
			case 'club':
				this.activeClubId = activity.id;
				this.activeClubExit = new THREE.Vector3(
					activity.position.x,
					1,
					activity.position.z + 9
				);
				const receiver = this.world.inputManager.inputReceiver;
				if (receiver instanceof Character)
				{
					receiver.setPosition(activity.position.x, 1, activity.position.z);
				}
				this.life.boostFun(12);
				this.notify('Nightclub entered · Fun +12 · [M] original ambient loop.');
				this.world.lagosStoryController.onGameplayEvent('nightclub_visit');
				break;
		}
	}

	private openFoodMenu(): void
	{
		if (this.foodPanel === undefined)
		{
			this.foodPanel = document.createElement('div');
			this.foodPanel.style.cssText =
				'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:15000;' +
				'width:min(380px,calc(100vw - 28px));padding:18px;box-sizing:border-box;' +
				'color:#f5f0e8;background:linear-gradient(145deg,rgba(74,67,54,.98),rgba(17,21,21,.98) 48%,rgba(38,40,36,.98));' +
				'border:1px solid rgba(206,177,116,.72);border-radius:8px;' +
				'box-shadow:0 20px 70px rgba(0,0,0,.62),inset 0 1px rgba(245,224,175,.22),inset 0 0 0 3px rgba(0,0,0,.24);' +
				'font:13px/1.45 Arial,sans-serif';
			document.body.appendChild(this.foodPanel);
		}
		while (this.foodPanel.firstChild !== null)
		{
			this.foodPanel.removeChild(this.foodPanel.firstChild);
		}
		const heading = document.createElement('strong');
		heading.textContent = 'ROADSIDE KIOSK  /  FOOD & DRINKS';
		heading.style.cssText = 'display:block;margin-bottom:12px;color:#f2d889;letter-spacing:.7px';
		this.foodPanel.appendChild(heading);
		streetFoodItems.forEach((meal) =>
		{
			const button = document.createElement('button');
			button.type = 'button';
			button.textContent = meal.name + '  ·  ₦' + meal.cost.toLocaleString();
			button.style.cssText =
				'display:block;width:100%;margin:7px 0;padding:11px;text-align:left;color:#f5f0e8;' +
				'background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.15);' +
				'border-radius:8px;cursor:pointer';
			button.addEventListener('click', () =>
			{
				const result = this.foodSmartObject.interact(
					'player',
					meal.id,
					0,
					this.time,
					this.needsSystem
				);
				if (result.ok === false)
				{
					this.notify(result.reason === 'needs_unavailable' ?
						'You need ₦' + meal.cost.toLocaleString() + ' for ' + meal.name + '.' :
						'Unable to buy ' + meal.name + ': ' +
							result.reason.replace(/_/g, ' ') + '.');
					return;
				}
				this.foodPanel.style.display = 'none';
				this.world.lagosGameplayManager.refreshIdentity();
				this.notify(meal.name + ' bought · Hunger +' + meal.hungerRestore +
					', Energy +' + meal.energyRestore + ', Mood +' + meal.moodRestore +
					', Health +' + meal.healthRestore + '.');
				if (meal.hungerRestore > 0)
				{
					this.world.lagosStoryController.onGameplayEvent('food_purchased');
				}
			});
			this.foodPanel.appendChild(button);
		});
		const close = document.createElement('button');
		close.type = 'button';
		close.textContent = 'Back to the street';
		close.style.cssText =
			'width:100%;margin-top:5px;padding:9px;color:#bdc8c4;background:transparent;' +
			'border:1px solid rgba(255,255,255,.15);border-radius:8px;cursor:pointer';
		close.addEventListener('click', () =>
		{
			this.foodPanel.style.display = 'none';
		});
		this.foodPanel.appendChild(close);
		this.foodPanel.style.display = 'block';
	}

	private openFuelMenu(): void
	{
		if (this.fuelPanel === undefined)
		{
			this.fuelPanel = document.createElement('div');
			this.fuelPanel.style.cssText =
				'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:15000;' +
				'width:min(380px,calc(100vw - 28px));padding:18px;box-sizing:border-box;' +
				'color:#f5f0e8;background:linear-gradient(145deg,rgba(49,56,48,.98),rgba(17,21,21,.98));' +
				'border:1px solid rgba(206,177,116,.72);border-radius:8px;' +
				'box-shadow:0 20px 70px rgba(0,0,0,.62);font:13px/1.45 Arial,sans-serif';
			document.body.appendChild(this.fuelPanel);
		}
		while (this.fuelPanel.firstChild !== null)
		{
			this.fuelPanel.removeChild(this.fuelPanel.firstChild);
		}
		const heading = document.createElement('strong');
		heading.textContent = 'EKO ROAD FUEL STOP  /  FICTIONAL LOCAL BUSINESS';
		heading.style.cssText = 'display:block;margin-bottom:12px;color:#f2d889;letter-spacing:.5px';
		this.fuelPanel.appendChild(heading);
		const cost = this.fuelShortage ? 1000 : 650;
		const description = document.createElement('p');
		description.textContent = this.fuelShortage ?
			'Fuel scarcity is active; a short queue is forming and the jerrycan price is higher.' :
			'Buy one petrol jerrycan for the safehouse generator. It supplies up to 3 minutes of runtime.';
		this.fuelPanel.appendChild(description);
		const buy = document.createElement('button');
		buy.type = 'button';
		buy.textContent = 'Buy generator petrol jerrycan  ·  ₦' + cost.toLocaleString();
		buy.style.cssText =
			'display:block;width:100%;margin:7px 0;padding:11px;text-align:left;color:#f5f0e8;' +
			'background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.15);' +
			'border-radius:8px;cursor:pointer';
		buy.addEventListener('click', () =>
		{
			if (!this.world.constructionManager.buyGeneratorFuelFromStation(cost))
			{
				this.notify(this.life.generatorFuelSeconds >= 180 ?
					'Your generator fuel reserve is already full.' :
					'You need ₦' + cost.toLocaleString() + ' for a jerrycan.');
				return;
			}
			this.fuelPanel.style.display = 'none';
			this.world.lagosGameplayManager.refreshIdentity();
			this.notify('Jerrycan purchased · safehouse generator reserve filled for up to 3 minutes.');
		});
		this.fuelPanel.appendChild(buy);
		const close = document.createElement('button');
		close.type = 'button';
		close.textContent = 'Back to the street';
		close.style.cssText =
			'width:100%;margin-top:5px;padding:9px;color:#bdc8c4;background:transparent;' +
			'border:1px solid rgba(255,255,255,.15);border-radius:8px;cursor:pointer';
		close.addEventListener('click', () =>
		{
			this.fuelPanel.style.display = 'none';
		});
		this.fuelPanel.appendChild(close);
		this.fuelPanel.style.display = 'block';
	}

	private openMedicalMenu(kind: 'chemist' | 'clinic'): void
	{
		if (this.medicalPanel === undefined)
		{
			this.medicalPanel = document.createElement('div');
			this.medicalPanel.style.cssText =
				'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:15000;' +
				'width:min(390px,calc(100vw - 28px));padding:18px;box-sizing:border-box;' +
				'color:#f5f0e8;background:linear-gradient(145deg,rgba(37,49,45,.98),rgba(17,21,21,.98));' +
				'border:1px solid rgba(126,190,156,.72);border-radius:8px;' +
				'box-shadow:0 20px 70px rgba(0,0,0,.62);font:13px/1.45 Arial,sans-serif';
			document.body.appendChild(this.medicalPanel);
		}
		while (this.medicalPanel.firstChild !== null)
		{
			this.medicalPanel.removeChild(this.medicalPanel.firstChild);
		}
		const heading = document.createElement('strong');
		heading.textContent = kind === 'chemist' ? 'MAINLAND STREET CHEMIST' : 'PUBLIC CLINIC';
		heading.style.cssText = 'display:block;color:#a8e1bb;margin-bottom:8px;letter-spacing:.5px';
		this.medicalPanel.appendChild(heading);
		const status = document.createElement('div');
		status.textContent =
			'Health ' + Math.round(this.life.health) + '/100 · Medical debt ₦' +
			this.life.medicalDebtNgn.toLocaleString();
		this.medicalPanel.appendChild(status);

		if (kind === 'chemist')
		{
			this.medicalPanel.appendChild(this.makeMedicalButton(
				'Buy first aid · ₦800 · restore up to 30 health',
				() =>
				{
					if (this.life.health >= 100)
					{
						this.notify('You are already in good health.');
					}
					else if (!this.life.spend(800))
					{
						this.notify('You need ₦800 for first aid.');
					}
					else
					{
						this.life.restoreHealth(30);
						this.notify('First aid applied · health restored to ' +
							Math.round(this.life.health) + '/100.');
						this.openMedicalMenu(kind);
					}
				}
			));
		}
		else
		{
			this.medicalPanel.appendChild(this.makeMedicalButton(
				'Admit for treatment · ₦2,500 · restore full health',
				() =>
				{
					if (this.life.health >= 100)
					{
						this.notify('The clinic confirms you are already in good health.');
					}
					else
					{
						if (!this.life.spend(2500))
						{
							this.life.addMedicalDebt(2500);
							this.notify('Clinic treatment billed to your account · debt collectors may follow up.');
						}
						else
						{
							this.notify('Clinic treatment paid · you are recovering.');
						}
						this.life.restoreHealth(100);
						this.openMedicalMenu(kind);
					}
				}
			));
		}
		if (this.life.medicalDebtNgn > 0)
		{
			this.medicalPanel.appendChild(this.makeMedicalButton(
				'Pay outstanding medical debt · ₦' + this.life.medicalDebtNgn.toLocaleString(),
				() =>
				{
					if (this.life.payMedicalDebt())
					{
						this.notify('Medical debt cleared.');
						this.openMedicalMenu(kind);
					}
					else
					{
						this.notify('You do not have enough Naira to clear the medical debt.');
					}
				}
			));
		}
		this.medicalPanel.appendChild(this.makeMedicalButton('Return to the street', () =>
		{
			this.medicalPanel.style.display = 'none';
		}));
		this.medicalPanel.style.display = 'block';
	}

	private makeMedicalButton(label: string, action: () => void): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.cssText =
			'display:block;width:100%;margin-top:8px;padding:9px;color:#e3f0e6;' +
			'background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.15);' +
			'border-radius:8px;cursor:pointer;text-align:left';
		button.addEventListener('click', action);
		return button;
	}

	private findNearestActivity(position: THREE.Vector3): StreetActivity
	{
		let nearest: StreetActivity;
		let nearestDistance = Number.POSITIVE_INFINITY;
		this.activities.forEach((activity) =>
		{
			const dx = position.x - activity.position.x;
			const dz = position.z - activity.position.z;
			const distance = Math.sqrt(dx * dx + dz * dz);
			if (distance <= activity.radius && distance < nearestDistance)
			{
				nearest = activity;
				nearestDistance = distance;
			}
		});
		return nearest;
	}

	private getPlayerPosition(): THREE.Vector3
	{
		const receiver = this.world.inputManager.inputReceiver;
		if (receiver instanceof Character || receiver instanceof Vehicle)
		{
			return receiver.getWorldPosition(new THREE.Vector3());
		}
		return undefined;
	}

	private ensureMedicalDebtCollector(): void
	{
		if (this.medicalDebtCollector !== undefined)
		{
			return;
		}
		const playerPosition = this.getPlayerPosition();
		if (playerPosition === undefined)
		{
			return;
		}
		this.medicalDebtCollectorCount++;
		const position = playerPosition.clone().add(new THREE.Vector3(-7, 0, 5));
		const groundY = this.world.getGroundY(position.x, position.z, playerPosition.y + 3, 8);
		if (groundY !== undefined)
		{
			position.y = groundY;
		}
		const collector = new LagosCharacter({
			scene: createProceduralHuman('Corporate Worker', this.medicalDebtCollectorCount + 40),
			animations: withRequiredCharacterAnimations(createLocomotionClips())
		});
		collector.name = 'Public_Clinic_Debt_Collector_' + this.medicalDebtCollectorCount;
		collector.userData.archetype = 'Medical Debt Collector';
		collector.moveSpeed = 1.3;
		collector.setPosition(position.x, position.y, position.z);
		collector.setBehaviour(new MedicalDebtCollectorBehaviour(
			() => this.getPlayerPosition(),
			() => this.notify(
				'A clinic debt collector found you · outstanding ₦' +
				this.life.medicalDebtNgn.toLocaleString() +
				'. Visit the Public Clinic to settle the bill.'
			)
		));
		this.world.graphicsTierManager.registerAdaptiveMaterials(collector);
		this.world.add(collector);
		this.world.lagosGameplayManager.bodySwapController.register(
			collector,
			'Medical Debt Collector'
		);
		this.medicalDebtCollector = collector;
	}

	private removeMedicalDebtCollector(): void
	{
		const collector = this.medicalDebtCollector;
		if (collector === undefined)
		{
			return;
		}
		this.world.lagosGameplayManager.bodySwapController.unregister(collector);
		this.world.remove(collector);
		this.medicalDebtCollector = undefined;
	}

	private toggleMusic(): void
	{
		if (this.musicEnabled)
		{
			this.audioSource.stop();
			this.musicEnabled = false;
			this.notify('Original club ambient loop paused.');
			return;
		}
		if (this.audioContext === undefined)
		{
			this.audioContext = new AudioContext();
			const samples = this.audioContext.sampleRate;
			this.audioBuffer = this.audioContext.createBuffer(1, samples * 2, samples);
			const data = this.audioBuffer.getChannelData(0);
			for (let index = 0; index < data.length; index++)
			{
				const seconds = index / samples;
				const beatPhase = seconds % 0.5;
				const kick = Math.sin(2 * Math.PI * (72 - beatPhase * 28) * seconds) *
					Math.exp(-beatPhase * 18);
				let seed = (index * 48271 + 17) % 2147483647;
				seed = (seed * 48271) % 2147483647;
				const hat = beatPhase < 0.055 ? (seed / 2147483647 - 0.5) * 0.2 : 0;
				data[index] = kick * 0.5 + hat;
			}
			this.audioGain = this.audioContext.createGain();
			this.audioGain.gain.value = 0.12;
			this.audioGain.connect(this.audioContext.destination);
		}
		if (this.audioContext.state === 'suspended')
		{
			this.audioContext.resume().catch((error: Error) =>
			{
				console.error('Unable to resume the Lagos nightclub audio context.', error);
				this.notify('Club audio could not start in this browser.');
			});
		}
		this.audioSource = this.audioContext.createBufferSource();
		this.audioSource.buffer = this.audioBuffer;
		this.audioSource.loop = true;
		this.audioSource.connect(this.audioGain);
		this.audioSource.start();
		this.musicEnabled = true;
		this.notify('Original procedural Afrobeats-inspired ambience playing.');
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null &&
			(element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
				element.tagName === 'SELECT' || element.isContentEditable);
	}
}
