#!/usr/bin/env bash
# Diagnóstico sem alteração de zona. Nenhum corpo, cookie, IP ou TXT é publicado.
set -eu
zone=apollo-pdv.com
origin=$(dig +short "lab.$zone" A | grep -E '^[0-9.]+$' | head -1)
test -n "$origin"
for ns in $(dig +short NS "$zone"); do
  for host in "$zone" "www.$zone" "final.$zone" "lab.$zone"; do
    rr=$(dig +norecurse +time=4 +tries=1 "@$ns" "$host" A +noall +comments +answer) || { echo "$ns $host inconclusivo"; continue; }
    if ! grep -q 'flags:.* aa' <<<"$rr"; then echo "$ns $host sem-resposta-autoritativa"; continue; fi
    echo "$ns $host destino-lab=$(awk -v o="$origin" '$4=="A" && $5==o {n++}END{print n+0}' <<<"$rr") A=$(awk '$4=="A"{n++}END{print n+0}' <<<"$rr") CNAME=$(awk '$4=="CNAME"{n++}END{print n+0}' <<<"$rr")"
  done
done
for host in "$zone" "www.$zone" "final.$zone" "lab.$zone"; do
  for mode in public origin; do
    args=()
    if [[ $mode == origin ]]; then args=(--resolve "$host:443:$origin"); fi
    for path in / /api/health/ready /build-integrity.json; do
      body=$(mktemp)
      result=$(curl -s --max-time 9 "${args[@]}" -o "$body" -w '%{http_code} %{time_total}' "https://$host$path") && rc=0 || rc=$?
      printf '%s %s %s curl=%d status/time=%s\n' "$host" "$mode" "$path" "$rc" "$result"
      if [[ $result == 200* ]]; then
        jq -r 'if .status=="ready" then "ready" elif (.commit|tostring|test("^[a-f0-9]{40}$")) then .commit else empty end' "$body" 2>/dev/null || true
      fi
      rm -f "$body"
    done
    if [[ $mode == origin ]]; then
      timeout 10 openssl s_client -connect "$origin:443" -servername "$host" -verify_hostname "$host" -verify_return_error </dev/null 2>/dev/null | openssl x509 -noout -dates -issuer || echo "cadeia inconclusiva"
    fi
  done
done
