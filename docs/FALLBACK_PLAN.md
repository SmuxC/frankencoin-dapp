# Frankencoin fallback frontend: plan

Status, 2026-12-28: step 1 is done. The app builds and connects a browser wallet, but does not list or withdraw assets yet.

## Goal

If the main app, its API or its indexer is down, a user can connect a wallet, see what they own in Frankencoin and take it out.

1. **Exit only.** No minting, investing, bidding, governance or statistics.
2. **No backend.** Static files on IPFS. No Frankencoin API, indexer, analytics or price feed.
3. **The user's wallet is the RPC.** No API key in the build. As few calls as possible.
4. **Never hide an asset.** If something cannot be read, say so. Never show zero instead.

## Base

Same GitHub repo, new branch from upstream `main` (`a698e88`), not `refactor/v2-data-layer`.
The v2 branch was attractive for its data layer, but this app needs no API data layer, so the released code is the better base.
`ipfs-static-export` stays as the archive of the old version.

## What the user can take out

| Asset | Exit call | Can be blocked by |
|---|---|---|
| Collateral in a position | `adjust(0, 0, currentPrice)`: repays and withdraws in one transaction | Open challenge, cooldown, not enough ZCHF |
| Part of the collateral or debt | `adjust(newMinted, newCollateral, currentPrice)` | Same, plus collateral requirements |
| Collateral left in a closed or denied position | `withdrawCollateral` | Open challenge, cooldown |
| Savings, all chains | `adjust(0)` for everything, `withdraw` for part | 3-day lock after a deposit |
| svZCHF vault: Ethereum, Optimism, Base, Gnosis | `redeem` | To be checked |
| FPS | `redeemExpected` | 90-day holding period |
| WFPS | `unwrapAndSell`, or `withdrawTo` to get FPS | Wrapper's holding period |
| FCS | `redeemExpected`, or `unwrap` to get FPS | Redemptions disabled; `unwrap` needs an above-average holding time and restarts the FPS holding period |
| Amplifier liquidity: Ethereum, Optimism | `burn` | Price moved beyond the limit |
| Own open challenge | Cancel through the hub | Only during its first phase |
| Postponed collateral returns | `returnPostponedCollateral` | Nothing known |

Every blocked exit shows the reason and, where known, the date it opens.

Closing a position needs ZCHF for the debt minus the reserve. Show the exact amount and the shortfall.
Expired positions come first in the list with a warning, because anyone can force their sale.

## Finding assets with few RPC calls

The old version searched event history. Tested on 2026-12-28, that is not dependable: of six free public RPCs, only one answered a full-history search, and its results looked incomplete.

**Calculate addresses instead.** The factories create contracts in sequence, so each address follows from the factory address and a counter.

| Lookup | Test result |
|---|---|
| V1 positions | 60 of 60 calculated correctly |
| V2 positions | 248 of 248 calculated correctly |
| Amplifier positions | Found on Ethereum (11) and Optimism (10), counters start at 2 |
| Owners of all 308 positions | One call, about 0.4 to 1.7 s, on three free RPCs; all matched the API |
| Challenges | Numbered from 0; V1 has 10, V2 has 26, none open today |
| Savings | One call per chain works on all 8 chains |

### Budget

| Step | Calls |
|---|---|
| 1. Ethereum: owners of all possible positions, savings, vault, FPS, WFPS, FCS, amplifier, challenges | 1 |
| 2. Details of what this user owns, including postponed returns | 1 |
| Each other chain, only when the user asks | 1, or 2 with amplifier positions |
| Refresh after a transaction | 1 |

- Batch with Multicall3. If the RPC rejects the size, split in half and retry.
- Check about 100 addresses past the highest known counter. If the last ones exist, continue further.
- No refresh on every block. Refresh on load, on a button and after a transaction. Read again just before signing.
- Filling in an address by hand stays possible as a last resort.

### Which RPC

1. The connected wallet's own provider.
2. A custom RPC URL set by the user.
3. Public RPCs, only if the first two are missing or fail. The page shows which one is in use.

Browser wallets pass reads to their own RPC. WalletConnect usually does not, so those users need option 2 or 3.
Reading another chain through the wallet means asking the user to switch network, hence the per-chain button.

## Keep, strip, change

### Keep
- `components/Table`, `AppCard`, `AppButton`, `AppBox`, `AppTitle`, inputs, transaction toasts, token logos, fonts, Tailwind theme
- Formatting helpers and error decoding
- `@frankencoin/zchf` for addresses and ABIs, pinned to an exact version
- Exit logic from the current savings, equity, vault, amplifier and position pages, as reference for the new forms

### Strip
- `redux/`, Apollo, axios, `@frankencoin/api`, indexer status, Umami, CoinGecko
- `pages/api/`, Enso, CoW, `middleware.ts`, `utils/geoBlocking.ts`, `pages/restricted.tsx`
- Pages: overview, mint, monitoring, governance, swap, transfer, report, telegram, referrer, components
- All deposit, mint, clone, roll, invest, bid and force-sale actions
- Charts, date picker, PDF export and every package left unused
- The Alchemy key in `app.config.ts`

### Change
- `next.config.js`: static export, no redirects or headers
- `app.config.ts`: wallet-first transport, no secrets
- Position details open on the same page, so there are no dynamic routes to break on IPFS
- USD values are dropped. Amounts are shown in the token and in ZCHF at the liquidation price

### Sanctions list
Removed at the owner's decision, 2026-12-28. Upstream disconnects wallets on a US sanctions list; the fallback does not.

### Geo-blocking
Removed fully. Upstream blocks by visitor location on the position pages, currently for one collateral (SPYon), not by owner. Someone who opened a position and later travelled or moved can therefore be locked out of managing it, so an exit tool should not block. This holds only while the app offers no way to acquire collateral, so force-sale and bidding must stay out.

## Pages

One main page plus a small settings page.

1. **Header:** wallet, chain, RPC in use, refresh, "last read at block"
2. **Positions table:** old design; Collateral, Liquidation Price, Debt to repay, State, and a Withdraw button
3. **Savings and vault table:** one row per chain
4. **Equity table:** FPS, WFPS, FCS
5. **Other claims:** amplifier, challenges, postponed returns; shown only if there are any
6. **View an address:** read-only, useful for checking without connecting

The table design is saved in [`legacy-table-design/`](legacy-table-design/README.md).

## Security

- Simulate every transaction before asking for a signature.
- Approve exact amounts only.
- Withdraw only to the connected address in the first version.
- Commit the lockfile and publish the IPFS hash per release so others can rebuild and compare.
- Load nothing from other servers at runtime except the chosen RPC and WalletConnect if used.

## Known limits

- `eth.limo` is itself one gateway. The README must also list the IPFS hash and other ways to open it.
- `eth.limo` sends `frame-ancestors 'self'`, so the app cannot run inside Safe there. Safe users need WalletConnect, which relies on Reown's servers. Load it only when chosen.
- The wallet dialog (Reown AppKit) contacts Reown's servers on page load, even with analytics off, and Reown answers 403 for upstream's project ID. Browser wallets still connect. To solve in step 2: replace the dialog with direct browser-wallet connections, and load WalletConnect only on request with our own project ID.
- New Frankencoin contracts, such as a third minting hub, need a new release.

## Steps

1. **Strip (done):** remove what is listed above; static build passes
2. **Lookup:** address calculation, batched reads, wallet-first RPC; compare the results with the official API for many owners
3. **Read-only app:** all tables, plus viewing any address
4. **Exits:** positions and savings first, then equity and vault, then the rest
5. **Test:** every exit on a local mainnet fork, including blocked cases and a wallet whose RPC limits call size
6. **Release:** README, IPFS upload, then the ENS update, which the owner signs

No real-fund transaction is part of steps 1 to 5.
