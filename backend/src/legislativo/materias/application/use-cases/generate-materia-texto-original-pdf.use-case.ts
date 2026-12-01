import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TenantUserRole, TenantUserStatus } from '@prisma/client';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { PdfGeneratorService } from '../../../../common/pdf/pdf-generator.service';
import {
    materiaTextoOriginalTemplate,
    type MateriaTextoOriginalPdfInput,
} from '../../../../common/pdf/templates/materia-texto-original.template';
import {
    buildProcessoNumero,
    buildProtocoloLabel,
    formatCargoPartidoVereador,
    resolveNomeParlamentarDocumento,
    tituloProposicao,
    verboPorSigla,
} from '../../../../common/pdf/templates/materia-texto-original.helpers';
import {
    MATERIA_PDF_MARGENS,
    buildMateriaPdfPuppeteerFooter,
    buildMateriaPdfPuppeteerHeader,
    resolveMateriaPdfBranding,
} from '../../../../common/pdf/templates/materia-texto-original.branding';
import { PrismaService } from '../../../../prisma/prisma.service';
import { MateriaRepository } from '../../domain/repositories/materia.repository';
import { MATERIA_REPOSITORY } from '../../materias.tokens';
import {
    MateriaPrismaPayload,
    MatterViewModel,
} from '../view-models/matter.view-model';

const MESES = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
];

function formatDateParts(date: Date) {
    const d = date.getDate();
    const m = date.getMonth();
    const y = date.getFullYear();
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return {
        extenso: `${d} de ${MESES[m]} de ${y}`,
        curta: `${String(d).padStart(2, '0')}/${String(m + 1).padStart(2, '0')}/${y}`,
        hora: `${hh}:${mm}:${ss}`,
        ddmmyyyy: `${String(d).padStart(2, '0')}${String(m + 1).padStart(2, '0')}${y}`,
        ano: y,
        ddmm: `${String(d).padStart(2, '0')}${String(m + 1).padStart(2, '0')}`,
    };
}

@Injectable()
export class GenerateMateriaTextoOriginalPdfUseCase {
    constructor(
        private readonly prisma: PrismaService,
        private readonly pdfGenerator: PdfGeneratorService,
        @Inject(MATERIA_REPOSITORY)
        private readonly repository: MateriaRepository,
    ) {}

    async execute(tenantId: string, matterId: string) {
        const materia = await this.prisma.materia.findFirst({
            where: { id: matterId, tenantId, isRemoved: false },
            include: {
                tipo: true,
                ano: true,
                authorParliamentarian: {
                    select: {
                        id: true,
                        parliamentaryName: true,
                        parliamentarianUser: {
                            select: {
                                user: {
                                    select: {
                                        firstName: true,
                                        lastName: true,
                                        cpf: true,
                                    },
                                },
                                politicalParty: {
                                    select: { name: true, acronym: true },
                                },
                            },
                        },
                    },
                },
                autor: {
                    include: {
                        tenantPartner: {
                            select: {
                                nome: true,
                                cargo: true,
                                instituicao: true,
                            },
                        },
                        parlamentar: {
                            select: {
                                pessoa: { select: { nome: true } },
                            },
                        },
                    },
                },
                matterCoauthors: {
                    orderBy: { ordem: 'asc' },
                    include: {
                        parliamentarian: {
                            select: {
                                id: true,
                                parliamentaryName: true,
                                parliamentarianUser: {
                                    select: {
                                        user: {
                                            select: {
                                                firstName: true,
                                                lastName: true,
                                            },
                                        },
                                        politicalParty: {
                                            select: {
                                                name: true,
                                                acronym: true,
                                            },
                                        },
                                    },
                                },
                            },
                        },
                        tenantPartner: {
                            select: {
                                nome: true,
                                cargo: true,
                                instituicao: true,
                            },
                        },
                    },
                },
            },
        });

        if (!materia) {
            throw new NotFoundException('Matéria não encontrada');
        }

        const tenant = await this.prisma.tenant.findFirst({
            where: { id: tenantId, isRemoved: false },
            select: {
                name: true,
                tradeName: true,
                city: true,
                state: true,
                logo: true,
                cnpj: true,
                contactEmail: true,
                contactPhone: true,
                settings: true,
            },
        });

        if (!tenant) {
            throw new NotFoundException('Câmara não encontrada');
        }

        const secretaria = await this.prisma.tenantUser.findFirst({
            where: {
                tenantId,
                role: TenantUserRole.SECRETARIA_LEGISLATIVA,
                status: TenantUserStatus.ACTIVE,
                isRemoved: false,
            },
            include: {
                user: { select: { firstName: true, lastName: true } },
            },
            orderBy: { createdAt: 'asc' },
        });

        const dataBase = materia.dataProtocolo ?? materia.createdAt;
        const dataParts = formatDateParts(dataBase);
        // Capa "DATA DO PROTOCOLO": só data legível; sem protocolo cadastrado → "—".
        const dataProtocoloCurta = materia.dataProtocolo
            ? formatDateParts(materia.dataProtocolo).curta
            : '—';

        // Mesa (Board) vigente na data da matéria — biênio vem de startDate/endDate do cadastro.
        const boardInclude = {
            legislature: {
                select: { startDate: true, endDate: true, number: true },
            },
            members: {
                where: { isRemoved: false },
                include: {
                    parliamentarian: {
                        select: {
                            parliamentaryName: true,
                            parliamentarianUser: {
                                select: {
                                    user: {
                                        select: {
                                            firstName: true,
                                            lastName: true,
                                            cpf: true,
                                        },
                                    },
                                },
                            },
                        },
                    },
                    boardRole: { select: { name: true } },
                },
            },
        } as const;
        const boardDateWhere = {
            tenantId,
            isRemoved: false,
            startDate: { lte: dataBase },
            OR: [{ endDate: null }, { endDate: { gte: dataBase } }],
        };
        const board =
            (await this.prisma.board.findFirst({
                where: { ...boardDateWhere, status: 'ACTIVE' },
                include: boardInclude,
                orderBy: { startDate: 'desc' },
            })) ??
            (await this.prisma.board.findFirst({
                where: boardDateWhere,
                include: boardInclude,
                orderBy: { startDate: 'desc' },
            }));
        const ano =
            materia.ano && 'valor' in materia.ano
                ? Number((materia.ano as { valor: number }).valor)
                : dataParts.ano;

        const tipoNome = materia.tipo?.nome ?? 'Matéria';
        const sigla =
            materia.sigla ??
            (materia.tipo as { sigla?: string | null } | null)?.sigla ??
            tipoNome;
        const numero = materia.numero;
        const numeroLabel =
            numero != null ? `${numero}/${ano}` : `s/n/${ano}`;

        const seqProcesso =
            materia.numeroProtocolo ?? materia.numero ?? 1;
        const numeroProcesso = buildProcessoNumero(seqProcesso, ano);
        const dataProtocoloLabel = buildProtocoloLabel({
            ddmm: dataParts.ddmm,
            ano: dataParts.ano,
            numeroProtocolo: materia.numeroProtocolo,
        });

        const autorParlamentar = materia.authorParliamentarian;
        const partner = materia.autor?.tenantPartner;
        const autorUser = autorParlamentar?.parliamentarianUser?.user;

        let autorNomeExtra: string | null = null;
        let pessoaNomeExtra: string | null = null;

        if (autorParlamentar?.id) {
            const cpf = autorUser?.cpf?.replace(/\D/g, '');
            if (cpf) {
                const pessoa = await this.prisma.pessoa.findFirst({
                    where: { cpf },
                    select: { nome: true },
                });
                pessoaNomeExtra = pessoa?.nome?.trim() ?? null;
            }

            const autorRegistro = await this.prisma.autor.findFirst({
                where: {
                    tenantId,
                    parliamentarianId: autorParlamentar.id,
                    isRemoved: false,
                },
                select: {
                    nome: true,
                    parlamentar: {
                        select: { pessoa: { select: { nome: true } } },
                    },
                },
                orderBy: { updatedAt: 'desc' },
            });
            autorNomeExtra = autorRegistro?.nome?.trim() ?? null;
            if (!pessoaNomeExtra) {
                pessoaNomeExtra =
                    autorRegistro?.parlamentar?.pessoa?.nome?.trim() ?? null;
            }
        }

        const autorNome =
            resolveNomeParlamentarDocumento({
                parliamentaryName: autorParlamentar?.parliamentaryName,
                user: autorUser,
                autorNome: materia.autor?.nome ?? autorNomeExtra,
                pessoaNome:
                    materia.autor?.parlamentar?.pessoa?.nome ?? pessoaNomeExtra,
            }) ||
            partner?.nome?.trim() ||
            'Autor não informado';

        const party =
            autorParlamentar?.parliamentarianUser?.politicalParty ?? null;
        const autorCargoPartido = autorParlamentar
            ? party
                ? formatCargoPartidoVereador(party)
                : 'Vereador(a)'
            : [partner?.cargo, partner?.instituicao]
                  .filter(Boolean)
                  .join(' — ') || 'Autor';

        const coautores = (materia.matterCoauthors ?? [])
            .map((item) => {
                if (item.parliamentarian) {
                    const nome =
                        resolveNomeParlamentarDocumento({
                            parliamentaryName:
                                item.parliamentarian.parliamentaryName,
                            user: item.parliamentarian.parliamentarianUser
                                ?.user,
                        }) || 'Coautor';
                    const coParty =
                        item.parliamentarian.parliamentarianUser
                            ?.politicalParty ?? null;
                    return {
                        nome,
                        cargoPartido: coParty
                            ? formatCargoPartidoVereador(coParty)
                            : 'Vereador(a)',
                    };
                }
                if (item.tenantPartner) {
                    return {
                        nome: item.tenantPartner.nome.trim() || 'Coautor',
                        cargoPartido:
                            [item.tenantPartner.cargo, item.tenantPartner.instituicao]
                                .filter(Boolean)
                                .join(' — ') || 'Coautor',
                    };
                }
                return null;
            })
            .filter(
                (item): item is { nome: string; cargoPartido: string } =>
                    item != null,
            );

        const presidente =
            board?.members.find((m) =>
                /presid/i.test(m.boardRole.name),
            ) ?? board?.members[0];
        const presidenteNome =
            resolveNomeParlamentarDocumento({
                parliamentaryName:
                    presidente?.parliamentarian.parliamentaryName,
                user: presidente?.parliamentarian.parliamentarianUser?.user,
            }) || 'PRESIDENTE DA CÂMARA MUNICIPAL';

        const secretariaNome = secretaria
            ? `${secretaria.user.firstName} ${secretaria.user.lastName}`.trim()
            : 'Secretária Legislativa';

        // Biênio da Mesa (Board.startDate/endDate). Sem inventar a partir do ano da matéria.
        let bienio = '';
        if (board?.startDate) {
            const ini = board.startDate.getFullYear();
            const fim = board.endDate
                ? board.endDate.getFullYear()
                : ini + 1;
            bienio = `${ini}/${fim}`;
        }

        const municipio =
            tenant.city?.trim() ||
            tenant.tradeName?.replace(/^Câmara Municipal de\s+/i, '').trim() ||
            tenant.name.replace(/^Câmara Municipal de\s+/i, '').trim() ||
            'Município';
        const uf = tenant.state?.trim() || 'CE';
        const tenantNome =
            tenant.tradeName?.trim() ||
            tenant.name.trim() ||
            `Câmara Municipal de ${municipio}`;

        const settings =
            tenant.settings &&
            typeof tenant.settings === 'object' &&
            !Array.isArray(tenant.settings)
                ? (tenant.settings as Record<string, unknown>)
                : {};
        const enderecoSetting =
            typeof settings.endereco === 'string'
                ? settings.endereco
                : typeof settings.address === 'string'
                  ? settings.address
                  : null;

        const branding = resolveMateriaPdfBranding({
            logo: tenant.logo,
            municipio,
            contactPhone: tenant.contactPhone,
            contactEmail: tenant.contactEmail,
            cnpj: tenant.cnpj,
            endereco: enderecoSetting,
        });

        const payload: MateriaTextoOriginalPdfInput = {
            tenantNome,
            municipio,
            uf,
            bienio,
            numeroProcesso,
            dataProtocoloLabel,
            dataProtocoloExtenso: dataParts.extenso,
            dataProtocoloCurta,
            horaProtocolo: dataParts.hora,
            autorNome,
            autorCargoPartido,
            coautores,
            ementa: materia.ementa,
            justificativa: materia.justificativa?.trim() || null,
            observacoes: `${tipoNome.toUpperCase()} Nº ${numeroLabel}`,
            tipoNome,
            tipoNomeUpper: tipoNome.toUpperCase(),
            sigla: String(sigla).toUpperCase(),
            numeroLabel,
            tituloProposicao: tituloProposicao(
                tipoNome,
                String(sigla),
                numeroLabel,
            ),
            verboAcao: verboPorSigla(String(sigla)),
            presidenteNome,
            secretariaNome,
            secretariaCargo: 'Secretária Legislativa',
        };

        // Header/footer via Puppeteer (displayHeaderFooter) — repetem em TODAS
        // as páginas físicas; o body fica nas margens e não invade o chrome.
        const html = materiaTextoOriginalTemplate(payload);
        const pdf = await this.pdfGenerator.gerarDeHtml(html, {
            cabecalhoHtml: buildMateriaPdfPuppeteerHeader(branding),
            rodapeHtml: buildMateriaPdfPuppeteerFooter(branding),
            margem: { ...MATERIA_PDF_MARGENS },
        });

        const uploadDir = join(process.cwd(), 'uploads', 'materias', tenantId);
        await mkdir(uploadDir, { recursive: true });
        const storedName = `${matterId}.pdf`;
        await writeFile(join(uploadDir, storedName), pdf);

        const textoOriginalUrl = `/uploads/materias/${tenantId}/${storedName}`;
        // Atualiza URL direto no Prisma para não reentrar no UpdateMateriaUseCase.
        await this.prisma.materia.update({
            where: { id: matterId },
            data: { textoOriginalUrl },
        });

        const updated = await this.repository.findOne(tenantId, matterId);
        return MatterViewModel.toHttp(updated as MateriaPrismaPayload);
    }
}
