# Smart Sync

O subtotal conferido acompanha o payload persistido. O descarte de uma tentativa online comprovadamente rejeitada preserva o rascunho para correção. Na sincronização posterior, a divergência aparece na lista de rejeições para conciliação. Payloads anteriores continuam válidos e conservam o fingerprint original. Um teste em Chromium confirmou que a resposta perdida após commit foi recuperada pelo recibo original.

Os resultados de navegador estão em [Testes completos](TESTES-COMPLETOS.md).
