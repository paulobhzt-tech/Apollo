# Apollo PDV 3.0.1 • 11/12/2026 • Parecer B

Implantação suspensa. HEAD padrão b947302, ancestral da candidata congelada 96b41ee (1.112 commits de distância). As alterações posteriores a23ad25 e 1f716c0 pertencem à linha de combos, excluída. Ações oficiais 48829174833 e 48829174731 concluídas com sucesso em 96b41ee. O download direto dos ZIPs de QA retornou 403. O parecer externo final e a sessão local mais recente não foram encontrados no GitHub.

## Evidência aceita e limites

Conferidos 32 documentos com SHA256SUMS.txt. RETOMADA-DEFINITIVA-P64.38.3.md e RPO-POS-UPGRADE.md registram o aceite anterior em 61d7555 do ensaio contínuo, 32 restaurações, concorrência com 18 tickets únicos e dois caixas sem diferença. Timers de dez minutos defasados em cinco, máximo observado de 879,1 segundos. Os arquivos primários estão sob guarda local. Preservar também os aceites Epson informados pelo proprietário e vincular o executável instalado, autoinício e perfil antes de decidir sobre repetição.

Há 57 commits entre 61d7555 e 96b41ee. No laboratório isolado comparar o SHA efetivamente ensaiado e a imagem final. Revalidar recibos concorrentes e offline, autorização e epoch, lotes e unidades, relatórios paginados e horários de backup. Exigir dois caixas e três garçons, nenhuma duplicação, estoque reconciliado, diferença zero em cada caixa e backup durante carga. Se houver alteração no caminho de recuperação sob carga sem evidência de estabilidade equivalente, executar oito horas na imagem final. Manter o aceite das 32 restaurações anteriores.

## Execução Cloud

GET HTTPS em final.apollo-pdv.com retornou 403 e em apollo-pdv.com retornou 503. Sem conclusão sobre origem ou certificado do servidor. Conferir no executor privado o vhost, ACL, upstream, recursos, cadeia TLS, timer de renovação, PWA e hash do build. Não remover controles para liberar acesso. Verificar idade das cópias externas, timers e SHA-256 e restaurar a última captura em Mongo isolado.

Correção c424d5d. Antes, três falhas reproduzidas na API. Depois, 17 testes aprovados em backend/tests/test_backup_health.py com dados sintéticos e seis fronteiras da expressão de AppShell conferidas em Node. A alteração do cenário Playwright para 16 minutos ainda exige execução. As CIs da candidata não certificam a correção.

No Windows conferir agente e HTTPS por setor. Vincular evidências de Android e iPhone, Access, Lite, PIN, Smart Sync, mesa, comanda, balcão, cozinha e bar. Conferir dinheiro, PIX, crédito, débito, misto, divisão, transferência e estorno no mesmo laboratório. Usar somente dados fictícios e recuperar os comprovantes antes de repetir casos.

## Automação preparatória

Executar bash deploy/vps/test-p64383-release.sh para quatro simulações locais. O orquestrador p64383-release.sh depende de adaptador privado ainda não vinculado. Não executar em produção. O adaptador recebe etapa, SHA integral, diretório privado e modo. Deve falhar para etapa desconhecida, ambiente divergente, ausência de evidência ou autorização. Não registrar segredos. O modo lab exige isolamento comprovado e o modo publish requer autorização específica externa. Variáveis de ambiente sozinhas não comprovam autorização.

O adaptador deve validar artefato, digest OCI e configuração, salvar imagem anterior, Apache, configuração e manifesto, conferir backup externo e restauração antes da troca. Manter DNS inalterado. Publicar apenas a imagem verificada e conferir prontidão, HTTPS, PWA, autenticação e monitor. Em falha, preservar operações da janela e reativar imagem e configuração anteriores, sem retroceder banco. Códigos 71 a 73 exigem intervenção imediata se preservação, retorno ou verificação falharem. Validar primeiro no laboratório pelo proxy privado. Nenhuma etapa real de publicação foi executada.
