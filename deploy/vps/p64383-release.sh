#!/usr/bin/env bash
# Adapter must be a reviewed local executable. Arguments: step, SHA, private checkpoint directory.
set -euo pipefail
umask 077
mode=${1:-}
sha=${2:-}
adapter=${3:-}
root=${4:-}
[[ $sha =~ ^[0-9a-f]{40}$ && $adapter = /* && -f $adapter && -x $adapter && $root = /* && -d $root ]] || exit 64
case "$mode" in
  lab) [[ ${APOLLO_FICTITIOUS_ONLY:-} == "$sha" ]] || exit 65 ;;
  publish) [[ ${APOLLO_OWNER_APPROVAL_SHA:-} == "$sha" ]] || exit 66 ;;
  *) exit 64 ;;
esac
exec 9>"$root/.release.lock"
flock -n 9 || exit 75
dir=$(mktemp -d "$root/${sha}.XXXXXXXX")
echo "$dir"
step() {
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$1" >> "$dir/events"
  "$adapter" "$1" "$sha" "$dir" "$mode" >"$dir/$1.log" 2>&1 || return 1
  echo "OK $1" >> "$dir/events"
}
for check in verify_environment verify_acceptances verify_image checkpoint backup_external verify_sha256 restore_isolated verify_rollback; do
  step "$check"
done
revert() {
  trap - EXIT INT TERM
  step preserve_new_operations || exit 71
  step rollback_app_only || exit 72
  step verify_previous_https || exit 73
  exit 70
}
trap revert EXIT
trap 'exit 1' INT TERM
for check in publish_image verify_https_ready verify_pwa_sha verify_auth_policy verify_backup_monitor; do
  step "$check"
done
trap - EXIT INT TERM
echo COMPLETE >> "$dir/events"
