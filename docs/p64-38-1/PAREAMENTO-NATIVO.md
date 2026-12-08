# Pareamento nativo pela origem HTTPS do laboratório

O endpoint publicado é `GET /api/print-agents/terminal/status` com `Authorization: Bearer`. Na consulta HTTPS externa, o método GET com credencial fictícia retornou 401 e POST retornou 405. O código da rota, a regra de credencial e o worker antigo coincidem entre os SHAs dc04dd4, 52ef242 e c68b3ab. O status 200 de `/api/health/ready` verifica saúde geral.

O gerenciador nativo valida a credencial e a fila no servidor antes de gravar o DPAPI. O pareamento PowerShell oficial grava o perfil local primeiro e verifica o servidor no painel de diagnóstico ou no uso do agente. Sucesso na gravação local PowerShell não é evidência de um vínculo autenticado.

A mensagem genérica antiga reunia falha de transporte sem HTTP, 408, 429, 5xx e respostas inesperadas. O novo gerenciador mantém status, tipo de erro WebException, código de socket quando presente e horário UTC da falha. Os diagnósticos usam mensagens fixas e omitem corpo remoto, cabeçalhos e credenciais. O pacote declara o alvo .NET Framework 4.8 e as configurações de criptografia forte e TLS padrão do sistema para os dois executáveis nativos. A validação do certificado e o bloqueio de redirecionamentos continuam ativos.

A suíte Windows verifica o contrato de pareamento com resposta autorizada fictícia, filas divergentes, JSON inválido e os status 302, 401, 403, 404, 422 e 5xx. Na branch experimental, o gerenciador instalado também executa `probe` no HTTPS do laboratório sem credencial, com HTTP 401 esperado. O 401 prova acesso à rota e negociação HTTPS pelo executável. O gate de homologação do endereço real exige ainda um GET autorizado com credencial descartável e fila correspondente. Não usar os perfis antigos de localhost nessa verificação.

Parecer C até haver evidência autorizada no laboratório e identificação do erro da tentativa anterior. O backup independente de p6436-mongo permanece na revisão anterior, em `deploy/vps/p6436-backup`.
