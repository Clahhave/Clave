-- ============================================================================
-- CLV · Clave — Regras de Negócio estilo iFood (Lojas, Pedidos em Etapas,
--               Entrega/Retirada, Avaliações e Gestor do Parceiro)
-- ============================================================================
-- Pré-requisito: ter executado supabase/security_and_escrow.sql antes.
-- Como aplicar:
--   1. Abra Supabase -> SQL Editor -> New query.
--   2. Cole todo este arquivo e clique em RUN.
--   3. Script 100% idempotente (pode ser rodado novamente sem perder dados).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. LOJAS / LUTHIERS PARCEIROS (equivalente aos Restaurantes no iFood)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lojas_vendedores (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome_loja text NOT NULL,
  tipo_loja text NOT NULL DEFAULT 'Músico Verificado',
  cidade text,
  bairro text,
  bio text,
  tempo_estimado text NOT NULL DEFAULT '30–60 min',
  aceita_entrega boolean NOT NULL DEFAULT true,
  taxa_entrega numeric NOT NULL DEFAULT 0,
  aberta boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lojas_vendedores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lojas_select_public" ON public.lojas_vendedores;
CREATE POLICY "lojas_select_public" ON public.lojas_vendedores
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "lojas_insert_own" ON public.lojas_vendedores;
CREATE POLICY "lojas_insert_own" ON public.lojas_vendedores
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "lojas_update_own_or_admin" ON public.lojas_vendedores;
CREATE POLICY "lojas_update_own_or_admin" ON public.lojas_vendedores
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 2. EVOLUÇÃO DE COLUNAS EM pedidos_escrow E anuncios
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.anuncios
  ADD COLUMN IF NOT EXISTS aceita_entrega boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS taxa_entrega numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tempo_preparo text DEFAULT 'Combinar na hora';

ALTER TABLE IF EXISTS public.pedidos_escrow
  ADD COLUMN IF NOT EXISTS tipo_entrega text DEFAULT 'retirada',
  ADD COLUMN IF NOT EXISTS endereco_entrega text,
  ADD COLUMN IF NOT EXISTS taxa_entrega numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS metodo_pagamento text DEFAULT 'pix',
  ADD COLUMN IF NOT EXISTS observacoes text,
  ADD COLUMN IF NOT EXISTS confirmado_em timestamptz,
  ADD COLUMN IF NOT EXISTS em_entrega_em timestamptz,
  ADD COLUMN IF NOT EXISTS concluido_em timestamptz,
  ADD COLUMN IF NOT EXISTS cancelado_em timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text;

-- ----------------------------------------------------------------------------
-- 3. AVALIAÇÕES DE PEDIDOS CONCLUÍDOS (1 a 5 estrelas estilo iFood)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.avaliacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id text NOT NULL UNIQUE,
  anuncio_id text NOT NULL,
  vendedor_id uuid NOT NULL,
  comprador_id uuid NOT NULL,
  nota integer NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.avaliacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "avaliacoes_select_public" ON public.avaliacoes;
CREATE POLICY "avaliacoes_select_public" ON public.avaliacoes
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "avaliacoes_admin_manage" ON public.avaliacoes;
CREATE POLICY "avaliacoes_admin_manage" ON public.avaliacoes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. RPC: SALVAR PERFIL DE LOJA / LUTHIER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.salvar_minha_loja(
  p_nome_loja text,
  p_tipo_loja text DEFAULT 'Músico Verificado',
  p_cidade text DEFAULT NULL,
  p_bairro text DEFAULT NULL,
  p_bio text DEFAULT NULL,
  p_tempo_estimado text DEFAULT '30–60 min',
  p_aceita_entrega boolean DEFAULT true,
  p_taxa_entrega numeric DEFAULT 0,
  p_aberta boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_nome text := trim(coalesce(p_nome_loja, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;
  IF length(v_nome) < 2 THEN
    RAISE EXCEPTION 'Informe o nome da sua loja ou perfil musical.';
  END IF;

  INSERT INTO public.lojas_vendedores (
    user_id, nome_loja, tipo_loja, cidade, bairro, bio,
    tempo_estimado, aceita_entrega, taxa_entrega, aberta, updated_at
  )
  VALUES (
    v_uid, v_nome, coalesce(nullif(trim(p_tipo_loja), ''), 'Músico Verificado'),
    nullif(trim(coalesce(p_cidade, '')), ''),
    nullif(trim(coalesce(p_bairro, '')), ''),
    nullif(trim(coalesce(p_bio, '')), ''),
    coalesce(nullif(trim(p_tempo_estimado), ''), '30–60 min'),
    coalesce(p_aceita_entrega, true),
    greatest(0, round(coalesce(p_taxa_entrega, 0)::numeric, 2)),
    coalesce(p_aberta, true),
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    nome_loja = EXCLUDED.nome_loja,
    tipo_loja = EXCLUDED.tipo_loja,
    cidade = EXCLUDED.cidade,
    bairro = EXCLUDED.bairro,
    bio = EXCLUDED.bio,
    tempo_estimado = EXCLUDED.tempo_estimado,
    aceita_entrega = EXCLUDED.aceita_entrega,
    taxa_entrega = EXCLUDED.taxa_entrega,
    aberta = EXCLUDED.aberta,
    updated_at = now();

  RETURN jsonb_build_object('ok', true, 'nome_loja', v_nome);
END;
$$;

GRANT EXECUTE ON FUNCTION public.salvar_minha_loja(text, text, text, text, text, text, boolean, numeric, boolean) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC: CRIAR PEDIDO ESTILO IFOOD (Checkout completo + Escrow 5% + PIN)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.criar_pedido_clave(
  p_anuncio_id text,
  p_tipo_entrega text DEFAULT 'retirada',
  p_endereco_entrega text DEFAULT NULL,
  p_metodo_pagamento text DEFAULT 'pix',
  p_observacoes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_anuncio record;
  v_loja record;
  v_vendedor uuid;
  v_preco numeric;
  v_frete numeric := 0;
  v_total numeric;
  v_taxa numeric;
  v_liquido numeric;
  v_tipo text;
  v_pag text;
  v_bytes bytea;
  v_pin text;
  v_pedido_id text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  v_tipo := CASE WHEN lower(coalesce(p_tipo_entrega, 'retirada')) = 'entrega' THEN 'entrega' ELSE 'retirada' END;
  v_pag := CASE WHEN lower(coalesce(p_metodo_pagamento, 'pix')) IN ('pix', 'cartao') THEN lower(p_metodo_pagamento) ELSE 'pix' END;

  IF v_tipo = 'entrega' AND length(trim(coalesce(p_endereco_entrega, ''))) < 6 THEN
    RAISE EXCEPTION 'Informe o endereço completo para entrega.';
  END IF;

  SELECT *
    INTO v_anuncio
    FROM public.anuncios
   WHERE id::text = p_anuncio_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Instrumento não encontrado.';
  END IF;

  IF lower(coalesce(v_anuncio.status, 'ativo')) <> 'ativo' THEN
    RAISE EXCEPTION 'Este instrumento já está reservado ou indisponível.';
  END IF;

  v_vendedor := coalesce(v_anuncio.vendedor_id, v_anuncio.owner_id);
  IF v_vendedor IS NULL THEN
    RAISE EXCEPTION 'Anúncio sem vendedor associado.';
  END IF;

  IF v_vendedor = v_uid THEN
    RAISE EXCEPTION 'Você não pode comprar o seu próprio instrumento.';
  END IF;

  SELECT * INTO v_loja FROM public.lojas_vendedores WHERE user_id = v_vendedor;
  IF FOUND AND v_loja.aberta = false THEN
    RAISE EXCEPTION 'Esta loja está fechada para novos pedidos no momento.';
  END IF;

  v_preco := round(coalesce(v_anuncio.preco, 0)::numeric, 2);
  IF v_preco < 10 THEN
    RAISE EXCEPTION 'Preço do instrumento inválido.';
  END IF;

  IF v_tipo = 'entrega' THEN
    v_frete := greatest(0, round(coalesce(v_anuncio.taxa_entrega, v_loja.taxa_entrega, 0)::numeric, 2));
  END IF;

  v_taxa := round(v_preco * 0.05, 2);
  v_total := round(v_preco + v_frete, 2);
  v_liquido := round(v_preco - v_taxa + v_frete, 2);

  v_bytes := extensions.gen_random_bytes(2);
  v_pin := lpad((((get_byte(v_bytes, 0) * 256 + get_byte(v_bytes, 1)) % 9000) + 1000)::text, 4, '0');

  INSERT INTO public.pedidos_escrow (
    anuncio_id,
    comprador_id,
    vendedor_id,
    valor_total,
    valor_instrumento,
    taxa_chave,
    taxa_escrow,
    valor_liquido,
    taxa_entrega,
    tipo_entrega,
    endereco_entrega,
    metodo_pagamento,
    observacoes,
    pin_entrega,
    status
  )
  VALUES (
    v_anuncio.id,
    v_uid,
    v_vendedor,
    v_total,
    v_preco,
    v_taxa,
    v_taxa,
    v_liquido,
    v_frete,
    v_tipo,
    nullif(trim(coalesce(p_endereco_entrega, '')), ''),
    v_pag,
    nullif(trim(coalesce(p_observacoes, '')), ''),
    v_pin,
    'aguardando_confirmacao'
  )
  RETURNING id::text INTO v_pedido_id;

  UPDATE public.anuncios
     SET status = 'reservado'
   WHERE id = v_anuncio.id;

  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'anuncio_id', v_anuncio.id::text,
    'valor_instrumento', v_preco,
    'taxa_entrega', v_frete,
    'valor_total', v_total,
    'taxa_chave', v_taxa,
    'valor_liquido', v_liquido,
    'tipo_entrega', v_tipo,
    'metodo_pagamento', v_pag,
    'pin_entrega', v_pin,
    'status', 'aguardando_confirmacao'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_pedido_clave(text, text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. RPC: LISTAR PEDIDOS COMPLETOS DO USUÁRIO (SEM VAZAR PIN PARA VENDEDOR)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.obter_pedidos_clave()
RETURNS TABLE (
  id text,
  anuncio_id text,
  comprador_id uuid,
  vendedor_id uuid,
  valor_instrumento numeric,
  taxa_entrega numeric,
  valor_total numeric,
  taxa_chave numeric,
  valor_liquido numeric,
  tipo_entrega text,
  endereco_entrega text,
  metodo_pagamento text,
  observacoes text,
  pin_entrega text,
  status text,
  motivo_cancelamento text,
  ja_avaliado boolean,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT
    p.id::text AS id,
    p.anuncio_id::text AS anuncio_id,
    p.comprador_id,
    p.vendedor_id,
    coalesce(p.valor_instrumento, p.valor_total, 0) AS valor_instrumento,
    coalesce(p.taxa_entrega, 0) AS taxa_entrega,
    coalesce(p.valor_total, p.valor_instrumento, 0) AS valor_total,
    coalesce(p.taxa_chave, p.taxa_escrow, round(coalesce(p.valor_instrumento, p.valor_total, 0) * 0.05, 2)) AS taxa_chave,
    coalesce(p.valor_liquido, 0) AS valor_liquido,
    coalesce(p.tipo_entrega, 'retirada') AS tipo_entrega,
    p.endereco_entrega,
    coalesce(p.metodo_pagamento, 'pix') AS metodo_pagamento,
    p.observacoes,
    CASE
      WHEN p.comprador_id = auth.uid() THEN p.pin_entrega
      ELSE NULL
    END AS pin_entrega,
    coalesce(p.status, 'aguardando_confirmacao') AS status,
    p.motivo_cancelamento,
    EXISTS (SELECT 1 FROM public.avaliacoes av WHERE av.pedido_id = p.id::text) AS ja_avaliado,
    p.created_at
  FROM public.pedidos_escrow p
  WHERE auth.uid() IS NOT NULL
    AND (p.comprador_id = auth.uid() OR p.vendedor_id = auth.uid())
  ORDER BY p.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.obter_pedidos_clave() TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. RPC: AVANÇAR STATUS DO PEDIDO (GESTOR DO PARCEIRO ESTILO IFOOD)
--    aguardando_confirmacao -> confirmado -> em_entrega
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.avancar_status_pedido(p_pedido_id text, p_novo_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pedido record;
  v_atual text;
  v_destino text := lower(trim(coalesce(p_novo_status, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF v_destino NOT IN ('confirmado', 'em_entrega') THEN
    RAISE EXCEPTION 'Status de destino inválido. Para concluir use validar_pin_escrow().';
  END IF;

  SELECT *
    INTO v_pedido
    FROM public.pedidos_escrow
   WHERE id::text = p_pedido_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  IF v_pedido.vendedor_id <> v_uid THEN
    RAISE EXCEPTION 'Apenas a loja/vendedor pode avançar este pedido.';
  END IF;

  v_atual := lower(coalesce(v_pedido.status, 'aguardando_confirmacao'));

  IF v_destino = 'confirmado' AND v_atual NOT IN ('aguardando_confirmacao', 'em_escrow') THEN
    RAISE EXCEPTION 'Este pedido não está aguardando confirmação.';
  END IF;

  IF v_destino = 'em_entrega' AND v_atual NOT IN ('confirmado', 'em_escrow', 'aguardando_confirmacao') THEN
    RAISE EXCEPTION 'Não é possível marcar este pedido como pronto/em entrega.';
  END IF;

  UPDATE public.pedidos_escrow
     SET status = v_destino,
         confirmado_em = CASE WHEN v_destino = 'confirmado' THEN coalesce(confirmado_em, now()) ELSE confirmado_em END,
         em_entrega_em = CASE WHEN v_destino = 'em_entrega' THEN now() ELSE em_entrega_em END
   WHERE id = v_pedido.id;

  RETURN jsonb_build_object('ok', true, 'status', v_destino);
END;
$$;

GRANT EXECUTE ON FUNCTION public.avancar_status_pedido(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. RPC: CANCELAR PEDIDO (Comprador antes de sair p/ entrega ou Vendedor)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancelar_pedido_escrow(p_pedido_id text, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pedido record;
  v_atual text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT *
    INTO v_pedido
    FROM public.pedidos_escrow
   WHERE id::text = p_pedido_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  IF v_pedido.comprador_id <> v_uid AND v_pedido.vendedor_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Sem permissão para cancelar este pedido.';
  END IF;

  v_atual := lower(coalesce(v_pedido.status, 'aguardando_confirmacao'));
  IF v_atual IN ('concluido', 'cancelado') THEN
    RAISE EXCEPTION 'Este pedido já foi finalizado.';
  END IF;

  -- Igual no iFood: comprador só cancela livremente antes de sair para entrega
  IF v_pedido.comprador_id = v_uid AND v_atual = 'em_entrega' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'O pedido já está pronto/em entrega. Combine diretamente ou acione o suporte.';
  END IF;

  UPDATE public.pedidos_escrow
     SET status = 'cancelado',
         cancelado_em = now(),
         motivo_cancelamento = nullif(trim(coalesce(p_motivo, '')), '')
   WHERE id = v_pedido.id;

  UPDATE public.anuncios
     SET status = 'ativo'
   WHERE id = v_pedido.anuncio_id AND status = 'reservado';

  RETURN jsonb_build_object('ok', true, 'status', 'cancelado');
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancelar_pedido_escrow(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. ATUALIZAR validar_pin_escrow PARA ACEITAR NOVOS STATUS ATIVOS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validar_pin_escrow(p_pedido_id text, p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pedido record;
  v_atual text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF p_pin IS NULL OR trim(p_pin) !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Informe um PIN válido de 4 dígitos.';
  END IF;

  SELECT *
    INTO v_pedido
    FROM public.pedidos_escrow
   WHERE id::text = p_pedido_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  IF v_pedido.vendedor_id <> v_uid THEN
    RAISE EXCEPTION 'Apenas a loja/vendedor pode validar o PIN de entrega.';
  END IF;

  v_atual := lower(coalesce(v_pedido.status, 'em_escrow'));
  IF v_atual NOT IN ('em_escrow', 'aguardando_confirmacao', 'confirmado', 'em_entrega') THEN
    RAISE EXCEPTION 'Este pedido não está mais em andamento.';
  END IF;

  IF coalesce(v_pedido.pin_entrega, '') <> trim(p_pin) THEN
    RAISE EXCEPTION 'Código PIN incorreto. Confira os 4 dígitos com o comprador.';
  END IF;

  UPDATE public.pedidos_escrow
     SET status = 'concluido',
         concluido_em = now()
   WHERE id = v_pedido.id;

  UPDATE public.anuncios
     SET status = 'vendido'
   WHERE id = v_pedido.anuncio_id;

  RETURN jsonb_build_object('ok', true, 'status', 'concluido');
END;
$$;

GRANT EXECUTE ON FUNCTION public.validar_pin_escrow(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. RPC: AVALIAR PEDIDO CONCLUÍDO (1 a 5 estrelas estilo iFood)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.avaliar_pedido(p_pedido_id text, p_nota integer, p_comentario text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pedido record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF p_nota IS NULL OR p_nota < 1 OR p_nota > 5 THEN
    RAISE EXCEPTION 'Escolha uma nota entre 1 e 5 estrelas.';
  END IF;

  SELECT *
    INTO v_pedido
    FROM public.pedidos_escrow
   WHERE id::text = p_pedido_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  IF v_pedido.comprador_id <> v_uid THEN
    RAISE EXCEPTION 'Apenas o comprador pode avaliar este pedido.';
  END IF;

  IF lower(coalesce(v_pedido.status, '')) <> 'concluido' THEN
    RAISE EXCEPTION 'Você só pode avaliar depois que a entrega for concluída.';
  END IF;

  INSERT INTO public.avaliacoes (pedido_id, anuncio_id, vendedor_id, comprador_id, nota, comentario)
  VALUES (
    v_pedido.id::text,
    v_pedido.anuncio_id::text,
    v_pedido.vendedor_id,
    v_uid,
    p_nota,
    nullif(trim(coalesce(p_comentario, '')), '')
  )
  ON CONFLICT (pedido_id) DO UPDATE SET
    nota = EXCLUDED.nota,
    comentario = EXCLUDED.comentario;

  RETURN jsonb_build_object('ok', true, 'nota', p_nota);
END;
$$;

GRANT EXECUTE ON FUNCTION public.avaliar_pedido(text, integer, text) TO authenticated;
