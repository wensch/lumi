# Lumi na Play Store

Rascunho de 30/12/2026. Nada foi enviado à loja. O nome e o ícone ainda dependem da decisão final. Se mudarem, a ficha e as imagens também mudam.

## Ficha em português (pt-BR)

**Nome (até 30):** Lumi: devocional diário

**Descrição curta (até 80):** Um momento com a Bíblia por dia, com um cordeirinho que torce por você.

**Descrição completa (até 4.000):**

Você quer ter um tempo diário com Deus, mas a rotina engole? O Lumi ajuda você a manter esse momento, um dia de cada vez.

Abra o app, leia um versículo, um texto curto e escreva o que ficou com você. Leva poucos minutos. O Lumi, um cordeirinho de fone de ouvido, comemora cada passo.

O que você encontra:

• Devocional do dia: curto, claro e baseado na Bíblia. Dá para ouvir também.
• Sequência com Folga: perdeu um dia? A Folga guardada cobre a falta, sem culpa.
• Planos de leitura: séries de 6 a 30 dias sobre descanso, ansiedade, recomeço, gratidão e outros temas. Você também pode criar o seu.
• Desafios: metas curtas para fazer sozinho ou com amigos, sem ranking.
• Círculos: compartilhe pedidos de oração e ore por quem você ama, só entre convidados.
• Guarda-roupa do Lumi: novos itens conforme você caminha.
• Dúvidas sobre o texto: pergunte à inteligência artificial sobre a passagem do dia. Ela explica o texto e não substitui sua igreja nem seu pastor.

Suas reflexões são só suas: ninguém mais as vê no app, e elas não vão para a inteligência artificial.

O Lumi é gratuito e não tem anúncios.

## Ficha em inglês (en-US)

Revise antes de usar, junto com a tradução do app.

**Name:** Lumi: Daily Devotional

**Short description:** One moment with the Bible a day, with a little lamb cheering you on.

**Full description:**

You want daily time with God, but life gets in the way? Lumi helps you keep that moment, one day at a time.

Open the app, read a verse and a short text, and write down what stayed with you. It takes a few minutes. Lumi, a little lamb with headphones, celebrates every step.

What you will find:

• Daily devotional: short, clear and based on the Bible. You can listen to it too.
• Streak with Rest days: missed a day? A saved Rest day covers it, no guilt.
• Reading plans: 6 to 30 day series on rest, anxiety, starting over, gratitude and more. You can also create your own.
• Challenges: short goals to do alone or with friends, no ranking.
• Circles: share prayer requests and pray for people you love, by invitation only.
• Lumi's wardrobe: new items as you go.
• Questions about the text: ask artificial intelligence about today's passage. It explains the text and does not replace your church or your pastor.

Your reflections are yours alone: no one else sees them in the app, and they are not sent to artificial intelligence.

Lumi is free and has no ads.

## Dados da ficha

- Categoria: Estilo de vida
- E-mail de contato: o mesmo da política de privacidade (fica público na loja)
- Política de privacidade: https://lumi.mawen.app/privacidade/
- Anúncios: não. Compras no app: não.

## Imagens (`docs/loja/imagens`)

- `icone-512.png`: ícone atual em 512 x 512.
- `pt-destaque-1024x500.png` e `en-destaque-1024x500.png`: imagem de destaque.
- `pt-1` a `pt-6` e `en-1` a `en-6`: capturas de 1080 x 1920. São as telas reais do app na versão web, com uma conta e pessoas fictícias. Antes de publicar, compare com o app no celular.

## Formulário "Segurança dos dados"

Rascunho a partir da política de privacidade e do código. Confira no Play Console, porque as perguntas mudam.

- Coleta dados: sim. Criptografia em trânsito: sim. Dá para pedir exclusão: sim, no app e por e-mail.
- Vende dados ou usa para publicidade: não.

| Dado | Para quê | Obrigatório |
| --- | --- | --- |
| Nome escolhido e e-mail | conta e funcionamento | sim |
| Nome e e-mail do responsável | consentimento, só para crianças | só para crianças |
| Reflexões | funcionamento | não |
| Pedidos de oração | funcionamento (círculos) | não |
| Pergunta à inteligência artificial | funcionamento; processada pelo Google | não |
| Interações no app | funcionamento e análise | sim |
| Relatório de erros | análise, sem identificar a pessoa | sim |
| Identificador para avisos | notificações dos círculos | não |

Faixa etária também é coletada. Crenças religiosas: o uso do app e os pedidos de oração podem revelar a religião da pessoa. Vale marcar "Crenças políticas ou religiosas".

Exclusão de conta: a loja pede também um endereço na web. A política explica como pedir por e-mail (seção 5): https://lumi.mawen.app/privacidade/

## O que a loja exige e ainda falta

1. **Site no ar: feito em 30/12/2026.** Política em https://lumi.mawen.app/privacidade/ (inglês em /privacy/) e termos em https://lumi.mawen.app/termos/ (inglês em /terms/). A pasta `site/` é publicada na Vercel à mão; push não publica.
2. **Bloquear e denunciar pessoas: pronto no código.** Nos círculos e nos desafios com amigos, como pede a [regra de conteúdo de usuários](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en). Falta aplicar a migration 00040 no banco e testar no celular.
3. **Recursos para crianças.** Decidido em 30/12/2026: o app sai com a faixa "Criança". A [política para famílias](https://support.google.com/googleplay/android-developer/answer/9893335?hl=en) então exige, antes do lançamento, lembrete de segurança online e controle de um adulto sobre os recursos sociais. Pronto no código (migration 00040): PIN do responsável, três chaves que começam desligadas e aviso de segurança antes do primeiro uso. Falta aplicar no banco e testar no celular. No Play Console, declare as faixas etárias atendidas e os recursos sociais na classificação de conteúdo.
4. **Inteligência artificial e menores.** Os [termos do Gemini](https://ai.google.dev/gemini-api/terms) não permitem uso em app que menores de 18 anos provavelmente acessam. Decisão pendente: desligar a pergunta à IA na primeira versão.
5. **Pacote de loja (AAB) com chave própria.** O build atual é um APK assinado com a chave de teste. A versão da loja deve ser gerada **sem** `EXPO_PUBLIC_BUILD_NUMBER`: assim o aviso de "baixar nova versão" pelo GitHub some, porque na loja só a Play Store pode atualizar o app.
6. **Nome do pacote.** `com.lumi.app` não pode mudar depois de publicado. Confirme no Play Console se está livre antes de fechar o nome.
7. **Conta e teste.** Conta pessoal nova precisa de [12 testadores por 14 dias seguidos](https://support.google.com/googleplay/android-developer/answer/14151465) antes de ir para produção.

O app já compila para o Android 16 (API 36), [exigido para apps novos](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) desde 31/08/2026.

## Chave do Firebase

A chave em `google-services.json` é pública por natureza, mas deve funcionar só no app do Lumi. Isso é feito no Google Cloud, com a sua conta:

1. Abra <https://console.cloud.google.com/apis/credentials?project=lumi-mw>.
2. Toque em "Android key (auto created by Firebase)".
3. Em "Application restrictions", escolha "Android apps" e adicione o pacote `com.lumi.app` com o SHA-1 do certificado. O SHA-1 aparece no passo "Show signing certificate" do workflow Build APK.
4. Em "API restrictions", mantenha pelo menos "Firebase Installations API" e "FCM Registration API", que os [avisos usam](https://firebase.google.com/docs/projects/api-keys).
5. Salve e teste um aviso do círculo no celular.
6. Quando o app estiver no Play Console, adicione também o SHA-1 da "chave de assinatura do app" que a loja mostra. Sem ele, os avisos param na versão da loja.
