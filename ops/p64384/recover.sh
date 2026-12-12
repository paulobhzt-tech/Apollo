#!/usr/bin/env bash
set -euo pipefail
umask 077
root=$(mktemp -d)
cd "$root"
fetch() {
  mkdir "$1"
  gh api "repos/paulobhzt-tech/Apollo/actions/artifacts/$1/zip" > "$1.zip"
  echo "$2  $1.zip" | sha256sum -c -
  unzip -q "$1.zip" -d "$1"
}
fetch 16614114962 ba23130b08062f09c028bf32375d535eaf6e686db1342293af337558e0f49a3a
find 16614114962 -iname '*.exe' -exec sha256sum {} +
image() (
  fetch "$1" "$2"
  cd "$1"
  sha256sum -c SHA256SUMS.txt
  test "$(jq -r .commit imagem.json)" = "$3"
  digest=$(jq -r .manifestDigest imagem.json)
  test -z "$4" || test "$digest" = "$4"
  tar -xOf apollo.oci.tar "blobs/sha256/${digest#sha256:}" | sha256sum | grep -F "${digest#sha256:}"
  docker load -i apollo.oci.tar
  cfg=$(jq -r .configDigest imagem.json)
  docker tag apollo-autoqa:ci "apollo-p64384:$3"
  test "$(docker inspect -f '{{.Id}}' "apollo-p64384:$3")" = "$cfg" || test "$(docker inspect -f '{{.Id}}' "apollo-p64384:$3")" = "$digest"
)
image 16545289353 5f3b8355039d99064ec85f21ff553950a2d5543299647ec0914035a9442904e8 96b41ee8acfc375abadafba946e6bb1e3b60b71a sha256:17ccda763a159d59aed25b3d8b92d3dcabed1258f940a2d194320c783f3eafed
image 16537070518 5074c658b77c748330d0221d15ed7d0692eb86d06c6a74b297b84d9f932af060 79f81e0cb18511093846d959edb11488b80da417 ''
