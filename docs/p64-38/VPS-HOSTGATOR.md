# VPS HostGator

Em consulta pelo console HostGator em 07/12/2026, a VPS tinha um vCPU, cerca de 772 MiB de memória disponível, 1.163 MiB de swap ocupados e disco de 49 GiB com 75% em uso. Apache, Docker e Fail2ban estavam ativos. O Certbot registrava o certificado de `lab.apollo-pdv.com` válido até 06/03/2027. Verifique a cadeia pública a partir do Windows na homologação.

A API pública respondeu `alive` e `ready`, com MongoDB acessível e índices saudáveis. O build conferido está no [registro de verificação](evidencias/verificacao-build-lab.json). O agente SSH não estava disponível no executor Cloud. Os diagnósticos da VPS foram feitos no console autenticado. Nenhum serviço foi reiniciado.
