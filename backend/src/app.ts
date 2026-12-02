/**
 * app.ts
 *
 * Monta a aplicação Express: middlewares globais, rotas e tratamento de erros.
 * NÃO abre a porta — isso fica em `server.ts`. Separar os dois permite testar a aplicação
 * sem subir um servidor de verdade.
 *
 * ALTERAÇÕES (16/09/2026):
 *   - `app.listen` saiu daqui e foi para `server.ts`;
 *   - novas rotas `/auth` (login) e exigência de token (`autenticar`) em todas as rotas de dados;
 *   - CORS configurável por `CORS_ORIGIN`, limite de tamanho do JSON e rota `/health`;
 *   - handlers de 404 e de erro movidos para `middlewares/errorMiddleware.ts`.
 *
  * ALTERAÇÕES (20/09/2026):
 *   - nova rota `/ordens-servico` (US#2.1, abertura de O.S.): `routerOS` importado e registrado
 *     com `autenticar`; o perfil permitido (gestor ou técnico) é checado no próprio router.
 *
 * ALTERAÇÕES (19/10/2026):
 *   - 2.6-BE01: nova rota `/ordens-servico/:id/anexos` (upload multipart), com `autenticar`.
 *     O limite de 100kb do JSON não vale para o multipart: o limite de 50MB do anexo é aplicado
 *     no `uploadMiddleware`.
 *
 * ALTERAÇÕES (23/10/2026):
 *   - integração com o frontend: `/anexos/configuracao` (regras dos anexos para a tela).
 *
 * ALTERAÇÕES (05/11/2026):
 *   - 2.10-BE03: nova rota `/auditoria` (logs de auditoria, somente gestor — checado no router), com
 *     `autenticar`; documentação OpenAPI pública em `/docs` (interface) e `/docs/openapi.json`.
 */

import path from 'node:path';
import notificacaoRoutes from './routes/routeNotificacao';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors, { type CorsOptions } from 'cors';
import { env } from './config/env';
import { autenticar } from './middlewares/authMiddleware';
import { rotaNaoEncontrada, tratarErros } from './middlewares/errorMiddleware';
import authRoutes from './routes/routeAuth';
import clienteRoutes from './routes/routeCliente';
import departamentoRoutes from './routes/routeDepartamento';
import funcionarioRoutes from './routes/routeFuncionario';
import projetoRoutes from './routes/routeProjeto';
import ordensServicoRoutes from './routes/routeOrdemServico';
import { ControllerAnexo, controllerAnexo as controllerAnexoPadrao } from './controllers/controllerAnexo';
import { criarRotasAnexo, criarRotasConfiguracaoAnexo } from './routes/routeAnexo';
import auditoriaRoutes from './routes/routeAuditoria';
import { especificacaoOpenApi } from './docs/openapi';
import relatorioRoutes from './routes/routeRelatorio';
import dashboardRoutes from './routes/routeDashboard';

/** Tamanho máximo aceito para o corpo JSON das requisições. */
const LIMITE_JSON = '100kb';

/**
 * Monta as opções de CORS a partir de `CORS_ORIGIN`.
 * "*" libera qualquer origem; caso contrário, aceita só as origens listadas (separadas por vírgula).
 */
function opcoesCors(): CorsOptions {
    if (env.corsOrigens === '*') {
        if (process.env.NODE_ENV === 'production') {
            throw new Error('CORS_ORIGIN não pode ser "*" em produção. Configure as origens explícitas.');
        }
        return {};
    }
    return { origin: env.corsOrigens.split(',').map((origem) => origem.trim()).filter(Boolean) };
}

/** Rate limit em memória, sem dependência externa; adequado a instância única. */
type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
const JANELA_RATE_LIMIT_MS = 15 * 60 * 1000;
const LIMITE_GERAL_IP = 600;
const LIMITE_LOGIN_IP = 10;

function rateLimit(req: Request, res: Response, next: NextFunction): void {
    const agora = Date.now();
    const login = req.path === '/auth/login' && req.method === 'POST';
    const limite = login ? LIMITE_LOGIN_IP : LIMITE_GERAL_IP;
    const chave = `${login ? 'login' : 'geral'}:${req.ip ?? req.socket.remoteAddress ?? 'unknown'}`;
    let bucket = rateBuckets.get(chave);
    if (!bucket || bucket.resetAt <= agora) {
        bucket = { count: 0, resetAt: agora + JANELA_RATE_LIMIT_MS };
        rateBuckets.set(chave, bucket);
    }
    bucket.count += 1;

    if (rateBuckets.size > 20_000) {
        for (const [key, value] of rateBuckets) {
            if (value.resetAt <= agora) rateBuckets.delete(key);
        }
    }

    res.setHeader('RateLimit-Limit', String(limite));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limite - bucket.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil((bucket.resetAt - agora) / 1000)));
    if (bucket.count > limite) {
        res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - agora) / 1000)));
        res.status(429).json({ mensagem: 'Muitas requisições. Aguarde antes de tentar novamente.' });
        return;
    }
    next();
}

/** Headers básicos de segurança, sem dependência adicional e compatíveis com a documentação local. */
function headersSeguranca(req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
    if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
}

/**
 * Cria e configura a aplicação Express.
 * @returns A aplicação pronta para receber `listen` (ver server.ts).
 */
export function criarApp(controllerAnexo: ControllerAnexo = controllerAnexoPadrao): Express {
    const app = express();

    // Arquivos locais do Swagger UI — sem dependência de CDN externo.
    const swaggerUiDistPath = path.resolve(
        __dirname,
        '../node_modules/swagger-ui-dist'
    );

    app.use('/docs-assets', express.static(swaggerUiDistPath));

    app.disable('x-powered-by');
    app.use(headersSeguranca);
    app.use(cors(opcoesCors()));
    app.use(rateLimit);
    app.use(express.json({ limit: LIMITE_JSON }));

// Documentação OpenAPI em formato JSON.
    app.get('/docs/openapi.json', (_req: Request, res: Response) => {
        res.status(200).json(especificacaoOpenApi);
    });

    // Interface Swagger UI — arquivos servidos localmente.
    app.get('/docs', (_req: Request, res: Response) => {
        res.type('html').send(`<!doctype html>
    <html lang="pt-BR">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="description" content="Documentação interativa da API SGOS">
        <title>SGOS API — Documentação</title>
        <link rel="stylesheet" href="/docs-assets/swagger-ui.css">
        <style>
            :root { --sgos-blue: #1686c9; --sgos-border: #e1e5e8; --sgos-text: #343a40; --sgos-surface: #fff; --sgos-page: #f7f8f9; }
            * { box-sizing: border-box; }
            html { scroll-behavior: smooth; }
            body { margin: 0; background: var(--sgos-page); color: var(--sgos-text); font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
            #sgos-docs-layout { display: block; min-height: 100vh; width: 100%; padding: 24px 28px 48px 278px; }
            #sgos-docs-nav { position: fixed; z-index: 20; inset: 0 auto 0 0; width: 250px; height: 100vh; height: 100dvh; overflow: auto; padding: 24px 16px; border: 0; border-right: 1px solid var(--sgos-border); border-radius: 0; background: var(--sgos-surface); box-shadow: 4px 0 18px rgba(0, 0, 0, .055); }
            #sgos-docs-nav h2 { margin: 0 10px 8px; color: var(--sgos-text); font: 750 21px/1.3 system-ui, sans-serif; letter-spacing: -.02em; }
            #sgos-docs-nav p { margin: 0 10px 18px; color: #6c757d; font-size: 13px; }
            #sgos-docs-nav button { display: block; width: 100%; margin: 3px 0; padding: 10px 11px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: #495057; text-align: left; font: 600 13px/1.4 system-ui, sans-serif; cursor: pointer; transition: background .15s ease, color .15s ease; }
            #sgos-docs-nav button:hover { background: #f1f3f5; color: #343a40; }
            #sgos-docs-nav button[aria-current="true"] { border-color: var(--sgos-blue); background: var(--sgos-blue); color: #fff; box-shadow: none; }
            #swagger-ui { min-width: 0; max-width: 1500px; margin: 0 auto; }
            .swagger-ui { color: var(--sgos-text); font-family: inherit; }
            .swagger-ui .topbar { display: none; }
            .swagger-ui a { color: var(--sgos-blue); }
            .swagger-ui .opblock-tag { scroll-margin-top: 16px; color: var(--sgos-text); border-bottom-color: var(--sgos-border); }
            .swagger-ui .info .title, .swagger-ui .model-title { color: var(--sgos-text); }
            .swagger-ui .btn.authorize { border-color: var(--sgos-blue); color: var(--sgos-blue); }
            .swagger-ui .opblock .opblock-summary { border-color: var(--sgos-border); }
            #sgos-docs-nav-toggle, #sgos-docs-nav-backdrop { display: none; }
            @media (min-width: 641px) and (max-width: 1024px) {
                #sgos-docs-layout { padding: 18px 16px 36px 244px; }
                #sgos-docs-nav { width: 220px; padding: 20px 12px; }
            }
            @media (max-width: 640px) {
                #sgos-docs-layout { padding: 68px 12px 28px; }
                #sgos-docs-nav { z-index: 32; width: min(250px, 82vw); padding: max(18px, env(safe-area-inset-top)) 14px 18px; transform: translateX(-105%); visibility: hidden; transition: transform .2s ease, visibility .2s ease; box-shadow: 12px 0 32px rgba(0, 0, 0, .16); }
                #sgos-docs-nav.is-open { transform: translateX(0); visibility: visible; }
                #sgos-docs-nav-toggle { position: fixed; z-index: 34; top: max(10px, env(safe-area-inset-top)); left: 12px; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 0; border-radius: 10px; background: var(--sgos-blue); color: #fff; box-shadow: 0 5px 16px rgba(22, 134, 201, .22); font: 700 23px/1 system-ui, sans-serif; cursor: pointer; }
                #sgos-docs-nav-backdrop.is-visible { position: fixed; z-index: 31; inset: 0; display: block; width: 100%; height: 100%; padding: 0; border: 0; background: rgba(0, 0, 0, .42); }
                .swagger-ui .wrapper { padding: 0; }
                .swagger-ui .opblock .opblock-summary { flex-wrap: wrap; }
            }
        </style>
    </head>
    <body>
        <button id="sgos-docs-nav-toggle" type="button" aria-controls="sgos-docs-nav" aria-expanded="false" aria-label="Abrir navegação da documentação">☰</button>
        <button id="sgos-docs-nav-backdrop" type="button" aria-label="Fechar navegação da documentação"></button>
        <div id="sgos-docs-layout">
            <aside id="sgos-docs-nav" aria-label="Navegação da documentação da API">
                <h2>SGOS API</h2>
                <p>Carregando grupos…</p>
            </aside>
            <main id="swagger-ui"></main>
        </div>

        <script src="/docs-assets/swagger-ui-bundle.js"></script>

        <script>
            var observadorSecaoDocs = null;
            function marcarSecaoAtiva(botaoAtivo) {
                var nav = document.getElementById('sgos-docs-nav');
                if (!nav) return;
                nav.querySelectorAll('button').forEach(function(item) {
                    if (item === botaoAtivo) item.setAttribute('aria-current', 'true');
                    else item.removeAttribute('aria-current');
                });
            }
            function definirNavegacaoAberta(aberta) {
                var nav = document.getElementById('sgos-docs-nav');
                var toggle = document.getElementById('sgos-docs-nav-toggle');
                var backdrop = document.getElementById('sgos-docs-nav-backdrop');
                if (!nav || !toggle || !backdrop) return;
                nav.classList.toggle('is-open', aberta);
                backdrop.classList.toggle('is-visible', aberta);
                toggle.setAttribute('aria-expanded', aberta ? 'true' : 'false');
                toggle.setAttribute('aria-label', aberta ? 'Fechar navegação da documentação' : 'Abrir navegação da documentação');
            }
            function sincronizarNavegacao() {
                var nav = document.getElementById('sgos-docs-nav');
                var tags = Array.from(document.querySelectorAll('#swagger-ui .opblock-tag'));
                if (!nav || !tags.length) return;
                if (observadorSecaoDocs) observadorSecaoDocs.disconnect();
                nav.innerHTML = '<h2>SGOS API</h2>';
                tags.forEach(function(tag, index) {
                    var texto = (tag.querySelector('span') || tag).textContent.trim();
                    if (!texto) texto = 'Grupo ' + (index + 1);
                    var botao = document.createElement('button');
                    botao.type = 'button';
                    botao.textContent = texto;
                    botao.addEventListener('click', function() {
                        tag.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        marcarSecaoAtiva(botao);
                        if (window.matchMedia('(max-width: 640px)').matches) definirNavegacaoAberta(false);
                    });
                    nav.appendChild(botao);
                });
                if ('IntersectionObserver' in window) {
                    observadorSecaoDocs = new IntersectionObserver(function(entradas) {
                        var visiveis = entradas.filter(function(entrada) { return entrada.isIntersecting; });
                        if (!visiveis.length) return;
                        visiveis.sort(function(a, b) { return b.intersectionRatio - a.intersectionRatio; });
                        var indice = tags.indexOf(visiveis[0].target);
                        var botoes = nav.querySelectorAll('button');
                        if (indice >= 0 && botoes[indice]) marcarSecaoAtiva(botoes[indice]);
                    }, { rootMargin: '-12% 0px -72% 0px', threshold: [0, 0.15, 0.35, 0.65, 1] });
                    tags.forEach(function(tag) { observadorSecaoDocs.observe(tag); });
                }
            }
            document.getElementById('sgos-docs-nav-toggle').addEventListener('click', function() {
                var nav = document.getElementById('sgos-docs-nav');
                definirNavegacaoAberta(!nav.classList.contains('is-open'));
            });
            document.getElementById('sgos-docs-nav-backdrop').addEventListener('click', function() {
                definirNavegacaoAberta(false);
            });
            document.addEventListener('keydown', function(event) {
                if (event.key === 'Escape') definirNavegacaoAberta(false);
            });
            window.addEventListener('resize', function() {
                if (window.innerWidth > 640) definirNavegacaoAberta(false);
            });
            window.onload = function() {
                window.ui = SwaggerUIBundle({
                    url: '/docs/openapi.json',
                    dom_id: '#swagger-ui',
                    deepLinking: true,
                    displayRequestDuration: true,
                    filter: true,
                    persistAuthorization: true,
                    tryItOutEnabled: true,
                    docExpansion: 'list',
                    defaultModelsExpandDepth: 1
                });
                var observer = new MutationObserver(sincronizarNavegacao);
                observer.observe(document.getElementById('swagger-ui'), { childList: true, subtree: true });
                setTimeout(sincronizarNavegacao, 500);
            };
        </script>
    </body>
    </html>`);
    });
    // Verificação de saúde (pública) — útil para monitoramento/deploy.
    app.get('/health', (_req: Request, res: Response) => {
        res.status(200).json({ status: 'ok' });
    });

    // Autenticação: /auth/login é público; /auth/me exige token (tratado no próprio router).
    app.use('/auth', authRoutes);

    // Rotas de dados: todas exigem token válido.
    app.use('/cliente', autenticar, clienteRoutes);
    app.use('/departamento', autenticar, departamentoRoutes);
    app.use('/funcionario', autenticar, funcionarioRoutes);
    app.use('/projeto', autenticar, projetoRoutes);
    app.use('/ordens-servico/:id/anexos', autenticar, criarRotasAnexo(controllerAnexo));
    app.use('/anexos', autenticar, criarRotasConfiguracaoAnexo(controllerAnexo));
    app.use('/ordens-servico', autenticar, ordensServicoRoutes);
    app.use('/notificacoes', autenticar, notificacaoRoutes);
    app.use('/auditoria', autenticar, auditoriaRoutes);
    app.use('/', autenticar, relatorioRoutes);
    app.use('/dashboard', autenticar, dashboardRoutes);
    // Precisam ser os últimos: 404 para rotas inexistentes e tratamento central de erros.
    app.use(rotaNaoEncontrada);
    app.use(tratarErros);

    return app;
}
