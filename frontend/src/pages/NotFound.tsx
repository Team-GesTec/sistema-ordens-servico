import { Link } from "react-router-dom";

export default function NotFound() {
    return (
        <main className="sgos-not-found">
            <div className="sgos-not-found-card">
                <span className="sgos-not-found-code">404</span>
                <h1>Página não encontrada</h1>
                <p>O endereço informado não corresponde a uma página disponível no SGOS.</p>
                <Link to="/home" className="sgos-not-found-action">Voltar ao Dashboard</Link>
            </div>
        </main>
    );
}
