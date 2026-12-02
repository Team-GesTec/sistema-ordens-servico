/**
 * Hook da tela de O.S.: carrega ordens, clientes, departamentos e projetos, controla filtros, modais
 * e permissões por perfil, e integra com a API para cadastrar, editar, alterar status e ativar/inativar.
 *
 * AJ-06: o cadastro de O.S. antiga (com data de abertura) é aceito só para o gestor; após o sucesso,
 * abre o detalhe da O.S. com os dados reais devolvidos pela API (abertura e SLA calculados no backend).
 */

import { useEffect, useMemo, useState } from "react";
import { authService, getStoredUser } from "../services/auth";
import { ApiError } from "../services/api";
import { clienteService } from "../services/cliente";
import { departamentoService } from "../services/departamento";
import { projetoService } from "../services/projeto";
import { ordemServicoService } from "../services/ordemServico";
import { funcionarioService } from "../services/funcionario";
import type {
    Cliente,
    Departamento,
    OrdemServico,
    OrdemServicoInput,
    Funcionario,
    Projeto,
    StatusOrdemServico,
    RegistroHorasInput,
} from "../types/api";

import { validarDataTrabalho, validarDuracao } from "../utils/horasUtils";

import {
    correspondeBuscaOrdem,
    FILTRO_ARQUIVADOS,
    type FiltroResponsavelOrdem,
    type FiltroStatusOrdem,
} from "../utils/ordemServicoUtils";

function mensagemErro(error: unknown, fallback: string): string {
    return error instanceof ApiError ? error.message : fallback;
}

interface OpcoesUseOrdens {
    /** Evita buscar a coleção inteira quando a página usa a listagem server-side. */
    carregarListaInicial?: boolean;
}

export function useOrdens({ carregarListaInicial = true }: OpcoesUseOrdens = {}) {
    const [ordens, setOrdens] = useState<OrdemServico[]>([]);
    const [versaoLista, setVersaoLista] = useState(0);
    const [alterandoStatusId, setAlterandoStatusId] = useState<number | null>(null);
    const [alterandoPrazo, setAlterandoPrazo] = useState(false);
    const [ordensInativas, setOrdensInativas] = useState<OrdemServico[]>([]);
    const [carregandoInativas, setCarregandoInativas] = useState(false);
    const [mostrarInativas, setMostrarInativas] = useState(false);
    const [ordensArquivadas, setOrdensArquivadas] = useState<OrdemServico[]>([]);
    const [carregandoArquivadas, setCarregandoArquivadas] = useState(false);
    const [falhaArquivadas, setFalhaArquivadas] = useState(false);

    const [confirmacaoAtivo, setConfirmacaoAtivo] = useState<{
        ordem: OrdemServico;
        acao: "inativar" | "reativar";
    } | null>(null);

    const [inativandoId, setInativandoId] = useState<number | null>(null);
    const [clientes, setClientes] = useState<Cliente[]>([]);
    const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
    const [projetos, setProjetos] = useState<Projeto[]>([]);
    const [funcionariosAtivos, setFuncionariosAtivos] = useState<Funcionario[]>([]);
    const [funcionariosConhecidos, setFuncionariosConhecidos] = useState<Funcionario[]>([]);
    const [atribuindoResponsavel, setAtribuindoResponsavel] = useState(false);

    const [carregando, setCarregando] = useState(true);
    const [salvando, setSalvando] = useState(false);
    const [carregandoDetalhes, setCarregandoDetalhes] = useState(false);

    const [busca, setBusca] = useState("");
    const [filtroStatus, setFiltroStatusBase] =
        useState<FiltroStatusOrdem>("todos");
    const [filtroResponsavelId, setFiltroResponsavelId] =
        useState<FiltroResponsavelOrdem>("todos");

    const [formularioAberto, setFormularioAberto] = useState(false);

    const [detalhesAbertos, setDetalhesAbertos] = useState(false);
    const [ordemSelecionada, setOrdemSelecionada] =
        useState<OrdemServico | null>(null);
    const [statusSolicitadoDetalhes, setStatusSolicitadoDetalhes] =
        useState<StatusOrdemServico | null>(null);

    const [perfilGestor, setPerfilGestor] = useState(
        () => getStoredUser()?.tipo === "gestor",
    );
    const [perfilTecnico, setPerfilTecnico] = useState(
        () => getStoredUser()?.tipo === "tecnico",
    );



    const [usuarioAtualId, setUsuarioAtualId] = useState<number | null>(
        () => getStoredUser()?.id ?? null,
    );

    const [podeCriar, setPodeCriar] = useState(() => {
        const tipo = getStoredUser()?.tipo;
        return tipo === "gestor" || tipo === "tecnico";
    });

    const [mensagem, setMensagem] = useState<string | null>(null);
    const [erro, setErro] = useState<string | null>(null);

    const podeGerenciar = perfilGestor;
    const podeOperarDepartamento = podeGerenciar;
    const funcionarioAtualAtivo = funcionariosAtivos.find(
        (funcionario) => funcionario.id === usuarioAtualId && funcionario.ativo,
    );
    const podeTecnicoAssumirOrdemSelecionada = Boolean(
        perfilTecnico &&
        ordemSelecionada?.ativo &&
        ordemSelecionada.status !== "concluido" &&
        ordemSelecionada.responsavel_id === null &&
        funcionarioAtualAtivo &&
        funcionarioAtualAtivo.departamento_id === ordemSelecionada.departamento_id,
    );
    const podeAtribuirResponsavel = podeGerenciar || podeTecnicoAssumirOrdemSelecionada;

    useEffect(() => {
        let ativo = true;

        async function carregarDados() {
            try {
                let gestor = false;
                let tecnico = false;
                let podeCriarOS = false;

                if (authService.hasSession()) {
                    try {
                        const usuario = await authService.me();



                        setUsuarioAtualId(usuario.id);

                        gestor = usuario.tipo === "gestor";
                        tecnico = usuario.tipo === "tecnico";
                        podeCriarOS =
                            usuario.tipo === "gestor" ||
                            usuario.tipo === "tecnico";
                    } catch {
                        setUsuarioAtualId(null);
                        gestor = false;
                        tecnico = false;
                        podeCriarOS = false;
                    }
                }

                if (!ativo) return;

                setPerfilGestor(gestor);
                setPerfilTecnico(tecnico);
                setPodeCriar(podeCriarOS);

                const [ordensApi, clientesApi, departamentosApi, projetosApi] = await Promise.all([
                    carregarListaInicial ? ordemServicoService.listar() : Promise.resolve([] as OrdemServico[]),
                    clienteService.listar(),
                    departamentoService.listar(),
                    projetoService.listar(),
                ]);

                // Dados auxiliares para mostrar vínculos históricos e permitir reatribuição. Falhas
                // nesses endpoints não devem impedir a listagem principal das O.S.
                let projetosConhecidos = projetosApi;
                if (gestor) {
                    try {
                        const projetosInativosApi = await projetoService.listarInativos();
                        projetosConhecidos = [...projetosApi, ...projetosInativosApi];
                    } catch (error) {
                        if (ativo) setErro(mensagemErro(
                            error,
                            "Não foi possível carregar os projetos inativos associados a ordens existentes.",
                        ));
                    }
                }

                let funcionariosAtivosApi: Funcionario[] = [];
                let funcionariosHistoricos: Funcionario[] = [];
                try {
                    funcionariosAtivosApi = await funcionarioService.listar();
                    funcionariosHistoricos = funcionariosAtivosApi;
                    if (gestor) {
                        try {
                            const funcionariosInativosApi = await funcionarioService.listarInativos();
                            funcionariosHistoricos = [...funcionariosAtivosApi, ...funcionariosInativosApi];
                        } catch (error) {
                            if (ativo) setErro(mensagemErro(
                                error,
                                "Não foi possível carregar os responsáveis inativos para consulta histórica.",
                            ));
                        }
                    }
                } catch (error) {
                    if (ativo) setErro(mensagemErro(
                        error,
                        "Não foi possível carregar os funcionários disponíveis para reatribuição.",
                    ));
                }

                if (!ativo) return;

                setOrdens(ordensApi);
                setClientes(clientesApi);
                setDepartamentos(departamentosApi);
                setProjetos(projetosConhecidos);
                setFuncionariosAtivos(funcionariosAtivosApi);
                setFuncionariosConhecidos(funcionariosHistoricos);
            } catch (error) {
                if (ativo) {
                    setErro(
                        mensagemErro(
                            error,
                            "Não foi possível carregar os dados das ordens de serviço.",
                        ),
                    );
                }
            } finally {
                if (ativo) {
                    setCarregando(false);
                }
            }
        }

        void carregarDados();

        return () => {
            ativo = false;
        };
    }, []);


    const ordensFiltradas = useMemo(() => {
        const fonte = filtroStatus === FILTRO_ARQUIVADOS
            ? ordensArquivadas
            : mostrarInativas ? ordensInativas : ordens;

        return fonte.filter((ordem) => {
            // "Arquivados" troca a fonte da lista; as O.S. arquivadas já estão concluídas.
            const correspondeStatus =
                filtroStatus === "todos" ||
                filtroStatus === FILTRO_ARQUIVADOS ||
                ordem.status === filtroStatus;
            const correspondeResponsavel =
                filtroResponsavelId === "todos" ||
                (filtroResponsavelId === "sem_responsavel"
                    ? ordem.responsavel_id === null
                    : ordem.responsavel_id === filtroResponsavelId);
            const responsavel = funcionariosConhecidos.find(
                (funcionario) => funcionario.id === ordem.responsavel_id,
            );
            const textoResponsavel = responsavel
                ? `${responsavel.nome} ${responsavel.usuario}`
                : "";

            return (
                correspondeStatus &&
                correspondeResponsavel &&
                correspondeBuscaOrdem(ordem, busca, textoResponsavel)
            );
        });
    }, [
        ordens,
        ordensInativas,
        ordensArquivadas,
        mostrarInativas,
        busca,
        filtroStatus,
        filtroResponsavelId,
        funcionariosConhecidos,
    ]);

    /** US#2.11 — arquivadas com busca e responsável aplicados (usado pela última coluna do Kanban). */
    const arquivadasFiltradas = useMemo(() => {
        return ordensArquivadas.filter((ordem) => {
            const correspondeResponsavel =
                filtroResponsavelId === "todos" ||
                (filtroResponsavelId === "sem_responsavel"
                    ? ordem.responsavel_id === null
                    : ordem.responsavel_id === filtroResponsavelId);
            const responsavel = funcionariosConhecidos.find(
                (funcionario) => funcionario.id === ordem.responsavel_id,
            );
            const textoResponsavel = responsavel
                ? `${responsavel.nome} ${responsavel.usuario}`
                : "";

            return (
                correspondeResponsavel &&
                correspondeBuscaOrdem(ordem, busca, textoResponsavel)
            );
        });
    }, [ordensArquivadas, busca, filtroResponsavelId, funcionariosConhecidos]);

    function limparErro() {
        setErro(null);
    }

    function abrirCadastro() {
        if (!podeCriar) {
            setErro("Seu perfil não tem permissão para cadastrar ordens de serviço.");
            return;
        }
        setErro(null);
        setMensagem(null);
        setFormularioAberto(true);
    }

    function fecharFormulario() {
        if (salvando) return;

        setFormularioAberto(false);
        setErro(null);
    }

    async function carregarOrdens(forcarColecaoCompleta = false): Promise<void> {
        if (!carregarListaInicial && !forcarColecaoCompleta) {
            setVersaoLista((versao) => versao + 1);
            return;
        }
        if (forcarColecaoCompleta) setCarregando(true);
        try {
            const resultado = await ordemServicoService.listar();
            setOrdens(resultado);
        } finally {
            if (forcarColecaoCompleta) setCarregando(false);
        }
    }

    /** Atualiza o estado com a página devolvida pela API sem disparar outro fetch. */
    function definirOrdensPaginadas(resultado: OrdemServico[], fonte: "ativas" | "inativas" | "arquivadas" = "ativas"): void {
        if (fonte === "arquivadas") setOrdensArquivadas(resultado);
        else if (fonte === "inativas") setOrdensInativas(resultado);
        else setOrdens(resultado);
    }

    async function carregarOrdensInativas(forcarColecaoCompleta = false): Promise<void> {
        if (!podeGerenciar) {
            setErro("Apenas gestores podem consultar ordens inativas.");
            return;
        }

        if (!carregarListaInicial && !forcarColecaoCompleta) {
            // A página server-side consulta as inativas por página e valida o perfil no backend.
            setCarregandoInativas(false);
            return;
        }
        setCarregandoInativas(true);
        setErro(null);

        try {
            const resultado = await ordemServicoService.listarInativas();
            setOrdensInativas(resultado);
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível carregar as ordens inativas.",
                ),
            );
        } finally {
            setCarregandoInativas(false);
        }
    }

    /** US#2.11 — carrega o histórico de O.S. arquivadas (gestor e técnico; o escopo vem do backend). */
    async function carregarOrdensArquivadas(forcarColecaoCompleta = false): Promise<void> {
        if (!carregarListaInicial && !forcarColecaoCompleta) {
            setCarregandoArquivadas(false);
            return;
        }
        setCarregandoArquivadas(true);
        setFalhaArquivadas(false);
        setErro(null);

        try {
            const resultado = await ordemServicoService.listarArquivadas();
            setOrdensArquivadas(resultado);
        } catch (error) {
            setOrdensArquivadas([]);
            setFalhaArquivadas(true);
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível carregar as ordens arquivadas.",
                ),
            );
        } finally {
            setCarregandoArquivadas(false);
        }
    }

    /** Altera o filtro de status; ao escolher "Arquivados", busca o histórico e sai da consulta de inativas. */
    function setFiltroStatus(valor: FiltroStatusOrdem): void {
        setFiltroStatusBase(valor);

        if (valor === FILTRO_ARQUIVADOS) {
            setMostrarInativas(false);
            void carregarOrdensArquivadas();
        }
    }

    function solicitarAlteracaoAtivo(
        ordem: OrdemServico,
        acao: "inativar" | "reativar",
    ): void {
        if (!podeGerenciar) {
            setErro("Apenas gestores podem alterar a situação das ordens.");
            return;
        }

        if (acao === "inativar" && !ordem.ativo) {
            setErro("Esta ordem já está inativa; a inativação é permanente.");
            return;
        }

        if (acao === "reativar" && ordem.ativo) {
            setErro("Esta ordem já está ativa.");
            return;
        }

        setErro(null);
        setMensagem(null);
        setConfirmacaoAtivo({ ordem, acao });
    }

    function fecharConfirmacaoAtivo(): void {
        if (inativandoId !== null) return;

        setConfirmacaoAtivo(null);
        setErro(null);
    }

    async function confirmarAlteracaoAtivo(): Promise<void> {
        if (!podeGerenciar || !confirmacaoAtivo || inativandoId !== null) {
            return;
        }

        const { ordem, acao } = confirmacaoAtivo;

        setInativandoId(ordem.id);
        setErro(null);
        setMensagem(null);

        try {
            await ordemServicoService.alterarAtivo(ordem.id, acao === "reativar");

            setMensagem(
                acao === "inativar"
                    ? `OS #${ordem.id} inativada com sucesso.`
                    : `OS #${ordem.id} reativada com sucesso.`,
            );

            setConfirmacaoAtivo(null);

            await carregarOrdens();
            await carregarOrdensInativas();
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível alterar a situação da ordem de serviço.",
                ),
            );
        } finally {
            setInativandoId(null);
        }
    }

    async function abrirDetalhes(
        ordem: OrdemServico,
        statusSugerido: StatusOrdemServico | null = null,
    ): Promise<void> {
        setStatusSolicitadoDetalhes(statusSugerido);
        setOrdemSelecionada(ordem);
        setDetalhesAbertos(true);
        setCarregandoDetalhes(true);
        setErro(null);

        try {
            const detalhe = await ordemServicoService.buscarPorId(ordem.id);
            setOrdemSelecionada(detalhe);
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível carregar os detalhes da ordem de serviço.",
                ),
            );
        } finally {
            setCarregandoDetalhes(false);
        }
    }

    async function abrirDetalhesPorId(id: number): Promise<void> {
        setStatusSolicitadoDetalhes(null);
        setOrdemSelecionada(null);
        setDetalhesAbertos(true);
        setCarregandoDetalhes(true);
        setErro(null);

        try {
            const detalhe = await ordemServicoService.buscarPorId(id);
            setOrdemSelecionada(detalhe);

            // Se a navegação veio do histórico de um projeto para uma O.S. inativa,
            // mantenha a lista de O.S. inativas selecionada e atualize-a em segundo plano.
            if (!detalhe.ativo && podeGerenciar) {
                setMostrarInativas(true);
                void carregarOrdensInativas();
            }
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    `Não foi possível carregar os detalhes da ordem de serviço #${id}.`,
                ),
            );
        } finally {
            setCarregandoDetalhes(false);
        }
    }

    function fecharDetalhes() {
        setDetalhesAbertos(false);
        setStatusSolicitadoDetalhes(null);
        setOrdemSelecionada(null);
        setErro(null);
    }

    /** Atualiza campos exclusivos dos detalhes depois de uma mutação confirmada. */
    async function recarregarDetalheAposMutacao(
        ordemAtualizada: OrdemServico,
        fallbackDetalhe: OrdemServico,
    ): Promise<void> {
        try {
            const detalhe = await ordemServicoService.buscarPorId(ordemAtualizada.id);
            setOrdemSelecionada(detalhe);
        } catch (error) {
            // A mutação já foi confirmada pela API; uma falha no refresh não a desfaz.
            setOrdemSelecionada(fallbackDetalhe);
            setMensagem(null);
            setErro(
                `A alteração foi salva, mas não foi possível atualizar os detalhes. ${mensagemErro(
                    error,
                    "Tente reabrir os detalhes para consultar os dados mais recentes.",
                )}`,
            );
        }
    }

    async function atribuirResponsavelOrdem(
        funcionarioId: number,
    ): Promise<boolean> {
        if (!ordemSelecionada || atribuindoResponsavel) return false;
        if (!ordemSelecionada.ativo) {
            setErro("Não é possível alterar o responsável de uma O.S. inativa.");
            return false;
        }

        const funcionarioDestino = funcionariosAtivos.find(
            (funcionario) => funcionario.id === funcionarioId && funcionario.ativo,
        );

        if (!funcionarioDestino) {
            setErro("Selecione um funcionário ativo para atribuir a ordem.");
            return false;
        }

        const podeTecnicoAssumir = Boolean(
            perfilTecnico &&
            ordemSelecionada.ativo &&
            ordemSelecionada.status !== "concluido" &&
            ordemSelecionada.responsavel_id === null &&
            funcionarioId === usuarioAtualId &&
            funcionarioDestino.id === usuarioAtualId &&
            funcionarioDestino.departamento_id === ordemSelecionada.departamento_id,
        );

        if (!podeGerenciar && !podeTecnicoAssumir) {
            setErro("Somente Gestor/Admin ou Técnico elegível pode atribuir a O.S.");
            return false;
        }

        const detalheAnterior = ordemSelecionada;
        setAtribuindoResponsavel(true);
        setErro(null);
        setMensagem(null);

        try {
            const atualizada = await ordemServicoService.atribuirResponsavel(
                detalheAnterior.id,
                funcionarioId,
            );

            const fallbackDetalhe = { ...detalheAnterior, ...atualizada };

            setOrdemSelecionada(fallbackDetalhe);
            setOrdens((anteriores) =>
                anteriores.map((ordem) =>
                    ordem.id === atualizada.id ? atualizada : ordem,
                ),
            );
            setVersaoLista((versao) => versao + 1);

            setMensagem(`Responsável da OS #${atualizada.id} atualizado com sucesso.`);

            await recarregarDetalheAposMutacao(atualizada, fallbackDetalhe);

            return true;
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível reatribuir o responsável da ordem de serviço.",
                ),
            );
            return false;
        } finally {
            setAtribuindoResponsavel(false);
        }
    }

    async function executarAlteracaoStatus(
        ordem: OrdemServico,
        novoStatus: StatusOrdemServico,
        parecerTecnico?: string,
        horas?: RegistroHorasInput,
    ): Promise<boolean> {
        const ehResponsavel = ordem.responsavel_id === usuarioAtualId;

        if (!podeGerenciar && (!perfilTecnico || !ehResponsavel)) {
            setErro("Apenas Gestor/Admin ou o Técnico responsável pode alterar o status.");
            return false;
        }
        if (!ordem.ativo) {
            setErro("Não é possível alterar o status de uma O.S. inativa.");
            return false;
        }
        if (ordem.status === "bloqueado" || ordem.status === "concluido") {
            setErro("Esta O.S. não permite alteração de status por esta operação.");
            return false;
        }
        if (novoStatus === "bloqueado") {
            setErro("O bloqueio deve utilizar a operação específica de bloqueio.");
            return false;
        }
        // A API aceita conclusão pelo gestor ou pelo técnico responsável.
        const parecerFinal = parecerTecnico?.trim();
        if (novoStatus === "concluido" && !parecerFinal) {
            setErro("Informe o parecer técnico para concluir a O.S.");
            return false;
        }
        if (ordem.status === novoStatus) return false;

        // As horas são opcionais na troca de status; quando informadas, precisam ser válidas.
        if (horas) {
            const erroHoras = validarDuracao(horas.duracao) ?? validarDataTrabalho(horas.data_trabalho);
            if (erroHoras) {
                setErro(erroHoras);
                return false;
            }
        }

        setAlterandoStatusId(ordem.id);
        setErro(null);
        setMensagem(null);
        try {
            const atualizada = await ordemServicoService.alterarStatus(
                ordem.id,
                novoStatus,
                novoStatus === "concluido" ? parecerFinal : undefined,
                horas,
            );
            const fallbackDetalhe = { ...ordem, ...atualizada };
            setOrdens((atuais) => atuais.map((item) => item.id === atualizada.id ? atualizada : item));
            setVersaoLista((versao) => versao + 1);
            setOrdensInativas((atuais) => atuais.map((item) => item.id === atualizada.id ? atualizada : item));
            if (detalhesAbertos && ordemSelecionada?.id === ordem.id) {
                setOrdemSelecionada(fallbackDetalhe);
            }
            setMensagem(`Status da O.S. #${atualizada.id} alterado com sucesso.`);
            if (detalhesAbertos && ordemSelecionada?.id === ordem.id) {
                await recarregarDetalheAposMutacao(atualizada, fallbackDetalhe);
            }
            return true;
        } catch (error) {
            setErro(mensagemErro(error, "Não foi possível alterar o status da ordem de serviço."));
            return false;
        } finally {
            setAlterandoStatusId(null);
        }
    }

    async function alterarStatusOrdem(
        novoStatus: StatusOrdemServico,
        parecerTecnico?: string,
        horas?: RegistroHorasInput,
    ): Promise<boolean> {
        if (!ordemSelecionada) return false;
        return executarAlteracaoStatus(ordemSelecionada, novoStatus, parecerTecnico, horas);
    }

    function podeMoverOrdemParaStatus(ordem: OrdemServico, destino: StatusOrdemServico): boolean {
        if (
            !ordem.ativo ||
            !usuarioAtualId ||
            (!podeGerenciar && (!perfilTecnico || ordem.responsavel_id !== usuarioAtualId)) ||
            ordem.status === "bloqueado" ||
            ordem.status === "concluido" ||
            (destino === "concluido" && !podeGerenciar && ordem.responsavel_id !== usuarioAtualId) ||
            destino === ordem.status
        ) return false;
        if (destino === "bloqueado") return podeGerenciar;
        return ["em_andamento", "aguardando", "validacao_testes", "concluido"].includes(destino);
    }

    async function moverOrdemKanban(ordem: OrdemServico, destino: StatusOrdemServico): Promise<void> {
        if (!podeMoverOrdemParaStatus(ordem, destino)) {
            setErro("Você não tem permissão para mover esta O.S. para o status selecionado.");
            return;
        }
        setErro(null);
        setMensagem(null);
        if (destino === "concluido") {
            // A conclusão continua exigindo o parecer persistido pela rota autorizada.
            await abrirDetalhes(ordem, "concluido");
            return;
        }
        if (destino === "bloqueado") {
            if (podeOperarDepartamento) {
                setAlterandoStatusId(ordem.id);
                try {
                    const atualizada = await ordemServicoService.bloquear(ordem.id);
                    const fallbackDetalhe = { ...ordem, ...atualizada };
                    setOrdens((atuais) => atuais.map((item) => item.id === atualizada.id ? atualizada : item));
                    setVersaoLista((versao) => versao + 1);
                    setOrdensInativas((atuais) => atuais.map((item) => item.id === atualizada.id ? atualizada : item));
                    setMensagem(`O.S. #${atualizada.id} bloqueada com sucesso.`);
                    if (detalhesAbertos && ordemSelecionada?.id === ordem.id) {
                        setOrdemSelecionada(fallbackDetalhe);
                        await recarregarDetalheAposMutacao(atualizada, fallbackDetalhe);
                    }
                } catch (error) {
                    setErro(mensagemErro(error, "Não foi possível bloquear a O.S.; a coluna foi preservada."));
                } finally {
                    setAlterandoStatusId(null);
                }
                return;
            }
        }
        await executarAlteracaoStatus(ordem, destino);
    }
    async function alterarPrazoOrdem(
        novoPrazo: string,
        justificativa: string,
    ): Promise<boolean> {
        const ordem = ordemSelecionada;

        if (!ordem || alterandoPrazo) return false;

        if (!podeGerenciar) {
            setErro("Apenas gestores podem alterar o prazo final.");
            return false;
        }

        if (!ordem.ativo) {
            setErro("Não é possível alterar o prazo de uma OS inativa.");
            return false;
        }

        if (ordem.status === "bloqueado" || ordem.status === "concluido") {
            setErro("Esta OS não permite alteração de prazo no estado atual.");
            return false;
        }

        if (!novoPrazo) return false;

        if (!justificativa.trim()) {
            setErro("Informe o motivo da alteração do prazo.");
            return false;
        }

        setAlterandoPrazo(true);
        setErro(null);
        setMensagem(null);

        try {
            const dataLimiteSla = new Date(`${novoPrazo}T23:59:59`).toISOString();

            const atualizada = await ordemServicoService.alterarPrazo(
                ordem.id,
                dataLimiteSla,
                justificativa.trim(),
            );

            setOrdemSelecionada(atualizada);
            setOrdens((atuais) =>
                atuais.map((item) =>
                    item.id === atualizada.id ? atualizada : item,
                ),
            );
            setVersaoLista((versao) => versao + 1);

            setMensagem(`Prazo da OS #${atualizada.id} alterado com sucesso.`);
            return true;
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível alterar o prazo da ordem de serviço.",
                ),
            );
            return false;
        } finally {
            setAlterandoPrazo(false);
        }
    }

    async function salvarEdicaoDireta(
        id: number,
        dados: Partial<OrdemServicoInput> & { justificativa: string },
    ): Promise<boolean> {
        if (!podeGerenciar) {
            setErro("Apenas Gestor/Admin pode editar ordens de serviço.");
            return false;
        }

        const ordemAtual = ordemSelecionada;

        if (!ordemAtual || ordemAtual.id !== id) {
            setErro("A ordem de serviço selecionada não foi encontrada.");
            return false;
        }

        if (!ordemAtual.ativo) {
            setErro("Não é possível editar uma O.S. inativa.");
            return false;
        }

        if (ordemAtual.status === "concluido" || ordemAtual.status === "bloqueado") {
            setErro("Esta ordem de serviço não pode ser editada no estado atual.");
            return false;
        }

        if (!dados.justificativa.trim()) {
            setErro("Descreva o motivo da atualização.");
            return false;
        }

        setSalvando(true);
        setErro(null);
        setMensagem(null);

        try {
            const ordemSalva = await ordemServicoService.atualizar(id, dados);

            setOrdens((anteriores) =>
                anteriores.map((item) => item.id === id ? ordemSalva : item),
            );
            setVersaoLista((versao) => versao + 1);

            setOrdensInativas((anteriores) =>
                anteriores.map((item) => item.id === id ? ordemSalva : item),
            );

            setOrdemSelecionada((atual) =>
                atual?.id === id ? { ...atual, ...ordemSalva } : atual,
            );

            setMensagem(`Ordem de serviço #${id} atualizada com sucesso.`);

            await recarregarDetalheAposMutacao(
                ordemSalva,
                { ...ordemAtual, ...ordemSalva },
            );

            return true;
        } catch (error) {
            setErro(
                mensagemErro(error, "Não foi possível atualizar a ordem de serviço."),
            );
            return false;
        } finally {
            setSalvando(false);
        }
    }


    async function salvarOrdem(dados: OrdemServicoInput): Promise<void> {
        if (!podeCriar) {
            setErro("Seu perfil não tem permissão para cadastrar ordens de serviço.");
            return;
        }

        if (
            !dados.titulo.trim() ||
            !dados.descricao.trim() ||
            !dados.tipo ||
            !dados.cliente_id ||
            !dados.departamento_id
        ) {
            setErro("Preencha título, descrição, tipo, cliente e departamento.");
            return;
        }

        // AJ-06: cadastro de O.S. antiga, com data e status históricos.
        const cadastroAntiga =
            dados.data_criacao !== undefined &&
            dados.status !== undefined;

        if (cadastroAntiga && !podeGerenciar) {
            setErro("Apenas gestores podem cadastrar ordens de serviço antigas.");
            return;
        }

        if (
            cadastroAntiga &&
            dados.status === "concluido" &&
            !dados.parecer_tecnico?.trim()
        ) {
            setErro("O parecer técnico é obrigatório para cadastrar uma O.S. concluída.");
            return;
        }

        setSalvando(true);
        setErro(null);
        setMensagem(null);

        const payload: OrdemServicoInput = {
            ...dados,
            titulo: dados.titulo.trim(),
            descricao: dados.descricao.trim(),
        };

        let ordemSalva: OrdemServico;

        try {
            ordemSalva = await ordemServicoService.criar(payload);
        } catch (error) {
            setErro(
                mensagemErro(
                    error,
                    "Não foi possível cadastrar a ordem de serviço.",
                ),
            );
            setSalvando(false);
            return;
        }

        setOrdens((anteriores) => [
            ordemSalva,
            ...anteriores.filter((item) => item.id !== ordemSalva.id),
        ]);

        setMensagem(
            cadastroAntiga
                ? `Ordem de serviço antiga #${ordemSalva.id} cadastrada com sucesso.`
                : `Ordem de serviço #${ordemSalva.id} cadastrada com sucesso.`,
        );

        setBusca("");
        setFiltroStatus("todos");

        try {
            await carregarOrdens();
        } catch {
            setErro(
                `A O.S. #${ordemSalva.id} foi salva, mas não foi possível atualizar a listagem. Recarregue a tela para sincronizar os dados.`,
            );
        }

        setFormularioAberto(false);
        setSalvando(false);

        // AJ-06: abre detalhes com os dados reais da API.
        if (cadastroAntiga) {
            void abrirDetalhes(ordemSalva);
        }
    }


    return {
        ordens,
        versaoLista,
        definirOrdensPaginadas,
        carregarOrdensCompleta: () => carregarOrdens(true),
        carregarOrdensInativasCompleta: () => carregarOrdensInativas(true),
        carregarOrdensArquivadasCompleta: () => carregarOrdensArquivadas(true),
        ordensFiltradas,
        arquivadasFiltradas,
        clientes,
        departamentos,
        projetos,
        funcionariosAtivos,
        funcionariosConhecidos,
        atribuindoResponsavel,
        atribuirResponsavelOrdem,
        podeAtribuirResponsavel,

        carregando,
        carregandoDetalhes,
        salvando,

        busca,
        setBusca,
        filtroStatus,
        setFiltroStatus,
        filtroResponsavelId,
        setFiltroResponsavelId,

        podeGerenciar,
        podeOperarDepartamento,
        usuarioAtualId,
        podeCriar,
        mensagem,
        erro,
        limparErro,

        formularioAberto,
        abrirCadastro,
        fecharFormulario,
        salvarOrdem,
        salvarEdicaoDireta,

        detalhesAbertos,
        statusSolicitadoDetalhes,
        alterarStatusOrdem,
        alterarPrazoOrdem,
        alterandoPrazo,
        moverOrdemKanban,
        podeMoverOrdemParaStatus,
        alterandoStatusId,
        podeAlterarStatus: Boolean(
            ordemSelecionada &&
            ordemSelecionada.ativo &&
            usuarioAtualId !== null &&
            (podeGerenciar || (perfilTecnico && ordemSelecionada.responsavel_id === usuarioAtualId)) &&
            ordemSelecionada.status !== "bloqueado" &&
            ordemSelecionada.status !== "concluido",
        ),
        podeConcluir: Boolean(
            ordemSelecionada &&
            ordemSelecionada.ativo &&
            usuarioAtualId !== null &&
            (podeGerenciar || (perfilTecnico && ordemSelecionada.responsavel_id === usuarioAtualId)) &&
            ordemSelecionada.status !== "bloqueado" &&
            ordemSelecionada.status !== "concluido",
        ),
        ordemSelecionada,
        podeRegistrarHoras: Boolean(
            ordemSelecionada &&
            ordemSelecionada.ativo &&
            usuarioAtualId !== null &&
            ordemSelecionada.responsavel_id === usuarioAtualId,
        ),
        abrirDetalhes,
        abrirDetalhesPorId,
        fecharDetalhes,

        ordensInativas,
        carregandoInativas,
        mostrarInativas,
        setMostrarInativas,

        ordensArquivadas,
        carregandoArquivadas,
        falhaArquivadas,
        carregarOrdensArquivadas,

        carregarOrdensInativas,
        confirmacaoAtivo,
        inativandoId,
        solicitarAlteracaoAtivo,
        fecharConfirmacaoAtivo,
        confirmarAlteracaoAtivo,
    };
}