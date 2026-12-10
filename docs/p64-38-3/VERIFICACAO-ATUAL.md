# Verificação da retomada P64.38.3

- Base solicitada `1efbce4cef2a82abf87ada3776fc999a9b52328a`, ancestral do ponto remoto retomado `fde1fcf01f29674157b7b52ac3b7c3d2ad793b6a`. Principal verificada em `b94730282029248b7e1e6153f30381621dfebb51`.
- `git fsck --full` passou. Checkpoint local `checkpoint/p64-38-3` e bundle de histórico completo `/workspace/work/Apollo-recuperacao.bundle` criado e verificado. SHA-256 `f34478cfcdb2970a77851552bba9ed0b07d0e23d205fff070b1e413c44815709`. Inventário local `/workspace/work/inventario-git.txt` com 1.745 caminhos versionados no ponto de partida.
- ZIP Docker oficial com 402.917.461 bytes, SHA-256 `43e8a250b482e396b1572a3572aeb8b4521d011fd8e5ccdfb0d4a2f6a311e991`, 27 entradas e três manifestos internos conferidos. ID da imagem declarado no pacote `sha256:8e46ebb3f7d7904e26af0d0543b2b0a9723aeecaa049311d70a8718015f99c0b`. O ID local da imagem e o digest do registro são identificadores distintos. A imagem de rollback referencia `d058093b9ae819c3acb1f09b103d64d96d6614a5`. [Docker, rollback e Web/PWA](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16324629638)
- Pacote Web/PWA oficial verificado com o verificador do repositório, 103 arquivos correspondentes ao SHA técnico. Build local do frontend também passou no ponto retomado.
- Print Agent nativo com ZIP e manifesto verificados. SHA-256 do instalador nativo `69258188957c9f87da21484aaeb6db84e8b35c33a15175e636ce58dc2e563e7f`, identificado como `NotSigned`. [Artefato nativo](https://github.com/paulobhzt-tech/Apollo/actions/runs/48387470377/artifacts/16325968992)
- Instalador desktop Windows histórico disponível como artefato de teste de `c68b3ab8349b881cf2879203ed2064641d763537`. O SHA difere da candidata, inclusive nos fontes de impressão. [Instalador histórico](https://github.com/paulobhzt-tech/Apollo/actions/runs/47971872228/artifacts/16128122460)

Os digests dos manifestos OCI foram recalculados a partir dos blobs nos arquivos Docker:

| Imagem | Digest de manifesto OCI no arquivo |
|---|---|
| Candidata | `sha256:eb75d46df98f9a0aece8926ad6b8a0c5f57032e6bc435fadbce3e5eb19490b0b` |
| Rollback | `sha256:f3b5d98e075daa99d8d9ec984d99117380490e8afe8b359bd0025e98dba2b913` |

O bundle também foi clonado em um repositório bare independente. O `git fsck --full` da recuperação passou e o objeto do commit retomado foi confirmado. O manifesto OCI identifica a imagem no arquivo, sem publicação em registro nesta etapa.

O ZIP oficial de smoke do executor `16323802772` foi verificado byte a byte com SHA-256 `645c0ce6e8f22ea31ce485dcb44b778b7096b28d555f6e83c08d385e297beef8`. Seu manifesto interno passou. Relatórios de dois caixas e restauração registraram diferença de R$ 0,00 nos cenários medidos. [Smoke do executor](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16323802772)

Todos os 22 blobs SHA-256 de cada arquivo de imagem passaram em conferência independente. O [CI de segurança e compilação](https://github.com/paulobhzt-tech/Apollo/actions/runs/48456010490) e a [bateria de testes](https://github.com/paulobhzt-tech/Apollo/actions/runs/48456010558) passaram para o primeiro commit documental desta retomada, `4870bbd60410147dcd9c0c5489837f604aae31dd`.

O instalador desktop experimental foi gerado para `4870bbd60410147dcd9c0c5489837f604aae31dd`, com sucesso na instalação e abertura em Windows Server 2025 e na máquina limpa Windows Server 2022. O ZIP de 88.666.898 bytes passou com SHA-256 `5eca1237c09dc21b7042e035682bf381c3a20cb52ae66a2fb68491029d89a798`. O executável passou com SHA-256 `db6c86b04b5b275fff8b4ec2d158bf99194ca002e212356f542af5a1fedbd6c0` e Authenticode `NotSigned`. O commit difere do SHA técnico apenas na documentação. O pacote usa o canal de teste. [Workflow Windows](https://github.com/paulobhzt-tech/Apollo/actions/runs/48456038979) · [ZIP Windows de teste](https://github.com/paulobhzt-tech/Apollo/actions/runs/48456038979/artifacts/16359547137)
