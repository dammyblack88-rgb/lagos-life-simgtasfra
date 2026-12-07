interface ClipDataEvent
{
	data: Blob;
}

interface ClipRecorderOptions
{
	mimeType?: string;
	videoBitsPerSecond?: number;
}

interface ClipMediaRecorder
{
	state: string;
	mimeType: string;
	ondataavailable: ((event: ClipDataEvent) => void) | null;
	onstop: (() => void) | null;
	onerror: (() => void) | null;
	start(timeslice?: number): void;
	stop(): void;
}

interface ClipMediaRecorderConstructor
{
	new(stream: MediaStream, options?: ClipRecorderOptions): ClipMediaRecorder;
	isTypeSupported?: (mimeType: string) => boolean;
}

interface CanvasWithCaptureStream extends HTMLCanvasElement
{
	captureStream?: (frameRate?: number) => MediaStream;
}

interface ClipRecordingSession
{
	recorder: ClipMediaRecorder;
	stream: MediaStream;
	chunks: Blob[];
	timeout: number;
	failed: boolean;
}

export class LagosClipRecorder
{
	private canvas: HTMLCanvasElement;
	private onStateChange: (recording: boolean) => void;
	private notify: (message: string) => void;
	private session?: ClipRecordingSession;

	constructor(
		canvas: HTMLCanvasElement,
		onStateChange: (recording: boolean) => void,
		notify: (message: string) => void
	)
	{
		this.canvas = canvas;
		this.onStateChange = onStateChange;
		this.notify = notify;
	}

	public toggle(): void
	{
		if (this.session === undefined)
		{
			this.start();
		}
		else
		{
			this.stop();
		}
	}

	private start(): void
	{
		const recorderConstructor = (window as Window & {
			MediaRecorder?: ClipMediaRecorderConstructor;
		}).MediaRecorder;
		const captureStream = (this.canvas as CanvasWithCaptureStream).captureStream;
		if (recorderConstructor === undefined || typeof captureStream !== 'function')
		{
			this.notify('This browser does not support local gameplay recording.');
			return;
		}

		let stream: MediaStream;
		try
		{
			stream = captureStream.call(this.canvas, 24);
		}
		catch (error)
		{
			console.error('Unable to capture the gameplay canvas.', error);
			this.notify('The gameplay canvas could not be captured.');
			return;
		}

		if (stream.getVideoTracks().length === 0)
		{
			stream.getTracks().forEach((track) => track.stop());
			this.notify('The browser did not provide a video track for recording.');
			return;
		}

		const mimeType = this.getSupportedMimeType(recorderConstructor);
		const options: ClipRecorderOptions = { videoBitsPerSecond: 2500000 };
		if (mimeType !== undefined)
		{
			options.mimeType = mimeType;
		}

		let recorder: ClipMediaRecorder;
		try
		{
			recorder = new recorderConstructor(stream, options);
		}
		catch (error)
		{
			stream.getTracks().forEach((track) => track.stop());
			console.error('Unable to create the gameplay clip recorder.', error);
			this.notify('This browser could not start a gameplay recording.');
			return;
		}

		const session: ClipRecordingSession = {
			recorder,
			stream,
			chunks: [],
			timeout: 0,
			failed: false
		};
		recorder.ondataavailable = (event: ClipDataEvent) =>
		{
			if (event.data.size > 0)
			{
				session.chunks.push(event.data);
			}
		};
		recorder.onstop = () => this.finish(session);
		recorder.onerror = () =>
		{
			session.failed = true;
			console.error('The gameplay clip recorder encountered an error.');
			this.notify('Recording failed; no clip was saved.');
			if (recorder.state === 'inactive')
			{
				this.finish(session);
			}
			else
			{
				try
				{
					recorder.stop();
				}
				catch (error)
				{
					console.error('Unable to stop the failed gameplay recording.', error);
					this.finish(session);
				}
			}
		};
		this.session = session;
		try
		{
			recorder.start(1000);
		}
		catch (error)
		{
			session.failed = true;
			console.error('Unable to begin the gameplay clip recording.', error);
			this.finish(session);
			this.notify('Recording could not be started.');
			return;
		}

		this.onStateChange(true);
		this.notify('Recording started. Stops after 30 seconds; a local export is requested.');
		session.timeout = window.setTimeout(() =>
		{
			if (this.session === session)
			{
				this.notify('30-second clip limit reached; requesting local export.');
				this.stop();
			}
		}, 30000);
	}

	private stop(): void
	{
		const session = this.session;
		if (session === undefined)
		{
			return;
		}
		window.clearTimeout(session.timeout);
		if (session.recorder.state === 'inactive')
		{
			this.finish(session);
			return;
		}
		try
		{
			session.recorder.stop();
		}
		catch (error)
		{
			session.failed = true;
			console.error('Unable to stop the gameplay clip recording.', error);
			this.finish(session);
			this.notify('Recording could not be stopped cleanly.');
		}
	}

	private finish(session: ClipRecordingSession): void
	{
		if (this.session !== session)
		{
			return;
		}
		this.session = undefined;
		window.clearTimeout(session.timeout);
		session.stream.getTracks().forEach((track) => track.stop());
		this.onStateChange(false);

		if (session.failed)
		{
			return;
		}
		const mimeType = session.recorder.mimeType || 'video/webm';
		const clip = new Blob(session.chunks, { type: mimeType });
		if (clip.size === 0)
		{
			this.notify('No video data was captured; no clip was saved.');
			return;
		}

		const extension = mimeType.indexOf('video/mp4') === 0 ? 'mp4' : 'webm';
		const downloadUrl = URL.createObjectURL(clip);
		const link = document.createElement('a');
		link.href = downloadUrl;
		link.download = 'one-world-lagos-' +
			new Date().toISOString().replace(/[:.]/g, '-') + '.' + extension;
		document.body.appendChild(link);
		link.click();
		link.remove();
		window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30000);
		this.notify('Clip export requested. Check your browser downloads.');
	}

	private getSupportedMimeType(
		recorderConstructor: ClipMediaRecorderConstructor
	): string | undefined
	{
		if (typeof recorderConstructor.isTypeSupported !== 'function')
		{
			return undefined;
		}
		const candidates = [
			'video/webm;codecs=vp9',
			'video/webm;codecs=vp8',
			'video/webm',
			'video/mp4'
		];
		for (const mimeType of candidates)
		{
			if (recorderConstructor.isTypeSupported(mimeType))
			{
				return mimeType;
			}
		}
		return undefined;
	}
}
