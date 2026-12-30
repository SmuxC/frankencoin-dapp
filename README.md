# Frankencoin fallback frontend

An exit-only version of the [Frankencoin](https://frankencoin.com) app, for taking out assets when the main app is not available. It is a fork of [frankencoin-dapp](https://github.com/Frankencoin-ZCHF/frankencoin-dapp) and not the official app.

-   Finds positions, savings, shares and claims directly on the blockchain, on all 8 networks
-   Withdraws them with a browser wallet, a Safe or a mobile wallet
-   Shows any address without a wallet: add `?address=0x...` to the link
-   No Frankencoin API, indexer or analytics
-   No minting, investing or trading
-   Static files only, made for IPFS

## RPC

The app reads through the connected wallet first, then through your own RPC if you set one in the settings, then through free public ones.

## Safe

Choose WalletConnect, then "Open in Safe". This needs the servers of WalletConnect. The app can also be added to Safe as a custom app, but only from a host that allows it to be embedded. `eth.limo` does not.

## Development

Needs Node 20 or newer and Yarn 1.22.

```bash
yarn install --frozen-lockfile
yarn dev
```

Checks:

```bash
yarn typecheck
yarn check:lookup
yarn check:exits    # needs anvil from Foundry
yarn check:chains   # needs anvil from Foundry
```

## Build

```bash
yarn build
```

The site is written to `out/`. It uses absolute paths, so open it at the root of a domain, for example `eth.limo` or a subdomain gateway. It does not work under a path such as `/ipfs/<hash>/`.

No settings or keys are needed.

### Check a release

The same source always gives the same files, so anyone can build a release and compare the IPFS hash. Download or clone the release, change nothing, and run:

```bash
yarn install --frozen-lockfile
yarn build
npx ipfs-car@3.1.0 pack out --no-wrap --output site.car
```

The last command prints the hash. Upload `site.car` to keep it: a service that gets the folder may calculate another one.
