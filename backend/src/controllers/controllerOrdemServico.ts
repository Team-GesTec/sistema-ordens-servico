/**
 * Recebe a requisicao, pega o usuário logado e chama o service.
 * Não possui regra de negócio
 *
 * ALTERAÇÕES (05/11/2026):
 *  - 2.10-BE01: o desbloqueio repassa o usuário logado (para a auditoria).
 *  - 2.10-BE02: `listarHistorico` repassa a paginação da query string e devolve `{ dados, paginacao }`.
 */

import type { Request, Response } from 'express';
import { serviceOrdemServico } from '../services/serviceOrdemServico';
import { usuarioAutenticado } from '../middlewares/authMiddleware';
import { lerId } from '../utils/validacao';
import { serviceAuditoria } from '../services/serviceAuditoria';
import { serviceLancamentoHoras } from '../services/serviceLancamentoHoras';

export class ControllerOrdemServico {
    /** GET /ordens-servico — lista todas as O.S. cadastradas. */
    public async getAll(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const incluirArquivadas = req.query.incluir_arquivadas === 'true';
        if (req.query.pagina !== undefined || req.query.limite !== undefined) {
            const texto = (valor: unknown): string | undefined => typeof valor === 'string' ? valor : undefined;
            const status = texto(req.query.status);
            const responsavel = texto(req.query.responsavel);
            const busca = texto(req.query.busca);
            const atalho = texto(req.query.atalho);
            const prazoDe = texto(req.query.prazo_de);
            const prazoAte = texto(req.query.prazo_ate);
            const pagina = Number(req.query.pagina ?? 1);
            const limite = Number(req.query.limite ?? 20);
            return resp.status(200).json(await serviceOrdemServico.listarPaginado(pagina, limite, usuario, {
                incluirArquivadas,
                somenteArquivadas: req.query.somente_arquivadas === 'true',
                incluirInativas: req.query.incluir_inativas === 'true',
                ...(status !== undefined ? { status } : {}),
                ...(responsavel !== undefined ? { responsavel } : {}),
                ...(busca !== undefined ? { busca } : {}),
                ...(atalho !== undefined ? { atalho } : {}),
                ...(prazoDe !== undefined ? { prazoDe } : {}),
                ...(prazoAte !== undefined ? { prazoAte } : {}),
            }));
        }
        return resp.status(200).json(await serviceOrdemServico.listar({ incluirArquivadas }, usuario));
    }

    /** GET /ordens-servico/arquivadas */
    public async getArquivadas(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        return resp.status(200).json(await serviceOrdemServico.listarArquivadas(usuario));
    }

    /** GET /ordens-servico/inativas — consulta o histórico de OS inativas. */
    public async getInativas(_req: Request, resp: Response): Promise<Response> {
        return resp.status(200).json(await serviceOrdemServico.listarInativas());
    }

    /** PATCH /ordens-servico/:id/ativo — ativa ou inativa uma OS. */
    public async alterarAtivo(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(200).json(
            await serviceOrdemServico.alterarAtivo(id, req.body?.ativo, usuario.id),
        );
    }

    /** GET /ordens-servico/:id — busca a O.S. pelo id (404 se não existir). */
    public async getById(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);
        return resp.status(200).json(await serviceOrdemServico.buscarPorId(id, usuario));
    }

    /** POST /ordens-servico — abre uma nova O.S. */
    public async criarOrdem(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const novaOS = await serviceOrdemServico.criar(req.body, usuario);

        return resp.status(201).json(novaOS);
    }

    /** PATCH /ordens-servico/:id/status — altera o status e registra o parecer. */
    public async alterarStatus(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(200).json(
            await serviceOrdemServico.alterarStatus(id, req.body, usuario),
        );
    }

    /** PATCH /ordens-servico/atribuir/:id — atribui um responsável a O.S. */
    public async atribuirResponsavel(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id, 'id');

        return resp.status(200).json(
            await serviceOrdemServico.atribuirResponsavel(id, req.body.funcionario_id, usuario.id),
        );
    }

    /** PATCH /ordens-servico/:id/sla-manual — atribui o SLA manualmente. */
    public async alterarSlaManual(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(200).json(
            await serviceOrdemServico.alterarSlaManual(id, req.body, usuario.id),
        );
    }

    /** PATCH /ordens-servico/bloquear/:id — bloqueia uma O.S. */
    public async bloquearOrdem(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(200).json(
            await serviceOrdemServico.bloquear(id, usuario.id),
        );
    }

    /** PATCH /ordens-servico/desbloquear/:id — desbloqueia uma O.S. */
    public async desbloquearOrdem(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);
        return resp.status(200).json(await serviceOrdemServico.desbloquear(id, usuario.id));
    }

    /** PUT /ordens-servico/:id — substitui os dados da O.S. */
    public async updateOrdem(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(200).json(
            await serviceOrdemServico.atualizar(id, req.body, false, usuario.id),
        );
    }

    /** PATCH /ordens-servico/:id — altera só os campos enviados. */
    public async patchOrdem(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(200).json(
            await serviceOrdemServico.atualizar(id, req.body, true, usuario.id),
        );
    }

    /** DELETE /ordens-servico/:id — exclui a O.S. */
    public async deleteOrdem(req: Request, resp: Response): Promise<Response> {
        const id = lerId(req.params.id);
        await serviceOrdemServico.remover(id);

        return resp.status(200).json({ mensagem: 'Ordem excluída com sucesso' });
    }

    /** POST /ordens-servico/:id/horas — registra horas trabalhadas (US#2.7). */
    public async registrarHoras(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);

        return resp.status(201).json(
            await serviceLancamentoHoras.registrar(id, req.body, usuario.id),
        );
    }

    /** GET /ordens-servico/:id/horas — lista as horas da O.S. com o total (US#2.7). */
    public async listarHoras(req: Request, resp: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const id = lerId(req.params.id);
        // A rota de horas não pode revelar registros apenas pela troca do ID da O.S.
        await serviceOrdemServico.buscarPorId(id, usuario);
        return resp.status(200).json(await serviceLancamentoHoras.listarPorOrdem(id));
    }

    /** GET /ordens-servico/:id/historico — atividades da O.S., mais recentes primeiro (somente gestor). */
    public async listarHistorico(req: Request, resp: Response): Promise<Response> {
        const id = lerId(req.params.id);
        const historico = await serviceAuditoria.listarPorOrdemServico(id, req.query);
        return resp.status(200).json(historico);
    }
}

/** Instância única usada pelas rotas. */
export const controllerOrdemServico = new ControllerOrdemServico();
