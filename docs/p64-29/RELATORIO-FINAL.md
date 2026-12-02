# Relatório P64.29

**BLOQUEADA — COM MOTIVOS ESPECÍFICOS, EVIDÊNCIAS E AÇÕES NECESSÁRIAS**

A branch experimental parte de `54cacb534bb9afa3179af756fd9d57a12d4c169c`. A principal remota foi conferida em `b94730282029248b7e1e6153f30381621dfebb51`. O checkpoint CP00 foi restaurado em checkout independente. Nenhuma implantação foi realizada.

A primeira validação integrada no SHA `6c656afe66894db4616feb9869be913f8643ad5f` registrou 513 testes de backend e 3 subtestes aprovados, compilação com manifesto e 8 testes de impressão térmica no desktop. A auditoria do balcão comparou o build da base e o build desse SHA em Chromium e verificou oito resoluções. O commit `f7bd387bb3fa771da91634b52a77d10314442913` adicionou os controles Epson e o perfil Compose experimental.

Consulte [implementações](IMPLEMENTACOES-REAIS.md), [evidências visuais](GALERIA-ANTES-DEPOIS.md) e [pendências](PENDENCIAS-REAIS.md). A recuperação da base, a restauração isolada automatizada e o ensaio curto são evidências com escopos distintos dos critérios de liberação.
