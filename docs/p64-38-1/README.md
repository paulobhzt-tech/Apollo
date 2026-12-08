# P64.38.1 · desbloqueio operacional

Base publicada `52ef242fd5c95732ad3bb8a15ae3d52b18895ab0`. [Documentação herdada](../p64-38/README.md)

## Ensaio original

O contêiner `apollo-p6438-endurance-mongo` encerrou com código 14 em 07/12/2026 às 23h28min20s, horário de Brasília. O log registra erro 24, `Too many open files`, seguido de falha fatal do WiredTiger. Houve cinco ciclos completos. O executor encerrou às 23h31min22s com status `blocked` após exceder o prazo de seed do sexto ciclo. Heartbeats intermediários não representam disponibilidade do MongoDB.

O manifesto original foi verificado integralmente com `sha256sum -c SHA256SUMS.txt`. Seu SHA-256 é `9c9c825312ce5086a07922ca11a4a88aee3d560097f348772a7f89c3d1700a08`. O executor original, o monitor, os logs e o contêiner foram preservados no estado encontrado. O launcher da revisão fixa 16.384 descritores para o MongoDB e a execução libera bancos descartáveis após o sucesso de cada cenário, preservando os registros de teste. O executor passa a exigir resposta do banco em cada heartbeat após o início da réplica.

## Comparação das capturas de 07/12

Os quatro WebP foram conferidos byte a byte contra o [manifesto recebido](SHA256-ORIGINAIS.txt) e revisados visualmente. As três capturas com identificação de operador ou dados do navegador permanecem no arquivo original privado. A captura de produtos mostra apenas cadastro demonstrativo e foi incorporada sem alterações. Os 76 PNGs históricos permanecem preservados.

| Captura | Evidência anterior | Evidência da correção |
| --- | --- | --- |
| 22h17min45s | Central com dois pedidos aguardando impressão, cozinha sem heartbeat e aviso de backup genérico | A Central passa a diferenciar [agente conectado](../p64-38/evidencias/central-agente-conectado.png) e [consulta indisponível](../p64-38/evidencias/central-consulta-indisponivel.png). A Epson física aguarda confirmação |
| 22h18min07s | Mesa 1 com cartões estreitos e nomes quebrados | [Catálogo corrigido](../p64-38/evidencias/mesa-cabecalho-completo.png) e [ações de mesa no viewport](../p64-38/evidencias/mesa-cabecalho-recolhido.png) |
| 22h18min40s | [Original de produtos](evidencias/image%2820261207-221840%29.webp) com quatro itens demonstrativos, sem dados pessoais visíveis | Cadastro preservado. Sem alterações na lógica de preço, custo ou margem |
| 22h18min58s | Estoque demonstrativo de R$ 1.488,50 | O total e três baixas associadas ao pedido nº 1 foram auditados na base de homologação. Nenhuma baixa de chopp |

## Portas de aceite pendentes

- Ativação e restauração externa do banco ativo. A nova rotina fica em [deploy/vps/p6436-backup](../../deploy/vps/p6436-backup/README.md).
- Acesso ao Windows, validação dos perfis e confirmação física da Epson em HF1–HF10.
- Uso em Android e iPhone físicos e aceite da interface na operação.
- Ensaio contínuo integral no SHA da revisão. A execução original foi reprovada.

Parecer operacional C. A revisão permanece experimental.
