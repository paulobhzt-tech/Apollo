# Retomada operacional P64.38.2

**Parecer C.** O pacote foi baixado e verificado byte a byte. A transferência para a HostGator, o ensaio externo e a homologação física aguardam acesso aos respectivos ambientes. A aplicação testada pelo CI permanece no SHA `61d755520fcd09e9ce177616f92e848ccd0dc0fd`. A retomada usa a branch `feat/p64-38-2-recuperacao-definitiva-liberacao-operacional` e preserva o [parecer anterior e o registro da P64.38.1](PARECER.md).

## Espaço e continuidade

O executor disponível em 9 de dezembro de 2026 é Linux Cloud. O filesystem de 7,9 GiB tinha 2,2 GiB livres antes do ZIP e 1,8 GiB após o download. Docker usa `vfs` e não reporta imagens, contêineres, volumes ou cache ativo. A rodada anterior já registrou falta de espaço ao criar contêineres MongoDB. O ambiente não demonstrou capacidade para a réplica e uma restauração simultâneas, nem disponibilidade por oito horas. O executor Windows já versionado exige 20 GiB livres nos volumes de dados e evidências, quatro CPUs e 6 GiB de RAM para o ensaio operacional. Esses valores são a referência de capacidade do executor existente. Os resultados, o bundle original e o checkout foram preservados. Nenhum recurso Docker foi removido nesta retomada.

No Windows da Espeteria, execute a coleta abaixo no PowerShell. Confira o volume que hospeda o disco virtual do Docker e o volume de evidências. Se o Docker Desktop usar um local de disco personalizado, consulte-o em **Settings → Resources → Advanced** antes de medir. Na distribuição WSL que executa o ensaio, rode `df -hP` e `df -iP` para o filesystem Docker, a pasta de evidências e `/tmp`. Compare os números durante uma captura com uma restauração simultânea e deixe espaço para os logs e arquivos de toda a janela.

```powershell
Get-Volume |
  Select-Object DriveLetter, FileSystemLabel, HealthStatus,
    @{Name='LivreGiB'; Expression={[math]::Round($_.SizeRemaining / 1GB, 2)}},
    @{Name='TotalGiB'; Expression={[math]::Round($_.Size / 1GB, 2)}}
wsl --status
wsl --list --verbose
if (Test-Path "$env:LOCALAPPDATA\Docker\wsl") {
  Get-ChildItem "$env:LOCALAPPDATA\Docker\wsl" -Recurse -File -Filter '*.vhdx' |
    Select-Object Name, @{Name='TamanhoGiB'; Expression={[math]::Round($_.Length / 1GB, 2)}}
}
docker context show
docker info --format 'driver={{.Driver}} root={{.DockerRootDir}}'
docker system df -v
docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
```

Para qualquer item candidato a descarte, confirme o ID e o vínculo com o projeto de laboratório e verifique se algum contêiner, manifesto ou roteiro de rollback o referencia. Use [o ensaio existente](../../deploy/vps/test-cloud-backup.sh) com uma réplica e destinos de evidência exclusivos. Teste uma captura e restauração no executor de destino e confirme que a máquina permanecerá ativa durante toda a janela.

## Backups externos

A contagem oficial segue **0 de 32**. O executor atual não tem configuração rclone ou identidade de recuperação disponíveis. Após configurar o acesso, prefira o remoto rclone já autorizado com um prefixo privado dedicado ao laboratório, um identificador único por execução e retenção no próprio destino. A chave pública pode ser usada pelo produtor de backups. A identidade privada deve permanecer sob custódia do responsável pela recuperação, disponível no executor autorizado durante a validação e fora do destino que recebe os arquivos.

Siga os [parâmetros e o comando de execução](PARECER.md#retomada-e-evidências-exigidas). Com a base fictícia pronta, confirme origem e disponibilidade do remoto e inicie `--periodic` em sessão persistente. Preserve o JSONL do agendamento, os logs e o JSON de cada restauração. Ao encerrar, confirme os 32 pares de arquivo e manifesto no remoto, a releitura e o SHA-256 de cada arquivo, as 32 restaurações em banco descartável com comparação integral, diferença de R$ 0,00 em cada janela e pelo menos 28.800 segundos monotônicos. Calcule o manifesto SHA-256 dos resultados e associe-o ao SHA da candidata.

## Pacote e HostGator

Baixei o [ZIP oficial do CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16324629638) pelo conector após a CLI receber HTTP 403 no armazenamento de artefatos. O arquivo de 402.917.461 bytes corresponde ao SHA-256 esperado `43e8a250b482e396b1572a3572aeb8b4521d011fd8e5ccdfb0d4a2f6a311e991`. O ZIP passou na verificação de integridade das 27 entradas e nos três manifestos internos. A imagem candidata e o manifesto Web/PWA apontam para o SHA técnico. O manifesto da imagem restaurada aponta para `d058093b9ae819c3acb1f09b103d64d96d6614a5`. [Manifesto da verificação](VERIFICACAO-ZIP.json)

Use SSH/SFTP com autenticação por chave. Confirme a identidade do servidor com a impressão digital fornecida pelo painel ou administrador. Reserve `~/apollo-homologacao/p64.38.2` na conta autorizada, verifique espaço e permissões, transfira o ZIP e compare o SHA-256 com o manifesto no próprio host. Preserve o arquivo verificado e o pacote de rollback nesse diretório isolado. Nenhuma transferência foi feita nesta retomada.

A raiz e a prontidão do laboratório devolveram HTTP 200. As mesmas rotas no domínio definitivo e em `www` devolveram HTTP 503. A mensagem do proxy identificou timeout na conexão antes dos cabeçalhos da origem. O DNS público aponta o laboratório e o domínio definitivo para IPs distintos e `www` para o domínio definitivo. O resolvedor retornou um MX para o próprio domínio e nenhum TXT de SPF na raiz, DMARC ou DKIM no seletor consultado `default`. A consulta não estabelece quais seletores DKIM o provedor usa.

Em sessão autorizada na VPS, capture `df -hP`, `free -h`, `swapon --show`, `docker system df`, `apachectl -S`, a configuração efetiva de escuta nas portas 80 e 443, o estado de Apache, SSH e Fail2ban e as regras do firewall. Compare o IP correto para cada domínio com o painel HostGator. Verifique o certificado da origem com SNI e confronte o horário dos 503 com o log de acesso e o log de erro do virtual host. Faça cópia controlada da zona de e-mail para conferência com o provedor. Esse diagnóstico é somente leitura.

## Sessão presencial

O proprietário autorizou disponibilizar o [instalador nativo experimental no CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/48387470377/artifacts/16325968992). O job Windows passou. Baixei e conferi o ZIP, o manifesto e os três hashes internos. O SHA-256 do executável é `69258188957c9f87da21484aaeb6db84e8b35c33a15175e636ce58dc2e563e7f`. O manifesto informa assinatura `NotSigned` e commit `e0687a6b574d3a69c476ec1b51b5902abc8aab9c`. Os fontes do agente e o workflow de impressão coincidem com o SHA técnico. A execução no Windows da Espeteria depende da política da máquina e da sessão presencial. [Manifesto da verificação](VERIFICACAO-ZIP.json)

Use a origem de homologação verificada para a candidata, um usuário de teste, dados fictícios e credenciais descartáveis. A resposta 200 do laboratório confirma disponibilidade pública. Confirme também o SHA do build e a origem do banco antes de iniciar os fluxos.

1. Confira o SHA-256 do instalador e dos componentes contra `SHA256SUMS.txt`, o commit de `manifesto.json` e o estado da assinatura em `Get-AuthenticodeSignature`. Siga a política de assinatura e instalação do Windows. Use o perfil descartável durante o aceite. [Manual do Print Agent](../p64-35/PRINT-AGENT-NATIVO.md)
2. No Windows 11, instale a fila Epson TM-T20X Receipt e confirme bobina de 80 mm. Execute `ApolloPrintManager.exe printers` e `ApolloPrintManager.exe probe https://lab.apollo-pdv.com`. Na origem de homologação confirmada, faça o pareamento autenticado conforme o manual, digitando a credencial só no prompt protegido. Use perfis e filas de teste corretos para cozinha e bar e confira o status de cada um.
3. Lance um pedido fictício com itens para ambos os setores. Confira um ticket por setor no KDS, as duas vias físicas esperadas com cortes independentes e a leitura de acentos e cedilha. Registre id de pedido, setor, número de folhas, cortes e estado do spooler. Teste desligamento, falta de papel, perda de rede, reinício e revogação. Para resultado indeterminado, confira spooler e papel antes de tentar de novo. Exija preservação das pendências e ausência de duplicidade. [Matriz Epson](../p64-35/MATRIZ-EPSON-CONSOLIDADA.md)
4. No Android e iPhone, instale pelo navegador e valide inicialização e responsividade. Pelo Garçom Mobile, abra mesa fictícia, lance itens e desconecte durante um envio. Após reconectar, valide a fila Smart Sync, a confirmação do pedido e os tickets de cozinha e bar. Reenvie a mesma operação e confirme uma única cobrança e um único conjunto de tickets.
5. No Apollo Access, entre com perfis de teste e confirme permissões e isolamento de contas. No Apollo Lite, confira os fluxos de configuração e venda fictícia da edição. Feche o caixa de teste com pagamentos mistos e compare pedido, comprovante, estoque, caixa e relatório com diferença de R$ 0,00. Revogue as credenciais descartáveis após registrar o aceite.

## Consumer, implantação e rollback

Foram buscados `telas.zip` e candidatos no workspace, no histórico Git e nos nomes dos artefatos do CI. O ZIP original privado ainda não foi recebido. Os 76 IDs, nomes e hashes do manifesto conferem com a matriz. Ao receber o ZIP, confirme o SHA-256 `dc9fa84d76113e7f8ff977e32c267cb072fdf818c2d506b638cef5cafd43b999`, execute `python3 tools/p6430-verify-references.py /caminho/telas.zip` e faça o cotejo das 76 referências com os respectivos estados da candidata. [Matriz visual](../p64-38/MATRIZ-76-REFERENCIAS.md)

Conclua o aceite do backup externo, da VPS, dos fluxos presenciais e da matriz antes de propor implantação. Após aprovação integral e autorização explícita, valide a candidata no laboratório e fixe o digest da imagem e a configuração. Preserve o ZIP, a imagem anterior, o bundle Git e os manifestos. Em rollback, suspenda apenas o agendamento experimental, preserve capturas e logs e retorne à imagem e configuração do checkpoint. Se houver suspeita sobre o banco, valide primeiro a restauração isolada e reconcilie as operações pendentes. Para o agente, desligue o autoinício e pare o perfil antes de voltar à versão anterior, preservando pendências e filas. [Plano anterior](PARECER.md#rollback)
