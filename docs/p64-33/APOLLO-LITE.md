# Apollo Lite P64.33

## Terminal comercial

Use o Windows de 4 processadores lógicos e 3,89 GB de RAM informados como cliente Web/PWA ou Electron. Abra a origem HTTPS autorizada. O Print Agent Windows roda junto à Epson. Backend e MongoDB ficam no ambiente remoto autorizado. Os garçons e o KDS acessam o mesmo backend por HTTPS. O Smart Sync mantém o fluxo existente de reconciliação. Docker, WSL, MongoDB e o backend ficam fora do terminal comercial.

Em **Visualização → Perfil de desempenho**, escolha **Apollo Lite** ou **Desempenho automático**. O automático usa a indicação de até 4 GiB do navegador ou a preferência por movimento reduzido. Em navegadores que omitem a memória, a seleção manual continua disponível. Os perfis mantêm o mesmo catálogo, pagamentos, filas e permissões.

O login e o shell carregam primeiro. Os módulos entram por rota. O service worker instala o conjunto necessário ao shell offline, incluindo balcão, mesas e contingência. Outros módulos públicos são baixados por rota e usam o cache HTTP dos arquivos versionados, com integridade conferida. O CacheStorage guarda apenas o conjunto estático preparado na instalação e separado por build. Dados de API e sessão ficam fora do CacheStorage. Consultas de leitura em mesas, KDS, balcão e caixa encaminham o sinal de cancelamento. A cadência de atualização ativa dos pedidos foi preservada.

## Benchmark

O CI compara a P64.32 e a candidata, ambas com banco fictício, Chromium, cgroup de 4 GiB sem swap, quota de quatro CPUs e throttling de 4× no renderizador. Os cenários registram bytes JS, início do login, balcão, busca por produto, inclusão, pagamento, mesas, atualização manual e três atualizações automáticas. Também registram pico de memória e CPU do grupo, métricas do renderizador e capturas de pagamento e mesas. O resultado mede uma jornada em laboratório Linux, com tempos que incluem automação. A operação prolongada e as medições no Windows comercial continuam sujeitas à homologação do equipamento.

## Homologação

Use [o roteiro de VPS](../p64-32/VPS-HOMOLOGACAO.md) e [a homologação física](../p64-32/HOMOLOGACAO-FISICA.md). Vincule o Print Agent à fila experimental, confira bobina, spooler, corte e papel. O computador separado para o [ensaio de oito horas](../p64-32/TESTE-8-HORAS.md) precisa ter os recursos reconfirmados. O terminal comercial não executa o ensaio. A VPS experimental e o destino de backup exigem autorização e isolamento comprovado antes de qualquer implantação.
