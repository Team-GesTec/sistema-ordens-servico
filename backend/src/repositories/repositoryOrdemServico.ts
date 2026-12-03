/**
 * repositories/repositoryOrdemServico.ts
 *
 * Acesso a dados de OS: ÚNICO lugar que fala com `prisma.ordens_servico`.
 * Leituras passam pelo cache; escritas vão ao banco e, confirmadas, atualizam o cache.
 * Criação e atribuição registram auditoria na mesma transação da O.S.
 *
 * ALTERAÇÕES (05/11/2026):
 *  - 2.10-BE01: a auditoria da atribuição de responsável e do SLA manual passa a ser gravada
 *    pelo repositoryAuditoria (com `tipo_evento` e `descricao`), ainda dentro da mesma transação.
 */


import { prisma } from '../prisma/client';
import type { Prisma } from '../prisma/generated/client';
import { ordemServicoCache } from '../cache/ordemServicoCache';
import { repositoryAuditoria } from './repositoryAuditoria';
import { traduzirErroPrisma } from '../errors/tratarErroPrisma';
import type {
    OrdemServico,
    DadosCriacaoOrdemServico,
    DadosAtualizacaoOrdemServico,
    DadosAlteracaoStatus,
    StatusOrdemServico,
} from '../models/modelOrdemServico';
import { AppError } from '../errors/AppError';
import type { UsuarioEscopo } from '../services/serviceEscopoOrdemServico';

/** Mensagem para quando algum registro aponta para um id inexistente. */
const REFERENCIA_INVALIDA = 'cliente_id, departamento_id, solicitante_id, projeto_id ou anterior_id não corresponde a um registro existente';

interface DadosAtribuicaoResponsavel {
    osId: number;
    responsavelId: number;
    solicitanteId: number;
    permitirTroca: boolean;
}

interface DadosSlaManual {
    osId: number;
    dataLimiteSla: Date;
    justificativa: string;
    funcionarioId: number;
}

export class RepositoryOrdemServico {
    constructor(private readonly banco: Pick<typeof prisma, '$transaction'> = prisma) {}

    /**
     * Paginação real no PostgreSQL. A consulta aplica o escopo do usuário antes
     * de contar e buscar os registros, sem carregar a coleção inteira no frontend.
     */
    async listarPaginado(
        pagina: number,
        limite: number,
        usuario: UsuarioEscopo,
        filtros: {
            incluirArquivadas?: boolean;
            somenteArquivadas?: boolean;
            incluirInativas?: boolean;
            status?: StatusOrdemServico;
            responsavelId?: number | 'sem_responsavel';
            busca?: string;
            atalho?: 'minhas' | 'sem_responsavel' | 'atrasadas' | 'alta_criticidade';
            prazoDe?: Date;
            prazoAteExclusivo?: Date;
        } = {},
    ): Promise<{
        dados: OrdemServico[];
        total: number;
        resumo: { total: number; aguardando: number; slaEmRisco: number; altaCriticidade: number };
    }> {
        const baseWhere: Prisma.ordens_servicoWhereInput = {
            ativo: filtros.incluirInativas ? false : true,
            ...(filtros.somenteArquivadas
                ? { arquivada_em: { not: null } }
                : filtros.incluirArquivadas ? {} : { arquivada_em: null }),
            ...(usuario.tipo === 'gestor'
                ? {}
                : usuario.tipo === 'analista'
                    ? { departamento_id: usuario.departamento_id }
                    : {
                        OR: [
                            { responsavel_id: usuario.id },
                            { responsavel_id: null, departamento_id: usuario.departamento_id },
                        ],
                    }),
        };

        const clausulas: Prisma.ordens_servicoWhereInput[] = [];
        if (filtros.status) clausulas.push({ status: filtros.status });
        if (filtros.responsavelId === 'sem_responsavel') clausulas.push({ responsavel_id: null });
        else if (typeof filtros.responsavelId === 'number') clausulas.push({ responsavel_id: filtros.responsavelId });

        if (filtros.busca) {
            const termo = filtros.busca.trim();
            const normalizado = termo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            const id = termo.match(/^#?(\d+)$/);
            const statusBusca: Record<string, StatusOrdemServico> = {
                'em andamento': 'em_andamento',
                aguardando: 'aguardando',
                'validacao de testes': 'validacao_testes',
                bloqueado: 'bloqueado',
                concluido: 'concluido',
            };
            const tipoBusca: 'instalacao' | 'manutencao' | undefined = normalizado === 'instalacao' || normalizado === 'manutencao'
                ? normalizado
                : undefined;
            const criticidadeBusca: Record<string, 'baixo' | 'medio' | 'alto' | 'muito_alto' | 'urgente'> = {
                baixo: 'baixo',
                medio: 'medio',
                alto: 'alto',
                'muito alto': 'muito_alto',
                urgente: 'urgente',
            };
            clausulas.push({
                OR: [
                    { titulo: { contains: termo, mode: 'insensitive' } },
                    { descricao: { contains: termo, mode: 'insensitive' } },
                    { clientes: { is: { OR: [
                        { nome: { contains: termo, mode: 'insensitive' } },
                        { razao_social: { contains: termo, mode: 'insensitive' } },
                    ] } } },
                    { departamentos: { is: { nome: { contains: termo, mode: 'insensitive' } } } },
                    { projetos: { is: { nome: { contains: termo, mode: 'insensitive' } } } },
                    { funcionarios_ordens_servico_responsavel_idTofuncionarios: { is: {
                        OR: [
                            { nome: { contains: termo, mode: 'insensitive' } },
                            { usuario: { contains: termo, mode: 'insensitive' } },
                        ],
                    } } },
                    ...(statusBusca[normalizado] ? [{ status: statusBusca[normalizado] }] : []),
                    ...(tipoBusca ? [{ tipo: tipoBusca }] : []),
                    ...(criticidadeBusca[normalizado] ? [{ criticidade: criticidadeBusca[normalizado] }] : []),
                    ...(id ? [
                        { id: Number(id[1]) },
                        { cliente_id: Number(id[1]) },
                        { departamento_id: Number(id[1]) },
                        { projeto_id: Number(id[1]) },
                        { responsavel_id: Number(id[1]) },
                    ] : []),
                ],
            });
        }

        if (filtros.prazoDe || filtros.prazoAteExclusivo) {
            clausulas.push({
                data_limite_sla: {
                    ...(filtros.prazoDe ? { gte: filtros.prazoDe } : {}),
                    ...(filtros.prazoAteExclusivo ? { lt: filtros.prazoAteExclusivo } : {}),
                },
            });
        }

        if (filtros.atalho === 'minhas') clausulas.push({ responsavel_id: usuario.id });
        if (filtros.atalho === 'sem_responsavel') clausulas.push({ responsavel_id: null });
        if (filtros.atalho === 'atrasadas') {
            clausulas.push({
                status: { not: 'concluido' },
                data_fim: null,
                data_limite_sla: { lt: new Date() },
            });
        }
        if (filtros.atalho === 'alta_criticidade') {
            clausulas.push({ criticidade: { in: ['alto', 'muito_alto', 'urgente'] } });
        }

        const where: Prisma.ordens_servicoWhereInput = {
            ...baseWhere,
            ...(clausulas.length ? { AND: clausulas } : {}),
        };
        const agora = new Date();
        const [dados, total, totalBase, aguardando, slaEmRisco, altaCriticidade] = await Promise.all([
            prisma.ordens_servico.findMany({
                where,
                skip: (pagina - 1) * limite,
                take: limite,
                orderBy: [
                    { data_limite_sla: { sort: 'asc', nulls: 'last' } },
                    { criticidade: 'desc' },
                    { id: 'asc' },
                ],
            }),
            prisma.ordens_servico.count({ where }),
            prisma.ordens_servico.count({ where: baseWhere }),
            prisma.ordens_servico.count({ where: { ...baseWhere, status: 'aguardando' } }),
            prisma.ordens_servico.count({ where: {
                ...baseWhere,
                status: { not: 'concluido' },
                data_fim: null,
                data_limite_sla: { lt: agora },
            } }),
            prisma.ordens_servico.count({ where: {
                ...baseWhere,
                criticidade: { in: ['alto', 'muito_alto', 'urgente'] },
            } }),
        ]);
        return {
            dados,
            total,
            resumo: { total: totalBase, aguardando, slaEmRisco, altaCriticidade },
        };
    }

    /** Lista todas as OS (cache → banco), mais recentes primeiro. */
    async listar(): Promise<OrdemServico[]> {
        return ordemServicoCache.obterTodos(() => prisma.ordens_servico.findMany({ orderBy: { data_criacao: 'desc' } }));
    }

    /** Arquiva as O.S. concluídas com data_fim até o limite. */
    async arquivarConcluidas(limite: Date, somenteIds?: number[]): Promise<number> {
        const { count } = await prisma.ordens_servico.updateMany({
            where: {
                status: 'concluido',
                arquivada_em: null,
                data_fim: { lte: limite },
                ...(somenteIds ? { id: { in: somenteIds } } : {}),
            },
            data: { arquivada_em: new Date() },
        });

        if (count > 0) {
            ordemServicoCache.invalidarTudo();
        }
        return count;
    }

    /** Lista ordens de serviço vinculadas a um departamento. */
    async listarPorDepartamento(
        departamentoId: number,
        incluirInativas = false,
    ): Promise<OrdemServico[]> {
        return (await this.listar()).filter(
            (ordem) =>
                ordem.departamento_id === departamentoId &&
                (incluirInativas || ordem.ativo),
        );
    }

    /** Busca uma ordem de serviço pelo id (cache → banco). Devolve `null` se não existir. */
    async buscarPorId(id: number): Promise<OrdemServico | null> {
        return ordemServicoCache.obterPorId(id, () => prisma.ordens_servico.findUnique({ where: { id } }));
    }

    /** Cria O.S. e auditoria atomicamente; publica no cache somente após o commit. */
    async criar(dados: DadosCriacaoOrdemServico): Promise<OrdemServico> {
        try {
            const criada = await this.banco.$transaction(async (tx) => {
                const ordem = await tx.ordens_servico.create({ data: dados });
                await tx.auditoria.create({
                    data: {
                        os_id: ordem.id,
                        funcionario_id: dados.solicitante_id,
                        acao: 'insercao',
                        tipo_entidade: 'ordem_servico',
                    },
                });
                return ordem;
            });
            ordemServicoCache.definir(criada);
            return criada;
        } catch (erro) {
            throw traduzirErroPrisma(erro, { referenciaInvalida: REFERENCIA_INVALIDA });
        }
    }

    /**
     * Cria uma OS dentro de uma transação (usado no cadastro de O.S. antiga — AJ-06).
     * Não mexe no cache: quem chama deve chamar `atualizarCache` depois que a transação terminar.
     */
    async criarNaTransacao(
        dados: DadosCriacaoOrdemServico,
        conexao: Prisma.TransactionClient,
    ): Promise<OrdemServico> {
        try {
            return await conexao.ordens_servico.create({ data: dados });
        } catch (erro) {
            throw traduzirErroPrisma(erro, { referenciaInvalida: REFERENCIA_INVALIDA });
        }
    }

    /** Atualiza os campos informados de uma OS e atualiza o cache. */
    async atualizar(id: number, dados: DadosAtualizacaoOrdemServico): Promise<OrdemServico> {
        try {
            const atualizada = await prisma.ordens_servico.update({ where: { id }, data: dados });
            ordemServicoCache.definir(atualizada);
            return atualizada;
        } catch (erro) {
            throw traduzirErroPrisma(erro, {
                registroNaoEncontrado: 'Ordem de Serviço não encontrada',
                referenciaInvalida: REFERENCIA_INVALIDA
            });
        }
    }

    /** Remove uma O.S. e invalida o cache após a exclusão. */
    async remover(id: number): Promise<void> {
        try {
            await prisma.ordens_servico.delete({ where: { id }, select: { id: true } });
            ordemServicoCache.remover(id);
        } catch (erro) {
            throw traduzirErroPrisma(erro, {
                registroNaoEncontrado: 'Ordem de Serviço não encontrada',
                referenciaEmUso: 'Não é possível excluir: a OS ainda tem anexos ou funcionários vinculados.',
            });
        }
    }

    /**
     * Atualiza os campos informados de uma OS dentro de uma transação.
     * Não mexe no cache: quem chama deve chamar `atualizarCache` depois que a transação terminar.
     */
    async atualizarNaTransacao(
        id: number,
        dados: DadosAtualizacaoOrdemServico,
        conexao: Prisma.TransactionClient,
    ): Promise<OrdemServico> {
        try {
            return await conexao.ordens_servico.update({ where: { id }, data: dados });
        } catch (erro) {
            throw traduzirErroPrisma(erro, {
                registroNaoEncontrado: 'Ordem de Serviço não encontrada',
                referenciaInvalida: REFERENCIA_INVALIDA,
            });
        }
    }

    /** Coloca no cache a versão já gravada de uma OS. Chamar depois que a transação terminar. */
    atualizarCache(ordem: OrdemServico): void {
        ordemServicoCache.definir(ordem);
    }


    /**
     * Atribui ou substitui o responsável e registra a auditoria na mesma transação.
     * 
     * A atualização condicional impede que duas requisições sobrescrevam uma à outra.
    */
    async atribuirResponsavel(dados: DadosAtribuicaoResponsavel): Promise<OrdemServico> {
        const {
            osId,
            responsavelId,
            solicitanteId,
            permitirTroca
        } = dados;

        const atualizada = await prisma.$transaction(async (tx) => {
            // Mesmo lock usado na inativação de funcionários e na abertura de O.S. atribuída.
            // Assim a validação não corre em paralelo com a mudança ativo=true -> false.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(734031, 3)`;
            const responsavel = await tx.funcionarios.findUnique({
                where: { id: responsavelId },
                select: { id: true, ativo: true },
            });
            if (!responsavel) {
                throw AppError.requisicaoInvalida('responsavel_id não corresponde a um funcionário existente');
            }
            if (!responsavel.ativo) {
                throw AppError.conflito('Não é possível atribuir uma O.S. a um funcionário inativo');
            }

            const ordemAtual = await tx.ordens_servico.findUnique({ where: { id: osId } });

            if (!ordemAtual) {
                throw AppError.naoEncontrado('OS não encontrada');
            }

            if (ordemAtual.status === 'concluido') {
                throw AppError.requisicaoInvalida('OS já concluída');
            }

            if (ordemAtual.responsavel_id !== null && !permitirTroca) {
                throw AppError.acessoNegado('OS já possui responsável');
            }

            const resultado = await tx.ordens_servico.updateMany({
                where: {
                    id: osId,
                    status: { not: 'concluido' },
                    responsavel_id: ordemAtual.responsavel_id
                },
                data: {
                    responsavel_id: responsavelId
                }
            });

            if (resultado.count !== 1) {
                throw AppError.conflito('Dados duplicados para atribuição de responsável');
            }

            await repositoryAuditoria.registrar(
                {
                    os_id: osId,
                    funcionario_id: solicitanteId,
                    acao: 'atualizacao',
                    tipo_evento: 'atribuicao_responsavel',
                    campo_alterado: 'responsavel_id',
                    dado_antigo: ordemAtual.responsavel_id?.toString() ?? null,
                    dado_novo: responsavelId.toString()
                },
                tx,
            );

            return tx.ordens_servico.findUniqueOrThrow({
                where: { id: osId }
            });
        });

        // A transação já foi confirmada: atualiza o cache com o estado persistido.
        ordemServicoCache.definir(atualizada);

        return atualizada;
    }

    /** Altera manualmente o SLA e registra a auditoria na mesma transação. */
    async alterarSlaManual(dados: DadosSlaManual): Promise<OrdemServico> {
        const { osId, dataLimiteSla, justificativa, funcionarioId } = dados;

        const atualizada = await prisma.$transaction(async (tx) => {
            const ordemAtual = await tx.ordens_servico.findUnique({ where: { id: osId } });
            if (!ordemAtual) {
                throw AppError.naoEncontrado('OS não encontrada');
            }

            const resultado = await tx.ordens_servico.updateMany({
                where: {
                    id: osId,
                    data_limite_sla: ordemAtual.data_limite_sla,
                    sla_manual: ordemAtual.sla_manual,
                    justificativa_sla_manual: ordemAtual.justificativa_sla_manual,
                },
                data: {
                    data_limite_sla: dataLimiteSla,
                    sla_manual: true,
                    justificativa_sla_manual: justificativa,
                },
            });

            if (resultado.count !== 1) {
                throw AppError.conflito('O SLA foi alterado por outra operação. Tente novamente.');
            }

            const auditorias = [
                {
                    campo_alterado: 'data_limite_sla',
                    dado_antigo: ordemAtual.data_limite_sla?.toISOString() ?? null,
                    dado_novo: dataLimiteSla.toISOString(),
                },
                {
                    campo_alterado: 'sla_manual',
                    dado_antigo: String(ordemAtual.sla_manual),
                    dado_novo: 'true',
                },
                {
                    campo_alterado: 'justificativa_sla_manual',
                    dado_antigo: ordemAtual.justificativa_sla_manual,
                    dado_novo: justificativa,
                },
            ];

            await repositoryAuditoria.registrarVarios(
                auditorias.map((auditoria) => ({
                    os_id: osId,
                    funcionario_id: funcionarioId,
                    acao: 'atualizacao',
                    tipo_evento: 'alteracao_sla',
                    ...auditoria,
                    justificativa,
                })),
                tx,
            );

            return tx.ordens_servico.findUniqueOrThrow({ where: { id: osId } });
        });

        // O estado em cache só muda depois do commit da atualização e da auditoria.
        ordemServicoCache.definir(atualizada);
        return atualizada;
    }

    /** Grava o novo status e o parecer técnico de uma O.S. que já existe. */
    async atualizarStatus(
        id: number,
        dados: DadosAlteracaoStatus,
        conexao: Prisma.TransactionClient = prisma,
    ): Promise<OrdemServico> {
        const atualizada = await conexao.ordens_servico.update({
            where: { id },
            data: dados,
        });

        return atualizada;
    }
}

/** Instância única usada pelos services. */
export const repositoryOrdemServico = new RepositoryOrdemServico();
