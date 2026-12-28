# Frankencoin fallback frontend

Exit-only fork of the Frankencoin dapp. Users connect a wallet, see what they own and take it out, also when the Frankencoin servers are down. Read `docs/FALLBACK_PLAN.md` before making changes.

## Rules

-   No feature that acquires assets: no mint, invest, bid, force-sale, swap or deposit
-   No backend: no Frankencoin API, indexer, analytics or price feed
-   No secrets or RPC keys in the code, everything is published
-   Few RPC calls: batch reads, no polling on every block
-   Never show zero or nothing when a read failed, show the failure
-   Keep the table design in `docs/legacy-table-design/`

## Stack

-   Next.js 14, Pages Router, static export to `out/`. No API routes, middleware, redirects or dynamic routes
-   TypeScript, TailwindCSS
-   wagmi v3, viem, Reown AppKit for the wallet connection
-   `@frankencoin/zchf` for ABIs and addresses, pinned to an exact version

## Commands

```bash
yarn dev
yarn build
yarn typecheck
yarn lint:fix
```

## Code

-   Reuse the shared components in `components/` before adding new ones
-   Format with Prettier
-   The original exit logic is in git history: `git show a698e88:<path>`
