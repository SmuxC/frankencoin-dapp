/** @type {import('next').NextConfig} */

const nextConfig = {
	reactStrictMode: true,
	// Static site for IPFS: no server, no redirects, no custom headers.
	output: "export",
	trailingSlash: true,
	images: { unoptimized: true },
	transpilePackages: ["@frankencoin/zchf"],

	webpack: (config) => {
		// Stub out optional peer deps not used in this app
		config.resolve.alias = {
			...config.resolve.alias,
			"pino-pretty": false,
			lokijs: false,
			encoding: false,
			"@metamask/connect-evm": false,
			porto: false,
			"@base-org/account": false,
			"@coinbase/wallet-sdk": false,
			accounts: false,
		};
		return config;
	},
};

module.exports = nextConfig;
