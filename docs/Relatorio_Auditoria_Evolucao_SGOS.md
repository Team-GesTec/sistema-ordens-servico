# Relatório de auditoria e evolução do SGOS

**Data:** 01/12/2026  
**Base analisada:** `sistema-ordens-servico-main.zip`  
**Especificação:** `prompt_mestre_sgos.md`  
**Status:** Evolução parcial aplicada; não declarar o projeto concluído até executar a validação e concluir as pendências listadas.

## 1. Auditoria do projeto

### Arquitetura encontrada
- Frontend: React, TypeScript, Vite, React Router e Recharts.
- Backend: Node.js, Express, Prisma e PostgreSQL.
- Backend organizado em rotas, controllers, services, repositories, models, middlewares, cache, jobs e utilitários.
- Frontend organizado em páginas, componentes, layouts, hooks, contextos, serviços, tipos e estilos.
- Swagger UI servido localmente em `/docs`; OpenAPI JSON em `/docs/openapi.json`.
- Integrações presentes: Supabase Storage para anexos e envio de e-mail/SMTP para notificações.

### Módulos e funcionalidades encontrados
Dashboard e indicadores; ordens de serviço; Kanban; tabela/cards; filtros e visualizações salvas; clientes; projetos; departamentos; equipes; funcionários; notificações; comentários; anexos; lançamentos de horas; SLA; auditoria; relatórios PDF; arquivamento; autenticação; documentação e manual do usuário.

### Dependências e versões
Versões declaradas nos manifests: React 19.2.x, React Router 7.18.x, Vite 8.3.x, TypeScript 6.0.x no frontend; Express 5.2.x, Prisma 7.10.x, PostgreSQL driver `pg` 8.23.x e Swagger UI 5.35.x no backend. As versões efetivamente instaladas não puderam ser confirmadas porque a instalação das dependências não terminou.

### Testes existentes
- 11 arquivos `.feature` de Cucumber cobrindo login, CRUD, status, atribuição, SLA, anexos, notificações, horas, arquivamento, auditoria e migração.
- Testes Node existentes para analista e e-mail, além de verificação de cobertura OpenAPI.
- Não foi encontrado script de testes automatizados de frontend nos scripts do `package.json`.

## 2. Achados da auditoria

### Segurança — problemas confirmados
1. A listagem e a consulta individual de O.S. não aplicavam o serviço de escopo existente. O acesso podia ser ampliado alterando a requisição/ID.
2. A listagem de horas e a geração de PDF da O.S. também precisavam validar o escopo antes de retornar informações.
3. A configuração CORS aceitava wildcard e não havia bloqueio explícito de wildcard em produção.
4. Não havia rate limiting global nem headers de segurança definidos no middleware da aplicação.

### Riscos e observações
- O upload usa memória e permite arquivos de até 50 MB por requisição; sob concorrência, isso pode elevar o consumo de memória. O middleware já limita arquivo/partes e o service valida MIME, extensão e assinatura conhecida.
- O rate limiter adicionado é em memória e pressupõe uma instância da API. Em produção com múltiplas réplicas, deve ser substituído por armazenamento compartilhado.
- A política CSP do Swagger permite scripts/styles inline para manter a interface atual funcional; uma versão futura pode usar nonce/hash.
- As consultas SQL encontradas usam templates parametrizados do Prisma. Não foram encontrados `$queryRawUnsafe` ou `$executeRawUnsafe` no código pesquisado.

### Desempenho — problemas confirmados
- A listagem convencional de O.S. usa cache/coleção completa e o frontend realiza paginação local.
- A tela do dashboard carrega conjuntos de dados e realiza agregações no frontend.
- O centro de notificações consulta periodicamente a API; a frequência atual é de 5 segundos.

## 3. Implementações realizadas

### Etapa 2 — Segurança
- Adicionados headers de segurança: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` e CSP.
- Adicionado HSTS em ambiente de produção.
- Adicionado rate limiting por IP: limite geral de 600 requisições por 15 minutos e limite de login de 10 por 15 minutos.
- CORS passou a usar `http://localhost:5173` como padrão de desenvolvimento e rejeita `CORS_ORIGIN=*` em produção.
- O escopo de O.S. foi aplicado às consultas de listagem, consulta individual, ordens arquivadas, horas e relatório individual.
- O escopo aplicado segue as regras encontradas/documentadas: Gestor consulta todas; Técnico consulta as atribuídas a si ou não atribuídas do próprio departamento (somente ativas); Analista consulta O.S. do próprio departamento.
- Criado teste unitário para o serviço de escopo e script `test:unit`.

### Etapa 3 — Backend e paginação
- Criado método de paginação real no repository, usando `findMany` com `skip/take` e `count` no PostgreSQL.
- Criado método de serviço com validação de página e limite (1 a 100).
- O endpoint `GET /ordens-servico` aceita `pagina` e `limite` e retorna metadados de paginação quando esses parâmetros são informados.
- Criado método frontend `listarPaginado`.

**Limitação:** a tela principal ainda utiliza o contrato legado e a paginação local. A migração completa da tela para paginação server-side precisa mover também pesquisa, filtros de status/responsável/prazo e indicadores para uma consulta coordenada. Não foi considerada concluída.

### Etapa 4 — Frontend
- `FilterDrawer` convertido visualmente em modal centralizado, com backdrop, fechamento por clique externo e ESC, bloqueio de rolagem, foco inicial e trap de foco.
- Removido o botão de aplicação/conclusão: os filtros controlados continuam aplicando alterações imediatamente; o botão Limpar preserva o callback existente.
- `NotificationCenter` convertido em painel lateral direito de altura completa, responsivo, com rolagem interna e backdrop.
- Filtros e notificações passaram a fechar um ao outro por evento de coordenação, evitando sobreposição simultânea.
- Adicionados valores diretamente aos gráficos do dashboard.
- Cards Kanban passaram a aceitar arraste pela superfície do card, mantendo clique para detalhes e controles internos protegidos.

**Pendências de frontend:** revisão integral de detalhes, timeline, projetos, relatórios, responsividade e acessibilidade ainda precisa de validação e/ou implementação. O modal e a sidebar precisam de validação visual em navegador com a aplicação executando.

### Etapa 5 — Swagger
- Mantida a ferramenta Swagger UI existente.
- Adicionada sidebar responsiva que constrói a navegação a partir das tags reais renderizadas pela documentação.
- A navegação rola até o grupo correspondente; os contratos OpenAPI e os recursos de execução da API foram preservados.

## 4. Validação

| Verificação | Resultado | Observação |
|---|---|---|
| Inspeção do schema Prisma | Aprovada | O arquivo é idêntico ao original do ZIP |
| Inspeção de migrations | Aprovada | Os 18 arquivos de migrations/lock são idênticos ao original |
| Criação/execução de migrations | Não executada | Proibida pelo Prompt Mestre |
| Teste unitário do escopo | Aprovado (6/6) | Executado isoladamente com Node após transpilar os arquivos de teste |
| Verificação sintática TypeScript/TSX | Aprovada | `transpileModule` do TypeScript global, sem diagnósticos sintáticos nos arquivos alterados |
| Script `npm run test:unit` | Não executado | Dependências do projeto não instaladas |
| Testes Cucumber | Não executados | Dependências/configuração de ambiente necessárias |
| Build backend | Não executado | `npm ci` não concluiu |
| Build frontend | Não executado | Dependências não instaladas |
| Lint frontend | Não executado | Dependências não instaladas |
| Integração com banco | Não executada | Nenhum banco foi conectado |

A instalação offline falhou porque um pacote não estava no cache npm; a tentativa online excedeu o tempo limite. Portanto, não há base para declarar build ou testes aprovados.

## 5. Integridade do banco
O schema Prisma e todos os arquivos de migrations/lock foram comparados com o conteúdo original do ZIP e permaneceram byte a byte idênticos. Nenhuma migration foi criada ou executada, e nenhum banco foi conectado.

## 6. Pendências para conclusão
1. Instalar dependências em ambiente com acesso ao registry e executar typecheck/build/lint/testes.
2. Corrigir eventuais erros de compilação encontrados após a instalação.
3. Integrar a paginação server-side à tela principal, incluindo pesquisa/filtros/indicadores.
4. Implementar chips removíveis de filtros ativos e atalhos rápidos que possam ser calculados com os dados existentes.
5. Concluir agrupamento expansível de filtros e revisão de todos os módulos de frontend listados no Prompt Mestre.
6. Adicionar testes de integração para escopo/IDOR, filtros de notificações, paginação e alterações visuais.
7. Revisar rate limiting em ambiente multi-instância e validar CSP com os domínios reais de produção.

## 7. Conclusão
Foram aplicadas correções de segurança importantes e melhorias nas interfaces especificadas, além de iniciar a paginação real e a navegação personalizada do Swagger. Contudo, devido à impossibilidade de instalar dependências e executar testes/build, e às pendências de integração server-side e revisão completa do frontend, esta entrega deve ser considerada **parcial**, não uma versão final aprovada.
