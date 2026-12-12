#!/usr/bin/env bash
set -euo pipefail
umask 077
d=$(mktemp -d)
trap 'rm -f "$d"/{privkey.pem,fullchain.pem,other.pem}; rmdir "$d"' EXIT
issue(){
  openssl req -new -newkey rsa:2048 -x509 -nodes -days "$1" -subj /CN=apollo-pdv.com -addext "subjectAltName=$2" -keyout "$d/privkey.pem" -out "$d/fullchain.pem" 2>/dev/null
}
verify(){ SSL_CERT_FILE="$d/fullchain.pem" bash ops/p64385/check-cert.sh "$d"; }
names='DNS:apollo-pdv.com,DNS:www.apollo-pdv.com'
issue 40 "$names"
verify
cp "$d/privkey.pem" "$d/other.pem"
issue 40 DNS:apollo-pdv.com
if verify >/dev/null 2>&1; then exit 2; fi
issue 2 "$names"
if verify >/dev/null 2>&1; then exit 3; fi
issue 40 "$names"
cp "$d/other.pem" "$d/privkey.pem"
if verify >/dev/null 2>&1; then exit 4; fi
echo '4 casos TLS passaram'
