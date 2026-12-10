import {
	buildProgrammingPreviewDocument,
	MAX_PLAYGROUND_CODE_LENGTH,
	PROGRAMMING_PREVIEW_SANDBOX
} from './ProgrammingPreview';

function assertIncludes(value: string, expected: string, label: string): void
{
	if (value.indexOf(expected) === -1)
	{
		throw new Error(label + ': expected to find "' + expected + '".');
	}
}

function assertNotIncludes(value: string, unexpected: string, label: string): void
{
	if (value.indexOf(unexpected) !== -1)
	{
		throw new Error(label + ': did not expect "' + unexpected + '".');
	}
}

function assertThrows(action: () => void, label: string): void
{
	let threw = false;
	try
	{
		action();
	}
	catch (error)
	{
		threw = true;
	}
	if (!threw)
	{
		throw new Error(label + ': expected an error.');
	}
}

const preview = buildProgrammingPreviewDocument(
	'<main>Safe preview</main>',
	'body { color: green; } </style><script>bad()</script>',
	'const text = "</script><img src=x>";'
);
assertIncludes(preview, "connect-src 'none'", 'network access is blocked by CSP');
assertIncludes(preview, "default-src 'none'", 'unlisted resources are blocked by CSP');
assertIncludes(preview, '<\\/style', 'style end tags are escaped');
assertIncludes(preview, '<\\/script', 'script end tags are escaped');
assertEqualSandbox();
assertThrows(
	() => buildProgrammingPreviewDocument('x'.repeat(MAX_PLAYGROUND_CODE_LENGTH + 1), '', ''),
	'oversized editor input is rejected'
);

function assertEqualSandbox(): void
{
	if (PROGRAMMING_PREVIEW_SANDBOX !== 'allow-scripts')
	{
		throw new Error('Preview iframe must allow scripts only.');
	}
	assertNotIncludes(
		PROGRAMMING_PREVIEW_SANDBOX,
		'allow-same-origin',
		'preview does not share the game origin'
	);
}
