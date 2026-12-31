-- ============================================================================
-- CLV · Clave — Pacote Completo Estilo iFood
-- Chat em tempo real no pedido, Cupons reais, Clube CLV, Endereços salvos,
-- Agendamento de entrega/retirada, Central de Notificações e Super Luthier.
-- ============================================================================
-- Execute uma única vez no SQL Editor do Supabase (idempotente).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. EVOLUÇÃO DA TABELA pedidos_escrow (cupom, desconto, agendamento)
-- ----------------------------------------------------------------------------
ALTER TABLE public.pedidos_escrow
  ADD COLUMN IF NOT EXISTS cupom_codigo text,
  ADD COLUMN IF NOT EXISTS desconto_valor numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS agendamento_texto text,
  ADD COLUMN IF NOT EXISTS itens_resumo jsonb;

-- ----------------------------------------------------------------------------
-- 2. CHAT EM TEMPO REAL DO PEDIDO (comprador <-> vendedor)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mensagens_pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id text NOT NULL,
  remetente_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  remetente_papel text NOT NULL CHECK (remetente_papel IN ('comprador', 'vendedor')),
  mensagem text NOT NULL,
  lida boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mensagens_pedido_pid ON public.mensagens_pedido (pedido_id, created_at);

ALTER TABLE public.mensagens_pedido ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mensagens_pedido_select ON public.mensagens_pedido;
CREATE POLICY mensagens_pedido_select ON public.mensagens_pedido
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.pedidos_escrow p
      WHERE p.id::text = pedido_id
        AND (p.comprador_id = auth.uid() OR p.vendedor_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS mensagens_pedido_insert ON public.mensagens_pedido;
CREATE POLICY mensagens_pedido_insert ON public.mensagens_pedido
  FOR INSERT TO authenticated
  WITH CHECK (
    remetente_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.pedidos_escrow p
      WHERE p.id::text = pedido_id
        AND (p.comprador_id = auth.uid() OR p.vendedor_id = auth.uid())
    )
  );

-- ----------------------------------------------------------------------------
-- 3. CUPONS DE DESCONTO (ESTILO IFOOD CUPONS + GESTÃO ADMIN)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cupons (
  codigo text PRIMARY KEY,
  titulo text NOT NULL,
  descricao text,
  tipo text NOT NULL CHECK (tipo IN ('percentual', 'fixo', 'frete_gratis')),
  valor numeric NOT NULL DEFAULT 0 CHECK (valor >= 0),
  valor_minimo numeric NOT NULL DEFAULT 0 CHECK (valor_minimo >= 0),
  max_desconto numeric,
  somente_clube boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  expira_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cupons_public_select ON public.cupons;
CREATE POLICY cupons_public_select ON public.cupons
  FOR SELECT USING (ativo = true OR public.is_admin());

DROP POLICY IF EXISTS cupons_admin_write ON public.cupons;
CREATE POLICY cupons_admin_write ON public.cupons
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.cupons (codigo, titulo, descricao, tipo, valor, valor_minimo, max_desconto, somente_clube, ativo)
VALUES
  ('CLAVE50', 'R$ 50 OFF em instrumentos', 'Válido em pedidos acima de R$ 500 com CLV Pay', 'fixo', 50, 500, 50, false, true),
  ('BEMVINDO10', '10% OFF na compra protegida', 'Desconto de 10% (limite de R$ 150) em qualquer instrumento', 'percentual', 10, 100, 150, false, true),
  ('FRETEGRATIS', 'Entrega Protegida Grátis', 'Zera o frete da Entrega Protegida Clave com PIN', 'frete_gratis', 0, 0, NULL, false, true),
  ('CLUBE100', 'R$ 100 OFF · Exclusivo Clube CLV', 'Benefício exclusivo de membros Clube CLV acima de R$ 800', 'fixo', 100, 800, 100, true, true)
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. CLUBE CLV (EQUIVALENTE AO CLUBE IFOOD)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clube_assinaturas (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plano text NOT NULL DEFAULT 'Clube CLV · 30 dias grátis',
  ativo boolean NOT NULL DEFAULT true,
  cupons_restantes integer NOT NULL DEFAULT 3,
  renovacao_em timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.clube_assinaturas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clube_self_select ON public.clube_assinaturas;
CREATE POLICY clube_self_select ON public.clube_assinaturas
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. MÚLTIPLOS ENDEREÇOS SALVOS (CASA, ESTÚDIO, TRABALHO)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enderecos_usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  apelido text NOT NULL DEFAULT 'Casa',
  logradouro text NOT NULL,
  numero text,
  bairro text,
  cidade text NOT NULL,
  uf text,
  complemento text,
  principal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enderecos_usuario_uid ON public.enderecos_usuario (user_id);

ALTER TABLE public.enderecos_usuario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS enderecos_self_all ON public.enderecos_usuario;
CREATE POLICY enderecos_self_all ON public.enderecos_usuario
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 6. CENTRAL DE NOTIFICAÇÕES (SININHO COM HISTÓRICO REAL)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'pedido',
  titulo text NOT NULL,
  mensagem text NOT NULL,
  pedido_id text,
  lida boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_uid ON public.notificacoes (user_id, created_at DESC);

ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notificacoes_self_select ON public.notificacoes;
CREATE POLICY notificacoes_self_select ON public.notificacoes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notificacoes_self_update ON public.notificacoes;
CREATE POLICY notificacoes_self_update ON public.notificacoes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 7. LOJAS FAVORITAS (SEGUIR LUTHIERS & LOJAS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lojas_favoritas (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vendedor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, vendedor_id)
);

ALTER TABLE public.lojas_favoritas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lojas_favoritas_self_all ON public.lojas_favoritas;
CREATE POLICY lojas_favoritas_self_all ON public.lojas_favoritas
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 8. RPC: ATIVAR / PAUSAR CLUBE CLV
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ativar_clube_clv(p_ativo boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.clube_assinaturas%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Faça login para gerenciar o Clube CLV.';
  END IF;

  INSERT INTO public.clube_assinaturas (user_id, ativo, cupons_restantes, renovacao_em)
  VALUES (v_uid, coalesce(p_ativo, true), 3, now() + interval '30 days')
  ON CONFLICT (user_id) DO UPDATE SET
    ativo = coalesce(p_ativo, true),
    cupons_restantes = CASE WHEN coalesce(p_ativo, true) THEN greatest(public.clube_assinaturas.cupons_restantes, 3) ELSE public.clube_assinaturas.cupons_restantes END,
    renovacao_em = CASE WHEN coalesce(p_ativo, true) THEN now() + interval '30 days' ELSE public.clube_assinaturas.renovacao_em END
  RETURNING * INTO v_row;

  IF v_row.ativo THEN
    INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem)
    VALUES (v_uid, 'clube', 'Bem-vindo ao Clube CLV!', 'Entrega Protegida grátis e cupom exclusivo CLUBE100 liberados por 30 dias.');
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.ativar_clube_clv(boolean) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. RPC: VALIDAR CUPOM (SERVIDOR)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validar_cupom(
  p_codigo text,
  p_subtotal numeric,
  p_frete numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_codigo, '')));
  v_cupom record;
  v_is_clube boolean := false;
  v_desc numeric := 0;
  v_frete_gratis boolean := false;
BEGIN
  IF v_code = '' THEN
    RETURN jsonb_build_object('valido', false, 'motivo', 'Digite o código do cupom.');
  END IF;

  SELECT * INTO v_cupom FROM public.cupons WHERE upper(codigo) = v_code AND ativo = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valido', false, 'motivo', 'Cupom não encontrado ou expirado.');
  END IF;

  IF v_cupom.expira_em IS NOT NULL AND v_cupom.expira_em < now() THEN
    RETURN jsonb_build_object('valido', false, 'motivo', 'Este cupom já expirou.');
  END IF;

  IF coalesce(p_subtotal, 0) < coalesce(v_cupom.valor_minimo, 0) THEN
    RETURN jsonb_build_object(
      'valido', false,
      'motivo', format('Pedido mínimo de R$ %s para usar %s.', trim(to_char(v_cupom.valor_minimo, '9999990D00')), v_cupom.codigo)
    );
  END IF;

  IF v_cupom.somente_clube THEN
    IF v_uid IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.clube_assinaturas
        WHERE user_id = v_uid AND ativo = true AND renovacao_em >= now()
      ) INTO v_is_clube;
    END IF;
    IF NOT v_is_clube THEN
      RETURN jsonb_build_object('valido', false, 'motivo', 'Cupom exclusivo para assinantes do Clube CLV (ative 30 dias grátis!).');
    END IF;
  END IF;

  IF v_cupom.tipo = 'percentual' THEN
    v_desc := round(coalesce(p_subtotal, 0) * (v_cupom.valor / 100.0), 2);
    IF v_cupom.max_desconto IS NOT NULL THEN
      v_desc := least(v_desc, v_cupom.max_desconto);
    END IF;
  ELSIF v_cupom.tipo = 'fixo' THEN
    v_desc := least(coalesce(p_subtotal, 0), v_cupom.valor);
  ELSIF v_cupom.tipo = 'frete_gratis' THEN
    v_frete_gratis := true;
    v_desc := greatest(0, coalesce(p_frete, 0));
  END IF;

  RETURN jsonb_build_object(
    'valido', true,
    'codigo', v_cupom.codigo,
    'titulo', v_cupom.titulo,
    'tipo', v_cupom.tipo,
    'desconto', round(v_desc, 2),
    'frete_gratis', v_frete_gratis
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validar_cupom(text, numeric, numeric) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 10. RPC: CRIAR PEDIDO COMPLETO ESTILO IFOOD (cupom + Clube CLV + agendamento + notificação)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.criar_pedido_ifood_completo(
  p_anuncio_id text,
  p_tipo_entrega text DEFAULT 'retirada',
  p_endereco_entrega text DEFAULT NULL,
  p_metodo_pagamento text DEFAULT 'pix',
  p_observacoes text DEFAULT NULL,
  p_cupom_codigo text DEFAULT NULL,
  p_agendamento_texto text DEFAULT NULL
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
  v_is_clube boolean := false;
  v_cupom_res jsonb;
  v_cupom_aplicado text := NULL;
  v_desconto numeric := 0;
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

  SELECT * INTO v_anuncio FROM public.anuncios WHERE id::text = p_anuncio_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Instrumento não encontrado.'; END IF;
  IF lower(coalesce(v_anuncio.status, 'ativo')) <> 'ativo' THEN
    RAISE EXCEPTION 'Este instrumento já está reservado ou indisponível.';
  END IF;

  v_vendedor := coalesce(v_anuncio.vendedor_id, v_anuncio.owner_id);
  IF v_vendedor IS NULL THEN RAISE EXCEPTION 'Anúncio sem vendedor associado.'; END IF;
  IF v_vendedor = v_uid THEN RAISE EXCEPTION 'Você não pode comprar o seu próprio instrumento.'; END IF;

  SELECT * INTO v_loja FROM public.lojas_vendedores WHERE user_id = v_vendedor;
  IF FOUND AND v_loja.aberta = false THEN
    RAISE EXCEPTION 'Esta loja está fechada para novos pedidos no momento.';
  END IF;

  v_preco := round(coalesce(v_anuncio.preco, 0)::numeric, 2);
  IF v_preco < 10 THEN RAISE EXCEPTION 'Preço do instrumento inválido.'; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.clube_assinaturas
    WHERE user_id = v_uid AND ativo = true AND renovacao_em >= now()
  ) INTO v_is_clube;

  IF v_tipo = 'entrega' THEN
    v_frete := greatest(0, round(coalesce(v_anuncio.taxa_entrega, v_loja.taxa_entrega, 0)::numeric, 2));
    IF v_is_clube THEN
      v_frete := 0;
    END IF;
  END IF;

  IF length(trim(coalesce(p_cupom_codigo, ''))) > 0 THEN
    v_cupom_res := public.validar_cupom(p_cupom_codigo, v_preco, v_frete);
    IF coalesce((v_cupom_res->>'valido')::boolean, false) THEN
      v_cupom_aplicado := v_cupom_res->>'codigo';
      IF coalesce((v_cupom_res->>'frete_gratis')::boolean, false) THEN
        v_frete := 0;
      ELSE
        v_desconto := least(v_preco, coalesce((v_cupom_res->>'desconto')::numeric, 0));
      END IF;
    ELSE
      RAISE EXCEPTION '%', coalesce(v_cupom_res->>'motivo', 'Cupom inválido.');
    END IF;
  END IF;

  v_taxa := round(v_preco * 0.05, 2);
  v_total := greatest(1, round(v_preco + v_frete - v_desconto, 2));
  v_liquido := round(v_preco - v_taxa + v_frete, 2);

  v_bytes := extensions.gen_random_bytes(2);
  v_pin := lpad((((get_byte(v_bytes, 0) * 256 + get_byte(v_bytes, 1)) % 9000) + 1000)::text, 4, '0');

  INSERT INTO public.pedidos_escrow (
    anuncio_id, comprador_id, vendedor_id,
    valor_total, valor_instrumento, taxa_chave, taxa_escrow, valor_liquido, taxa_entrega,
    tipo_entrega, endereco_entrega, metodo_pagamento, observacoes,
    cupom_codigo, desconto_valor, agendamento_texto,
    pin_entrega, status
  )
  VALUES (
    v_anuncio.id, v_uid, v_vendedor,
    v_total, v_preco, v_taxa, v_taxa, v_liquido, v_frete,
    v_tipo, nullif(trim(coalesce(p_endereco_entrega, '')), ''), v_pag, nullif(trim(coalesce(p_observacoes, '')), ''),
    v_cupom_aplicado, v_desconto, nullif(trim(coalesce(p_agendamento_texto, '')), ''),
    v_pin, 'aguardando_confirmacao'
  )
  RETURNING id::text INTO v_pedido_id;

  UPDATE public.anuncios SET status = 'reservado' WHERE id = v_anuncio.id;

  -- Notificação em tempo real para o vendedor e confirmação para o comprador
  INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, pedido_id)
  VALUES
    (v_vendedor, 'pedido', 'Novo pedido recebido!', format('Você recebeu um pedido para "%s". Aceite no Gestor de Pedidos.', coalesce(v_anuncio.titulo, 'Instrumento')), v_pedido_id),
    (v_uid, 'pedido', 'Pedido enviado para a loja', format('Pedido criado para "%s". Seu código PIN de entrega já está protegido na aba Pedidos.', coalesce(v_anuncio.titulo, 'Instrumento')), v_pedido_id);

  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'anuncio_id', v_anuncio.id::text,
    'valor_instrumento', v_preco,
    'taxa_entrega', v_frete,
    'cupom_codigo', v_cupom_aplicado,
    'desconto_valor', v_desconto,
    'agendamento_texto', nullif(trim(coalesce(p_agendamento_texto, '')), ''),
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

GRANT EXECUTE ON FUNCTION public.criar_pedido_ifood_completo(text, text, text, text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. RPC: LISTAR PEDIDOS COMPLETOS COM CUPOM, AGENDAMENTO E CHAT NÃO LIDO
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.obter_pedidos_ifood()
RETURNS TABLE (
  id text,
  anuncio_id text,
  comprador_id uuid,
  vendedor_id uuid,
  valor_instrumento numeric,
  taxa_entrega numeric,
  desconto_valor numeric,
  cupom_codigo text,
  valor_total numeric,
  taxa_chave numeric,
  valor_liquido numeric,
  tipo_entrega text,
  endereco_entrega text,
  metodo_pagamento text,
  observacoes text,
  agendamento_texto text,
  pin_entrega text,
  status text,
  motivo_cancelamento text,
  ja_avaliado boolean,
  mensagens_nao_lidas integer,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id::text AS id,
    p.anuncio_id::text AS anuncio_id,
    p.comprador_id,
    p.vendedor_id,
    coalesce(p.valor_instrumento, p.valor_total, 0) AS valor_instrumento,
    coalesce(p.taxa_entrega, 0) AS taxa_entrega,
    coalesce(p.desconto_valor, 0) AS desconto_valor,
    p.cupom_codigo,
    coalesce(p.valor_total, p.valor_instrumento, 0) AS valor_total,
    coalesce(p.taxa_chave, p.taxa_escrow, round(coalesce(p.valor_instrumento, p.valor_total, 0) * 0.05, 2)) AS taxa_chave,
    coalesce(p.valor_liquido, 0) AS valor_liquido,
    coalesce(p.tipo_entrega, 'retirada') AS tipo_entrega,
    p.endereco_entrega,
    coalesce(p.metodo_pagamento, 'pix') AS metodo_pagamento,
    p.observacoes,
    p.agendamento_texto,
    CASE WHEN p.comprador_id = auth.uid() THEN p.pin_entrega ELSE NULL END AS pin_entrega,
    coalesce(p.status, 'aguardando_confirmacao') AS status,
    p.motivo_cancelamento,
    EXISTS (SELECT 1 FROM public.avaliacoes av WHERE av.pedido_id = p.id::text) AS ja_avaliado,
    (
      SELECT count(*)::integer FROM public.mensagens_pedido m
      WHERE m.pedido_id = p.id::text AND m.remetente_id <> auth.uid() AND m.lida = false
    ) AS mensagens_nao_lidas,
    p.created_at
  FROM public.pedidos_escrow p
  WHERE auth.uid() IS NOT NULL
    AND (p.comprador_id = auth.uid() OR p.vendedor_id = auth.uid())
  ORDER BY p.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.obter_pedidos_ifood() TO authenticated;

-- ----------------------------------------------------------------------------
-- 12. RPCs: CHAT DO PEDIDO (ENVIAR & LER) + NOTIFICAÇÕES
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enviar_mensagem_pedido(
  p_pedido_id text,
  p_mensagem text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pedido record;
  v_papel text;
  v_destinatario uuid;
  v_txt text := trim(coalesce(p_mensagem, ''));
  v_row public.mensagens_pedido%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Faça login para conversar no pedido.'; END IF;
  IF length(v_txt) < 1 OR length(v_txt) > 1000 THEN
    RAISE EXCEPTION 'Digite uma mensagem entre 1 e 1000 caracteres.';
  END IF;

  SELECT * INTO v_pedido FROM public.pedidos_escrow WHERE id::text = p_pedido_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;

  IF v_pedido.comprador_id = v_uid THEN
    v_papel := 'comprador';
    v_destinatario := v_pedido.vendedor_id;
  ELSIF v_pedido.vendedor_id = v_uid THEN
    v_papel := 'vendedor';
    v_destinatario := v_pedido.comprador_id;
  ELSE
    RAISE EXCEPTION 'Sem permissão para acessar o chat deste pedido.';
  END IF;

  INSERT INTO public.mensagens_pedido (pedido_id, remetente_id, remetente_papel, mensagem)
  VALUES (p_pedido_id, v_uid, v_papel, v_txt)
  RETURNING * INTO v_row;

  INSERT INTO public.notificacoes (user_id, tipo, titulo, mensagem, pedido_id)
  VALUES (
    v_destinatario,
    'chat',
    CASE WHEN v_papel = 'comprador' THEN 'Nova mensagem do comprador' ELSE 'Nova mensagem da loja' END,
    left(v_txt, 140),
    p_pedido_id
  );

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.enviar_mensagem_pedido(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.obter_mensagens_pedido(p_pedido_id text)
RETURNS SETOF public.mensagens_pedido
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Autenticação obrigatória.'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.pedidos_escrow p
    WHERE p.id::text = p_pedido_id
      AND (p.comprador_id = v_uid OR p.vendedor_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'Sem permissão para ler este chat.';
  END IF;

  UPDATE public.mensagens_pedido
     SET lida = true
   WHERE pedido_id = p_pedido_id
     AND remetente_id <> v_uid
     AND lida = false;

  RETURN QUERY
  SELECT * FROM public.mensagens_pedido
   WHERE pedido_id = p_pedido_id
   ORDER BY created_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.obter_mensagens_pedido(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.marcar_notificacoes_lidas()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.notificacoes
     SET lida = true
   WHERE user_id = auth.uid()
     AND lida = false;
$$;

GRANT EXECUTE ON FUNCTION public.marcar_notificacoes_lidas() TO authenticated;

-- ----------------------------------------------------------------------------
-- 13. ATUALIZAR excluir_minha_conta() PARA COBRIR TODOS OS STATUS ATIVOS
-- ----------------------------------------------------------------------------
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
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Faça login para excluir sua conta.'; END IF;

  SELECT count(*) INTO v_em_andamento
    FROM public.pedidos_escrow
   WHERE (comprador_id = v_uid OR vendedor_id = v_uid)
     AND status IN ('aguardando_confirmacao', 'confirmado', 'em_entrega', 'pago_em_custodia', 'em_preparacao', 'saiu_para_entrega');

  IF v_em_andamento > 0 THEN
    RAISE EXCEPTION 'Você possui % pedido(s) em andamento no CLV Pay. Conclua ou cancele antes de excluir sua conta.', v_em_andamento;
  END IF;

  DELETE FROM public.ofertas WHERE comprador_id = v_uid;
  DELETE FROM public.anuncios WHERE vendedor_id = v_uid OR owner_id = v_uid;
  DELETE FROM public.lojas_vendedores WHERE user_id = v_uid;
  DELETE FROM public.admins WHERE user_id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_minha_conta() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.excluir_minha_conta() TO authenticated;

-- ----------------------------------------------------------------------------
-- 14. HABILITAR SUPABASE REALTIME NO CHAT E NOTIFICAÇÕES
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.mensagens_pedido;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notificacoes;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL;
END $$;
