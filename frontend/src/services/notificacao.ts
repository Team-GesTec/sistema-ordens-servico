import { apiRequest } from "./api";
import type { ResultadoNotificacoes } from "../types/notificacao";

export const notificacaoService = {
    listar(
        pagina = 1,
        limite = 30,
        lida?: boolean,
        busca?: string,
        categoria?: "SLA" | "Status da OS" | "Responsável" | "Departamento",
    ): Promise<ResultadoNotificacoes> {
        const parametros = new URLSearchParams({ pagina: String(pagina), limite: String(limite) });
        if (lida !== undefined) parametros.set("lida", String(lida));
        if (busca?.trim()) parametros.set("busca", busca.trim());
        if (categoria) parametros.set("categoria", categoria);
        return apiRequest<ResultadoNotificacoes>(`/notificacoes?${parametros.toString()}`);
    },
    contarNaoLidas(): Promise<{ total: number }> {
        return apiRequest<{ total: number }>("/notificacoes/nao-lidas/contagem");
    },
    marcarUmaComoLida(id: string): Promise<void> {
        return apiRequest<void>(`/notificacoes/${encodeURIComponent(id)}/lida`, { method: "PATCH" });
    },
    marcarTodasComoLidas(): Promise<{ atualizadas: number }> {
        return apiRequest<{ atualizadas: number }>("/notificacoes/lidas", { method: "PATCH" });
    },
};
