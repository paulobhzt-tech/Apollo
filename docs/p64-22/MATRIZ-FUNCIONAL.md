# Matriz funcional

| Critério | Estado | Evidência |
| --- | --- | --- |
| Conversão kg/g e L/ml, unidade, pacotes e caixas em compras | Aprovado no escopo implementado | Validação de dimensão, custo normalizado, quantidade de estoque e lote. Concorrência e rollback em MongoDB. [Prévias](PREVIAS.md) |
| Estoque, produção, FEFO e estornos | Parcial | Bateria existente executada. A matriz operacional completa de rendimento, produção e conversões em outros fluxos segue pendente. |
| Arredondamento da taxa de serviço | Aprovado no escopo implementado | R$ 0,15 × 10% resulta em R$ 0,02 e o pagamento de R$ 0,17 fecha sem troco indevido. |
| Recebimentos por item e cliente vinculado | Parcial | Três baixas de R$ 50,00 e saldo final zero, com R$ 0,00 de diferença no fechamento do caixa. A comanda permanece aberta após a última baixa. [Registro](evidencias/recebimentos-por-item.json) |
| Baixa autônoma por valor, percentual e pessoa | Pendente | A solução contábil completa, o estorno e a integração com Smart Sync continuam em aberto. |
| Smart Sync e Apollo Access | Parcial | Bateria existente executada. Ensaios integrais e integração com baixa autônoma pendentes. |
| Referências e interface | Parcial | 76 originais recuperadas e abertas. Cotejo inicial, comparações históricas e validações Apollo específicas. Aceite visual pendente. [Matriz](MATRIZ-76-REFERENCIAS.md) |
| Backup externo de 15 minutos | Bloqueado | Transferência criptografada e restauração SFTP em laboratório passaram no CI. Destino, credencial experimental e validação fora do laboratório pendentes. [Ativação](AMBIENTE-EXPERIMENTAL.md) |
| Oito horas | Pendente | O ensaio anterior segue no SHA da P64.21. [Amostra](evidencias/amostra-p6421.json) |
| Windows 11, Android, iPhone e Epson físicos | Bloqueado | Equipamentos indisponíveis. [Roteiro](HOMOLOGACAO-FISICA.md) |
| VPS HostGator | Bloqueado | Acesso experimental autorizado indisponível. [Roteiro](AMBIENTE-EXPERIMENTAL.md) |
| Bundle e rollback Docker | Aprovado em laboratório | Clone restaurado localmente e ensaio Docker concluído no CI. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735558878) |
