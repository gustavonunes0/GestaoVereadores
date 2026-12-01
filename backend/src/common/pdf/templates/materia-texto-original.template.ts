import { pageWrapper } from './page-wrapper';
import {
    ementaResumoParaCapa,
    escHtml,
    stripFechoDoTexto,
    textToParagraphsHtml,
} from './materia-texto-original.helpers';

export type MateriaTextoOriginalPdfInput = {
    tenantNome: string;
    municipio: string;
    uf: string;
    bienio: string;
    numeroProcesso: string;
    dataProtocoloLabel: string;
    dataProtocoloExtenso: string;
    dataProtocoloCurta: string;
    horaProtocolo: string;
    autorNome: string;
    autorCargoPartido: string | null;
    coautores?: Array<{ nome: string; cargoPartido: string | null }>;
    ementa: string;
    justificativa: string | null;
    observacoes: string;
    tipoNome: string;
    tipoNomeUpper: string;
    sigla: string;
    numeroLabel: string;
    tituloProposicao: string;
    verboAcao: string;
    presidenteNome: string;
    secretariaNome: string;
    secretariaCargo: string;
};

/**
 * PDF de texto original da matéria — espelha os modelos da câmara em `.cursor/modelos`
 * (capa de processo + termo de abertura + proposição).
 *
 * Cabeçalho/rodapé institucionais NÃO vão no HTML do body: o use case passa
 * templates Puppeteer (`displayHeaderFooter`) para repetirem em todas as páginas.
 */
export function materiaTextoOriginalTemplate(
    dados: MateriaTextoOriginalPdfInput,
): string {
    const municipioUf = `${dados.municipio}/${dados.uf}`;
    const camaraCurta = `CÂMARA DE ${dados.municipio}`.toUpperCase();
    const camaraFull = `CÂMARA MUNICIPAL DE ${dados.municipio}`.toUpperCase();

    const coautores = (dados.coautores ?? []).filter((c) => c.nome.trim());
    const ementaLimpa = stripFechoDoTexto(dados.ementa);
    const justificativaLimpa = dados.justificativa?.trim()
        ? stripFechoDoTexto(dados.justificativa.trim())
        : '';
    const ementaCapa = textToParagraphsHtml(
        ementaResumoParaCapa(ementaLimpa),
        'par',
    );
    const ementaCorpo = textToParagraphsHtml(ementaLimpa, 'par');
    const justificativaHtml = justificativaLimpa
        ? `<h3 class="sec">JUSTIFICATIVA</h3>
${textToParagraphsHtml(justificativaLimpa, 'par')}`
        : '';
    const capaCoautoresHtml = coautores
        .map(
            (c) => `
      <div class="valor" style="margin-top:10px">${escHtml(c.nome)}</div>
      <div class="valor sub">Coautor</div>`,
        )
        .join('');
    const signatarioIntro = coautores.length
        ? 'Os(As) Vereadores(as) abaixo signatários'
        : 'O(A) Vereador(a) abaixo signatário';
    const assinaturasHtml = `
  <div class="assinaturas">
    <div class="assinatura">
      <div class="nome">${escHtml(dados.autorNome)}</div>
      <div class="cargo">${escHtml(dados.autorCargoPartido ?? 'Autor')}</div>
      <div class="cargo">Autor</div>
    </div>
    ${coautores
        .map(
            (c) => `
    <div class="assinatura">
      <div class="nome">${escHtml(c.nome)}</div>
      <div class="cargo">${escHtml(c.cargoPartido ?? 'Coautor')}</div>
      <div class="cargo">Coautor</div>
    </div>`,
        )
        .join('')}
  </div>`;

    const wrapPage = (inner: string, extraClass = '') => `
<div class="page ${extraClass}">
  <div class="page-body">${inner}</div>
</div>`;

    const bienioHtml = dados.bienio.trim()
        ? `<div class="bienio">BIÊNIO ${escHtml(dados.bienio)}</div>`
        : '';
    const capaInner = `
  <div class="capa-titulo">
    ${bienioHtml}
    <div class="titulo">PROCESSO LEGISLATIVO</div>
  </div>

  <div class="grid-2">
    <div class="campo">
      <div class="rotulo">Nº DO PROCESSO</div>
      <div class="box"><div class="valor">${escHtml(dados.numeroProcesso)}</div></div>
    </div>
    <div class="campo">
      <div class="rotulo">DATA DO PROTOCOLO</div>
      <div class="box"><div class="valor">${escHtml(dados.dataProtocoloCurta)}</div></div>
    </div>
  </div>

  <div class="campo">
    <div class="rotulo">AUTORIA</div>
    <div class="box">
      <div class="valor">${escHtml(dados.autorNome)}</div>
      <div class="valor sub">Autor</div>
      ${capaCoautoresHtml}
    </div>
  </div>

  <div class="campo ementa">
    <div class="rotulo">EMENTA</div>
    <div class="box">${ementaCapa}</div>
  </div>

  <div class="campo">
    <div class="rotulo">OBSERVAÇÕES</div>
    <div class="box"><div class="valor">${escHtml(dados.observacoes)}</div></div>
  </div>

  <div class="autuacao">
    <div class="rotulo">AUTUAÇÃO</div>
    <p class="par">Hoje, nesta cidade, AUTUO o processo legislativo nº ${escHtml(dados.numeroProcesso)},
    que adiante se vê, do que para constar lavrei este termo.</p>
    <p class="local-centro">${escHtml(municipioUf)}, ${escHtml(dados.dataProtocoloExtenso)}.</p>
  </div>
  <div class="assinatura">
    <div class="nome">${escHtml(dados.secretariaNome)}</div>
    <div class="cargo">${escHtml(dados.secretariaCargo.replace(/a$/i, 'o').replace(/ária/i, 'ário'))}</div>
  </div>`;

    const termoInner = `
  <h1>TERMO DE ABERTURA</h1>
  <p class="par">Em cumprimento ao Art. 31 da LOM, combinado com o Art. 59 da CF, aos
  ${escHtml(dados.dataProtocoloExtenso)}, procedemos a abertura do Processo Legislativo
  nº ${escHtml(dados.numeroProcesso)}.</p>
  <p class="par">O presente processo é aberto com a juntada do(a) ${escHtml(dados.tipoNome)} ${escHtml(dados.numeroLabel)},
  protocolado(a) sob o nº ${escHtml(dados.dataProtocoloLabel)} datado do dia
  ${escHtml(dados.dataProtocoloExtenso)}.</p>
  <p class="par">Com este fim e para constar, eu, ${escHtml(dados.secretariaNome)},
  lavrei o presente termo que vai por mim assinado e que tem
  como primeira folha a de número 01, que corresponde a este termo,
  tendo por objetivo a(o) ${escHtml(dados.tipoNome)} ${escHtml(dados.numeroLabel)}.</p>
  <div class="assinatura">
    <div class="nome">${escHtml(dados.secretariaNome)}</div>
    <div class="cargo">${escHtml(dados.secretariaCargo)}</div>
  </div>`;

    const propInner = `
  <div class="prop-cab">
    <div class="orgao">${escHtml(camaraCurta)}</div>
    <div class="meta">PROTOCOLO Nº ${escHtml(dados.dataProtocoloLabel)} — ${escHtml(dados.sigla)} Nº ${escHtml(dados.numeroLabel)}</div>
    <div class="meta">Data: ${escHtml(dados.dataProtocoloCurta)} — Hora: ${escHtml(dados.horaProtocolo)}</div>
  </div>

  <div class="prop-titulo">${escHtml(dados.tituloProposicao)}</div>

  <div class="destinatario">
    EXCELENTÍSSIMO SENHOR, ${escHtml(dados.presidenteNome)}, PRESIDENTE
    DA ${escHtml(camaraFull)}
  </div>

  <p class="par">
    ${escHtml(signatarioIntro)}, no uso de suas atribuições legais e na
    forma regimental, vem respeitosamente, à presença de Vossa Excelência,
    após ouvido o Plenário desta Casa, ${escHtml(dados.verboAcao)}
  </p>
  ${ementaCorpo}

  ${justificativaHtml}

  <div class="fecho">
    <p class="par">Nestes Termos.</p>
    <p class="par">Pede e Aguarda Deferimento.</p>
  </div>

  <p class="local-data">
    Salas das Sessões da Câmara Municipal de ${escHtml(dados.municipio)}, Estado do ${escHtml(dados.uf === 'CE' ? 'Ceará' : dados.uf)},
    aos ${escHtml(dados.dataProtocoloExtenso)}.
  </p>

  ${assinaturasHtml}`;

    const corpo = `
<style>
  html, body { margin: 0; padding: 0; }
  .page {
    box-sizing: border-box;
    display: block;
    page-break-after: always;
    break-after: page;
  }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .page-body {
    padding: 4px 0 8px;
  }

  /* Evita cortar caixas/títulos no meio da página; texto longo pode fluir. */
  .campo,
  .grid-2,
  .autuacao,
  .prop-cab,
  .prop-titulo,
  .destinatario,
  .fecho,
  .assinatura,
  .assinaturas {
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .campo.ementa,
  .campo.ementa .box {
    page-break-inside: auto;
    break-inside: auto;
  }
  .par {
    orphans: 3;
    widows: 3;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .campo.ementa .par,
  .page-body > .par {
    page-break-inside: auto;
    break-inside: auto;
  }

  .capa-titulo { text-align: center; margin: 2px 0 12px; }
  .capa-titulo .bienio {
    font-size: 17px; font-weight: 700; letter-spacing: 0.08em; margin: 0 0 6px;
  }
  .capa-titulo .titulo {
    font-size: 19px; font-weight: 700; letter-spacing: 0.1em; margin: 0;
  }

  .grid-2 { display: flex; gap: 12px; margin: 6px 0; }
  .grid-2 > .campo { flex: 1; }

  .campo { margin: 8px 0; }
  .campo .rotulo {
    text-align: center;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.05em;
    margin: 0 0 4px;
    text-transform: uppercase;
  }
  .campo .box {
    border: 1px solid #222;
    padding: 8px 10px;
    min-height: 28px;
  }
  .campo .valor {
    text-align: center;
    font-size: 16px;
    margin: 0;
    line-height: 1.4;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .campo .valor.sub {
    font-size: 14px;
    color: #444;
    margin-top: 2px;
  }
  .campo.ementa .box .par {
    text-align: justify;
    text-indent: 0;
    font-size: 15.5px;
    margin: 2px 0;
    white-space: pre-line;
  }

  .autuacao { margin-top: 16px; }
  .autuacao .rotulo {
    text-align: center;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.06em;
    margin-bottom: 8px;
  }
  .autuacao .par,
  .termo .par,
  .par {
    text-align: justify;
    margin: 8px 0;
    line-height: 1.45;
    font-size: 16px;
    white-space: pre-line;
  }
  .local-centro {
    text-align: center;
    margin-top: 14px;
    font-size: 16px;
  }

  .assinaturas {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-around;
    gap: 12px 24px;
    margin-top: 20px;
  }
  .assinaturas .assinatura { flex: 1 1 220px; margin-top: 8px; }
  .assinatura { margin-top: 28px; text-align: center; }
  .assinatura .nome {
    font-weight: 700;
    margin-top: 22px;
    font-size: 16px;
    text-transform: uppercase;
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: normal;
  }
  .assinatura .cargo { font-size: 15px; margin-top: 2px; }

  .termo h1 {
    text-align: center;
    font-size: 19px;
    letter-spacing: 0.08em;
    margin: 8px 0 16px;
  }

  .prop-cab { text-align: center; margin-bottom: 14px; }
  .prop-cab .orgao {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.06em;
    margin-bottom: 6px;
  }
  .prop-cab .meta { font-size: 15px; margin: 3px 0; }

  .prop-titulo {
    text-align: center;
    font-size: 17px;
    font-weight: 700;
    margin: 16px 0 12px;
    letter-spacing: 0.03em;
  }

  .destinatario {
    text-align: left;
    font-weight: 700;
    margin: 18px 0 14px;
    text-transform: uppercase;
    font-size: 19px;
    line-height: 1.45;
    letter-spacing: 0.01em;
  }

  .sec {
    font-size: 16px;
    margin: 16px 0 8px;
    text-align: center;
    letter-spacing: 0.06em;
    border: none;
    padding: 0;
    page-break-after: avoid;
    break-after: avoid;
  }

  .fecho { margin-top: 18px; }
  .fecho .par { text-align: justify; margin: 4px 0; }

  .local-data {
    margin-top: 14px;
    text-align: justify;
    font-size: 16px;
  }
</style>

${wrapPage(capaInner, 'capa')}
${wrapPage(termoInner, 'termo')}
${wrapPage(propInner)}
`;

    return pageWrapper(`Texto original — ${dados.tituloProposicao}`, corpo, {
        omitDefaultFooter: true,
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: '16px',
    });
}
