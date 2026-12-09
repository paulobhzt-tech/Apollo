# Homologacao epson

O executável oficial coincide com SHA-256 `69258188957c9f87da21484aaeb6db84e8b35c33a15175e636ce58dc2e563e7f`. O manifesto registra `NotSigned`, SHA `e0687a6b574d3a69c476ec1b51b5902abc8aab9c` e versão `3.0.1-print-native-p64.38.1-e0687a6b574d`. O CI Windows registrou reinstalação, atualização, autoinício e preservação de DPAPI e pendências. A política e a verificação Authenticode local, o pareamento e os testes físicos HF1–HF10 aguardam o Windows 11 da Espeteria e a Epson TM-T20X. [Roteiro presencial](../p64-38-2/RETOMADA.md)

O executável inspecionado tem tabela PE de certificado vazia, coerente com o manifesto. O ZIP separado de evidências da candidata `61d7555…` é íntegro e registra reinstalação com êxito no CI, mas seu manifesto cita outro hash de executável. O aceite do binário verificado requer ensaio presencial.
