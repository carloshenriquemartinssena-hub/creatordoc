/**
 * IMUNIXX: entrega automática de licenças (passo a passo em docs/LICENCAS.md).
 *
 * Roda no Google Apps Script da planilha "IMUNIXX — Licenças", na conta Google
 * do vendedor, sem custo. Hotmart, Kiwify e Ticto avisam cada venda (webhook).
 * O script:
 *   1. confere o segredo do endereço;
 *   2. lê o comprador;
 *   3. gera a chave assinada com a CHAVE_PRIVADA;
 *   4. registra a venda na aba "Licenças";
 *   5. envia a chave por e-mail na hora.
 * Uma mesma venda nunca gera duas chaves.
 *
 * Propriedades do script (Configurações do projeto → Propriedades do script):
 *   CHAVE_PRIVADA  a chave privada criada em tools/licenca/licencas.html
 *   SEGREDO        uma senha longa qualquer, a mesma que vai no endereço do webhook
 *
 * Endereço de cada plataforma: <URL do app da Web>?p=hotmart&s=<SEGREDO>
 * (troque hotmart por kiwify ou ticto).
 */

var DOWNLOAD = 'https://github.com/carloshenriquemartinssena-hub/creatordoc-releases/releases/latest';
var PLATAFORMAS = ['hotmart', 'kiwify', 'ticto'];
var APROVADO = /^(purchase_approved|purchase_complete|approved|order_approved|order\.paid|paid|pago|aprovado|aprovada|authorized|autorizado|autorizada|completed|complete)$/i;
var CAB_LICENCAS = ['Data', 'Plataforma', 'Pedido', 'Nome', 'E-mail', 'Chave', 'E-mail enviado'];
var CAB_RECEBIDOS = ['Data', 'Plataforma', 'Evento', 'Aprovada', 'E-mail', 'Pedido', 'Conteúdo recebido'];

// ─── Webhook ──────────────────────────────────────────────────────────────────

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var params = (e && e.parameter) || {};
  var plataforma = String(params.p || '').toLowerCase();
  var segredo = props.getProperty('SEGREDO');
  if (!segredo || params.s !== segredo || PLATAFORMAS.indexOf(plataforma) < 0) {
    return resposta_({ ok: false, motivo: 'endereço sem segredo válido' });
  }
  var bruto = (e.postData && e.postData.contents) || '';
  var corpo;
  try {
    corpo = JSON.parse(bruto);
  } catch (_) {
    corpo = params; // envio como formulário
  }
  var venda = lerVenda_(corpo);
  registrarRecebido_(plataforma, venda, bruto);
  if (!venda.aprovada) return resposta_({ ok: true, ignorado: venda.evento || 'sem evento' });
  if (!venda.email) return resposta_({ ok: false, motivo: 'venda sem e-mail do comprador' });
  var resultado = emitir_(plataforma, venda);
  return resposta_({ ok: true, repetida: resultado.repetida });
}

function doGet() {
  return ContentService.createTextOutput('IMUNIXX: entrega de licenças ativa.');
}

function resposta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ─── Emitir e enviar ──────────────────────────────────────────────────────────

/** Gera, registra e envia. Venda repetida (mesmo pedido) não gera outra chave. */
function emitir_(plataforma, venda) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var aba = aba_('Licenças', CAB_LICENCAS);
    var pedido = plataforma + ':' + (venda.pedido || venda.email);
    var linhas = aba.getDataRange().getValues();
    for (var i = 1; i < linhas.length; i++) {
      if (String(linhas[i][2]).replace(/^'/, '') === pedido) return { repetida: true, chave: linhas[i][5] };
    }
    var chave = gerarChave_(chavePrivada_(), {
      name: venda.nome || venda.email,
      email: venda.email,
      order: venda.pedido || '',
      platform: plataforma,
      issuedAt: Date.now(),
    });
    aba.appendRow(celulas_([new Date(), plataforma, pedido, venda.nome, venda.email, chave, 'enviando…']));
    var linha = aba.getLastRow();
    aba.getRange(linha, 7).setValue(enviarEmail_(venda.nome, venda.email, chave));
    return { repetida: false, chave: chave };
  } finally {
    lock.releaseLock();
  }
}

function enviarEmail_(nome, email, chave) {
  try {
    var primeiro = String(nome || '').split(' ')[0];
    MailApp.sendEmail({
      to: email,
      name: 'IMUNIXX',
      subject: 'Sua licença vitalícia do IMUNIXX',
      htmlBody:
        '<p>Olá' + (primeiro ? ', ' + escapar_(primeiro) : '') + '! Obrigado por comprar o IMUNIXX.</p>' +
        '<p>Esta é a sua chave de licença vitalícia:</p>' +
        '<p style="font-family:Consolas,monospace;font-size:12px;word-break:break-all;background:#f4f2ee;padding:12px;border-radius:6px">' + chave + '</p>' +
        '<p><b>Como ativar</b></p>' +
        '<ol><li>Abra o IMUNIXX. Se ainda não instalou, baixe em <a href="' + DOWNLOAD + '">' + DOWNLOAD + '</a>.</li>' +
        '<li>Vá em <b>Configurações → Licença</b> (ou, se o teste já acabou, em <b>Tenho uma chave</b>).</li>' +
        '<li>Cole a chave inteira e clique em <b>Ativar</b>.</li></ol>' +
        '<p>Funciona sem internet, no seu computador, para sempre, com todas as atualizações. A chave é pessoal: o app mostra o seu nome como dono da licença.</p>' +
        '<p>Guarde este e-mail. Dúvidas? É só responder.</p>',
    });
    return 'enviado ' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM HH:mm');
  } catch (err) {
    return 'ERRO: ' + err.message + ' (use o menu IMUNIXX → Reenviar e-mail)';
  }
}

// ─── Formato da chave (igual a src-tauri/src/license/key.rs) ──────────────────

function gerarChave_(privada, f) {
  var payload = JSON.stringify({
    v: 1, p: 'imunixx', t: 'lifetime',
    n: String(f.name).trim(), e: String(f.email).trim().toLowerCase(),
    o: String(f.order || ''), s: f.platform, i: f.issuedAt,
  });
  var cabeca = 'IMX1.' + b64url_(Utilities.newBlob(payload).getBytes());
  var assinatura = Utilities.computeRsaSha256Signature(cabeca, privada);
  return cabeca + '.' + b64url_(assinatura);
}

function b64url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

/** A propriedade CHAVE_PRIVADA em PEM, venha ela em uma linha ou em várias. */
function chavePrivada_() {
  var texto = PropertiesService.getScriptProperties().getProperty('CHAVE_PRIVADA') || '';
  var corpo = texto.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  if (!corpo) throw new Error('Falta a propriedade CHAVE_PRIVADA.');
  return '-----BEGIN PRIVATE KEY-----\n' + corpo.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
}

// ─── Ler a venda de cada plataforma ───────────────────────────────────────────

/**
 * Lê evento, comprador e pedido sem depender do formato exato de cada
 * plataforma: procura os nomes de campo usados pela Hotmart (event,
 * data.buyer, data.purchase.transaction), pela Kiwify (webhook_event_type,
 * order_status, Customer, order_id) e pela Ticto (status, customer, order).
 * A aba "Recebidos" guarda o conteúdo de cada aviso para conferência.
 */
function lerVenda_(corpo) {
  corpo = corpo || {};
  var dados = obj_(corpo.data) || corpo;
  var evento = primeiro_([corpo.event, corpo.webhook_event_type, corpo.evento, corpo.type]);
  var status = [corpo.order_status, corpo.status, dados.status, (obj_(dados.purchase) || {}).status, (obj_(corpo.order) || {}).status, (obj_(dados.order) || {}).status];
  var aprovada = evento ? APROVADO.test(evento) : status.some(function (s) { return typeof s === 'string' && APROVADO.test(s); });

  var pessoa = obj_(dados.buyer) || obj_(corpo.buyer) || obj_(corpo.Customer) || obj_(corpo.customer) || obj_(dados.customer) || obj_(corpo.cliente) || obj_(corpo.client) || {};
  var email = texto_(pessoa.email) || texto_(pessoa.Email) || procurarEmail_(corpo);
  var nome = texto_(pessoa.name) || texto_(pessoa.full_name) || texto_(pessoa.nome) ||
    [texto_(pessoa.first_name), texto_(pessoa.last_name)].filter(Boolean).join(' ');
  var compra = obj_(dados.purchase) || obj_(corpo.purchase) || {};
  var ordem = obj_(corpo.order) || obj_(dados.order) || {};
  var pedido = primeiro_([compra.transaction, corpo.transaction, corpo.order_id, corpo.order_ref, ordem.hash, ordem.code, ordem.id, corpo.transaction_id, corpo.sale_id, corpo.code]);

  return {
    evento: evento || primeiro_(status) || '',
    aprovada: aprovada,
    email: email ? email.toLowerCase() : '',
    nome: nome || '',
    pedido: pedido || '',
  };
}

function obj_(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
}
function texto_(v) {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
}
function primeiro_(lista) {
  for (var i = 0; i < lista.length; i++) {
    var t = texto_(lista[i]);
    if (t) return t;
  }
  return '';
}
function procurarEmail_(v, profundidade) {
  profundidade = profundidade || 0;
  if (!v || typeof v !== 'object' || profundidade > 5) return '';
  for (var k in v) {
    if (/^e-?mail$/i.test(k) && typeof v[k] === 'string' && v[k].indexOf('@') > 0) return v[k].trim();
  }
  for (var k2 in v) {
    var achado = procurarEmail_(v[k2], profundidade + 1);
    if (achado) return achado;
  }
  return '';
}
function escapar_(s) {
  return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
}

// ─── Planilha ─────────────────────────────────────────────────────────────────

function aba_(nome, cabecalho) {
  var planilha = SpreadsheetApp.getActiveSpreadsheet();
  var aba = planilha.getSheetByName(nome);
  if (!aba) {
    aba = planilha.insertSheet(nome);
    aba.appendRow(cabecalho);
    aba.setFrozenRows(1);
  }
  return aba;
}

/**
 * O que vem do comprador (nome, e-mail, pedido) é texto, nunca fórmula: um
 * nome como =IMPORTDATA(...) viraria uma fórmula que lê a planilha. O
 * apóstrofo no começo faz o Google guardar como texto.
 */
function celulas_(valores) {
  return valores.map(function (v) {
    return typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
  });
}

function registrarRecebido_(plataforma, venda, bruto) {
  try {
    aba_('Recebidos', CAB_RECEBIDOS).appendRow(celulas_([new Date(), plataforma, venda.evento, venda.aprovada ? 'sim' : 'não', venda.email, venda.pedido, String(bruto).slice(0, 40000)]));
  } catch (_) {
    // O registro é só para conferência: nunca impede a entrega.
  }
}

// ─── Menu da planilha ─────────────────────────────────────────────────────────

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('IMUNIXX')
    .addItem('Gerar licença à mão', 'gerarManual')
    .addItem('Reenviar e-mail da linha selecionada', 'reenviar')
    .addItem('Enviar uma licença de teste para mim', 'enviarTeste')
    .addToUi();
}

function gerarManual() {
  var ui = SpreadsheetApp.getUi();
  var nome = ui.prompt('Nome do comprador').getResponseText().trim();
  var email = ui.prompt('E-mail do comprador').getResponseText().trim();
  if (!nome || email.indexOf('@') < 1) return ui.alert('Preencha o nome e um e-mail válido.');
  var r = emitir_('manual', { nome: nome, email: email.toLowerCase(), pedido: 'manual-' + Date.now() });
  ui.alert('Licença gerada e enviada para ' + email + '.');
  return r;
}

function reenviar() {
  var aba = SpreadsheetApp.getActiveSheet();
  if (aba.getName() !== 'Licenças') return SpreadsheetApp.getUi().alert('Selecione uma linha da aba Licenças.');
  var linha = aba.getActiveRange().getRow();
  if (linha < 2) return;
  var v = aba.getRange(linha, 1, 1, 7).getValues()[0];
  aba.getRange(linha, 7).setValue(enviarEmail_(v[3], v[4], v[5]));
}

function enviarTeste() {
  var email = Session.getActiveUser().getEmail();
  var chave = gerarChave_(chavePrivada_(), { name: 'Teste do vendedor', email: email, order: 'teste-' + Date.now(), platform: 'manual', issuedAt: Date.now() });
  enviarEmail_('Teste', email, chave);
  SpreadsheetApp.getUi().alert('Licença de teste enviada para ' + email + '. Ela ativa o IMUNIXX de verdade: não repasse.');
}
