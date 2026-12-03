#!/usr/bin/env bash
# Verifica um remote crypt experimental já configurado em arquivo independente.
set -euo pipefail
umask 077

if [[ $# -ne 5 ]]; then
  echo "Uso: $0 CONFIG PRIVADO_REMOTO PREFIXO_TESTE REMOTO_BACKUP ARQUIVO.archive.gz" >&2
  exit 2
fi

config="$(realpath -- "$1")"
write_remote="$2"
write_prefix="$3"
read_remote="$4"
archive="$5"

[[ -f "$config" && -r "$config" ]] || { echo "Configuração independente indisponível." >&2; exit 2; }
[[ "$write_remote" =~ ^[a-zA-Z0-9_-]+:$ && "$read_remote" =~ ^[a-zA-Z0-9_-]+:[a-zA-Z0-9._/-]*$ ]] ||
  { echo "Informe remotes Rclone explícitos." >&2; exit 2; }
[[ "$write_prefix" =~ ^apollo-oauth-lab-[a-zA-Z0-9_-]+$ && "$archive" =~ ^[a-zA-Z0-9_-]+\.archive\.gz$ ]] ||
  { echo "Prefixo experimental ou nome de archive inválido." >&2; exit 2; }

work="$(mktemp -d "${TMPDIR:-/tmp}/apollo-oauth-lab.XXXXXXXX")"
probe="probe-${work##*.}.txt"
destination="${write_remote}${write_prefix}/$probe"

run_rclone() {
  rclone --config "$config" "$@"
}

run_rclone lsf --max-depth 1 "$read_remote" > /dev/null
printf 'Apollo PDV OAuth — sonda experimental %s\n' "$probe" > "$work/$probe"
run_rclone copyto --immutable "$work/$probe" "$destination"
run_rclone copyto "$destination" "$work/download.txt"
cmp "$work/$probe" "$work/download.txt"

run_rclone copyto "${read_remote%/}/$archive" "$work/$archive"
run_rclone copyto "${read_remote%/}/$archive.sha256" "$work/$archive.sha256"
(
  cd "$work"
  read -r expected _ < "$archive.sha256"
  [[ "$expected" =~ ^[[:xdigit:]]{64}$ ]]
  printf '%s  %s\n' "$expected" "$archive" | sha256sum -c -
  gzip -t "$archive"
)
printf 'Leitura, escrita, descriptografia e integridade aprovadas.\n'
printf 'Archive local para restauração: %s\n' "$work/$archive"
printf 'Sonda preservada no prefixo experimental: %s\n' "$destination"
