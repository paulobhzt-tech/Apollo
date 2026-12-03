# Testes locais e artefatos

A revisão funcional `49af9b0a676ee9db90f6f0f03bbb64b82f4d4a98` foi compilada e executada em Linux, com Node 24, Python 3.12, MongoDB 7 replicado, HTTPS em loopback e banco fictício. O manifesto Web foi verificado em todos os 103 arquivos.

| Bateria | Aprovados | Reprovados | Ignorados |
| --- | ---: | ---: | ---: |
| Backend e integração, incluindo suíte HTTP e restauração descartável | 527 | 0 | 0 |
| Frontend, Vitest | 72 | 0 | 0 |
| Chromium, Playwright | 6 | 0 | 0 |

O Playwright cobriu perda da resposta após commit, cadastro e revogação de terminal, 182 pares de resolução e zoom, captura de doze módulos, quitação independente com estorno e modo maximizado do balcão. A primeira tentativa de casos administrativos usou a configuração incompleta do helper de MFA. O reteste com o helper de laboratório corretamente habilitado passou os cinco casos repetidos. O caso de perda da resposta passou na primeira execução.

[Manifesto Web verificado](evidencias/build-integrity.json) · [Capturas](PREVIAS-VISUAIS.md)

O caso transacional do balcão confirma que uma prévia desatualizada não grava venda ou movimento, a confirmação válida movimenta estoque uma vez, e o reenvio depois de outra alteração de preço retorna o pedido original. O teste de valores fracionários cobre arredondamento de meio centavo e exclusão de itens cancelados.

A revisão dos arquivos de CI passou no Actionlint. A CI organiza os jobs de navegador, Docker, instalador Windows em canal de teste, Print Agent e restauração fictícia. Resultados remotos devem ser conferidos pelo SHA da execução.

[Execuções de GitHub Actions](https://github.com/paulobhzt-tech/Apollo/actions?query=branch%3Afeat%2Fp64-27-finalizacao-operacional-definitiva)
