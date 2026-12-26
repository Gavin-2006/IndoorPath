#!/bin/sh
set -eu
cid=$(docker run --rm --pull=never -d -p 127.0.0.1::6379 redis:latest)
trap 'docker stop "$cid" >/dev/null' EXIT
TEST_REDIS_PORT=$(docker port "$cid" 6379/tcp | cut -d: -f2)
export TEST_REDIS_PORT
node tests/map-publications.mjs "$@"
