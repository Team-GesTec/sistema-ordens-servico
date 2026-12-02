import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

export type SavedViewPrimitive = string | number | boolean | null;
export type SavedViewFilters = Record<string, SavedViewPrimitive>;

interface SavedView {
    id: string;
    name: string;
    filters: SavedViewFilters;
    createdAt: string;
    updatedAt: string;
}

interface SavedViewsControlProps {
    moduleKey: string;
    moduleLabel: string;
    userId: number | null;
    filters: SavedViewFilters;
    onApply: (filters: SavedViewFilters) => void;
}

const MAX_VIEWS = 30;
const MAX_NAME_LENGTH = 60;
const STORAGE_PREFIX = "sgos.saved-views.v1";

function createId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isFilterSnapshot(value: unknown): value is SavedViewFilters {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    return Object.values(value as Record<string, unknown>).every((item) =>
        item === null || typeof item === "string" || typeof item === "boolean" ||
        (typeof item === "number" && Number.isFinite(item)),
    );
}

function readViews(raw: string | null): SavedView[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((item): item is SavedView => {
            if (!item || typeof item !== "object") return false;
            const view = item as Record<string, unknown>;
            return typeof view.id === "string" && view.id.length > 0 &&
                typeof view.name === "string" && view.name.trim().length > 0 &&
                isFilterSnapshot(view.filters) &&
                typeof view.createdAt === "string" && typeof view.updatedAt === "string";
        }).slice(0, MAX_VIEWS);
    } catch {
        return [];
    }
}

function migrateLegacyOrderViews(raw: string | null): SavedView[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const migrated = parsed.flatMap((item): SavedView[] => {
            if (!item || typeof item !== "object") return [];
            const legacy = item as Record<string, unknown>;
            const responsible = legacy.responsavelId;
            const responsibleIsValid = responsible === "todos" || responsible === "sem_responsavel" ||
                (typeof responsible === "number" && Number.isSafeInteger(responsible) && responsible > 0);
            const viewModeIsValid = legacy.visualizacao === "tabela" || legacy.visualizacao === "cartoes" || legacy.visualizacao === "kanban";
            if (typeof legacy.id !== "string" || !legacy.id || typeof legacy.nome !== "string" || !legacy.nome.trim() ||
                typeof legacy.busca !== "string" || typeof legacy.status !== "string" || !responsibleIsValid ||
                !viewModeIsValid || typeof legacy.atualizadoEm !== "string") return [];
            const updatedAt = legacy.atualizadoEm;
            return [{
                id: legacy.id,
                name: legacy.nome.trim().slice(0, MAX_NAME_LENGTH),
                filters: {
                    busca: legacy.busca,
                    status: legacy.status,
                    responsavelId: responsible as SavedViewPrimitive,
                    prazo: "todos",
                    atalho: "todos",
                    mostrarInativas: false,
                    visualizacao: legacy.visualizacao,
                    kanbanMostraArquivadas: false,
                },
                createdAt: updatedAt,
                updatedAt,
            }];
        });
        return migrated.slice(0, MAX_VIEWS);
    } catch {
        return [];
    }
}

function cloneFilters(filters: SavedViewFilters): SavedViewFilters {
    return { ...filters };
}

function formatUpdatedAt(value: string): string {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "Data indisponível";
    return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(date);
}

function EyeIcon() {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.2 12s3.55-7 9.8-7 9.8 7 9.8 7-3.55 7-9.8 7-9.8-7-9.8-7Z" />
            <circle cx="12" cy="12" r="3" />
        </svg>
    );
}

export default function SavedViewsControl({
    moduleKey,
    moduleLabel,
    userId,
    filters,
    onApply,
}: SavedViewsControlProps) {
    const storageKey = userId && Number.isSafeInteger(userId) && userId > 0
        ? `${STORAGE_PREFIX}.user.${userId}.module.${encodeURIComponent(moduleKey)}`
        : null;
    const [views, setViews] = useState<SavedView[]>([]);
    const [menuOpen, setMenuOpen] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [newName, setNewName] = useState("");
    const [selectedId, setSelectedId] = useState("");
    const [selectedName, setSelectedName] = useState("");
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
    const [storageWarning, setStorageWarning] = useState("");
    const controlRef = useRef<HTMLDivElement>(null);
    const nameInputRef = useRef<HTMLInputElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const selected = useMemo(() => views.find((view) => view.id === selectedId) ?? null, [views, selectedId]);

    useEffect(() => {
        setViews([]);
        setSelectedId("");
        setSelectedName("");
        setStorageWarning("");
        if (!storageKey) return;
        try {
            const savedRaw = window.localStorage.getItem(storageKey);
            let loaded = readViews(savedRaw);
            if (savedRaw === null && moduleKey === "ordens" && userId) {
                const legacyKey = `sgos.ordens.visualizacoes.v1.usuario.${userId}`;
                const migrated = migrateLegacyOrderViews(window.localStorage.getItem(legacyKey));
                if (migrated.length > 0) {
                    loaded = migrated;
                    try {
                        window.localStorage.setItem(storageKey, JSON.stringify(migrated));
                    } catch {
                        setStorageWarning("As visualizações antigas foram carregadas, mas o navegador não permitiu migrá-las para a nova chave. Libere o armazenamento para mantê-las após atualizar a página.");
                    }
                }
            }
            setViews(loaded);
            if (loaded.length > 0) setSelectedId(loaded[0].id);
        } catch {
            setStorageWarning("Este navegador não permitiu acessar o armazenamento local.");
        }
    }, [storageKey, moduleKey, userId]);

    useEffect(() => {
        if (!menuOpen) return;
        const closeOutside = (event: PointerEvent) => {
            if (event.target instanceof Node && !controlRef.current?.contains(event.target)) setMenuOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setMenuOpen(false);
        };
        const closeForOtherOverlay = (event: Event) => {
            if ((event as CustomEvent<string>).detail !== "saved-views") setMenuOpen(false);
        };
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("keydown", closeOnEscape);
        window.addEventListener("sgos:overlay-open", closeForOtherOverlay);
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("keydown", closeOnEscape);
            window.removeEventListener("sgos:overlay-open", closeForOtherOverlay);
        };
    }, [menuOpen]);

    useEffect(() => {
        if (!modalOpen) return;
        const previousOverflow = document.body.style.overflow;
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        document.body.style.overflow = "hidden";
        const frame = window.requestAnimationFrame(() => nameInputRef.current?.focus());
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                setModalOpen(false);
                return;
            }
            if (event.key !== "Tab") return;
            const dialog = document.querySelector<HTMLElement>(".sgos-saved-views-modal");
            if (!dialog) return;
            const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )).filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true");
            if (focusable.length === 0) {
                event.preventDefault();
                dialog.focus();
                return;
            }
            const first = focusable[0]!;
            const last = focusable[focusable.length - 1]!;
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.cancelAnimationFrame(frame);
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", onKeyDown);
            if (previousFocus?.isConnected) previousFocus.focus();
            else triggerRef.current?.focus();
        };
    }, [modalOpen]);

    useEffect(() => {
        if (selected) setSelectedName(selected.name);
        else setSelectedName("");
        setConfirmingDelete(false);
    }, [selectedId, selected]);

    function persist(next: SavedView[], successMessage: string): boolean {
        if (!storageKey) {
            setMessage({ text: "Não foi possível identificar o usuário desta sessão.", error: true });
            return false;
        }
        try {
            window.localStorage.setItem(storageKey, JSON.stringify(next));
            setViews(next);
            setMessage({ text: successMessage, error: false });
            setStorageWarning("");
            return true;
        } catch {
            setMessage({ text: "Não foi possível salvar neste navegador. Verifique o espaço disponível e as permissões de armazenamento.", error: true });
            return false;
        }
    }

    function openManager() {
        setMenuOpen(false);
        setMessage(null);
        setNewName("");
        setSelectedId(views[0]?.id ?? "");
        setModalOpen(true);
        window.dispatchEvent(new CustomEvent("sgos:overlay-open", { detail: "saved-views" }));
    }

    function saveNew(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const name = newName.trim();
        if (!name) {
            setMessage({ text: "Informe um nome para a visualização.", error: true });
            nameInputRef.current?.focus();
            return;
        }
        if (name.length > MAX_NAME_LENGTH) {
            setMessage({ text: `O nome deve ter até ${MAX_NAME_LENGTH} caracteres.`, error: true });
            return;
        }
        if (views.some((view) => view.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) {
            setMessage({ text: "Já existe uma visualização com esse nome neste módulo.", error: true });
            return;
        }
        if (views.length >= MAX_VIEWS) {
            setMessage({ text: `O limite é de ${MAX_VIEWS} visualizações por módulo. Exclua uma visualização antes de criar outra.`, error: true });
            return;
        }
        const now = new Date().toISOString();
        const created: SavedView = {
            id: createId(),
            name,
            filters: cloneFilters(filters),
            createdAt: now,
            updatedAt: now,
        };
        if (persist([created, ...views], `Visualização “${name}” salva neste navegador.`)) {
            setNewName("");
            setSelectedId(created.id);
        }
    }

    function renameSelected() {
        if (!selected) return;
        const name = selectedName.trim();
        if (!name || name.length > MAX_NAME_LENGTH) {
            setMessage({ text: `Informe um nome de até ${MAX_NAME_LENGTH} caracteres.`, error: true });
            return;
        }
        if (views.some((view) => view.id !== selected.id && view.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) {
            setMessage({ text: "Já existe uma visualização com esse nome neste módulo.", error: true });
            return;
        }
        persist(views.map((view) => view.id === selected.id ? { ...view, name, updatedAt: new Date().toISOString() } : view), "Nome da visualização atualizado.");
    }

    function updateSelected() {
        if (!selected) return;
        persist(views.map((view) => view.id === selected.id
            ? { ...view, filters: cloneFilters(filters), updatedAt: new Date().toISOString() }
            : view), `Filtros da visualização “${selected.name}” atualizados.`);
    }

    function deleteSelected() {
        if (!selected) return;
        const next = views.filter((view) => view.id !== selected.id);
        if (persist(next, `Visualização “${selected.name}” excluída.`)) {
            setSelectedId(next[0]?.id ?? "");
            setConfirmingDelete(false);
        }
    }

    function apply(view: SavedView) {
        onApply(cloneFilters(view.filters));
        setMenuOpen(false);
    }

    if (!storageKey) return null;

    return (
        <>
            <div className="sgos-saved-views-control" ref={controlRef}>
                <button
                    type="button"
                    ref={triggerRef}
                    className="gestec-notification-fab sgos-saved-views-fab"
                    aria-label={`Abrir visualizações salvas de ${moduleLabel}`}
                    title={`Visualizações salvas · ${moduleLabel}`}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => {
                        if (!menuOpen) window.dispatchEvent(new CustomEvent("sgos:overlay-open", { detail: "saved-views" }));
                        setMenuOpen((open) => !open);
                    }}
                >
                    <EyeIcon />
                    <span className="gestec-notification-fab-pulse" />
                </button>
                {menuOpen && (
                    <div className="sgos-saved-views-dropdown" role="menu" aria-label={`Visualizações salvas de ${moduleLabel}`}>
                        <strong>Visualizações · {moduleLabel}</strong>
                        {views.length === 0 ? (
                            <p>Nenhuma visualização salva neste módulo.</p>
                        ) : views.map((view) => (
                            <button key={view.id} type="button" role="menuitem" onClick={() => apply(view)}>
                                <span>{view.name}</span>
                                <small>Aplicar</small>
                            </button>
                        ))}
                        <button type="button" className="sgos-saved-views-manage" onClick={openManager}>
                            Gerenciar visualizações…
                        </button>
                    </div>
                )}
            </div>

            {modalOpen && (
                <div className="projeto-modal-overlay sgos-saved-views-overlay" onPointerDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
                    <section className="projeto-modal projeto-form-modal sgos-saved-views-modal" role="dialog" aria-modal="true" aria-labelledby="sgos-saved-views-title">
                        <header className="projeto-modal-header">
                            <div>
                                <span className="projetos-eyebrow">PREFERÊNCIAS · {moduleLabel.toLocaleUpperCase("pt-BR")}</span>
                                <h2 id="sgos-saved-views-title">Visualizações salvas</h2>
                                <p>Salve e reutilize os filtros desta listagem.</p>
                            </div>
                            <button type="button" className="projeto-modal-close" aria-label="Fechar gerenciamento de visualizações" onClick={() => setModalOpen(false)}>×</button>
                        </header>

                        <form className="sgos-saved-views-create" onSubmit={saveNew}>
                            <div className="projeto-field">
                                <label htmlFor="sgos-saved-view-new-name">Nova visualização</label>
                                <input ref={nameInputRef} id="sgos-saved-view-new-name" type="text" value={newName} maxLength={MAX_NAME_LENGTH} onChange={(event) => setNewName(event.target.value)} placeholder="Ex.: Pendentes desta semana" />
                            </div>
                            <button type="submit" className="projeto-btn-primary">Salvar filtros atuais</button>
                        </form>

                        <div className="sgos-saved-views-manager">
                            <div className="sgos-saved-views-list-section">
                                <div className="sgos-saved-views-section-heading">
                                    <h3>Minhas visualizações</h3>
                                    <span>{views.length}/{MAX_VIEWS}</span>
                                </div>
                                {views.length === 0 ? (
                                    <p className="sgos-saved-views-empty">Você ainda não salvou visualizações neste módulo.</p>
                                ) : (
                                    <div className="sgos-saved-views-list" role="listbox" aria-label="Selecionar visualização para gerenciar">
                                        {views.map((view) => (
                                            <button key={view.id} type="button" role="option" aria-selected={selectedId === view.id} className={selectedId === view.id ? "is-selected" : ""} onClick={() => setSelectedId(view.id)}>
                                                <span>{view.name}</span>
                                                <small>{formatUpdatedAt(view.updatedAt)}</small>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {selected && (
                                <div className="sgos-saved-views-selected">
                                    <div className="projeto-field">
                                        <label htmlFor="sgos-saved-view-edit-name">Nome da visualização selecionada</label>
                                        <input id="sgos-saved-view-edit-name" type="text" value={selectedName} maxLength={MAX_NAME_LENGTH} onChange={(event) => setSelectedName(event.target.value)} />
                                    </div>
                                    <div className="sgos-saved-views-actions">
                                        <button type="button" className="projeto-btn-secondary" onClick={renameSelected}>Renomear</button>
                                        <button type="button" className="projeto-btn-primary" onClick={updateSelected}>Atualizar com filtros atuais</button>
                                        {!confirmingDelete ? (
                                            <button type="button" className="sgos-saved-views-delete" onClick={() => setConfirmingDelete(true)}>Excluir</button>
                                        ) : (
                                            <div className="sgos-saved-views-confirm-delete" role="group" aria-label="Confirmar exclusão">
                                                <span>Excluir esta visualização?</span>
                                                <button type="button" onClick={() => setConfirmingDelete(false)}>Cancelar</button>
                                                <button type="button" onClick={deleteSelected}>Confirmar exclusão</button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {(storageWarning || message) && <p className={`sgos-saved-views-message${message?.error || storageWarning ? " is-error" : ""}`} role={message?.error || storageWarning ? "alert" : "status"}>{storageWarning || message?.text}</p>}
                        <footer className="projeto-modal-actions">
                            <span className="sgos-saved-views-local-note">Visualizações pessoais, armazenadas somente neste navegador.</span>
                            <button type="button" className="projeto-btn-secondary" onClick={() => setModalOpen(false)}>Fechar</button>
                        </footer>
                    </section>
                </div>
            )}
        </>
    );
}
