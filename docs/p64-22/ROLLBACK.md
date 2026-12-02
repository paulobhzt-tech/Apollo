# Checkpoint e restauração

| Registro | Identificação |
| --- | --- |
| Base experimental P64.21 | `6e6f535ee2d4ac1f4d4f2c8bdf63c876a2fb0e85` |
| Candidata anterior | `4fcb9ad8fc79f753ab0948abf1a97fb3ff235314` |
| Documentação P64.20.2 | `97bfca996e7cc579cc6f60e8c8ac7fe3f2c8ae9b` |
| Principal | `b94730282029248b7e1e6153f30381621dfebb51` |
| Tag local do checkpoint | `p64-22-reconstrucao-checkpoint-00` |
| SHA-256 do bundle | `24ee236183d0256c5139a6309fc1adc02742042bb17b926b1900660d48dde5cc` |

As revisões de documentação e da candidata anterior são ancestrais da base. O bundle conserva o histórico completo alcançável pela base, a tag e o ponteiro experimental inicial. Sua restauração foi executada em diretório independente, com verificação do SHA e dos objetos.

```sh
git clone --branch feat/p64-22-reconstrucao-visual-definitiva Apollo-p64-22-checkpoint.bundle Apollo-restaurado
git -C Apollo-restaurado fsck --full
git -C Apollo-restaurado rev-parse HEAD
git -C Apollo-restaurado rev-parse p64-22-reconstrucao-checkpoint-00
```

O retorno esperado para os dois últimos comandos é `6e6f535ee2d4ac1f4d4f2c8bdf63c876a2fb0e85`. A tag está publicada dentro do bundle. [Git Bundle](evidencias/Apollo-p64-22-checkpoint.bundle)

O ensaio MongoDB verificou um dump descartável por SHA-256, restaurou 44 documentos e 37 coleções em namespace novo e conferiu registros sentinela de produto e mesa. A réplica local foi compartilhada entre os namespaces. O segundo contêiner ficou indisponível por limite de disco. [Log do ensaio](evidencias/restauracao-mongo.log)

O CI aprovou a transferência e restauração em um SFTP fictício e o rollback do pacote de laboratório. O timer de 15 minutos permanece no repositório. A rotina de envio e a restauração no destino externo dependem de um laboratório autorizado com destino e credenciais próprios. [Timer](../../deploy/vps/apollo-cloud-backup.timer) · [SFTP fictício](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903541686) · [Pacote isolado](https://github.com/paulobhzt-tech/Apollo/actions/runs/46903541243)
