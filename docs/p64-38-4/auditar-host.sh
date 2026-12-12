#!/usr/bin/env bash
# Somente após autenticação e conferência da identidade no painel. Saída privada.
set -eu
: "${VPS_IPV4:?Informe o endereço confirmado no painel}"
ip -4 -o addr show | grep -Fq " $VPS_IPV4/" || { echo 'Identidade local pendente'; exit 1; }
date -u
nproc
free -h
df -h /
for unit in httpd apache2 docker certbot.timer apollo-p6436-backup.timer apollo-cloud-backup.timer; do
  echo "$unit"; systemctl is-active "$unit" || true
done
systemctl list-timers --all --no-pager | grep -Ei 'certbot|acme|apollo|autossl' || true
apachectl -t
apachectl -S 2>&1 | grep 'apollo-pdv\.com' || true
docker ps --format '{{.Names}} {{.Status}}' | grep -i apollo || true
for h in apollo-pdv.com www.apollo-pdv.com final.apollo-pdv.com lab.apollo-pdv.com; do
  curl -sS --resolve "$h:443:$VPS_IPV4" --max-time 8 -o /dev/null -w "$h %{http_code} TLS=%{ssl_verify_result}\n" "https://$h/api/health/ready" || echo 'Verificar vhost e cadeia'
done
python3 - <<'PY'
import datetime as dt,json,pathlib
p=pathlib.Path('/var/lib/apollo/p6436-backup/status/status.json')
events=json.loads(p.read_text())
dates=sorted(dt.datetime.fromisoformat(e['at']) for e in events if e['status']=='verified')
if not dates: raise SystemExit("Sem verificação externa")
age=(dt.datetime.now(dt.timezone.utc)-dates[-1]).total_seconds()
gaps=[(b-a).total_seconds() for a,b in zip(dates,dates[1:])]
print('Sucessos, idade e maior intervalo em segundos',len(dates),age,max(gaps,default=None))
if not gaps or not 0<=age<=900 or max(gaps)>900 or events[0]['status']!='verified':
    raise SystemExit("Cadência de confirmação pendente. Conferir horários das capturas e alertas.")
PY
