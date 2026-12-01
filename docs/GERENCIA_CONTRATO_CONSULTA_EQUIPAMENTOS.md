# Gerência e consulta de equipamentos — requisitos consolidados
Status: escopo G reservado, não implementado por este documento. Projeto R deve ser concluído primeiro.
## Regras de continuidade
- Preservar a página Equipamentos e todas as funções até a alternativa ser homologada. A futura Gerência poderá incorporar a consulta, sem criar segundo cadastro PN+SN, sem remover acesso dos usuários de consulta.
- Pesquisa e exportação para todos os usuários autenticados autorizados; mutações apenas Dono/Admin (gate no servidor, não apenas botões).
- Pesquisa combinável: PN exato/parcial, SN exato/parcial, nomenclatura, setor/categoria, localização específica, aeronave, condição, status, fonte, conflitos, reparo. Permitir múltiplas seleções quando útil, limpar filtros e consultar todos. Distinguir local informado no inventário e local físico confirmado; não deduzir aptidão pela localização.
- Exportar XLSX conforme filtros aplicados, todos os resultados (não apenas página visível). Também permitir seleção de registros/colunas e opção de inventário de equipamentos por setor/localização. Informar filtros e data da extração. Incluir históricos se solicitados, sem corte silencioso. PN e SN como texto, preservar zeros à esquerda. Não exportar NIP ou dados pessoais sem necessidade/autorização.
- Fluxo PN -> modal de todos os SN cadastrados (incluindo opção de consultar baixados/arquivados com status explícito) -> dossiê individual. Exibir condição, localização, confiabilidade/fonte/data, movimentações, panes, reparos, WO, OS/PIM, STC, horas/contadores, inspeções, preservação, garantia e evidências disponíveis. Ausência de dado = não informado, nunca inventar.
- Acesso direto ao dossiê por SN a partir de pesquisa e de Radar quando aplicável. Não alterar layout aprovado do Radar.
## Reaproveitamento e bloqueios identificados
- Equipamentos.jsx já tem pesquisa avançada, dossiê, exportação, gestão de cadastro/eventos, STC, OS/PIM, inventário, manutenção e confiabilidade. Preservar estes fluxos.
- equipmentRoutes.js autoriza consulta e exportação nas rotas autenticadas; requireRole(['admin']) admite Dono pelo middleware.
- equipmentController.js exportação simples solicita 500 registros; listEquipments usa limite e exporta eventos sem paginação completa. Pesquisa avançada limita universo a 5000 e retorno UI a 2000, e eventos por lote podem estar sujeitos ao limite do PostgREST. Corrigir antes de declarar exportação integral; paginação estável e testes acima dos limites.
- equipmentOperationalSearchService.js filtros categoria/local/condição/status etc. existem, mas PN/SN/aeronave exatos e seleção/exportação completa precisam ser validados e aprimorados. As fontes futuras RECEX/reparos/LVAD ainda dependem de G.
## QR colaborativo (reservado a G)
- Setores: PPU, RECEX, oficinas, Gerência, aeronaves 4003, 4004, 4005, 4010, 4012 e destinos logísticos autorizados.
- Condições do formulário: Pronto uso, Canibal, Inoperante, Aguardando teste, Outro. Motivo texto livre. Nome de guerra/NIP autodeclarados; sem cadastro individual obrigatório. Acesso colaborativo de envio não deve expor dados militares internos em consultas públicas.
- Registro atualiza local informado imediatamente e fica pendente de conferência; não libera aptidão automaticamente. Dono/Admin: fila clara, editar PN/SN/destino/origem/data/condição, confirmar lançamento SISLOG, rejeitar/cancelar com correção auditável. Proteger eventos posteriores. Gerente tem última palavra mediante evidência.
- Espelho de consulta em planilha somente se autorizado institucionalmente; SISHA1 permanece fonte única. Sem escrita de volta pelo espelho.
