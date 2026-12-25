// Lê as UTMs no formato que os anúncios já usam: nome|ID
export const CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'sck'];
const EH_ID = /^\d{6,}$/;

export function limpar(valor, max = 500) {
  if (valor === null || valor === undefined || typeof valor === 'object') return null;
  const t = String(valor).trim();
  return !t || t === 'null' || t === 'undefined' || t === '[oculto]' ? null : t.slice(0, max);
}
// {{ad.name}} é a etiqueta da Meta que chegou sem ser trocada: não vale como origem.
const ehEtiqueta = (t) => /\{\{.*\}\}/.test(t);

export function nomeEId(valor) {
  const t = limpar(valor);
  if (!t || ehEtiqueta(t)) return { nome: null, id: null };
  const parte = t.split('::')[0].trim(); // depois de :: vem o código do clique
  if (EH_ID.test(parte)) return { nome: null, id: parte };
  const corte = parte.lastIndexOf('|');
  const id = corte === -1 ? '' : parte.slice(corte + 1).trim();
  if (!EH_ID.test(id)) return { nome: parte || null, id: null };
  return { nome: parte.slice(0, corte).trim() || null, id };
}

export function fonteCurta(valor) {
  const t = limpar(valor, 60);
  if (!t || ehEtiqueta(t)) return null;
  // "FB", "FBqualquercoisa", "fb" e "facebook" são o mesmo tráfego da Meta; "ig" é o link do perfil.
  return /^(fb|facebook|metaads)/i.test(t) ? 'FB' : t;
}

export function utmsDoEndereco(endereco) {
  const saida = {};
  if (typeof endereco !== 'string' || !endereco.includes('?')) return saida;
  const consulta = new URLSearchParams(endereco.slice(endereco.indexOf('?') + 1).split('#')[0]);
  for (const c of CAMPOS) {
    const v = limpar(consulta.get(c));
    if (v) saida[c] = v;
  }
  return saida;
}

// Procura as UTMs nas folhas do aviso, com qualquer nome que a plataforma use:
// utm_source, utmSource, utm.source, { name: 'utm_source', value: 'FB' } ou dentro de um link.
export function acharUtms(folhas) {
  const saida = {};
  const por = new Map(folhas.map((f) => [f.caminho, f.valor]));
  const servir = (c, v) => { const t = limpar(v); if (t && !saida[c]) saida[c] = t; };
  const links = [];
  for (const f of folhas) {
    const texto = typeof f.valor === 'string' ? f.valor : null;
    if (texto?.includes('utm_') && texto.includes('?')) links.push(texto);
    for (const c of CAMPOS) {
      const curto = c.replace('utm_', '');
      if (curto !== c) {
        if (f.norma.endsWith('.utm' + curto) || f.norma.endsWith('.utm.' + curto)) servir(c, f.valor);
      } else if (f.norma.endsWith('.' + c) && !/^https?:|\.(png|jpe?g|webp|gif|svg)$/i.test(String(f.valor))) servir(c, f.valor);
      // Pares nome/valor, como nas lojas: { name: 'utm_source', value: 'FB' }
      if (texto && texto.length < 60 && texto.toLowerCase().endsWith(c) && /\.(name|key|metakey|field)$/.test(f.norma)) {
        const base = f.caminho.slice(0, f.caminho.lastIndexOf('.') + 1);
        servir(c, por.get(base + 'value') ?? por.get(base + 'meta_value') ?? por.get(base + 'metaValue'));
      }
    }
  }
  for (const l of links) for (const [c, v] of Object.entries(utmsDoEndereco(l))) servir(c, v);
  return saida;
}

// O nosso código de visitante, quando o checkout devolve o que o script da página mandou.
export function acharVisitante(utms, folhas = []) {
  const textos = [utms.utm_content?.split('::')[1], utms.sck, utms.src,
    ...folhas.filter((f) => /\.(clientreferenceid|xcod|tid|custom|trackingkey)$/.test(f.norma)).map((f) => String(f.valor))];
  for (const t of textos) { const m = /^cl-([\w-]{8,64})$/.exec(t ?? ''); if (m) return m[1]; }
  return null;
}
// Código do clique da Meta que veio grudado no nome do anúncio (nome|ID::código).
export const acharClique = (utms) => { const c = utms.utm_content?.split('::')[1]; return c && c.length > 20 && !c.startsWith('cl-') ? c : null; };

export function origem(utms) {
  return {
    fonte: fonteCurta(utms.utm_source),
    campanha_id: nomeEId(utms.utm_campaign).id,
    conjunto_id: nomeEId(utms.utm_medium).id,
    anuncio_id: nomeEId(utms.utm_content).id,
  };
}

// Por que uma venda ficou sem anúncio, em palavras simples.
export function motivo(v) {
  const todas = [v.utm_source, v.utm_campaign, v.utm_medium, v.utm_content];
  if (!todas.some(Boolean)) return v.src ? `Sem UTM (src: ${v.src})` : 'Sem UTM';
  if (todas.some((t) => t && ehEtiqueta(t))) return 'A Meta não trocou a etiqueta {{…}} da UTM';
  if (v.utm_source && fonteCurta(v.utm_source) !== 'FB') return `Outra fonte: ${v.utm_source}`;
  if (todas.slice(1).some(Boolean)) return 'A UTM veio sem o ID do anúncio';
  return 'A UTM só diz a fonte';
}
