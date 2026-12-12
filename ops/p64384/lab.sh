#!/usr/bin/env bash
set -euo pipefail
umask 077
out=$(mktemp -d)
bash deploy/vps/test-p63-rollback.sh apollo-p64384:96b41ee8acfc375abadafba946e6bb1e3b60b71a apollo-p64384:79f81e0cb18511093846d959edb11488b80da417 "$out"
cat "$out/resultado.txt"
