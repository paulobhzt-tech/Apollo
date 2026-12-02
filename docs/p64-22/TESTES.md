# Testes da candidata experimental

A compilação e os testes locais de aplicação usam `ba892d68ab6a9d6e8ef1f1f49778ed25a967d66c`. O commit `06b459b43c7cead1799951b4b22a6a3bc37e00b5` acrescenta os testes de navegador. O laboratório usa MongoDB local e dados fictícios. O build Web original e a revisão de pagamento `46ce9d046ab36135b4be5eb9a1de858f9dc4c9ea` passaram com 37 arquivos no manifesto. [Manifesto inicial](evidencias/manifesto-web.json) · [Manifesto da revisão](evidencias/manifesto-web-revisao.json)

| Área | Evidência |
| --- | --- |
| Frontend | 72 testes Vitest aprovados em 11 arquivos. |
| Backend | 77 testes aprovados em pagamento parcial, junção de mesas, lotes e recebimento no balcão. |
| Atendimento | Chromium passou na base e na candidata. A candidata passou na alternância de catálogo e comanda, rascunho, foco F3 e acesso à revisão nas larguras 320, 360, 390, 414 e 430. Capturas em ambos os temas. [Galeria](PREVIAS.md) |
| Android emulado | O garçom adicionou e enviou um item em Chromium com perfil Pixel 7. Estoque restrito na tela e HTTP 403 na API. [Log](evidencias/garcom-android-emulado.log) |
| Smart Sync | Chromium passou em registro, autorização e revogação de terminal, perda de resposta e recuperação do recibo original após recarregar. [Log](evidencias/operacao-chromium.log) |
| Impressão simulada | Chromium passou em vínculo de terminal e despacho de pedido ao setor vinculado, com perfil de 80 mm e duas vias. A Epson e o corte dependem de teste físico. [Log](evidencias/operacao-chromium.log) |
| PWA | Chromium passou em instalação do service worker, cache público, fallback offline, isolamento da API e reconexão. A verificação foi repetida na revisão de pagamento com o service worker empacotado. A instalação como aplicativo fica para o teste de dispositivo. [Log](evidencias/pwa.log) |
| Windows | Verificação sintática dos scripts Electron concluída. O CI aprovou a compilação e o smoke do instalador de teste em Windows Server 2025 e a instalação limpa em Windows Server 2022. [Execução Windows](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903156538) |
| Backend e compilação em CI | Bateria do repositório e validação de segurança/compilação aprovadas. [Bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903156973) · [Segurança e build](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903156924) |
| Print Agent em CI | Compilação e teste automatizado do agente aprovados. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903541674) |
| Backup e pacote em CI | SFTP fictício com restauração descartável aprovado. Pacote isolado com teste de rollback aprovado. [Backup](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903541686) · [Pacote e rollback](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903541243) |
| Atendimento e compras | Chromium passou em edição digitada de quantidade, vínculo de cliente, cópia e transferência seletivas, conversão de compra de 750 g para 0,75 kg e replay de pagamento misto sem duplicação. |
| Zoom | Chromium passou nas 208 combinações de resolução e zoom no painel por meio dos controles do Apollo. Passaram também as regressões de caixa e estoque a 175% e preferências por terminal. O teste longo de recebimento excedeu o timeout local. Na revisão, a verificação de geometria passou em cada um dos 182 pares de resolução e zoom para Mesas e Recebimento, com 364 medições de fluxo. [Controles de zoom](evidencias/chromium-zoom.log) · [Geometria](evidencias/geometria-critica.log) |
| Outros navegadores | Firefox e WebKit locais ficaram bloqueados na inicialização. A primeira rodada de CI registrou falha no teste de quantidade porque ele buscava o campo sem abrir a aba Comanda. O teste atualizado passou em Chromium local e entrou na nova rodada de CI, com Android aprovado. [Primeira rodada](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903541180) · [Nova rodada](https://github.com/paulobhzt-tech/Apollo/actions/runs/46904667192) |
| Recuperação | Clone independente a partir do Git Bundle. Dump MongoDB restaurado em namespace fictício, com 44 documentos, 37 coleções e dois registros sentinela. [Rollback](ROLLBACK.md) |

## Carga contínua

A pré-verificação completou 120,68 segundos com 50 sessões, 8.220 chamadas HTTP, 48 operações financeiras e quatro ciclos. Os dois caixas fecharam com diferença de R$ 0,00 em todos os ciclos e o estoque monitorado foi de 100 para 96. O p95 geral ficou em 871 ms. O p95 financeiro de 2.100 ms ultrapassou o limite de 2.000 ms e fez o ensaio sair com status 1. Houve reinício planejado e reconexão. [Resultado bruto](evidencias/preflight-50-sessoes.json)

O ensaio de 28.800 segundos do backend da revisão `ba892d68ab6a9d6e8ef1f1f49778ed25a967d66c` começou em 2 de dezembro de 2026 às 11h26, no horário de Brasília. A amostra publicada mantém a contagem real e o estado da conciliação inicial. A cobertura do cenário existente inclui dois caixas, operadores de salão, leitura de catálogo e mesas, estoque, estornos, reenvio e reinício. Backup externo periódico e homologação física têm validação própria. [Checkpoints parciais](evidencias/ensaio-oito-horas-parcial.jsonl)
