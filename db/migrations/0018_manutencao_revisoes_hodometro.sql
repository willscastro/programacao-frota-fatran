-- APLICADO no Supabase (11/12/2026): revisões de manutenção + hodômetro da planilha "Odometro"
-- Tabelas: prog_odometro (placa, dia, km), prog_manutencao_itens (tipos de revisão),
--          prog_manutencao_registros (revisão feita: conjunto, item, data, km, intervalo_km, obs)
-- Views:   prog_km_atual_v (km atual por veículo), prog_manutencao_resumo_v (última revisão, km desde, próxima, restante)
-- Trigger: prog_manut_preencher_km_t preenche o km do registro pelo hodômetro (último km até a data do serviço); km informado à mão vira origem "manual".
-- RLS: ler = quadro.ver; registrar/alterar/excluir = programacao.editar; prog_odometro sem escrita pelo app (importação/service_role).
-- (definições completas aplicadas via migração "manutencao_revisoes_e_hodometro")
-- Carga inicial: 20/11 a 10/12/2026 (coluna "Hodômetro Final" da planilha Odometro). Falta a rotina de atualização contínua.

-- manutencao_feito_internamente (aplicada via MCP): coluna feito_interno boolean em prog_manutencao_registros
-- e feito_interno exposto no final de prog_manutencao_resumo_v.

-- odometro_ajuste_km_real (aplicada via MCP): tabela prog_odometro_ajustes (valor somado ao km do rastreador a partir de uma data),
-- funcao prog_km_ajustado, prog_km_atual_v com ajuste_km, gatilho de preenchimento do km usando o ajuste, RPC prog_definir_km_real(placa, km, obs).
