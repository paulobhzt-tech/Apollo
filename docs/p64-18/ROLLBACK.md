# Recuperação e rollback P64.18

O checkpoint C0 permite restaurar a revisão de código em um checkout separado. Para confirmar origem e integridade:

```sh
sha256sum apollo-p64.18-c0.bundle
git bundle verify apollo-p64.18-c0.bundle
git clone apollo-p64.18-c0.bundle apollo-recuperacao
git -C apollo-recuperacao switch --detach backup/apollo-p64.18-c0
git -C apollo-recuperacao rev-parse HEAD
```

Revisão esperada `e77f38d092a53e4a94418857fc5eb2b0ac4f6de4`. SHA-256 do arquivo original `8c11a99ac0b5d8a3049d97dc5933fc83bc8ee6aaec1a5dd32322f13b921158d1`.

Para ensaiar rollback operacional, validar o digest das duas imagens e criar um backup do banco experimental. Registrar as filas pendentes e preservar suas cópias antes da troca. Restaurar o banco em um destino descartável distinto, subir a imagem compatível com esse dado e abrir acesso apenas pela rede experimental. Conferir prontidão, manifesto Web/PWA, recontagem de pedidos, pagamentos, estoque e conciliação de tentativas de impressão. Comprovar que ambos os ambientes continuam isolados. O ensaio em CI confirmou a troca para a revisão C0, a preservação de dois registros fictícios no banco ativo e a restauração de um registro do backup em outro banco. [Execução e evidências](https://github.com/paulobhzt-tech/Apollo/actions/runs/46583105198)
