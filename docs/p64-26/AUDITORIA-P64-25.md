# Auditoria da P64.25

A comparação de `adfa9b2e2b9bfdba78015087693db0901b9b9de9` com `d88fc1ecccd81cd2b6c5536b48eebe9f7f3ca6d3` encontrou dois arquivos de execução alterados. Backend, frontend e desktop eram idênticos.

| Arquivo | Alteração verificada |
| --- | --- |
| `.github/workflows/p63-browser.yml` | Habilitou o cenário em Chromium para a branch P64.25 e acrescentou interrupção HTTPS à execução do cofre. Preservou o comando do cofre e sua configuração. |
| `tools/p45-two-cashiers.py` | Corrigiu os valores esperados para usar valores líquidos. Acrescentou a conferência por método para os dois estornos de turnos encerrados. |

Os diffs preservam timeouts, seletores, esperas, concorrência, volume de carga, tratamento de falhas e limites de latência. O roteiro original de pagamentos e estornos permanece, com expectativas monetárias corrigidas e verificação adicional por método.

Na falha original, cada venda de R$ 10,00 recebeu R$ 8,00 em dinheiro e R$ 4,00 em PIX, com R$ 2,00 de troco. Em duas reversões, a gaveta perdeu R$ 12,00 e o PIX foi revertido em R$ 8,00. O saldo esperado era R$ 88,00 a partir de R$ 100,00. A expectativa de R$ 84,00 usava o dinheiro entregue antes do troco. No estorno integral no próprio turno, a expectativa correta é o retorno a R$ 100,00, com saldo líquido zero nos métodos. A repetição passou com diferença de R$ 0,00, p95 financeiro de 557 ms e o mesmo código executável. [Falha original](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295797) · [Repetição](https://github.com/paulobhzt-tech/Apollo/actions/runs/46920288427)

O WebKit da primeira matriz foi cancelado. A matriz posterior passou em WebKit, Chromium, Firefox e Android emulado. O passo Chromium de interrupção HTTPS e cofre offline passou nessa execução. [Primeira matriz](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295867) · [Matriz e cofre](https://github.com/paulobhzt-tech/Apollo/actions/runs/46920809762) · [Bateria principal](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295798)
