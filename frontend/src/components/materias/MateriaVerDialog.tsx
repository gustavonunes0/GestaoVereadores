import { useEffect, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { Divider } from 'primereact/divider';
import { Timeline } from 'primereact/timeline';
import { VerDialog } from '../common/VerDialog';
import { MateriaStatusBadge } from './MateriaStatusBadge';
import { materiasApi } from '../../api/legislative/materias.api';
import type { Materia, TramitacaoItem } from '../../api/legislative/materias.api';
import { useAppToast } from '../../hooks/useAppToast';
import { formatDatePt } from '../../utils/formatDate';
import {
    resolveMateriaAutorPrincipal,
    resolveMateriaProtocoloLabel,
    resolveMateriaTextoOriginalUrl,
} from '../../utils/materiaDisplay';
import { autorTipoIcon } from '../../utils/autorMateria';
import { formatarIdentificacaoCompleta } from '../../utils/materiaIdentificacao';
import { STATUS_MATERIA_LABELS } from '../../types/materias';
import type { TipoAutorMateria } from '../../types/materias';

interface Props {
    materiaId: string;
    onClose: () => void;
    onEditar?: () => void;
    /** Secretaria/admin — permite regenerar PDF mesmo após tramitação. */
    canRegeneratePdf?: boolean;
}

function MetaItem({ label, value }: { label: string; value?: string | null }) {
    return (
        <div className="materia-detail-meta__item">
            <dt>{label}</dt>
            <dd className="font-medium m-0">{value?.trim() ? value : '—'}</dd>
        </div>
    );
}

function EmentaTruncavel({ texto }: { texto: string }) {
    const [expandida, setExpandida] = useState(false);
    const [temOverflow, setTemOverflow] = useState(false);
    const ref = useRef<HTMLParagraphElement>(null);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        setTemOverflow(el.scrollHeight > el.clientHeight + 2);
    }, [texto]);

    return (
        <div className="materia-detail__ementa">
            <p
                ref={ref}
                className="materia-detail__ementa-text"
                style={{
                    display: '-webkit-box',
                    WebkitLineClamp: expandida ? undefined : 3,
                    WebkitBoxOrient: 'vertical',
                    overflow: expandida ? 'visible' : 'hidden',
                }}
            >
                {texto}
            </p>
            {(temOverflow || expandida) && (
                <Button
                    label={expandida ? 'Ver menos' : 'Ver mais'}
                    link
                    size="small"
                    className="p-0 mt-1"
                    onClick={() => setExpandida((v) => !v)}
                />
            )}
        </div>
    );
}

function resolveAutorTipo(materia: Materia): TipoAutorMateria | 'parlamentar' | 'tenant_partner' {
    if (materia.autor?.tipo === 'parlamentar') return 'PARLAMENTAR';
    if (materia.autor?.tipo === 'tenant_partner') {
        return 'TENANT_PARTNER';
    }
    if (materia.authorship?.authorParliamentarian) return 'PARLAMENTAR';
    return 'tenant_partner';
}

function AutorChip({
    nome,
    subtitulo,
    tipo,
}: {
    nome: string;
    subtitulo?: string | null;
    tipo: TipoAutorMateria | 'parlamentar' | 'tenant_partner';
}) {
    return (
        <li className="materia-ver-autor-chip" title={subtitulo ? `${nome} — ${subtitulo}` : nome}>
            <i className={`pi ${autorTipoIcon(tipo)}`} aria-hidden />
            <span className="materia-ver-autor-chip__nome">{nome}</span>
        </li>
    );
}

export function MateriaVerDialog({
    materiaId,
    onClose,
    onEditar,
    canRegeneratePdf = false,
}: Props) {
    const { showApiError, showSuccess } = useAppToast();
    const [materia, setMateria] = useState<Materia | null>(null);
    const [loading, setLoading] = useState(true);
    const [regeneratingPdf, setRegeneratingPdf] = useState(false);
    const [historicoExpandido, setHistoricoExpandido] = useState(false);

    async function handleRegenerarPdf() {
        if (!materia) return;
        setRegeneratingPdf(true);
        try {
            const updated = await materiasApi.gerarTextoOriginal(materia.id);
            setMateria(updated);
            showSuccess('PDF do texto original atualizado.');
        } catch (err) {
            showApiError(err);
        } finally {
            setRegeneratingPdf(false);
        }
    }

    useEffect(() => {
        setLoading(true);
        materiasApi
            .getById(materiaId)
            .then(setMateria)
            .catch(showApiError)
            .finally(() => setLoading(false));
    }, [materiaId, showApiError]);

    const resolvedStatus = materia
        ? typeof materia.status === 'string'
            ? materia.status
            : materia.status.value
        : '';

    const autorPrincipal = materia ? resolveMateriaAutorPrincipal(materia) : null;
    const autorTipo = materia ? resolveAutorTipo(materia) : 'parlamentar';
    const coautores = materia?.authorship?.coauthors ?? [];
    const protocoloLabel = materia ? resolveMateriaProtocoloLabel(materia) : null;

    const tramitacaoLegado = materia?.tramitacaoHistorico ?? [];
    const tramitacaoWorkflow = (materia?.workflow?.tramitacao ?? []).map((item, i) => ({
        id: `w-${i}`,
        data: item.em ?? '',
        statusAnterior: undefined,
        statusNovo: (item.status ?? '') as import('../../types/legislative').MateriaStatus,
        descricao: item.observacao,
    }));
    const tramitacao: TramitacaoItem[] =
        tramitacaoLegado.length > 0 ? tramitacaoLegado : tramitacaoWorkflow;

    const ultimaTramitacao = tramitacao[tramitacao.length - 1];

    const identificacaoCompleta = materia
        ? formatarIdentificacaoCompleta({
              tipo: materia.tipo,
              sigla: materia.sigla,
              numero: materia.numero,
              ano: materia.ano,
          })
        : '';

    const timelineContent = (item: TramitacaoItem) => {
        const labelStatus =
            STATUS_MATERIA_LABELS[item.statusNovo as keyof typeof STATUS_MATERIA_LABELS] ??
            String(item.statusNovo);
        return (
            <div className="materia-detail-timeline__entry">
                <div className="materia-detail-timeline__header">
                    <span className="materia-detail-timeline__status">{labelStatus}</span>
                    <span className="materia-detail-timeline__date">{formatDatePt(item.data)}</span>
                </div>
                {item.descricao ? (
                    <p className="materia-detail-timeline__note">{item.descricao}</p>
                ) : null}
                {item.responsavel ? (
                    <p className="materia-detail-timeline__note">Responsável: {item.responsavel}</p>
                ) : null}
            </div>
        );
    };

    return (
        <VerDialog
            visible
            title={materia ? identificacaoCompleta : 'Detalhes da Matéria'}
            onClose={onClose}
            width="min(96vw, 40rem)"
            contentClassName="materia-ver-dialog"
        >
            {loading && <p className="text-color-secondary m-0">Carregando…</p>}

            {materia && !loading && (
                <div className="materia-detail">
                    <header className="materia-ver-header">
                        <h2 className="materia-ver-header__title">{identificacaoCompleta}</h2>
                        <MateriaStatusBadge status={resolvedStatus} />
                    </header>

                    <dl className="materia-detail-meta">
                        <MetaItem
                            label="Data do protocolo"
                            value={formatDatePt(materia.dataProtocolo)}
                        />
                        <MetaItem label="Protocolo" value={protocoloLabel} />
                    </dl>

                    <section aria-label="Ementa">
                        <p className="section-label text-xs text-color-secondary mb-1">Ementa</p>
                        <EmentaTruncavel texto={materia.ementa} />
                    </section>

                    {autorPrincipal && (
                        <section aria-label="Autor">
                            <p className="section-label text-xs text-color-secondary mb-1">Autor</p>
                            <ul className="materia-ver-autor-list">
                                <AutorChip
                                    nome={autorPrincipal.nome}
                                    subtitulo={autorPrincipal.subtitulo}
                                    tipo={autorTipo}
                                />
                            </ul>
                        </section>
                    )}

                    {coautores.length > 0 && (
                        <section aria-label="Coautores" className="materia-ver-coautores">
                            <p className="section-label text-xs text-color-secondary mb-1">
                                Coautores ({coautores.length})
                            </p>
                            <ul className="materia-ver-autor-list materia-ver-autor-list--scroll">
                                {coautores.map((c) => {
                                    const nome =
                                        c.parliamentarian?.parliamentaryName ??
                                        c.label ??
                                        c.tenantPartner?.nome ??
                                        '—';
                                    const tipo = c.tenantPartner
                                        ? 'TENANT_PARTNER'
                                        : 'PARLAMENTAR';
                                    return <AutorChip key={c.id} nome={nome} tipo={tipo} />;
                                })}
                            </ul>
                        </section>
                    )}

                    {ultimaTramitacao && (
                        <section>
                            <p className="section-label text-xs text-color-secondary mb-1">
                                Última tramitação
                            </p>
                            <p className="m-0 text-sm">
                                {formatDatePt(ultimaTramitacao.data)} ·{' '}
                                {STATUS_MATERIA_LABELS[
                                    ultimaTramitacao.statusNovo as keyof typeof STATUS_MATERIA_LABELS
                                ] ?? String(ultimaTramitacao.statusNovo)}
                            </p>
                        </section>
                    )}

                    {tramitacao.length > 0 && (
                        <section>
                            <Button
                                label={
                                    historicoExpandido
                                        ? 'Ocultar histórico ▴'
                                        : 'Ver histórico ▾'
                                }
                                link
                                size="small"
                                className="p-0"
                                onClick={() => setHistoricoExpandido((v) => !v)}
                            />
                            {historicoExpandido && (
                                <Timeline
                                    value={tramitacao}
                                    content={timelineContent}
                                    className="materia-detail-timeline mt-2"
                                />
                            )}
                        </section>
                    )}

                    <Divider className="my-1" />

                    <div className="materia-ver-actions">
                        {materia.textoOriginalUrl && (
                            <Button
                                label="Baixar texto"
                                icon="pi pi-download"
                                severity="secondary"
                                outlined
                                size="small"
                                onClick={() =>
                                    window.open(
                                        resolveMateriaTextoOriginalUrl(
                                            materia.textoOriginalUrl!,
                                            Date.now(),
                                        ),
                                        '_blank',
                                        'noopener,noreferrer',
                                    )
                                }
                            />
                        )}
                        {canRegeneratePdf && (
                            <Button
                                label="Atualizar PDF"
                                icon="pi pi-refresh"
                                severity="secondary"
                                outlined
                                size="small"
                                loading={regeneratingPdf}
                                onClick={() => void handleRegenerarPdf()}
                            />
                        )}
                        {onEditar && (
                            <Button
                                label="Editar"
                                icon="pi pi-pencil"
                                size="small"
                                onClick={onEditar}
                            />
                        )}
                    </div>
                </div>
            )}
        </VerDialog>
    );
}
