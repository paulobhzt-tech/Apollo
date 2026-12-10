# VPS HostGator

A conexão TCP à porta 22022 foi recusada a partir do Cloud tanto no endereço HostGator documentado, `143.95.184.142`, quanto no endereço DNS atual do domínio definitivo, `162.240.81.81`. O executor também está sem identidade SSH autorizada e fingerprint confiável da VPS. O inventário interno e a transferência ficaram pendentes. Espaço local observado de 7,1 GiB livres e três CPUs, com histórico de esgotamento de armazenamento durante inicialização da réplica no Docker vfs.

Em um executor autorizado e com verificação estrita da chave do servidor, obtenha inventário somente leitura e capacidade sob carga. A seguir, se a capacidade for suficiente, transfira o ZIP para `~/apollo-homologacao/p64.38.3` e compare tamanho e SHA-256 no servidor, preservando rollback, configuração e serviços ativos. [Comandos e verificações](../p64-38-2/RETOMADA.md) · [Transferência anterior](TRANSFERENCIA-PACOTE.md)
