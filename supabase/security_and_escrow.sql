-- ============================================================================
-- CLV · Clave — Segurança, RLS e RPCs de Escrow no Servidor (Supabase)
-- ============================================================================
-- Como aplicar:
--   1. Abra o painel do seu projeto no Supabase -> SQL Editor.
--   2. Cole todo este arquivo.
--   3. Na seção "1. ADMINISTRADORES", substitua os e-mails de exemplo pelos
--      e-mails reais dos administradores do painel clv-admin.html.
--   4. Clique em RUN.
--
-- Este script é idempotente (pode ser executado novamente com segurança).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. ADMINISTRADORES (controle no servidor — nunca exposto no front-end)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admins (
  email text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

-- Nenhuma política de leitura/escrita pública: apenas SQL Editor / service_role
REVOKE ALL ON TABLE public.admins FROM anon, authenticated;

-- >>> SUBSTITUA PELOS E-MAILS DOS ADMINISTRADORES ANTES DE EXECUTAR <<<
INSERT INTO public.admins (email) VALUES
  ('seu-admin@exemplo.com')
ON CONFLICT (email) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins a
    WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. GARANTIR COLUNAS ESPERADAS NAS TABELAS EXISTENTES
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.anuncios
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'ativo';

ALTER TABLE IF EXISTS public.pedidos_escrow
  ADD COLUMN IF NOT EXISTS valor_total numeric,
  ADD COLUMN IF NOT EXISTS valor_instrumento numeric,
  ADD COLUMN IF NOT EXISTS taxa_chave numeric,
  ADD COLUMN IF NOT EXISTS taxa_escrow numeric,
  ADD COLUMN IF NOT EXISTS valor_liquido numeric,
  ADD COLUMN IF NOT EXISTS pin_entrega text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'em_escrow';

ALTER TABLE IF EXISTS public.ofertas
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'pendente';

-- ----------------------------------------------------------------------------
-- 3. FUNÇÕES RPC SEGURAS (ESCROW + PIN + OFERTAS)
-- ----------------------------------------------------------------------------

-- 3.1 Criar pedido Escrow no servidor:
--     - Busca preço real no banco (impede adulteração pelo cliente)
--     - Impede auto-reserva e reserva duplicada
--     - Gera PIN de 4 dígitos criptograficamente seguro
--     - Marca o anúncio como 'reservado'
CREATE OR REPLACE FUNCTION public.criar_pedido_escrow(p_anuncio_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_anuncio record;
  v_vendedor uuid;
  v_preco numeric;
  v_taxa numeric;
  v_liquido numeric;
  v_bytes bytea;
  v_pin text;
  v_pedido_id text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT *
    INTO v_anuncio
    FROM public.anuncios
   WHERE id::text = p_anuncio_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anúncio não encontrado.';
  END IF;

  IF lower(coalesce(v_anuncio.status, 'ativo')) <> 'ativo' THEN
    RAISE EXCEPTION 'Este instrumento não está mais disponível para reserva.';
  END IF;

  v_vendedor := coalesce(v_anuncio.vendedor_id, v_anuncio.owner_id);
  IF v_vendedor IS NULL THEN
    RAISE EXCEPTION 'Anúncio sem vendedor associado.';
  END IF;

  IF v_vendedor = v_uid THEN
    RAISE EXCEPTION 'Você não pode reservar o seu próprio anúncio.';
  END IF;

  v_preco := round(coalesce(v_anuncio.preco, 0)::numeric, 2);
  IF v_preco < 10 THEN
    RAISE EXCEPTION 'Preço do anúncio inválido.';
  END IF;

  v_taxa := round(v_preco * 0.05, 2);
  v_liquido := round(v_preco - v_taxa, 2);

  -- PIN aleatório criptográfico entre 1000 e 9999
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
    pin_entrega,
    status
  )
  VALUES (
    v_anuncio.id,
    v_uid,
    v_vendedor,
    v_preco,
    v_preco,
    v_taxa,
    v_taxa,
    v_liquido,
    v_pin,
    'em_escrow'
  )
  RETURNING id::text INTO v_pedido_id;

  UPDATE public.anuncios
     SET status = 'reservado'
   WHERE id = v_anuncio.id;

  RETURN jsonb_build_object(
    'id', v_pedido_id,
    'anuncio_id', v_anuncio.id::text,
    'valor_total', v_preco,
    'taxa_chave', v_taxa,
    'valor_liquido', v_liquido,
    'pin_entrega', v_pin,
    'status', 'em_escrow'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_pedido_escrow(text) TO authenticated;

-- 3.2 Listar pedidos do usuário atual SEM vazar o PIN para o vendedor
CREATE OR REPLACE FUNCTION public.obter_meus_pedidos_escrow()
RETURNS TABLE (
  id text,
  anuncio_id text,
  comprador_id uuid,
  vendedor_id uuid,
  valor_total numeric,
  taxa_chave numeric,
  valor_liquido numeric,
  pin_entrega text,
  status text,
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
    coalesce(p.valor_total, p.valor_instrumento, 0) AS valor_total,
    coalesce(p.taxa_chave, p.taxa_escrow, round(coalesce(p.valor_total, p.valor_instrumento, 0) * 0.05, 2)) AS taxa_chave,
    coalesce(p.valor_liquido, 0) AS valor_liquido,
    CASE
      WHEN p.comprador_id = auth.uid() THEN p.pin_entrega
      ELSE NULL
    END AS pin_entrega,
    coalesce(p.status, 'em_escrow') AS status,
    p.created_at
  FROM public.pedidos_escrow p
  WHERE auth.uid() IS NOT NULL
    AND (p.comprador_id = auth.uid() OR p.vendedor_id = auth.uid())
  ORDER BY p.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.obter_meus_pedidos_escrow() TO authenticated;

-- 3.3 Validar PIN de entrega no servidor (somente o vendedor pode liberar)
CREATE OR REPLACE FUNCTION public.validar_pin_escrow(p_pedido_id text, p_pin text)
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
    RAISE EXCEPTION 'Apenas o vendedor do instrumento pode validar o PIN de entrega.';
  END IF;

  IF lower(coalesce(v_pedido.status, 'em_escrow')) <> 'em_escrow' THEN
    RAISE EXCEPTION 'Este pedido não está mais em custódia.';
  END IF;

  IF coalesce(v_pedido.pin_entrega, '') <> trim(p_pin) THEN
    RAISE EXCEPTION 'PIN incorreto.';
  END IF;

  UPDATE public.pedidos_escrow
     SET status = 'concluido'
   WHERE id = v_pedido.id;

  UPDATE public.anuncios
     SET status = 'vendido'
   WHERE id = v_pedido.anuncio_id;

  RETURN jsonb_build_object('ok', true, 'status', 'concluido');
END;
$$;

GRANT EXECUTE ON FUNCTION public.validar_pin_escrow(text, text) TO authenticated;

-- 3.4 Responder oferta recebida (somente o dono do anúncio pode aceitar/recusar)
CREATE OR REPLACE FUNCTION public.responder_oferta(p_oferta_id text, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_oferta record;
  v_anuncio record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  IF lower(coalesce(p_status, '')) NOT IN ('aceita', 'recusada') THEN
    RAISE EXCEPTION 'Status inválido. Use aceita ou recusada.';
  END IF;

  SELECT *
    INTO v_oferta
    FROM public.ofertas
   WHERE id::text = p_oferta_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oferta não encontrada.';
  END IF;

  SELECT *
    INTO v_anuncio
    FROM public.anuncios
   WHERE id = v_oferta.anuncio_id;

  IF NOT FOUND OR coalesce(v_anuncio.vendedor_id, v_anuncio.owner_id) <> v_uid THEN
    RAISE EXCEPTION 'Apenas o vendedor do anúncio pode responder esta oferta.';
  END IF;

  IF lower(coalesce(v_oferta.status, 'pendente')) <> 'pendente' THEN
    RAISE EXCEPTION 'Esta oferta já foi respondida.';
  END IF;

  UPDATE public.ofertas
     SET status = lower(p_status)
   WHERE id = v_oferta.id;

  RETURN jsonb_build_object('ok', true, 'status', lower(p_status));
END;
$$;

GRANT EXECUTE ON FUNCTION public.responder_oferta(text, text) TO authenticated;

-- 3.5 Sincronizar status do anúncio quando admin liberar ou estornar pedido
CREATE OR REPLACE FUNCTION public.sync_anuncio_on_escrow_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'cancelado' THEN
      UPDATE public.anuncios SET status = 'ativo' WHERE id = NEW.anuncio_id AND status = 'reservado';
    ELSIF NEW.status = 'concluido' THEN
      UPDATE public.anuncios SET status = 'vendido' WHERE id = NEW.anuncio_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_anuncio_on_escrow_status ON public.pedidos_escrow;
CREATE TRIGGER trg_sync_anuncio_on_escrow_status
AFTER UPDATE OF status ON public.pedidos_escrow
FOR EACH ROW
EXECUTE FUNCTION public.sync_anuncio_on_escrow_status();

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) EM TODAS AS TABELAS
-- ----------------------------------------------------------------------------

-- 4.1 anuncios
ALTER TABLE public.anuncios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anuncios_select_public" ON public.anuncios;
CREATE POLICY "anuncios_select_public" ON public.anuncios
  FOR SELECT USING (
    lower(coalesce(status, 'ativo')) IN ('ativo', 'reservado')
    OR vendedor_id = auth.uid()
    OR owner_id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "anuncios_insert_own" ON public.anuncios;
CREATE POLICY "anuncios_insert_own" ON public.anuncios
  FOR INSERT TO authenticated
  WITH CHECK (
    vendedor_id = auth.uid()
    AND (owner_id IS NULL OR owner_id = auth.uid())
    AND coalesce(status, 'ativo') = 'ativo'
    AND preco >= 10
  );

DROP POLICY IF EXISTS "anuncios_update_owner_or_admin" ON public.anuncios;
CREATE POLICY "anuncios_update_owner_or_admin" ON public.anuncios
  FOR UPDATE TO authenticated
  USING (vendedor_id = auth.uid() OR owner_id = auth.uid() OR public.is_admin())
  WITH CHECK (vendedor_id = auth.uid() OR owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "anuncios_delete_owner_or_admin" ON public.anuncios;
CREATE POLICY "anuncios_delete_owner_or_admin" ON public.anuncios
  FOR DELETE TO authenticated
  USING (vendedor_id = auth.uid() OR owner_id = auth.uid() OR public.is_admin());

-- 4.2 pedidos_escrow
--     Acesso direto à tabela é RESTRITO a admins; usuários comuns acessam
--     exclusivamente pelas RPCs (criar_pedido_escrow, obter_meus_pedidos_escrow,
--     validar_pin_escrow), impedindo vazamento do PIN para vendedores.
ALTER TABLE public.pedidos_escrow ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pedidos_admin_all" ON public.pedidos_escrow;
CREATE POLICY "pedidos_admin_all" ON public.pedidos_escrow
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4.3 ofertas
ALTER TABLE public.ofertas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ofertas_select_participants_or_admin" ON public.ofertas;
CREATE POLICY "ofertas_select_participants_or_admin" ON public.ofertas
  FOR SELECT TO authenticated
  USING (
    comprador_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.anuncios a
      WHERE a.id = ofertas.anuncio_id
        AND (a.vendedor_id = auth.uid() OR a.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "ofertas_insert_buyer" ON public.ofertas;
CREATE POLICY "ofertas_insert_buyer" ON public.ofertas
  FOR INSERT TO authenticated
  WITH CHECK (
    comprador_id = auth.uid()
    AND valor_oferta >= 10
    AND coalesce(status, 'pendente') = 'pendente'
    AND NOT EXISTS (
      SELECT 1 FROM public.anuncios a
      WHERE a.id = ofertas.anuncio_id
        AND (a.vendedor_id = auth.uid() OR a.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "ofertas_admin_update_delete" ON public.ofertas;
CREATE POLICY "ofertas_admin_update_delete" ON public.ofertas
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4.4 denuncias
ALTER TABLE public.denuncias ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "denuncias_insert_auth" ON public.denuncias;
CREATE POLICY "denuncias_insert_auth" ON public.denuncias
  FOR INSERT TO authenticated
  WITH CHECK (denunciante_id = auth.uid());

DROP POLICY IF EXISTS "denuncias_select_own_or_admin" ON public.denuncias;
CREATE POLICY "denuncias_select_own_or_admin" ON public.denuncias
  FOR SELECT TO authenticated
  USING (denunciante_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "denuncias_admin_manage" ON public.denuncias;
CREATE POLICY "denuncias_admin_manage" ON public.denuncias
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- 4.5 feedbacks
ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedbacks_insert_auth" ON public.feedbacks;
CREATE POLICY "feedbacks_insert_auth" ON public.feedbacks
  FOR INSERT TO authenticated
  WITH CHECK (usuario_id = auth.uid());

DROP POLICY IF EXISTS "feedbacks_select_own_or_admin" ON public.feedbacks;
CREATE POLICY "feedbacks_select_own_or_admin" ON public.feedbacks
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "feedbacks_admin_update" ON public.feedbacks;
CREATE POLICY "feedbacks_admin_update" ON public.feedbacks
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. STORAGE (bucket anuncios-fotos)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "anuncios_fotos_public_read" ON storage.objects;
CREATE POLICY "anuncios_fotos_public_read" ON storage.objects
  FOR SELECT
  USING (bucket_id = 'anuncios-fotos');

DROP POLICY IF EXISTS "anuncios_fotos_auth_upload_own_folder" ON storage.objects;
CREATE POLICY "anuncios_fotos_auth_upload_own_folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'anuncios-fotos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "anuncios_fotos_delete_own_or_admin" ON storage.objects;
CREATE POLICY "anuncios_fotos_delete_own_or_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'anuncios-fotos'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );
