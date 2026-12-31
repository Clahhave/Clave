-- ============================================================================
-- CLV · Clave — Conformidade Apple App Store (5.1.1v) & Google Play Store
-- Exclusão de conta direto no app pelo próprio usuário autenticado
-- ============================================================================

CREATE OR REPLACE FUNCTION public.excluir_minha_conta()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_em_andamento integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Faça login para excluir sua conta.';
  END IF;

  -- Impede exclusão enquanto houver pedido com custódia CLV Pay aberta
  SELECT count(*)
    INTO v_em_andamento
    FROM public.pedidos_escrow
   WHERE (comprador_id = v_uid OR vendedor_id = v_uid)
     AND status IN ('pago_em_custodia', 'em_preparacao', 'saiu_para_entrega');

  IF v_em_andamento > 0 THEN
    RAISE EXCEPTION 'Você possui % pedido(s) em andamento no CLV Pay. Conclua ou cancele antes de excluir sua conta.', v_em_andamento;
  END IF;

  -- Remove dados públicos e anúncios vinculados ao usuário
  DELETE FROM public.ofertas WHERE comprador_id = v_uid;
  DELETE FROM public.anuncios WHERE vendedor_id = v_uid OR owner_id = v_uid;
  DELETE FROM public.lojas_vendedores WHERE user_id = v_uid;
  DELETE FROM public.admins WHERE user_id = v_uid;

  -- Remove o usuário do Supabase Auth (sessão encerrada imediatamente)
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_minha_conta() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.excluir_minha_conta() TO authenticated;
