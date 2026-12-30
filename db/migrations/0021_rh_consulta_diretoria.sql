-- STATUS: PENDENTE. Rodar uma vez no SQL Editor do Supabase.
-- 0021 · Diretoria vê o módulo RH e os indicadores, só para consulta.
-- Quem tem rh.consultar lê os tickets; lançar, corrigir, fechar e reabrir continuam exigindo rh.tickets.
begin;

insert into public.prog_permissoes_catalogo (codigo, descricao)
values ('rh.consultar', 'Consultar os tickets dos motoristas e os indicadores (sem alterar)') on conflict do nothing;
insert into public.prog_papel_permissoes (papel, permissao)
values ('diretoria', 'rh.consultar') on conflict do nothing;
delete from public.prog_papel_permissoes where papel = 'diretoria' and permissao = 'rh.tickets';

alter policy rh_ticket_fechamentos_ler on public.rh_ticket_fechamentos
  using ((select public.prog_tem_permissao('rh.tickets')) or (select public.prog_tem_permissao('rh.consultar')));
alter policy rh_ticket_folhas_ler on public.rh_ticket_folhas
  using ((select public.prog_tem_permissao('rh.tickets')) or (select public.prog_tem_permissao('rh.consultar')));

-- Igual à 0019, só aceita também quem consulta
create or replace function public.rh_historico_tickets(p_id bigint)
returns table (em timestamptz, quem text, o_que text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.prog_tem_permissao('rh.tickets') or public.prog_tem_permissao('rh.consultar')) then
    raise exception 'Seu perfil não pode ver os tickets' using errcode = '42501';
  end if;
  return query
    select a.em, coalesce(pf.nome, 'Sistema'),
      case when a.acao = 'INSERT' then 'Lançou o mês'
           when a.antes ->> 'situacao' is distinct from a.depois ->> 'situacao'
             then case a.depois ->> 'situacao' when 'fechado' then 'Fechou o mês' else 'Reabriu o mês' end
           else 'Salvou alterações' end
    from public.prog_auditoria a left join public.prog_perfis pf on pf.id = a.por
    where a.tabela = 'rh_ticket_fechamentos' and a.registro = p_id::text and a.acao <> 'DELETE'
    order by a.em desc, a.id desc limit 100;
end $$;

commit;
