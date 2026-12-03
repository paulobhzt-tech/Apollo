# Apollo PDV 3.0.1 P64.27

**BLOQUEADA — homologação operacional incompleta.**

A branch experimental parte de `647a546bfdc0dd752e15c3eba69aee39c55d1df0` (P64.33), descendente de todas as entregas P64.26 a P64.32 verificadas. As alterações protegem a confirmação do subtotal do balcão, unificam o arredondamento na comanda e corrigem a interceptação de cliques no login. A validação local usou exclusivamente dados fictícios.

- [Resultado dos testes e SHA do build executado](TESTES-COMPLETOS.md)
- [Pendências e condições de aceite](PENDENCIAS.md)
- [Checklist de liberação](CHECKLIST-LIBERACAO.md)
- [Histórico da branch experimental](https://github.com/paulobhzt-tech/Apollo/commits/feat/p64-27-finalizacao-operacional-definitiva/)
- [Execuções de CI da branch](https://github.com/paulobhzt-tech/Apollo/actions?query=branch%3Afeat%2Fp64-27-finalizacao-operacional-definitiva)


O [pacote Web, PWA e Docker da revisão funcional](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971147/artifacts/15693309765) inclui manifesto, checksums, imagem de rollback e bundle. O [Print Agent Windows](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971154/artifacts/15692534504) foi gerado no mesmo SHA. A [restauração externa fictícia](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971075) foi executada na CI em ambiente próprio.

O [instalador Windows no canal de teste](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971210/artifacts/15693299787) foi gerado para o SHA final do código, `1c64b1df9d857599df8e0d62f0762284b6a096b8`. Nesta revisão, a instalação limpa passou em Windows Server 2022, e a instalação e a abertura passaram em Windows Server 2025. O instalador foi identificado como `NotSigned`. O aceite físico em Windows desktop e a assinatura de distribuição continuam pendentes.

A [matriz CI final](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971482) passou nos seis perfis de navegador, incluindo a comparação de desempenho. A [galeria](PREVIAS-VISUAIS.md) reúne 29 capturas reais de laboratório, com o SHA atribuído a cada rodada.
