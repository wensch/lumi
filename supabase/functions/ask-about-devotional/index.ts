// Lumi — pergunta à IA sobre o devocional: DESLIGADA para todos em 30/12/2026.
//
// Os termos do Gemini não permitem uso em app que menores de 18 anos provavelmente acessam. Esta resposta
// vale também para versões antigas do app, que ainda mostram o botão: nada é lido nem enviado ao Google.
// A versão com o Gemini está no histórico do git (commit e5c1f06), para religar com outro serviço.

Deno.serve(() =>
  Response.json({ error: 'Serviço indisponível no momento.', code: 'disabled' }, { status: 503 }),
);
