# Evidências reutilizadas

| Classificação | Evidência | Limite |
|---|---|---|
| Válida e reutilizável | 37 entradas do manifesto P64.38 e 19 do manifesto P64.38.3 conferidas com SHA-256 nesta sessão. | A integridade vincula os arquivos versionados ao manifesto. |
| Válida e reutilizável | Artefato do smoke de backup 16324982027 verificado, vinculado a `61d755520fcd09e9ce177616f92e848ccd0dc0fd`. | Uma restauração local por SFTP em cerca de quatro segundos. |
| Válida mediante teste complementar | Impressão física confirmada pelo proprietário e CI do agente nativo. | Hash dos componentes instalados e integração com a candidata ainda pendentes. |
| Incompatível com a candidata | Prontidão pública do laboratório em SHA distinto. | Serve para diagnóstico de disponibilidade. |
| Pendente de comprovação | Ensaio histórico contínuo de 28.832,341 s relatado, incluindo 24 restaurações. | Manifestos completos da execução ainda indisponíveis. Contagem externa da etapa atual em 0/32. |
| Pendente de comprovação | Matriz versionada das 76 referências. | Confronto com ZIP original pendente. |

O diff fora de `docs/` é vazio entre o SHA técnico, a versão-fonte do agente nativo `e0687a6b574d3a69c476ec1b51b5902abc8aab9c` e o ponto retomado `fde1fcf01f29674157b7b52ac3b7c3d2ad793b6a`. Vincular cada teste também ao pacote e ao cenário efetivamente executados. [Histórico](../p64-38-2/PARECER.md)
