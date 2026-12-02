# Instalador Windows

O instalador e o Print Agent para a P64.29 ainda precisam de geração em runner Windows e validação no Windows 11 físico. Os workflows herdados são `.github/workflows/windows-installer.yml` e `.github/workflows/p64-3-print-agent.yml`. Use o mesmo SHA para os dois artefatos.

No Windows físico, execute `Get-FileHash .\Apollo-PDV-Setup.exe -Algorithm SHA256` e `Get-AuthenticodeSignature .\Apollo-PDV-Setup.exe`. Compare com o manifesto e registre instalação limpa, atualização, remoção, reinstalação e rollback em perfil de laboratório. Assinatura depende de certificado autorizado.
