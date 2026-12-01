# Homologação Windows

O workflow da branch experimental força o canal de teste em HTTPS loopback. O pacote inclui SHA-256, SHA de origem e o resultado de Authenticode. Consulte `AUTHENTICODE.txt` para verificar a assinatura. Na execução em CI, o resultado foi `NotSigned`. A instalação física no Windows 11, a atualização de uma versão anterior e a persistência de operações offline depois de reiniciar continuam pendentes.

[Workflow do instalador](../../.github/workflows/windows-installer.yml) · [Roteiro presencial](HOMOLOGACAO-FISICA.md)
