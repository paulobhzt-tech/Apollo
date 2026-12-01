# Apollo PDV P64.23

**Candidata experimental. Liberação operacional bloqueada.**

A base foi `a77d744340752728e9702f0ec70728757427cb16`, sucessora do build anterior `6315ff73fed682a19bb7dfd0026fcd953ffb5700`. Build candidato `f21de69a82aab4f16e5c3a575c4983dc134f7945`, publicado na branch `feat/p64-23-correcao-visual-finalizacao-operacional`. A documentação de evidências é posterior ao build. A principal permaneceu em `b94730282029248b7e1e6153f30381621dfebb51`. Os testes usaram bancos fictícios.

## Bloqueios tratados

- **Cabeçalho comprimido.** Seções e atalhos passaram a ocupar faixas independentes. O navegador mede a largura dos rótulos e recolhe os que excedem o espaço para Mais atalhos. O PIN ganhou espaçamento reduzido e o cadastro de funcionário mantém a ação de salvar visível. Nos comparativos Chromium a 1366×768, a faixa do aplicativo a 175% caiu de aproximadamente 393 px para 210 px. A regressão percorreu de 50% a 175% em passos de 5%, incluindo 90%. Uma iteração intermediária excedeu o limite de altura a 170%. A candidata compactou a personalização e passou nos 26 níveis. [Comparativos](PREVIAS.md)
- **Mesa aberta após a última baixa por item.** O último recebimento libera a mesa na mesma transação quando o saldo chega a zero, os itens foram liquidados e nenhuma produção está pendente. Com produção pendente, o atendimento fica ocupado até a entrega e a operação Liberar mesa. O histórico mostra “Quitado em partes”. O pedido pai conserva um estado terminal compatível com rollback, identificado pelo campo `closed_by_partial_payments`. A receita e os estornos permanecem nos recibos filhos. [Testes de fechamento](../../backend/tests/test_partial_payment_integration.py)
- **Conciliação e estorno.** No cenário de R$ 150,00, as baixas por item registraram R$ 50,00 em PIX, crédito e dinheiro, com três reenvios sem duplicação. A mesa foi liberada e o caixa fechou com R$ 0,00 de diferença. Um segundo ensaio negou estorno sem permissão, auditou o estorno autorizado do recibo em dinheiro e preservou uma nova comanda aberta por um garçom na mesma mesa. [Recebimentos](evidencias/recebimentos-por-item.json) · [Estorno](evidencias/estorno-por-item.json) · [Roteiro reproduzível](scripts/testar-recebimentos-por-item.py) · [Histórico no Chromium](evidencias/depois/quitado-em-partes.png)

## Matriz de entrega

| Área | Resultado |
| --- | --- |
| Testes | 493 testes de backend e 3 subtestes passaram em réplica fictícia. Foram mantidos os 72 testes de frontend e o manifesto Web de 37 arquivos. O teste de regressão do cabeçalho passou em Chromium local. Um cenário adicional abriu um atalho efetivamente recolhido a 175% em 1366×768 e 390×844, sem rolagem horizontal global. |
| Referências visuais | As 76 originais permanecem no acervo privado. A candidata acrescenta comparativos do cabeçalho e do acesso. Repetição de todos os fluxos e aceite visual pelo proprietário pendentes. [Matriz](MATRIZ-76-REFERENCIAS.md) |
| Recebimentos autônomos | Parcial. O fechamento, o recibo e o estorno acima foram verificados por item. Baixa por pessoa, percentual e valor livre, estorno parcial nesses modos e integração correspondente com Smart Sync permanecem em aberto. |
| Estoque e Smart Sync | Compatibilidade coberta pela bateria existente. Conversões P64.22 preservadas. Homologação integral e ensaio ampliado pendentes. |
| Backup | Transferência criptografada por SFTP e restauração fictícia concluídas no CI. Destino externo autorizado e restauração fora do laboratório pendentes. |
| Durabilidade | A tentativa P64.21 seguia ativa e os checkpoints foram preservados. A execução de oito horas da P64.23 ainda está pendente. [Amostra da P64.21](evidencias/ensaio-p6421.json) |
| VPS | Scripts de checkpoint, dump e verificação do pacote preparados. Validação sintática e fixture de manifesto aprovadas. Nenhuma intervenção foi feita na HostGator. O launcher e o firewall reais são dependências para a troca. [Procedimento](VPS.md) |
| Dispositivos físicos | O instalador de teste passou em Windows Server e está sem assinatura Authenticode. Windows 11, Android, iPhone, Epson e aceite presencial pendentes. [Roteiro presencial](../p64-22/HOMOLOGACAO-FISICA.md) |
| Checkpoint | Tag `p64-23-checkpoint-00` e bundle restaurado em clone independente com `git fsck --full`. SHA-256 do bundle local `8c3479cd98f79a3e4db29a3d885ca8655bd7d6158fca93cde852261b51a5f898`. |

## Execuções e artefatos

- [Docker, Web/PWA, bundles e ensaio de rollback](https://github.com/paulobhzt-tech/Apollo/actions/runs/46766758362/artifacts/15549534392)
- [Instalador Windows de teste](https://github.com/paulobhzt-tech/Apollo/actions/runs/46766758422/artifacts/15550614210) e [agente de impressão](https://github.com/paulobhzt-tech/Apollo/actions/runs/46766757977/artifacts/15550925897)
- [Matriz de navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46766758087), [bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46766757961) e [backup SFTP](https://github.com/paulobhzt-tech/Apollo/actions/runs/46766757952)
- [Checksums das evidências](evidencias/SHA256SUMS)
