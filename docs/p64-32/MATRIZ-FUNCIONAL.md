# Matriz funcional e evidências

| Módulos | Código e testes | Critério ainda pendente |
| --- | --- | --- |
| Caixa, estoque, histórico e KDS | `AppShell.tsx`, `p6432-workspace-focus.spec.ts` | Aceite de ergonomia no equipamento |
| Atendimento, balcão e pagamentos | `Mesas.tsx`, `Pdv.tsx`, `p6429-counter-workspace.spec.ts`, `p6430-table-workspace.spec.ts`, `test_partial_payment_integration.py` | Operação simultânea física |
| Insumos, produção e compras | `catalog.py`, `test_inventory_concurrency.py` | Homologação de porções e validade no restaurante |
| Sync, Access, mobile e sessões | `smart_sync.py`, `test_smart_sync_integration.py`, `p64-admin-mfa.spec.ts` | PWA no aparelho e duração prolongada |
| Login, painel, cardápio, produtos, clientes, fornecedores, DRE e relatórios | Cobertura herdada da P64.31, sem alteração nesta candidata | Revisão visual integral e aceites por módulo |
| Configuração, diagnóstico, impressoras, central e backup | `physical_homologation.py`, `test_physical_homologation.py`, SFTP descartável | Hardware, VPS e backup operacional |

Histórico de evidências e critérios na [P64.31](../p64-31/MATRIZ-FUNCIONAL.md).
