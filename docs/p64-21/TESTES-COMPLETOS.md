# Testes executados

| Bateria | Escopo | Resultado |
| --- | --- | --- |
| Regressão de centavos antes da correção | Pagamentos de R$ 10,004 e R$ 9,996, e desconto de R$ 0,004. | 2 falhas reproduzidas. |
| Backend após a correção | 4 grupos oficiais em réplica descartável, incluindo APIs HTTPS, caixa, mesa, estoque, permissões e Smart Sync. | 477 testes e 3 subtestes aprovados. |
| Frontend | Vitest local. | 72 testes aprovados. |
| Build Web | Verificação dos hashes do manifesto local. | 37 arquivos verificados. |
| Chromium desktop | API de venda mista, rejeição de frações, reenvio, histórico e fechamento. | Venda de R$ 10,00 e diferença de caixa de R$ 0,00 no cenário. |
| Firefox e WebKit | Matriz Playwright no GitHub Actions. | Ambos aprovados em CI. Firefox travou ao iniciar localmente. WebKit local exigia bibliotecas GTK. |
| MongoDB | Dump gzip de uma venda de teste e restauração em outro namespace. | 1 venda, R$ 10,00, estoque 99. |
| Docker | Build e rollback em rede isolada no GitHub Actions. | Aprovado em CI. Tentativa local esgotou espaço em disco. |
| Windows | Instalador experimental e smoke em Windows Server 2025 e 2022. | Aprovado em CI. Authenticode `NotSigned`. |
| Agente de impressão | Compilação e paginação em memória em 58 e 80 mm. | Aprovado em CI. Impressão física pendente. |

[Bateria CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46730792116) · [Compilação CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46730792122) · [Navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46730792154) · [Restauração](evidencias/restauracao.json)

## Carga curta

| Sessões de leitura | Duração | Requisições | P95 | Erros |
| --- | --- | --- | --- | --- |
| 10 | 30 s | 2.199 | 102 ms | 0 |
| 30 | 30 s | 4.262 | 227 ms | 0 |
| 50 | 30 s | 4.855 | 359 ms | 0 |

A etapa financeira concorrente registrou 25 vendas únicas e 25 reenvios, zero erros HTTP, estoque de 100 para 75 e diferença de caixa de R$ 0,00. O p95 de 2,847 s excedeu o limite de 2 s da bateria, que terminou reprovada. O cenário concentra 50 requisições financeiras sobre um operador e a aplicação serializa recebimentos de balcão por operador. A rodada coincidiu com testes de navegador locais. A latência acima do limite não se repetiu na comparação isolada.

O Chromium com perfil Android também aprovou a venda e o fechamento fictícios. Chromium, Firefox, WebKit e Android emulado passaram na primeira matriz CI da P64.21.

[Relatório de carga](evidencias/carga.json)

A geometria passou em 128 combinações de oito módulos, quatro resoluções e zoom de 50%, 90%, 100% e 175%. A pré-verificação separada de 120,35 segundos com 50 sessões registrou quatro ciclos reconciliados e p95 financeiro de 385 ms. [Ensaio](TESTE-OITO-HORAS.md)

A comparação isolada repetiu três janelas de 30 segundos para cada SHA. Ambas as revisões passaram a bateria. O p95 financeiro foi de 0,926 s na base e 0,947 s na candidata, com limite de 2 s. Na candidata, os p95 de leitura ficaram em 23, 111 e 191 ms com 10, 30 e 50 sessões. Cada revisão registrou 25 vendas únicas, 25 reenvios, zero erros HTTP, diferença de caixa de R$ 0,00 e estoque de 100 para 75.

[Comparação isolada](evidencias/carga-comparativa.json)
