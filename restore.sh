#!/bin/sh
set -eu
test -s "${1:?Specify the dump file}"
target="snak_recovery_$(date +%s)"
docker compose exec -T db createdb -U snak "$target"
docker compose exec -T db pg_restore -U snak -d "$target" --exit-on-error --single-transaction < "$1"
docker compose exec -T db psql -U snak -d "$target" -c 'select current_database(), (select count(*) from orders) tickets, (select count(*) from points) postings, (select count(*) from stock) ingredients;'
