#!/usr/bin/env bash
set -euo pipefail
zone=apollo-pdv.com
addr=$(dig +short "lab.$zone" A | grep -E '^[0-9.]+$' | head -1)
for ns in $(dig +short NS "$zone"); do
  dig "@$ns" +short "www.$zone" CNAME | grep -Fx "$zone." && echo "www segue raiz" || echo "conferir alias"
  for host in "$zone" "www.$zone"; do
    echo "$host AAAA=$(dig "@$ns" +short "$host" AAAA | grep -c : || true)"
  done
done
for host in "$zone" "www.$zone"; do
  log=$(mktemp)
  echo "$host"
  if timeout 12 openssl s_client -connect "$addr:443" -servername "$host" -verify_hostname "$host" -verify_return_error </dev/null > "$log" 2>&1; then
    echo 'TLS válido'
  else
    grep -E 'verify error:num=|Verification error:|Verify return code:' "$log" | head -4 || echo "inconclusivo"
  fi
  rm -f "$log"
done
