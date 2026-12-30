const { createHash } = require("crypto");
const fs = require("fs");
const path = require("path");

/** Everything that the site is built from. */
const SOURCES = [
	...["abis", "components", "hooks", "lib", "pages", "public", "styles", "utils"],
	...["app.config.ts", "next.config.js", "package.json", "postcss.config.js", "tailwind.config.js", "yarn.lock"],
];

const listFiles = (name) =>
	fs.statSync(path.join(__dirname, name)).isDirectory()
		? fs.readdirSync(path.join(__dirname, name)).flatMap((child) => listFiles(`${name}/${child}`))
		: [name];

/** Random by default. This way, the same source always gives the same files and the same IPFS hash, also without git. */
function generateBuildId() {
	const hash = createHash("sha256");
	for (const file of SOURCES.flatMap(listFiles).sort()) {
		const content = fs.readFileSync(path.join(__dirname, file));
		hash.update(`${file}:${content.length}:`).update(content);
	}
	return hash.digest("hex").slice(0, 20);
}

/** @type {import('next').NextConfig} */

const nextConfig = {
	reactStrictMode: true,
	// Static site for IPFS: no server, no redirects, no custom headers.
	output: "export",
	generateBuildId,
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
