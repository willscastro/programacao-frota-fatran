-- STATUS: APLICADO em 30/12/2026.
-- 0020 · Restringe a matriz de permissões (base: db/ajustes/matriz_sugerida.sql)
-- Só RETIRA permissões destes quatro perfis. Admin, rh, motorista e permissões fora da lista (ex.: paletes.ver) não mudam.
begin;
delete from public.prog_papel_permissoes where (papel, permissao) in (
  ('gestor_frota', 'programacao.excluir'), ('gestor_frota', 'usuarios.gerenciar'), ('gestor_frota', 'colunas.gerenciar'),
  ('programador', 'cadastro.editar'), ('programador', 'exportar'), ('programador', 'dia.gerar'), ('programador', 'dia.editar_passado'),
  ('programador', 'programacao.excluir'), ('programador', 'usuarios.gerenciar'), ('programador', 'auditoria.ver'), ('programador', 'colunas.gerenciar'),
  ('comercial', 'status.mover'), ('comercial', 'programacao.editar'), ('comercial', 'cadastro.editar'), ('comercial', 'dia.gerar'),
  ('comercial', 'dia.editar_passado'), ('comercial', 'programacao.excluir'), ('comercial', 'usuarios.gerenciar'), ('comercial', 'auditoria.ver'), ('comercial', 'colunas.gerenciar'),
  ('diretoria', 'status.mover'), ('diretoria', 'programacao.editar'), ('diretoria', 'proxima_carga.editar'), ('diretoria', 'cadastro.editar'), ('diretoria', 'dia.gerar'),
  ('diretoria', 'dia.editar_passado'), ('diretoria', 'programacao.excluir'), ('diretoria', 'usuarios.gerenciar'), ('diretoria', 'auditoria.ver'), ('diretoria', 'colunas.gerenciar')
);
commit;
