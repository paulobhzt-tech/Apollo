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

[Bateria CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46729523959) · [Compilação CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46729523832) · [Navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46729523849) · [Restauração](evidencias/restauracao.json)
