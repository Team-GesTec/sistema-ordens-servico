import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import NotificationCenter from "../components/notifications/NotificationCenter";
import "../styles/filters.css";
import ToastViewport from "../components/feedback/ToastViewport";
import { useFeedback } from "../context/FeedbackContext";

function MainLayout() {
    const [darkMode, setDarkMode] = useState(false);
    const [menuMobileAberto, setMenuMobileAberto] = useState(false);
    const { toasts, dismissToast } = useFeedback();
    const location = useLocation();
    const botaoMenuRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        setMenuMobileAberto(false);
    }, [location.pathname]);

    useEffect(() => {
        if (!menuMobileAberto) return;
        const overflowAnterior = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const frame = window.requestAnimationFrame(() => {
            document.querySelector<HTMLElement>(".sidebar-mobile-close")?.focus();
        });
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setMenuMobileAberto(false);
                return;
            }
            if (event.key !== "Tab") return;
            const sidebar = document.getElementById("gestec-primary-sidebar");
            if (!sidebar) return;
            const focusable = Array.from(sidebar.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )).filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true");
            if (focusable.length === 0) {
                event.preventDefault();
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
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.cancelAnimationFrame(frame);
            document.body.style.overflow = overflowAnterior;
            window.removeEventListener("keydown", handleKeyDown);
            botaoMenuRef.current?.focus();
        };
    }, [menuMobileAberto]);

    return (
        <div className={`gestec-app${darkMode ? " dark-mode" : ""}`}>
            <button
                ref={botaoMenuRef}
                type="button"
                className="gestec-mobile-menu-trigger"
                aria-label={menuMobileAberto ? "Fechar menu" : "Abrir menu"}
                aria-expanded={menuMobileAberto}
                aria-controls="gestec-primary-sidebar"
                onClick={() => setMenuMobileAberto((aberto) => !aberto)}
            >
                <span aria-hidden="true">☰</span>
            </button>
            {menuMobileAberto && (
                <button
                    type="button"
                    className="gestec-mobile-sidebar-backdrop"
                    aria-label="Fechar menu de navegação"
                    onClick={() => setMenuMobileAberto(false)}
                />
            )}
            <Sidebar
                darkMode={darkMode}
                setDarkMode={setDarkMode}
                mobileOpen={menuMobileAberto}
                onCloseMobile={() => setMenuMobileAberto(false)}
            />
            <div className="app-workspace">
                <Outlet />
            </div>
            <NotificationCenter />
            <ToastViewport toasts={toasts} onDismiss={dismissToast} />
        </div>
    );
}

export default MainLayout;
