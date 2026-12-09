# Diagnostico http 503

| HTTPS via proxy do Cloud | Raiz | `/api/health/ready` | `/api/print-agents/terminal/status` sem credencial |
|---|---|---|---|
| apollo-pdv.com | 503 | 503 | 503 |
| www.apollo-pdv.com | 503 | 503 | 503 |
| lab.apollo-pdv.com | 200 | 200 | 401 |

A prontidão do laboratório reportou Mongo alcançável e índices saudáveis. A validação TLS da conexão observada passou. Para a prontidão de produção, o Envoy respondeu `upstream connect error or disconnect/reset before headers. reset reason: connection timeout`. A falha observada está na conexão do proxy à origem, antes de cabeçalhos da aplicação. A causa na infraestrutura de origem depende de logs Apache/API, bind das portas, firewall e SNI obtidos por sessão confiável. A consulta direta sem proxy expirou na resolução. Aguardam diagnóstico interno os arquivos, impacto e correção operacional. [DNS](PROTECAO-DNS-EMAIL.md)

O manifesto público do laboratório anuncia `dc04dd4f2e4e74d1e451d544fa23dbfe277aff9b`. Esse SHA difere da candidata `61d755520fcd09e9ce177616f92e848ccd0dc0fd`. Nenhum teste autenticado foi executado nesse laboratório.
