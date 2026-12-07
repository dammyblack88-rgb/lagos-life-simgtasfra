const { spawn } = require('child_process');
const path = require('path');

const command = process.argv[2];
const executables = {
	webpack: 'webpack/bin/webpack.js',
	'webpack-dev-server': 'webpack-dev-server/bin/webpack-dev-server.js'
};

if (!command || !executables[command]) {
	console.error('Usage: node tools/with-legacy-openssl.js <webpack|webpack-dev-server> [arguments...]');
	process.exit(1);
}

const options = Object.assign({}, process.env, {
	NODE_OPTIONS: [process.env.NODE_OPTIONS, '--openssl-legacy-provider'].filter(Boolean).join(' ')
});

const child = spawn(process.execPath, [
	require.resolve(executables[command]),
	...process.argv.slice(3)
], {
	env: options,
	stdio: 'inherit'
});

child.on('error', (error) => {
	console.error(error.message);
	process.exitCode = 1;
});

child.on('exit', (code, signal) => {
	process.exitCode = signal ? 1 : code;
});
