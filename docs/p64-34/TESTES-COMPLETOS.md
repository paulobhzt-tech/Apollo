# Testes completos

- Compilação Web/PWA local e manifesto de 103 arquivos para `eaf1e12886a63bf2cc8e86b35f70bf27026ac831`. [Manifesto](MANIFESTO-BUILD.json)
- Vitest local e em CI com 74 testes aprovados. [Log local](evidencias/frontend-vitest.txt)
- CI de qualidade com 23 testes desktop. Os grupos de backend desta CI registraram 282 aprovações, 4 saltos e 3 subtestes, 23 aprovações de pagamentos e 18 de restauração descartável. A bateria integral em réplica MongoDB roda na matriz Chromium. [CI de qualidade](https://github.com/paulobhzt-tech/Apollo/actions/runs/47151237433)
- A primeira tentativa de build reaproveitou dependências incompletas da sessão anterior. A reinstalação limpa no checkout independente compilou e passou no Vitest.
- A primeira execução local de navegadores sofreu esgotamento de disco na réplica anterior. A repetição usa uma réplica exclusiva P64.34 com dados fictícios. [Resultado local](evidencias/browser-resumo.txt) · [Matriz e carga em CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/47151237659)
- Empacotamento Docker, rollback, teste Windows Server, Print Agent e backup externo fictício passaram nos respectivos workflows. Os links estão no [relatório final](RELATORIO-FINAL.md).
- Na repetição em réplica nova, passaram auditoria nos dois temas, geometria de 182 pares por fluxo, Garçom Mobile e quitação autônoma. O teste de cinco larguras falhou inicialmente porque a fixture de venda fracionada compartilhou o prefixo de busca do produto de atendimento. Ao usar nome exclusivo, o mesmo teste passou. [Resumo](evidencias/browser-resumo.txt)
- Restauração local com correspondência de conteúdo em 99 documentos e validação estrutural de 38 coleções. [Resultado](evidencias/mongo-restauracao.json)
- Carga local de 10 a 100 sessões aprovada, incluindo 50 requisições financeiras concorrentes em banco separado. [Resultados](TESTES-CARGA.md)
- Cenário integrado com seis operadores e reinício do backend aprovado. A réplica MongoDB foi reiniciada depois do ensaio. Pedidos, recibos, tickets e estoque permaneceram iguais. [Resultados](SMART-SYNC.md)
- Matriz final em CI aprovada nos seis perfis: Chromium, Chrome, Edge, Firefox, WebKit e Android emulado. A bateria integral do backend somou 527 testes e 3 subtestes aprovados. O Chromium também aprovou recuperação após interrupção HTTPS, carga e comparação com a interface anterior. [Execução final](https://github.com/paulobhzt-tech/Apollo/actions/runs/47151237659)
