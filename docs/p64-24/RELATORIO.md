# Apollo PDV P64.24 | Apollo Auto Fit

**Candidata experimental. Homologação operacional pendente.**

A candidata é o commit `2de89e80dede8ba5351dea9cdce1884c4f0f737a` da branch `feat/p64-24-apollo-auto-fit`. O comparativo usa a P64.23 no commit `f21de69a82aab4f16e5c3a575c4983dc134f7945`. Os ensaios usaram dados fictícios. A principal permaneceu em `b94730282029248b7e1e6153f30381621dfebb51`. A tag `p64-24-checkpoint-00` registra a base. O bundle local foi restaurado em clone independente e verificado com `git fsck --full`. SHA-256 do bundle `ed47a54affdf2fa24d0b3155af1481b0726668cbfc418c3d12642d65919d0cca`.

## Implementação

- O Auto Fit vem ativo no provedor central, inclusive no acesso com PIN. Mantém o tamanho normal de texto, ajusta a densidade e recolhe atalhos pela largura que ocupam. A área de trabalho desktop pode rolar internamente. Em telas estreitas ou com toque, a página pode rolar verticalmente.
- Visualização permite alternar entre ajuste automático e zoom de 50% a 175%, restaurar os padrões, escolher densidade compacta ou confortável, configurar o recolhimento de atalhos e entrar ou sair de tela cheia. No navegador e PWA, as preferências são gravadas por perfil e origem. No aplicativo Windows, o armazenamento local do terminal também é compartilhado entre origens.
- O aplicativo Windows fornece escala e área útil do monitor, zoom, rotação, maximização e tela cheia. No navegador, o mecanismo usa as dimensões úteis, mudanças de viewport, orientação, modo de exibição e a relação efetiva de pixels, que pode combinar zoom e escala do sistema.

## Evidências

- Chromium local passou nas 208 combinações de oito resoluções e 26 níveis de zoom manual no Painel. O ensaio verificou rolagem global, área de trabalho utilizável, restauração do ajuste, alternância de tema, persistência e tela cheia. Oito outras rotas autenticadas e a entrada com PIN foram verificadas a 800×600. [Teste de regressão](../../tests/e2e/p6424-auto-fit.spec.ts)
- A galeria contém 182 capturas reais comparativas. Inclui 31 rotas, a tela de PIN, nove abas de Configurações e nove capturas extras de cenários em larguras diferentes. A regressão acrescentou três imagens do candidato. [Galeria](PREVIAS.md)
- Passaram 72 testes unitários de frontend e a verificação de integridade dos 37 arquivos do build Web. A bateria, a compilação de segurança, o agente de impressão e o backup SFTP fictício passaram no CI. [Bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867376) · [Compilação](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867166) · [Agente de impressão](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867170) · [Backup](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867097)
- O CI compilou o pacote, testou rollback e restauração com banco fictício e restaurou os bundles Git. [Pacote Docker e Web/PWA](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867058/artifacts/15555372459) · [Procedimento VPS](VPS.md)
- O instalador de teste passou nos ensaios de abertura em Windows Server 2025 e instalação limpa em Windows Server 2022. O executável de teste está sem assinatura Authenticode. [Instalador](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867211/artifacts/15554462848) · [Execução Windows](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867211)
- Na matriz da candidata, Firefox, WebKit e Android emulado passaram. A regressão do Auto Fit, pagamentos, conversão de estoque, Smart Sync e MFA passaram no Chromium. O único cenário que falhou nessa execução ainda esperava que o zoom fosse gravado por operador. O teste atualizado passou localmente ao alternar perfis e verificar a preferência do terminal. [Matriz da candidata](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867167) · [Reexecução com teste atualizado](https://github.com/paulobhzt-tech/Apollo/actions/runs/46777934033) · [Checksums das evidências](evidencias/SHA256SUMS)

## Homologação pendente

- Ainda falta verificar todos os fluxos e submenus com as 76 referências Consumer. A galeria automatizada cobre as rotas enumeradas no roteiro de auditoria. [Matriz das referências](../p64-23/MATRIZ-76-REFERENCIAS.md)
- A validação física inclui Windows a 100%, 125%, 150% e 175%, redimensionamento contínuo, troca de monitor, maximização e restauração, PWA instalado, Android, iPhone e impressão Epson. [Roteiro presencial](../p64-22/HOMOLOGACAO-FISICA.md)
- Permanecem em aberto baixa por pessoa, valor livre e percentual, seus estornos parciais, integração correspondente com Smart Sync, homologação ampliada de estoque e backup no destino externo autorizado. [Estado herdado da P64.23](../p64-23/RELATORIO.md)
- O ensaio de oito horas da P64.24 permanece pendente. A amostra anexada é do ensaio de uma versão anterior em laboratório isolado. [Amostra P64.21](evidencias/ensaio-p6421.json)

## Registro da validação física

| Ensaio | Evidência a registrar |
| --- | --- |
| Aplicativo Windows a 100%, 125%, 150% e 175% | Escala configurada, resolução e modo do aplicativo. Abrir Visualização, restaurar o Auto Fit, trocar de operador e conferir PIN, atalhos, catálogo e pagamento. |
| Mudanças de janela e monitor | Redimensionar continuamente, maximizar, restaurar, ativar e sair de tela cheia e mover a janela entre monitores de escalas diferentes. Registrar se os atalhos continuam acessíveis e se as áreas do pedido e pagamento continuam utilizáveis. |
| Navegador e PWA instalados | Usar zoom nativo e zoom manual do Apollo. Registrar as opções preservadas após fechar e reabrir. Conferir temas claro e escuro. |
| Android e iPhone físicos | Alternar orientação e testar teclado virtual, PIN, catálogo, fechamento de comanda e retorno à tela anterior. Conferir acesso por toque e rolagem vertical de conteúdo. |
| Impressão Epson | Usar pedido fictício e registrar modelo, conexão, impressão do comprovante e recuperação após reconexão. |
