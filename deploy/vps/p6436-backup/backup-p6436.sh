#!/usr/bin/env bash
# Fail closed if this service is redirected to another source or shared state.
set -euo pipefail
dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

require_value() {
  if [[ "$2" != "$3" ]]; then
    printf 'Configuração inválida para a instância p6436: %s\n' "$1" >&2
    exit 1
  fi
}

require_value APOLLO_BACKUP_EXPECTED_MONGO "${APOLLO_BACKUP_EXPECTED_MONGO:-}" p6436-mongo
require_value APOLLO_BACKUP_DATABASE "${APOLLO_BACKUP_DATABASE:-}" grepapollo_p6436_lab
require_value APOLLO_BACKUP_STATE "${APOLLO_BACKUP_STATE:-}" /var/lib/apollo/p6436-backup
require_value APOLLO_BACKUP_REMOTE "${APOLLO_BACKUP_REMOTE:-}" apollo-criptografado:homologacao-p6438-1-p6436/backups
require_value APOLLO_BACKUP_PRUNE "${APOLLO_BACKUP_PRUNE:-0}" 0
require_value APOLLO_BACKUP_MODE "${APOLLO_BACKUP_MODE:-}" replica

exec bash "$dir/backup-cloud.sh"
