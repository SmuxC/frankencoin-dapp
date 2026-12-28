# Legacy fallback table design

Reference copy of the tables from the May 2026 fallback, saved so the new fallback can keep the same look.

- `source/`: files from branch `ipfs-static-export` (commit `9241502`), unchanged. They end in `.txt` so they are not compiled.
- `live/`: HTML shell and CSS from `https://frankencoin.velebit.eth.limo`, saved 2026-12-28, IPFS CID `bafybeibkqhpxmutsdrlymqaqagkqqywytds4l57ih72snmgu5crqmxmdmu`.

- `screenshots/`: the live site on 2026-12-28, desktop and mobile. My Positions is missing because it needs a connected wallet.

## Structure

`Table` > `TableHead` (or `TableHeadSearchable`) > `TableBody` > `TableRow` (or `TableRowEmpty`)

| Part | Look |
|---|---|
| Header | White, `rounded-t-lg`, `py-4 px-8 xl:px-12`; bold labels with a lighter sub-header line below |
| Columns | Equal-width grid; first column left-aligned, the rest right-aligned |
| Sorting | Click a header; active one is navy `#092F62` with an arrow icon |
| Row | White, hover `#F5F6F9` with `duration-300`, 1px top border `#F0F1F5`, last row `rounded-b-lg` |
| Cell | Two lines: main value, then `text-sm` secondary value in `#5D647B` |
| Action | Separate 8rem column on the right, one button per row |
| Mobile | Below `md`, each row becomes a label/value list with a full-width button; sorting becomes a dropdown |
| Warning | `#ef4444`, bold |

## Colours

| Use | Value |
|---|---|
| Page background | `#F7F7F7` |
| Primary text | `#272B38` |
| Header and secondary text | `#5D647B` |
| Active text, default button | `#092F62` |
| Button hover | `#0F80F0` |
| Disabled button / text | `#EAEBF0` / `#ADB2C2` |

Font: Avenir, then Helvetica, then sans-serif.

## My Positions columns

| Collateral | Liquidation Price | Minted | State |
|---|---|---|---|
| Value | Market Price | Available | Time Left |

The old row returned nothing when a USD price was missing, which hides the position. The new fallback must never do that.
