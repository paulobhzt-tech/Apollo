# Ensaio contínuo de oito horas

**Pendente.** O ambiente de trabalho tem três CPUs e atingiu 100% de ocupação de disco ao montar o laboratório. A execução longa depende de um host persistente com a capacidade descrita no [procedimento existente](../p64-32/TESTE-8-HORAS.md).

Use o [executor PowerShell versionado](../../tools/p6431-endurance.ps1) com a imagem e o SHA do artefato experimental. Valide primeiro o manifesto, o contexto Docker local, a capacidade e o modo smoke. Para o ensaio longo, use o executor sem `-Smoke` e preserve o diretório de evidências para verificar os 28.800 segundos contínuos, reinícios, recuperação e conciliação.


O [job de pacote Docker](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971147) concluiu um ciclo smoke, verificou o SHA da candidata e conferiu o manifesto das evidências. O ensaio contínuo permanece aberto.
