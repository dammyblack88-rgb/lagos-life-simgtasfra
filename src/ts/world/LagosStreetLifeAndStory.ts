import * as THREE from 'three';
import { Character } from '../characters/Character';
import { IUpdatable } from '../interfaces/IUpdatable';
import { GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { createProceduralHuman } from '../lagos/ProceduralHuman';
import { LagosRadarContact } from './LagosHUD';
import { World } from './World';

type StreetActivityKind = 'barber' | 'shop' | 'breakdown' | 'fight' | 'club';

interface StreetActivity
{
	id: string;
	kind: StreetActivityKind;
	position: THREE.Vector3;
	radius: number;
	prompt: string;
}

export class LagosStreetLifeAndStory implements IUpdatable
{
	public updateOrder: number = 12;

	private world: World;
	private life: GlobalLifeSystem;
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

	constructor(
		world: World,
		life: GlobalLifeSystem,
		notify: (message: string) => void
	)
	{
		this.world = world;
		this.life = life;
		this.notify = notify;
		this.createSharedMaterials();
		this.createBarberStall();
		this.createMorningShops();
		this.createBreakdown();
		this.createStreetArgument();
		this.createNightclubs();
		this.openingPanel = this.createOpeningPanel();
		this.openingPanel.style.display = 'none';
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
		world.registerUpdatable(this);
	}

	public update(timeStep: number, unscaledTimeStep: number): void
	{
		this.time += unscaledTimeStep;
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
				nearest === undefined ? '' : nearest.prompt,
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
		return this.foodPanel !== undefined && this.foodPanel.style.display !== 'none';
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
			orange: 0xe87528,
			cream: 0xe1d2b2,
			red: 0xb83f34,
			blue: 0x326c91,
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
			'[E] Buy street food · bread & beans / suya / jollof'
		);
		this.addShopProps(first);
		this.addPerson(first, 'Shopkeeper_Mainland_01', 'Shopkeeper', 1.5, 0, 0.8);
		const second = this.createActivityRoot(
			'Dawn_Shopkeeper_Table_02',
			'shop',
			79,
			59,
			'[E] Buy street food · bread & beans / suya / jollof'
		);
		this.addShopProps(second);
		this.addPerson(second, 'Shopkeeper_Mainland_02', 'Shopkeeper', 1.3, 0, 0.8);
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
			this.foodPanel.style.display = 'none';
			event.preventDefault();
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
				this.notify('You joined the street fight · Gangster reputation +1 · Wanted +1.');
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
		[
			{ name: 'Soaked garri & groundnuts', cost: 150, hungerRestore: 22, energyRestore: 0 },
			{ name: 'Bread & beans', cost: 350, hungerRestore: 28, energyRestore: 0 },
			{ name: 'Suya wrap', cost: 650, hungerRestore: 34, energyRestore: 0 },
			{ name: 'Jollof rice', cost: 800, hungerRestore: 46, energyRestore: 0 },
			{ name: 'Market groceries', cost: 1500, hungerRestore: 55, energyRestore: 0 },
			{
				name: 'Black Stallion Energy Drink · NEW KING IN TOWN!',
				cost: 450,
				hungerRestore: 0,
				energyRestore: 28
			}
		].forEach((meal) =>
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
				const purchased = meal.energyRestore > 0 ?
					this.life.spend(meal.cost) :
					this.life.eatMeal(meal.cost, meal.hungerRestore);
				if (!purchased)
				{
					this.notify('You need ₦' + meal.cost.toLocaleString() + ' for ' + meal.name + '.');
					return;
				}
				if (meal.energyRestore > 0)
				{
					this.life.energy = Math.min(100, this.life.energy + meal.energyRestore);
					this.life.saveProgress();
				}
				this.foodPanel.style.display = 'none';
				this.world.lagosGameplayManager.refreshIdentity();
				this.notify(meal.name + ' bought · ' +
					(meal.energyRestore > 0 ? 'Energy restored.' : 'Hunger restored.'));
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
		if (receiver instanceof Character)
		{
			return receiver.getWorldPosition(new THREE.Vector3());
		}
		return undefined;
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
