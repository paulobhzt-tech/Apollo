#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cat > "$tmp/mock" <<'MOCK'
#!/usr/bin/env bash
[[ $4 == lab && $1 != "${FAIL:-}" ]]
MOCK
chmod +x "$tmp/mock"
export APOLLO_FICTITIOUS_ONLY=$(printf 'a%.0s' {1..40})
run() { bash "$(dirname "$0")/p64383-release.sh" "$1" "$APOLLO_FICTITIOUS_ONLY" "$tmp/mock" "$tmp" > "$tmp/path"; }
unset APOLLO_OWNER_APPROVAL_SHA
rc=0; run publish || rc=$?; test "$rc" = 66
rc=0; FAIL=verify_sha256 run lab || rc=$?; test "$rc" = 1
! grep -q publish_image "$(cat "$tmp/path")/events" || exit 1
rc=0; FAIL=verify_pwa_sha run lab || rc=$?; test "$rc" = 70
grep -q 'OK verify_previous_https' "$(cat "$tmp/path")/events"
run lab
grep -q COMPLETE "$(cat "$tmp/path")/events"
echo "4 cenários simulados aprovados"
