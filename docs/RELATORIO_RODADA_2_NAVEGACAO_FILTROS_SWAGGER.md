# SGOS — Relatório da rodada 2: navegação, filtros e Swagger

**Base:** `SGOS_entrega_revisada.zip`  
**Data:** 02/12/2026  
**Escopo:** decisões confirmadas pelo usuário nesta conversa.  
**Status:** alterações aplicadas no código; validação estática parcial. Não declarar pronto para produção.

## 1. Requisitos confirmados

- URLs editáveis: não bloquear edição manual. Rota inexistente deve exibir 404.
- Rota existente sem autorização: redirecionar ao Dashboard e apresentar aviso estilizado.
- Menu hambúrguer em celular/tablet: drawer pela esquerda com 80% da largura.
- Filtros de cada módulo: concentrar os filtros específicos no botão/modal comum; manter pesquisa e atalhos rápidos fora; aplicar alterações automaticamente.
- Visualizações salvas: acesso por ícone de olho, menu suspenso, separado dos filtros; cada módulo deve apresentar apenas critérios aplicáveis a ele.
- Swagger: sidebar fixa à esquerda com cerca de 30% da largura e 100% da altura, usando a identidade cromática do SGOS.

## 2. Alterações aplicadas

### Navegação e autorização
- Criado `frontend/src/pages/NotFound.tsx` para endereços de frontend inexistentes.
- Registrada rota curinga `*` no React Router.
- Criado `frontend/src/components/RequireRole.tsx` para restringir a página de Auditoria ao perfil gestor; perfis não autorizados são enviados ao Dashboard e recebem toast de aviso pelo sistema de feedback existente.
- Não foi implementado bloqueio da barra de endereço. A autorização de dados continua sendo responsabilidade do backend.

### Menu mobile/tablet
- O botão hambúrguer passa a ser exibido também entre 768 e 1023 px.
- Drawer recebe largura de 80vw (limitada a 320 px em tablet), camada de fundo, rolagem própria e conteúdo de navegação expandido.
- Mantidos os comportamentos já existentes de fechar ao navegar, clicar no backdrop ou pressionar ESC, além do controle de foco.

### Filtros
- Removida a visualização salva do conteúdo do modal de filtros de Ordens de Serviço.
- Filtros de Relatórios foram movidos para `FilterDrawer` e passam a atualizar os indicadores automaticamente, sem botão Aplicar.
- Filtros de tipo e período da Auditoria foram movidos para `FilterDrawer`; pesquisa permanece como campo de pesquisa fora do modal.
- Mantido o padrão `FilterDrawer` que já era usado em Ordens, Projetos, Clientes, Funcionários e Departamentos.

### Visualizações salvas
- O componente existente de Ordens de Serviço agora abre um menu suspenso pelo ícone de olho.
- O menu permite aplicar uma visualização diretamente e acessar a gestão/salvamento no diálogo já existente.
- O acesso foi posicionado junto ao botão flutuante de notificações.

**Limitação conhecida:** a funcionalidade de salvar/aplicar visualizações já existia apenas para Ordens de Serviço. Esta rodada não inventou persistência nem simulou visualizações para Projetos, Clientes, Funcionários, Departamentos, Auditoria e Relatórios. A extensão para cada módulo, com seus próprios critérios e estado de aplicação, permanece pendente.

### Swagger
- Sidebar agora fixa à esquerda, com largura aproximada de 30vw, altura total da viewport e rolagem independente.
- Conteúdo do Swagger deslocado para a direita para não ficar sob o menu.
- Cores, superfícies, estados ativos e tipografia aproximados aos tokens visuais já presentes no SGOS.
- Em telas menores, largura da navegação aumenta proporcionalmente para preservar legibilidade; contratos OpenAPI e execução de requisições não foram alterados.

## 3. Arquivos modificados/criados

- `frontend/src/App.tsx`
- `frontend/src/components/RequireRole.tsx` (novo)
- `frontend/src/pages/NotFound.tsx` (novo)
- `frontend/src/components/Sidebar.tsx`
- `frontend/src/components/ordens/OrdensToolbar.tsx`
- `frontend/src/components/ordens/OrdemServicoVisualizacoesSalvas.tsx`
- `frontend/src/pages/Relatorios.tsx`
- `frontend/src/pages/Auditoria.tsx`
- `frontend/src/styles/responsive-overrides.css`
- `backend/src/app.ts`
- `docs/RELATORIO_RODADA_2_NAVEGACAO_FILTROS_SWAGGER.md` (novo)

## 4. Validação executada

| Verificação | Resultado | Observação |
|---|---|---|
| Transpilação sintática dos 9 arquivos TS/TSX alterados | Aprovado | Sem diagnósticos sintáticos |
| Lint estrutural OpenAPI | Aprovado | 45 caminhos, 66 operações |
| Cobertura OpenAPI | Aprovado | 66 operações em 11 módulos |
| Typecheck completo frontend | Bloqueado | Dependências ausentes: `vite/client` e `node` |
| Build frontend/backend | Não executado | `node_modules` ausente |
| Testes automatizados React/navegador | Não executados | Ambiente sem dependências/browser de teste disponível |
| Testes visuais 360–1440 px | Não executados | Requer execução da aplicação em navegador |
| Integração backend e permissões em banco | Não executada | Nenhum banco conectado |

A transpilação sintática não substitui typecheck, build ou testes de navegador.

## 5. Integridade do banco

Comparação byte a byte com o ZIP original: `backend/src/prisma/schema.prisma` e todos os arquivos da pasta `backend/src/prisma/migrations` permaneceram idênticos (19 arquivos verificados). Nenhuma migration foi criada ou executada; nenhum banco foi conectado.

## 6. Pendências e riscos

1. Implementar visualizações salvas específicas também nos módulos que ainda não possuem esse recurso, sem misturar filtros de módulos diferentes.
2. Revisar a matriz completa de autorização de páginas e conferir cada rota com as regras documentadas; nesta rodada foi aplicada explicitamente a restrição de Auditoria (gestor).
3. Confirmar no servidor de hospedagem o fallback de rotas SPA para que URL frontend desconhecida chegue ao React e mostre 404; o fallback do servidor web não foi configurado nesta entrega.
4. Instalar dependências em ambiente conectado ao registry e executar typecheck, lint, build e testes completos.
5. Testar visualmente menu em 360, 390, 430, 768 e 1024 px; testar o Swagger em desktop/tablet/celular.
6. Confirmar a aparência final com o usuário em navegador, pois o código foi revisado estaticamente, não por inspeção visual.

## 7. Conclusão

Foram aplicadas as correções de navegação, menu mobile/tablet, centralização de filtros nos módulos identificados e redesign estrutural do Swagger. O ícone de visualizações foi separado do modal de filtros e convertido em menu suspenso para Ordens de Serviço. A disponibilidade de visualizações salvas para todos os módulos ainda não foi concluída e está explicitamente registrada como pendência. A entrega não deve ser classificada como validada para produção até typecheck/build/testes e validação visual em navegador.
