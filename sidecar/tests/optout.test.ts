import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assinarOptOut, verificarOptOut } from "../src/lib/optout.js";

describe("token de opt-out", () => {
  it("assina e verifica o negocioId", () => {
    process.env.APP_SECRET = "segredo-de-teste-123";
    const token = assinarOptOut("cm123abc");
    assert.match(token, /^cm123abc\.[A-Za-z0-9_-]{32}$/);
    assert.equal(verificarOptOut(token), "cm123abc");
  });

  it("recusa token adulterado", () => {
    process.env.APP_SECRET = "segredo-de-teste-123";
    const token = assinarOptOut("cm123abc");
    assert.equal(verificarOptOut(`${token}x`), null);
    assert.equal(verificarOptOut("cm123abc.assinatura-errada"), null);
  });
});
