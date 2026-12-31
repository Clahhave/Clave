/* ============================================================================
   CLV · CLAVE — PACOTE COMPLETO ESTILO IFOOD (scripts/ifood-plus.js)
   Chat em tempo real, Cupons, Clube CLV, Múltiplos Endereços, Sacola Multi-item,
   Agendamento, Rastreamento ao vivo, Central de Notificações e Super Luthier.
   ============================================================================ */

const CLV_DEFAULT_COUPONS = [
  { codigo: 'CLAVE50', titulo: 'R$ 50 OFF em instrumentos', descricao: 'Pedidos acima de R$ 500 com CLV Pay', tipo: 'fixo', valor: 50, valor_minimo: 500, max_desconto: 50, somente_clube: false, ativo: true },
  { codigo: 'BEMVINDO10', titulo: '10% OFF na compra protegida', descricao: 'Até R$ 150 OFF em compras acima de R$ 100', tipo: 'percentual', valor: 10, valor_minimo: 100, max_desconto: 150, somente_clube: false, ativo: true },
  { codigo: 'FRETEGRATIS', titulo: 'Entrega Protegida Grátis', descricao: 'Zera o frete da Entrega Protegida com PIN', tipo: 'frete_gratis', valor: 0, valor_minimo: 0, max_desconto: null, somente_clube: false, ativo: true },
  { codigo: 'CLUBE100', titulo: 'R$ 100 OFF · Exclusivo Clube CLV', descricao: 'Para assinantes Clube CLV acima de R$ 800', tipo: 'fixo', valor: 100, valor_minimo: 800, max_desconto: 100, somente_clube: true, ativo: true }
];

let bagItems = [];
let appliedCoupon = null;
let bagScheduleMode = 'agora'; // 'agora' | 'agendar'
let bagScheduleDate = '';
let bagScheduleSlot = '14h às 17h';
let availableCoupons = [...CLV_DEFAULT_COUPONS];
let clubeAssinatura = null;
let savedAddresses = [];
let selectedAddrTag = 'Casa';
let cachedNotificacoes = [];
let favStoreIds = new Set(JSON.parse(localStorage.getItem('clv_fav_stores') || '[]'));
let recentIds = JSON.parse(localStorage.getItem('clv_recent_ids') || '[]');
let activeChatPedidoId = null;
let activeChatChannel = null;
let notifRealtimeChannel = null;

function isClubeAtivo() {
  if (clubeAssinatura && clubeAssinatura.ativo) {
    if (!clubeAssinatura.renovacao_em) return true;
    return new Date(clubeAssinatura.renovacao_em).getTime() >= Date.now();
  }
  return localStorage.getItem('clv_clube_demo') === '1';
}

function getPrimaryAddress() {
  return savedAddresses.find(a => a.principal) || savedAddresses[0] || null;
}

function formatAddressLine(addr) {
  if (!addr) return '';
  const p1 = [addr.logradouro, addr.numero].filter(Boolean).join(', ');
  const p2 = [addr.bairro, addr.cidade, addr.uf].filter(Boolean).join(' - ');
  return [p1, p2, addr.complemento].filter(Boolean).join(' · ');
}

function formatTimeShort(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

function formatDateTimeShort(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

/* ============================================================================
   1. CARREGAMENTO DE DADOS IFOOD+ & REALTIME
   ============================================================================ */
async function loadIfoodPlusData() {
  // Carrega endereços salvos locais primeiro (instantâneo)
  try {
    const localAddrs = JSON.parse(localStorage.getItem('clv_saved_addresses') || '[]');
    if (Array.isArray(localAddrs) && !savedAddresses.length) savedAddresses = localAddrs;
  } catch {}

  if (!sb) {
    syncClubeUI();
    syncAddressTopbarFromSaved();
    renderRecentlyViewed();
    return;
  }

  // Cupons públicos ativos
  try {
    const cRes = await sb.from('cupons').select('*').eq('ativo', true).order('somente_clube', { ascending: true });
    if (!cRes.error && cRes.data && cRes.data.length) {
      availableCoupons = cRes.data;
    }
  } catch {}

  if (currentUser) {
    // Clube CLV
    try {
      const clRes = await sb.from('clube_assinaturas').select('*').eq('user_id', currentUser.id).maybeSingle();
      if (!clRes.error && clRes.data) {
        clubeAssinatura = clRes.data;
      }
    } catch {}

    // Endereços salvos no Supabase
    try {
      const adRes = await sb.from('enderecos_usuario').select('*').eq('user_id', currentUser.id).order('principal', { ascending: false }).order('created_at', { ascending: false });
      if (!adRes.error && adRes.data) {
        savedAddresses = adRes.data;
        localStorage.setItem('clv_saved_addresses', JSON.stringify(savedAddresses));
      }
    } catch {}

    // Lojas favoritas
    try {
      const lfRes = await sb.from('lojas_favoritas').select('vendedor_id').eq('user_id', currentUser.id);
      if (!lfRes.error && lfRes.data) {
        favStoreIds = new Set(lfRes.data.map(r => String(r.vendedor_id)));
        localStorage.setItem('clv_fav_stores', JSON.stringify([...favStoreIds]));
      }
    } catch {}

    // Notificações
    await loadNotifications();
    subscribeNotificationsRealtime();
  } else {
    clubeAssinatura = null;
    cachedNotificacoes = [];
    updateNotifBadge();
    if (notifRealtimeChannel && sb) {
      sb.removeChannel(notifRealtimeChannel);
      notifRealtimeChannel = null;
    }
  }

  const prim = getPrimaryAddress();
  if (prim && !bagAddress) bagAddress = formatAddressLine(prim);

  syncClubeUI();
  syncAddressTopbarFromSaved();
  renderRecentlyViewed();
}

function syncAddressTopbarFromSaved() {
  const prim = getPrimaryAddress();
  const lbl = document.getElementById('addressTriggerLabel');
  if (!lbl) return;
  if (prim) {
    const shortStreet = [prim.logradouro, prim.numero].filter(Boolean).join(', ');
    lbl.textContent = `${prim.apelido || 'Endereço'} · ${shortStreet || prim.cidade}`;
    const profLoc = document.getElementById('profileLocSub');
    if (profLoc) profLoc.textContent = formatAddressLine(prim);
  }
}

/* ============================================================================
   2. VISTOS RECENTEMENTE (CARROSSEL NA HOME)
   ============================================================================ */
function trackRecentlyViewed(anuncioId) {
  const idStr = String(anuncioId || '');
  if (!idStr) return;
  recentIds = [idStr, ...recentIds.filter(x => x !== idStr)].slice(0, 10);
  localStorage.setItem('clv_recent_ids', JSON.stringify(recentIds));
  renderRecentlyViewed();
}

function renderRecentlyViewed() {
  const wrap = document.getElementById('recentSection');
  const strip = document.getElementById('recentStrip');
  if (!wrap || !strip) return;
  const items = recentIds
    .map(id => allAnuncios.find(a => String(a.id) === String(id)))
    .filter(Boolean);

  if (!items.length) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'block';
  strip.innerHTML = items.map(a => `
    <button type="button" class="recent-card" onclick="openProductModal('${esc(a.id)}')">
      <img src="${esc(getFotoUrl(a))}" alt="${esc(a.titulo)}" loading="lazy" />
      <div class="recent-card-body">
        <strong style="display:block;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text);">${esc(a.titulo)}</strong>
        <span style="display:block;font-size:12px;font-weight:800;color:var(--brand-dark);margin-top:2px;">${brl(a.preco)}</span>
      </div>
    </button>
  `).join('');
}

/* ============================================================================
   3. CLUBE CLV (EQUIVALENTE AO CLUBE IFOOD)
   ============================================================================ */
function syncClubeUI() {
  const ativo = isClubeAtivo();
  const titleEl = document.getElementById('clubeHomeTitle');
  const subEl = document.getElementById('clubeHomeSub');
  const btnEl = document.getElementById('clubeHomeCta');
  const profSub = document.getElementById('profileClubeSub');

  if (ativo) {
    if (titleEl) titleEl.textContent = 'Clube CLV ativo no seu perfil';
    if (subEl) subEl.textContent = 'Entrega Protegida grátis + cupom CLUBE100 liberado';
    if (btnEl) btnEl.textContent = 'Benefícios';
    if (profSub) profSub.textContent = '★ Assinatura ativa · Entrega grátis + cupons';
  } else {
    if (titleEl) titleEl.textContent = 'Entrega Protegida grátis + R$ 100 OFF';
    if (subEl) subEl.textContent = 'Ative o Clube CLV com 30 dias grátis agora';
    if (btnEl) btnEl.textContent = 'Testar grátis';
    if (profSub) profSub.textContent = '30 dias grátis · Frete grátis e cupons exclusivos';
  }
}

function openClubeModal() {
  const ativo = isClubeAtivo();
  const renov = clubeAssinatura?.renovacao_em
    ? new Date(clubeAssinatura.renovacao_em).toLocaleDateString('pt-BR')
    : '30 dias';

  document.getElementById('clubeModalBody').innerHTML = `
    <div class="clube-hero-box">
      <span class="clube-pill-gold">★ Clube CLV</span>
      <h4 style="font-size:20px;font-weight:800;margin:8px 0 4px;">
        ${ativo ? 'Seu Clube CLV está ativo!' : 'Economize como assinante Clube CLV'}
      </h4>
      <p style="font-size:13px;opacity:0.88;">
        ${ativo ? `Benefícios ativos até ${esc(renov)}. Aproveite entrega protegida grátis e cupons exclusivos.` : '30 dias grátis para experimentar — depois R$ 14,90/mês. Cancele quando quiser.'}
      </p>
    </div>

    <div class="clube-benefit-row">
      <i data-lucide="truck" style="width:18px;height:18px;color:var(--brand);flex-shrink:0;margin-top:2px;"></i>
      <div><strong>Entrega Protegida Clave Grátis</strong><div style="color:var(--muted);font-size:12px;">Zero taxa de entrega em pedidos protegidos com código PIN.</div></div>
    </div>
    <div class="clube-benefit-row">
      <i data-lucide="ticket" style="width:18px;height:18px;color:#b8860b;flex-shrink:0;margin-top:2px;"></i>
      <div><strong>Cupom exclusivo CLUBE100 (R$ 100 OFF)</strong><div style="color:var(--muted);font-size:12px;">Válido em instrumentos acima de R$ 800 direto na sacola.</div></div>
    </div>
    <div class="clube-benefit-row">
      <i data-lucide="shield-check" style="width:18px;height:18px;color:var(--brand);flex-shrink:0;margin-top:2px;"></i>
      <div><strong>Prioridade no suporte e mediação CLV Pay</strong><div style="color:var(--muted);font-size:12px;">Atendimento prioritário para compras e vendas de alto valor.</div></div>
    </div>

    <div style="margin-top:14px;display:flex;flex-direction:column;gap:8px;">
      ${ativo ? `
        <button type="button" class="btn btn-primary" style="width:100%;" onclick="closeSheet('modalClube'); openCouponsModal();">
          Usar meu cupom CLUBE100
        </button>
        <button type="button" class="btn btn-soft" style="width:100%;" onclick="toggleClubeStatus(false)">
          Pausar assinatura
        </button>
      ` : `
        <button id="btnActivateClube" type="button" class="btn btn-gold" style="width:100%;padding:13px;font-size:14.5px;" onclick="toggleClubeStatus(true)">
          ★ Ativar 30 dias grátis do Clube CLV
        </button>
      `}
    </div>
  `;
  openSheet('modalClube');
}

async function toggleClubeStatus(ativar) {
  if (!requireUser(() => openClubeModal())) return;
  try {
    const { data, error } = await sb.rpc('ativar_clube_clv', { p_ativo: ativar });
    if (error) {
      if (isMissingRpcOrTable(error)) {
        localStorage.setItem('clv_clube_demo', ativar ? '1' : '0');
        clubeAssinatura = ativar ? { ativo: true, renovacao_em: new Date(Date.now() + 30 * 86400000).toISOString() } : { ativo: false };
      } else {
        return showToast(error.message || 'Erro ao atualizar Clube CLV.', true);
      }
    } else {
      clubeAssinatura = data;
      localStorage.setItem('clv_clube_demo', ativar ? '1' : '0');
    }
    syncClubeUI();
    closeSheet('modalClube');
    showToast(ativar ? '★ Clube CLV ativado! Frete grátis e cupom CLUBE100 liberados.' : 'Assinatura Clube CLV pausada.');
    if (bagItems.length) updateFloatingBars();
    loadNotifications();
  } catch (err) {
    showToast(`Erro: ${err?.message || 'tente novamente'}`, true);
  }
}

/* ============================================================================
   4. CUPONS ESTILO IFOOD (CARTEIRA + VALIDAÇÃO NA SACOLA)
   ============================================================================ */
function calcLocalCoupon(codeRaw, subtotal, frete) {
  const code = String(codeRaw || '').trim().toUpperCase();
  const c = availableCoupons.find(x => String(x.codigo).toUpperCase() === code && x.ativo !== false);
  if (!c) return { valido: false, motivo: 'Cupom não encontrado ou expirado.' };
  if (subtotal < Number(c.valor_minimo || 0)) {
    return { valido: false, motivo: `Pedido mínimo de ${brl(c.valor_minimo)} para usar ${c.codigo}.` };
  }
  if (c.somente_clube && !isClubeAtivo()) {
    return { valido: false, motivo: 'Cupom exclusivo Clube CLV — ative seus 30 dias grátis!' };
  }
  let desconto = 0;
  let freteGratis = false;
  if (c.tipo === 'percentual') {
    desconto = Number((subtotal * (Number(c.valor || 0) / 100)).toFixed(2));
    if (c.max_desconto != null) desconto = Math.min(desconto, Number(c.max_desconto));
  } else if (c.tipo === 'fixo') {
    desconto = Math.min(subtotal, Number(c.valor || 0));
  } else if (c.tipo === 'frete_gratis') {
    freteGratis = true;
    desconto = frete;
  }
  return { valido: true, codigo: c.codigo, titulo: c.titulo, tipo: c.tipo, desconto, frete_gratis: freteGratis };
}

function openCouponsModal() {
  const list = availableCoupons.filter(c => c.ativo !== false);
  document.getElementById('couponsModalBody').innerHTML = list.length
    ? list.map(c => `
      <div class="coupon-card ${c.somente_clube ? 'clube-only' : ''}">
        <div style="min-width:0;">
          <span class="coupon-code-tag">${esc(c.codigo)}</span>
          ${c.somente_clube ? '<span class="clube-pill-gold" style="margin-left:4px;">★ Clube</span>' : ''}
          <strong style="display:block;font-size:14px;">${esc(c.titulo)}</strong>
          <span style="display:block;font-size:12px;color:var(--muted);">${esc(c.descricao || '')}</span>
        </div>
        <button type="button" class="btn btn-primary btn-sm" onclick="applyCouponFromWallet('${esc(c.codigo)}')">
          Aplicar
        </button>
      </div>
    `).join('')
    : '<div class="empty-box">Nenhum cupom disponível no momento.</div>';
  openSheet('modalCoupons');
}

async function applyCouponFromWallet(code) {
  closeSheet('modalCoupons');
  if (!bagItems.length) {
    appliedCoupon = { codigo: code, pendente: true };
    showToast(`Cupom ${code} salvo! Ele será aplicado quando você adicionar um instrumento à sacola.`);
    return;
  }
  await applyCouponCode(code);
  openBagModal();
}

async function applyCouponCode(codeRaw) {
  const code = String(codeRaw || '').trim().toUpperCase();
  if (!code) return showToast('Digite o código do cupom.', true);
  const { subtotal, frete } = getBagTotals();

  let resObj = null;
  if (sb) {
    try {
      const { data, error } = await sb.rpc('validar_cupom', {
        p_codigo: code,
        p_subtotal: subtotal,
        p_frete: frete
      });
      if (!error && data) resObj = data;
    } catch {}
  }
  if (!resObj) resObj = calcLocalCoupon(code, subtotal, frete);

  if (!resObj.valido) {
    appliedCoupon = null;
    return showToast(resObj.motivo || 'Cupom inválido.', true);
  }
  appliedCoupon = resObj;
  showToast(`Cupom ${resObj.codigo} aplicado com sucesso!`);
  updateFloatingBars();
  if (document.getElementById('modalBag')?.classList.contains('open')) openBagModal();
}

function removeAppliedCoupon() {
  appliedCoupon = null;
  updateFloatingBars();
  openBagModal();
}

/* ============================================================================
   5. MÚLTIPLOS ENDEREÇOS SALVOS (CASA / ESTÚDIO / TRABALHO)
   ============================================================================ */
function renderSavedAddressesInModal() {
  const box = document.getElementById('savedAddressesList');
  if (!box) return;
  if (!savedAddresses.length) {
    box.innerHTML = `<div style="font-size:12.5px;color:var(--muted);padding:10px 12px;background:var(--surface-subtle);border-radius:12px;margin-bottom:10px;">Nenhum endereço salvo ainda. Cadastre Casa, Estúdio ou Trabalho para preencher automaticamente na sacola.</div>`;
    return;
  }
  box.innerHTML = savedAddresses.map(addr => {
    const idSafe = esc(addr.id);
    return `
      <div class="addr-card ${addr.principal ? 'active' : ''}" onclick="setPrimarySavedAddress('${idSafe}')">
        <div style="min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;">
            <strong style="font-size:13.5px;">${esc(addr.apelido || 'Endereço')}</strong>
            ${addr.principal ? '<span class="status-badge sb-ok" style="padding:1px 7px;font-size:10px;">Principal</span>' : ''}
          </div>
          <div style="font-size:12px;color:var(--text-sec);margin-top:2px;">${esc(formatAddressLine(addr))}</div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" style="padding:5px 8px;" aria-label="Remover endereço" onclick="event.stopPropagation(); deleteSavedAddress('${idSafe}')">
          <i data-lucide="trash-2" style="width:13px;height:13px;"></i>
        </button>
      </div>
    `;
  }).join('');
  refreshIcons();
}

function selectAddrTag(tag, btn) {
  selectedAddrTag = tag;
  document.querySelectorAll('.addr-tag-chip').forEach(b => b.classList.toggle('active', b === btn));
}

function toggleAddAddressForm(show) {
  const form = document.getElementById('formNewAddress');
  if (form) form.style.display = show ? 'block' : 'none';
}

async function saveNewAddress(e) {
  e.preventDefault();
  const logradouro = document.getElementById('addrLogradouro').value.trim();
  const numero = document.getElementById('addrNumero').value.trim();
  const bairro = document.getElementById('addrBairro').value.trim();
  const cidade = document.getElementById('addrCidade').value.trim();
  const uf = document.getElementById('addrUf').value.trim().toUpperCase();
  const complemento = document.getElementById('addrComplemento').value.trim();

  if (!logradouro || !cidade) return showToast('Informe rua e cidade.', true);

  let created = {
    id: 'local-' + Date.now(),
    apelido: selectedAddrTag || 'Casa',
    logradouro, numero, bairro, cidade, uf, complemento,
    principal: true
  };

  if (currentUser && sb) {
    try {
      await sb.from('enderecos_usuario').update({ principal: false }).eq('user_id', currentUser.id);
      const { data, error } = await sb.from('enderecos_usuario').insert({
        user_id: currentUser.id,
        apelido: created.apelido,
        logradouro, numero, bairro, cidade, uf, complemento,
        principal: true
      }).select().single();
      if (!error && data) created = data;
    } catch {}
  }

  savedAddresses = [created, ...savedAddresses.map(a => ({ ...a, principal: false }))];
  localStorage.setItem('clv_saved_addresses', JSON.stringify(savedAddresses));
  bagAddress = formatAddressLine(created);
  document.getElementById('formNewAddress').reset();
  toggleAddAddressForm(false);
  renderSavedAddressesInModal();
  syncAddressTopbarFromSaved();
  showToast(`Endereço "${created.apelido}" salvo como principal!`);
}

async function setPrimarySavedAddress(id) {
  savedAddresses = savedAddresses.map(a => ({ ...a, principal: String(a.id) === String(id) }));
  localStorage.setItem('clv_saved_addresses', JSON.stringify(savedAddresses));
  const prim = getPrimaryAddress();
  if (prim) bagAddress = formatAddressLine(prim);

  if (currentUser && sb && !String(id).startsWith('local-')) {
    try {
      await sb.from('enderecos_usuario').update({ principal: false }).eq('user_id', currentUser.id);
      await sb.from('enderecos_usuario').update({ principal: true }).eq('id', id).eq('user_id', currentUser.id);
    } catch {}
  }

  renderSavedAddressesInModal();
  syncAddressTopbarFromSaved();
  showToast(`Endereço alterado para ${prim?.apelido || 'selecionado'}.`);
}

async function deleteSavedAddress(id) {
  savedAddresses = savedAddresses.filter(a => String(a.id) !== String(id));
  if (savedAddresses.length && !savedAddresses.some(a => a.principal)) {
    savedAddresses[0].principal = true;
  }
  localStorage.setItem('clv_saved_addresses', JSON.stringify(savedAddresses));
  if (currentUser && sb && !String(id).startsWith('local-')) {
    try { await sb.from('enderecos_usuario').delete().eq('id', id).eq('user_id', currentUser.id); } catch {}
  }
  renderSavedAddressesInModal();
  syncAddressTopbarFromSaved();
  if (!savedAddresses.length) updateLocationUI();
}

/* ============================================================================
   6. SACOLA MULTI-ITENS (TRAVA DE LOJA ÚNICA + CUPOM + CLUBE CLV + AGENDAMENTO)
   ============================================================================ */
function getBagTotals() {
  const validItems = bagItems
    .map(bi => ({ bi, a: allAnuncios.find(x => String(x.id) === String(bi.anuncioId)) }))
    .filter(x => x.a);

  const subtotal = validItems.reduce((acc, x) => acc + Number(x.a.preco || 0), 0);
  const firstItem = validItems[0];
  const seller = firstItem ? getSellerDisplay(firstItem.a) : null;
  const tipoEntrega = firstItem ? firstItem.bi.tipoEntrega : 'retirada';

  let freteOriginal = tipoEntrega === 'entrega' && seller ? Number(seller.taxaEntrega || 0) : 0;
  let frete = isClubeAtivo() ? 0 : freteOriginal;

  let desconto = 0;
  let activeCouponObj = null;
  if (appliedCoupon && appliedCoupon.codigo && validItems.length) {
    const check = calcLocalCoupon(appliedCoupon.codigo, subtotal, frete);
    if (check.valido) {
      activeCouponObj = check;
      if (check.frete_gratis) {
        frete = 0;
        desconto = 0;
      } else {
        desconto = Number(check.desconto || 0);
      }
    }
  }

  const total = Math.max(0, Number((subtotal + frete - desconto).toFixed(2)));
  const taxaEscrow = Number((subtotal * 0.05).toFixed(2));
  return { validItems, seller, tipoEntrega, subtotal, freteOriginal, frete, desconto, activeCouponObj, total, taxaEscrow };
}

function addToBagMulti(anuncioId) {
  const a = allAnuncios.find(x => String(x.id) === String(anuncioId));
  if (!a) return;
  const obs = (document.getElementById('productObs')?.value || '').trim();
  const sellerId = getSellerId(a);

  if (bagItems.some(x => String(x.anuncioId) === String(a.id))) {
    closeProductModal();
    openBagModal();
    return showToast('Este instrumento já está na sua sacola.');
  }

  // Trava de loja única estilo iFood
  if (bagItems.length) {
    const firstA = allAnuncios.find(x => String(x.id) === String(bagItems[0].anuncioId));
    const currentSellerId = firstA ? getSellerId(firstA) : null;
    if (currentSellerId && sellerId && currentSellerId !== sellerId) {
      const ok = window.confirm('Sua sacola já tem itens de outra loja. Deseja limpar a sacola e adicionar este instrumento?');
      if (!ok) return;
      bagItems = [];
      appliedCoupon = null;
    }
  }

  bagItems.push({
    anuncioId: String(a.id),
    tipoEntrega: productDeliveryDraft,
    observacoes: obs
  });
  bagItem = bagItems[0];
  closeProductModal();
  updateFloatingBars();
  showToast(bagItems.length > 1 ? `${bagItems.length} itens na sacola! Toque em "Ver sacola".` : 'Adicionado à sacola! Toque em "Ver sacola" para finalizar.');
}

function removeBagItemAt(anuncioId) {
  bagItems = bagItems.filter(x => String(x.anuncioId) !== String(anuncioId));
  bagItem = bagItems[0] || null;
  if (!bagItems.length) {
    appliedCoupon = null;
    closeSheet('modalBag');
  } else {
    openBagModal();
  }
  updateFloatingBars();
}

function setBagDeliveryType(tipo) {
  bagItems = bagItems.map(x => ({ ...x, tipoEntrega: tipo }));
  if (bagItem) bagItem.tipoEntrega = tipo;
  updateFloatingBars();
  openBagModal();
}

function openBagModalIfood() {
  const { validItems, seller, tipoEntrega, subtotal, freteOriginal, frete, desconto, activeCouponObj, total, taxaEscrow } = getBagTotals();
  if (!validItems.length) {
    bagItems = [];
    bagItem = null;
    updateFloatingBars();
    return;
  }

  const primAddr = getPrimaryAddress();
  if (!bagAddress && primAddr) bagAddress = formatAddressLine(primAddr);
  if (!bagScheduleDate) {
    const tomorrow = new Date(Date.now() + 86400000);
    bagScheduleDate = tomorrow.toISOString().slice(0, 10);
  }

  const clubeOn = isClubeAtivo();

  document.getElementById('bagSheetContent').innerHTML = `
    <div style="margin-bottom:12px;">
      <div style="font-size:12px;font-weight:800;color:var(--brand);margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;">
        <span>🏪 ${esc(seller?.name || 'Loja Clave')}</span>
        <span style="color:var(--muted);font-weight:600;">${validItems.length} ${validItems.length === 1 ? 'item' : 'itens'}</span>
      </div>
      ${validItems.map(({ a }) => `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--divider);">
          <img src="${esc(getFotoUrl(a))}" alt="${esc(a.titulo)}" style="width:54px;height:54px;border-radius:10px;object-fit:cover;flex-shrink:0;" />
          <div style="flex:1;min-width:0;">
            <strong style="font-size:14px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(a.titulo)}</strong>
            <div style="font-size:13px;font-weight:800;color:var(--brand-dark);margin-top:2px;">${brl(a.preco)}</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" onclick="removeBagItemAt('${esc(a.id)}')">Remover</button>
        </div>
      `).join('')}
      ${seller ? `
        <button type="button" class="btn btn-soft btn-sm" style="width:100%;margin-top:8px;" onclick="closeSheet('modalBag'); openStoreModal('${esc(getSellerId(validItems[0].a))}')">
          + Adicionar mais itens desta loja
        </button>
      ` : ''}
    </div>

    <label style="display:block;margin-bottom:8px;">Entrega ou Retirada</label>
    <div class="radio-option ${tipoEntrega === 'retirada' ? 'selected' : ''}" onclick="setBagDeliveryType('retirada')">
      <div><strong style="font-size:13px;">Retirar e testar pessoalmente</strong><div style="font-size:11.5px;color:var(--success);font-weight:700;">Grátis</div></div>
      <span class="radio-dot"></span>
    </div>
    ${seller?.aceitaEntrega ? `
      <div class="radio-option ${tipoEntrega === 'entrega' ? 'selected' : ''}" onclick="setBagDeliveryType('entrega')">
        <div>
          <strong style="font-size:13px;">Entrega Protegida Clave</strong>
          <div style="font-size:11.5px;color:${clubeOn || frete === 0 ? 'var(--success)' : 'var(--muted)'};font-weight:${clubeOn ? '700' : '500'};">
            ${clubeOn && freteOriginal > 0 ? `<s>${brl(freteOriginal)}</s> Grátis · ★ Clube CLV` : (frete > 0 ? brl(frete) : 'Grátis')}
          </div>
        </div>
        <span class="radio-dot"></span>
      </div>
    ` : ''}

    ${tipoEntrega === 'entrega' ? `
      <div class="form-group" style="margin-top:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <label for="bagAddressInput" style="margin:0;">Endereço de entrega *</label>
          <button type="button" style="border:none;background:none;color:var(--brand);font-size:12px;font-weight:700;cursor:pointer;" onclick="openLocationModal()">Trocar endereço</button>
        </div>
        <input id="bagAddressInput" type="text" value="${esc(bagAddress)}" placeholder="Rua, número, bairro e cidade" oninput="bagAddress=this.value" />
      </div>
    ` : ''}

    <label style="display:block;margin:12px 0 8px;">Quando receber / testar?</label>
    <div class="sched-grid">
      <button type="button" class="sched-btn ${bagScheduleMode === 'agora' ? 'active' : ''}" onclick="bagScheduleMode='agora'; openBagModal();">
        <strong style="display:block;font-size:13px;">⚡ Hoje / Mais rápido</strong>
        <span style="font-size:11px;color:var(--muted);">${esc(seller?.tempo || '30–60 min')}</span>
      </button>
      <button type="button" class="sched-btn ${bagScheduleMode === 'agendar' ? 'active' : ''}" onclick="bagScheduleMode='agendar'; openBagModal();">
        <strong style="display:block;font-size:13px;">📅 Agendar horário</strong>
        <span style="font-size:11px;color:var(--muted);">Escolha data e turno</span>
      </button>
    </div>
    ${bagScheduleMode === 'agendar' ? `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
        <input type="date" value="${esc(bagScheduleDate)}" onchange="bagScheduleDate=this.value" />
        <select onchange="bagScheduleSlot=this.value">
          <option value="09h às 12h" ${bagScheduleSlot === '09h às 12h' ? 'selected' : ''}>Manhã (09h–12h)</option>
          <option value="14h às 17h" ${bagScheduleSlot === '14h às 17h' ? 'selected' : ''}>Tarde (14h–17h)</option>
          <option value="18h às 21h" ${bagScheduleSlot === '18h às 21h' ? 'selected' : ''}>Noite (18h–21h)</option>
        </select>
      </div>
    ` : ''}

    <div style="display:flex;justify-content:space-between;align-items:center;margin:12px 0 6px;">
      <label style="margin:0;">Cupom de desconto</label>
      <button type="button" style="border:none;background:none;color:var(--brand);font-size:12px;font-weight:700;cursor:pointer;" onclick="openCouponsModal()">Ver cupons</button>
    </div>
    ${activeCouponObj ? `
      <div class="coupon-applied-bar">
        <span>🎟️ ${esc(activeCouponObj.codigo)} · ${activeCouponObj.frete_gratis ? 'Frete Grátis' : `-${brl(desconto)}`}</span>
        <button type="button" style="border:none;background:none;color:#c62828;font-weight:800;font-size:12px;cursor:pointer;" onclick="removeAppliedCoupon()">Remover</button>
      </div>
    ` : `
      <div class="bag-coupon-box">
        <input id="bagCouponInput" type="text" placeholder="Ex: CLAVE50 ou BEMVINDO10" value="${esc(appliedCoupon?.codigo || '')}" />
        <button type="button" class="btn btn-outline btn-sm" onclick="applyCouponCode(document.getElementById('bagCouponInput').value)">Aplicar</button>
      </div>
    `}

    <label style="display:block;margin:10px 0 8px;">Pagamento via CLV Pay (em custódia)</label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">
      <button type="button" class="radius-opt ${bagPaymentMethod === 'pix' ? 'active' : ''}" onclick="bagPaymentMethod='pix'; openBagModal();">⚡ Pix (na hora)</button>
      <button type="button" class="radius-opt ${bagPaymentMethod === 'cartao' ? 'active' : ''}" onclick="bagPaymentMethod='cartao'; openBagModal();">💳 Cartão</button>
    </div>

    <div style="background:var(--surface-subtle);border-radius:14px;padding:12px 14px;margin-bottom:16px;">
      <div class="summary-row"><span>Subtotal (${validItems.length} ${validItems.length === 1 ? 'item' : 'itens'})</span><span>${brl(subtotal)}</span></div>
      <div class="summary-row"><span>Entrega</span><span style="color:${frete === 0 ? 'var(--success)' : 'inherit'};font-weight:700;">${frete === 0 ? (clubeOn && freteOriginal > 0 ? 'Grátis ★ Clube' : 'Grátis') : brl(frete)}</span></div>
      ${desconto > 0 ? `<div class="summary-row" style="color:var(--success);font-weight:700;"><span>Cupom (${esc(activeCouponObj.codigo)})</span><span>-${brl(desconto)}</span></div>` : ''}
      <div class="summary-row"><span>Proteção CLV Pay (5% retido do vendedor)</span><span>${brl(taxaEscrow)}</span></div>
      <div class="summary-row total"><span>Total</span><span>${brl(total)}</span></div>
    </div>

    <button id="btnCheckoutSubmit" type="button" class="btn btn-primary" style="width:100%;padding:14px;" onclick="finalizarPedidoSacolaIfood()">
      Fazer pedido · ${brl(total)}
    </button>
  `;
  openSheet('modalBag');
}

async function finalizarPedidoSacolaIfood() {
  const { validItems, tipoEntrega, activeCouponObj } = getBagTotals();
  if (!validItems.length) return;
  if (!requireUser(() => openBagModal())) return;

  if (tipoEntrega === 'entrega' && bagAddress.trim().length < 6) {
    return showToast('Informe o endereço completo para entrega.', true);
  }

  const agendamento = bagScheduleMode === 'agendar' && bagScheduleDate
    ? `Agendado: ${bagScheduleDate.split('-').reverse().join('/')} (${bagScheduleSlot})`
    : null;

  const btn = document.getElementById('btnCheckoutSubmit');
  btn.disabled = true;
  btn.textContent = 'Enviando pedido...';
  try {
    const pins = [];
    let lastPedidoId = null;

    for (let idx = 0; idx < validItems.length; idx++) {
      const { bi } = validItems[idx];
      const cupomParaItem = idx === 0 && activeCouponObj ? activeCouponObj.codigo : null;

      let res = await sb.rpc('criar_pedido_ifood_completo', {
        p_anuncio_id: bi.anuncioId,
        p_tipo_entrega: tipoEntrega,
        p_endereco_entrega: tipoEntrega === 'entrega' ? bagAddress.trim() : null,
        p_metodo_pagamento: bagPaymentMethod,
        p_observacoes: bi.observacoes || null,
        p_cupom_codigo: cupomParaItem,
        p_agendamento_texto: agendamento
      });

      if (res.error && isMissingRpcOrTable(res.error)) {
        res = await sb.rpc('criar_pedido_clave', {
          p_anuncio_id: bi.anuncioId,
          p_tipo_entrega: tipoEntrega,
          p_endereco_entrega: tipoEntrega === 'entrega' ? bagAddress.trim() : null,
          p_metodo_pagamento: bagPaymentMethod,
          p_observacoes: [bi.observacoes, agendamento, cupomParaItem ? `Cupom: ${cupomParaItem}` : ''].filter(Boolean).join(' · ') || null
        });
      }

      if (res.error && isMissingRpcOrTable(res.error)) {
        res = await sb.rpc('criar_pedido_escrow', { p_anuncio_id: bi.anuncioId });
      }

      if (res.error) {
        return showToast(res.error.message || 'Não foi possível criar o pedido.', true);
      }

      const pedido = Array.isArray(res.data) ? res.data[0] : res.data;
      if (pedido?.pin_entrega) pins.push(pedido.pin_entrega);
      if (pedido?.id) lastPedidoId = String(pedido.id);
    }

    bagItems = [];
    bagItem = null;
    appliedCoupon = null;
    bagScheduleMode = 'agora';
    closeSheet('modalBag');
    showToast(pins.length ? `Pedido enviado! Seu PIN de entrega: ${pins.join(' / ')}` : 'Pedido enviado para a loja!');
    await loadCatalogData();
    await loadOrdersAndOffers();
    await loadNotifications();
    switchTab('pedidos');
    switchPedidosSub('ativos');
    if (lastPedidoId) openOrderTrackModal(lastPedidoId);
  } catch (err) {
    showToast(`Erro de conexão: ${err?.message || 'tente novamente.'}`, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ============================================================================
   7. CHAT EM TEMPO REAL DO PEDIDO (COMPRADOR <-> VENDEDOR)
   ============================================================================ */
function closeOrderChatModal() {
  if (activeChatChannel && sb) {
    sb.removeChannel(activeChatChannel);
    activeChatChannel = null;
  }
  activeChatPedidoId = null;
  closeSheet('modalOrderChat');
}

async function openOrderChatModal(pedidoId) {
  if (!requireUser(() => openOrderChatModal(pedidoId))) return;
  const p = cachedPedidos.find(x => String(x.id) === String(pedidoId));
  if (!p) return showToast('Pedido não encontrado.', true);

  activeChatPedidoId = String(pedidoId);
  const a = allAnuncios.find(x => String(x.id) === String(p.anuncio_id));
  const isBuyer = p.comprador_id === currentUser.id;

  document.getElementById('chatModalTitle').textContent = a ? `Chat · ${a.titulo}` : `Chat · Pedido #${activeChatPedidoId.slice(0, 6)}`;
  document.getElementById('chatModalSub').textContent = isBuyer ? 'Conversa direta com a loja / vendedor' : 'Conversa direta com o comprador';

  const quickMsgs = isBuyer
    ? ['Já estou a caminho!', 'Qual o endereço exato?', 'Posso testar hoje?', 'Tem capa ou case incluso?']
    : ['Instrumento revisado e afinado!', 'Pronto para retirada e teste!', 'Saiu para entrega!', 'Combinado, te aguardo!'];

  document.getElementById('chatQuickReplies').innerHTML = quickMsgs
    .map(m => `<button type="button" class="chat-quick-btn" onclick="sendChatQuick('${esc(m)}')">${esc(m)}</button>`)
    .join('');

  document.getElementById('chatThread').innerHTML = '<div style="text-align:center;font-size:12.5px;color:var(--muted);padding:24px 0;">Carregando conversa...</div>';
  openSheet('modalOrderChat');

  await loadChatMessages(activeChatPedidoId);

  // Realtime subscription
  if (activeChatChannel && sb) sb.removeChannel(activeChatChannel);
  if (sb) {
    activeChatChannel = sb.channel(`chat-pedido-${activeChatPedidoId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'mensagens_pedido',
        filter: `pedido_id=eq.${activeChatPedidoId}`
      }, () => {
        if (activeChatPedidoId) loadChatMessages(activeChatPedidoId);
      })
      .subscribe();
  }
}

async function loadChatMessages(pedidoId) {
  const thread = document.getElementById('chatThread');
  if (!thread || !sb) return;
  try {
    const { data, error } = await sb.rpc('obter_mensagens_pedido', { p_pedido_id: String(pedidoId) });
    if (error) {
      if (isMissingRpcOrTable(error)) {
        thread.innerHTML = `<div style="text-align:center;font-size:12.5px;color:var(--muted);padding:20px;">Execute <strong>supabase/ifood_completo.sql</strong> no Supabase para ativar o chat em tempo real.</div>`;
        return;
      }
      thread.innerHTML = `<div style="text-align:center;font-size:12.5px;color:var(--danger);padding:20px;">${esc(error.message)}</div>`;
      return;
    }

    const msgs = data || [];
    if (!msgs.length) {
      thread.innerHTML = `<div style="text-align:center;font-size:12.5px;color:var(--muted);padding:28px 10px;">Nenhuma mensagem ainda. Use um atalho abaixo ou envie uma mensagem para combinar o teste/entrega!</div>`;
    } else {
      thread.innerHTML = msgs.map(m => {
        const isMe = m.remetente_id === currentUser.id;
        return `
          <div class="chat-bubble ${isMe ? 'me' : 'them'}">
            <div>${esc(m.mensagem)}</div>
            <span class="chat-bubble-meta">${isMe ? 'Você' : (m.remetente_papel === 'vendedor' ? 'Loja' : 'Comprador')} · ${esc(formatTimeShort(m.created_at))}</span>
          </div>
        `;
      }).join('');
      thread.scrollTop = thread.scrollHeight;
    }

    // Zera badge local de não lidas deste pedido
    const pObj = cachedPedidos.find(x => String(x.id) === String(pedidoId));
    if (pObj && pObj.mensagens_nao_lidas) {
      pObj.mensagens_nao_lidas = 0;
      renderOrdersPanels();
    }
  } catch (err) {
    thread.innerHTML = `<div style="text-align:center;font-size:12.5px;color:var(--danger);padding:20px;">Erro ao carregar chat.</div>`;
  }
}

function sendChatQuick(text) {
  const inp = document.getElementById('chatInputMsg');
  if (inp) inp.value = text;
  sendChatMessage();
}

async function sendChatMessage(ev) {
  if (ev) ev.preventDefault();
  if (!activeChatPedidoId || !currentUser || !sb) return;
  const inp = document.getElementById('chatInputMsg');
  const text = (inp?.value || '').trim();
  if (!text) return;
  inp.value = '';

  const { error } = await sb.rpc('enviar_mensagem_pedido', {
    p_pedido_id: activeChatPedidoId,
    p_mensagem: text
  });
  if (error) {
    if (isMissingRpcOrTable(error)) return showToast('Execute supabase/ifood_completo.sql no Supabase para enviar mensagens.', true);
    return showToast(error.message || 'Erro ao enviar mensagem.', true);
  }
  await loadChatMessages(activeChatPedidoId);
}

/* ============================================================================
   8. TELA DE ACOMPANHAMENTO AO VIVO DO PEDIDO (ESTILO IFOOD TRACKING)
   ============================================================================ */
function openOrderTrackModal(pedidoId) {
  const p = cachedPedidos.find(x => String(x.id) === String(pedidoId));
  if (!p) return showToast('Pedido não encontrado.', true);

  const a = allAnuncios.find(x => String(x.id) === String(p.anuncio_id));
  const titulo = a ? a.titulo : `Instrumento #${String(p.anuncio_id || '').slice(0, 6)}`;
  const seller = a ? getSellerDisplay(a) : { name: 'Loja Clave', tempo: '30–60 min' };
  const st = (p.status || 'aguardando_confirmacao').toLowerCase();
  const info = getOrderStatusInfo(st, p.tipo_entrega);
  const pct = st === 'cancelado' ? 0 : (info.step === 1 ? 25 : info.step === 2 ? 55 : info.step === 3 ? 85 : 100);
  const isBuyer = currentUser && p.comprador_id === currentUser.id;
  const idSafe = esc(p.id);
  const unread = Number(p.mensagens_nao_lidas || 0);

  document.getElementById('trackModalBody').innerHTML = `
    <div class="track-hero">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span class="clube-pill-gold">Pedido #${esc(String(p.id).slice(0, 8))}</span>
        <span style="font-size:12px;opacity:0.85;">${esc(formatDateTimeShort(p.created_at))}</span>
      </div>
      <h4 style="font-size:19px;font-weight:800;margin:8px 0 2px;">${esc(info.short)}</h4>
      <div style="font-size:13px;opacity:0.9;">${esc(info.label)}</div>
      <div class="track-route-bar"><div class="track-route-fill" style="width:${pct}%;"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:11px;opacity:0.85;">
        <span>Previsão: ${esc(p.agendamento_texto || seller.tempo || 'Hoje')}</span>
        <span>${pct}% concluído</span>
      </div>
    </div>

    ${isBuyer && p.pin_entrega && !['concluido', 'cancelado'].includes(st) ? `
      <div class="track-pin-spotlight">
        <div>
          <span style="display:block;font-size:10.5px;font-weight:800;color:#8a6100;text-transform:uppercase;">Seu código de entrega PIN</span>
          <strong style="font-size:24px;letter-spacing:4px;color:var(--brand-deep);">${esc(p.pin_entrega)}</strong>
          <span style="display:block;font-size:11.5px;color:#6b5200;">Só informe após testar o instrumento</span>
        </div>
        <button type="button" class="btn btn-gold btn-sm" onclick="copyPin('${esc(p.pin_entrega)}')">Copiar PIN</button>
      </div>
    ` : ''}

    <div style="background:var(--surface-subtle);border-radius:14px;padding:12px 14px;margin-bottom:12px;font-size:13px;">
      <strong style="display:block;margin-bottom:6px;">Resumo & Recibo CLV Pay</strong>
      <div class="summary-row"><span>${esc(titulo)}</span><span>${brl(p.valor_instrumento || p.valor_total)}</span></div>
      <div class="summary-row"><span>Entrega</span><span>${Number(p.taxa_entrega || 0) === 0 ? 'Grátis' : brl(p.taxa_entrega)}</span></div>
      ${Number(p.desconto_valor || 0) > 0 ? `<div class="summary-row" style="color:var(--success);font-weight:700;"><span>Cupom ${esc(p.cupom_codigo || '')}</span><span>-${brl(p.desconto_valor)}</span></div>` : ''}
      <div class="summary-row total"><span>Total pago (${esc((p.metodo_pagamento || 'pix').toUpperCase())})</span><span>${brl(p.valor_total)}</span></div>
      <div style="font-size:12px;color:var(--muted);margin-top:8px;">
        ${p.tipo_entrega === 'entrega' ? `🚚 ${esc(p.endereco_entrega || 'Endereço a combinar')}` : '🤝 Retirada e teste presencial com o vendedor'}
        ${p.agendamento_texto ? `<br/>📅 ${esc(p.agendamento_texto)}` : ''}
      </div>
    </div>

    <div class="track-actions-grid">
      <button type="button" class="btn btn-primary" onclick="closeSheet('modalOrderTrack'); openOrderChatModal('${idSafe}')">
        <i data-lucide="message-circle" style="width:16px;height:16px;"></i> Chat ${unread > 0 ? `<span class="unread-chat-pill">${unread}</span>` : ''}
      </button>
      <button type="button" class="btn btn-soft" onclick="closeSheet('modalOrderTrack'); openFeedbackModal()">
        <i data-lucide="life-buoy" style="width:16px;height:16px;"></i> Ajuda
      </button>
    </div>
  `;
  openSheet('modalOrderTrack');
}

/* ============================================================================
   9. CENTRAL DE NOTIFICAÇÕES (SININHO AO VIVO)
   ============================================================================ */
async function loadNotifications() {
  if (!currentUser || !sb) return;
  try {
    const { data, error } = await sb.from('notificacoes')
      .select('*')
      .eq('user_id', currentUser.id)
      .order('created_at', { ascending: false })
      .limit(30);
    if (!error && data) {
      cachedNotificacoes = data;
      updateNotifBadge();
    }
  } catch {}
}

function subscribeNotificationsRealtime() {
  if (!currentUser || !sb) return;
  if (notifRealtimeChannel) sb.removeChannel(notifRealtimeChannel);
  notifRealtimeChannel = sb.channel(`notifs-${currentUser.id}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'notificacoes',
      filter: `user_id=eq.${currentUser.id}`
    }, (payload) => {
      if (payload?.new) {
        cachedNotificacoes = [payload.new, ...cachedNotificacoes];
        updateNotifBadge();
        showToast(`🔔 ${payload.new.titulo}`);
        loadOrdersAndOffers();
      }
    })
    .subscribe();
}

function updateNotifBadge() {
  const unread = cachedNotificacoes.filter(n => !n.lida).length;
  const badge = document.getElementById('notifCountBadge');
  if (badge) {
    badge.textContent = unread > 9 ? '9+' : String(unread);
    badge.classList.toggle('show', unread > 0);
  }
}

async function openNotificationsModal() {
  if (!currentUser) {
    openAuthModal('perfil');
    return showToast('Entre na sua conta para ver suas notificações.');
  }
  await loadNotifications();
  const body = document.getElementById('notificationsModalBody');
  const unread = cachedNotificacoes.filter(n => !n.lida).length;

  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <span style="font-size:12.5px;color:var(--muted);">${unread ? `${unread} não lida${unread > 1 ? 's' : ''}` : 'Tudo em dia'}</span>
      ${unread ? `<button type="button" style="border:none;background:none;color:var(--brand);font-size:12.5px;font-weight:700;cursor:pointer;" onclick="markAllNotifsRead()">Marcar todas como lidas</button>` : ''}
    </div>
    ${cachedNotificacoes.length ? cachedNotificacoes.map(n => {
      const ico = n.tipo === 'chat' ? 'message-circle' : n.tipo === 'clube' ? 'crown' : n.tipo === 'cupom' ? 'ticket' : 'package';
      const clickAction = n.pedido_id
        ? (n.tipo === 'chat' ? `closeSheet('modalNotifications'); openOrderChatModal('${esc(n.pedido_id)}')` : `closeSheet('modalNotifications'); openOrderTrackModal('${esc(n.pedido_id)}')`)
        : `closeSheet('modalNotifications')`;
      return `
        <div class="notif-item ${n.lida ? '' : 'unread'}" onclick="${clickAction}">
          <span class="notif-ico"><i data-lucide="${ico}" style="width:16px;height:16px;"></i></span>
          <div style="min-width:0;flex:1;">
            <strong style="display:block;font-size:13.5px;">${esc(n.titulo)}</strong>
            <div style="font-size:12.5px;color:var(--text-sec);margin-top:2px;">${esc(n.mensagem)}</div>
            <span style="font-size:11px;color:var(--muted);">${esc(formatDateTimeShort(n.created_at))}</span>
          </div>
        </div>
      `;
    }).join('') : '<div class="empty-box">Suas atualizações de pedidos, chat e cupons aparecerão aqui em tempo real.</div>'}
  `;
  openSheet('modalNotifications');
}

async function markAllNotifsRead() {
  cachedNotificacoes = cachedNotificacoes.map(n => ({ ...n, lida: true }));
  updateNotifBadge();
  if (sb) {
    try { await sb.rpc('marcar_notificacoes_lidas'); } catch {}
  }
  openNotificationsModal();
}

/* ============================================================================
   10. SUPER LUTHIER, FAVORITAR LOJA E AVALIAÇÕES PÚBLICAS DA LOJA
   ============================================================================ */
async function toggleFollowStore(sellerId) {
  const idStr = String(sellerId || '');
  if (!idStr) return;
  const following = favStoreIds.has(idStr);
  if (following) {
    favStoreIds.delete(idStr);
    showToast('Loja removida das suas favoritas.');
    if (currentUser && sb) {
      sb.from('lojas_favoritas').delete().eq('user_id', currentUser.id).eq('vendedor_id', idStr).catch(() => {});
    }
  } else {
    favStoreIds.add(idStr);
    showToast('♥ Loja salva nas suas favoritas!');
    if (currentUser && sb) {
      sb.from('lojas_favoritas').upsert({ user_id: currentUser.id, vendedor_id: idStr }).catch(() => {});
    }
  }
  localStorage.setItem('clv_fav_stores', JSON.stringify([...favStoreIds]));
  openStoreModalIfood(idStr);
}

async function openStoreModalIfood(sellerId) {
  if (!sellerId) return;
  const store = storesByUser.get(sellerId);
  const items = allAnuncios.filter(a => getSellerId(a) === sellerId);
  const rating = ratingsBySeller.get(sellerId);
  const isSuper = Boolean(rating && Number(String(rating.avg).replace(',', '.')) >= 4.7 && Number(rating.count) >= 2);
  const following = favStoreIds.has(String(sellerId));
  const name = store?.nome_loja || items[0]?.marca_luthier || 'Acervo Clave';
  const cidade = store?.cidade || items[0]?.cidade || 'Brasil';
  const bio = store?.bio || 'Vendedor verificado na CLV · Clave com proteção Escrow 5%.';

  document.getElementById('storeSheetContent').innerHTML = `
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px;padding-right:34px;">
      <div style="display:flex;align-items:center;gap:12px;min-width:0;">
        <div class="store-circle verified" style="width:54px;height:54px;font-size:16px;flex-shrink:0;">${esc(name.slice(0, 2).toUpperCase())}</div>
        <div style="min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <h3 style="font-size:18px;font-weight:800;">${esc(name)}</h3>
            ${isSuper ? '<span class="super-badge">★ Super Luthier</span>' : ''}
          </div>
          <div style="font-size:12.5px;color:var(--text-sec);display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;">
            <span class="star-score">★ ${esc(rating ? `${rating.avg} (${rating.count})` : 'Novo')}</span>
            <span>•</span>
            <span>${esc(store?.tipo_loja || 'Músico Verificado')}</span>
            <span>•</span>
            <span>${esc(cidade)}</span>
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:2px;">
            ⏱ ${esc(store?.tempo_estimado || '30–60 min')} · ${Number(store?.taxa_entrega || 0) === 0 ? 'Entrega grátis' : `Entrega ${brl(store.taxa_entrega)}`}
          </div>
        </div>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <button type="button" class="btn ${following ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="toggleFollowStore('${esc(sellerId)}')">
        <i data-lucide="heart" style="width:14px;height:14px;"></i> ${following ? 'Seguindo loja' : 'Seguir loja'}
      </button>
    </div>

    <p style="font-size:13px;color:var(--text-sec);margin-bottom:14px;">${esc(bio)}</p>
    <div class="thick-divider" style="margin:0 -18px 12px;"></div>
    <h4 style="font-size:14.5px;font-weight:800;margin-bottom:6px;">Catálogo (${items.length})</h4>
    <div class="ifood-feed" style="grid-template-columns:1fr;margin-bottom:14px;">
      ${items.length ? items.map(a => renderInstrumentRow(a)).join('') : '<div class="empty-box">Nenhum instrumento ativo no momento.</div>'}
    </div>

    <div class="thick-divider" style="margin:0 -18px 12px;"></div>
    <h4 style="font-size:14.5px;font-weight:800;margin-bottom:8px;">Avaliações de compradores</h4>
    <div id="storeReviewsBox" style="font-size:12.5px;color:var(--muted);">Carregando avaliações...</div>
  `;
  openSheet('modalStore');

  // Busca avaliações públicas da loja
  const revBox = document.getElementById('storeReviewsBox');
  if (sb && revBox) {
    try {
      const { data } = await sb.from('avaliacoes')
        .select('nota, comentario, created_at')
        .eq('vendedor_id', sellerId)
        .order('created_at', { ascending: false })
        .limit(10);
      if (data && data.length) {
        revBox.innerHTML = data.map(r => `
          <div class="review-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
              <strong style="color:#b8860b;">${'★'.repeat(Math.max(1, Math.min(5, Number(r.nota || 5))))}</strong>
              <span style="font-size:11px;color:var(--muted);">${esc(formatDateTimeShort(r.created_at))}</span>
            </div>
            <div style="color:var(--text-sec);">${esc(r.comentario || 'Compra concluída com sucesso via CLV Pay.')}</div>
          </div>
        `).join('');
      } else {
        revBox.innerHTML = '<div style="padding:10px 0;">Esta loja ainda não recebeu comentários escritos.</div>';
      }
    } catch {
      revBox.innerHTML = '';
    }
  }
}


/* ============================================================================
   11. INTERAÇÃO DE ABERTURA ESTILO IFOOD (SPLASH ANIMADA + MICRO-INTERAÇÕES)
   ============================================================================ */
function initLaunchExperience() {
  // 1) Saudação dinâmica por horário (Bom dia / Boa tarde / Boa noite)
  const greetEl = document.getElementById('homeGreetingText');
  if (greetEl) {
    const h = new Date().getHours();
    const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    greetEl.textContent = `${saud}! O que vamos tocar hoje?`;
  }

  // 2) Splash Screen animada na primeira abertura da sessão (1.15s)
  const splash = document.getElementById('claveSplash');
  const homeScreen = document.getElementById('screen-inicio');
  if (splash) {
    const alreadyPlayed = sessionStorage.getItem('clv_splash_done') === '1';
    if (alreadyPlayed) {
      splash.classList.add('gone');
    } else {
      sessionStorage.setItem('clv_splash_done', '1');
      setTimeout(() => {
        splash.classList.add('leaving');
        if (homeScreen) {
          homeScreen.classList.add('home-entering');
          setTimeout(() => homeScreen.classList.remove('home-entering'), 700);
        }
        setTimeout(() => splash.classList.add('gone'), 440);
      }, 1150);
    }
  }

  // 3) Sombra dinâmica no topo ao rolar (estilo iFood nativo)
  const topbar = document.getElementById('appTopbar');
  if (topbar && !window.__clvScrollBound) {
    window.__clvScrollBound = true;
    window.addEventListener('scroll', () => {
      topbar.classList.toggle('scrolled', window.scrollY > 8);
    }, { passive: true });
  }

  // 4) Bolinhas indicadoras do carrossel de banners
  const scroller = document.getElementById('homeBannersScroll');
  const dotsWrap = document.getElementById('bannerDots');
  if (scroller && dotsWrap && !scroller.dataset.dotsBound) {
    scroller.dataset.dotsBound = '1';
    const dots = Array.from(dotsWrap.querySelectorAll('.banner-dot'));
    scroller.addEventListener('scroll', () => {
      const maxScroll = Math.max(1, scroller.scrollWidth - scroller.clientWidth);
      const ratio = scroller.scrollLeft / maxScroll;
      const idx = Math.min(dots.length - 1, Math.max(0, Math.round(ratio * (dots.length - 1))));
      dots.forEach((d, i) => d.classList.toggle('active', i === idx));
    }, { passive: true });
  }
}
