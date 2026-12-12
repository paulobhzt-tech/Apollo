#!/usr/bin/env bash
set -euo pipefail
umask 077
out=$(mktemp -d)
APOLLO_P64384_READY=1 bash deploy/vps/test-p63-rollback.sh apollo-p64384:96b41ee8acfc375abadafba946e6bb1e3b60b71a apollo-p64384:0b4eb8756ffb6d98af0c5f074bd57393420a5920 "$out"
cat "$out/resultado.txt"
