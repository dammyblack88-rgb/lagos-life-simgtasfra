import {
	CityJob,
	GlobalFlight,
	GlobalLifeSystem
} from '../lagos/GlobalLifeSystem';
import {
	FlightCabinClass,
	FlightSeatSelection,
	FlightSeatType
} from './LagosFlightExperience';
import { EmpireManager } from './EmpireManager';
import { LagosRadio } from './LagosRadio';
import { LagosElectionOffice, LagosElectionSystem } from './LagosElectionSystem';
import {
	BuilderProgressManager,
	ProjectAcceptanceResult
} from './BuilderProgressManager';
import { ProgrammingPlayground } from './ProgrammingPlayground';
import {
	CREATOR_BUSINESS_CATEGORIES,
	CreatorBusinessCategory,
	CreatorBusinessDraft,
	CreatorStudioManager,
	LOCAL_CREATOR_OWNER_ID
} from './CreatorStudioManager';

export interface SmartphonePlot
{
	id: string;
	name: string;
	priceNgn: number;
	stage: number;
	stageName: string;
	owned: boolean;
	cleared: boolean;
	cementBags: number;
	sandLoads: number;
	concreteBlocks: number;
	structuralParts: string[];
	rentNgn: number;
}

export interface SmartphoneActions
{
	getPlots(): SmartphonePlot[];
	buyPlot(plotId: string): boolean;
	orderMaterial(plotId: string, material: 'cement' | 'sand' | 'blocks'): boolean;
	buildNextStage(plotId: string): boolean;
	collectRent(plotId: string): boolean;
	buyPermit(): boolean;
	getJobs(): CityJob[];
	startShift(jobId: string): boolean;
	getFlights(): GlobalFlight[];
	bookFlight(flightId: string, fareNgn: number): boolean;
	arriveFlight(flightId: string): boolean;
}

type PhoneTab =
	'passport' | 'global' | 'jobs' | 'property' | 'bank' | 'flights' | 'rich-list' |
	'empire' | 'radio' | 'elections' | 'rewards' | 'tip-off' | 'billboards';
type ExtendedPhoneTab = PhoneTab | 'builders' | 'programming' | 'creator-studio';

export class LagosSmartphone
{
	private life: GlobalLifeSystem;
	private actions: SmartphoneActions;
	private notify: (message: string) => void;
	private onProfileChange: () => void;
	private empire: EmpireManager;
	private radio: LagosRadio;
	private elections: LagosElectionSystem;
	private builderProgress: BuilderProgressManager;
	private programmingPlayground: ProgrammingPlayground;
	private creatorStudio: CreatorStudioManager;
	private panel: HTMLDivElement;
	private content: HTMLDivElement;
	private activeTab: ExtendedPhoneTab = 'passport';
	private selectedCreatorSiteId: string = '';
	private open: boolean = false;
	private launcher: HTMLElement;
	private onFlightsOpened: () => void = () => undefined;
	private selectedFlight: GlobalFlight;
	private selectedCabinClass: FlightCabinClass = 'Economy';
	private selectedSeatCode: string = '2A';
	private selectedElectionOffice: LagosElectionOffice = 'LGA';
	private onTipOffEvidence: () => boolean;
	private hasPlantedEvidence: () => boolean;
	private onOpenNearbyBillboard: () => boolean;
	private onFlightSequence: (
		flight: GlobalFlight,
		selection: FlightSeatSelection,
		previewOnly: boolean
	) => void = () => undefined;

	constructor(
		life: GlobalLifeSystem,
		actions: SmartphoneActions,
		notify: (message: string) => void,
		onProfileChange: () => void,
		empire: EmpireManager,
		radio: LagosRadio,
		elections: LagosElectionSystem,
		builderProgress: BuilderProgressManager,
		creatorStudio: CreatorStudioManager,
		onTipOffEvidence: () => boolean = () => false,
		hasPlantedEvidence: () => boolean = () => false,
		onOpenNearbyBillboard: () => boolean = () => false
	)
	{
		this.life = life;
		this.actions = actions;
		this.notify = notify;
		this.onProfileChange = onProfileChange;
		this.empire = empire;
		this.radio = radio;
		this.elections = elections;
		this.builderProgress = builderProgress;
		this.programmingPlayground = new ProgrammingPlayground(builderProgress);
		this.creatorStudio = creatorStudio;
		this.onTipOffEvidence = onTipOffEvidence;
		this.hasPlantedEvidence = hasPlantedEvidence;
		this.onOpenNearbyBillboard = onOpenNearbyBillboard;

		this.panel = document.createElement('div');
		this.panel.style.position = 'fixed';
		this.panel.style.right = 'clamp(12px, 3vw, 32px)';
		this.panel.style.bottom = 'clamp(12px, 3vh, 28px)';
		this.panel.style.zIndex = '14000';
		this.panel.style.width = 'min(360px, calc(100vw - 32px))';
		this.panel.style.maxHeight = '72vh';
		this.panel.style.overflowY = 'auto';
		this.panel.style.boxSizing = 'border-box';
		this.panel.style.padding = '16px';
		this.panel.style.border = '1px solid rgba(206,177,116,.72)';
		this.panel.style.borderRadius = '8px';
		this.panel.style.background =
			'linear-gradient(145deg,rgba(66,61,51,.98),rgba(17,21,21,.98) 42%,rgba(34,37,34,.98))';
		this.panel.style.color = '#f5f0e8';
		this.panel.style.font = '13px/1.45 Arial, sans-serif';
		this.panel.style.boxShadow =
			'0 12px 40px rgba(0,0,0,.58),inset 0 1px rgba(245,224,175,.22),inset 0 0 0 3px rgba(0,0,0,.24)';
		this.panel.style.display = 'none';
		this.launcher = document.getElementById('lagos-launcher');
		document.body.appendChild(this.panel);

		this.content = document.createElement('div');
		this.panel.appendChild(this.content);
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
		this.render();
	}

	public refresh(): void
	{
		this.render();
	}

	public showFlights(): void
	{
		this.activeTab = 'flights';
		this.open = true;
		this.panel.style.display = 'block';
		this.hideLauncher(true);
		this.render();
	}

	public setFlightsOpenedAction(action: () => void): void
	{
		this.onFlightsOpened = action;
	}

	public setFlightSequenceAction(
		action: (
			flight: GlobalFlight,
			selection: FlightSeatSelection,
			previewOnly: boolean
		) => void
	): void
	{
		this.onFlightSequence = action;
	}

	public isOpen(): boolean
	{
		return this.open;
	}

	public toggle(): void
	{
		this.open = !this.open;
		this.panel.style.display = this.open ? 'block' : 'none';
		this.hideLauncher(this.open);
		if (this.open)
		{
			this.render();
		}
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (this.isTypingTarget(event.target) || event.repeat)
		{
			return;
		}
		if (event.code === 'KeyP')
		{
			event.preventDefault();
			this.toggle();
		}
		else if (event.code === 'Escape' && this.open)
		{
			event.preventDefault();
			this.open = false;
			this.panel.style.display = 'none';
			this.hideLauncher(false);
		}
	}

	private render(): void
	{
		const isProgramming = this.activeTab === 'programming';
		const isCreatorStudio = this.activeTab === 'creator-studio';
		const isWide = isProgramming || isCreatorStudio;
		this.panel.style.width = isWide ?
			'min(900px, calc(100vw - 24px))' :
			'min(360px, calc(100vw - 32px))';
		this.panel.style.maxHeight = isWide ? '90vh' : '72vh';
		while (this.content.firstChild !== null)
		{
			this.content.removeChild(this.content.firstChild);
		}

		const heading = document.createElement('div');
		heading.style.display = 'flex';
		heading.style.justifyContent = 'space-between';
		heading.style.alignItems = 'center';
		heading.style.marginBottom = '10px';
		const title = document.createElement('strong');
		title.textContent = 'Dare\'s Smartphone · P to close';
		heading.appendChild(title);
		const closeButton = this.makeButton('×', () =>
		{
			this.open = false;
			this.panel.style.display = 'none';
			this.hideLauncher(false);
		});
		closeButton.style.width = '34px';
		heading.appendChild(closeButton);
		this.content.appendChild(heading);

		if (isProgramming)
		{
			this.content.appendChild(this.makeButton('‹ Back to Builders', () =>
			{
				this.activeTab = 'builders';
				this.render();
			}));
			this.programmingPlayground.render(this.content);
			return;
		}

		const tabs = document.createElement('div');
		tabs.style.display = 'grid';
		tabs.style.gridTemplateColumns = 'repeat(3, 1fr)';
		tabs.style.gap = '4px';
		tabs.style.marginBottom = '12px';
		const tabItems: Array<{ id: ExtendedPhoneTab; label: string }> = [
			{ id: 'passport', label: 'Passport' },
			{ id: 'global', label: 'Global Switch' },
			{ id: 'jobs', label: 'Jobs' },
			{ id: 'property', label: 'Real Estate' },
			{ id: 'bank', label: 'Bank' },
			{ id: 'flights', label: 'Flights' },
			{ id: 'rich-list', label: 'Rich List' },
			{ id: 'empire', label: 'Empire' },
			{ id: 'radio', label: 'Radio' },
			{ id: 'elections', label: 'Elections' },
			{ id: 'rewards', label: 'Rewards' },
			{ id: 'builders', label: 'Builders' },
			{ id: 'programming', label: 'Code Lab' },
			{ id: 'creator-studio', label: 'Creator Studio' },
			{ id: 'tip-off', label: 'Phone Tip-Off' },
			{ id: 'billboards', label: 'Publicity' }
		];
		tabItems.forEach((tab) =>
		{
			const button = this.makeButton(tab.label, () =>
			{
				this.activeTab = tab.id;
				this.render();
			});
			button.style.fontSize = '11px';
			button.style.background = this.activeTab === tab.id ? '#806a12' : '#283138';
			tabs.appendChild(button);
		});
		this.content.appendChild(tabs);

		switch (this.activeTab)
		{
			case 'passport':
				this.renderPassport();
				break;
			case 'global':
				this.renderGlobalSwitch();
				break;
			case 'jobs':
				this.renderJobs();
				break;
			case 'property':
				this.renderProperties();
				break;
			case 'bank':
				this.renderBank();
				break;
			case 'flights':
				this.renderFlights();
				break;
			case 'rich-list':
				this.renderRichList();
				break;
			case 'empire':
				this.renderEmpire();
				break;
			case 'radio':
				this.renderRadio();
				break;
			case 'elections':
				this.renderElections();
				break;
			case 'rewards':
				this.renderRewards();
				break;
			case 'builders':
				this.renderBuilders();
				break;
			case 'programming':
				this.programmingPlayground.render(this.content);
				break;
			case 'creator-studio':
				this.renderCreatorStudio();
				break;
			case 'tip-off':
				this.renderTipOff();
				break;
			case 'billboards':
				this.renderBillboardPublicity();
				break;
		}
	}

	private renderPassport(): void
	{
		this.appendHeading(this.life.identityBadge);
		this.appendText('Home origin: ' + this.life.region.name + ' · ' + this.life.country.currency);
		this.appendText('Life path: ' + this.life.lifePath.name);
		this.appendText('Lifestyle: ' + this.life.lifestyle);
		this.appendText('Cash: ₦' + this.life.walletNgn.toLocaleString());
		this.appendText('Street Cred: ' + this.life.streetCred.toLocaleString());
		this.appendText('Construction permit: ' + (this.life.constructionPermit ? 'Yes' : 'Not yet'));
	}

	private renderGlobalSwitch(): void
	{
		this.appendHeading('Passport & Global Identity');
		const countrySelect = document.createElement('select');
		this.styleControl(countrySelect);
		this.life.manifest.countries.forEach((country) =>
		{
			const option = document.createElement('option');
			option.value = country.id;
			option.textContent = country.flag + ' ' + country.name;
			option.selected = country.id === this.life.country.id;
			countrySelect.appendChild(option);
		});
		const regionSelect = document.createElement('select');
		this.styleControl(regionSelect);
		const fillRegions = (): void =>
		{
			while (regionSelect.firstChild !== null)
			{
				regionSelect.removeChild(regionSelect.firstChild);
			}
			const country = this.life.manifest.countries.filter((entry) =>
				entry.id === countrySelect.value
			)[0];
			if (country === undefined)
			{
				return;
			}
			country.regions.forEach((region) =>
			{
				const option = document.createElement('option');
				option.value = region.id;
				option.textContent = region.name + (region.available ? '' : ' · map pack pending');
				option.selected = region.id === this.life.region.id;
				regionSelect.appendChild(option);
			});
		};
		countrySelect.addEventListener('change', fillRegions);
		this.content.appendChild(countrySelect);
		this.content.appendChild(regionSelect);
		fillRegions();
		this.content.appendChild(this.makeButton('Update passport origin', () =>
		{
			if (!this.life.changeIdentity(countrySelect.value, regionSelect.value))
			{
				this.notify('That identity or region is not in the CityRegionManifest.');
				return;
			}
			this.onProfileChange();
			this.notify(
				this.life.identityBadge + (this.life.region.available ?
					' selected.' :
					' selected. The region map pack is not installed yet.')
			);
			this.render();
		}));
		this.appendText('Lagos is the active map pack. Other origins are data-ready for future maps.');
	}

	private renderJobs(): void
	{
		this.appendHeading('Mobile Data & CV', 'Use local in-game data to submit a job application.');
		this.appendText(
			'Data balance: ' + this.life.mobileDataMb + ' MB · CV: ' +
			(this.life.cvPrepared ? 'ready' : 'not prepared')
		);
		const dataButton = this.makeButton(
			this.life.mobileDataMb >= 5000 ? 'Data wallet full' : 'Buy 100 MB data · ₦100',
			() =>
			{
				if (this.life.buyMobileData())
				{
					this.onProfileChange();
					this.render();
				}
				else
				{
					this.notify(this.life.mobileDataMb >= 5000 ?
						'Your data wallet is full.' :
						'You need ₦100 to buy a data bundle.');
				}
			}
		);
		dataButton.disabled = this.life.mobileDataMb >= 5000;
		this.content.appendChild(dataButton);
		const cvButton = this.makeButton(
			this.life.cvPrepared ? 'CV prepared' : 'Prepare a basic CV · free',
			() =>
			{
				this.life.prepareCV();
				this.notify('CV saved to your local profile.');
				this.render();
			}
		);
		cvButton.disabled = this.life.cvPrepared;
		this.content.appendChild(cvButton);
		const cvSubmitted = this.life.hasSubmittedCV('vi_corporate');
		const submitCvButton = this.makeButton(
			cvSubmitted ? 'CV sent to Eko Towers' : 'Submit CV to Eko Towers · 50 MB',
			() =>
			{
				if (this.life.submitCV('vi_corporate'))
				{
					this.onProfileChange();
					this.notify('CV delivered to Eko Towers. Corporate shift unlocked.');
					this.render();
				}
				else
				{
					this.notify('Prepare your CV and have at least 50 MB of data.');
				}
			}
		);
		submitCvButton.disabled = cvSubmitted ||
			!this.life.cvPrepared || this.life.mobileDataMb < 50;
		this.content.appendChild(submitCvButton);

		this.appendHeading('Company shifts');
		if (this.life.activeJobId !== '')
		{
			const activeJob = this.life.getJob(this.life.activeJobId);
			if (activeJob !== undefined)
			{
				this.appendText('Current role: ' + activeJob.title + ' · ' + activeJob.company);
			}
		}
		this.actions.getJobs().forEach((job) =>
		{
			const needsCV = job.id === 'vi_corporate' &&
				!this.life.hasSubmittedCV(job.id);
			this.appendCard(
				job.title + ' · ' + job.company,
				'₦' + job.shift_pay_ngn.toLocaleString() + ' per 60-second prototype shift' +
					(needsCV ? ' · Submit a CV first' : ''),
				this.makeButton('Start shift', () =>
				{
					if (needsCV)
					{
						this.notify('Submit your CV to Eko Towers before applying.');
						return;
					}
					if (this.actions.startShift(job.id))
					{
						this.notify('Shift started: ' + job.title);
						this.render();
					}
				})
			);
		});
	}

	private renderTipOff(): void
	{
		const available = this.hasPlantedEvidence();
		this.appendHeading('Phone Tip-Off', 'A fictional gameplay report to local response units.');
		this.appendText(available ?
			'An unverified evidence marker is ready to report.' :
			'No planted evidence is ready. Use [C] near a resident first.');
		const report = this.makeButton(
			available ? 'Send anonymous tip' : 'No report available',
			() =>
			{
				if (this.onTipOffEvidence())
				{
					this.render();
				}
			}
		);
		report.disabled = !available;
		this.content.appendChild(report);
	}

	private renderBillboardPublicity(): void
	{
		this.appendHeading('Lagos Billboard Publicity', 'Rent a nearby screen and publish a local poster.');
		this.appendText('Walk within range of a registered billboard, then open its publicity panel.');
		this.content.appendChild(this.makeButton('Open nearby billboard slot', () =>
		{
			if (this.onOpenNearbyBillboard())
			{
				this.open = false;
				this.panel.style.display = 'none';
				this.hideLauncher(false);
			}
			else
			{
				this.notify('No billboard is close enough. Move near a roadside screen first.');
			}
		}));
	}

	private renderProperties(): void
	{
		this.appendHeading('Land, supplies & construction');
		if (!this.life.constructionPermit)
		{
			this.appendText('A construction permit is required to build.');
			this.content.appendChild(this.makeButton('Buy permit · ₦10,000', () =>
			{
				if (this.actions.buyPermit())
				{
					this.notify('Construction permit purchased.');
					this.render();
				}
				else
				{
					this.notify('You need ₦10,000 for the construction permit.');
				}
			}));
		}
		this.actions.getPlots().forEach((plot) =>
		{
			const status = plot.owned ?
				plot.stageName + ' · ' + plot.cementBags + ' cement / ' +
					plot.sandLoads + ' sand loads / ' + plot.concreteBlocks + ' blocks' :
				'Land for sale · ₦' + plot.priceNgn.toLocaleString();
			const card = this.makeCard(plot.name, status);
			if (!plot.owned)
			{
				card.appendChild(this.makeButton(
					plot.cleared ? 'Buy plot' : 'Buy plot · clear it with the bulldozer first',
					() =>
					{
						if (this.actions.buyPlot(plot.id))
						{
							this.notify('Land purchased: ' + plot.name);
							this.render();
						}
						else
						{
							this.notify('Clear the site first and check your balance/permit.');
						}
					}
				));
			}
			else
			{
				card.appendChild(this.makeButton('Order 8 cement bags · ₦8,000', () =>
				{
					if (this.actions.orderMaterial(plot.id, 'cement'))
					{
						this.notify('Cement delivery booked for ' + plot.name + '.');
						this.render();
					}
				}));
				card.appendChild(this.makeButton('Order 1 tipper load of sand · ₦2,500', () =>
				{
					if (this.actions.orderMaterial(plot.id, 'sand'))
					{
						this.notify('Sand tipper dispatched to ' + plot.name + '.');
						this.render();
					}
				}));
				card.appendChild(this.makeButton('Order 30 concrete blocks · ₦6,000', () =>
				{
					if (this.actions.orderMaterial(plot.id, 'blocks'))
					{
						this.notify('Concrete blocks delivered to ' + plot.name + '.');
						this.render();
					}
				}));
				card.appendChild(this.makeButton('Build next house stage', () =>
				{
					if (this.actions.buildNextStage(plot.id))
					{
						this.notify('Construction advanced: ' + plot.name);
						this.render();
					}
					else
					{
						this.notify('Check your permit and material inventory before building.');
					}
				}));
				if (plot.stage === 4)
				{
					card.appendChild(this.makeButton(
						'Collect daily rent · ₦' + plot.rentNgn.toLocaleString(),
						() =>
						{
							if (this.actions.collectRent(plot.id))
							{
								this.notify('Daily rent collected.');
								this.render();
							}
							else
							{
								this.notify('Rent is available once per in-game day for a finished home.');
							}
						}
					));
				}
			}
			this.content.appendChild(card);
		});
	}

	private renderBuilders(): void
	{
		const profile = this.builderProgress.getProfile();
		this.appendHeading('ONE WORLD Builder Profile');
		this.appendText(
			'Device-local and unverified. Progress is stored only in this browser and is not sent to a server.'
		);
		this.appendText(
			'Builder XP · ' + profile.xp.toLocaleString() +
			' · Level ' + profile.level +
			' · Builder Points (virtual only) · ' + profile.virtualPoints.toLocaleString()
		);
		this.appendText(
			'Builder Points are not Naira, cannot be withdrawn, and have no cash value.'
		);

		const nameInput = document.createElement('input');
		nameInput.type = 'text';
		nameInput.maxLength = 32;
		nameInput.value = profile.displayName;
		nameInput.setAttribute('aria-label', 'Builder display name');
		nameInput.style.boxSizing = 'border-box';
		nameInput.style.width = '100%';
		nameInput.style.padding = '7px';
		nameInput.style.background = '#101716';
		nameInput.style.color = '#f5f0e8';
		this.content.appendChild(nameInput);
		this.content.appendChild(this.makeButton('Save local builder name', () =>
		{
			this.notify(this.builderProgress.setProfileName(nameInput.value) ?
				'Builder name saved on this device.' :
				'Enter a name between 1 and 32 characters; check browser storage.');
			this.render();
		}));

		this.appendHeading('Approved construction projects');
		this.builderProgress.getProjectBoard().forEach((project) =>
		{
			const card = this.makeCard(
				project.title,
				project.description + ' · ' + project.status.replace(/_/g, ' ')
			);
			if (project.status === 'available')
			{
				card.appendChild(this.makeButton('Accept project', () =>
				{
					const result = this.builderProgress.acceptProject(
						project.id,
						this.actions.getPlots().map((plot) => ({
							plotId: plot.id,
							owned: plot.owned,
							stage: plot.stage,
							structuralParts: plot.structuralParts
						}))
					);
					this.notify(this.describeProjectAcceptance(result));
					this.render();
				}));
			}
			this.content.appendChild(card);
		});

		const achievements = profile.achievements.length > 0 ?
			profile.achievements.join(' · ') : 'None yet';
		this.appendHeading('Builder achievements', achievements);
		this.appendHeading('Recent contribution history');
		const history = this.builderProgress.getContributionHistory().slice(-8).reverse();
		if (history.length === 0)
		{
			this.appendText('Completed local projects and challenges will appear here.');
		}
		history.forEach((entry) =>
		{
			this.appendText(
				entry.description + ' · +' + entry.xpAwarded + ' XP · +' +
				entry.pointsAwarded + ' virtual Builder Points · unverified on this device'
			);
		});
		this.content.appendChild(this.makeButton('Open Programming Playground', () =>
		{
			this.activeTab = 'programming';
			this.render();
		}));
	}

	private renderCreatorStudio(): void
	{
		this.appendHeading('ONE WORLD Creator Studio');
		this.appendText(
			'Create and publish a business signboard on an available approved shop. ' +
			'Businesses and rewards are saved on this device only; they are not online verified.'
		);
		const sites = this.creatorStudio.getEligibleBuildings();
		if (sites.length === 0)
		{
			this.appendText(
				'No approved shops are available yet. Let the nearby Lagos area finish loading, then reopen Creator Studio.'
			);
		}
		else
		{
			if (!sites.some((site) => site.id === this.selectedCreatorSiteId))
			{
				this.selectedCreatorSiteId = sites[0].id;
			}
			const currentBusiness =
				this.creatorStudio.getBusinessForSite(this.selectedCreatorSiteId);
			const canEdit = currentBusiness === undefined ||
				this.creatorStudio.canManageBusiness(
					currentBusiness.id,
					LOCAL_CREATOR_OWNER_ID
				);

			const siteLabel = document.createElement('label');
			siteLabel.textContent = 'Available shop / approved building';
			siteLabel.style.display = 'block';
			siteLabel.style.marginTop = '8px';
			const siteSelect = document.createElement('select');
			this.styleControl(siteSelect);
			sites.forEach((site) =>
			{
				const option = document.createElement('option');
				option.value = site.id;
				const existing = this.creatorStudio.getBusinessForSite(site.id);
				option.textContent = site.name +
					(existing === undefined ? '' : ' · ' + existing.businessName);
				siteSelect.appendChild(option);
			});
			siteSelect.value = this.selectedCreatorSiteId;
			siteLabel.appendChild(siteSelect);
			this.content.appendChild(siteLabel);
			siteSelect.addEventListener('change', () =>
			{
				this.selectedCreatorSiteId = siteSelect.value;
				this.render();
			});

			if (currentBusiness !== undefined && !canEdit)
			{
				this.appendText('This business belongs to another local owner. You cannot edit or remove it.');
			}
			const businessName = this.makeCreatorInput(
				this.content,
				'Business name',
				'text',
				currentBusiness === undefined ? '' : currentBusiness.businessName,
				48
			);
			const ownerName = this.makeCreatorInput(
				this.content,
				'Owner name',
				'text',
				currentBusiness === undefined ?
					this.builderProgress.getProfile().displayName :
					currentBusiness.ownerName,
				32
			);
			const categoryLabel = document.createElement('label');
			categoryLabel.textContent = 'Business category';
			categoryLabel.style.display = 'block';
			categoryLabel.style.marginTop = '8px';
			const category = document.createElement('select');
			this.styleControl(category);
			CREATOR_BUSINESS_CATEGORIES.forEach((value) =>
			{
				const option = document.createElement('option');
				option.value = value;
				option.textContent = value.charAt(0).toUpperCase() + value.slice(1);
				category.appendChild(option);
			});
			category.value = currentBusiness === undefined ?
				'general' : currentBusiness.category;
			categoryLabel.appendChild(category);
			this.content.appendChild(categoryLabel);

			const primaryColor = this.makeCreatorInput(
				this.content,
				'Signboard colour',
				'color',
				currentBusiness === undefined ? '#24543b' : currentBusiness.primaryColor,
				0
			);
			const accentColor = this.makeCreatorInput(
				this.content,
				'Accent colour',
				'color',
				currentBusiness === undefined ? '#f0c45a' : currentBusiness.accentColor,
				0
			);
			const description = this.makeCreatorTextarea(
				this.content,
				'Business description',
				currentBusiness === undefined ? '' : currentBusiness.description,
				160
			);

			[
				businessName,
				ownerName,
				category,
				primaryColor,
				accentColor,
				description
			].forEach((control) => control.disabled = !canEdit);

			const preview = document.createElement('div');
			preview.style.boxSizing = 'border-box';
			preview.style.minHeight = '116px';
			preview.style.marginTop = '10px';
			preview.style.padding = '12px';
			preview.style.border = '5px solid ' + accentColor.value;
			preview.style.borderRadius = '6px';
			preview.style.background = primaryColor.value;
			preview.style.color = '#ffffff';
			preview.style.textShadow = '0 1px 3px #000';
			const logo = document.createElement('strong');
			logo.textContent = 'LOGO';
			logo.style.display = 'inline-block';
			logo.style.padding = '9px';
			logo.style.marginRight = '10px';
			logo.style.border = '1px solid ' + accentColor.value;
			preview.appendChild(logo);
			const previewName = document.createElement('strong');
			previewName.style.fontSize = '20px';
			preview.appendChild(previewName);
			const previewOwner = document.createElement('div');
			preview.appendChild(previewOwner);
			const previewDescription = document.createElement('div');
			previewDescription.style.marginTop = '7px';
			preview.appendChild(previewDescription);
			const updatePreview = (): void =>
			{
				preview.style.background = primaryColor.value;
				preview.style.borderColor = accentColor.value;
				logo.style.borderColor = accentColor.value;
				previewName.textContent = businessName.value.trim() || 'Business name preview';
				previewOwner.textContent = (ownerName.value.trim() || 'Owner name') +
					' · ' + category.value.toUpperCase();
				previewDescription.textContent =
					description.value.trim() || 'Business description preview';
			};
			[
				businessName,
				ownerName,
				category,
				primaryColor,
				accentColor,
				description
			].forEach((control) =>
			{
				control.addEventListener('input', updatePreview);
				control.addEventListener('change', updatePreview);
			});
			updatePreview();
			this.content.appendChild(preview);

			const publish = this.makeButton('RUN / PUBLISH', () =>
			{
				const draft: CreatorBusinessDraft = {
					businessName: businessName.value,
					ownerName: ownerName.value,
					category: this.getCreatorCategory(category.value),
					primaryColor: primaryColor.value,
					accentColor: accentColor.value,
					description: description.value
				};
				const result = this.creatorStudio.publishBusiness(
					this.selectedCreatorSiteId,
					draft,
					LOCAL_CREATOR_OWNER_ID
				);
				this.notify(this.describeCreatorPublishResult(result.status, result.reward,
					result.visibleInWorld));
				this.render();
			});
			publish.disabled = !canEdit;
			this.content.appendChild(publish);
		}

		this.appendHeading('Published businesses · device-local and unverified');
		this.creatorStudio.getPublishedBusinesses().forEach((business) =>
		{
			const card = this.makeCard(
				business.businessName,
				business.ownerName + ' · ' + business.category + ' · ' +
					business.description + ' · ' +
					(business.ownerId === LOCAL_CREATOR_OWNER_ID ?
						'You own this local signboard' :
						'Owned by another local player')
			);
			if (this.creatorStudio.canManageBusiness(
				business.id,
				LOCAL_CREATOR_OWNER_ID
			))
			{
				card.appendChild(this.makeButton('Edit signboard', () =>
				{
					this.selectedCreatorSiteId = business.siteId;
					this.render();
				}));
				card.appendChild(this.makeButton('Remove signboard', () =>
				{
					const result = this.creatorStudio.removeBusiness(
						business.id,
						LOCAL_CREATOR_OWNER_ID
					);
					this.notify(result === 'removed' ?
						'Business signboard removed from this device and the world.' :
						'Could not remove the signboard: ' + result.replace(/_/g, ' ') + '.');
					this.render();
				}));
			}
			this.content.appendChild(card);
		});
	}

	private describeCreatorPublishResult(
		status: string,
		reward: string,
		visibleInWorld: boolean
	): string
	{
		if (status === 'published')
		{
			const rewardMessage = reward === 'awarded' ?
				' Device-local, unverified builder XP awarded once.' :
				reward === 'already_awarded' ?
					' The one-time device-local reward was already claimed.' :
					reward === 'save_failed' ?
						' The business is saved, but XP could not be saved.' : '';
			return 'Signboard published on this device.' +
				(visibleInWorld ? ' It is attached to the selected shop.' :
					' It will appear when the selected shop is loaded.') + rewardMessage;
		}
		if (status === 'updated')
		{
			return 'Your signboard changes were saved on this device. No repeat XP reward was added.';
		}
		if (status === 'business_owned_by_another')
		{
			return 'This building has a signboard owned by another local player.';
		}
		if (status === 'storage_unavailable')
		{
			return 'Signboard was not published: browser storage is unavailable or access was denied.';
		}
		if (status === 'storage_error')
		{
			return 'Signboard was not published: the local save failed.';
		}
		if (status === 'invalid_business')
		{
			return 'Check the business name, owner name, colours and description.';
		}
		return 'This is not an available approved shop. Choose another building.';
	}

	private makeCreatorInput(
		container: HTMLElement,
		label: string,
		type: 'text' | 'color',
		value: string,
		maxLength: number
	): HTMLInputElement
	{
		const wrapper = document.createElement('label');
		wrapper.textContent = label;
		wrapper.style.display = 'block';
		wrapper.style.marginTop = '8px';
		const input = document.createElement('input');
		input.type = type;
		input.value = value;
		if (maxLength > 0)
		{
			input.maxLength = maxLength;
		}
		input.style.display = 'block';
		input.style.boxSizing = 'border-box';
		input.style.width = '100%';
		input.style.padding = '7px';
		input.style.marginTop = '4px';
		input.style.background = '#101716';
		input.style.color = '#f5f0e8';
		wrapper.appendChild(input);
		container.appendChild(wrapper);
		return input;
	}

	private getCreatorCategory(value: string): CreatorBusinessCategory
	{
		return CREATOR_BUSINESS_CATEGORIES.filter((category) => category === value)[0] ||
			'general';
	}

	private makeCreatorTextarea(
		container: HTMLElement,
		label: string,
		value: string,
		maxLength: number
	): HTMLTextAreaElement
	{
		const wrapper = document.createElement('label');
		wrapper.textContent = label;
		wrapper.style.display = 'block';
		wrapper.style.marginTop = '8px';
		const textarea = document.createElement('textarea');
		textarea.value = value;
		textarea.maxLength = maxLength;
		textarea.rows = 3;
		textarea.style.display = 'block';
		textarea.style.boxSizing = 'border-box';
		textarea.style.width = '100%';
		textarea.style.padding = '7px';
		textarea.style.marginTop = '4px';
		textarea.style.background = '#101716';
		textarea.style.color = '#f5f0e8';
		wrapper.appendChild(textarea);
		container.appendChild(wrapper);
		return textarea;
	}

	private describeProjectAcceptance(result: ProjectAcceptanceResult): string
	{
		switch (result)
		{
			case 'accepted':
				return 'Project accepted. Complete the stage on an owned plot for a one-time device-local, unverified virtual reward.';
			case 'completed':
				return 'Project checked against this device save. Device-local, unverified virtual rewards added once; not verified online.';
			case 'invalid_project':
				return 'That project is not on the approved board.';
			case 'already_completed':
				return 'This project reward has already been claimed on this device.';
			case 'project_locked':
				return 'Complete the earlier project first.';
			case 'project_in_progress':
				return 'Finish or continue your active project first.';
			case 'save_failed':
				return 'The project could not be saved. Check browser storage and try again.';
			default:
				return 'Project status is unavailable.';
		}
	}

	private renderBank(): void
	{
		this.appendHeading('Bank & currency exchange');
		this.appendText(
			'Cash ₦' + this.life.walletNgn.toLocaleString() +
			' · Bank $' + this.life.bankUsd.toLocaleString() +
			' · Bank £' + this.life.bankGbp.toLocaleString()
		);
		this.content.appendChild(this.makeButton('Exchange ₦150,000 for $100', () =>
		{
			if (this.life.exchangeToUsd(100))
			{
				this.onProfileChange();
				this.render();
			}
			else
			{
				this.notify('Not enough Naira for this exchange.');
			}
		}));
		this.content.appendChild(this.makeButton('Exchange ₦95,000 for £50', () =>
		{
			if (this.life.exchangeToGbp(50))
			{
				this.onProfileChange();
				this.render();
			}
			else
			{
				this.notify('Not enough Naira for this exchange.');
			}
		}));
	}

	private renderFlights(): void
	{
		this.onFlightsOpened();
		this.appendHeading('Murtala Muhammed Airport · Global Flights');
		this.appendText('Select a route, choose a cabin and seat, then check in at the airport.');
		this.actions.getFlights().forEach((flight) =>
		{
			this.appendCard(
				flight.destination,
				'From ₦' + flight.fare_ngn.toLocaleString() + ' · ' +
					(flight.available ? 'Offline destination ready' : 'Destination map pack pending'),
				this.makeButton('Choose cabin & seat', () =>
				{
					this.selectedFlight = flight;
					this.selectedCabinClass = 'Economy';
					this.selectedSeatCode = '2A';
					this.render();
				})
			);
		});
		if (this.selectedFlight !== undefined)
		{
			this.renderFlightSeatMap(this.selectedFlight);
		}
		const nigeria = this.life.manifest.countries.filter((country) => country.id === 'NG')[0];
		if (nigeria !== undefined)
		{
			this.appendHeading('Interstate Bus Terminal · 36 States');
			nigeria.regions.forEach((region) =>
			{
				const status = region.available ?
					'Active map pack' :
					'Map pack pending · route listed';
				this.appendCard(region.name, status);
			});
		}
	}

	private renderFlightSeatMap(flight: GlobalFlight): void
	{
		this.appendHeading('LOS  →  ' + flight.destination.toUpperCase() + ' · SEAT SELECTION');
		this.appendText('Cabin choice changes your fare. Gold seats are window, pale seats are aisle, and blue seats are middle.');
		const classes: Array<{ name: FlightCabinClass; multiplier: number }> = [
			{ name: 'Economy', multiplier: 1 },
			{ name: 'Business', multiplier: 2.4 },
			{ name: 'First Class', multiplier: 4.8 }
		];
		const cabinRow = document.createElement('div');
		cabinRow.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin:8px 0';
		classes.forEach((cabin) =>
		{
			const button = this.makeButton(cabin.name, () =>
			{
				this.selectedCabinClass = cabin.name;
				this.render();
			});
			button.style.background = this.selectedCabinClass === cabin.name ? '#806a12' : '#283138';
			cabinRow.appendChild(button);
		});
		this.content.appendChild(cabinRow);
		const seatMap = document.createElement('div');
		seatMap.style.cssText =
			'display:grid;grid-template-columns:repeat(3,minmax(45px,1fr)) 18px repeat(3,minmax(45px,1fr));' +
			'gap:6px;max-width:380px;margin:12px auto;padding:12px;border:1px solid rgba(255,255,255,.15);' +
			'border-radius:12px;background:rgba(255,255,255,.035)';
		const seats = ['1A', '1B', '1C', '', '1D', '1E', '1F', '2A', '2B', '2C', '', '2D', '2E', '2F'];
		seats.forEach((seatCode) =>
		{
			if (seatCode.length === 0)
			{
				const aisle = document.createElement('div');
				seatMap.appendChild(aisle);
				return;
			}
			const seatType: FlightSeatType = /[AF]$/.test(seatCode) ? 'Window' :
				/[CD]$/.test(seatCode) ? 'Aisle' : 'Middle';
			const button = this.makeButton(seatCode, () =>
			{
				this.selectedSeatCode = seatCode;
				this.render();
			});
			button.style.padding = '9px 3px';
			button.style.background = this.selectedSeatCode === seatCode ? '#a98132' :
				seatType === 'Window' ? '#66521e' :
					seatType === 'Aisle' ? '#42504e' : '#283c49';
			button.title = seatType + ' seat';
			seatMap.appendChild(button);
		});
		this.content.appendChild(seatMap);
		const seatType: FlightSeatType = /[AF]$/.test(this.selectedSeatCode) ? 'Window' :
			/[CD]$/.test(this.selectedSeatCode) ? 'Aisle' : 'Middle';
		const cabinMultiplier = this.selectedCabinClass === 'First Class' ? 4.8 :
			this.selectedCabinClass === 'Business' ? 2.4 : 1;
		const seatSurcharge = seatType === 'Window' ? 1200 : seatType === 'Aisle' ? 700 : 0;
		const fareNgn = Math.ceil(flight.fare_ngn * cabinMultiplier + seatSurcharge);
		this.appendText(
			this.selectedCabinClass + ' · ' + this.selectedSeatCode + ' ' + seatType +
			' · Estimated fare ₦' + fareNgn.toLocaleString('en-NG')
		);
		if (!flight.available)
		{
			this.appendText('Preview only: the destination map is not installed, so no fare is charged and the world will not change.');
		}
		this.content.appendChild(this.makeButton(
			flight.available ? 'Check in & board' : 'Preview cabin & route',
			() =>
			{
				const selection: FlightSeatSelection = {
					cabinClass: this.selectedCabinClass,
					seatType,
					seatCode: this.selectedSeatCode,
					fareNgn
				};
				const previewOnly = !flight.available;
				if (!previewOnly && !this.actions.bookFlight(flight.id, fareNgn))
				{
					this.notify('Booking failed. Confirm the destination pack and Naira balance.');
					return;
				}
				this.open = false;
				this.panel.style.display = 'none';
				this.hideLauncher(false);
				this.onFlightSequence(flight, selection, previewOnly);
			}
		));
		this.content.appendChild(this.makeButton('Choose another route', () =>
		{
			this.selectedFlight = undefined;
			this.render();
		}));
	}

	private renderRichList(): void
	{
		this.appendHeading('Forbes Global Rich List · Local save');
		this.appendCard(
			'Dare · ' + this.life.identityBadge,
			'Estimated net worth ₦' + Math.floor(this.life.netWorthNgn).toLocaleString() +
				' · ' + this.life.lifestyle,
			this.makeButton('Refresh valuation', () => this.render())
		);
		this.appendText('Rankings are local prototype data; no external service is contacted.');
	}

	private renderEmpire(): void
	{
		this.appendHeading('Business Empire · Street Cred ' + this.life.streetCred.toLocaleString());
		this.appendText(
			'Passive income: ₦' + this.empire.getTotalHourlyIncomeNgn().toLocaleString() +
			' per game hour. Businesses save locally and pause with game time.'
		);
		this.empire.getBusinesses().forEach((business) =>
		{
			const description = business.owned ?
				'Level ' + business.level + ' · staff ' + business.staff + '/' +
					business.staffCapacity + ' · ₦' + business.hourlyIncomeNgn.toLocaleString() +
					'/game hour' +
					(business.id === 'danfo_transport_fleet' ?
						' · ' + business.fleetSize + ' OSM-route Danfo bus(es)' : '') :
				business.description + ' · Acquire for ₦' +
					business.acquisitionCostNgn.toLocaleString();
			const card = this.makeCard(business.name, description);
			if (!business.owned)
			{
				card.appendChild(this.makeButton('Acquire business', () =>
				{
					if (this.empire.buyBusiness(business.id))
					{
						this.onProfileChange();
						this.render();
					}
					else
					{
						this.notify('Business purchase failed. Check your Naira balance.');
					}
				}));
			}
			else
			{
				const hire = this.makeButton(
					'Hire staff · ₦' + business.hireCostNgn.toLocaleString(),
					() =>
					{
						if (this.empire.hireStaff(business.id))
						{
							this.onProfileChange();
							this.render();
						}
						else
						{
							this.notify('Staff hiring failed. Check your balance and available positions.');
						}
					}
				);
				hire.disabled = business.staff >= business.staffCapacity;
				card.appendChild(hire);
				const upgrade = this.makeButton(
					'Upgrade · ₦' + business.upgradeCostNgn.toLocaleString(),
					() =>
					{
						if (this.empire.upgradeBusiness(business.id))
						{
							this.onProfileChange();
							this.render();
						}
						else
						{
							this.notify('Upgrade unavailable. Check your balance or maximum level.');
						}
					}
				);
				upgrade.disabled = business.level >= 4;
				card.appendChild(upgrade);
			}
			this.content.appendChild(card);
		});

		const techHubOwned = this.empire.getBusinesses().some((business) =>
			business.id === 'mainland_tech_hub' && business.owned
		);
		if (techHubOwned)
		{
			this.appendHeading('Mainland Tech Hub · Remote & Office Contracts');
			this.empire.getTechContracts().forEach((contract) =>
			{
				const card = this.makeCard(
					contract.workType + ' · ' + contract.title,
					contract.description + ' · ₦' + contract.payoutNgn.toLocaleString()
				);
				const action = this.makeButton(
					contract.completed ? 'Contract complete' : 'Complete contract',
					() =>
					{
						if (this.empire.completeTechContract(contract.id))
						{
							this.onProfileChange();
							this.render();
						}
						else
						{
							this.notify('This contract is unavailable or has already been completed.');
						}
					}
				);
				action.disabled = contract.completed;
				card.appendChild(action);
				this.content.appendChild(card);
			});
		}

		this.appendHeading('Record Label · Artists & Releases');
		if (!this.empire.getBusinesses().some((business) =>
			business.id === 'afrobeats_record_label' && business.owned
		))
		{
			this.appendText('Acquire the Afrobeats Record Label before signing artists.');
		}
		this.empire.getLabelArtists().forEach((artist) =>
		{
			const signed = this.empire.getSignedArtistIds().indexOf(artist.id) !== -1;
			const card = this.makeCard(
				artist.name,
				signed ? 'Signed to your label.' : 'Original in-game artist · signing fee ₦45,000.'
			);
			if (!signed)
			{
				card.appendChild(this.makeButton('Sign artist · ₦45,000', () =>
				{
					if (this.empire.signArtist(artist.id))
					{
						this.onProfileChange();
						this.render();
					}
					else
					{
						this.notify('Artist signing failed. Own the label and check your balance.');
					}
				}));
			}
			this.content.appendChild(card);
		});
		this.empire.getAvailableLabelTracks().forEach((track) =>
		{
			this.appendCard(
				'Release · ' + track.title,
				track.artist + ' · original generated in-game radio instrumental',
				this.makeButton('Release on Eko Pulse', () =>
				{
					if (this.empire.releaseTrack(track.id))
					{
						this.onProfileChange();
						this.render();
					}
				})
			);
		});
		const concertReady = this.empire.canHostConcert();
		const concert = this.makeButton(
			concertReady ?
				'Host Detty December concert · ₦60,000' :
				this.empire.getConcertCooldownSeconds() > 0 ?
					'Concert cooldown · ' +
						Math.ceil(this.empire.getConcertCooldownSeconds() / 60) + ' game min' :
					'Release a track to unlock concerts',
			() =>
			{
				if (this.empire.hostConcert())
				{
					this.onProfileChange();
					this.render();
				}
				else
				{
					this.notify('Concert unavailable. Release a label track and check your balance.');
				}
			}
		);
		concert.disabled = !concertReady;
		this.content.appendChild(concert);
	}

	private renderRadio(): void
	{
		this.appendHeading('Lagos Street Radio');
		this.appendText(
			'Original procedural instrumental audio; no streaming service or paid API is used. ' +
			'Hold R while driving, then release to select a station.'
		);
		const current = this.radio.getCurrentStation();
		this.appendCard(
			current.name,
			current.style + ' · ' + this.radio.getNowPlaying()
		);
		this.radio.getStations().forEach((station) =>
		{
			const button = this.makeButton(
				(this.radio.isPlaying() && station.id === current.id ? 'ON AIR · ' : '') +
					station.name + ' · ' + station.style,
				() =>
				{
					if (this.radio.playStation(station.id))
					{
						this.render();
					}
				}
			);
			this.content.appendChild(button);
		});
		this.content.appendChild(this.makeButton('Radio off · ambience only', () =>
		{
			this.radio.playStation('off');
			this.render();
		}));
		if (this.empire.getReleasedTracks().length > 0)
		{
			this.appendHeading('Label releases · Afrobeats Heat');
			this.empire.getReleasedTracks().forEach((track) =>
			{
				this.appendText(track.title + ' · ' + track.artist);
			});
			this.content.appendChild(this.makeButton('Next label track', () =>
			{
				this.radio.nextTrack();
				this.render();
			}));
		}
		const volumeLabel = document.createElement('label');
		volumeLabel.textContent = 'Radio volume';
		volumeLabel.style.display = 'block';
		volumeLabel.style.marginTop = '12px';
		const volume = document.createElement('input');
		volume.type = 'range';
		volume.min = '0';
		volume.max = '0.5';
		volume.step = '0.01';
		volume.value = String(this.radio.getVolume());
		volume.style.width = '100%';
		volume.addEventListener('input', () =>
			this.radio.setVolume(Number(volume.value))
		);
		volumeLabel.appendChild(volume);
		this.content.appendChild(volumeLabel);
		const ambienceLabel = document.createElement('label');
		ambienceLabel.textContent = 'Street ambience / horns';
		ambienceLabel.style.display = 'block';
		ambienceLabel.style.marginTop = '12px';
		const ambience = document.createElement('input');
		ambience.type = 'range';
		ambience.min = '0';
		ambience.max = '1';
		ambience.step = '0.01';
		ambience.value = String(this.radio.getAmbienceVolume());
		ambience.style.width = '100%';
		ambience.addEventListener('input', () =>
			this.radio.setAmbienceVolume(Number(ambience.value))
		);
		ambienceLabel.appendChild(ambience);
		this.content.appendChild(ambienceLabel);
	}

	private renderElections(): void
	{
		this.appendHeading('Elections · Simulated campaign standings');
		this.appendText(
			'Fictional candidates, funding and polling units for gameplay only; not live or official results.'
		);
		const offices: LagosElectionOffice[] = ['LGA', 'State Governor', 'Presidential'];
		const officeButtons = document.createElement('div');
		officeButtons.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:5px';
		offices.forEach((office) =>
		{
			const button = this.makeButton(office, () =>
			{
				this.selectedElectionOffice = office;
				this.render();
			});
			button.style.background = this.selectedElectionOffice === office ? '#806a12' : '#283138';
			officeButtons.appendChild(button);
		});
		this.content.appendChild(officeButtons);
		this.elections.getStandings(this.selectedElectionOffice).forEach((candidate) =>
		{
			const card = this.makeCard(
				candidate.name + ' · ' + candidate.party,
				candidate.supportPercent.toFixed(1) + '% simulated support · ₦' +
					candidate.campaignFundingNgn.toLocaleString() + ' campaign funding'
			);
			card.appendChild(this.makeButton('Fund campaign · ₦5,000', () =>
			{
				if (this.elections.fundCampaign(candidate.id, 5000))
				{
					this.onProfileChange();
					this.render();
				}
				else
				{
					this.notify('Campaign funding failed. You need at least ₦5,000.');
				}
			}));
			this.content.appendChild(card);
		});
		this.appendHeading('Polling units · open M map');
		this.elections.getPollingUnits().forEach((unit) =>
		{
			this.appendText(
				unit.name.replace(' · simulated', '') + ' · ' +
				unit.latitude.toFixed(4) + ', ' + unit.longitude.toFixed(4)
			);
		});
	}

	private renderRewards(): void
	{
		this.appendHeading('Virtual Rewards');
		this.appendText('Loyalty balance · ' + this.life.loyaltyPoints.toLocaleString() + ' LP');
		this.appendText(
			'Loyalty Points are for in-game progression only. No cash, airtime or data prizes are available.'
		);
		this.appendText(
			'Daily check-in streak · ' + this.life.dailyCheckInStreak + ' day(s)'
		);
		const today = new Date().toISOString().slice(0, 10);
		const checkedInToday = this.life.lastCheckInDate === today;
		const checkIn = this.makeButton(
			checkedInToday ? 'Checked in today' : 'Daily check-in',
			() =>
			{
				const result = this.life.claimDailyCheckIn();
				this.onProfileChange();
				this.notify(result.claimed ?
					(result.milestoneAwarded ?
						'Seven-day check-in streak · Loyalty +50 LP.' :
						'Daily check-in recorded · ' + result.streak + ' day streak.') :
					'Today’s check-in is already recorded.');
				this.render();
			}
		);
		checkIn.disabled = checkedInToday;
		this.content.appendChild(checkIn);

		const briefcaseClaimed = this.life.lastBriefcaseDate === today;
		this.appendCard(
			'Daily Landmark Briefcase',
			briefcaseClaimed ?
				'Collected today · +75 LP.' :
				'Find the gold briefcase beacon in the city and press E · +75 LP once per UTC day.'
		);
	}

	private appendHeading(text: string, subtitle?: string): void
	{
		const heading = document.createElement('h3');
		heading.textContent = text;
		heading.style.margin = '8px 0';
		this.content.appendChild(heading);
		if (subtitle !== undefined)
		{
			this.appendText(subtitle);
		}
	}

	private appendText(text: string): void
	{
		const paragraph = document.createElement('p');
		paragraph.textContent = text;
		paragraph.style.margin = '6px 0';
		this.content.appendChild(paragraph);
	}

	private appendCard(title: string, description: string, action?: HTMLButtonElement): HTMLDivElement
	{
		const card = this.makeCard(title, description);
		if (action !== undefined)
		{
			card.appendChild(action);
		}
		this.content.appendChild(card);
		return card;
	}

	private makeCard(title: string, description: string): HTMLDivElement
	{
		const card = document.createElement('div');
		card.style.padding = '8px';
		card.style.margin = '6px 0';
		card.style.border = '1px solid rgba(255,255,255,.18)';
		card.style.borderRadius = '8px';
		const heading = document.createElement('strong');
		heading.textContent = title;
		card.appendChild(heading);
		const details = document.createElement('div');
		details.textContent = description;
		details.style.color = '#c9c4ba';
		card.appendChild(details);
		return card;
	}

	private makeButton(label: string, action: () => void): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		this.styleControl(button);
		button.style.marginTop = '6px';
		button.style.cursor = 'pointer';
		button.addEventListener('click', action);
		return button;
	}

	private styleControl(element: HTMLSelectElement | HTMLButtonElement): void
	{
		element.style.boxSizing = 'border-box';
		element.style.width = '100%';
		element.style.padding = '7px';
		element.style.marginBottom = '5px';
		element.style.color = '#f5f0e8';
		element.style.background = '#252a2e';
		element.style.border = '1px solid #687077';
		element.style.borderRadius = '4px';
	}

	private isTypingTarget(target: EventTarget): boolean
	{
		const element = target as HTMLElement;
		return element !== null &&
			(element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' ||
				element.tagName === 'SELECT' || element.isContentEditable);
	}

	private hideLauncher(hidden: boolean): void
	{
		if (this.launcher !== null)
		{
			this.launcher.style.visibility = hidden ? 'hidden' : 'visible';
		}
	}
}
