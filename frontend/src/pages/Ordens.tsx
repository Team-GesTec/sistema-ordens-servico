
import { useEffect, useMemo, useRef, useState } from "react";
import { calcularDiasUteisRestantes } from "../utils/filtroPrazo";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import OrdensToolbar, { type FiltroRapidoOrdem } from "../components/ordens/OrdensToolbar";
import Pagination from "../components/common/Pagination";
import { ordemServicoService, type ResultadoOrdensPaginadas } from "../services/ordemServico";
import OrdemServicoAtivoModal from "../components/ordens/OrdemServicoAtivoModal";
import OrdemServicoCard from "../components/ordens/OrdemServicoCard";
import OrdemServicoDetalhesModal from "../components/ordens/OrdemServicoDetalhesModal";
import OrdemServicoFormModal from "../components/ordens/OrdemServicoFormModal";
import OrdemServicoKanban from "../components/ordens/OrdemServicoKanban";
import type { TipoVisualizacaoOrdens } from "../components/ordens/OrdemServicoVisualizacoesSalvas";
import SavedViewsControl from "../components/common/SavedViewsControl";
import { useOrdens } from "../hooks/useOrdens";
import { useAnexosOrdem } from "../hooks/useAnexosOrdem";

import type { NivelCriticidade } from "../types/api";
import { CRITICIDADE_LABELS, FILTRO_ARQUIVADOS, STATUS_LABELS, formatarDataOrdem, parseDataOrdem, ordemEstaAtrasada } from "../utils/ordemServicoUtils";

type FiltroPrazo = "todos" | "proximos3" | "proximos5" | "proximos7";

function dataLocalISO(data: Date): string {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
}

/** Mantém a mesma contagem de dias úteis usada pelo filtro de prazo da interface. */
function janelaFiltroPrazo(filtro: FiltroPrazo): { prazoDe?: string; prazoAte?: string } {
    if (filtro === "todos") return {};
    const quantidade = filtro === "proximos3" ? 3 : filtro === "proximos5" ? 5 : 7;
    const inicio = new Date();
    inicio.setHours(0, 0, 0, 0);
    const fim = new Date(inicio);
    let contagem = 0;
    while (contagem < quantidade) {
        const dia = fim.getDay();
        if (dia !== 0 && dia !== 6) contagem += 1;
        if (contagem < quantidade) fim.setDate(fim.getDate() + 1);
    }
    return { prazoDe: dataLocalISO(inicio), prazoAte: dataLocalISO(fim) };
}

// Quanto maior o peso, maior a prioridade da O.S.
const PESO_CRITICIDADE: Record<NivelCriticidade, number> = {
    baixo: 1,
    medio: 2,
    alto: 3,
    muito_alto: 4,
    urgente: 5,
};

function pesoCriticidade(
    criticidade: NivelCriticidade | null | undefined,
): number {
    return criticidade ? PESO_CRITICIDADE[criticidade] : 0;
}

function Ordens() {
    const ordens = useOrdens({ carregarListaInicial: false });
    const navigate = useNavigate();
    const anexosOrdem = useAnexosOrdem(
        ordens.detalhesAbertos ? ordens.ordemSelecionada : null,
    );
    const [visualizacao, setVisualizacao] = useState<TipoVisualizacaoOrdens>("tabela");
    const [paginaApi, setPaginaApi] = useState(1);
    const [resultadoApi, setResultadoApi] = useState<ResultadoOrdensPaginadas | null>(null);
    const [buscaApi, setBuscaApi] = useState(ordens.busca);
    const [carregandoApi, setCarregandoApi] = useState(true);
    const [erroApi, setErroApi] = useState<string | null>(null);
    const [kanbanCarregado, setKanbanCarregado] = useState(false);

    const [filtroPrazo, setFiltroPrazo] = useState<FiltroPrazo>("todos");
    const [filtroRapido, setFiltroRapido] = useState<FiltroRapidoOrdem>("todos");

    // US#2.11: no Kanban, a última coluna alterna entre concluídas e arquivadas; as demais colunas não mudam.
    const [kanbanMostraArquivadas, setKanbanMostraArquivadas] = useState(false);
    const kanbanComArquivadas =
        visualizacao === "kanban" && kanbanMostraArquivadas && ordens.filtroStatus !== FILTRO_ARQUIVADOS;

    const listaBase = useMemo(
        () => kanbanComArquivadas
            ? [
                ...ordens.ordensFiltradas.filter((ordem) => ordem.status !== "concluido"),
                ...ordens.arquivadasFiltradas,
            ]
            : ordens.ordensFiltradas,
        [kanbanComArquivadas, ordens.ordensFiltradas, ordens.arquivadasFiltradas],
    );

    const ordensComFiltroPrazo = useMemo(() => {
        // A consulta paginada já recebe o filtro de prazo. No Kanban, que precisa
        // da coleção completa para distribuir cards entre colunas, mantém-se o filtro local.
        if (visualizacao !== "kanban") return listaBase;
        const limiteDias = filtroPrazo === "todos" ? null : { proximos3: 3, proximos5: 5, proximos7: 7 }[filtroPrazo];
        const ordenadas = listaBase
            .map((ordem) => ({ ordem, dias: calcularDiasUteisRestantes(ordem.data_limite_sla) }))
            .sort((a, b) => (a.dias ?? Number.POSITIVE_INFINITY) - (b.dias ?? Number.POSITIVE_INFINITY)
                || pesoCriticidade(b.ordem.criticidade) - pesoCriticidade(a.ordem.criticidade)
                || a.ordem.id - b.ordem.id);
        return limiteDias === null
            ? ordenadas.map((item) => item.ordem)
            : ordenadas.filter((item) => item.dias !== null && item.dias >= 1 && item.dias <= limiteDias).map((item) => item.ordem);
    }, [listaBase, filtroPrazo, visualizacao]);

    const ordensExibidas = useMemo(() => ordensComFiltroPrazo.filter((ordem) => {
        // Os mesmos atalhos são aplicados no backend na tabela/cards; repetir a
        // condição apenas no Kanban preserva a organização do quadro completo.
        if (visualizacao !== "kanban") return true;
        if (filtroRapido === "minhas") return ordem.responsavel_id === ordens.usuarioAtualId;
        if (filtroRapido === "sem_responsavel") return ordem.responsavel_id === null;
        if (filtroRapido === "atrasadas") return ordemEstaAtrasada(ordem);
        if (filtroRapido === "alta_criticidade") return pesoCriticidade(ordem.criticidade) >= 3;
        return true;
    }), [ordensComFiltroPrazo, filtroRapido, ordens.usuarioAtualId, visualizacao]);

    const paginacaoOrdens = {
        page: paginaApi,
        totalPages: Math.max(1, resultadoApi?.totalPaginas ?? 1),
        pageItems: ordensExibidas,
        setPage: setPaginaApi,
    };

    useEffect(() => {
        const timeout = window.setTimeout(() => setBuscaApi(ordens.busca.trim()), 250);
        return () => window.clearTimeout(timeout);
    }, [ordens.busca]);

    // A tabela e a visualização em cards usam paginação no PostgreSQL. A coleção
    // completa só é solicitada explicitamente ao entrar no Kanban.
    useEffect(() => {
        if (visualizacao === "kanban") return;
        let vigente = true;
        const janela = janelaFiltroPrazo(filtroPrazo);
        const filtros = {
            incluirArquivadas: ordens.filtroStatus === FILTRO_ARQUIVADOS,
            somenteArquivadas: ordens.filtroStatus === FILTRO_ARQUIVADOS,
            incluirInativas: ordens.mostrarInativas,
            status: ordens.filtroStatus !== "todos" && ordens.filtroStatus !== FILTRO_ARQUIVADOS
                ? ordens.filtroStatus : undefined,
            responsavel: ordens.filtroResponsavelId === "todos" ? undefined : ordens.filtroResponsavelId,
            busca: buscaApi,
            atalho: filtroRapido === "todos" ? undefined : filtroRapido,
            ...janela,
        };
        setCarregandoApi(true);
        setErroApi(null);
        void ordemServicoService.listarPaginado(paginaApi, 10, filtros)
            .then((resultado) => {
                if (!vigente) return;
                setResultadoApi(resultado);
                const fonte = ordens.mostrarInativas ? "inativas" : modoArquivados ? "arquivadas" : "ativas";
                ordens.definirOrdensPaginadas(resultado.dados, fonte);
                const paginas = Math.max(1, resultado.totalPaginas);
                if (paginaApi > paginas) setPaginaApi(paginas);
            })
            .catch((erro: unknown) => {
                if (!vigente) return;
                setErroApi(erro instanceof Error ? erro.message : "Não foi possível carregar as ordens de serviço.");
            })
            .finally(() => {
                if (vigente) setCarregandoApi(false);
            });
        return () => { vigente = false; };
    }, [
        visualizacao,
        paginaApi,
        ordens.filtroStatus,
        ordens.filtroResponsavelId,
        buscaApi,
        ordens.mostrarInativas,
        ordens.versaoLista,
        filtroPrazo,
        filtroRapido,
    ]);

    useEffect(() => {
        if (visualizacao !== "kanban" || kanbanCarregado) return;
        let vigente = true;
        void (async () => {
            await ordens.carregarOrdensCompleta();
            if (ordens.mostrarInativas) await ordens.carregarOrdensInativasCompleta();
            if (ordens.filtroStatus === FILTRO_ARQUIVADOS || kanbanMostraArquivadas) {
                await ordens.carregarOrdensArquivadasCompleta();
            }
            if (vigente) setKanbanCarregado(true);
        })();
        return () => { vigente = false; };
    }, [visualizacao, kanbanCarregado]);

    const [searchParams] = useSearchParams();
    const idVisualizar = searchParams.get("visualizar");
    const idVisualizarProcessado = useRef<string | null>(null);

    useEffect(() => {
        if (!idVisualizar) {
            idVisualizarProcessado.current = null;
            return;
        }
        if (idVisualizarProcessado.current === idVisualizar) return;
        idVisualizarProcessado.current = idVisualizar;
        const id = Number(idVisualizar);
        if (Number.isSafeInteger(id) && id > 0) {
            navigate(`/ordens/${id}`, { replace: true });
        }
    }, [idVisualizar, navigate]);

    // US#2.11: no filtro "Arquivados" a fonte é o histórico de O.S. arquivadas, não a listagem ativa.
    const modoArquivados = ordens.filtroStatus === FILTRO_ARQUIVADOS;
    const fonteAtual = visualizacao === "kanban"
        ? modoArquivados ? ordens.ordensArquivadas : ordens.mostrarInativas ? ordens.ordensInativas : ordens.ordens
        : ordens.ordens;
    const resumoAtual = visualizacao === "kanban" ? null : resultadoApi?.resumo ?? null;
    const totalFonteAtual = resumoAtual?.total ?? fonteAtual.length;
    const ordensSlaEmRisco = resumoAtual?.slaEmRisco ?? fonteAtual.filter((item) => {
        const prazo = parseDataOrdem(item.data_limite_sla);
        return item.status !== "concluido" && !item.data_fim && prazo !== null && prazo.getTime() < Date.now();
    }).length;
    const carregamentoAtual = carregandoApi || ordens.carregando
        || (ordens.mostrarInativas && ordens.carregandoInativas)
        || (modoArquivados && ordens.carregandoArquivadas)
        || (visualizacao === "kanban" && !kanbanCarregado);

    return (
        <div className="layout">
            <main className="main ordens-main">
                <div className="container projetos-container ordens-container gestec-page-content">
                    <header className="projetos-page-header page-heading">
                        <div>
                            <p className="projetos-eyebrow eyebrow">OPERAÇÃO</p>
                            <h1>Ordens de serviço</h1>
                            <p className="projetos-subtitle">Centralize solicitações, prioridades, responsáveis e prazos em um único lugar.</p>
                        </div>
                        <div className="heading-actions">{ordens.podeCriar && <button type="button" className="projeto-btn-primary btn btn-primary" onClick={ordens.abrirCadastro}>＋ Nova ordem de serviço</button>}</div>
                    </header>

                    {ordens.mensagem && (
                        <div className="projetos-feedback projetos-feedback--success" role="status">
                            {ordens.mensagem}
                        </div>
                    )}
                    {(erroApi || (ordens.erro && !ordens.formularioAberto && !ordens.detalhesAbertos)) && (
                        <div className="projetos-feedback projetos-feedback--error" role="alert">{erroApi ?? ordens.erro}</div>
                    )}

                    <section className="gestec-kpi-grid" aria-label="Indicadores de ordens de serviço">
                        <article className="gestec-kpi-card"><span className="gestec-kpi-label">Total de ordens</span><strong>{totalFonteAtual}</strong><small>{modoArquivados ? "Ordens arquivadas" : ordens.mostrarInativas ? "Registros inativos" : "Ordens ativas"}</small><span className="gestec-kpi-icon">▤</span></article>
                        <article className="gestec-kpi-card"><span className="gestec-kpi-label">Aguardando ação</span><strong>{resumoAtual?.aguardando ?? fonteAtual.filter((item) => item.status === "aguardando").length}</strong><small>Conforme o status informado pela API</small><span className="gestec-kpi-icon gestec-kpi-icon--amber">◷</span></article>
                        <article className="gestec-kpi-card"><span className="gestec-kpi-label">SLA em risco</span><strong>{ordensSlaEmRisco}</strong><small>Ordens abertas com prazo vencido</small><span className="gestec-kpi-icon gestec-kpi-icon--purple">⚑</span></article>
                        <article className="gestec-kpi-card"><span className="gestec-kpi-label">Alta criticidade</span><strong>{resumoAtual?.altaCriticidade ?? fonteAtual.filter((item) => item.criticidade === "alto" || item.criticidade === "muito_alto" || item.criticidade === "urgente").length}</strong><small>Alta, muito alta ou urgente</small><span className="gestec-kpi-icon gestec-kpi-icon--purple">⚑</span></article>
                    </section>

                    <OrdensToolbar
                        busca={ordens.busca}
                        onBuscaChange={(valor) => { ordens.setBusca(valor); paginacaoOrdens.setPage(1); }}
                        filtroStatus={ordens.filtroStatus}
                        onFiltroStatusChange={(valor) => {
                            ordens.setFiltroStatus(valor);
                            if (valor === FILTRO_ARQUIVADOS && ordens.mostrarInativas) {
                                ordens.setMostrarInativas(false);
                            }
                            paginacaoOrdens.setPage(1);
                            if (visualizacao === "kanban" && valor === FILTRO_ARQUIVADOS) void ordens.carregarOrdensArquivadasCompleta();
                        }}
                        ordens={fonteAtual}
                        funcionarios={ordens.funcionariosConhecidos}
                        filtroResponsavelId={ordens.filtroResponsavelId}
                        onFiltroResponsavelChange={(valor) => { ordens.setFiltroResponsavelId(valor); paginacaoOrdens.setPage(1); }}
                        podeGerenciar={ordens.podeGerenciar}
                        mostrarInativas={ordens.mostrarInativas}
                        carregandoInativas={ordens.carregandoInativas}
                        filtroPrazo={filtroPrazo}
                        onFiltroPrazoChange={(valor) => { setFiltroPrazo(valor); paginacaoOrdens.setPage(1); }}
                        usuarioAtualId={ordens.usuarioAtualId}
                        filtroRapido={filtroRapido}
                        onFiltroRapidoChange={(valor) => { setFiltroRapido(valor); paginacaoOrdens.setPage(1); }}
                        onMostrarTodas={() => {
                            setFiltroRapido("todos");
                            ordens.setBusca("");
                            ordens.setFiltroStatus("todos");
                            ordens.setFiltroResponsavelId("todos");
                            setFiltroPrazo("todos");
                            ordens.setMostrarInativas(false);
                            paginacaoOrdens.setPage(1);
                        }}
                        onAlternarInativas={() => {
                            paginacaoOrdens.setPage(1);
                            const habilitar = !ordens.mostrarInativas;
                            ordens.setMostrarInativas(habilitar);
                            // Na tabela/cards, o endpoint paginado resolve o histórico no servidor.
                            // Só carregamos a coleção inteira quando o usuário está no Kanban.
                            if (visualizacao === "kanban" && habilitar) {
                                void ordens.carregarOrdensInativasCompleta();
                            }
                        }}
                    />

                    <div className="projetos-list-header ordens-list-header">
                        <div>
                            <h2>{modoArquivados ? "Ordens de serviço arquivadas" : ordens.mostrarInativas ? "Ordens de serviço inativas" : "Ordens de serviço ativas"}</h2>
                            <p>{visualizacao === "kanban" ? ordensExibidas.length : (resultadoApi?.total ?? ordensExibidas.length)} resultado(s)</p>
                        </div>
                        <div className="ordens-list-header-actions">
                            <div className="ordens-view-switch" role="group" aria-label="Visualização das ordens de serviço">
                                <button type="button" className={visualizacao === "tabela" ? "active" : ""} aria-pressed={visualizacao === "tabela"} onClick={() => setVisualizacao("tabela")}>Tabela</button>
                                <button type="button" className={visualizacao === "cartoes" ? "active" : ""} aria-pressed={visualizacao === "cartoes"} onClick={() => setVisualizacao("cartoes")}>Cartões</button>
                                <button type="button" className={visualizacao === "kanban" ? "active" : ""} aria-pressed={visualizacao === "kanban"} onClick={() => setVisualizacao("kanban")}>Kanban</button>
                            </div>
                            {carregamentoAtual && <span className="projetos-loading" role="status">Carregando…</span>}
                        </div>
                    </div>

                    {carregamentoAtual ? (
                        <div className="projetos-empty" role="status">
                            <span className="projetos-loading-mark" aria-hidden="true" />
                            {modoArquivados ? "Carregando ordens arquivadas..." : ordens.mostrarInativas ? "Carregando ordens inativas..." : "Carregando ordens de serviço..."}
                        </div>
                    ) : modoArquivados && ordens.falhaArquivadas ? (
                        <div className="projetos-empty" role="alert">
                            <strong>Não foi possível carregar as O.S. arquivadas.</strong>
                            <p>Verifique a conexão e tente novamente.</p>
                            <button type="button" className="projeto-btn-secondary btn" onClick={() => void ordens.carregarOrdensArquivadas()}>Tentar novamente</button>
                        </div>
                    ) : ordensExibidas.length === 0 ? (
                        <div className="projetos-empty">
                            <strong>{totalFonteAtual === 0
                                ? modoArquivados ? "Nenhuma O.S. arquivada encontrada." : ordens.mostrarInativas ? "Nenhuma O.S. inativa cadastrada" : "Nenhuma O.S. cadastrada"
                                : filtroPrazo !== "todos"
                                    ? "Nenhuma ordem corresponde ao filtro de prazo selecionado."
                                    : "Nenhuma ordem corresponde à busca e aos filtros selecionados."}</strong>
                            <p>{totalFonteAtual === 0
                                ? modoArquivados ? "As O.S. concluídas há 14 dias ou mais aparecem aqui." : ordens.mostrarInativas ? "Não há registros inativos para exibir." : "Cadastre uma ordem de serviço para começar."
                                : filtroPrazo !== "todos"
                                    ? "Tente selecionar outro intervalo de prazo para visualizar mais ordens."
                                    : "Altere a pesquisa ou os filtros para ver outros resultados."}</p>
                        </div>
                    ) : visualizacao === "tabela" ? (
                        <section className="card table-card gestec-data-card" aria-labelledby="ordens-table-heading">
                            <div className="gestec-table-heading"><div><h2 id="ordens-table-heading">{modoArquivados ? "Ordens arquivadas" : ordens.mostrarInativas ? "Ordens inativas" : "Ordens de serviço"}</h2><p>Solicitação, responsável, status, prioridade e prazo da O.S.</p></div><span className="gestec-record-count">{resultadoApi?.total ?? ordensExibidas.length} registro(s)</span></div>
                            <div className="table-scroll gestec-table-scroll"><table className="table gestec-data-table gestec-orders-table">
                                <thead><tr><th>OS / identificação</th><th>Solicitação</th><th>Responsável</th><th>Status</th><th>Prioridade</th><th>Prazo / SLA</th><th className="gestec-actions-cell">Ativa</th></tr></thead>
                                <tbody>{paginacaoOrdens.pageItems.map((ordem) => {
                                    const cliente = ordens.clientes.find((item) => item.id === ordem.cliente_id);
                                    const responsavel = ordens.funcionariosConhecidos.find((item) => item.id === ordem.responsavel_id);
                                    const prazo = parseDataOrdem(ordem.data_limite_sla);
                                    const hoje = new Date();
                                    hoje.setHours(0, 0, 0, 0);
                                    const atrasada = Boolean(prazo && prazo.getTime() < hoje.getTime() && ordem.status !== "concluido");
                                    const prioridade = ordem.criticidade ? CRITICIDADE_LABELS[ordem.criticidade] : "Não definida";
                                    return <tr
                                        key={ordem.id}
                                        className="gestec-order-clickable-row"
                                        tabIndex={0}
                                        onClick={(event) => {
                                            if ((event.target as HTMLElement).closest("a, button, input, select, textarea")) {
                                                return;
                                            }
                                            navigate(`/ordens/${ordem.id}`);
                                        }}
                                        onKeyDown={(event) => {
                                            if (event.target !== event.currentTarget) return;

                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault();
                                                navigate(`/ordens/${ordem.id}`);
                                            }
                                        }}
                                    >
                                        <td><div className="gestec-order-title"><span><Link className="gestec-table-link" to={`/ordens/${ordem.id}`}>OS #{ordem.id}</Link><small>{formatarDataOrdem(ordem.data_criacao)} · {ordem.tipo === "instalacao" ? "Instalação" : "Manutenção"}</small></span></div></td>
                                        <td><strong className="gestec-dashboard-order-title">{ordem.titulo}</strong><small className="gestec-cell-subtitle">{cliente ? (cliente.nome || cliente.razao_social || `Cliente #${cliente.id}`) : ordem.cliente_id === null ? "Não associado" : `Cliente #${ordem.cliente_id}`}</small></td>
                                        <td>{responsavel ? responsavel.nome || `Funcionário #${responsavel.id}` : ordem.responsavel_id === null ? "Não atribuído" : `Funcionário #${ordem.responsavel_id}`}</td>
                                        <td><span className={`gestec-status-pill gestec-os-status status-${ordem.status}`}><i aria-hidden="true" />{STATUS_LABELS[ordem.status]}</span>{modoArquivados && ordem.arquivada_em && <small className="gestec-inline-note">Arquivada em {formatarDataOrdem(ordem.arquivada_em)}</small>}{!ordem.ativo && <small className="gestec-inline-note">Inativa</small>}</td>
                                        <td><span className={`gestec-priority-pill priority-${ordem.criticidade ?? "indefinida"}`}>{prioridade}</span></td>
                                        <td><span className={atrasada ? "gestec-deadline is-late" : "gestec-deadline"}>{formatarDataOrdem(ordem.data_limite_sla)}{atrasada && <small>Vencida</small>}</span></td>
                                        <td className="gestec-actions-cell"><div className="gestec-row-actions">
                                            {ordens.podeGerenciar && !modoArquivados && <button type="button" className="gestec-icon-action is-danger" onClick={() => ordens.solicitarAlteracaoAtivo(ordem, ordem.ativo ? "inativar" : "reativar")} disabled={ordens.inativandoId !== null} aria-label={`${ordem.ativo ? "Inativar" : "Reativar"} O.S. ${ordem.id}`} title={ordem.ativo ? "Inativar" : "Reativar"}>{ordem.ativo ? "−" : "↻"}</button>}
                                        </div></td>
                                    </tr>;
                                })}</tbody>
                            </table></div>
                            <footer className="gestec-table-footer"><span>Exibindo {paginacaoOrdens.pageItems.length} de {resultadoApi?.total ?? ordensExibidas.length} O.S.</span><span>Dados apresentados conforme o escopo e as permissões da sessão atual.</span></footer>
                        </section>
                    ) : visualizacao === "kanban" ? (
                        <OrdemServicoKanban
                            ordens={ordensExibidas}
                            projetos={ordens.projetos ?? []}
                            clientes={ordens.clientes}
                            departamentos={ordens.departamentos}
                            funcionarios={ordens.funcionariosConhecidos}
                            podeEditar={ordens.podeOperarDepartamento && !modoArquivados}
                            bloqueado={ordens.salvando || ordens.alterandoStatusId !== null}
                            podeMoverParaStatus={ordens.podeMoverOrdemParaStatus}
                            onAbrir={(selecionada) => navigate(`/ordens/${selecionada.id}`)}
                            onAlterarAtivo={ordens.solicitarAlteracaoAtivo}
                            onMoverStatus={ordens.moverOrdemKanban}
                            arquivadasSelecionadas={modoArquivados || kanbanMostraArquivadas}
                            carregandoArquivadas={ordens.carregandoArquivadas}
                            falhaArquivadas={ordens.falhaArquivadas}
                            onTentarNovamenteArquivadas={() => void ordens.carregarOrdensArquivadasCompleta()}
                            onAlternarArquivadas={(arquivadas) => {
                                paginacaoOrdens.setPage(1);
                                setKanbanMostraArquivadas(arquivadas);
                                if (arquivadas && !modoArquivados) {
                                    void ordens.carregarOrdensArquivadasCompleta();
                                } else if (!arquivadas && modoArquivados) {
                                    ordens.setFiltroStatus("todos");
                                }
                            }}
                        />
                    ) : (
                        <div className="projetos-grid ordens-grid">
                            {paginacaoOrdens.pageItems.map((ordem) => (
                                <OrdemServicoCard
                                    key={ordem.id}
                                    ordem={ordem}
                                    onAlterarAtivo={ordens.solicitarAlteracaoAtivo}
                                    clientes={ordens.clientes}
                                    departamentos={ordens.departamentos}
                                    funcionarios={ordens.funcionariosConhecidos}
                                    podeEditar={ordens.podeOperarDepartamento && !modoArquivados}
                                    bloqueado={ordens.salvando || ordens.alterandoStatusId === ordem.id}
                                    onAbrir={(selecionada) => navigate(`/ordens/${selecionada.id}`)}
                                />
                            ))}
                        </div>
                    )}
                    {!carregamentoAtual &&
                        ordensExibidas.length > 0 &&
                        visualizacao !== "kanban" && (
                            <Pagination
                                page={paginacaoOrdens.page}
                                totalPages={paginacaoOrdens.totalPages}
                                totalItems={resultadoApi?.total ?? ordensExibidas.length}
                                pageSize={10}
                                onPageChange={paginacaoOrdens.setPage}
                            />
                        )}
                </div>
            </main>

            <SavedViewsControl
                moduleKey="ordens"
                moduleLabel="Ordens de Serviço"
                userId={ordens.usuarioAtualId}
                filters={{
                    busca: ordens.busca,
                    status: ordens.filtroStatus,
                    responsavelId: ordens.filtroResponsavelId,
                    prazo: filtroPrazo,
                    atalho: filtroRapido,
                    mostrarInativas: ordens.mostrarInativas,
                    visualizacao,
                    kanbanMostraArquivadas,
                }}
                onApply={(saved) => {
                    const statusOptions = ["todos", FILTRO_ARQUIVADOS, ...Object.keys(STATUS_LABELS)];
                    const status = typeof saved.status === "string" && statusOptions.includes(saved.status)
                        ? saved.status as typeof ordens.filtroStatus : "todos";
                    const responsavel = typeof saved.responsavelId === "number" && Number.isSafeInteger(saved.responsavelId) && saved.responsavelId > 0
                        ? saved.responsavelId
                        : saved.responsavelId === "sem_responsavel" ? "sem_responsavel" : "todos";
                    const prazo = ["todos", "proximos3", "proximos5", "proximos7"].includes(String(saved.prazo))
                        ? saved.prazo as FiltroPrazo : "todos";
                    const atalho = ["todos", "minhas", "sem_responsavel", "atrasadas", "alta_criticidade"].includes(String(saved.atalho))
                        ? saved.atalho as FiltroRapidoOrdem : "todos";
                    const layout = ["tabela", "cartoes", "kanban"].includes(String(saved.visualizacao))
                        ? saved.visualizacao as TipoVisualizacaoOrdens : "tabela";
                    const mostrarInativas = status !== FILTRO_ARQUIVADOS && saved.mostrarInativas === true;

                    ordens.setBusca(typeof saved.busca === "string" ? saved.busca : "");
                    ordens.setFiltroResponsavelId(responsavel);
                    ordens.setMostrarInativas(mostrarInativas);
                    ordens.setFiltroStatus(status);
                    setFiltroPrazo(prazo);
                    setFiltroRapido(atalho);
                    setVisualizacao(layout);
                    setKanbanMostraArquivadas(saved.kanbanMostraArquivadas === true);
                    setPaginaApi(1);
                    if (layout === "kanban" && mostrarInativas) void ordens.carregarOrdensInativasCompleta();
                    if (status === FILTRO_ARQUIVADOS) void ordens.carregarOrdensArquivadasCompleta();
                    ordens.limparErro();
                }}
            />

            <OrdemServicoDetalhesModal
                aberto={ordens.detalhesAbertos}
                podeGerenciar={ordens.podeGerenciar}
                inativandoId={ordens.inativandoId}
                onAlterarAtivo={ordens.solicitarAlteracaoAtivo}
                ordem={ordens.ordemSelecionada}
                carregando={ordens.carregandoDetalhes}
                erro={ordens.detalhesAbertos ? ordens.erro : null}
                podeEditar={ordens.podeOperarDepartamento}
                clientes={ordens.clientes}
                departamentos={ordens.departamentos}
                funcionarios={ordens.funcionariosConhecidos}
                funcionariosElegiveis={ordens.podeOperarDepartamento
                    ? ordens.funcionariosAtivos
                    : ordens.funcionariosAtivos.filter((funcionario) =>
                        funcionario.id === ordens.usuarioAtualId &&
                        funcionario.departamento_id === ordens.ordemSelecionada?.departamento_id
                    )}
                atribuindoResponsavel={ordens.atribuindoResponsavel}
                podeReatribuirResponsavel={ordens.podeAtribuirResponsavel}
                onAtribuirResponsavel={(funcionarioId) =>
                    ordens.atribuirResponsavelOrdem(funcionarioId)
                }
                onFechar={ordens.fecharDetalhes}
                podeAlterarStatus={ordens.podeAlterarStatus}
                podeConcluir={ordens.podeConcluir}
                alterandoStatusId={ordens.alterandoStatusId}
                onAlterarStatus={ordens.alterarStatusOrdem}
                statusSugerido={ordens.statusSolicitadoDetalhes}
                anexos={anexosOrdem.anexos}
                carregandoAnexos={anexosOrdem.carregandoAnexos}
                erroAnexos={anexosOrdem.erroAnexos}
                tiposPermitidos={anexosOrdem.tiposPermitidos}
                onEnviarAnexo={anexosOrdem.enviarAnexo}
                onBaixarAnexo={anexosOrdem.baixarAnexo}
                podeAlterarPrazo={ordens.podeGerenciar}
                alterandoPrazo={ordens.alterandoPrazo}
                onAlterarPrazo={ordens.alterarPrazoOrdem}
            />

            <OrdemServicoAtivoModal
                ordem={ordens.confirmacaoAtivo?.ordem ?? null}
                acao={ordens.confirmacaoAtivo?.acao ?? null}
                processando={ordens.inativandoId !== null}
                erro={ordens.confirmacaoAtivo ? ordens.erro : null}
                onFechar={ordens.fecharConfirmacaoAtivo}
                onConfirmar={ordens.confirmarAlteracaoAtivo}
            />

            <OrdemServicoFormModal
                aberto={ordens.formularioAberto}
                ordem={null}
                clientes={ordens.clientes}
                departamentos={ordens.departamentos}
                projetos={ordens.projetos}
                salvando={ordens.salvando}
                erro={ordens.formularioAberto ? ordens.erro : null}
                carregandoOpcoes={ordens.carregando}
                podeCadastrarAntiga={ordens.podeGerenciar}
                onClose={ordens.fecharFormulario}
                onSave={ordens.salvarOrdem}
                onClearError={ordens.limparErro}
            />
        </div>
    );
}

export default Ordens;
