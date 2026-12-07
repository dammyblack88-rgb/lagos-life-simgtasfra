const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const root = path.resolve(__dirname, '..');
const python = process.platform === 'win32' ?
	path.join(root, '.venv', 'Scripts', 'python.exe') :
	path.join(root, '.venv', 'bin', 'python');

if (!fs.existsSync(python))
{
	console.error('Map installation requires the project .venv Python. Create .venv and install requirements first.');
	process.exitCode = 1;
}
else
{
	const result = childProcess.spawnSync(
		python,
		[path.join(root, 'fetch_lagos.py')].concat(process.argv.slice(2)),
		{ cwd: root, stdio: 'inherit' }
	);
	if (result.error !== undefined)
	{
		console.error('Unable to run the map installer with .venv Python.', result.error);
		process.exitCode = 1;
	}
	else
	{
		process.exitCode = result.status === null ? 1 : result.status;
	}
}
