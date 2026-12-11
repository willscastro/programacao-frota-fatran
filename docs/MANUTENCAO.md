# Manutenção: revisões e hodômetro (11/12/2026)

Módulo "Manutenção" da home (tela própria, `web/manutencao.js`).

## O que faz
- Um cartão por veículo ativo: km atual (planilha Odometro), e para cada item (troca de óleo do motor, filtros, diferencial, caixa de câmbio, outros) a última revisão, quanto rodou desde ela e, se houver intervalo, quanto falta ou há quanto venceu.
- Registrar revisão: item, data, km (em branco = km da planilha na data), intervalo para a próxima (km) e observação. Km digitado fica marcado como "manual".
- Histórico por veículo (com apagar em dois cliques) e tela "Itens e intervalos" (intervalo padrão por item, novos itens).

## Banco (migrações 0018 e a do importador)
- `prog_odometro (placa, dia, km)`, `prog_manutencao_itens`, `prog_manutencao_registros` (trigger preenche o km pelo hodômetro).
- Views `prog_km_atual_v` (inclui `km_max`) e `prog_manutencao_resumo_v`.
- RPC `prog_importar_odometro(jsonb)` (permissão `programacao.editar`; só placas cadastradas).
- Ler = `quadro.ver`; registrar/alterar/apagar = `programacao.editar`.

## Hodômetro
- Fonte: planilha Google "Odometro" (dono pcp.fatran, somente leitura para o Whitney), coluna "Hodômetro Final" por dia e placa.
- Atualização: botão "Atualizar hodômetro" na tela (baixar .xlsx ou .csv da planilha e enviar). Carga inicial feita por SQL: 20/11 a 10/12/2026.
- Cuidado: o rastreador zerou o hodômetro de RBC7G46 (17/10), SGF3D51 (05/10 e 24/11) e RQT7F02 (um dia). A tela avisa "Hodômetro zerado no rastreador" quando o km atual cai abaixo de 90% do maior já visto; nesses casos informar o km real à mão.
- Placas sem leitura recente na planilha: RBG6A08, RZU1A65, SFV1B75, SGB4H07, ZZY3306, ZZY3308.

## Pendências
- Intervalos padrão por item ainda em branco (Whitney vai definir).
- Atualização automática do hodômetro (hoje manual por arquivo).
