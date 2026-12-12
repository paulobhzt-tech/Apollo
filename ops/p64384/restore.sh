#!/usr/bin/env bash
# Simulação descartável sem acesso à rede ou volumes existentes.
set -euo pipefail
umask 077
dir=$(mktemp -d)
id=$(docker run --network none -d mongo:7.0)
trap 'docker rm -fv "$id" >/dev/null' EXIT
query() { docker exec "$id" mongosh --quiet sandbox384 --eval "$1"; }
for i in {1..30}; do
  if query 'db.runCommand({ping:1})' >/dev/null 2>&1; then break; fi
  sleep 1
done
query 'db.ledger.insertMany([{_id:1,cents:2100},{_id:2,cents:-100}])'
docker exec "$id" mongodump --db sandbox384 --archive --gzip > "$dir/pre.gz"
(cd "$dir"; sha256sum pre.gz > sums; sha256sum -c sums)
query 'db.ledger.insertOne({_id:3,cents:300})'
docker exec -i "$id" mongorestore --archive --gzip --stopOnError --nsFrom='sandbox384.*' --nsTo='restored384.*' < "$dir/pre.gz"
query 'const old=db.getSiblingDB("restored384").ledger;
const live=db.ledger;
const sum=x=>x.find().toArray().reduce((a,b)=>a+b.cents,0);
if(sum(old)!==2000 || old.countDocuments()!==2 || old.findOne({_id:3})) quit(1);
const delta=live.findOne({_id:3});
for(let i=0;i<2;i++) old.replaceOne({_id:3},delta,{upsert:true});
if(sum(old)!==2300 || sum(live)!==2300 || JSON.stringify(old.find().sort({_id:1}).toArray())!==JSON.stringify(live.find().sort({_id:1}).toArray())) quit(2);
print("Saldo sintético 2300 centavos. Diferença zero. Reaplicação sem duplicação.")'
