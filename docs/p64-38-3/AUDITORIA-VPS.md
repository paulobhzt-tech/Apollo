# Auditoria vps

O Codex Cloud Linux disponibilizou 3 CPUs, 9.968 MiB de RAM, zero swap, 7,5 GiB livres na medição inicial e Docker 29.9.2 com vfs e Compose 2.40.3. Git, Python, SSH, SFTP e rclone presentes. `age` ausente do PATH. O Cloud não apresenta identidade de saída ou secrets provisionados. Neste executor a conexão TCP à porta 22022 foi recusada e não há agente SSH configurado. A identidade do host e o inventário interno da VPS permanecem pendentes. Coletar pela sessão autorizada seguindo [roteiro anterior](../p64-38-2/RETOMADA.md).

O armazenamento do Cloud chegou a 100% durante a criação da réplica descartável. A tentativa foi encerrada e os arquivos originais e o bundle foram mantidos. A falha comprova insuficiência de capacidade para o ensaio neste executor.
