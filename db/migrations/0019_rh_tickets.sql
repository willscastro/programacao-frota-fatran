-- STATUS: APLICADO em 30/12/2026.
-- 0019 · Módulo RH: tickets dos motoristas (almoço, janta e pernoite)
-- Acesso: só admin e o novo perfil "rh". O perfil rh não enxerga o quadro da programação.
-- As tabelas só aceitam leitura; toda gravação passa pelas funções abaixo, que conferem a permissão.
begin;

insert into public.prog_papeis (codigo, nome, descricao)
values ('rh', 'RH', 'Usa só o módulo RH (sem acesso ao quadro)') on conflict do nothing;
insert into public.prog_permissoes_catalogo (codigo, descricao)
values ('rh.tickets', 'Ver, lançar e fechar os tickets dos motoristas') on conflict do nothing;
insert into public.prog_papel_permissoes (papel, permissao)
values ('admin', 'rh.tickets'), ('rh', 'rh.tickets') on conflict do nothing;

create table public.rh_ticket_fechamentos (
  id             bigint generated always as identity primary key,
  inicio         date not null unique,
  fim            date not null,
  valor_al       numeric(8,2) not null check (valor_al >= 0),
  valor_jt       numeric(8,2) not null check (valor_jt >= 0),
  valor_pe       numeric(8,2) not null check (valor_pe >= 0),
  situacao       text not null default 'rascunho' check (situacao in ('rascunho', 'fechado')),
  versao         integer not null default 1,
  criado_em      timestamptz not null default now(),
  criado_por     uuid,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid,
  constraint rh_ticket_periodo_valido check (fim >= inicio and fim - inicio <= 31)
);
create table public.rh_ticket_folhas (
  id               bigint generated always as identity primary key,
  fechamento_id    bigint not null references public.rh_ticket_fechamentos (id) on delete cascade,
  motorista        text not null check (char_length(motorista) between 1 and 120),
  dias             jsonb not null check (jsonb_typeof(dias) = 'array'),
  -- contagem gravada junto, para os indicadores não precisarem ler os dias de todos os meses
  qtd_al           integer not null default 0,
  qtd_jt           integer not null default 0,
  qtd_pe           integer not null default 0,
  dias_antecipados integer check (dias_antecipados between 0 and 31),
  dias_antecipar   integer not null check (dias_antecipar between 0 and 31),
  unique (fechamento_id, motorista)
);

alter table public.rh_ticket_fechamentos enable row level security;
alter table public.rh_ticket_folhas      enable row level security;
revoke all on public.rh_ticket_fechamentos, public.rh_ticket_folhas from anon, authenticated;
grant select on public.rh_ticket_fechamentos, public.rh_ticket_folhas to authenticated;
create policy rh_ticket_fechamentos_ler on public.rh_ticket_fechamentos for select to authenticated
  using ((select public.prog_tem_permissao('rh.tickets')));
create policy rh_ticket_folhas_ler on public.rh_ticket_folhas for select to authenticated
  using ((select public.prog_tem_permissao('rh.tickets')));

-- Auditoria só do fechamento (quem salvou, fechou e reabriu). As folhas ficam fora de propósito:
-- a auditoria é lida por outros perfis e não deve mostrar pagamento de motorista.
create trigger prog_auditar_rh_fechamentos after insert or update or delete on public.rh_ticket_fechamentos
  for each row execute function public.prog_auditar();

-- Salva o mês inteiro de uma vez. p_versao = versão que a tela abriu (null = mês novo).
create function public.rh_salvar_tickets(p_inicio date, p_fim date, p_al numeric, p_jt numeric, p_pe numeric, p_folhas jsonb, p_versao integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.rh_ticket_fechamentos;
begin
  if not public.prog_tem_permissao('rh.tickets') then
    raise exception 'Seu perfil não pode lançar tickets' using errcode = '42501';
  end if;
  if jsonb_typeof(p_folhas) is distinct from 'array' or jsonb_array_length(p_folhas) = 0 then
    raise exception 'Nenhum motorista para salvar' using errcode = '22023';
  end if;
  if p_versao is null then
    insert into public.rh_ticket_fechamentos (inicio, fim, valor_al, valor_jt, valor_pe, criado_por, atualizado_por)
    values (p_inicio, p_fim, p_al, p_jt, p_pe, (select auth.uid()), (select auth.uid()))
    on conflict (inicio) do nothing returning * into f;
    if f.id is null then raise exception 'Este mês já foi salvo por outra pessoa. Abra o mês salvo antes de continuar.' using errcode = '40001'; end if;
  else
    select * into f from public.rh_ticket_fechamentos where inicio = p_inicio for update;
    if f.id is null then raise exception 'Mês não encontrado' using errcode = 'P0002'; end if;
    if f.situacao = 'fechado' then raise exception 'Este mês está fechado. Reabra antes de alterar.' using errcode = '42501'; end if;
    if f.versao <> p_versao then raise exception 'Outra pessoa alterou este mês. Abra de novo antes de salvar.' using errcode = '40001'; end if;
    update public.rh_ticket_fechamentos set fim = p_fim, valor_al = p_al, valor_jt = p_jt, valor_pe = p_pe,
      versao = versao + 1, atualizado_em = now(), atualizado_por = (select auth.uid())
    where id = f.id returning * into f;
    delete from public.rh_ticket_folhas where fechamento_id = f.id;
  end if;
  insert into public.rh_ticket_folhas (fechamento_id, motorista, dias, qtd_al, qtd_jt, qtd_pe, dias_antecipados, dias_antecipar)
  select f.id, x.motorista, x.dias,
    (select count(*) from jsonb_array_elements(x.dias) d where d -> 'AL' = 'true'::jsonb),
    (select count(*) from jsonb_array_elements(x.dias) d where d -> 'JT' = 'true'::jsonb),
    (select count(*) from jsonb_array_elements(x.dias) d where d -> 'PE' = 'true'::jsonb),
    x.dias_antecipados, x.dias_antecipar
  from jsonb_to_recordset(p_folhas) as x(motorista text, dias jsonb, dias_antecipados integer, dias_antecipar integer);
  return to_jsonb(f);
end $$;

-- Histórico de um mês: quem salvou, fechou ou reabriu, e quando
create function public.rh_historico_tickets(p_id bigint)
returns table (em timestamptz, quem text, o_que text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prog_tem_permissao('rh.tickets') then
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
revoke all on function public.rh_historico_tickets(bigint) from public, anon;
grant execute on function public.rh_historico_tickets(bigint) to authenticated;

-- Fecha (trava) ou reabre um mês
create function public.rh_situacao_tickets(p_id bigint, p_situacao text, p_versao integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.rh_ticket_fechamentos;
begin
  if not public.prog_tem_permissao('rh.tickets') then
    raise exception 'Seu perfil não pode fechar tickets' using errcode = '42501';
  end if;
  if p_situacao = 'fechado' and exists (select 1 from public.rh_ticket_folhas where fechamento_id = p_id and dias_antecipados is null) then
    raise exception 'Informe os dias antecipados de todos os motoristas antes de fechar.' using errcode = '22023';
  end if;
  update public.rh_ticket_fechamentos set situacao = p_situacao, versao = versao + 1, atualizado_em = now(), atualizado_por = (select auth.uid())
  where id = p_id and versao = p_versao returning * into f;
  if f.id is null then raise exception 'Outra pessoa alterou este mês. Abra de novo.' using errcode = '40001'; end if;
  return to_jsonb(f);
end $$;

revoke all on function public.rh_salvar_tickets(date, date, numeric, numeric, numeric, jsonb, integer) from public, anon;
revoke all on function public.rh_situacao_tickets(bigint, text, integer) from public, anon;
grant execute on function public.rh_salvar_tickets(date, date, numeric, numeric, numeric, jsonb, integer) to authenticated;
grant execute on function public.rh_situacao_tickets(bigint, text, integer) to authenticated;
commit;
