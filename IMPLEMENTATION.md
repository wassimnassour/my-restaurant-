# Implementation
- [x] 1 Sales and fulfillment
- [x] 2 Catalog and stock
- [x] 3 Loyalty
- [x] 4 Closing and recovery
M1 core flow passes PostgreSQL service test and UI build. Browser checks pending. Modifiers follow with catalog.
M2 UI build and 5 PostgreSQL tests passed. Variants are independent menu rows. Categories derive from row order.
M3 build and 8 tests passed including competing redemption and full and zero stock refunds.

M4 drawer, reports, journal, Compose and backup scripts implemented. Verified locally with Docker Desktop, Java 21, Node 24 and Chrome.

- `cd ui && npm run lint && npm run build` passed TypeScript, ESLint, Prettier and Vite.
- `./mvnw clean verify` passed 13 tests including two unit tests and 11 Spring tests using PostgreSQL 17 Testcontainers.
- `docker compose up -d --build` started demo project snak482 with a dedicated persistent volume on port 18083.
- `cd ui && BROWSER=chrome TEST_URL=http://127.0.0.1:18083 npm test` passed both Playwright scenarios including a lost response, queue, tablet fit, owner navigation and offline cart. Chrome generated a 227.04-point-wide receipt PDF.
- `./backup.sh ../../work/demo.dump && ./restore.sh ../../work/demo.dump` restored three tickets, two points postings and ten ingredients to a separate database. `docker compose restart app` returned to service with matching source counts.
- Hardware still requires a real 80 mm printer, scanner and shop LAN trial. Midnight was checked through date conversion and ticket sequencing, without changing the host clock. No long-running load test. Translations are partial scaffolding only. Core service uses dynamic JSON command bodies with server checks. Menu groups use additive ingredients. Owner views poll the full date range and movement details are capped at the latest 500 events. Consider pagination before high-volume deployment.

## Photo ordering update

Verified 15 Java tests with ./mvnw clean verify, plus npm run lint, npm run build and three Playwright tests on an isolated demo (BROWSER=chrome TEST_URL=http://127.0.0.1:18084 npm test). Chrome checked photo loading, changing optional extras, a separate plain taco, totals, kitchen options and notes. Verified layouts at 1024×768 and 1366×850. Menu photos are generated illustrations of the demo products.

## Expanded menu verification

- 17 Java tests passed with ./mvnw clean verify, including mixed meat, crispy breading, sauce conflicts, separate drink stock, batch idempotency and owner edit preservation.
- npm run lint and npm run build passed. BROWSER=chrome TEST_URL=http://127.0.0.1:18084 npm test passed all four scenarios against a separate fresh Compose demo. Checked 22 loaded photos, the 94 DH custom basket and the drinks tab.
- Prices, products, servings, sauce limits, initial stock and photography are editable illustrative assumptions.
