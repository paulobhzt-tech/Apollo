# Apollo PDV 3.0.1 • Parecer P64.38.5 • 12/12/2026

**C — operação comercial bloqueada.** A consulta de origem confirmou erro de identidade TLS para os dois nomes comerciais. A recuperação do arquivo definitivo e o estado atual da VPS ainda carecem de prova. Nenhuma migração real, ativação, troca de DNS, impressão física, alteração na principal ou exclusão de evidência ocorreu nesta etapa.

## Linhagem e cobertura

Branch experimental/p64-38-5 criada sobre ea44e8ba9992e085efff07852c531f493ebd93f7. O código do servidor permaneceu o da candidata 96b41ee8acfc375abadafba946e6bb1e3b60b71a. A PWA corrigida tem origem c6b19830e9861bbefa36029003d02ec7779c8620. Não substituir os instaladores históricos pelo novo conteúdo sem identificar o que cada um serve. Ver [histórico da P64.38.4](../p64-38-4/README.md) e [aceite físico separado](../p64-38-3/ENCERRAMENTO-FISICO-20261212.md).

Paulo aprovou os 11 testes físicos em 12/12/2026. A alteração em Produtos não modifica impressão, dispositivos, login ou fluxo de vendas. O aceite continua aplicável aos cenários observados, sem estender a certificação aos novos bytes. Mantêm-se os ensaios longos, 32 restaurações históricas e [76 referências](../p64-38-3/MATRIZ-76-REFERENCIAS.md) sob suas versões originais. Sem novo cotejo visual do ZIP. Combos adiados.

[Inventário da interface](inventario.tsv) por arquivo e linha, com 250 componentes nomeados, 27 destinos de menu, 32 rotas navegáveis, agrupador e curinga, 1.271 elementos com controles, papéis ou eventos, 284 chamadas de API e 8 ocorrências de eventos de teclado. [Inventário de servidor](endpoints.tsv) com 269 declarações, antes de prefixos e montagem. O levantamento estático não expande componentes dinâmicos nem comprova autorização. A matriz anterior percorreu 32 telas em Chromium, Firefox e WebKit e registrou 1.908 ocorrências em cada motor. Um elemento declarado pode aparecer muitas vezes. Não houve clique individual em todas as instâncias.

## Matriz funcional

A coluna de resultado distingue o escopo realmente exercitado. H indica a [bateria histórica](../p64-38-4/README.md), N a [bateria complementar na nova interface](https://github.com/paulobhzt-tech/Apollo/actions/runs/49025304798) e F o aceite do proprietário. Abertura de rota comprova navegação, sem equivaler à homologação de todas as operações.

| Área e rotas | Resultado e limite |
|---|---|
| Access, login, funcionários | F login e PIN. H MFA, recuperação e sessões. N abertura e cancelamento de funcionário e políticas de sessão. Revisão completa de todos os pares cargo e campo pendente. |
| Painel, administração móvel, auditoria e homologação física | H navegação. N testes de indicadores, alertas, escopo e administração. Sem reexecução física. |
| PDV, mesas, comanda móvel e caixa | H rateio, descontos, recebimentos, concorrência, troco, recuperação de recibo e zoom. N isolamento de caixas, autorização, envio de itens. PIX manual, sem confirmação bancária automática. |
| Vendas, fiado, financeiro, contas a pagar e receber, categorias e formas | H histórico, fiado, fluxo e DRE. N tendências e cancelamento de ambos os formulários de contas. Sem atestar todos os relatórios com dados reais. |
| Produtos e estoque | N seleção filtrada, busca, exportação, abas, insumos, produção, alerta e previsão. H compras, conversão, lotes, concorrência e reposição. Conferência integral de rendimento e margem por ficha pendente. |
| Clientes e fornecedores | H navegação e fluxos de compras. Sem aprovação exaustiva das operações de cadastro. |
| Cozinha, bar e impressão | F Epson TM-T20X, 80 mm conforme perfil registrado, duas vias, corte independente e autoinício. H KDS, filas e pareamento. N autorização de reimpressão e cancelamento do cadastro da impressora. Worker local sem nova leitura. |
| Configuração, PWA, Lite e Smart Sync | H terminais, revogação, reenvio, baixa conectividade, foco e atalhos. F Android e iPhone. N aba de impressoras. Reinício físico de cada combinação não repetido. |
| Mesas offline | H fila e recuperação. Conferir confirmação local e sincronização antes de fechar. Não há garantia de todas as operações sem internet. |
| Cardápio, QR Codes, pedir e delivery | H rota parametrizada e acompanhamento. N testes de QR. Canal próprio e simulação não certificam marketplaces. Delivery sinaliza integrações externas indisponíveis. |
| Notas | A interface declara emissão simulada, sem envio à SEFAZ. Não habilita emissão fiscal real. Resolver com a unidade o fluxo fiscal antes da operação. |
| Música ao vivo e Apollo IA | H navegação. Sem nova prova de operação externa, cobrança de serviços ou provedores de IA. |

## Correção e testes

A seleção coletiva em Produtos usava a lista completa mesmo com filtro. A correção calcula a interseção com as linhas visíveis também no envio, limpa a seleção ao mudar busca, categoria ou ativos e identifica o controle para leitores de tela. O teste interceptou a requisição de exclusão e verificou exatamente um identificador fictício entre três. Nenhum produto real foi apagado.

Na [base original](https://github.com/paulobhzt-tech/Apollo/actions/runs/49025041623), 8 testes de interface e 89 de backend passaram após corrigir a espera do contêiner. Na nova PWA, 9/9 no Chromium e 89/89 no backend. Não somar execuções repetidas. Histórico de 75 unitários, 321 backend, 17 por navegador, 13 complementares e 182 combinações de zoom permanece associado à versão anterior. Os testes novos não medem pico. Na amostra após a bateria, Mongo usava 94,68 MiB e 0,39% de CPU e a aplicação 68,84 MiB e 0,14%, sem reinícios. A [concorrência histórica](../p64-38-3/RETOMADA-DEFINITIVA-P64.38.3.md) mediu p95 de 80,4 ms com dois caixas e três garçons em outra revisão. Sem extrapolar para a VPS atual.

## Infraestrutura

[Consulta de origem](https://github.com/paulobhzt-tech/Apollo/actions/runs/49024633866) e [diagnóstico TLS](https://github.com/paulobhzt-tech/Apollo/actions/runs/49024854690). DNS3 e DNS4 da HostGator concordam. A raiz aponta fora do destino de laboratório. O www é alias da raiz e não há AAAA observado para ambos. Pela rota pública, o proxy Cloud devolveu 503 e o GitHub expirou em nove segundos. Na origem indicada por lab, o OpenSSL retornou erro 62 de nome incompatível nos dois nomes comerciais. A mudança de DNS isolada deixaria a identidade TLS inválida.

Final e lab apontam ao mesmo destino. Final respondeu 403 com TLS válido tanto direto quanto pelo DNS público. Lab respondeu 200 ready e publicou dc04dd4f2e4e74d1e451d544fa23dbfe277aff9b, diferente de 96b41ee. Certificados Let's Encrypt de final e lab até 11/03/2027 e 06/03/2027. A resposta ready vista na loja é relato anterior. Confirmar nos logs as regras por origem e o proxy antes de atribuir causa ao 403. Acesso Linux autenticado indisponível. Não se verificaram diretamente firewall, volumes, recursos, logs, gestor ACME ou timers atuais.

## Backups e recuperação

Drive informa 290403174 bytes, SHA-256 concordante com dois manifestos. O conector rejeitou a transferência acima de 268435456 bytes e a unidade Windows não está montada. Nenhuma prova local de criptografia, abertura, extração ou recuperação do arquivo definitivo. Não atribuir a ele a restauração sintética. Testar em cópia protegida com a ferramenta da [etapa anterior](../p64-38-4/conferir-copia.py), entrada oculta em terminal privado e ambiente sem rede. Conferir criptografia por entrada, manifestos, bancos, índices, saldos e componentes presentes antes de considerar recuperável.

O [histórico pós-upgrade](../p64-38-3/RPO-POS-UPGRADE.md) registra dois agendamentos de dez minutos deslocados em cinco, pico de 879,1 s. Os exemplos versionados de quinze minutos não devem substituir automaticamente os timers ativos. O monitor novo lê o histórico sem modificá-lo e compara a hora de confirmação remota com o início da captura anterior. Detecta intervalos maiores que 900 s, duplicação de nome, falha, relógio e manifesto inválidos. Não instala timer, envia alertas ou substitui a releitura dos arquivos. Confirmar serviços, retenção, alertas, recuperação após reinício e independência dos computadores em sessão autenticada.

## Instalação, atualização e recuperação

[Manual administrativo e operacional](OPERACAO.md) • [ensaio de atualização e retorno](https://github.com/paulobhzt-tech/Apollo/actions/runs/49025583152) • [procedimentos](../../ops/p64385/).

O pacote separa a imagem oficial da alteração em Produtos. O ensaio carregou os quatro ZIPs a seguir, conferidos por SHA-256 em package.py. Não publicar conteúdo do ambiente do proprietário. Os IDs permitem localizar os originais enquanto estiverem retidos no GitHub.

| Artefato | Conteúdo e identidade |
|---|---|
| 16545289353 | OCI 96b41ee, manifesto sha256:17ccda763a159d59aed25b3d8b92d3dcabed1258f940a2d194320c783f3eafed |
| 16536458144 | Retorno laboratorial 0b4eb87, sem atribuir esta revisão ao servidor real |
| 16614114962 | Instalador Windows 07d5729, executável ea1e7e7fd90ee21b5f017cafaabc331184103bdc59b96206bf27a49335e3f4ce |
| 16325968992 | Instalador Print Agent e0687a6, executável 69258188957c9f87da21484aaeb6db84e8b35c33a15175e636ce58dc2e563e7f. Não confundir com o worker instalado. O histórico indica NotSigned. |

A montagem privada usa Linux, Python 3.11+, Node 22, git, tar, sha256sum e gh autenticado ou cache dos ZIPs. Na raiz da revisão auditada, com frontend/dist compilado a partir de c6b1983 e validado pelo manifesto, a entrada é `python3 ops/p64385/package.py DESTINO_NOVO [CACHE_PRIVADO]`. Preservar o hash do manifesto fora do pacote. O CI monta em espaço temporário e termina sem publicar binários. Para instalar ou atualizar em laboratório, conferir os hashes, arquitetura, procedência, política de assinatura, espaço e portas. Isolar rede, volumes e banco e bloquear integrações reais. Não sobrepor Caddy ao Apache. Preservar o instalador anterior, credenciais protegidas, perfis e pendências do Print Agent. Windows deve conferir versão do worker e identificar a PWA servida antes da troca.

O fluxo p64385-kit usa lab.sh exclusivamente em runner descartável. A primeira montagem encontrou documentação ainda ausente e o Apache inicialmente não lia os arquivos estáticos. O fluxo agora exige o inventário e dá acesso de leitura apenas aos arquivos públicos do laboratório. Os 103 arquivos de cada PWA foram conferidos na troca e no retorno. Os nomes raiz e www passaram com uma confiança local explícita, inclusive após substituição do certificado de teste e recarga Apache. O ensaio de banco separado restaurou 18 documentos, zero falhas. No ensaio financeiro, dois lançamentos foram restaurados e o terceiro reaplicado duas vezes sem duplicar. Saldo de R$ 23,00, diferença de R$ 0,00. Não se trata de restauração do arquivo 7z, migração de produção nem emissão ACME.

### Condições de ativação e retorno

1. Autenticar o Linux e conferir identidade no painel. Inventariar Apache, portas, certificados, armazenamento, volumes, redes, recursos, serviços, timers e ACL. Identificar a imagem real, versão de dados, integrações e configuração ativa. Guardar cópia e manifesto fora da raiz servida. Não transferir a configuração de laboratório sobre sites existentes.
2. Usar o gestor ACME já instalado. Verificar SAN, cadeia, chave, desafio e hooks. O exemplo vhost.conf requer caminhos confirmados para web, origem e certificados. O check-cert.sh valida nomes, confiança padrão, par e margem de 21 dias. Em testes locais recusou nome ausente, validade curta e chave incorreta. Simular a renovação apenas da linhagem aprovada após revisar efeitos dos hooks. Com HTTP-01 fora da origem, a validação depende do roteamento futuro. Não criar TXT ou alterar DNS por conta própria.
3. Exigir prontidão e manifesto esperado diretamente na origem para ambos os nomes antes de mudar qualquer registro. O plano de DNS é guardar valores e TTL, mudar apenas A da raiz ao destino confirmado e conservar www como CNAME, sem tocar em MX, TXT e demais serviços. Nada foi aplicado.
4. Antes da janela, comprovar restauração do backup, validar os dois destinos externos e os alertas. Após autorização específica, congelar escritas, conferir filas e registrar último ID, estoque, saldos, pedidos, pagamentos e tickets. Fazer snapshot consistente, restaurar em cópia vazia e comparar coleções, índices, IDs e totais. Bloquear divergência, reimportação do catálogo ou mudança de esquema não ensaiada.
5. A entrada switch-web.sh valida o manifesto anterior, mantém checkpoint e trava, troca o ponteiro, monitora a identidade por HTTPS e reverte no laboratório. O modo comercial retorna código 3 antes de qualquer gravação. Falta vincular o comando efetivo à topologia comprovada e obter autorização específica. Não executar a configuração de exemplo em produção.
6. Interromper por erro TLS, indisponibilidade, perda de prontidão, identidade incorreta, backup vencido, duplicação ou qualquer diferença de caixa e estoque. Preservar operações novas e filas. Restaurar apenas versões compatíveis do próprio destino. Reconciliar deltas por identificador antes de reabrir. Uma reversão do banco ou DNS requer autorização específica e não pode descartar vendas posteriores.

### Continuidade

Retomar a partir da ponta remota de experimental/p64-38-5 e conferir a execução correspondente no GitHub Actions. O SHA da PWA identifica o código funcional. Os commits seguintes tratam de ensaio, montagem e documentação. Nenhum processo permanente foi instalado. Os serviços de teste são descartáveis. Não há garantia de conservação permanente dos ZIPs no GitHub. Manter a operação comercial bloqueada até resolver acesso, identidade HTTPS, renovação, recuperação, consistência das versões instaladas, capacidade da origem e política fiscal.

## Resultado de fechamento

Os [testes complementares em Firefox e WebKit](https://github.com/paulobhzt-tech/Apollo/actions/runs/49025818429) passaram 9/9 em cada motor, incluindo a seleção filtrada. A versão funcional é a mesma do Chromium. O [empacotamento final em runner descartável](https://github.com/paulobhzt-tech/Apollo/actions/runs/49025950817) passou em aaa195c6c2792592beb19f63fd6e65640d5c9681. O SHA-256 de SHA256SUMS daquela montagem é 7fd9b3db6dceb1c5372b896fb05fad38ffafdccdb6ff06b0f722e1d1582fee7f. Inclui arquivos tar com metadados de construção. Esse valor identifica a execução, sem pressupor que outra compilação será idêntica. A montagem exige custódia privada antes de implantar. O GitHub sinalizou depreciação de Node 20 nas ações de checkout e configuração, sem falha de execução. As mudanças posteriores ao pacote registram resultados e identificam campos vazios do inventário.
