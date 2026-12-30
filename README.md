# SNAK

A French counter POS for one Moroccan fast-food shop. One Git repository holds two build roots. React, TypeScript, Vite and Tailwind live in ui/. Java 21, Spring Boot, JDBC and Flyway live in src/. Docker copies the compiled frontend into the Spring Boot jar. PostgreSQL 17 persists data in the Compose data volume.

## Quick start

Use Docker Desktop with Compose v2. Run in the repository root. For a **fresh demo** use a separate project and volume.

```sh
umask 077
set -C  # avoid overwriting an existing password file
printf 'DB_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .env.demo
export COMPOSE_PROJECT_NAME=snakdemo SNAK_DEMO=true
docker compose --env-file .env.demo up -d --build
docker compose --env-file .env.demo logs -f app
```

Open http://127.0.0.1:18082 after startup. Retain the same env file across restarts. Set `export COMPOSE_ENV_FILES=.env.demo` for subsequent demo commands. Do not reuse the demo database for real service. Demo users and fixtures persist even if the flag is switched off.

| Demo role | Login | Password |
|---|---|---|
| Owner | patron | Demo-patron1 |
| Cashier | caisse | Demo-caisse1 |
| Cook | chef | Demo-cuisine1 |

For an empty installation start a fresh shell and a separate Compose project. Copy .env.example to .env and set a unique random DB_PASSWORD. Leave SNAK_DEMO=false. Run `docker compose up -d --build`. Create the first owner on loopback before exposing the service. In Équipe create a separate account per worker. Define stock, receive goods into reserve, transfer them to the kitchen, then publish the menu. Keep credentials, env files and dumps private.

## Five-minute walkthrough

1. Open two separate browser profiles. Sign in as caisse and chef. Open the drawer with 200 DH. The cook sees Cuisine only.
2. Tap Tacos poulet and Eau. Choose Associer un membre, search S000 and attach Lina. Encaisser shows 35 DH and 35 points. Choose 50 and validate cash. Check 15 DH change. Print from the receipt. The kitchen slip omits prices.
3. On Cuisine, start and finish Chaud as chef. As caisse open Cuisine, advance Comptoir twice and tap Remis. Clôture shows 235 DH. Tickets has the receipt and reprint.
4. Sign in as patron in another profile. Stock shows 2850 g chicken, 19 tortillas, 1920 g fries, 980 ml sauce, 49 wrappers and 11 bottles. Open Mouvements for the linked sale. The expanded demo records a starter batch of 10 buns using 1000 g of flour at 20 DH total when those balances are untouched.
5. Look up S200 for a reward example. Use 200 points on another taco and water to see 25 DH due. Review Rapports and Journal. On Tickets the owner can reverse a whole sale with a reason. Confirm only actual unused ingredients. A completed ticket retains handover history.

## Operating notes

- Money in the API and catalog editor uses integer centimes. The till uses DH. The stock editor accepts g, ml and whole pc. Receiving also accepts kg or L. Cost is store-wide. Use a separate stable code per sellable variant. Categories appear in order of first product. Archive removes from the current menu while sold snapshots remain. Combo components must be simple variants. Add a repeated component twice if needed. A recipe on a combo adds to component consumption. Leave it empty for a pure bundle. Never put raw flour and a prepared bun on the same burger.
- The till persists its cart in this browser. Garder stores a named, versioned draft in PostgreSQL. Scan membership codes into the lookup field with a keyboard scanner ending in Enter. A phone match can earn points. Re-scan for redemption after resuming a held cart. No payment terminal integration. Confirm a card only after successful external debit and confirm external reversal separately.
- Use a fixed LAN address for the shop host. Keep the database off the LAN. Prefer a trusted HTTPS reverse proxy on the shop network forwarding to localhost:18082 and set SERVER_SERVLET_SESSION_COOKIE_SECURE=true in the app environment for HTTPS. For a trusted isolated test network only, set BIND_ADDRESS to the host LAN address, restrict the firewall to the shop subnet and browse to that address on port 18082. HTTP exposes session traffic. Do not expose the app publicly. Assets are local after build. Keep the shop host running and clocks synchronized.
- Select the 80 mm printer in the browser, 100% scale, disable browser headers and footers. Check roll length, margins, accents and cutting on the actual printer. If printing fails, use Tickets and reprint. Never enter payment again for a printer failure.
- Following disconnection keep the same browser profile and restore the server with `docker compose up -d`. Reauthenticate as the same operator. Use Vérifier l’opération to retrieve a committed result or retry the same request key after a miss. Compare Tickets and the external terminal before resolving a disputed transaction. Never repeat a card debit. For a stale cart reopen the latest held version, check changed prices or choices and review a new quote.
- This is a shop demo. No fiscal certification, tax filing or external payment processing.

## Backup and recovery

In the same Compose environment as the source, with the database running, run the following. Choose a new filename for every backup.

```sh
./backup.sh snak-01.dump
./restore.sh snak-01.dump
```

The restore script creates a separate timestamped database and prints record counts. It never drops an existing database. Store encrypted off-machine copies. For recovery suspend sales, validate totals, tickets, point and stock balances, and point DB_URL in the app section of compose.yaml at the verified restored database instead of snak. Recreate only the app with `docker compose up -d --force-recreate app`. Reconcile later external payments and counted inventory before reopening. Preserve the original database. Avoid deleting the data volume.

## Build and test

Use Java 21, Node 24, Docker and the Maven wrapper. On Docker Desktop with a per-user socket export DOCKER_HOST=unix://$HOME/.docker/run/docker.sock and TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock when needed.

```sh
(cd ui && npm ci --legacy-peer-deps && npm run lint && npm run build)
./mvnw clean verify
# Run against a fresh disposable demo only. This test posts real demo orders.
(cd ui && npx playwright install chromium && TEST_URL=http://127.0.0.1:18082 npm test)
```

For local Java execution use DB_URL, DB_PASSWORD, PORT and SNAK_DEMO with java -jar target/snak-1.0.jar. Defaults are localhost PostgreSQL port 55482, user and database snak, app port 18082. The API is documented in [API.md](API.md).

## Photo ordering

Select a product in Caisse, check extras, adjust the quantity and choose Ajouter au panier. All portions in a line have the same options and note. Add the product again for a different combination. Tap Modifier on a cart line to change that line. The live price includes each selected extra per portion.

Carte lets the owner assign one of the bundled illustrative photos per variant. The demo offers cheese (+3 DH), extra sauce (+2 DH) and extra fries (+4 DH) for tacos and burgers. Existing demo groups are upgraded only if they still match the original configuration. Actual ingredients and prices should be reviewed before service.

## Expanded demonstration menu

The first demo startup installs four tacos and four burgers (chicken, beef, mixed and crispy). Boissons includes water, sparkling water, eleven sodas and peach iced tea. Each product has a local illustrative image. Generated packaging may differ from real products. Review sizes, stock, unit costs, prices and recipes against your own shop before use.

Choose up to two sauces. The first named selection replaces the default house sauce on tacos. Each sauce uses 20 ml of its own ingredient. Select Sans sauce to remove both sauces and the extra house portion. Choose no cheese, a slice, double cheddar or 30 ml cheese sauce. Drinks can be served cold or at room temperature. The owner can edit free defaults in Carte. Search supports French names, chicken, beef, mix, water and soda.

The versioned demo upgrade in MenuExpansion runs once for stores with the original demo ledger marker, only when demo mode is enabled. It preserves sold tickets and existing stock balances except for the recorded initial bun production on untouched stock. Custom groups and recipes on original products remain intact. Ingredient quantities and pricing assumptions are in menu-expansion.json, demo.json and MenuExpansion.java. A production database never receives demo balances.

## Phone lookup and percentage rewards

In Caisse, enter the customer's number in Téléphone fidélité, search and confirm the match. A missing number opens opt-in enrollment. Cashiers need the matching member code to redeem points. Owners can open Fidélité, choose the 500 pts → 50 % preset, review the minimum basket and earn rate, then save. Existing settings remain unchanged until saved.
