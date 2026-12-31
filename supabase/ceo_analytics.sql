-- ============================================================================
-- CLV · Clave — Métricas Executivas do Dono (CEO & Escala)
-- Função segura (somente admin verificado via public.is_admin()) para retornar
-- crescimento de usuários (auth.users), retenção, MRR Clube CLV e atividade.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.obter_metricas_ceo()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_total_usuarios integer := 0;
  v_novos_7d integer := 0;
  v_novos_30d integer := 0;
  v_compradores_unicos integer := 0;
  v_compradores_recorrentes integer := 0;
  v_vendedores_ativos integer := 0;
  v_clube_ativos integer := 0;
  v_mensagens_chat integer := 0;
  v_cadastros_diarios jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acesso restrito ao dono/administrador do aplicativo.';
  END IF;

  SELECT count(*)::integer INTO v_total_usuarios FROM auth.users;
  SELECT count(*)::integer INTO v_novos_7d FROM auth.users WHERE created_at >= now() - interval '7 days';
  SELECT count(*)::integer INTO v_novos_30d FROM auth.users WHERE created_at >= now() - interval '30 days';

  SELECT count(DISTINCT comprador_id)::integer
    INTO v_compradores_unicos
    FROM public.pedidos_escrow
   WHERE coalesce(status, '') <> 'cancelado';

  SELECT count(*)::integer
    INTO v_compradores_recorrentes
    FROM (
      SELECT comprador_id
        FROM public.pedidos_escrow
       WHERE coalesce(status, '') <> 'cancelado'
       GROUP BY comprador_id
      HAVING count(*) >= 2
    ) t;

  SELECT count(DISTINCT coalesce(vendedor_id, owner_id))::integer
    INTO v_vendedores_ativos
    FROM public.anuncios
   WHERE coalesce(vendedor_id, owner_id) IS NOT NULL;

  IF to_regclass('public.clube_assinaturas') IS NOT NULL THEN
    EXECUTE 'SELECT count(*)::integer FROM public.clube_assinaturas WHERE ativo = true AND renovacao_em >= now()'
      INTO v_clube_ativos;
  END IF;

  IF to_regclass('public.mensagens_pedido') IS NOT NULL THEN
    EXECUTE 'SELECT count(*)::integer FROM public.mensagens_pedido'
      INTO v_mensagens_chat;
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(d) ORDER BY d.dia), '[]'::jsonb)
    INTO v_cadastros_diarios
    FROM (
      SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS dia,
             count(*)::integer AS total
        FROM auth.users
       WHERE created_at >= now() - interval '90 days'
       GROUP BY 1
    ) d;

  RETURN jsonb_build_object(
    'total_usuarios', v_total_usuarios,
    'novos_7d', v_novos_7d,
    'novos_30d', v_novos_30d,
    'compradores_unicos', v_compradores_unicos,
    'compradores_recorrentes', v_compradores_recorrentes,
    'vendedores_ativos', v_vendedores_ativos,
    'clube_ativos', v_clube_ativos,
    'mrr_clube', round(v_clube_ativos * 14.90, 2),
    'mensagens_chat', v_mensagens_chat,
    'cadastros_diarios', v_cadastros_diarios
  );
END;
$$;

REVOKE ALL ON FUNCTION public.obter_metricas_ceo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_metricas_ceo() TO authenticated;
