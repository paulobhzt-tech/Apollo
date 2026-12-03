# Smart Sync

A atualização do marcador legado usa condição atômica e relê o estado do servidor. Se houver restauração em curso, a API responde HTTP 503 sem cache. Cadastro e revogação de dispositivo, prova e fila vêm da P64.30.
