#!/usr/bin/env bash
# Somente conferência. Sem recarga ou alteração de arquivos.
set -euo pipefail
dir=${1:?Diretório da linhagem}
pem=$dir/fullchain.pem
openssl x509 -in "$pem" -noout -checkend 1814400
for host in apollo-pdv.com www.apollo-pdv.com; do
  openssl verify -verify_hostname "$host" -purpose sslserver -untrusted "$pem" "$pem"
done
cert=$(openssl x509 -in "$pem" -pubkey -noout | openssl pkey -pubin -outform der | sha256sum)
key=$(openssl pkey -in "$dir/privkey.pem" -passin pass: -pubout -outform der | sha256sum)
[[ "$key" == "$cert" ]] || { echo "Par de chaves divergente"; exit 1; }
