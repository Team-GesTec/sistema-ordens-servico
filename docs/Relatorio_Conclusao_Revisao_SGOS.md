# SGOS — Relatório de revisão, continuidade e responsividade

**Data:** 02/12/2026  
**Base de comparação:** `sistema-ordens-servico-main.zip` (original) e `sgos_evoluido_parcial.zip` (versão evoluída recebida)  
**Especificação principal:** Prompt Mestre original do SGOS  
**Status da entrega:** revisão técnica e correções aplicadas; **validação final de execução permanece pendente** por indisponibilidade das dependências do projeto no ambiente.

> Esta entrega não deve ser tratada como certificação de produção. As verificações estáticas e os testes que puderam ser executados estão identificados abaixo; build, typecheck completo, testes de integração e validação visual em navegador não foram aprovados nem declarados como executados.

## 1. Resumo executivo

A versão evoluída foi revisada diretamente contra o código original. O relatório anterior foi usado como referência, não como prova de conclusão. Foram encontrados e corrigidos problemas de integração que ainda estavam presentes no código, com destaque para:

- A listagem principal de ordens agora utiliza paginação do PostgreSQL nas visualizações Tabela e Cartões, aplicando pesquisa, status, responsável, prazo, atalhos, arquivo/inatividade e escopo de acesso antes da contagem e da seleção da página.
- A mudança para o modo de ordens inativas em Tabela/Cartões não dispara uma segunda requisição que carregue toda a coleção. A coleção completa é solicitada somente ao entrar no Kanban, que distribui os registros entre colunas.
- A central de notificações corrige o mapeamento do filtro de leitura e aplica pesquisa e categoria no backend antes de `LIMIT/OFFSET`.
- O estado “Inativas” é limpo ao selecionar “Arquivadas”; o backend rejeita a combinação ambígua.
- Foi incluída uma camada de responsividade para tablet/celular, sem redefinir o layout desktop.
- A navegação do Swagger destaca também o grupo visível durante a rolagem, e não apenas o último grupo clicado.

Nenhuma funcionalidade foi removida deliberadamente. Não foram adicionadas dependências.

## 2. Comparação entre original e versão recebida

| Verificação | Resultado |
|---|---:|
| Arquivos no projeto original | 317 |
| Arquivos no projeto revisado, sem `node_modules` | 320 antes deste relatório |
| Arquivos alterados em relação ao original | 28 |
| Arquivos adicionados em relação ao original, antes deste relatório | 3 |
| Arquivos removidos | 0 |
| Arquivos de schema/migrations modificados | 0 |

Os ZIPs não contêm diretório `.git`. Portanto, não foi possível auditar commits, branches ou histórico Git; a comparação foi feita pelos arquivos e conteúdos dos dois ZIPs. As referências visuais separadas mencionadas nos prompts não foram anexadas como arquivos independentes; foram encontrados nove screenshots dentro de `docs/prints` do projeto.

### Arquivos alterados

**Backend:**

- `backend/.env.example`
- `backend/package.json`
- `backend/src/app.ts`
- `backend/src/config/env.ts`
- `backend/src/controllers/controllerNotificacao.ts`
- `backend/src/controllers/controllerOrdemServico.ts`
- `backend/src/controllers/controllerRelatorio.ts`
- `backend/src/docs/openapi.ts`
- `backend/src/repositories/repositoryNotificacao.ts`
- `backend/src/repositories/repositoryOrdemServico.ts`
- `backend/src/services/serviceEscopoOrdemServico.ts`
- `backend/src/services/serviceNotificacao.ts`
- `backend/src/services/serviceOrdemServico.ts`
- `backend/src/services/serviceRelatorio.ts`

**Frontend:**

- `frontend/src/components/Sidebar.tsx`
- `frontend/src/components/common/FilterDrawer.tsx`
- `frontend/src/components/notifications/NotificationCenter.tsx`
- `frontend/src/components/ordens/OrdemServicoCard.tsx`
- `frontend/src/components/ordens/OrdensToolbar.tsx`
- `frontend/src/hooks/useOrdens.ts`
- `frontend/src/layouts/MainLayout.tsx`
- `frontend/src/main.tsx`
- `frontend/src/pages/Home.tsx`
- `frontend/src/pages/Ordens.tsx`
- `frontend/src/services/notificacao.ts`
- `frontend/src/services/ordemServico.ts`
- `frontend/src/styles/feedback.css`
- `frontend/src/styles/modal-os.css`

### Arquivos adicionados antes deste relatório

- `backend/tests/serviceEscopoOrdemServico.test.ts`
- `frontend/src/styles/responsive-overrides.css`
- `docs/Relatorio_Auditoria_Evolucao_SGOS.md`

O relatório atual foi adicionado como `docs/Relatorio_Conclusao_Revisao_SGOS.md`.

## 3. Tecnologias e dependências

Versões declaradas nos manifests recebidos/revisados:

| Tecnologia | Versão declarada |
|---|---:|
| React / React DOM | `^19.2.8` |
| React Router DOM | `^7.18.4` |
| Vite | `^8.3.0` |
| TypeScript frontend | `~6.0.2` |
| Recharts | `^3.10.1` |
| Express | `^5.2.1` |
| Prisma / Prisma Client | `^7.10.0` |
| PostgreSQL driver (`pg`) | `^8.23.0` |
| Swagger UI Dist | `^5.35.1` |

As versões instaladas não puderam ser confirmadas: `node_modules` não contém as dependências do projeto e a instalação não foi concluída.

## 4. Segurança

### Correções verificadas no código

- **Escopo de O.S. no backend:** Gestor consulta todas; Técnico consulta O.S. ativas atribuídas a si ou não atribuídas do próprio departamento; Analista consulta O.S. do próprio departamento. O escopo é obtido do usuário autenticado, não de parâmetros do navegador.
- **Paginação:** a consulta paginada inclui o escopo do usuário no `where` antes de executar `count` e `findMany`.
- **Consulta individual:** a rota de detalhe passa o usuário autenticado ao serviço, que exige visibilidade do registro.
- **Horas:** a consulta de horas valida primeiro a visibilidade da O.S.
- **PDF individual:** o serviço de relatório confere o escopo antes de gerar o documento.
- **Anexos e comentários:** os serviços verificam o acesso à O.S. e restringem o recurso relacionado ao mesmo registro.
- **Histórico:** rota exclusiva para Gestor.
- **O.S. inativas:** rota exclusiva para Gestor.
- **O.S. arquivadas:** rota de Gestor/Técnico e filtragem pelo escopo do serviço.
- **Notificações:** listagem, consulta e atualização são vinculadas ao funcionário autenticado; a atualização de uma notificação exige também o ID e o funcionário proprietário.
- **SQL:** não foram encontrados usos de `$queryRawUnsafe` ou `$executeRawUnsafe` em `backend/src`. As consultas raw verificadas usam templates parametrizados do Prisma.
- **JWT:** o código usa HS256, segredo de ambiente, expiração configurável e verificação que restringe o algoritmo. O middleware consulta o funcionário e rejeita contas inexistentes/inativas.
- **Erros de login:** a mensagem não distingue usuário inexistente de senha incorreta e a rotina executa comparação de hash também para usuário inexistente.
- **CORS:** as origens são configuráveis; `CORS_ORIGIN=*` é recusado em produção.
- **Headers:** foram verificados `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP e HSTS em produção.
- **Rate limiting:** limite global em memória de 600 requisições por IP a cada 15 minutos e limite de login de 10 por IP no mesmo intervalo.
- **Uploads:** o middleware e o serviço impõem limite de 50 MB e verificam tipo MIME, extensão e assinatura conhecida; o acesso ao anexo exige visibilidade da O.S.

### Riscos restantes

1. O rate limiter é mantido em memória. Em produção com múltiplas réplicas, cada instância terá contadores independentes. Atrás de proxy, a configuração de `trust proxy` e a origem real do IP precisam ser verificadas para evitar que usuários compartilhem um único bucket.
2. A CSP do Swagger mantém `unsafe-inline` em scripts e estilos para compatibilidade com a página atual. Uma implantação endurecida deverá avaliar nonce/hash e testar os recursos reais.
3. CORS usa `http://localhost:5173` como padrão. A implantação deve definir explicitamente as origens reais de homologação/produção.
4. Uploads multipart são recebidos em memória até 50 MB. Sob concorrência elevada, isso pode pressionar a memória do processo; avaliar streaming ou upload direto ao Storage.
5. Os testes automatizados de IDOR/BOLA, brute force, rate limit, upload e rotas por perfil ainda precisam ser executados de ponta a ponta em ambiente isolado.

Não foi realizada análise dinâmica de segurança, pentest, varredura de dependências ou teste destrutivo.

## 5. Backend e paginação

### Listagem de O.S.

O endpoint `GET /ordens-servico` mantém compatibilidade com a resposta legada quando os parâmetros de paginação não são informados. Quando recebe `pagina` e/ou `limite`, retorna:

- `dados`
- `pagina`
- `limite`
- `total`
- `totalPaginas`
- `resumo` com total, aguardando, SLA em risco e alta criticidade

A seleção da página utiliza `findMany` com `skip/take` e a contagem utiliza `count` no PostgreSQL. Os filtros de status, responsável, pesquisa, atalhos, prazo, inativas e arquivadas são combinados no backend com o escopo por perfil.

**Tabela e Cartões** consomem a API paginada. A tela não carrega todos os registros e não pagina a coleção localmente. A alternância de inativas nessas visualizações também não dispara carregamento integral.

**Kanban:** continua carregando a coleção completa ao ser aberto, pois organiza todas as ordens em colunas de status. Essa exceção é deliberada e está limitada à visualização Kanban; paginação por coluna pode ser avaliada em uma evolução própria.

### Notificações

O backend agora recebe `lida`, `busca` e `categoria` e aplica esses filtros antes do `LIMIT/OFFSET`. O filtro corresponde a:

| Interface | Query enviada |
|---|---|
| Todas | omite `lida` |
| Não lidas | `lida=false` |
| Lidas | `lida=true` |

A contagem de paginação usa a mesma condição e o mesmo relacionamento da listagem. A ordenação inclui data e ID para estabilizar a ordem entre páginas.

### OpenAPI / Swagger

O contrato documenta os parâmetros e a resposta paginada. A ferramenta Swagger UI instalada foi mantida, com navegação gerada das tags reais, responsividade para telas menores e destaque do grupo visível durante a rolagem. A personalização não substitui os contratos, schemas, autenticação ou execução de requisições.

## 6. Frontend, UX e responsividade

| Módulo | Desktop | Tablet | Celular | Estado da revisão |
|---|---|---|---|---|
| Sidebar principal | Layout existente preservado | Sidebar compacta; expansão por hover quando há mouse | Drawer com menu, backdrop, ESC e fechamento após navegação | Implementado em CSS/React; não validado visualmente em navegador |
| Tabelas | Layout atual preservado | Rolagem horizontal quando necessária | Rolagem horizontal com colunas/ações mantidas | Implementado; teste de viewport pendente |
| Modal de filtros | Modal centralizado | Largura/altura limitadas à tela | Ocupa quase toda a tela, rolagem interna | Fechamento externo/ESC e foco implementados |
| Notificações | Painel lateral direito | Largura adaptável | Painel de tela completa e rolagem independente | Pesquisa/categoria/leitura/paginação no servidor |
| Dashboard | Grid atual preservado | Gráficos em uma coluna e indicadores reorganizados | Gráficos empilhados; indicadores em coluna até 430 px | Valores adicionados aos gráficos; navegador pendente |
| Kanban | Colunas atuais | Rolagem horizontal | Rolagem horizontal com snap; seletor de status como alternativa ao drag | Drag nativo e alternativa acessível; toque real pendente |
| Detalhes da O.S. | Modal atual preservado | Conteúdo reorganizado em uma coluna | Modal em largura total e seções empilhadas | CSS responsivo existente revisado; não validado visualmente |
| Formulários | Formato atual | Ajuste de largura | Grid de uma coluna e ações empilhadas | CSS existente revisado; não validado visualmente |
| Swagger | Navegação lateral | Layout adaptado | Navegação acima do conteúdo | Implementado; navegador pendente |

### Melhorias funcionais

- **Filtros:** centralizados, aplicação automática, grupos expansíveis, limpar, fechamento por clique externo/ESC, bloqueio de rolagem e controle de foco. Os chips removíveis e atalhos rápidos existentes foram preservados.
- **Notificações:** corrigido o mapeamento de lidas/não lidas; pesquisa e categoria agora atravessam páginas; permanecem marcação individual e geral como lida, contador, paginação, atualização periódica e feedback.
- **Dashboard:** `LabelList` apresenta valores nos gráficos sem substituir a paleta existente.
- **Kanban:** o cartão aceita arraste pela superfície não interativa; o clique continua abrindo detalhes; botões, links e controles internos não iniciam arraste indevido. Transições são validadas antes da requisição e a interface só altera o status após resposta bem-sucedida. O seletor de destino permanece como alternativa acessível e utilizável em telas touch.
- **Estado de sobreposição:** Filtros e Notificações fecham um ao outro, bloqueiam a rolagem do fundo e tratam ESC/foco.
- **Contexto:** a navegação de detalhes continua usando a rota da O.S.; a tela atual mantém os filtros e a pesquisa no estado da página enquanto não há navegação que a remonte.

Não foi feito redesign desktop. A nova folha `responsive-overrides.css` concentra os ajustes principais em breakpoints de tablet/celular; outras folhas existentes já possuem media queries para dashboard, formulário, Kanban e detalhes.

## 7. Testes e validações

| Teste / validação | Resultado | Observação |
|---|---|---|
| Transpilação sintática TypeScript/TSX | **Aprovado** | 196 arquivos verificados; zero erros sintáticos |
| Testes unitários do escopo de O.S. | **Aprovado** | 6/6 casos; executados com transpilação local e `node --test` |
| Lint estrutural OpenAPI | **Aprovado** | 45 caminhos e 66 operações |
| Cobertura de rotas OpenAPI | **Aprovado** | 66 operações em 11 módulos; teste de regressão do próprio verificador aprovado |
| Typecheck frontend (`tsc -b`) | **Bloqueado** | Faltam definições `vite/client` e `node` por ausência das dependências |
| Typecheck backend (`tsc --noEmit`) | **Bloqueado** | Faltam definições `express` e `node` por ausência das dependências |
| Instalação de dependências (`npm ci`) | **Bloqueado** | Instalação offline não encontrou pacotes no cache; tentativa online anterior excedeu o tempo limite |
| Build frontend | **Não executado** | Depende da instalação de dependências |
| Build backend | **Não executado** | Depende da instalação de dependências |
| Lint ESLint | **Não executado** | Dependências e executável do projeto indisponíveis |
| Testes Cucumber | **Não executado** | Dependências/configuração de execução indisponíveis |
| Testes automatizados de frontend | **Não executado** | O projeto não possui script/configuração de testes de frontend identificados |
| Integração com PostgreSQL | **Não executado** | Nenhum banco foi conectado |
| Testes de IDOR/BOLA e rate limit por HTTP | **Não executado** | Requerem ambiente de teste e dependências |
| Teste visual de navegador em 360, 390, 430, 768, 1024, 1280 e 1440 px | **Não executado** | As regras CSS foram revisadas estaticamente; não há evidência de viewport aprovada |
| Teste de toque real no Kanban | **Não executado** | Alternativa por seletor de status está preservada; drag nativo depende do navegador/dispositivo |

**Distinção importante:** a transpilação sintática não substitui o typecheck completo. Os resultados OpenAPI e do escopo não substituem testes integrados de rotas, banco, navegador ou permissões ponta a ponta.

## 8. Integridade do banco

**A estrutura do banco permaneceu inalterada na comparação dos arquivos do projeto.**

- `backend/src/prisma/schema.prisma`: byte a byte idêntico ao original.
- `backend/src/prisma/migrations`: diretório idêntico ao original, com 18 arquivos, incluindo `migration_lock.toml`.
- Nenhuma migration foi criada ou executada durante esta revisão.
- Nenhuma conexão com banco de produção foi realizada.
- Nenhum dado de produção foi modificado.

A afirmação refere-se à integridade dos arquivos versionados no ZIP. Como nenhum banco foi conectado, não foi feita comparação de catálogo ou dados de uma instância PostgreSQL real.

## 9. Backlog priorizado

| Prioridade | Item | Benefício | Complexidade | Dependências / risco | Alteração no banco |
|---|---|---|---|---|---|
| P0 | Instalar dependências em ambiente com acesso ao registry e executar typecheck/build/lint/testes | Confirmar integridade executável | Média | Registry, ambiente Node compatível | Não |
| P0 | Testes de integração de paginação, filtros, notificações e perfis em PostgreSQL isolado | Verificar contratos e isolamento real | Alta | Banco de teste e fixtures por perfil | Não |
| P0 | E2E em navegador nos sete tamanhos solicitados e checagem de acessibilidade | Validar responsividade real | Alta | Ambiente executável e navegador | Não |
| P0 | Configurar CORS, CSP e proxy para os domínios/infraestrutura reais | Segurança de implantação | Média | Dados de produção e reverse proxy | Não |
| P1 | Rate limiter distribuído (Redis ou serviço equivalente) se houver múltiplas réplicas | Proteção consistente entre instâncias | Média | Infra de armazenamento compartilhado | Não |
| P1 | Avaliar upload em streaming/direct-to-Storage | Reduzir pressão de memória | Alta | Storage e arquitetura de upload | Não, se mantiver metadados atuais |
| P1 | Criar suíte de testes frontend para filtros, notificações, Kanban e componentes responsivos | Evitar regressões de UI | Média/Alta | Escolha e configuração de runner já compatível | Não |
| P1 | Confirmar busca sem distinção de acentos em campos textuais com dados reais | Preservar a experiência de pesquisa anterior | Média | Decidir estratégia PostgreSQL compatível sem assumir extensões | Não |
| P1 | Avaliar agregações do dashboard no backend com métricas de desempenho | Reduzir carga do frontend | Média/Alta | Medição real de volume/latência | Não |
| P2 | Busca global, central pessoal, favoritos e preferências persistentes | Produtividade | Média/Alta | Definir escopo e permissões | Favoritos/preferências persistentes podem exigir schema; não implementar sem autorização |
| P2 | Atalhos de teclado e refinamentos adicionais de SLA/exportação | Agilidade operacional | Baixa/Média | Validação com usuários | A princípio não; confirmar caso a caso |

## 10. Conclusão e condição de aceite

A revisão fecha problemas relevantes da entrega anterior, principalmente na integração da paginação server-side e nos filtros da central de notificações, além de acrescentar a base de responsividade mobile/tablet e melhorar a navegação do Swagger.

Entretanto, **o SGOS não deve ser declarado concluído ou pronto para produção neste estado**, porque não foi possível instalar as dependências e executar o typecheck, build, lint, suíte Cucumber, testes integrados ou inspeção visual nos breakpoints exigidos. O código foi entregue com os limites conhecidos documentados, sem alterar banco, tecnologias principais ou identidade desktop.

A condição para aceite final é executar as validações bloqueadas em ambiente com dependências disponíveis e corrigir qualquer falha que elas revelem.
