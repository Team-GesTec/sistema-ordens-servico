import { apiDownload, apiRequest } from "./api";
import type { OrdemServico, OrdemServicoInput, RegistroHorasInput, RespostaHistoricoOrdemServico } from "../types/api";

export interface ResultadoOrdensPaginadas {
    dados: OrdemServico[];
    pagina: number;
    limite: number;
    total: number;
    totalPaginas: number;
    resumo: { total: number; aguardando: number; slaEmRisco: number; altaCriticidade: number };
}

export interface FiltrosOrdensPaginadas {
    incluirArquivadas?: boolean;
    somenteArquivadas?: boolean;
    incluirInativas?: boolean;
    status?: string;
    responsavel?: number | "sem_responsavel";
    busca?: string;
    atalho?: "minhas" | "sem_responsavel" | "atrasadas" | "alta_criticidade";
    prazoDe?: string;
    prazoAte?: string;
}

export const ordemServicoService = {
    /** Lista ordens com paginação, filtros e metadados calculados no PostgreSQL. */
    listarPaginado(pagina = 1, limite = 20, filtros: FiltrosOrdensPaginadas = {}): Promise<ResultadoOrdensPaginadas> {
        const parametros = new URLSearchParams({ pagina: String(pagina), limite: String(limite) });
        if (filtros.incluirArquivadas) parametros.set("incluir_arquivadas", "true");
        if (filtros.somenteArquivadas) parametros.set("somente_arquivadas", "true");
        if (filtros.incluirInativas) parametros.set("incluir_inativas", "true");
        if (filtros.status) parametros.set("status", filtros.status);
        if (filtros.responsavel !== undefined) parametros.set("responsavel", String(filtros.responsavel));
        if (filtros.busca?.trim()) parametros.set("busca", filtros.busca.trim());
        if (filtros.atalho) parametros.set("atalho", filtros.atalho);
        if (filtros.prazoDe) parametros.set("prazo_de", filtros.prazoDe);
        if (filtros.prazoAte) parametros.set("prazo_ate", filtros.prazoAte);
        return apiRequest<ResultadoOrdensPaginadas>(`/ordens-servico?${parametros.toString()}`);
    },
    /**
     * GET /ordens-servico — o backend não lê filtros de prazo; eles são aplicados no cliente.
     * Por padrão não traz as O.S. arquivadas (US#2.11); Relatórios, Home e Auditoria pedem
     * `incluirArquivadas` para não perder as concluídas há 14 dias ou mais.
     */
    listar(opcoes: { incluirArquivadas?: boolean } = {}): Promise<OrdemServico[]> {
        const consulta = opcoes.incluirArquivadas ? "?incluir_arquivadas=true" : "";
        return apiRequest<OrdemServico[]>(`/ordens-servico${consulta}`);
    },

    /** GET /ordens-servico/inativas — somente gestor. */
    listarInativas(): Promise<OrdemServico[]> {
        return apiRequest<OrdemServico[]>("/ordens-servico/inativas");
    },

    /**
     * GET /ordens-servico/arquivadas — O.S. concluídas há 14 dias ou mais (US#2.11).
     * Gestor e técnico; o técnico recebe apenas as O.S. do seu alcance.
     */
    listarArquivadas(): Promise<OrdemServico[]> {
        return apiRequest<OrdemServico[]>("/ordens-servico/arquivadas");
    },

    /** PATCH /ordens-servico/:id/ativo — somente gestor. */
    alterarAtivo(id: number, ativo: boolean): Promise<OrdemServico> {
        return apiRequest<OrdemServico>(`/ordens-servico/${id}/ativo`, {
            method: "PATCH",
            body: JSON.stringify({ ativo }),
        });
    },

    /** O bloqueio possui rota e autorização próprias no backend. */
    bloquear(id: number): Promise<OrdemServico> {
        return apiRequest<OrdemServico>(`/ordens-servico/bloquear/${id}`, {
            method: "PATCH",
        });
    },
    
    async exportarPdf(id: number): Promise<Blob> {
        const arquivo = await apiDownload(`/ordens-servico/${id}/relatorio.pdf`, false);
        return arquivo.blob;
    },

    buscarPorId(id: number): Promise<OrdemServico> {
        return apiRequest<OrdemServico>(`/ordens-servico/${id}`);
    },

    /** GET /ordens-servico/:id/historico — somente gestor; mais recentes primeiro, paginado. */
    listarHistorico(id: number, pagina = 1, limite = 20): Promise<RespostaHistoricoOrdemServico> {
        return apiRequest<RespostaHistoricoOrdemServico>(
            `/ordens-servico/${id}/historico?pagina=${pagina}&limite=${limite}`,
        );
    },

    criar(payload: OrdemServicoInput): Promise<OrdemServico> {
        return apiRequest<OrdemServico>("/ordens-servico", {
            method: "POST",
            body: JSON.stringify(payload),
        });
    },

    /**
 * PATCH /ordens-servico/:id/status — também registra o parecer técnico.
 * O técnico precisa informar as horas do status encerrado (`horas`); para o gestor elas são ignoradas.
 */
    alterarStatus(
        id: number,
        status: OrdemServico["status"],
        parecerTecnico?: string,
        horas?: RegistroHorasInput,
    ): Promise<OrdemServico> {
        const payload = {
            status,
            ...(parecerTecnico !== undefined
                ? { parecer_tecnico: parecerTecnico }
                : {}),
            ...(horas
                ? { duracao: horas.duracao.trim(), data_trabalho: horas.data_trabalho }
                : {}),
        };

        return apiRequest<OrdemServico>(`/ordens-servico/${id}/status`, {
            method: "PATCH",
            body: JSON.stringify(payload),
        });
    },

    /** PATCH /ordens-servico/:id/sla-manual — altera o prazo final (somente gestor). */
    alterarPrazo(
        id: number,
        dataLimiteSla: string,
        justificativa: string,
    ): Promise<OrdemServico> {
        return apiRequest<OrdemServico>(`/ordens-servico/${id}/sla-manual`, {
            method: "PATCH",
            body: JSON.stringify({
                data_limite_sla: dataLimiteSla,
                justificativa_sla_manual: justificativa,
            }),
        });
    },

    atribuirResponsavel(id: number, funcionarioId: number): Promise<OrdemServico> {
        return apiRequest<OrdemServico>(`/ordens-servico/atribuir/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ funcionario_id: funcionarioId }),
        });
    },

    atualizar(
        id: number,
        payload: Partial<OrdemServicoInput>,
    ): Promise<OrdemServico> {
        return apiRequest<OrdemServico>(`/ordens-servico/${id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
        });
    },
};