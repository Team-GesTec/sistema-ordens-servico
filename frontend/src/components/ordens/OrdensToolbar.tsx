import { useMemo, useState, type ReactNode } from "react";
import Autocomplete, { type AutocompleteOption } from "../common/Autocomplete";
import FilterDrawer from "../common/FilterDrawer";
import type { Funcionario, OrdemServico } from "../../types/api";
import {
    FILTRO_ARQUIVADOS,
    correspondeBuscaOrdem,
    STATUS_LABELS,
    type FiltroResponsavelOrdem,
    type FiltroStatusOrdem,
} from "../../utils/ordemServicoUtils";

export type FiltroRapidoOrdem = "todos" | "minhas" | "sem_responsavel" | "atrasadas" | "alta_criticidade";

interface OrdensToolbarProps {
    busca: string;
    onBuscaChange: (valor: string) => void;
    filtroStatus: FiltroStatusOrdem;
    onFiltroStatusChange: (valor: FiltroStatusOrdem) => void;
    ordens: OrdemServico[];
    funcionarios?: Funcionario[];
    filtroResponsavelId?: FiltroResponsavelOrdem;
    onFiltroResponsavelChange?: (valor: FiltroResponsavelOrdem) => void;
    visualizacoesSalvas?: ReactNode;
    podeGerenciar?: boolean;
    mostrarInativas: boolean;
    carregandoInativas: boolean;
    onAlternarInativas: () => void;
    filtroPrazo: "todos" | "proximos3" | "proximos5" | "proximos7";
    onFiltroPrazoChange: (valor: "todos" | "proximos3" | "proximos5" | "proximos7") => void;
    usuarioAtualId?: number | null;
    filtroRapido?: FiltroRapidoOrdem;
    onFiltroRapidoChange?: (valor: FiltroRapidoOrdem) => void;
    onMostrarTodas?: () => void;
}

function OrdensToolbar({
    busca,
    onBuscaChange,
    filtroStatus,
    onFiltroStatusChange,
    ordens,
    funcionarios = [],
    filtroResponsavelId = "todos",
    onFiltroResponsavelChange,
    visualizacoesSalvas,
    podeGerenciar = true,
    mostrarInativas,
    carregandoInativas,
    onAlternarInativas,
    filtroPrazo,
    onFiltroPrazoChange,
    usuarioAtualId = null,
    filtroRapido = "todos",
    onFiltroRapidoChange,
    onMostrarTodas,
}: OrdensToolbarProps) {
    const [sugestoesAbertas, setSugestoesAbertas] = useState(false);
    const termoBusca = busca.trim();

    const textoResponsavel = (ordem: OrdemServico): string => {
        const responsavel = funcionarios.find(
            (item) => item.id === ordem.responsavel_id,
        );
        return responsavel ? `${responsavel.nome} ${responsavel.usuario}` : "";
    };

    const sugestoes = useMemo(() => {
        if (!termoBusca || /^#\d+$/.test(termoBusca)) return [];
        return ordens
            .filter((ordem) =>
                correspondeBuscaOrdem(ordem, termoBusca, textoResponsavel(ordem)),
            )
            .slice(0, 6);
    // A lista depende também do conjunto de funcionários usados na pesquisa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ordens, funcionarios, termoBusca]);

    const filtros: { value: FiltroStatusOrdem; label: string }[] = [
        { value: "todos", label: "Todas" },
        ...Object.entries(STATUS_LABELS).map(([value, label]) => ({
            value: value as FiltroStatusOrdem,
            label,
        })),
        // US#2.11: histórico de O.S. concluídas há 14 dias ou mais (sempre a última opção).
        { value: FILTRO_ARQUIVADOS, label: "Arquivados" },
    ];
    const modoArquivados = filtroStatus === FILTRO_ARQUIVADOS;

    const opcoesResponsavel: AutocompleteOption[] = [
        { value: "todos", label: "Todos os responsáveis" },
        { value: "sem_responsavel", label: "Sem responsável" },
        ...funcionarios.map((funcionario) => ({
            value: funcionario.id,
            label: `${funcionario.nome || `Funcionário #${funcionario.id}`}${funcionario.ativo ? "" : " (inativo)"}`,
            description: `${funcionario.usuario} · ${funcionario.ativo ? "Ativo" : "Inativo"}`,
        })),
    ];

    function alterarFiltroResponsavel(valor: number | string | null) {
        if (!onFiltroResponsavelChange) return;
        if (valor === "sem_responsavel") {
            onFiltroResponsavelChange("sem_responsavel");
        } else if (
            typeof valor === "number" &&
            Number.isSafeInteger(valor) &&
            valor > 0
        ) {
            onFiltroResponsavelChange(valor);
        } else {
            onFiltroResponsavelChange("todos");
        }
    }

    return (
        <section
            className="projetos-toolbar ordens-toolbar-modern"
            aria-label="Busca e filtros de ordens de serviço"
        >
            <div className="gestec-search-toolbar-row ordens-search-toolbar-row">
                <div className="ordens-search-wrapper projetos-search-wrap ordens-search-field">
                    <label htmlFor="ordens-busca">Pesquisar ordens de serviço</label>
                    <input
                        id="ordens-busca"
                        className="projetos-search ordens-search"
                        type="search"
                        maxLength={120}
                        placeholder="Pesquisar por título, descrição ou número..."
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-controls="ordens-sugestoes"
                        aria-expanded={sugestoesAbertas && sugestoes.length > 0}
                        value={busca}
                        onFocus={() => setSugestoesAbertas(true)}
                        onBlur={() => setSugestoesAbertas(false)}
                        onChange={(event) => {
                            onBuscaChange(event.target.value);
                            setSugestoesAbertas(true);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === "Escape") setSugestoesAbertas(false);
                        }}
                    />

                    {sugestoesAbertas && termoBusca && sugestoes.length > 0 && (
                        <div
                            id="ordens-sugestoes"
                            className="ordens-sugestoes"
                            role="listbox"
                            aria-label="Sugestões de ordens de serviço"
                        >
                            {sugestoes.map((ordem) => (
                                <button
                                    key={ordem.id}
                                    type="button"
                                    role="option"
                                    aria-selected={false}
                                    className="ordens-sugestao"
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => {
                                        onBuscaChange(`#${ordem.id}`);
                                        setSugestoesAbertas(false);
                                    }}
                                >
                                    <span className="ordens-sugestao-header">
                                        <strong>OS #{ordem.id}</strong>
                                        <span>{STATUS_LABELS[ordem.status]}</span>
                                    </span>
                                    <span className="ordens-sugestao-titulo">{ordem.titulo}</span>
                                    <span className="ordens-sugestao-descricao">{ordem.descricao}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <FilterDrawer
                    activeCount={(filtroStatus !== "todos" ? 1 : 0) + (filtroResponsavelId !== "todos" ? 1 : 0) + (filtroPrazo !== "todos" ? 1 : 0) + (mostrarInativas ? 1 : 0) + (filtroRapido !== "todos" ? 1 : 0)}
                    onClear={() => {
                        onFiltroStatusChange("todos");
                        onFiltroResponsavelChange?.("todos");
                        onFiltroPrazoChange("todos");
                        onFiltroRapidoChange?.("todos");
                        if (mostrarInativas) onAlternarInativas();
                    }}
                >
                    <details className="gestec-filter-group" open>
                        <summary>Situação e responsabilidade</summary>
                        <div className="gestec-filter-group-content">
                    <div className="gestec-filter-field">
                        <label htmlFor="ordens-status-filter">Status da ordem</label>
                        <select id="ordens-status-filter" value={filtroStatus} onChange={(event) => onFiltroStatusChange(event.target.value as FiltroStatusOrdem)}>
                            {filtros.map((filtro) => <option key={filtro.value} value={filtro.value}>{filtro.label}</option>)}
                        </select>
                    </div>
                    {onFiltroResponsavelChange && (
                        <div className="gestec-filter-field">
                            <label htmlFor="ordens-responsavel-filter">Responsável</label>
                            <Autocomplete id="ordens-responsavel-filter" options={opcoesResponsavel} value={filtroResponsavelId} onChange={alterarFiltroResponsavel} placeholder="Todos os responsáveis" emptyMessage="Nenhum funcionário encontrado." />
                        </div>
                    )}
                        </div>
                    </details>
                    <details className="gestec-filter-group" open>
                        <summary>Prazo e SLA</summary>
                        <div className="gestec-filter-group-content">
                    <div className="gestec-filter-field">
                        <label htmlFor="ordens-prazo-filter">Prazo / SLA</label>
                        <select id="ordens-prazo-filter" value={filtroPrazo} onChange={(event) => onFiltroPrazoChange(event.target.value as "todos" | "proximos3" | "proximos5" | "proximos7")}>
                            <option value="todos">Todos os prazos</option>
                            <option value="proximos3">1 a 3 dias úteis</option>
                            <option value="proximos5">1 a 5 dias úteis</option>
                            <option value="proximos7">1 a 7 dias úteis</option>
                        </select>
                    </div>
                        </div>
                    </details>
                    <details className="gestec-filter-group" open>
                        <summary>Outros filtros</summary>
                        <div className="gestec-filter-group-content">
                    {podeGerenciar && (
                        <label className="gestec-filter-toggle">
                            <span><strong>Consultar ordens inativas</strong><small>{modoArquivados ? "Indisponível em Arquivados" : mostrarInativas ? "Exibindo registros inativos" : "Exibindo registros ativos"}</small></span>
                            <input type="checkbox" checked={mostrarInativas} disabled={carregandoInativas || modoArquivados} onChange={onAlternarInativas} />
                            <span className="gestec-toggle-track" aria-hidden="true"><span /></span>
                        </label>
                    )}
                        </div>
                    </details>
                </FilterDrawer>
                {visualizacoesSalvas && <div className="ordens-views-toolbar-placement">{visualizacoesSalvas}</div>}
            </div>
            {onFiltroRapidoChange && (
                <nav className="ordens-quick-filters" aria-label="Atalhos rápidos de ordens">
                    {([
                        ["todos", "Todas"],
                        ["minhas", "Minhas ordens"],
                        ["sem_responsavel", "Sem responsável"],
                        ["atrasadas", "Atrasadas"],
                        ["alta_criticidade", "Alta criticidade"],
                    ] as Array<[FiltroRapidoOrdem, string]>).map(([value, label]) => (
                        <button key={value} type="button" className={filtroRapido === value ? "active" : ""} aria-pressed={filtroRapido === value} disabled={value === "minhas" && usuarioAtualId === null} onClick={() => value === "todos" ? onMostrarTodas?.() : onFiltroRapidoChange?.(value)}>{label}</button>
                    ))}
                </nav>
            )}
            {(busca.trim() || filtroStatus !== "todos" || filtroResponsavelId !== "todos" || filtroPrazo !== "todos" || mostrarInativas || filtroRapido !== "todos") && (
                <div className="ordens-active-filters" aria-label="Filtros ativos">
                    <span>Filtros ativos:</span>
                    {busca.trim() && <button type="button" onClick={() => onBuscaChange("")}>Busca: {busca.trim()} ×</button>}
                    {filtroStatus !== "todos" && <button type="button" onClick={() => onFiltroStatusChange("todos")}>Status: {filtroStatus === FILTRO_ARQUIVADOS ? "Arquivadas" : STATUS_LABELS[filtroStatus]} ×</button>}
                    {filtroResponsavelId !== "todos" && <button type="button" onClick={() => onFiltroResponsavelChange?.("todos")}>Responsável: {filtroResponsavelId === "sem_responsavel" ? "Sem responsável" : funcionarios.find((item) => item.id === filtroResponsavelId)?.nome ?? `#${filtroResponsavelId}`} ×</button>}
                    {filtroPrazo !== "todos" && <button type="button" onClick={() => onFiltroPrazoChange("todos")}>Prazo: {filtroPrazo === "proximos3" ? "1–3 dias" : filtroPrazo === "proximos5" ? "1–5 dias" : "1–7 dias"} ×</button>}
                    {mostrarInativas && <button type="button" onClick={onAlternarInativas}>Inativas ×</button>}
                    {filtroRapido !== "todos" && <button type="button" onClick={() => onFiltroRapidoChange?.("todos")}>Atalho: {filtroRapido === "minhas" ? "Minhas ordens" : filtroRapido === "sem_responsavel" ? "Sem responsável" : filtroRapido === "atrasadas" ? "Atrasadas" : "Alta criticidade"} ×</button>}
                </div>
            )}
            {carregandoInativas && <span className="projetos-loading ordens-inactive-loading" role="status">Carregando ordens inativas…</span>}
        </section>
    );
}

export default OrdensToolbar;