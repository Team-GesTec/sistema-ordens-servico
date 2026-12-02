import type { Request, Response } from 'express';
import { lerId } from '../utils/validacao';
import { serviceRelatorio } from '../services/serviceRelatorio';
import { usuarioAutenticado } from '../middlewares/authMiddleware';

export class ControllerRelatorio {
    async ordemServico(req: Request, res: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const relatorio = await serviceRelatorio.gerarOrdemServico(lerId(req.params.id), usuario);
        return res.status(200).type('application/pdf').set('Content-Disposition', `attachment; filename="${relatorio.nome}"`).send(relatorio.pdf);
    }

    async cliente(req: Request, res: Response): Promise<Response> {
        const usuario = usuarioAutenticado(req);
        const relatorio = await serviceRelatorio.gerarCliente(lerId(req.params.id), usuario);
        return res.status(200).type('application/pdf').set('Content-Disposition', `attachment; filename="${relatorio.nome}"`).send(relatorio.pdf);
    }

}

export const controllerRelatorio = new ControllerRelatorio();
