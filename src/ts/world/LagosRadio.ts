export interface LagosRadioStation
{
	id: string;
	name: string;
	style: string;
	tempo: number;
	rootFrequency: number;
}

export interface LagosRadioTrack
{
	title: string;
	artist: string;
}

const stations: LagosRadioStation[] = [
	{ id: 'lagos-cruise', name: 'Lagos Cruise FM', style: 'Lagos street groove', tempo: 104, rootFrequency: 55 },
	{ id: 'afrobeats-heat', name: 'Afrobeats Heat', style: 'Afrobeats-inspired instrumental', tempo: 112, rootFrequency: 62 },
	{ id: 'street-fuji', name: 'Street Fuji', style: 'Fuji-inspired percussion groove', tempo: 96, rootFrequency: 49 },
	{ id: 'off', name: 'Off', style: 'Street ambience only', tempo: 0, rootFrequency: 0 }
];

export class LagosRadio
{
	private notify: (message: string) => void;
	private isInVehicle: () => boolean;
	private audioContext?: AudioContext;
	private masterGain?: GainNode;
	private ambienceGain?: GainNode;
	private source?: AudioBufferSourceNode;
	private currentStation: LagosRadioStation = stations[0];
	private playing: boolean = false;
	private volume: number = 0.18;
	private ambienceVolume: number = 0.06;
	private ambienceOscillators: OscillatorNode[] = [];
	private hornTimer: number;
	private wheel: HTMLDivElement;
	private wheelButtons: HTMLButtonElement[] = [];
	private wheelSelection: HTMLSpanElement;
	private wheelIndex: number = 0;
	private wheelOpen: boolean = false;
	private releasedTracks: LagosRadioTrack[] = [];
	private trackIndex: number = 0;

	constructor(notify: (message: string) => void, isInVehicle: () => boolean)
	{
		this.notify = notify;
		this.isInVehicle = isInVehicle;
		this.createRadioWheel();
		document.addEventListener('keydown', (event) => this.onKeyDown(event), false);
		document.addEventListener('keyup', (event) => this.onKeyUp(event), false);
		window.addEventListener('blur', () => this.closeWheel(false), false);
	}

	public getStations(): LagosRadioStation[]
	{
		return stations.slice();
	}

	public getCurrentStation(): LagosRadioStation
	{
		return this.currentStation;
	}

	public isPlaying(): boolean
	{
		return this.playing;
	}

	public getVolume(): number
	{
		return this.volume;
	}

	public setVolume(volume: number): void
	{
		this.volume = Math.max(0, Math.min(1, volume));
		if (this.masterGain !== undefined)
		{
			this.masterGain.gain.value = this.volume;
		}
	}

	public getAmbienceVolume(): number
	{
		return this.ambienceVolume;
	}

	public setAmbienceVolume(volume: number): void
	{
		this.ambienceVolume = Math.max(0, Math.min(1, volume));
		if (this.ambienceGain !== undefined)
		{
			this.ambienceGain.gain.setTargetAtTime(
				this.ambienceVolume,
				this.audioContext.currentTime,
				0.08
			);
		}
	}

	public getReleasedTracks(): LagosRadioTrack[]
	{
		return this.releasedTracks.slice();
	}

	public getNowPlaying(): string
	{
		if (this.currentStation.id === 'off')
		{
			return 'Street ambience · radio off';
		}
		if (this.currentStation.id === 'afrobeats-heat' && this.releasedTracks.length > 0)
		{
			const track = this.releasedTracks[this.trackIndex % this.releasedTracks.length];
			return track.title + ' · ' + track.artist + ' (label release)';
		}
		return 'Original generated instrumental · ' + this.currentStation.name;
	}

	public addLabelTrack(title: string, artist: string): void
	{
		if (title.length === 0 || artist.length === 0 ||
			this.releasedTracks.some((track) => track.title === title && track.artist === artist))
		{
			return;
		}
		this.releasedTracks.push({ title, artist });
		this.trackIndex = this.releasedTracks.length - 1;
	}

	public playStation(stationId: string): boolean
	{
		const station = stations.filter((entry) => entry.id === stationId)[0];
		if (station === undefined)
		{
			return false;
		}
		this.currentStation = station;
		this.stopSource();
		if (!this.ensureAudioContext())
		{
			return false;
		}
		this.startStreetAmbience();
		if (station.id === 'off')
		{
			this.playing = false;
			return true;
		}

		const source = this.audioContext.createBufferSource();
		source.buffer = this.createInstrumentalBuffer(this.getPlaybackStation(station));
		source.loop = true;
		source.connect(this.masterGain);
		this.source = source;
		this.playing = true;
		this.audioContext.resume().then(() =>
		{
			if (this.source === source && this.playing)
			{
				source.start();
			}
		}).catch((error: Error) =>
		{
			if (this.source === source)
			{
				this.source = undefined;
				this.playing = false;
			}
			console.error('Unable to start Lagos Street Radio audio.', error);
			this.notify('Street Radio could not start in this browser.');
		});
		return true;
	}

	public stop(): void
	{
		this.playing = false;
		this.stopSource();
	}

	public nextStation(): LagosRadioStation
	{
		const index = stations.indexOf(this.currentStation);
		this.currentStation = stations[(index + 1) % stations.length];
		this.playStation(this.currentStation.id);
		return this.currentStation;
	}

	public nextTrack(): void
	{
		if (this.releasedTracks.length > 0)
		{
			this.trackIndex = (this.trackIndex + 1) % this.releasedTracks.length;
			if (this.playing && this.currentStation.id === 'afrobeats-heat')
			{
				this.playStation(this.currentStation.id);
			}
		}
	}

	private onKeyDown(event: KeyboardEvent): void
	{
		const target = event.target as HTMLElement;
		if (target === null ||
			target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
			target.tagName === 'SELECT' || target.isContentEditable)
		{
			return;
		}
		if (this.wheelOpen)
		{
			if (event.code === 'ArrowRight' || event.code === 'ArrowDown')
			{
				this.selectWheelStation(1);
				event.preventDefault();
			}
			else if (event.code === 'ArrowLeft' || event.code === 'ArrowUp')
			{
				this.selectWheelStation(-1);
				event.preventDefault();
			}
			else if (event.code === 'Escape')
			{
				this.closeWheel(false);
				event.preventDefault();
			}
			event.stopImmediatePropagation();
			return;
		}
		if (event.code === 'KeyR' && !event.repeat && !event.shiftKey && this.isInVehicle())
		{
			this.openWheel();
			event.preventDefault();
		}
	}

	private onKeyUp(event: KeyboardEvent): void
	{
		if (event.code === 'KeyR' && this.wheelOpen)
		{
			this.closeWheel(true);
			event.preventDefault();
		}
	}

	private createRadioWheel(): void
	{
		this.wheel = document.createElement('div');
		this.wheel.setAttribute('role', 'dialog');
		this.wheel.setAttribute('aria-label', 'Lagos radio wheel');
		this.wheel.style.cssText =
			'position:fixed;inset:0;z-index:18000;display:none;align-items:center;' +
			'justify-content:center;color:#fff;font:12px/1.3 Arial,sans-serif;' +
			'background:rgba(4,8,10,.68);backdrop-filter:blur(4px);pointer-events:auto';
		const ring = document.createElement('div');
		ring.style.cssText =
			'position:relative;width:min(78vw,330px);height:min(78vw,330px);' +
			'max-height:330px;border:1px solid rgba(241,210,133,.48);border-radius:50%;' +
			'background:radial-gradient(circle,rgba(17,26,28,.98) 0 34%,rgba(9,15,17,.75) 35% 100%);' +
			'box-shadow:0 20px 70px rgba(0,0,0,.55)';
		const center = document.createElement('div');
		center.style.cssText =
			'position:absolute;inset:35%;display:flex;flex-direction:column;' +
			'align-items:center;justify-content:center;text-align:center';
		const brand = document.createElement('strong');
		brand.textContent = 'LAGOS RADIO';
		brand.style.cssText = 'color:#e9cb76;font-size:9px;letter-spacing:1.5px';
		this.wheelSelection = document.createElement('span');
		this.wheelSelection.style.cssText =
			'margin-top:7px;max-width:95px;font-size:11px;font-weight:700';
		center.appendChild(brand);
		center.appendChild(this.wheelSelection);
		ring.appendChild(center);
		stations.forEach((station, index) =>
		{
			const button = document.createElement('button');
			button.type = 'button';
			button.textContent = station.name;
			button.setAttribute('aria-pressed', 'false');
			button.style.cssText =
				'position:absolute;left:50%;top:50%;width:112px;min-height:42px;padding:8px 10px;' +
				'transform:translate(-50%,-50%);color:#f5f0e8;background:rgba(9,15,17,.94);' +
				'border:1px solid rgba(255,255,255,.2);border-radius:2px;font:700 10px Arial,sans-serif;' +
				'letter-spacing:.5px;cursor:pointer';
			const angle = -Math.PI / 2 + index * Math.PI * 2 / stations.length;
			button.style.left = (50 + Math.cos(angle) * 39) + '%';
			button.style.top = (50 + Math.sin(angle) * 39) + '%';
			button.addEventListener('mouseenter', () =>
			{
				this.wheelIndex = index;
				this.updateWheelSelection();
			});
			button.addEventListener('click', () =>
			{
				this.wheelIndex = index;
				this.closeWheel(true);
			});
			this.wheelButtons.push(button);
			ring.appendChild(button);
		});
		const hint = document.createElement('div');
		hint.textContent = 'HOLD R · ARROWS TO TUNE · RELEASE TO SELECT';
		hint.style.cssText =
			'position:absolute;left:50%;bottom:-34px;width:100%;transform:translateX(-50%);' +
			'color:rgba(255,255,255,.72);font-size:8px;letter-spacing:1px;text-align:center';
		ring.appendChild(hint);
		this.wheel.appendChild(ring);
		document.body.appendChild(this.wheel);
	}

	private openWheel(): void
	{
		this.wheelOpen = true;
		const currentIndex = stations.indexOf(this.currentStation);
		this.wheelIndex = currentIndex < 0 ? 0 : currentIndex;
		this.updateWheelSelection();
		this.wheel.style.display = 'flex';
	}

	private closeWheel(applySelection: boolean): void
	{
		if (!this.wheelOpen)
		{
			return;
		}
		this.wheelOpen = false;
		this.wheel.style.display = 'none';
		if (applySelection)
		{
			this.playStation(stations[this.wheelIndex].id);
		}
	}

	private selectWheelStation(offset: number): void
	{
		this.wheelIndex = (this.wheelIndex + offset + stations.length) % stations.length;
		this.updateWheelSelection();
	}

	private updateWheelSelection(): void
	{
		this.wheelSelection.textContent = stations[this.wheelIndex].name;
		this.wheelButtons.forEach((button, index) =>
		{
			const selected = index === this.wheelIndex;
			button.setAttribute('aria-pressed', selected ? 'true' : 'false');
			button.style.borderColor = selected ? '#f0ce72' : 'rgba(255,255,255,.2)';
			button.style.color = selected ? '#f0ce72' : '#f5f0e8';
		});
	}

	private ensureAudioContext(): boolean
	{
		if (this.audioContext !== undefined)
		{
			return true;
		}
		if (typeof AudioContext === 'undefined')
		{
			this.notify('Street Radio is not supported by this browser.');
			return false;
		}
		try
		{
			this.audioContext = new AudioContext();
			this.masterGain = this.audioContext.createGain();
			this.masterGain.gain.value = this.volume;
			this.masterGain.connect(this.audioContext.destination);
			this.ambienceGain = this.audioContext.createGain();
			this.ambienceGain.gain.value = this.ambienceVolume;
			this.ambienceGain.connect(this.audioContext.destination);
			return true;
		}
		catch (error)
		{
			console.error('Unable to initialize Lagos Street Radio audio.', error);
			this.notify('Street Radio could not initialize in this browser.');
			return false;
		}
	}

	private startStreetAmbience(): void
	{
		if (this.audioContext === undefined || this.ambienceGain === undefined ||
			this.ambienceOscillators.length > 0)
		{
			return;
		}
		[55, 82.4].forEach((frequency, index) =>
		{
			const oscillator = this.audioContext.createOscillator();
			const gain = this.audioContext.createGain();
			oscillator.type = 'sine';
			oscillator.frequency.value = frequency;
			gain.gain.value = index === 0 ? 0.045 : 0.018;
			oscillator.connect(gain);
			gain.connect(this.ambienceGain);
			oscillator.start();
			this.ambienceOscillators.push(oscillator);
		});
		this.scheduleTrafficHorn();
	}

	private scheduleTrafficHorn(): void
	{
		this.hornTimer = window.setTimeout(() =>
		{
			if (this.audioContext !== undefined && this.ambienceGain !== undefined &&
				this.isInVehicle() && this.ambienceVolume > 0.02)
			{
				const now = this.audioContext.currentTime;
				const horn = this.audioContext.createOscillator();
				const envelope = this.audioContext.createGain();
				horn.type = 'sawtooth';
				horn.frequency.setValueAtTime(392, now);
				horn.frequency.setValueAtTime(330, now + 0.45);
				envelope.gain.setValueAtTime(0.0001, now);
				envelope.gain.linearRampToValueAtTime(0.12, now + 0.05);
				envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
				horn.connect(envelope);
				envelope.connect(this.ambienceGain);
				horn.start(now);
				horn.stop(now + 0.95);
			}
			this.scheduleTrafficHorn();
		}, 18000 + Math.random() * 16000);
	}

	private stopSource(): void
	{
		if (this.source !== undefined)
		{
			try
			{
				this.source.stop();
			}
			catch (error)
			{
				if (!(error instanceof DOMException))
				{
					throw error;
				}
			}
			this.source.disconnect();
			this.source = undefined;
		}
	}

	private createInstrumentalBuffer(station: LagosRadioStation): AudioBuffer
	{
		const context = this.audioContext;
		if (context === undefined)
		{
			throw new Error('Audio context must exist before generating a radio buffer.');
		}
		const duration = 4;
		const buffer = context.createBuffer(1, context.sampleRate * duration, context.sampleRate);
		const samples = buffer.getChannelData(0);
		const beatLength = 60 / station.tempo;
		const notes = [1, 1.12246, 1.25992, 1.33484, 1.49831, 1.68179, 1.88775, 2];
		for (let i = 0; i < samples.length; i++)
		{
			const time = i / context.sampleRate;
			const beatPosition = (time % beatLength) / beatLength;
			const beatNumber = Math.floor(time / beatLength) % 4;
			const kickEnvelope = Math.exp(-beatPosition * 14);
			const kickFrequency = 42 + 35 * kickEnvelope;
			const kick = Math.sin(2 * Math.PI * kickFrequency * time) *
				kickEnvelope * (beatNumber === 0 || beatNumber === 2 ? 0.34 : 0.18);
			const noiseSeed = Math.sin(i * 12.9898 + station.tempo * 78.233) * 43758.5453;
			const noise = (noiseSeed - Math.floor(noiseSeed)) * 2 - 1;
			const hatEnvelope = beatPosition < 0.14 ?
				Math.exp(-beatPosition * 34) : 0;
			const snareBeat = beatNumber === 1 || beatNumber === 3;
			const snareEnvelope = snareBeat && beatPosition < 0.2 ?
				Math.exp(-beatPosition * 22) : 0;
			const noteIndex = Math.floor(time / (beatLength / 2)) % notes.length;
			const bass = Math.sin(2 * Math.PI * station.rootFrequency * notes[noteIndex] * time) *
				Math.exp(-beatPosition * 4) * 0.16;
			samples[i] = kick + bass + noise * (hatEnvelope * 0.055 + snareEnvelope * 0.11);
		}
		return buffer;
	}

	private getPlaybackStation(station: LagosRadioStation): LagosRadioStation
	{
		if (station.id !== 'afrobeats-heat' || this.releasedTracks.length === 0)
		{
			return station;
		}
		const variation = this.trackIndex % this.releasedTracks.length;
		return Object.assign({}, station, {
			tempo: station.tempo + variation * 4,
			rootFrequency: station.rootFrequency * Math.pow(2, variation / 12)
		});
	}
}
