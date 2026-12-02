# Atualização experimental da VPS

Use a candidata P64.24 de commit `2de89e80dede8ba5351dea9cdce1884c4f0f737a`. Baixe o pacote da execução [P63 — Empacotar Docker](https://github.com/paulobhzt-tech/Apollo/actions/runs/46776867058) e siga o [procedimento de instalação experimental](../p64-23/VPS.md).

1. Verifique a integridade do pacote extraído com `bash docs/p64-23/scripts/verificar-pacote.sh PASTA_EXTRAIDA 2de89e80dede8ba5351dea9cdce1884c4f0f737a`. Confira capacidade e identidade da aplicação, do MongoDB experimental e dos mapeamentos de porta antes de qualquer alteração.
2. Execute o [checkpoint protegido](../p64-23/scripts/checkpoint-hostgator.sh). Preserve o dump, a imagem atual, o launcher, as regras de firewall e o inventário das redes. Confirme a restauração do dump em ambiente isolado.
3. Carregue a imagem verificada e troque somente a aplicação experimental com o launcher existente. Mantenha o volume MongoDB e as configurações de usuários, MFA, redes e firewall.
4. Valide readiness, SHA, mapeamento de porta, isolamento de rede, acesso com MFA e as opções de Visualização por meio do túnel já configurado. Use dados fictícios para o teste funcional.
5. Em caso de falha, retorne à imagem anterior com o launcher e repita as verificações. Use a restauração do dump somente quando a recuperação dos dados for necessária.

A execução na VPS está pendente. O procedimento depende do launcher e do firewall da instância experimental.
