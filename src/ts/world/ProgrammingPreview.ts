export const PROGRAMMING_PREVIEW_SANDBOX = 'allow-scripts';
export const MAX_PLAYGROUND_CODE_LENGTH = 12000;

function escapeClosingTag(source: string, tagName: string): string
{
	const pattern = new RegExp('</' + tagName, 'gi');
	return source.replace(pattern, '<\\/' + tagName);
}

export function buildProgrammingPreviewDocument(
	html: string,
	css: string,
	javascript: string
): string
{
	if (html.length > MAX_PLAYGROUND_CODE_LENGTH ||
		css.length > MAX_PLAYGROUND_CODE_LENGTH ||
		javascript.length > MAX_PLAYGROUND_CODE_LENGTH)
	{
		throw new Error('Each playground editor is limited to 12,000 characters.');
	}

	const policy = [
		"default-src 'none'",
		"script-src 'unsafe-inline'",
		"style-src 'unsafe-inline'",
		'img-src data: blob:',
		'media-src data: blob:',
		'font-src data:',
		"connect-src 'none'",
		"form-action 'none'",
		"base-uri 'none'",
		"object-src 'none'",
		"navigate-to 'none'"
	].join('; ');

	return '<!doctype html><html><head><meta charset="utf-8">' +
		'<meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
		'<meta name="viewport" content="width=device-width,initial-scale=1">' +
		'<style>' + escapeClosingTag(css, 'style') + '</style></head><body>' +
		html + '<script>' + escapeClosingTag(javascript, 'script') +
		'</script></body></html>';
}
