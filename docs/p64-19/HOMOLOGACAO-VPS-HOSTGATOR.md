# HostGator

Em 1º de dezembro de 2026, a sondagem pública do hostname experimental retornou HTTP 401 com HTML na raiz, em `/api/health/ready` e em `/build-integrity.json`. O SHA servido e a causa do 403 histórico permanecem desconhecidos. O resultado do host tem escopo próprio. [Host experimental](https://homologacao.apollo-pdv.com)

No console administrativo autorizado da VPS, usando checkout confiável, execute `bash deploy/vps/audit-homologation-host.sh`. Para a sondagem autenticada do hostname experimental, configure `APOLLO_HOMOLOGATION_NETRC` com caminho para um arquivo privado que contenha apenas a credencial experimental. Confira VirtualHost, logs experimentais, recursos, portas, loopback e manifesto antes de alterar o Apache. [Procedimento de isolamento e recuperação](../../deploy/vps/README.md)
