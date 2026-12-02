# Segurança e auditoria

A navegação usa a lista de rotas existente, com filtragem por perfil. Autorizações de servidor, sessão, MFA, PIN e políticas do Apollo Access foram preservadas. O teste do garçom verifica tela restrita e resposta HTTP 403 em Estoque. A integração do painel e do KDS usa as APIs autenticadas existentes. O navegador guarda somente a preferência de navegação, vinculada ao operador.

O laboratório usa bancos fictícios e serviços em loopback. A validação de infraestrutura produtiva está fora desta execução. [Resultados](TESTES.md)
