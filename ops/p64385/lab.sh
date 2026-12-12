#!/usr/bin/env bash
# Exclusivo do runner descartável, com pacotes originais.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 3
base=$PWD
git cat-file -e HEAD:docs/p64-38-5/inventario.tsv
root=$(mktemp -d)
export TMPDIR="$root"
bash ops/p64384/recover.sh
patch=c6b19830e9861bbefa36029003d02ec7779c8620
release=96b41ee8acfc375abadafba946e6bb1e3b60b71a
EXPECTED_COMMIT="$patch" node frontend/scripts/verify-build.mjs frontend/dist
kit=$root/Apollo-P64385
mkdir "$kit"
cp "$root"/tmp.*/{16545289353,16536458144,16614114962}.zip "$kit/"
gh api repos/paulobhzt-tech/Apollo/actions/artifacts/16325968992/zip > "$kit/16325968992.zip"
(
  cd "$kit"
  echo '0347f95b7cf2a7e99984467233258e5277e7a883775cda7c8e766c0622f875cc  16325968992.zip' | sha256sum -c -
  unzip -p 16325968992.zip Apollo-Print-Agent-Nativo-Candidato.exe | sha256sum | grep -F 69258188957c9f87da21484aaeb6db84e8b35c33a15175e636ce58dc2e563e7f
  unzip -p 16614114962.zip Apollo-PDV-Setup.exe | sha256sum | grep -F ea1e7e7fd90ee21b5f017cafaabc331184103bdc59b96206bf27a49335e3f4ce
  git -C "$base" archive HEAD ops/p64385 ops/p64384 docs/p64-38-5 deploy/vps frontend/scripts > procedimentos.tar
  tar -C "$base/frontend/dist" -cf pwa-c6b1983.tar .
  sha256sum *.zip procedimentos.tar pwa-c6b1983.tar > SHA256SUMS
  sha256sum -c SHA256SUMS
  tar -tf procedimentos.tar | grep -Fx docs/p64-38-5/inventario.tsv
)
unset GH_TOKEN
site="$root/site"
mkdir -p "$site/web" "$site/tls"
id=$(docker create apollo-p64384:96b41ee8acfc375abadafba946e6bb1e3b60b71a)
docker cp "$id:/app/web/." "$site/web"
docker rm "$id" >/dev/null
EXPECTED_COMMIT=96b41ee8acfc375abadafba946e6bb1e3b60b71a node frontend/scripts/verify-build.mjs "$site/web"
mv "$site/web" "$site/$release"
mkdir "$site/$patch" "$root/proof"
tar -xf "$kit/pwa-c6b1983.tar" -C "$site/$patch"
for sha in "$patch" "$release"; do
  cp "$site/$sha/build-integrity.json" "$root/proof/$sha.json"
done
ln -s "$release" "$site/live"
chmod 755 "$site"
find "$site/$release" "$site/$patch" -type d -exec chmod 755 {} +
find "$site/$release" "$site/$patch" -type f -exec chmod 644 {} +
cp ops/p64385/vhost.conf deploy/vps/apache-web.conf "$site/"
cat > "$site/settings.conf" <<'END'
ServerName localhost
Listen 443
Define APOLLO_TLS_DIR /opt/qa/tls
Define APOLLO_WEB_CONF /opt/qa/apache-web.conf
Define APOLLO_DOCUMENT_ROOT /opt/qa/live
Define APOLLO_BACKEND_ORIGIN http://127.0.0.1:18080
Include /opt/qa/vhost.conf
END
issue(){
 openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=apollo-pdv.com' -addext 'subjectAltName=DNS:apollo-pdv.com,DNS:www.apollo-pdv.com' -keyout "$site/tls/privkey.pem" -out "$site/tls/fullchain.pem" 2>/dev/null
}
issue
web=$(docker run -d -p 127.0.0.1::443 -v "$site:/opt/qa:ro" httpd:2.4 sh -ec '
 sed -i "/^Listen 80$/d; s/^#LoadModule \(proxy_module\|proxy_http_module\|headers_module\|rewrite_module\|ssl_module\|socache_shmcb_module\)/LoadModule \1/" conf/httpd.conf
 echo "Include /opt/qa/settings.conf" >> conf/httpd.conf
 httpd -t
 exec httpd-foreground')
trap 'docker rm -fv "$web" >/dev/null' EXIT
port=$(docker port "$web" 443/tcp | cut -d: -f2)
verify(){
 for h in apollo-pdv.com www.apollo-pdv.com; do
   curl --noproxy '*' --retry 5 --retry-all-errors --retry-delay 1 -fsS --cacert "$site/tls/fullchain.pem" --resolve "$h:$port:127.0.0.1" "https://$h:$port/build-integrity.json" | jq -e '.commit=="96b41ee8acfc375abadafba946e6bb1e3b60b71a"'
 done
}
verify
issue
docker exec "$web" httpd -t
docker exec "$web" httpd -k graceful
verify
echo 'SNI local e troca de certificado de teste validados'
bash ops/p64385/switch-web.sh "$site" "$root/proof" lab "$port"
bash ops/p64384/lab.sh
bash ops/p64384/restore.sh
