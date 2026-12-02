# P64.24 · Validação das referências recuperadas

[Acompanhe a continuação a partir de `094dfb5`](CONTINUACAO.md). O registro abaixo descreve a rodada anterior.

A base obrigatória é `e09b607cab928b193a84f13ca63ab3a0107e2e19`, preservada na tag local `p64-24-referencias-validadas-base`. A principal foi conferida em `b94730282029248b7e1e6153f30381621dfebb51`. O trabalho usa banco fictício no laboratório local.

O anexo recebido chama-se `telas.zip`. A verificação CRC passou, os nomes dos 76 PNGs coincidiram com a matriz P64.23 e os 76 hashes individuais coincidiram com o inventário histórico. O SHA-256 do ZIP recebido é `b735c789635cfd578150660d818ebf5d0f8e7c5ac16f7ec68ec4780471873aba`. O contêiner ZIP tem hash diferente do histórico. O conteúdo dos PNGs coincide.

O anexo contém somente os 76 PNGs. O pacote com as oito prévias aprovadas, o novo manifesto e o `LEIA-ME.md` segue pendente. Os arquivos e os pares com originais foram mantidos no diretório privado do laboratório com permissões restritas.

A implementação acrescenta a visualização em lista de mesas e comandas. A lista usa a mesma busca, os filtros, a ordenação e a abertura do atendimento da grade. O painel permite navegar à consulta da mesa ou comanda. No histórico de vendas, a quitação por itens tem um filtro próprio e o valor aparece junto à situação de cada registro.

O build da aplicação é `4bea5e79e9eac4017a17c175c80ea99ae472c31f`. Passaram 72 testes unitários, quatro cenários Chromium e 182 combinações de resolução e zoom por fluxo em Mesas e Recebimento. A quitação por item foi reenviada com a mesma chave e devolveu o mesmo recibo. A prova financeira da venda de R$ 79,00 com R$ 100,00 recebidos e R$ 21,00 de troco passou novamente. A matriz desta revisão em CI foi disparada. O CI da P64.23 passou em Chromium, Firefox, WebKit e Android emulado. A carga de oito horas e a homologação física permanecem pendentes.

- [Matriz dos 76 originais](MATRIZ-76.md) · [Matriz dos 12 módulos](MATRIZ-12.md) · [Galeria](GALERIA.md)
- [Manifesto do build](evidencias/manifesto-web.json) · [Playwright](evidencias/playwright.log) · [Vitest](evidencias/vitest.log)
- [CI P64.24](https://github.com/paulobhzt-tech/Apollo/actions/runs/46911295657) · [CI P64.23](https://github.com/paulobhzt-tech/Apollo/actions/runs/46908475301)
