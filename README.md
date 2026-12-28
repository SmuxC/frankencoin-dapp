# Frankencoin fallback frontend

An exit-only version of the [Frankencoin](https://frankencoin.com) app, for taking out assets when the main app is not available. It is a fork of [frankencoin-dapp](https://github.com/Frankencoin-ZCHF/frankencoin-dapp).

- Static files only, made for IPFS
- No Frankencoin API, indexer or analytics
- No minting, investing or trading

**Status: under construction.** The current code builds and connects a wallet, but does not list or withdraw assets yet. See [the plan](docs/FALLBACK_PLAN.md).

## Development

Needs Node 20 or newer and Yarn 1.22.

```bash
yarn install --frozen-lockfile
yarn dev
```

## Build

```bash
yarn build
```

The site is written to `out/`. It uses absolute paths, so open it at the root of a domain, for example `eth.limo` or a subdomain gateway. It does not work under a path such as `/ipfs/<hash>/`.

All settings in `.env.example` are optional.
