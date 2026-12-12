#!/usr/bin/env bash
# Atualização estática após preparação do destino. Nunca migra banco, altera DNS ou reinicia a VPS.
set -euo pipefail
umask 077
release=96b41ee8acfc375abadafba946e6bb1e3b60b71a
patch=c6b19830e9861bbefa36029003d02ec7779c8620
root=$(realpath -e "${1:?Diretório das versões}")
proof=$(realpath -e "${2:?Pasta protegida de manifestos}")
mode=${3:?lab ou comercial}
case "$mode" in
 lab)
   [[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 3
   port=${4:?porta de teste}
   [[ "$port" =~ ^[0-9]+$ ]] || exit 3
   options=(--cacert "$root/tls/fullchain.pem")
   ;;
 comercial)
   # A configuração de produção ainda não foi identificada e validada.
   echo "Bloqueado. Falta validar destino, recuperação, autorização e configuração do servidor." >&2
   exit 3;;
 *) exit 3;;
esac
exec 8>"$proof/activation.lock"
flock -n 8
checkpoint=$(mktemp -d "$proof/change.XXXXXXXX")
check(){
  local h
  for h in apollo-pdv.com www.apollo-pdv.com; do
    curl -fsS --max-time 10 --noproxy '*' "${options[@]}" --resolve "$h:$port:127.0.0.1" "https://$h:$port/build-integrity.json" | cmp - "$proof/$1.json" || return 1
  done
}
switch(){
  python3 deploy/vps/switch-verified-release.py "$root" "$1" "$2" "$proof/$1.json" "$proof/$2.json" "${@:3}"
}
check "$release"
cp "$proof/$release.json" "$checkpoint/previous.json"
printf '%s\n' "$release" > "$checkpoint/state"
rollback(){
  if [[ $(readlink "$root/live") == "$patch" ]]; then
    switch "$patch" "$release" --rollback
    check "$release"
    echo restored >> "$checkpoint/state"
  fi
}
trap rollback EXIT
switch "$release" "$patch"
echo switched >> "$checkpoint/state"
for i in 1 2 3; do check "$patch"; sleep 1; done
echo checked >> "$checkpoint/state"
rollback
trap - EXIT
tail -1 "$checkpoint/state" | grep -Fx restored
