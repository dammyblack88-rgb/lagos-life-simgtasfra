const path = require('path');
const common = require('./webpack.common.js');

module.exports = Object.assign({}, common, {
	mode: 'production',
	devtool: false,
	entry: './src/ts/LagosAssetWorkshop.ts',
	output: {
		filename: './build/lagos-asset-workshop.js',
		path: path.resolve(__dirname)
	},
});
