import { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { getStoredUser } from "../services/auth";
import { publishToast } from "../services/feedbackEvents";

export default function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
    const usuario = getStoredUser();
    const permitido = Boolean(usuario?.tipo && roles.includes(usuario.tipo));

    useEffect(() => {
        if (!permitido) {
            publishToast({
                title: "Acesso não permitido",
                message: "Você não tem acesso a esta página. Você foi direcionado ao Dashboard.",
                variant: "warning",
                duration: 6500,
            });
        }
    }, [permitido]);

    return permitido ? <>{children}</> : <Navigate to="/home" replace />;
}
