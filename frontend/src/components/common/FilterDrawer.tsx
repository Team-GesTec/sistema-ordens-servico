import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface FilterDrawerProps {
    children: ReactNode;
    activeCount?: number;
    onClear?: () => void;
    clearLabel?: string;
    title?: string;
}

const EVENT_OVERLAY = "sgos:overlay-open";

export default function FilterDrawer({
    children,
    activeCount = 0,
    onClear,
    clearLabel = "Limpar filtros",
    title = "Filtros",
}: FilterDrawerProps) {
    const [aberto, setAberto] = useState(false);
    const tituloId = useId();
    const dialogRef = useRef<HTMLElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!aberto) return;
        const overflowAnterior = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const frame = window.requestAnimationFrame(() => {
            dialogRef.current?.querySelector<HTMLElement>(
                "button, input, select, textarea, [tabindex]:not([tabindex='-1'])",
            )?.focus();
        });

        function onKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setAberto(false);
                return;
            }
            if (event.key !== "Tab" || !dialogRef.current) return;
            const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>(
                "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
            )];
            if (focusables.length === 0) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        }
        function onOtherOverlay(event: Event) {
            if ((event as CustomEvent<string>).detail !== "filters") setAberto(false);
        }
        document.addEventListener("keydown", onKeyDown);
        window.addEventListener(EVENT_OVERLAY, onOtherOverlay);
        return () => {
            window.cancelAnimationFrame(frame);
            document.body.style.overflow = overflowAnterior;
            document.removeEventListener("keydown", onKeyDown);
            window.removeEventListener(EVENT_OVERLAY, onOtherOverlay);
            triggerRef.current?.focus();
        };
    }, [aberto]);

    function abrir() {
        window.dispatchEvent(new CustomEvent(EVENT_OVERLAY, { detail: "filters" }));
        setAberto(true);
    }

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                className="gestec-filter-trigger"
                onClick={abrir}
                aria-haspopup="dialog"
                aria-expanded={aberto}
            >
                <i className="fa-solid fa-sliders" aria-hidden="true" />
                <span>Filtros</span>
                {activeCount > 0 && <span className="gestec-filter-count">{activeCount}</span>}
            </button>
            {aberto && (
                <div
                    className="gestec-filter-overlay"
                    role="presentation"
                    onPointerDown={(event) => {
                        if (event.target === event.currentTarget) setAberto(false);
                    }}
                >
                    <aside ref={dialogRef} className="gestec-filter-drawer" role="dialog" aria-modal="true" aria-labelledby={tituloId}>
                        <header className="gestec-filter-drawer-header">
                            <div>
                                <span className="gestec-filter-eyebrow">PERSONALIZE A LISTA</span>
                                <h2 id={tituloId}>{title}</h2>
                                <p>Os resultados são atualizados automaticamente ao alterar os filtros.</p>
                            </div>
                            <button type="button" className="gestec-filter-close" onClick={() => setAberto(false)} aria-label="Fechar filtros">
                                <i className="fa-solid fa-xmark" aria-hidden="true" />
                            </button>
                        </header>
                        <div className="gestec-filter-drawer-content">{children}</div>
                        <footer className="gestec-filter-drawer-footer">
                            {onClear && <button type="button" className="gestec-filter-clear" onClick={onClear}>{clearLabel}</button>}
                        </footer>
                    </aside>
                </div>
            )}
        </>
    );
}
