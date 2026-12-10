# Domínio e HTTPS

| Host via proxy Cloud | Raiz | Prontidão | Status do terminal sem credencial | Manifesto Web |
|---|---:|---:|---:|---:|
| apollo-pdv.com | 503 | 503 | 503 | 503 |
| www.apollo-pdv.com | 503 | 503 | 503 | 503 |
| lab.apollo-pdv.com | 200 | 200 | 401 | 200 |

Consulta de 10/12/2026 em UTC reportado pelo proxy. O resolvedor retornou `162.240.81.81` para domínio e www e `143.95.184.142` para o laboratório. Os 503 aconteceram em cerca de 5,4 a 5,6 segundos. O corpo do proxy informa timeout na conexão upstream antes dos cabeçalhos da aplicação. A validação TLS do cliente nessa rota passou. O certificado da origem, vhost, bind, firewall e upstream definitivos precisam de verificação pela VPS.

A API do laboratório informou banco alcançável e índices saudáveis. Seu manifesto identifica `dc04dd4f2e4e74d1e451d544fa23dbfe277aff9b`. No laboratório isolado do Cloud, o Apache serviu os 103 arquivos do pacote oficial `61d755520fcd09e9ce177616f92e848ccd0dc0fd`, incluindo roteamento de SPA e API, códigos 401/404 e cabeçalhos esperados. O backend usado nessa verificação roteada era fictício.

Após identificar o destino correto pelo painel e logs, testar vhost, SNI, certificado e backend com dados fictícios, preservando o plano de retorno da configuração. O diagnóstico de origem e o ensaio com configuração efetiva da HostGator permanecem pendentes. [Diagnóstico anterior](DIAGNOSTICO-HTTP-503.md) · [E-mail](PROTECAO-DNS-EMAIL.md)

O ensaio isolado completo passou com Chromium e com os pacotes Web oficiais extraídos. O service worker controlou a página de login com o cache esperado nos dois SHAs. O Apache retornou 404 ao retirar o manifesto. A troca recusou o conteúdo corrompido, ativou a candidata íntegra e voltou para `d058093b9ae819c3acb1f09b103d64d96d6614a5` após a perda simulada do manifesto, com os 103 arquivos da versão restaurada conferidos.
