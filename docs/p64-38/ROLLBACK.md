# Rollback

Em um diretório novo e isolado, execute `git bundle verify CP00.bundle`, clone o bundle, execute `git fsck --full --no-dangling` e crie um worktree no SHA da base. O bundle contém o histórico inicial do Git. Para um rollback de configuração do laboratório, preserve operações válidas, fotografe o manifesto atual e valide o artefato e o banco de retorno separadamente. O ensaio desta rodada validou o rollback do Git e a restauração de backup fictício.

[Procedimento operacional histórico](../p64-34/ROLLBACK.md)
