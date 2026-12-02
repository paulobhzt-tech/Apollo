# Checkpoint e rollback

A tag local `p64-25-checkpoint-base` aponta para `1f0e6a95ef75d8f83d08f8b832d6fbcb133f799c`. A ancestralidade do build P64.24 e da principal foi verificada. O Git Bundle foi restaurado em clone independente e passou no `git fsck --full`.

SHA-256 do bundle: `ac980701f9890d8f8e852c2bb29fb8c6a158c9b46d5cb5a6e65df52bb188d8ea`. O arquivo está no workspace privado. Ferramentas do executor local: Node v24.22.3, Python 3.12.14 e MongoDB 7.0.37. Os workflows usam Node 22, Python 3.11 e MongoDB 7, com as dependências registradas no repositório.

Para recuperar o código num laboratório novo, clonar o bundle e fazer checkout da tag. A volta da aplicação para o build anterior é exercitada em banco fictício pelo empacotamento Docker. Confirmar manifesto, prontidão e conciliação no banco descartável. [Execução Docker](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295686)

O bundle incremental da candidata foi aplicado ao clone independente restaurado a partir do checkpoint. SHA-256: `0c57d7bb4785366d4509c129f744c13b3c57eb170ff144bc84196fed0c25a68b`.
