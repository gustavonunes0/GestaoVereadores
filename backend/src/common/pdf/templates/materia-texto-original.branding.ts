import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { escHtml } from './materia-texto-original.helpers';

export type MateriaPdfBranding = {
    topoDataUrl: string | null;
    logoDataUrl: string | null;
    rodapeDataUrl: string | null;
    iconsDataUrl: string | null;
    endereco: string;
    telefone: string;
    email: string;
    cnpj: string;
};

/** Margens do PDF quando header/footer Puppeteer estão ativos (repetem em toda página). */
export const MATERIA_PDF_MARGENS = {
    top: '30mm',
    bottom: '28mm',
    left: '16mm',
    right: '16mm',
} as const;

const ASSET_CANDIDATES = [
    join(__dirname, '../assets'),
    join(process.cwd(), 'src/common/pdf/assets'),
    join(process.cwd(), 'dist/common/pdf/assets'),
];

function resolveAsset(fileName: string): string | null {
    for (const dir of ASSET_CANDIDATES) {
        const path = join(dir, fileName);
        if (existsSync(path)) return path;
    }
    return null;
}

function loadAssetDataUrl(fileName: string): string | null {
    const path = resolveAsset(fileName);
    return path ? fileToDataUrl(path) : null;
}

const BATURITE_DEFAULTS = {
    endereco: 'Trav. Cícero Segundo da Costa, 1215 - Centro, 62.760-000',
    telefone: '(85) 3347-0193',
    email: 'contato@camarabaturite.ce.gov.br',
};

function fileToDataUrl(path: string): string | null {
    if (!existsSync(path)) return null;
    const buf = readFileSync(path);
    const ext = path.split('.').pop()?.toLowerCase();
    const mime =
        ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : ext === 'svg'
              ? 'image/svg+xml'
              : ext === 'webp'
                ? 'image/webp'
                : 'image/png';
    return `data:${mime};base64,${buf.toString('base64')}`;
}

function resolveUploadsPath(logo: string): string | null {
    const trimmed = logo.trim();
    if (!trimmed.startsWith('/uploads/') && !trimmed.startsWith('uploads/')) {
        return null;
    }
    const relative = trimmed.replace(/^\//, '');
    const absolute = join(process.cwd(), relative);
    return existsSync(absolute) ? absolute : null;
}

/**
 * Resolve cabeçalho/rodapé institucional para o PDF de matéria.
 * Preferência: logo do tenant; fallback nos assets oficiais da câmara.
 */
export function resolveMateriaPdfBranding(input: {
    logo?: string | null;
    municipio: string;
    contactPhone?: string | null;
    contactEmail?: string | null;
    cnpj?: string | null;
    endereco?: string | null;
}): MateriaPdfBranding {
    const isBaturite = /baturit[eé]/i.test(input.municipio);

    let logoDataUrl: string | null = null;
    if (input.logo?.startsWith('data:')) {
        logoDataUrl = input.logo;
    } else if (input.logo) {
        const fromUploads = resolveUploadsPath(input.logo);
        if (fromUploads) logoDataUrl = fileToDataUrl(fromUploads);
    }
    if (!logoDataUrl && isBaturite) {
        logoDataUrl = loadAssetDataUrl('camara-baturite-cabecalho.png');
    }

    return {
        topoDataUrl: isBaturite
            ? loadAssetDataUrl('camara-baturite-topo.png')
            : null,
        logoDataUrl,
        rodapeDataUrl: isBaturite
            ? loadAssetDataUrl('camara-baturite-rodape-ornamento.png')
            : null,
        iconsDataUrl: isBaturite
            ? loadAssetDataUrl('camara-baturite-rodape-icons.png')
            : null,
        endereco:
            input.endereco?.trim() ||
            (isBaturite ? BATURITE_DEFAULTS.endereco : ''),
        telefone:
            input.contactPhone?.trim() ||
            (isBaturite ? BATURITE_DEFAULTS.telefone : ''),
        email:
            input.contactEmail?.trim() ||
            (isBaturite ? BATURITE_DEFAULTS.email : ''),
        cnpj: input.cnpj?.trim() || '',
    };
}

/**
 * Header Puppeteer — repetido em todas as páginas.
 * Estilos precisam ser inline (limitação do Chromium headerTemplate).
 */
export function buildMateriaPdfPuppeteerHeader(
    branding: MateriaPdfBranding,
): string {
    const barra = branding.topoDataUrl
        ? `<img src="${branding.topoDataUrl}" style="display:block;width:100%;height:11px;margin:0;padding:0;border:0;" />`
        : `<div style="height:11px;width:100%;background:linear-gradient(90deg,#0b3d91 0%,#0b3d91 38%,#2f6fd6 38%,#2f6fd6 72%,#7eb6ff 72%,#7eb6ff 100%);"></div>`;

    const logo = branding.logoDataUrl
        ? `<div style="text-align:center;padding:6px 16mm 2px;"><img src="${branding.logoDataUrl}" style="width:70%;max-width:420px;max-height:62px;height:auto;object-fit:contain;" /></div>`
        : '';

    return `<div style="width:100%;margin:0;padding:0;font-size:10px;background:#fff;">${barra}${logo}</div>`;
}

/**
 * Footer Puppeteer — repetido em todas as páginas.
 */
export function buildMateriaPdfPuppeteerFooter(
    branding: MateriaPdfBranding,
): string {
    const linhas = [
        branding.endereco,
        [branding.telefone, branding.email].filter(Boolean).join(' / '),
        branding.cnpj ? `CNPJ: ${escHtml(branding.cnpj)}` : '',
    ].filter(Boolean);

    const contato =
        linhas.length > 0
            ? `<div style="color:#2a6bb5;font-size:10px;line-height:1.35;padding:4px 16mm 2px;text-align:center;">${linhas
                  .map((l) => `<div style="margin:0;">${l}</div>`)
                  .join('')}</div>`
            : '';

    const ornamentoSrc =
        branding.iconsDataUrl || branding.rodapeDataUrl || null;
    const ornamento = ornamentoSrc
        ? `<img src="${ornamentoSrc}" style="display:block;width:100%;max-height:28px;height:auto;margin:0;padding:0;border:0;object-fit:contain;object-position:center bottom;" />`
        : '';

    return `<div style="width:100%;margin:0;padding:0;font-size:10px;background:#fff;text-align:center;">${contato}${ornamento}</div>`;
}

/** @deprecated Prefer buildMateriaPdfPuppeteerHeader — chrome agora é via Puppeteer. */
export function buildMateriaPdfChromeStyles(): string {
    return '';
}

/** @deprecated Prefer buildMateriaPdfPuppeteerHeader */
export function buildMateriaPdfCabecalhoHtml(
    branding: MateriaPdfBranding,
): string {
    return buildMateriaPdfPuppeteerHeader(branding);
}

/** @deprecated Prefer buildMateriaPdfPuppeteerFooter */
export function buildMateriaPdfRodapeHtml(branding: MateriaPdfBranding): string {
    return buildMateriaPdfPuppeteerFooter(branding);
}
