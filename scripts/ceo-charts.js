/* ============================================================================
   CLV · CLAVE — MOTOR EXECUTIVO DE GRÁFICOS & MÉTRICAS DO DONO (CEO)
   Zero dependências externas (100% SVG/JS nativo, responsivo e interativo)
   ============================================================================ */

let ceoRangeDays = 30; // 7 | 30 | 90 | 0 (todo período)

function ceoEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function ceoBrl(v) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function ceoBrlShort(v) {
  const n = Number(v || 0);
  if (n >= 1000000) return `R$ ${(n / 1000000).toFixed(1).replace('.', ',')}M`;
  if (n >= 1000) return `R$ ${(n / 1000).toFixed(1).replace('.', ',')}k`;
  return `R$ ${Math.round(n)}`;
}

function ceoPct(part, total) {
  if (!total || total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

function dayKeySP(iso) {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
    return fmt.format(d); // YYYY-MM-DD
  } catch {
    return String(iso).slice(0, 10);
  }
}

function dayLabelBR(ymd) {
  if (!ymd || ymd.length < 10) return ymd || '';
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
}

function buildDayAxis(daysCount) {
  const out = [];
  const count = Math.max(7, Math.min(90, daysCount || 30));
  const now = Date.now();
  for (let i = count - 1; i >= 0; i--) {
    out.push(dayKeySP(new Date(now - i * 86400000).toISOString()));
  }
  return out;
}

function filterByRange(list, days, offsetDays = 0) {
  if (!days || days <= 0) return offsetDays === 0 ? list : [];
  const endMs = Date.now() - offsetDays * 86400000;
  const startMs = endMs - days * 86400000;
  return list.filter(item => {
    const t = new Date(item.created_at || 0).getTime();
    return t >= startMs && t <= endMs;
  });
}

function setCeoRange(days, btn) {
  ceoRangeDays = Number(days || 0);
  document.querySelectorAll('.ceo-range-btn').forEach(b => b.classList.toggle('active', b === btn));
  if (typeof renderCeoDashboard === 'function') renderCeoDashboard();
}

function editCeoMonthlyGoal() {
  const cur = Number(localStorage.getItem('clv_ceo_gmv_goal') || 50000);
  const raw = window.prompt('Defina sua meta mensal de GMV (em R$):', String(cur));
  if (raw === null) return;
  const val = Number(String(raw).replace(/[^\d.,]/g, '').replace(',', '.'));
  if (!val || val < 100) return showToast('Informe um valor válido acima de R$ 100.', true);
  localStorage.setItem('clv_ceo_gmv_goal', String(Math.round(val)));
  renderCeoDashboard();
  showToast(`Meta mensal atualizada para ${ceoBrl(val)}!`);
}

function calcDeltaHtml(curr, prev) {
  if (!ceoRangeDays) return '<span class="ceo-delta neutral">Histórico total</span>';
  if (!prev && !curr) return '<span class="ceo-delta neutral">0% vs período ant.</span>';
  if (!prev && curr > 0) return '<span class="ceo-delta up">▲ Novo no período</span>';
  const pct = ((curr - prev) / prev) * 100;
  const cls = pct >= 0 ? 'up' : 'down';
  const arrow = pct >= 0 ? '▲' : '▼';
  return `<span class="ceo-delta ${cls}">${arrow} ${Math.abs(pct).toFixed(0)}% vs ant.</span>`;
}

/* ============================================================================
   RENDER PRINCIPAL DO PAINEL EXECUTIVO (CEO)
   ============================================================================ */
function renderCeoDashboard() {
  const root = document.getElementById('ceoDashboardRoot');
  if (!root) return;

  const pCurr = filterByRange(pedidos, ceoRangeDays, 0);
  const pPrev = filterByRange(pedidos, ceoRangeDays, ceoRangeDays);
  const aCurr = filterByRange(anuncios, ceoRangeDays, 0);
  const oCurr = filterByRange(ofertas, ceoRangeDays, 0);

  const calcFin = (arr) => {
    let gmv = 0, recReal = 0, recPrev = 0, custodia = 0, validos = 0, concluidos = 0, cancelados = 0, descontos = 0;
    arr.forEach(p => {
      const st = (p.status || 'aguardando_confirmacao').toLowerCase();
      if (st === 'cancelado') { cancelados++; return; }
      const val = Number(p.valor_total || p.valor_instrumento || 0);
      const taxa = Number(p.taxa_chave || p.taxa_escrow || (val * 0.05));
      gmv += val;
      descontos += Number(p.desconto_valor || 0);
      validos++;
      if (st === 'concluido') {
        concluidos++;
        recReal += taxa;
      } else {
        custodia += val;
        recPrev += taxa;
      }
    });
    return { gmv, recReal, recPrev, custodia, validos, concluidos, cancelados, descontos };
  };

  const fin = calcFin(pCurr);
  const finPrev = calcFin(pPrev);
  const ticket = fin.validos ? fin.gmv / fin.validos : 0;
  const takeRate = fin.gmv ? ((fin.recReal + fin.recPrev) / fin.gmv) * 100 : 5.0;
  const cancelRate = pCurr.length ? (fin.cancelados / pCurr.length) * 100 : 0;
  const convRate = anuncios.length ? (fin.validos / Math.max(1, anuncios.length)) * 100 : 0;

  // Dados da RPC segura do CEO (auth.users, Clube CLV, retenção)
  const ceo = window.ceoRpcMetrics || {};
  const totalUsers = ceo.total_usuarios ?? '—';
  const novos30d = ceo.novos_30d ?? 0;
  const clubeAtivos = ceo.clube_ativos ?? 0;
  const mrrClube = Number(ceo.mrr_clube || (clubeAtivos * 14.9));
  const buyersUniq = ceo.compradores_unicos ?? new Set(pedidos.filter(p => p.status !== 'cancelado').map(p => p.comprador_id)).size;
  const buyersRec = ceo.compradores_recorrentes ?? 0;
  const recompraPct = buyersUniq ? ceoPct(buyersRec, buyersUniq) : 0;

  // Avaliações & NPS
  const avList = window.adminAvaliacoes || [];
  const avgNota = avList.length
    ? (avList.reduce((acc, r) => acc + Number(r.nota || 0), 0) / avList.length).toFixed(1).replace('.', ',')
    : '—';
  const lojasList = window.adminLojas || [];
  const estoqueAtivo = anuncios.filter(a => (a.status || 'ativo').toLowerCase() === 'ativo');
  const estoqueGmvPotencial = estoqueAtivo.reduce((acc, a) => acc + Number(a.preco || 0), 0);

  // Meta mensal & projeção Run-Rate
  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = Math.max(1, now.getDate());
  const gmvMes = pedidos
    .filter(p => (p.status || '').toLowerCase() !== 'cancelado' && String(dayKeySP(p.created_at) || '').startsWith(monthPrefix))
    .reduce((acc, p) => acc + Number(p.valor_total || p.valor_instrumento || 0), 0);
  const goalMes = Number(localStorage.getItem('clv_ceo_gmv_goal') || 50000);
  const goalPct = Math.min(100, ceoPct(gmvMes, goalMes));
  const runRateMes = (gmvMes / dayOfMonth) * daysInMonth;

  const abertosAlertas = denuncias.length + feedbacks.filter(f => f.status !== 'resolvido').length;

  root.innerHTML = `
    <!-- Barra de Controle Executivo -->
    <div class="ceo-toolbar">
      <div class="ceo-range-group" role="group" aria-label="Período das métricas">
        <button type="button" class="ceo-range-btn ${ceoRangeDays === 7 ? 'active' : ''}" onclick="setCeoRange(7, this)">7 dias</button>
        <button type="button" class="ceo-range-btn ${ceoRangeDays === 30 ? 'active' : ''}" onclick="setCeoRange(30, this)">30 dias</button>
        <button type="button" class="ceo-range-btn ${ceoRangeDays === 90 ? 'active' : ''}" onclick="setCeoRange(90, this)">90 dias</button>
        <button type="button" class="ceo-range-btn ${ceoRangeDays === 0 ? 'active' : ''}" onclick="setCeoRange(0, this)">Todo período</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline" onclick="editCeoMonthlyGoal()"><i data-lucide="target" style="width:14px;height:14px;"></i> Meta Mensal</button>
        <button type="button" class="btn btn-gold" onclick="exportCeoCsv()"><i data-lucide="download" style="width:14px;height:14px;"></i> Exportar CSV</button>
      </div>
    </div>

    ${!window.ceoRpcMetrics ? `
      <div class="ceo-sql-banner">
        <div>
          <strong>Ative métricas de usuários (auth.users), retenção e MRR:</strong>
          Execute <code>supabase/ceo_analytics.sql</code> uma vez no SQL Editor do Supabase para liberar contagem de cadastros diários e taxa de recompra.
        </div>
      </div>
    ` : ''}

    <!-- Barra de Meta Mensal + Run-Rate -->
    <div class="ceo-goal-card">
      <div class="ceo-goal-top">
        <div>
          <span class="ceo-goal-tag">META DE ESCALA DO MÊS</span>
          <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-top:4px;">
            <strong style="font-size:22px;color:#fff;">${ceoBrl(gmvMes)}</strong>
            <span style="font-size:13px;opacity:0.85;">de ${ceoBrl(goalMes)} (${goalPct}%)</span>
          </div>
        </div>
        <div style="text-align:right;">
          <span style="display:block;font-size:11px;opacity:0.78;">Projeção de fechamento (Run-Rate)</span>
          <strong style="font-size:16px;color:#f6c821;">${ceoBrl(runRateMes)}/mês</strong>
        </div>
      </div>
      <div class="ceo-goal-bar"><div class="ceo-goal-fill" style="width:${goalPct}%;"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;opacity:0.82;margin-top:6px;flex-wrap:wrap;gap:6px;">
        <span>Dia ${dayOfMonth} de ${daysInMonth}</span>
        <span>Estoque ativo na vitrine: <strong>${ceoBrl(estoqueGmvPotencial)}</strong> (${estoqueAtivo.length} instrumentos)</span>
      </div>
    </div>

    <!-- 8 KPIs North-Star de Marketplace -->
    <div class="ceo-kpi-grid">
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">GMV no Período</span>
        <strong class="ceo-kpi-val">${ceoBrl(fin.gmv)}</strong>
        ${calcDeltaHtml(fin.gmv, finPrev.gmv)}
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Receita Clave (5% + Clube)</span>
        <strong class="ceo-kpi-val" style="color:var(--green-800);">${ceoBrl(fin.recReal + mrrClube)}</strong>
        <span class="ceo-kpi-sub">+ ${ceoBrl(fin.recPrev)} em custódia</span>
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Ticket Médio & Take Rate</span>
        <strong class="ceo-kpi-val">${ceoBrl(ticket)}</strong>
        <span class="ceo-kpi-sub">Take rate efetivo: ${takeRate.toFixed(1)}%</span>
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Base de Usuários</span>
        <strong class="ceo-kpi-val">${ceoEsc(totalUsers)}</strong>
        <span class="ceo-kpi-sub">${novos30d ? `+${novos30d} nos últimos 30d` : `${lojasList.length} lojas · ${estoqueAtivo.length} anúncios`}</span>
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Conversão & Cancelamento</span>
        <strong class="ceo-kpi-val">${convRate.toFixed(1)}%</strong>
        <span class="ceo-kpi-sub" style="color:${cancelRate > 15 ? 'var(--danger)' : 'var(--muted)'};">Cancelamento: ${cancelRate.toFixed(1)}%</span>
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Clube CLV (MRR Recorrente)</span>
        <strong class="ceo-kpi-val" style="color:#a16207;">${ceoBrl(mrrClube)}</strong>
        <span class="ceo-kpi-sub">${clubeAtivos} assinante${clubeAtivos === 1 ? '' : 's'} ativo${clubeAtivos === 1 ? '' : 's'}</span>
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Recompra & Satisfação</span>
        <strong class="ceo-kpi-val">★ ${ceoEsc(avgNota)}</strong>
        <span class="ceo-kpi-sub">${avList.length} reviews · Recompra ${recompraPct}%</span>
      </div>
      <div class="ceo-kpi">
        <span class="ceo-kpi-lbl">Risco & SLA Aberto</span>
        <strong class="ceo-kpi-val" style="color:${abertosAlertas > 0 ? 'var(--danger)' : 'var(--green-800)'};">${abertosAlertas}</strong>
        <span class="ceo-kpi-sub">${denuncias.length} denúncias · ${feedbacks.filter(f => f.status !== 'resolvido').length} SAC</span>
      </div>
    </div>

    <!-- Linha 1 de Gráficos: Evolução GMV/Receita (largo) + Status Donut -->
    <div class="ceo-charts-row two-one">
      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Evolução de GMV & Receita (5%)</h3>
            <p>Volume transacionado diário vs receita da plataforma</p>
          </div>
          <div class="ceo-legend">
            <span><i style="background:#126138;"></i>GMV</span>
            <span><i style="background:#eab308;"></i>Receita 5%</span>
          </div>
        </div>
        <div id="chartRevenueTrend"></div>
      </div>

      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Status dos Pedidos</h3>
            <p>Saúde da operação e entrega PIN</p>
          </div>
        </div>
        <div id="chartOrderStatus"></div>
      </div>
    </div>

    <!-- Linha 2 de Gráficos: Funil de Conversão + Categorias -->
    <div class="ceo-charts-row one-one">
      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Funil de Conversão do Marketplace</h3>
            <p>Onde os compradores avançam ou desistem</p>
          </div>
        </div>
        <div id="chartFunnel"></div>
      </div>

      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Demanda & Oferta por Categoria</h3>
            <p>Instrumentos ativos na vitrine vs GMV vendido</p>
          </div>
        </div>
        <div id="chartCategories"></div>
      </div>
    </div>

    <!-- Linha 3 de Gráficos: Crescimento Usuários/Anúncios + Cidades Quentes -->
    <div class="ceo-charts-row one-one">
      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Crescimento: Novos Usuários vs Anúncios</h3>
            <p>Ritmo de aquisição e expansão de oferta</p>
          </div>
          <div class="ceo-legend">
            <span><i style="background:#126138;"></i>Usuários</span>
            <span><i style="background:#eab308;"></i>Anúncios</span>
          </div>
        </div>
        <div id="chartGrowth"></div>
      </div>

      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Cidades Quentes (Expansão Regional)</h3>
            <p>Onde investir em marketing e captação de luthiers</p>
          </div>
        </div>
        <div id="chartCities"></div>
      </div>
    </div>

    <!-- Linha 4: Mix Pagamento/Entrega/Cupons + Top Lojas + Insights Automáticos -->
    <div class="ceo-charts-row one-one">
      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Top Lojas / Luthiers & Mix Operacional</h3>
            <p>Pix vs Cartão, Retirada vs Entrega e líderes de venda</p>
          </div>
        </div>
        <div id="chartOpsMix"></div>
      </div>

      <div class="panel ceo-chart-card">
        <div class="ceo-chart-head">
          <div>
            <h3>Alertas & Insights para Escalar</h3>
            <p>Diagnóstico automático gerado pelos dados reais</p>
          </div>
        </div>
        <div id="ceoInsightsBox"></div>
      </div>
    </div>
  `;

  renderRevenueTrendChart(pCurr);
  renderStatusDonutChart(pCurr);
  renderFunnelChart(aCurr, oCurr, pCurr);
  renderCategoryChart(anuncios, pCurr);
  renderGrowthChart(aCurr, ceo.cadastros_diarios || []);
  renderCitiesChart(anuncios, lojasList, pCurr);
  renderOpsMix(pCurr, lojasList, avList);
  renderCeoInsights(fin, pCurr, anuncios, lojasList, avList);
  if (typeof refreshIcons === 'function') refreshIcons();
}

/* ============================================================================
   GRÁFICO 1: ÁREA / LINHA DUPLA — GMV & RECEITA 5%
   ============================================================================ */
function renderRevenueTrendChart(orders) {
  const el = document.getElementById('chartRevenueTrend');
  if (!el) return;
  const daysCount = ceoRangeDays === 0 ? 30 : ceoRangeDays;
  const axis = buildDayAxis(daysCount);
  const byDay = new Map(axis.map(d => [d, { gmv: 0, rev: 0, count: 0 }]));

  orders.forEach(p => {
    if ((p.status || '').toLowerCase() === 'cancelado') return;
    const k = dayKeySP(p.created_at);
    if (!k || !byDay.has(k)) return;
    const row = byDay.get(k);
    const val = Number(p.valor_total || p.valor_instrumento || 0);
    const taxa = Number(p.taxa_chave || p.taxa_escrow || val * 0.05);
    row.gmv += val;
    row.rev += taxa;
    row.count += 1;
  });

  const pts = axis.map(d => ({ dia: d, ...byDay.get(d) }));
  const maxGmv = Math.max(100, ...pts.map(p => p.gmv));

  const W = 560, H = 205, padL = 56, padR = 14, padT = 16, padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const stepX = pts.length > 1 ? plotW / (pts.length - 1) : plotW;

  const yOf = (v) => padT + plotH - (v / maxGmv) * plotH;
  const xOf = (i) => padL + i * stepX;

  const gmvCoords = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.gmv).toFixed(1)}`);
  const revCoords = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.rev * 5).toFixed(1)}`); // Escala visual proporcional 5x para leitura clara
  const areaPath = `M ${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${gmvCoords.join(' L ')} L ${xOf(pts.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const y = padT + plotH * (1 - f);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e9eeea" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#6b7c72">${ceoEsc(ceoBrlShort(maxGmv * f))}</text>
    `;
  }).join('');

  const labelStep = Math.max(1, Math.floor(pts.length / 6));
  const xLabels = pts.map((p, i) => (i % labelStep === 0 || i === pts.length - 1)
    ? `<text x="${xOf(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#6b7c72">${dayLabelBR(p.dia)}</text>`
    : ''
  ).join('');

  const dots = pts.map((p, i) => {
    const tip = `${dayLabelBR(p.dia)} · ${p.count} pedido(s) · GMV ${ceoBrl(p.gmv)} · Receita 5% ${ceoBrl(p.rev)}`;
    return `
      <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(p.gmv).toFixed(1)}" r="${p.gmv > 0 ? 4.2 : 2.2}" fill="${p.gmv > 0 ? '#126138' : '#cbd5cf'}" stroke="#fff" stroke-width="1.5">
        <title>${ceoEsc(tip)}</title>
      </circle>
    `;
  }).join('');

  el.innerHTML = `
    <div class="ceo-svg-wrap">
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="height:auto;display:block;" role="img" aria-label="Evolução de GMV e Receita">
        <defs>
          <linearGradient id="ceoGmvGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#126138" stop-opacity="0.28" />
            <stop offset="100%" stop-color="#126138" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaPath}" fill="url(#ceoGmvGrad)" />
        <polyline fill="none" stroke="#126138" stroke-width="2.5" stroke-linejoin="round" points="${gmvCoords.join(' ')}" />
        <polyline fill="none" stroke="#eab308" stroke-width="2" stroke-dasharray="5 3" stroke-linejoin="round" points="${revCoords.join(' ')}" />
        ${dots}
        ${xLabels}
      </svg>
    </div>
    <div style="font-size:11px;color:var(--muted);margin-top:4px;">Passe o mouse ou toque nos pontos para ver o detalhe exato de cada dia.</div>
  `;
}

/* ============================================================================
   GRÁFICO 2: DONUT — STATUS DOS PEDIDOS
   ============================================================================ */
function renderStatusDonutChart(orders) {
  const el = document.getElementById('chartOrderStatus');
  if (!el) return;
  const counts = {
    aguardando: { label: 'Aguardando loja', color: '#f59e0b', n: 0 },
    preparando: { label: 'Preparando', color: '#0ea5e9', n: 0 },
    entrega: { label: 'Em entrega / PIN', color: '#14b8a6', n: 0 },
    concluido: { label: 'Concluído', color: '#126138', n: 0 },
    cancelado: { label: 'Cancelado', color: '#ef4444', n: 0 }
  };

  orders.forEach(p => {
    const st = (p.status || 'aguardando_confirmacao').toLowerCase();
    if (st === 'concluido') counts.concluido.n++;
    else if (st === 'cancelado') counts.cancelado.n++;
    else if (st === 'confirmado' || st === 'em_preparacao') counts.preparando.n++;
    else if (st === 'em_entrega' || st === 'em_escrow' || st === 'saiu_para_entrega') counts.entrega.n++;
    else counts.aguardando.n++;
  });

  const total = orders.length;
  const entries = Object.values(counts);
  const R = 56, C = 2 * Math.PI * R;
  let offset = 0;

  const slices = total > 0
    ? entries.filter(e => e.n > 0).map(e => {
        const len = (e.n / total) * C;
        const svg = `<circle cx="76" cy="76" r="${R}" fill="none" stroke="${e.color}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 76 76)"><title>${ceoEsc(e.label)}: ${e.n} (${ceoPct(e.n, total)}%)</title></circle>`;
        offset += len;
        return svg;
      }).join('')
    : `<circle cx="76" cy="76" r="${R}" fill="none" stroke="#e5ebe7" stroke-width="18" />`;

  el.innerHTML = `
    <div class="ceo-donut-layout">
      <svg viewBox="0 0 152 152" width="142" height="142" style="flex-shrink:0;" role="img" aria-label="Distribuição de pedidos">
        ${slices}
        <text x="76" y="72" text-anchor="middle" font-size="22" font-weight="800" fill="#072213">${total}</text>
        <text x="76" y="90" text-anchor="middle" font-size="10.5" fill="#6b7c72">pedidos</text>
      </svg>
      <div class="ceo-donut-legend">
        ${entries.map(e => `
          <div class="ceo-donut-row">
            <span style="display:inline-flex;align-items:center;gap:7px;"><i style="width:10px;height:10px;border-radius:3px;background:${e.color};display:inline-block;"></i>${ceoEsc(e.label)}</span>
            <strong>${e.n} <small style="color:var(--muted);font-weight:600;">(${ceoPct(e.n, total)}%)</small></strong>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

/* ============================================================================
   GRÁFICO 3: FUNIL DE CONVERSÃO DO MARKETPLACE
   ============================================================================ */
function renderFunnelChart(aList, oList, pList) {
  const el = document.getElementById('chartFunnel');
  if (!el) return;

  const totalAnuncios = anuncios.length;
  const totalOfertas = oList.length;
  const totalPedidos = pList.length;
  const aceitos = pList.filter(p => ['confirmado', 'em_entrega', 'em_escrow', 'concluido'].includes((p.status || '').toLowerCase())).length;
  const concluidos = pList.filter(p => (p.status || '').toLowerCase() === 'concluido').length;

  const stages = [
    { label: 'Instrumentos na vitrine', val: totalAnuncios, color: '#0a3c22' },
    { label: 'Ofertas / propostas enviadas', val: totalOfertas, color: '#126138' },
    { label: 'Pedidos criados no checkout', val: totalPedidos, color: '#1b824d' },
    { label: 'Aceitos pela loja / vendedor', val: aceitos, color: '#d99b00' },
    { label: 'Concluídos com código PIN', val: concluidos, color: '#16a34a' }
  ];

  const baseMax = Math.max(1, ...stages.map(s => s.val));
  el.innerHTML = stages.map((s, idx) => {
    const w = Math.max(6, Math.round((s.val / baseMax) * 100));
    const prev = idx > 0 ? stages[idx - 1].val : s.val;
    const convTxt = idx === 0 ? 'Base 100%' : (prev > 0 ? `${ceoPct(s.val, prev)}% da etapa ant.` : '—');
    return `
      <div class="ceo-bar-row">
        <div class="ceo-bar-meta">
          <span>${ceoEsc(s.label)}</span>
          <strong>${s.val} <small style="color:var(--muted);font-weight:600;">(${convTxt})</small></strong>
        </div>
        <div class="ceo-bar-track"><div class="ceo-bar-fill" style="width:${w}%;background:${s.color};"></div></div>
      </div>
    `;
  }).join('');
}

/* ============================================================================
   GRÁFICO 4: CATEGORIAS (OFERTA VS GMV VENDIDO)
   ============================================================================ */
function renderCategoryChart(allListings, orders) {
  const el = document.getElementById('chartCategories');
  if (!el) return;

  const map = new Map();
  const norm = (c) => {
    const s = String(c || 'Outros').trim();
    return s || 'Outros';
  };

  allListings.forEach(a => {
    const k = norm(a.categoria);
    const cur = map.get(k) || { cat: k, oferta: 0, gmv: 0, valorVitrine: 0 };
    cur.oferta += 1;
    cur.valorVitrine += Number(a.preco || 0);
    map.set(k, cur);
  });

  orders.forEach(p => {
    if ((p.status || '').toLowerCase() === 'cancelado') return;
    const a = allListings.find(x => String(x.id) === String(p.anuncio_id));
    const k = norm(a?.categoria);
    const cur = map.get(k) || { cat: k, oferta: 0, gmv: 0, valorVitrine: 0 };
    cur.gmv += Number(p.valor_total || p.valor_instrumento || 0);
    map.set(k, cur);
  });

  const rows = [...map.values()].sort((a, b) => (b.gmv + b.valorVitrine * 0.1) - (a.gmv + a.valorVitrine * 0.1)).slice(0, 6);
  if (!rows.length) {
    el.innerHTML = '<div class="empty-state">Sem instrumentos cadastrados ainda.</div>';
    return;
  }

  const maxMetric = Math.max(1, ...rows.map(r => Math.max(r.gmv, r.valorVitrine)));
  el.innerHTML = rows.map(r => {
    const wVit = Math.max(6, Math.round((r.valorVitrine / maxMetric) * 100));
    const wGmv = r.gmv > 0 ? Math.max(6, Math.round((r.gmv / maxMetric) * 100)) : 0;
    return `
      <div class="ceo-bar-row">
        <div class="ceo-bar-meta">
          <strong>${ceoEsc(r.cat)} <small style="color:var(--muted);font-weight:600;">(${r.oferta} itens)</small></strong>
          <span>Vendido: <strong style="color:var(--green-800);">${ceoBrlShort(r.gmv)}</strong> · Vitrine: ${ceoBrlShort(r.valorVitrine)}</span>
        </div>
        <div class="ceo-bar-track">
          <div class="ceo-bar-fill" style="width:${wVit}%;background:#cde5d6;"></div>
          ${wGmv ? `<div class="ceo-bar-fill overlay" style="width:${wGmv}%;background:#126138;"></div>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

/* ============================================================================
   GRÁFICO 5: CRESCIMENTO (USUÁRIOS VS NOVOS ANÚNCIOS)
   ============================================================================ */
function renderGrowthChart(listingsInRange, dailySignups) {
  const el = document.getElementById('chartGrowth');
  if (!el) return;

  const days = ceoRangeDays === 7 ? 7 : 14;
  const axis = buildDayAxis(days);
  const signupMap = new Map((dailySignups || []).map(r => [r.dia, Number(r.total || 0)]));
  const listMap = new Map();
  listingsInRange.forEach(a => {
    const k = dayKeySP(a.created_at);
    if (k) listMap.set(k, (listMap.get(k) || 0) + 1);
  });

  const data = axis.map(d => ({ dia: d, users: signupMap.get(d) || 0, ads: listMap.get(d) || 0 }));
  const maxVal = Math.max(2, ...data.map(d => Math.max(d.users, d.ads)));

  const W = 440, H = 180, padL = 32, padR = 10, padT = 14, padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const groupW = plotW / data.length;
  const barW = Math.max(5, Math.min(14, (groupW - 6) / 2));

  const bars = data.map((d, i) => {
    const gx = padL + i * groupW + (groupW - barW * 2 - 2) / 2;
    const hU = (d.users / maxVal) * plotH;
    const hA = (d.ads / maxVal) * plotH;
    const yU = padT + plotH - hU;
    const yA = padT + plotH - hA;
    const lbl = (i % 2 === 0 || i === data.length - 1)
      ? `<text x="${(gx + barW).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9.5" fill="#6b7c72">${dayLabelBR(d.dia)}</text>`
      : '';
    return `
      <rect x="${gx.toFixed(1)}" y="${yU.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, hU).toFixed(1)}" rx="3" fill="#126138"><title>${dayLabelBR(d.dia)} · ${d.users} novos usuários</title></rect>
      <rect x="${(gx + barW + 2).toFixed(1)}" y="${yA.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, hA).toFixed(1)}" rx="3" fill="#eab308"><title>${dayLabelBR(d.dia)} · ${d.ads} novos anúncios</title></rect>
      ${lbl}
    `;
  }).join('');

  el.innerHTML = `
    <div class="ceo-svg-wrap">
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="height:auto;display:block;" role="img" aria-label="Crescimento de usuários e anúncios">
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#d9e3dd" />
        <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#6b7c72">${maxVal}</text>
        <text x="${padL - 6}" y="${padT + plotH}" text-anchor="end" font-size="10" fill="#6b7c72">0</text>
        ${bars}
      </svg>
    </div>
  `;
}

/* ============================================================================
   GRÁFICO 6: CIDADES QUENTES (EXPANSÃO GEOGRÁFICA)
   ============================================================================ */
function renderCitiesChart(allListings, storesList, orders) {
  const el = document.getElementById('chartCities');
  if (!el) return;

  const cityMap = new Map();
  const addCity = (raw, field) => {
    const city = String(raw || '').trim() || 'Brasil (sem cidade)';
    const cur = cityMap.get(city) || { city, ads: 0, stores: 0, orders: 0 };
    cur[field] += 1;
    cityMap.set(city, cur);
  };

  allListings.forEach(a => addCity(a.cidade, 'ads'));
  storesList.forEach(s => addCity(s.cidade, 'stores'));
  orders.forEach(p => {
    const a = allListings.find(x => String(x.id) === String(p.anuncio_id));
    addCity(a?.cidade, 'orders');
  });

  const rows = [...cityMap.values()].sort((a, b) => (b.orders * 3 + b.ads + b.stores) - (a.orders * 3 + a.ads + a.stores)).slice(0, 6);
  if (!rows.length) {
    el.innerHTML = '<div class="empty-state">Cadastros de cidades aparecerão aqui conforme a base crescer.</div>';
    return;
  }

  const maxScore = Math.max(1, ...rows.map(r => r.ads + r.stores + r.orders));
  el.innerHTML = rows.map(r => {
    const score = r.ads + r.stores + r.orders;
    const w = Math.max(10, Math.round((score / maxScore) * 100));
    return `
      <div class="ceo-bar-row">
        <div class="ceo-bar-meta">
          <strong>📍 ${ceoEsc(r.city)}</strong>
          <span>${r.ads} anúncios · ${r.stores} lojas · <strong>${r.orders} pedidos</strong></span>
        </div>
        <div class="ceo-bar-track"><div class="ceo-bar-fill" style="width:${w}%;background:linear-gradient(90deg,#0b3b22,#198754);"></div></div>
      </div>
    `;
  }).join('');
}

/* ============================================================================
   GRÁFICO 7: MIX OPERACIONAL (PIX VS CARTÃO, RETIRADA VS ENTREGA, TOP LOJAS)
   ============================================================================ */
function renderOpsMix(orders, storesList, avList) {
  const el = document.getElementById('chartOpsMix');
  if (!el) return;

  const valid = orders.filter(p => (p.status || '').toLowerCase() !== 'cancelado');
  const pixN = valid.filter(p => (p.metodo_pagamento || 'pix').toLowerCase() === 'pix').length;
  const cardN = valid.length - pixN;
  const retN = valid.filter(p => (p.tipo_entrega || 'retirada').toLowerCase() === 'retirada').length;
  const entN = valid.length - retN;
  const cupomN = valid.filter(p => Boolean(p.cupom_codigo)).length;

  const pixPct = valid.length ? ceoPct(pixN, valid.length) : 100;
  const retPct = valid.length ? ceoPct(retN, valid.length) : 100;

  // Ranking Top Lojas
  const sellerStats = new Map();
  valid.forEach(p => {
    const sid = p.vendedor_id || 'desconhecido';
    const cur = sellerStats.get(sid) || { id: sid, gmv: 0, pedidos: 0 };
    cur.gmv += Number(p.valor_total || p.valor_instrumento || 0);
    cur.pedidos += 1;
    sellerStats.set(sid, cur);
  });
  storesList.forEach(s => {
    if (!sellerStats.has(s.user_id)) sellerStats.set(s.user_id, { id: s.user_id, gmv: 0, pedidos: 0 });
  });

  const topStores = [...sellerStats.values()]
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, 4)
    .map(st => {
      const store = storesList.find(s => s.user_id === st.id);
      const revs = avList.filter(r => r.vendedor_id === st.id);
      const avg = revs.length ? (revs.reduce((a, b) => a + Number(b.nota || 0), 0) / revs.length).toFixed(1) : 'Novo';
      return { name: store?.nome_loja || `Vendedor #${String(st.id).slice(0, 6)}`, gmv: st.gmv, pedidos: st.pedidos, avg };
    });

  el.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
      <div class="ceo-mini-box">
        <span style="font-size:11.5px;color:var(--muted);font-weight:700;">PAGAMENTO (CLV PAY)</span>
        <div style="font-size:13px;font-weight:800;margin:4px 0;">⚡ Pix ${pixPct}% · 💳 Cartão ${(100 - pixPct).toFixed(1)}%</div>
        <div class="ceo-bar-track"><div class="ceo-bar-fill" style="width:${pixPct}%;background:#126138;"></div></div>
      </div>
      <div class="ceo-mini-box">
        <span style="font-size:11.5px;color:var(--muted);font-weight:700;">LOGÍSTICA</span>
        <div style="font-size:13px;font-weight:800;margin:4px 0;">🤝 Retirada ${retPct}% · 🚚 Entrega ${(100 - retPct).toFixed(1)}%</div>
        <div class="ceo-bar-track"><div class="ceo-bar-fill" style="width:${retPct}%;background:#eab308;"></div></div>
      </div>
    </div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">🎟️ Pedidos com cupom aplicado: <strong>${cupomN}</strong> (${ceoPct(cupomN, valid.length)}%)</div>
    <strong style="display:block;font-size:12.5px;margin-bottom:6px;color:var(--green-950);">Top Lojas & Luthiers</strong>
    ${topStores.length ? topStores.map((s, idx) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border);font-size:12.5px;">
        <span><strong>#${idx + 1}</strong> ${ceoEsc(s.name)} <small style="color:#b8860b;">★ ${ceoEsc(s.avg)}</small></span>
        <span><strong>${ceoBrl(s.gmv)}</strong> <small style="color:var(--muted);">(${s.pedidos} ped.)</small></span>
      </div>
    `).join('') : '<div style="font-size:12.5px;color:var(--muted);">Nenhuma loja parceira cadastrada ainda.</div>'}
  `;
}

/* ============================================================================
   MOTOR DE INSIGHTS ACIONÁVEIS PARA ESCALA
   ============================================================================ */
function renderCeoInsights(fin, orders, allListings, storesList, avList) {
  const el = document.getElementById('ceoInsightsBox');
  if (!el) return;

  const insights = [];
  const ativos = allListings.filter(a => (a.status || 'ativo').toLowerCase() === 'ativo');
  const comVideo = ativos.filter(a => Boolean(a.video_url)).length;
  const comSerie = ativos.filter(a => Boolean(a.numero_serie)).length;
  const parados = orders.filter(p => (p.status || '').toLowerCase() === 'aguardando_confirmacao').length;

  if (parados > 0) {
    insights.push({
      level: 'warn',
      title: `${parados} pedido(s) aguardando aceite da loja`,
      desc: 'Tempo de resposta rápido é o maior fator de conversão no padrão iFood. Acione o vendedor pelo chat ou painel.'
    });
  }

  if (ativos.length > 0) {
    const pctVideo = ceoPct(comVideo, ativos.length);
    if (pctVideo < 60) {
      insights.push({
        level: 'tip',
        title: `Apenas ${pctVideo}% da vitrine tem vídeo de sonoridade`,
        desc: 'O vídeo de som é o grande diferencial do Clave contra OLX. Incentive vendedores a incluir vídeo para multiplicar vendas.'
      });
    } else {
      insights.push({
        level: 'good',
        title: `Excelente! ${pctVideo}% dos anúncios têm vídeo de som`,
        desc: 'Continue destacando a aba Sonoridade em campanhas no Instagram/TikTok para atrair músicos.'
      });
    }

    const pctSerie = ceoPct(comSerie, ativos.length);
    insights.push({
      level: pctSerie >= 50 ? 'good' : 'tip',
      title: `${pctSerie}% dos instrumentos com número de série verificado`,
      desc: 'O selo "Série OK" aumenta a confiança de compra e fortalece o posicionamento antifraude da marca.'
    });
  } else {
    insights.push({
      level: 'tip',
      title: 'Prioridade #1 de escala: liquidez de oferta',
      desc: 'Cadastre os primeiros 20–30 instrumentos com luthiers parceiros na sua cidade principal antes de acelerar tráfego pago.'
    });
  }

  if (storesList.length < 5) {
    insights.push({
      level: 'tip',
      title: `Base inicial de luthiers (${storesList.length} loja${storesList.length === 1 ? '' : 's'})`,
      desc: 'Convide luthiers locais para ativar o "Modo Parceiro" e encher o carrossel da Home — lojas parceiras geram recorrência.'
    });
  }

  if (fin.cancelados > 0 && ceoPct(fin.cancelados, orders.length) > 15) {
    insights.push({
      level: 'warn',
      title: `Taxa de cancelamento em ${ceoPct(fin.cancelados, orders.length)}%`,
      desc: 'Audite os motivos na aba Faturamento & Escrow para reduzir desistências antes da entrega.'
    });
  }

  if (denuncias.length > 0) {
    insights.push({
      level: 'warn',
      title: `${denuncias.length} denúncia(s) na fila antifraude`,
      desc: 'Revise imediatamente na aba Denúncias Antifraude para proteger a reputação do marketplace.'
    });
  }

  el.innerHTML = insights.slice(0, 5).map(item => `
    <div class="ceo-insight ${item.level}">
      <strong style="display:block;font-size:13px;margin-bottom:2px;">${ceoEsc(item.title)}</strong>
      <span style="font-size:12px;color:var(--muted);line-height:1.45;">${ceoEsc(item.desc)}</span>
    </div>
  `).join('');
}

/* ============================================================================
   EXPORTAÇÃO CSV (EXCEL BRASIL — UTF-8 BOM)
   ============================================================================ */
function exportCeoCsv() {
  const rows = filterByRange(pedidos, ceoRangeDays, 0);
  if (!rows.length) return showToast('Nenhum pedido no período para exportar.', true);

  const sep = ';';
  const header = ['ID', 'Data', 'Instrumento', 'Status', 'Valor_Total', 'Taxa_5_Porcento', 'Desconto_Cupom', 'Cupom', 'Pagamento', 'Entrega'];
  const lines = [header.join(sep)];

  rows.forEach(p => {
    const a = anuncios.find(x => String(x.id) === String(p.anuncio_id));
    const val = Number(p.valor_total || p.valor_instrumento || 0);
    const taxa = Number(p.taxa_chave || p.taxa_escrow || val * 0.05);
    const desc = Number(p.desconto_valor || 0);
    const safe = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    lines.push([
      safe(p.id),
      safe(p.created_at ? new Date(p.created_at).toLocaleString('pt-BR') : ''),
      safe(a ? a.titulo : p.anuncio_id),
      safe(p.status || ''),
      val.toFixed(2).replace('.', ','),
      taxa.toFixed(2).replace('.', ','),
      desc.toFixed(2).replace('.', ','),
      safe(p.cupom_codigo || ''),
      safe(p.metodo_pagamento || 'pix'),
      safe(p.tipo_entrega || 'retirada')
    ].join(sep));
  });

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `clave-relatorio-ceo-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('Relatório CSV exportado com sucesso!');
}
