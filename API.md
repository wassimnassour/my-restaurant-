# Same-origin API

GET /api returns csrf, setup and demo flags, and the current role. Keep the session cookie. Send the csrf value in X-CSRF-TOKEN and JSON bodies for POST /api/{operation}. Login rotates the session ID. GET /api?from=YYYY-MM-DD&to=YYYY-MM-DD&shift=0 reads a consistent snapshot. Dates default to the Casablanca day. A zero shift selects all reporting shifts. All staff receive board. CASH and OWNER also receive shop, shift, drawer, held carts and tickets. Only OWNER receives staff, shifts, stock, moves, audit and report. Kitchen updates poll the snapshot every two seconds.

Use a new UUID key for every mutation except setup, login, logout and staff. For uncertain results POST recover with the original key as the same operator. An empty object means no matching commit was found. Retry the identical command including its key. Conflicting reuse returns 409. Requests run inside a database transaction. A shop row serializes writes for this single-till store. Quote and lookup are read commands. JSON error messages are in error, with 422 for business validation, 409 for stale edits, 403 for permission failures and 400 for invalid data or constraint failures. CSRF failures may return a bare 403.

| Operation | JSON body in addition to key |
|---|---|
| setup, login | login, password |
| logout | empty object |
| staff, disable | login, plus role (OWNER, CASH, COOK) and password for creation |
| open | amount in centimes |
| draft | id (client UUID), version starting at 0, name (empty for current), channel (Terrasse or À emporter), table, lines of id/qty/note/options (choice names), optional member UUID, proof (member code), redeem boolean. Increment version after success |
| quote | draft id and version. Returns total, lines, token, optional earn, spend and balance |
| pay | id, version, token, tender cash or card, received in centimes for cash, confirmed true for card. Returns immutable receipt |
| station, handover | id and work version, station also needs station Chaud or Comptoir |
| refund | id, reason, returns object mapping ingredient IDs to unused quantities, confirmed true for card |
| catalog | shop version, name, delay in minutes and ordered menu. See src/main/resources/demo.json for variants, groups and recipe quantities. Optional components is an array of simple variant IDs. Use untracked true for no stock and paused true to suspend |
| ingredient | id, name, unit (pc, g, ml), low and version on edit |
| receive | id, qty, unit, amount in centimes, reason (supplier) |
| transfer, count, waste, adjustStock | id, qty, reason, reserve boolean selects source location. count requires stock version. Corrections are signed |
| batch | output id, qty (actual yield), inputs mapping ids to quantities, reason |
| enroll, lookup | consent true with optional name and phone for enrollment. Lookup uses query, a code or phone. Returns masked phone, id, balance and ledger |
| rules, adjust | shop version, rate, threshold, minimum and discount for rules. Adjust uses member id, signed delta and reason |
| cash, close | shift, amount (signed movement or counted total), reason. Close also requires expected from drawer |

Amounts are integer centimes. Stock inputs use base quantities except receiving. Refund and posting references use the original draft UUID. Printing and CSV export operate on authorized snapshots without posting commands.

The rules command accepts an integer percent from 0 through 100. Zero or omission selects the fixed discount in centimes. A positive value replaces that discount with a percentage of the qualifying subtotal, rounded half up to the nearest centime. Send the fixed discount as well to retain it for later use. One redemption costs threshold points and earns points on the net amount paid. Phone matches can earn points without a code. Cashiers must supply the matching card code for redemption.
