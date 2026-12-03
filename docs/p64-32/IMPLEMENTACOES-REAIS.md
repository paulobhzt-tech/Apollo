# P64.32

- Controle de ampliação com restauração, ajuste de tela e preferência independente por operador e rota em Caixa, Estoque, Histórico de Vendas e KDS. O modo usa o shell existente e mantém conteúdo e ações acessíveis.
- O balcão remonta o estado transitório quando o operador muda. A persistência lê o rascunho da chave ativa e ignora atualizações atrasadas de outra chave.
- O KDS identifica pedidos novos antes de aplicar o filtro de ambiente. Alternar entre cozinha e bar deixa de gerar aviso de pedido já conhecido. O contexto de áudio é fechado ao terminar o aviso.
- O executor PowerShell mantém o protocolo de oito horas e exige um contexto local do Docker Desktop antes de criar a rede, o volume ou os contêineres.
