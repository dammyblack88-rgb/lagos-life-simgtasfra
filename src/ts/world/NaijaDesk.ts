import { CityJob, GlobalLifeSystem } from '../lagos/GlobalLifeSystem';
import { EmpireManager } from './EmpireManager';

export interface NaijaDeskActions
{
	getJobs(): CityJob[];
	startShift(jobId: string): boolean;
}

type DeskApp = 'desktop' | 'work' | 'bank' | 'city-wire' | 'empire';

export class NaijaDesk
{
	private life: GlobalLifeSystem;
	private actions: NaijaDeskActions;
	private notify: (message: string) => void;
	private onIncomeEarned: () => void;
	private empire: EmpireManager;
	private overlay: HTMLDivElement;
	private windowPanel: HTMLDivElement;
	private content: HTMLDivElement;
	private activeApp: DeskApp = 'desktop';
	private openState: boolean = false;

	constructor(
		life: GlobalLifeSystem,
		actions: NaijaDeskActions,
		notify: (message: string) => void,
		onIncomeEarned: () => void,
		empire: EmpireManager
	)
	{
		this.life = life;
		this.actions = actions;
		this.notify = notify;
		this.onIncomeEarned = onIncomeEarned;
		this.empire = empire;
		this.overlay = document.createElement('div');
		this.overlay.style.cssText =
			'position:fixed;inset:0;z-index:15000;display:none;align-items:center;' +
			'justify-content:center;padding:18px;box-sizing:border-box;color:#f5f0e8;' +
			'background:radial-gradient(ellipse at 60% 10%,rgba(44,91,99,.78),rgba(8,14,18,.96) 68%);' +
			'font:14px/1.45 Arial,sans-serif;backdrop-filter:blur(8px);pointer-events:auto';
		this.windowPanel = document.createElement('div');
		this.windowPanel.style.cssText =
			'width:min(920px,100%);height:min(650px,100%);display:flex;flex-direction:column;' +
			'overflow:hidden;border:1px solid rgba(233,198,105,.6);border-radius:18px;' +
			'background:linear-gradient(145deg,rgba(17,29,33,.98),rgba(9,14,18,.98));' +
			'box-shadow:0 28px 90px rgba(0,0,0,.62)';
		this.overlay.appendChild(this.windowPanel);
		document.body.appendChild(this.overlay);
		this.content = document.createElement('div');
		this.content.style.cssText = 'flex:1;overflow:auto;padding:20px';
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
	}

	public open(): void
	{
		this.openState = true;
		this.activeApp = 'desktop';
		this.overlay.style.display = 'flex';
		this.render();
	}

	public isOpen(): boolean
	{
		return this.openState;
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		if (!this.openState || event.code !== 'Escape')
		{
			return;
		}
		event.preventDefault();
		this.close();
	}

	private close(): void
	{
		this.openState = false;
		this.overlay.style.display = 'none';
	}

	private render(): void
	{
		while (this.windowPanel.firstChild !== null)
		{
			this.windowPanel.removeChild(this.windowPanel.firstChild);
		}
		const topBar = document.createElement('header');
		topBar.style.cssText =
			'display:flex;align-items:center;justify-content:space-between;gap:12px;' +
			'padding:12px 18px;border-bottom:1px solid rgba(255,255,255,.11);' +
			'background:rgba(255,255,255,.035)';
		const brand = document.createElement('strong');
		brand.textContent = 'NAIJADESK  /  PERSONAL WORKSPACE';
		brand.style.cssText = 'letter-spacing:1.2px;color:#f2d889';
		const status = document.createElement('span');
		status.textContent = '₦' + this.life.walletNgn.toLocaleString('en-NG') +
			'  ·  ' + this.life.identityBadge;
		status.style.cssText = 'font-size:11px;color:#d4dad7;text-align:right';
		const close = this.makeButton('Close  ×', () => this.close());
		close.style.width = 'auto';
		close.style.flex = 'none';
		topBar.appendChild(brand);
		topBar.appendChild(status);
		topBar.appendChild(close);
		this.windowPanel.appendChild(topBar);
		this.windowPanel.appendChild(this.content);
		this.renderApp();
	}

	private renderApp(): void
	{
		while (this.content.firstChild !== null)
		{
			this.content.removeChild(this.content.firstChild);
		}
		if (this.activeApp !== 'desktop')
		{
			this.addButton('← Desktop', () =>
			{
				this.activeApp = 'desktop';
				this.render();
			}, 'back');
		}
		switch (this.activeApp)
		{
			case 'desktop':
				this.renderDesktop();
				break;
			case 'work':
				this.renderWork();
				break;
			case 'bank':
				this.renderBank();
				break;
			case 'city-wire':
				this.renderCityWire();
				break;
			case 'empire':
				this.renderEmpire();
				break;
		}
	}

	private renderDesktop(): void
	{
		const greeting = document.createElement('div');
		greeting.style.cssText = 'max-width:640px;margin:12px auto 28px;text-align:center';
		const title = document.createElement('h1');
		title.textContent = 'Your next move starts here.';
		title.style.cssText = 'margin:0 0 8px;font-size:clamp(25px,5vw,40px);letter-spacing:-1px';
		const subtitle = document.createElement('p');
		subtitle.textContent = this.life.homeLabel + '  ·  ' + this.life.lifePath.name;
		subtitle.style.color = '#c9d1cf';
		greeting.appendChild(title);
		greeting.appendChild(subtitle);
		this.content.appendChild(greeting);
		const apps = document.createElement('div');
		apps.style.cssText =
			'display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;' +
			'max-width:760px;margin:auto';
		this.addAppTile(apps, 'WORK BOARD', 'Company shifts and local remote gigs', 'work');
		this.addAppTile(apps, 'NAIRA BANK', 'Cash, rent and estate bills', 'bank');
		this.addAppTile(apps, 'EKO CITY WIRE', 'Local headlines and public polls', 'city-wire');
		this.addAppTile(apps, 'BUSINESS EMPIRE', 'Danfo, tech, music and property income', 'empire');
		this.content.appendChild(apps);
	}

	private renderEmpire(): void
	{
		const heading = document.createElement('h2');
		heading.textContent = 'Business Empire · Street Cred ' + this.life.streetCred.toLocaleString();
		heading.style.cssText = 'margin:8px 0;color:#f2d889';
		this.content.appendChild(heading);
		const income = document.createElement('p');
		income.textContent =
			'Current passive income · ₦' +
			this.empire.getTotalHourlyIncomeNgn().toLocaleString('en-NG') + ' per game hour';
		income.style.color = '#c9d1cf';
		this.content.appendChild(income);
		this.empire.getBusinesses().forEach((business) =>
		{
			const card = document.createElement('section');
			card.style.cssText =
				'padding:14px;margin:10px 0;border:1px solid rgba(255,255,255,.13);' +
				'border-radius:12px;background:rgba(255,255,255,.035)';
			const title = document.createElement('strong');
			title.textContent = business.name;
			card.appendChild(title);
			const detail = document.createElement('p');
			detail.textContent = business.owned ?
				'Level ' + business.level + ' · staff ' + business.staff + '/' +
					business.staffCapacity + ' · ₦' + business.hourlyIncomeNgn.toLocaleString() +
					'/game hour' :
				business.description + ' · ₦' + business.acquisitionCostNgn.toLocaleString() +
					' to acquire';
			detail.style.cssText = 'margin:6px 0;color:#c9d1cf;font-size:12px';
			card.appendChild(detail);
			if (business.owned)
			{
				card.appendChild(this.makeButton(
					'Hire staff · ₦' + business.hireCostNgn.toLocaleString(),
					() => this.runEmpireAction(() => this.empire.hireStaff(business.id))
				));
				card.appendChild(this.makeButton(
					'Upgrade · ₦' + business.upgradeCostNgn.toLocaleString(),
					() => this.runEmpireAction(() => this.empire.upgradeBusiness(business.id))
				));
			}
			else
			{
				card.appendChild(this.makeButton(
					'Acquire business',
					() => this.runEmpireAction(() => this.empire.buyBusiness(business.id))
				));
			}
			this.content.appendChild(card);
		});
		const techHubOwned = this.empire.getBusinesses().some((business) =>
			business.id === 'mainland_tech_hub' && business.owned
		);
		if (techHubOwned)
		{
			const contractsHeading = document.createElement('h3');
			contractsHeading.textContent = 'Remote & Office Contracts';
			contractsHeading.style.color = '#f2d889';
			this.content.appendChild(contractsHeading);
			this.empire.getTechContracts().forEach((contract) =>
			{
				const card = document.createElement('section');
				card.style.cssText =
					'padding:14px;margin:10px 0;border:1px solid rgba(255,255,255,.13);' +
					'border-radius:12px;background:rgba(255,255,255,.035)';
				const title = document.createElement('strong');
				title.textContent = contract.workType + ' · ' + contract.title;
				const detail = document.createElement('p');
				detail.textContent = contract.description + ' · ₦' +
					contract.payoutNgn.toLocaleString('en-NG');
				detail.style.cssText = 'margin:6px 0;color:#c9d1cf;font-size:12px';
				card.appendChild(title);
				card.appendChild(detail);
				const action = this.makeButton(
					contract.completed ? 'Contract complete' : 'Complete contract',
					() =>
					{
						if (this.empire.completeTechContract(contract.id))
						{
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
	}

	private runEmpireAction(action: () => boolean): void
	{
		if (!action())
		{
			this.notify('Business action unavailable. Check your balance, staff capacity or business level.');
			return;
		}
		this.notify('Business portfolio updated.');
		this.render();
	}

	private addAppTile(parent: HTMLDivElement, title: string, detail: string, app: DeskApp): void
	{
		const tile = this.makeButton(title + '\n' + detail, () =>
		{
			this.activeApp = app;
			this.render();
		}, 'tile');
		parent.appendChild(tile);
	}

	private renderWork(): void
	{
		this.addHeading('Work Board', 'Physical shifts across Lagos and short local contracts.');
		this.actions.getJobs().forEach((job) =>
		{
			const needsCV = job.id === 'vi_corporate' &&
				!this.life.hasSubmittedCV(job.id);
			const card = this.makeCard(
				job.title + '  /  ' + job.company,
				'₦' + job.shift_pay_ngn.toLocaleString('en-NG') +
					' after a ' + Math.ceil(job.duration_seconds / 60) + '-minute shift' +
					(needsCV ? ' · Submit your CV from the phone Jobs app first.' : '')
			);
			const apply = this.makeButton(needsCV ? 'CV required · open Phone > Jobs' : 'Apply & start shift', () =>
			{
				if (this.actions.startShift(job.id))
				{
					this.notify('Shift started: ' + job.title + '.');
					this.close();
				}
				else
				{
					this.notify('Finish your current shift before applying for another.');
				}
			}, 'action');
			apply.disabled = needsCV;
			card.appendChild(apply);
			this.content.appendChild(card);
		});
		const remote = this.makeCard(
			'Remote client note',
			'Write a clear 35-character client update to complete this local freelance task.'
		);
		const input = document.createElement('textarea');
		input.maxLength = 180;
		input.placeholder = 'Type your client update…';
		input.style.cssText =
			'width:100%;min-height:74px;box-sizing:border-box;padding:10px;color:#f5f0e8;' +
			'background:#10191d;border:1px solid rgba(255,255,255,.2);border-radius:8px';
		const taskId = 'client-note-mainland-01';
		const submit = this.makeButton(
			this.life.completedRemoteTaskIds.indexOf(taskId) !== -1 ?
				'Task completed' : 'Submit report · ₦1,200',
			() =>
			{
				if (this.life.completedRemoteTaskIds.indexOf(taskId) !== -1)
				{
					this.notify('This client task has already been paid.');
					return;
				}
				if (input.value.trim().length < 35)
				{
					this.notify('The client update needs at least 35 characters.');
					return;
				}
				if (this.life.completeRemoteTask(taskId, 1200))
				{
					this.onIncomeEarned();
					this.notify('Client report accepted · ₦1,200 paid.');
					this.render();
				}
			},
			'action'
		);
		submit.disabled = this.life.completedRemoteTaskIds.indexOf(taskId) !== -1;
		remote.appendChild(input);
		remote.appendChild(submit);
		this.content.appendChild(remote);
	}

	private renderBank(): void
	{
		this.addHeading('Naira Bank', 'A local account overview. No external service is contacted.');
		this.content.appendChild(this.makeCard(
			'Available cash',
			'₦' + this.life.walletNgn.toLocaleString('en-NG')
		));
		this.content.appendChild(this.makeCard(
			'Bills due',
			'₦' + this.life.pendingBillsNgn.toLocaleString('en-NG') +
				'  ·  ' + this.life.homeLabel
		));
		const pay = this.makeButton('Pay outstanding bills', () =>
		{
			if (this.life.payBills())
			{
				this.notify('Rent / estate bills paid in full.');
			}
			else
			{
				this.notify('Bills are clear, or you need more cash to pay them.');
			}
			this.render();
		}, 'action');
		pay.disabled = this.life.pendingBillsNgn <= 0 ||
			this.life.walletNgn < this.life.pendingBillsNgn;
		this.content.appendChild(pay);
	}

	private renderCityWire(): void
	{
		this.addHeading('Eko City Wire', 'Offline local bulletin · editorial and election content is fictional.');
		this.content.appendChild(this.makeCard(
			'Mainland morning',
			'Traffic is building near the bus stops. Allow extra time for the Ikorodu Road commute.'
		));
		this.content.appendChild(this.makeCard(
			'Community poll · transport',
			'Candidate A: safer bus interchanges and more feeder routes. Candidate B: repair roads first and publish project costs.'
		));
		this.content.appendChild(this.makeCard(
			'Community poll · power',
			'Candidate C: expand public grid maintenance. Candidate D: support neighborhood solar and verified mini-grids.'
		));
	}

	private addHeading(title: string, subtitle: string): void
	{
		const heading = document.createElement('h2');
		heading.textContent = title;
		heading.style.cssText = 'margin:8px 0 4px;font-size:25px';
		const detail = document.createElement('p');
		detail.textContent = subtitle;
		detail.style.cssText = 'margin:0 0 18px;color:#c5cfcc';
		this.content.appendChild(heading);
		this.content.appendChild(detail);
	}

	private makeCard(title: string, detail: string): HTMLDivElement
	{
		const card = document.createElement('div');
		card.style.cssText =
			'margin:10px 0;padding:16px;border:1px solid rgba(255,255,255,.12);' +
			'border-radius:12px;background:rgba(255,255,255,.04)';
		const heading = document.createElement('strong');
		heading.textContent = title;
		const body = document.createElement('p');
		body.textContent = detail;
		body.style.cssText = 'margin:6px 0;color:#c5cfcc';
		card.appendChild(heading);
		card.appendChild(body);
		return card;
	}

	private makeButton(
		label: string,
		action: () => void,
		variant: 'tile' | 'action' | 'back' = 'action'
	): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.cssText = variant === 'tile' ?
			'min-height:132px;padding:20px;text-align:left;white-space:pre-line;' +
				'color:#f5f0e8;background:linear-gradient(135deg,rgba(45,76,79,.8),rgba(20,30,34,.9));' +
				'border:1px solid rgba(226,195,107,.35);border-radius:14px;font-weight:700;' +
				'letter-spacing:.7px;cursor:pointer' :
			'padding:9px 13px;color:#f5f0e8;background:rgba(226,195,107,.14);' +
				'border:1px solid rgba(226,195,107,.38);border-radius:8px;cursor:pointer';
		if (variant === 'back')
		{
			button.style.marginBottom = '12px';
		}
		button.disabled = false;
		button.addEventListener('click', action);
		return button;
	}

	private addButton(label: string, action: () => void, variant: 'back'): void
	{
		this.content.appendChild(this.makeButton(label, action, variant));
	}
}
