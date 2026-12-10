import {
	BuilderProgressManager,
	PlaygroundDraft,
	PlaygroundDraftSaveResult
} from './BuilderProgressManager';
import {
	PROGRAMMING_CHALLENGES,
	validateProgrammingChallenge
} from './ProgrammingChallenges';
import {
	buildProgrammingPreviewDocument,
	MAX_PLAYGROUND_CODE_LENGTH,
	PROGRAMMING_PREVIEW_SANDBOX
} from './ProgrammingPreview';

export class ProgrammingPlayground
{
	private progress: BuilderProgressManager;
	private draft: PlaygroundDraft;
	private activeChallengeId: string = PROGRAMMING_CHALLENGES[0].id;

	constructor(progress: BuilderProgressManager)
	{
		this.progress = progress;
		this.draft = progress.getPlaygroundDraft();
	}

	public render(container: HTMLElement): void
	{
		const notice = document.createElement('p');
		notice.textContent =
			'Your code runs only in the isolated preview below. It is not uploaded or sent anywhere.';
		notice.style.padding = '10px';
		notice.style.border = '1px solid rgba(115,190,145,.5)';
		notice.style.borderRadius = '6px';
		container.appendChild(notice);

		const workspace = document.createElement('div');
		workspace.style.display = 'grid';
		workspace.style.gridTemplateColumns = 'repeat(auto-fit, minmax(280px, 1fr))';
		workspace.style.gap = '12px';
		container.appendChild(workspace);

		const editorPanel = this.createPanel();
		const previewPanel = this.createPanel();
		workspace.appendChild(editorPanel);
		workspace.appendChild(previewPanel);

		const challengeHeading = document.createElement('strong');
		challengeHeading.textContent = 'Coding challenge';
		editorPanel.appendChild(challengeHeading);
		const challengeSelect = document.createElement('select');
		challengeSelect.setAttribute('aria-label', 'Select a coding challenge');
		challengeSelect.style.display = 'block';
		challengeSelect.style.width = '100%';
		challengeSelect.style.margin = '6px 0';
		challengeSelect.style.padding = '7px';
		challengeSelect.style.background = '#101716';
		challengeSelect.style.color = '#f5f0e8';
		PROGRAMMING_CHALLENGES.forEach((challenge) =>
		{
			const option = document.createElement('option');
			option.value = challenge.id;
			option.textContent = challenge.title;
			challengeSelect.appendChild(option);
		});
		challengeSelect.value = this.activeChallengeId;
		editorPanel.appendChild(challengeSelect);

		const instructions = document.createElement('p');
		instructions.textContent = PROGRAMMING_CHALLENGES[0].instructions;
		instructions.style.margin = '4px 0 8px';
		editorPanel.appendChild(instructions);
		challengeSelect.addEventListener('change', () =>
		{
			this.activeChallengeId = challengeSelect.value;
			const selected = PROGRAMMING_CHALLENGES.filter((challenge) =>
				challenge.id === this.activeChallengeId
			)[0];
			instructions.textContent = selected === undefined ? '' : selected.instructions;
		});

		const htmlEditor = this.createEditor(editorPanel, 'HTML', this.draft.html);
		const cssEditor = this.createEditor(editorPanel, 'CSS', this.draft.css);
		const javascriptEditor = this.createEditor(
			editorPanel,
			'JavaScript',
			this.draft.javascript
		);
		htmlEditor.addEventListener('input', () => this.draft.html = htmlEditor.value);
		cssEditor.addEventListener('input', () => this.draft.css = cssEditor.value);
		javascriptEditor.addEventListener(
			'input',
			() => this.draft.javascript = javascriptEditor.value
		);

		const iframe = document.createElement('iframe');
		iframe.title = 'Isolated programming preview';
		iframe.setAttribute('sandbox', PROGRAMMING_PREVIEW_SANDBOX);
		iframe.setAttribute('referrerpolicy', 'no-referrer');
		iframe.style.width = '100%';
		iframe.style.height = '280px';
		iframe.style.border = '1px solid rgba(206,177,116,.45)';
		iframe.style.borderRadius = '6px';
		iframe.style.background = '#fff';
		previewPanel.appendChild(iframe);

		const status = document.createElement('p');
		status.setAttribute('aria-live', 'polite');
		status.style.minHeight = '36px';
		previewPanel.appendChild(status);

		previewPanel.appendChild(this.createButton('Run isolated preview', () =>
		{
			this.readEditors(htmlEditor, cssEditor, javascriptEditor);
			try
			{
				iframe.srcdoc = buildProgrammingPreviewDocument(
					this.draft.html,
					this.draft.css,
					this.draft.javascript
				);
				status.textContent = 'Preview refreshed in a sandboxed frame.';
			}
			catch (error)
			{
				status.textContent = error instanceof Error ? error.message : String(error);
			}
		}));
		iframe.srcdoc = buildProgrammingPreviewDocument(
			this.draft.html,
			this.draft.css,
			this.draft.javascript
		);

		editorPanel.appendChild(this.createButton('Save Draft on this device', () =>
		{
			this.readEditors(htmlEditor, cssEditor, javascriptEditor);
			let result = this.progress.savePlaygroundDraft(this.draft);
			if (result === 'overwrite_confirmation_required')
			{
				if (!window.confirm(
					'A saved draft already exists. Replace it with the current editors?'
				))
				{
					status.textContent = 'Existing saved draft was kept unchanged.';
					return;
				}
				result = this.progress.savePlaygroundDraft(this.draft, true);
			}
			status.textContent = this.describeDraftSaveResult(result);
		}));

		editorPanel.appendChild(this.createButton('Load Draft', () =>
		{
			if (!this.progress.hasSavedPlaygroundDraft())
			{
				status.textContent = 'There is no saved draft on this device to load.';
				return;
			}
			const savedDraft = this.progress.getPlaygroundDraft();
			if (!this.areDraftsEqual(this.draft, savedDraft) &&
				!window.confirm(
					'Loading the saved draft will discard your current editor changes. Continue?'
				))
			{
				status.textContent = 'Current editor changes were kept.';
				return;
			}
			this.draft = savedDraft;
			htmlEditor.value = savedDraft.html;
			cssEditor.value = savedDraft.css;
			javascriptEditor.value = savedDraft.javascript;
			iframe.srcdoc = buildProgrammingPreviewDocument(
				savedDraft.html,
				savedDraft.css,
				savedDraft.javascript
			);
			status.textContent = 'Saved draft loaded from this device.';
		}));

		editorPanel.appendChild(this.createButton('Check challenge', () =>
		{
			this.readEditors(htmlEditor, cssEditor, javascriptEditor);
			const passed = validateProgrammingChallenge(
				this.activeChallengeId,
				this.draft.html,
				this.draft.css,
				this.draft.javascript
			);
			if (!passed)
			{
				status.textContent = 'Not complete yet. Follow the challenge checklist.';
			}
			else
			{
				status.textContent = this.progress.completeCodingChallenge(this.activeChallengeId) ?
					'Challenge complete. Device-local, unverified virtual Builder XP and points earned once.' :
					'Already completed, or local progress could not be saved.';
			}
		}));

		editorPanel.appendChild(document.createTextNode(
			'Each editor is limited to ' + MAX_PLAYGROUND_CODE_LENGTH.toLocaleString() +
			' characters. Preview resources and network connections are blocked.'
		));
		this.renderIdeaAndPortfolio(container, htmlEditor, cssEditor, javascriptEditor, status);
	}

	private readEditors(
		htmlEditor: HTMLTextAreaElement,
		cssEditor: HTMLTextAreaElement,
		javascriptEditor: HTMLTextAreaElement
	): void
	{
		this.draft.html = htmlEditor.value;
		this.draft.css = cssEditor.value;
		this.draft.javascript = javascriptEditor.value;
	}

	private describeDraftSaveResult(result: PlaygroundDraftSaveResult): string
	{
		switch (result)
		{
			case 'saved':
				return 'Draft saved on this device only. It is not uploaded or verified.';
			case 'unchanged':
				return 'The current draft is already saved on this device.';
			case 'storage_unavailable':
				return 'Draft not saved: browser storage is unavailable or access was denied.';
			case 'storage_full':
				return 'Draft not saved: browser storage is full. Free browser storage space and try again.';
			case 'storage_error':
				return 'Draft not saved: browser storage reported an error.';
			case 'invalid_draft':
				return 'Draft not saved: one or more editor contents exceed the allowed size.';
			case 'overwrite_confirmation_required':
				return 'Draft not saved: confirm before replacing the existing saved draft.';
			default:
				return 'Draft save status is unavailable.';
		}
	}

	private areDraftsEqual(first: PlaygroundDraft, second: PlaygroundDraft): boolean
	{
		return first.html === second.html &&
			first.css === second.css &&
			first.javascript === second.javascript;
	}

	private renderIdeaAndPortfolio(
		container: HTMLElement,
		htmlEditor: HTMLTextAreaElement,
		cssEditor: HTMLTextAreaElement,
		javascriptEditor: HTMLTextAreaElement,
		status: HTMLParagraphElement
	): void
	{
		const localProjects = document.createElement('div');
		localProjects.style.display = 'grid';
		localProjects.style.gridTemplateColumns = 'repeat(auto-fit, minmax(240px, 1fr))';
		localProjects.style.gap = '12px';
		localProjects.style.marginTop = '12px';
		container.appendChild(localProjects);

		const ideaPanel = this.createPanel();
		const portfolioPanel = this.createPanel();
		localProjects.appendChild(ideaPanel);
		localProjects.appendChild(portfolioPanel);

		const ideaHeading = document.createElement('strong');
		ideaHeading.textContent = 'Save a world-building idea';
		ideaPanel.appendChild(ideaHeading);
		const ideaTitle = this.createSmallInput('Idea title');
		const ideaDescription = this.createSmallTextarea('Describe your idea');
		ideaPanel.appendChild(ideaTitle);
		ideaPanel.appendChild(ideaDescription);
		ideaPanel.appendChild(this.createButton('Save idea locally', () =>
		{
			status.textContent = this.progress.submitIdea(
				ideaTitle.value,
				ideaDescription.value
			) ? 'Idea saved on this device. It has not been submitted to a team.' :
				'Add a title and description (up to 12,000 characters).';
		}));
		this.progress.getIdeas().slice(-3).forEach((idea) =>
		{
			const savedIdea = document.createElement('p');
			savedIdea.textContent = idea.title + ' · saved on this device only';
			ideaPanel.appendChild(savedIdea);
		});

		const portfolioHeading = document.createElement('strong');
		portfolioHeading.textContent = 'Save a portfolio project';
		portfolioPanel.appendChild(portfolioHeading);
		const projectTitle = this.createSmallInput('Project title');
		const projectDescription = this.createSmallTextarea('Short project description');
		portfolioPanel.appendChild(projectTitle);
		portfolioPanel.appendChild(projectDescription);
		portfolioPanel.appendChild(this.createButton('Save project locally', () =>
		{
			this.readEditors(htmlEditor, cssEditor, javascriptEditor);
			status.textContent = this.progress.savePortfolioProject(
				projectTitle.value,
				projectDescription.value,
				this.draft
			) ? 'Portfolio project saved on this device only.' :
				'Could not save. Check the title, project limit and editor lengths.';
		}));
		this.progress.getPortfolio().slice(-3).forEach((project) =>
		{
			const savedProject = document.createElement('p');
			savedProject.textContent = project.title + ' · saved locally';
			portfolioPanel.appendChild(savedProject);
		});
	}

	private createEditor(
		container: HTMLElement,
		label: string,
		value: string
	): HTMLTextAreaElement
	{
		const wrapper = document.createElement('label');
		wrapper.style.display = 'block';
		wrapper.style.marginTop = '8px';
		const labelText = document.createElement('span');
		labelText.textContent = label;
		labelText.style.display = 'block';
		wrapper.appendChild(labelText);
		const editor = document.createElement('textarea');
		editor.value = value;
		editor.maxLength = MAX_PLAYGROUND_CODE_LENGTH;
		editor.rows = 6;
		editor.spellcheck = false;
		editor.wrap = 'off';
		editor.setAttribute('aria-label', label + ' editor');
		editor.style.boxSizing = 'border-box';
		editor.style.width = '100%';
		editor.style.resize = 'vertical';
		editor.style.padding = '8px';
		editor.style.background = '#101716';
		editor.style.color = '#e6f4ea';
		editor.style.border = '1px solid rgba(206,177,116,.35)';
		editor.style.borderRadius = '5px';
		editor.style.font = '12px/1.4 Consolas, monospace';
		wrapper.appendChild(editor);
		container.appendChild(wrapper);
		return editor;
	}

	private createSmallInput(placeholder: string): HTMLInputElement
	{
		const input = document.createElement('input');
		input.type = 'text';
		input.placeholder = placeholder;
		input.maxLength = 32;
		input.style.boxSizing = 'border-box';
		input.style.width = '100%';
		input.style.marginTop = '8px';
		input.style.padding = '8px';
		input.style.background = '#101716';
		input.style.color = '#f5f0e8';
		return input;
	}

	private createSmallTextarea(placeholder: string): HTMLTextAreaElement
	{
		const textarea = document.createElement('textarea');
		textarea.placeholder = placeholder;
		textarea.maxLength = 12000;
		textarea.rows = 3;
		textarea.style.boxSizing = 'border-box';
		textarea.style.width = '100%';
		textarea.style.marginTop = '8px';
		textarea.style.padding = '8px';
		textarea.style.background = '#101716';
		textarea.style.color = '#f5f0e8';
		return textarea;
	}

	private createPanel(): HTMLDivElement
	{
		const panel = document.createElement('div');
		panel.style.boxSizing = 'border-box';
		panel.style.minWidth = '0';
		panel.style.padding = '10px';
		panel.style.border = '1px solid rgba(206,177,116,.3)';
		panel.style.borderRadius = '7px';
		panel.style.background = 'rgba(0,0,0,.2)';
		return panel;
	}

	private createButton(label: string, action: () => void): HTMLButtonElement
	{
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.style.margin = '6px 5px 0 0';
		button.style.padding = '7px 9px';
		button.style.border = '1px solid rgba(206,177,116,.5)';
		button.style.borderRadius = '5px';
		button.style.background = '#283b32';
		button.style.color = '#f5f0e8';
		button.addEventListener('click', action);
		return button;
	}
}
