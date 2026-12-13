# vektor-gerador-site

Gere uma prévia de site para um negócio local sem inventar nada.

## Estrutura
- Header com nome, cidade e CTA de WhatsApp.
- Hero com uma frase concreta do negócio, sem promessa de resultado.
- Seções condicionais: serviços/procedimentos, sobre, localização, horários, Instagram e CTA final.
- CSS inline, responsivo a partir de 375 px, contraste AA, sem fontes externas obrigatórias.
- Use `{{nome}}`, `{{cidade}}`, `{{categoria}}`, `{{whatsapp}}`, `{{instagram}}`, `{{endereco}}`, `{{iniciais}}`, `{{logo_svg}}`, `{{foto_1}}`…`{{foto_4}}`.
- Se uma marcação vier vazia, a seção correspondente deve sumir; nunca renderize bloco vazio ou imagem quebrada.
- Sem logo/SVG confiável, use o monograma `{{iniciais}}`.

## Proibições
- Nunca invente depoimentos, prêmios, número de registro, especialidade, preço ou promoção.
- Nunca use foto de pessoa (`pessoas`) em prévia ou site.
- Não copie texto de outro site.
- Não inclua rastreadores, pixels ou requests externos além das imagens aprovadas.
- Não use `noindex` manualmente: o Faro já aplica na prévia.

## Contrato do nicho
Leia o JSON do contrato (`contracts/<nicho>.json`) e só mostre campos que existirem no lead ou no contrato. Se o contrato exigir um campo obrigatório e ele não existir, deixe a seção fora e registre a lacuna no log; não preencha com suposição.
