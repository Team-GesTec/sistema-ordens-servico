import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { serviceEscopoOrdemServico } from "../src/services/serviceEscopoOrdemServico";

const gestor = { id: 1, tipo: "gestor" as const, departamento_id: 10 };
const tecnico = { id: 2, tipo: "tecnico" as const, departamento_id: 10 };
const analista = { id: 3, tipo: "analista" as const, departamento_id: 10 };

const atribuidaAoTecnico = { responsavel_id: 2, departamento_id: 20, ativo: true };
const naoAtribuidaMesmoDepto = { responsavel_id: null, departamento_id: 10, ativo: true };
const atribuidaOutroTecnico = { responsavel_id: 4, departamento_id: 10, ativo: true };
const inativa = { responsavel_id: 2, departamento_id: 10, ativo: false };
const outroDepartamento = { responsavel_id: null, departamento_id: 30, ativo: true };

describe("serviceEscopoOrdemServico", () => {
    it("gestor pode consultar qualquer O.S.", () => {
        assert.equal(serviceEscopoOrdemServico.podeVer(gestor, outroDepartamento), true);
    });
    it("técnico pode consultar O.S. atribuída a si mesmo", () => {
        assert.equal(serviceEscopoOrdemServico.podeVer(tecnico, atribuidaAoTecnico), true);
    });
    it("técnico pode consultar O.S. não atribuída do próprio departamento", () => {
        assert.equal(serviceEscopoOrdemServico.podeVer(tecnico, naoAtribuidaMesmoDepto), true);
    });
    it("técnico não pode consultar O.S. atribuída a outra pessoa", () => {
        assert.equal(serviceEscopoOrdemServico.podeVer(tecnico, atribuidaOutroTecnico), false);
    });
    it("técnico não pode consultar O.S. inativa", () => {
        assert.equal(serviceEscopoOrdemServico.podeVer(tecnico, inativa), false);
    });
    it("analista consulta O.S. do próprio departamento", () => {
        assert.equal(serviceEscopoOrdemServico.podeVer(analista, naoAtribuidaMesmoDepto), true);
        assert.equal(serviceEscopoOrdemServico.podeVer(analista, outroDepartamento), false);
    });
});
