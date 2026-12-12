# Apollo PDV 3.0.1 • P64.38.3 • 12/12/2026

**Homologação física encerrada. Parecer C — implantação comercial bloqueada.**

## Declaração do proprietário

Em 12/12/2026 o proprietário confirmou a aprovação integral dos 11 testes físicos na unidade. O conjunto abrange login, PIN, permissões, Android, iPhone, caixa, KDS, impressão Epson, duas vias, corte independente, pagamentos, estoque e inicialização automática do Print Agent após reiniciar o Windows. Os itens descrevem a cobertura conjunta. A declaração não individualiza os onze casos nem identifica o binário por hash. Nenhum teste físico foi repetido. Combos continuam adiados.

## Evidências técnicas

HEAD avaliado 07d5729096f05ae4fb99444785ee4681c4611b1f. GitHub Actions aprovou bateria 48909864902, segurança e compilação 48909864872 e instalador Windows 48968878420. A única mudança desde 96b41ee8acfc375abadafba946e6bb1e3b60b71a foi a [auditoria](AUDITORIA-ENSAIO-96b41ee.md). Ela registra 717 pedidos fictícios, 24 restaurações locais e diferença zero em 1.052 verificações. As 32 restaurações externas do histórico permanecem vinculadas ao ensaio anterior.

O Drive informa 290403174 bytes no 7z definitivo e SHA-256 idêntico aos dois arquivos de conferência. Sem abertura, prova de criptografia ou restauração desta cópia.

GET HTTPS via proxy Cloud na raiz e em /api/health/ready retornou 503 no domínio oficial e www e 403 na homologação final. A validação TLS do cliente passou nessa rota. Origem HostGator, certificado servido diretamente e renovação automática pendentes de comprovação. Esses códigos não identificam a causa na VPS.

Preservados os registros anteriores. Não houve alteração de DNS, produção ou banco real. A liberação depende da validação da origem, renovação, recuperação, identidade dos artefatos e autorização específica.
