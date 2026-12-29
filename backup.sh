#!/bin/sh
set -eu
umask 077
set -C
docker compose exec -T db pg_dump -U snak -Fc snak > "${1:?Specify a new dump file}"
