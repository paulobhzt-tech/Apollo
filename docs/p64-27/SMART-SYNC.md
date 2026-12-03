# Smart Sync

O subtotal conferido acompanha o payload persistido. O descarte de uma tentativa online comprovadamente rejeitada preserva o rascunho para correção. Na sincronização posterior, a divergência aparece na lista de rejeições para conciliação. Payloads anteriores continuam válidos e conservam o fingerprint original. Um teste em Chromium confirmou que a resposta perdida após commit foi recuperada pelo recibo original.

Os resultados de navegador estão em [Testes completos](TESTES-COMPLETOS.md).

A rodada local testou a interrupção HTTPS e a recuperação de rascunhos criptografados do administrador, caixa e garçom no Chromium. O teste do garçom foi repetido com banco novo após encontrar a mesa de preparação já ocupada. A carga progressiva testou idempotência de vendas. A validação contínua e os dispositivos físicos permanecem pendentes. [Evidência offline](evidencias/consolidacao/offline-resumo.txt)
