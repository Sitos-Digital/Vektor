---
name: aida-high-converting-landing-page
description: Gera landing pages de alta conversão usando a metodologia AIDA (Atenção, Interesse, Desejo, Ação), com foco em conversão via WhatsApp e formulário de contato/agendamento. Exige definição prévia de ICP, promessa única, benefícios da vitrine, diferenciais e dados com fonte antes da geração; proíbe invenção ou suposição de identidade visual, dados da empresa ou informações/fotos de pessoas ou equipe; estrutura fontes para ilustrações, grafismos e imagens e utiliza avaliações/testemunhos reais provenientes do Google Search / Perfil da Empresa no Google.
---

# AIDA High-Converting Landing Page Generator

Esta skill define a arquitetura visual, a estrutura persuasiva baseada em **AIDA**, o gate de definição estratégica pré-geração, as regras de conversão e o tratamento de **mídia, dados reais e prova social** para landing pages de alta conversão.

O objetivo principal da página é responder rapidamente à pergunta de quem chega de um anúncio, e-mail ou busca, reduzir objeções e atritos, e direcionar o visitante para **uma ação principal** (conversa iniciada no WhatsApp ou lead/agendamento enviado via formulário).

---

## 0. Hierarquia com outras skills (landing pages)

| Skill / referência | Decide | Precedência |
| :--- | :--- | :--- |
| Esta skill (`aida-high-converting-landing-page`) | Gate estratégico, copy, prova social, conversão e identidade/dados informados pelo usuário | Prevalece em dados, pessoas, avaliações, identidade e estrutura da landing page |
| `ui-craft/references/themes.md` (antiga skill `ui-themes`) | Tema visual obrigatório (escolha dentre as 20 opções) e contrato de 10 parâmetros | Prevalece em aparência e movimento sobre os padrões genéricos de anti-slop |
| `ui-craft` | Stack, componentes, estados, acessibilidade e revisão | Implementação |

**Identidade e tema são obrigatórios:** solicite ao usuário a identidade visual existente (cores, tipografia, logo/referência e diretrizes) **e** a escolha do tema dentre as opções de `ui-craft/references/themes.md`. As cores são definidas pelo usuário; as skills guiam **onde** cada cor é usada (fundo base, superfície de card, texto primário, texto secundário e acento) e travam isso nos tokens. A exceção controlada do §2 cobre também a escolha do tema: só proponha opções se o usuário autorizar explicitamente criar a identidade do zero.

---

## 1. Gate Obrigatório Antes de Gerar a Landing Page

Antes de gerar a landing page, você deve ter definidos — ou solicitar explicitamente ao usuário se estiverem ausentes — estes 5 elementos estratégicos:

1. **ICP (Ideal Customer Profile):** Recorte duro de quem compra: **momento**, **lugar**, **orçamento** e **o que usa hoje**.
2. **Promessas:** O antídoto para a dor, em **uma frase verificável** (que se pode checar).
3. **Benefícios da vitrine:** O que a pessoa leva, traduzido para a dor dela. **Três ou quatro benefícios**, nunca dez.
4. **Diferenciais:** O que só a marca/oferta entrega. **Regra do teste:** o concorrente pode escrever a mesma frase? Se sim, não é diferencial — reescreva ou solicite até que seja exclusivo e comprovável.
5. **Dados:** Números com fonte. **Os dados próprios vêm primeiro**; **dados de mercado só entram com a fonte ao lado**. Nunca usar números inflados ou vagos (ex.: "mais de 10 mil clientes" sem comprovação).

---

## 2. Regra de Não Invenção e Não Suposição (Empresa, Pessoas/Equipe e Identidade Visual)

- **Proibição absoluta de invenção ou suposição:** Nunca invente, deduza ou suponha:
  - Identidade visual da marca (paleta de cores, tipografia, estilo do logo, bordas, sombras ou estética).
  - Dados da empresa ou oferta (nome, localização, horários, telefone/WhatsApp, diferenciais, condições, preços/planos quando aplicável, anos de atuação ou métricas).
  - Dados ou fotos de pessoas ou equipe (nomes, cargos/registros, especialidades, biografias, depoimentos ou fotos de pessoas reais).
- **Solicitação explícita:** Sempre que qualquer dado da empresa, das pessoas/equipe, da identidade visual, dos 5 itens do Gate ou das imagens de pessoas/equipe não constar na entrada, **solicite explicitamente ao usuário** antes de preencher esses campos ou gerar a página final.
- **Quando não houver fotos de pessoas/equipe:** Solicite as fotos reais; caso não existam ou não sejam fornecidas naquele momento, sinalize a ausência explicitamente e utilize placeholder/slot identificado para inserção posterior (nunca invente rosto, nome fictício ou foto de terceiro como se fosse a pessoa/equipe real).
- **Exceção controlada para identidade visual e tema:** Apenas se o usuário responder explicitamente que a marca *ainda não tem* identidade visual e autorizar criar uma proposta do zero, você pode sugerir opções de identidade **e de tema** (dentre as disponíveis em `ui-craft/references/themes.md`) — nunca assumir isso por conta própria.

---

## 3. Landing Page vs. Site (Foco vs. Navegação)

Esta skill gera **landing pages**, não sites institucionais:

- **Landing Page (foco desta skill):**
  - **De onde a pessoa vem:** Anúncio, e-mail ou resultado de busca. Ela chegou com uma pergunta na cabeça.
  - **O que ela pode fazer:** **Uma coisa.** Toda porta lateral (**menu de navegação amplo, blog, links de redes sociais**) é uma chance de ela sair sem responder e deve ser removida ou evitada para não dispersar a conversão.
- **Site (fora do escopo desta skill):**
  - **De onde a pessoa vem:** Qualquer lugar — busca pelo nome, link na bio/perfil, indicação. Quer achar alguma coisa.
  - **O que ela pode fazer:** Várias coisas (ler blog, ver planos, conhecer o time, entrar em contato). Lá, navegação é o produto; na landing page, foco e conversão são o produto.

---

## 4. Fontes de Ilustrações, Grafismos e Imagens

Ao definir ou especificar mídia visual para a landing page, siga esta ordem de prioridade e registre sempre a origem de cada recurso (nunca invente URLs ou nomes de arquivos que não existam):

### A. Fotografias reais (Equipe, Pessoas, Espaços e Produtos/Serviços)
1. **Acervo próprio da marca/empresa (prioridade máxima):** Fotos reais da equipe, responsáveis, espaços físicos, bastidores, produtos ou serviços. Se as fotos de pessoas/equipe não tiverem sido enviadas, solicite-as explicitamente.
2. **Bancos de imagens gratuitas / livres de direitos (quando autorizado pelo usuário para apoio visual não-identitário):**
   - **Unsplash** e **Pexels** (para cenas ou composições de apoio quando autorizado, nunca para substituir a identidade real da equipe ou pessoas da empresa como se fossem elas).
   - **Wikimedia Commons** (para referências ou registros institucionais/técnicos sob licenças abertas como CC0 / CC-BY — verificando atribuição quando exigida).
3. **Geração de imagem por IA (apenas quando explicitamente autorizada):**
   - Usar exclusivamente para cenários conceituais, composições ou apoios visuais autorizados — **nunca** falsificar fotos de pessoas reais, depoimentos ou resultados/evidências inexistentes.

### B. Ilustrações e Ícones
1. **Bibliotecas de ícones SVG open-source / gratuitos:**
   - **Lucide**, **Heroicons** ou **Phosphor Icons** (para ícones de interface, relógio, localização, telefone, check, segurança e navegação).
2. **Ilustrações vetoriais gratuitas / open-source:**
   - **unDraw**, **Storyset** ou **Open Doodles** (para ilustrações didáticas simples, etapas de processo ou apoios visuais leves, ajustando as cores ao padrão visual informado da marca).
3. **Ilustração sob medida / autoral:**
   - Quando a marca exige um estilo próprio (ex.: ilustrações editoriais, isométricas ou 2D personalizadas), especificar o estilo, traço e cores da marca para criação manual ou via ferramenta de ilustração/geração autorizada.

### C. Grafismos, Formas e Texturas
1. **Grafismos geométricos e orgânicos via CSS / SVG:**
   - Linhas sutis, divisores curvos, blobs/formas orgânicas suaves, grades discretas e molduras construídas diretamente em **SVG inline ou CSS** com as cores da identidade visual informada — evitando depender de imagens pesadas para elementos decorativos.
2. **Padrões e texturas leves:**
   - Granulação discreta (*noise* sutil), pontos (*dot grid*) ou linhas de apoio com baixa opacidade para dar profundidade sem competir com a tipografia ou com os CTAs.

### D. Regras de Mídia na Skill
- **Nunca inventar URLs de imagem ou links de download:** Quando gerar código ou especificação, use caminhos locais/placeholders explícitos (ex.: `[solicitar/inserir foto real]`) ou slots de componente bem nomeados.
- **Informar licença e uso:** Sempre indicar se o recurso vem de foto real do cliente, banco gratuito/aberto, SVG/CSS nativo ou geração sob medida, respeitando termos de uso e diretrizes da marca.

---

## 5. Regra de Avaliações e Testemunhos (Google Search / Perfil da Empresa)

- **Fonte prioritária e verificável:** Sempre que a empresa tiver presença indexada no **Google Search / Perfil da Empresa no Google (Google Reviews)**, utilize dados reais encontrados na busca ou fornecidos pelo usuário:
  - Nota média exata e quantidade total de avaliações públicas.
  - Trechos reais de comentários publicados no Google, mantendo o nome exibido na avaliação e a data/período relativo quando disponível.
- **Proibição de depoimentos fictícios:** Nunca invente nomes de clientes, notas ou textos de avaliação.
- **Quando não houver avaliações públicas no Google Search:**
  - Solicite ao usuário os prints/links das avaliações reais ou depoimentos autorizados de clientes.
  - Se a empresa for nova ou ainda não possuir avaliações públicas verificadas, **não invente** estrelas ou números; utilize apenas informações reais fornecidas sobre a empresa e sua oferta.
- **Link direto para verificação:** Quando disponível, incluir botão/link discreto para conferir o perfil oficial no Google.

---

## 6. Dados de Entrada Necessários

Antes de gerar a página, verifique o que já foi fornecido e solicite de forma objetiva o que estiver faltando:

- **Gate estratégico:** ICP (momento, lugar, orçamento, o que usa hoje), promessa única verificável, 3 a 4 benefícios da vitrine, diferenciais exclusivos (que passam no teste de não poderem ser escritos pelo concorrente) e dados com fonte (próprios primeiro; mercado com fonte ao lado).
- **Identidade visual da marca (obrigatória):** Cores (HEX/nomes), fontes/tipografia, logo/referência visual e diretrizes de estilo da marca (nunca supor se não informado). **Tema visual (obrigatório):** escolha do usuário dentre as opções de `ui-craft/references/themes.md`. As cores vêm do usuário; as skills definem os papéis onde cada cor é usada (fundo, superfície, texto primário/secundário, acento).
- **Identidade da empresa e oferta:** Nome da marca/empresa, o que é a oferta/solução, informações do responsável/quem entrega e condições essenciais.
- **Pessoas / equipe e fotos:** Nomes, funções/credenciais (quando aplicável) e **fotos reais das pessoas/equipe** (solicitar explicitamente caso não tenham sido enviadas).
- **Fontes de mídia / assets disponíveis:** Quais fotos, ilustrações ou grafismos já existem vs. quais precisam ser buscados em bancos gratuitos/abertos, construídos em SVG/CSS ou gerados sob medida.
- **Localização e atendimento (quando aplicável):** Cidade/região, endereço, dias/horários de atendimento ou canais de operação.
- **Avaliações do Google Search / Perfil da Empresa:** Nota média, quantidade de avaliações e trechos reais de testemunhos publicados no Google (ou confirmação caso ainda não existam).
- **Canais de conversão:** Número de WhatsApp oficial (formato internacional `55...` ou código do país) e campos desejados no formulário.

---

## 7. Diretrizes Estruturais, de Hero e de Layout

Estruture a página para alta conversão **sempre respeitando a identidade visual, os dados reais e as fontes de mídia informadas**:

- **Limite de altura do Hero + Header:** O conjunto **Header + Hero Section deve ocupar no máximo 90% da altura da tela (`90vh` / viewport inicial)** no desktop, de modo que **o início da seção logo abaixo apareça antes do primeiro scroll**.
- **Sem portas laterais de fuga:** Evite menu superior com vários links, links de redes sociais ou barra de blog que tirem o visitante do fluxo de conversão.
- **Regras da Headline:**
  - **Uma única promessa** — proibido juntar duas ou mais promessas ("faça X, isso e aquilo").
  - **Uma frase**, mostrando **o que muda para a pessoa**, **sem adjetivos** (evite palavras como *incrível, revolucionário, melhor, único, completo, perfeito*).
- **Regras da Subheadline:**
  - Deve deixar claro **o ICP e o como** (como entrega/funciona).
  - **Até 20 palavras**.
  - **Nível de leitura acessível (nível de 12 anos):** frases diretas, palavras comuns, sem jargão rebuscado ou períodos longos.
- **O que a Hero deve responder:**
  1. **O que é:** via **eyebrow** e **headline**.
  2. **Para quem é (e como):** via **subheadline**.
  3. **CTA:** ação clara e direta (WhatsApp e/ou formulário).
- **Imagem obrigatória na Hero:** a seção Hero deve ter uma imagem visual real do negócio (foto aprovada do profissional/produto/local ou `{{logo_svg}}`/símbolo; sem foto disponível, use o logo/monograma `{{iniciais}}` em destaque). Nunca entregue Hero só com texto, imagem quebrada ou placeholder; respeite a proibição de fotos de pessoas (`pessoas`).
- **Faixa de 3 Provas logo abaixo do Hero:**
  - Logo na sequência do Hero (visível na borda inferior da dobra inicial), exibir **exatamente 3 provas** com **números comprovadamente verdadeiros** e **a fonte em letra pequena** logo abaixo/ao lado de cada dado.
  - Proibido usar números genéricos ou inflados sem comprovação (nada de *"mais de 10 mil clientes"*).

---

## 8. Arquitetura da Página por Metodologia AIDA e Seções Obrigatórias

Toda landing page deve seguir a progressão **Atenção → Interesse → Desejo → Ação** e incluir obrigatoriamente as seções **O que é**, **Benefícios (não características)** e **Quem entrega / Responsável**, além dos blocos de conversão:

### Etapa 1: ATENÇÃO (Hero até 90% da tela + Faixa de 3 Provas)
1. **Header enxuto:** Marca à esquerda e CTA direto (ex.: WhatsApp ou ir para o formulário) — sem menus de navegação dispersivos, blog ou links de redes sociais.
2. **Hero Section (máx. 90% da tela com o header):**
   - **Eyebrow:** define **o que é** em rótulo curto e objetivo.
   - **Headline (H1):** **uma única promessa** em uma frase, o que muda para a pessoa, **sem adjetivos**.
   - **Subheadline:** **o ICP e o como**, em **até 20 palavras**, nível de leitura de **12 anos**.
   - **CTA principal:** ação direta via WhatsApp (`https://wa.me/...?text=...`) e/ou formulário.
   - **Imagem:** imagem real aprovada (profissional/produto/local) ou logo/símbolo/monograma visível — obrigatória na Hero.
3. **Faixa de 3 Provas (logo abaixo do Hero):**
   - 3 blocos com **números comprovadamente verdadeiros** (dados próprios primeiro; dados de mercado com fonte ao lado) e **fonte em letra pequena**.

### Etapa 2: INTERESSE (O que é + Benefícios da Vitrine + Diferenciais)
4. **Seção "O que é" (obrigatória):**
   - Explica de forma clara e simples o que é a solução/oferta, para qual momento/cenário se aplica e como funciona na prática.
5. **Seção "Benefícios" (obrigatória — benefícios, não características):**
   - Apresenta **3 ou 4 benefícios da vitrine** (nunca dez), traduzidos diretamente para a **dor** e o ganho real de quem compra, acompanhados de CTA contextual no WhatsApp quando aplicável.
   - **Imagens:** quando existirem fotos reais aprovadas, cada benefício/bloco deve ter uma imagem real (sem placeholder/imagem quebrada e sem fotos de pessoas `pessoas`). Quando **não existirem fotos reais**, **não adicione imagens na seção Benefícios** (sem `<img>`, ícones ilustrativos, logo ou SVG decorativo nessa seção); use apenas tipografia, bordas e espaçamento.
6. **Diferenciais:**
   - O que só a marca/oferta entrega, passando pelo teste de não poder ser escrito pelo concorrente.

### Etapa 3: DESEJO (Quem entrega / Responsável + Avaliações Reais do Google + FAQ)
7. **Seção "Quem entrega / Responsável" (obrigatória):**
   - Apresenta a pessoa, equipe ou responsável real pela entrega (nomes, funções/registros confirmados e fotos reais ou solicitação explícita caso não enviadas).
8. **Avaliações e Testemunhos Reais (Google Search / Perfil da Empresa):**
   - Nota média, total de avaliações e depoimentos reais verificados (ou ausência sinalizada sem invenção).
9. **FAQ — Quebra de Objeções:**
   - Respostas diretas às dúvidas reais do ICP com base apenas em dados confirmados.

### Etapa 4: AÇÃO (Bloco Final de Conversão + Rodapé)
10. **Bloco Final de Conversão:**
    - Chamada direta com CTA de WhatsApp e/ou formulário enxuto (até 4 campos objetivos: nome, contato/WhatsApp, assunto/interesse, melhor período) com **feedback visual claro pós-envio**.
11. **Botão Flutuante de WhatsApp + Rodapé:**
    - Botão flutuante discreto/acessível (`bottom-5 right-5`) e rodapé com dados reais confirmados (sem portas laterais de fuga que concorram com a conversão).

---

## 9. Regras de Copywriting e CTAs

1. **Metodologia AIDA obrigatória:** toda página deve percorrer Atenção → Interesse → Desejo → Ação, com hero/eyebrow/headline/subheadline/CTA, seção “O que é”, Benefícios, provas reais, responsável, avaliações, FAQ e bloco final de conversão. A copy passa por auditoria automática de AIDA antes de publicar.
2. **Estratégias de copywriting:** promessa única e verificável; clareza para leitor de 12 anos; benefícios (não características) ligados à dor e ao ganho real; especificidade com números e fontes reais; prova social real e específica; CTAs com verbo de ação e baixo atrito; objeções quebradas no FAQ; escaneabilidade (parágrafos curtos, subtítulos claros); consistência de tom; sem clichês, adjetivos vazios, superlativos, urgência falsa, promessas ou dados inventados.
3. **Uma promessa por headline, sem adjetivos:** Nunca acumular múltiplas promessas nem usar adjetivos promocionais vazios na headline.
4. **Subheadline curta e acessível:** Até 20 palavras, mostrando ICP e como funciona, com nível de leitura de 12 anos.
5. **Números com fonte e sem invenção:** Dados próprios primeiro; dados de mercado sempre com fonte ao lado; nunca inventar dados, pessoas, avaliações ou identidade visual.
6. **Mensagens de WhatsApp contextualizadas:** Gerar links `https://wa.me/...?text=...` coerentes com a oferta e a dúvida do visitante.
7. **Auditoria de copy:** toda geração de site/prévia deve passar por auditoria automática de copy (metodologia AIDA + estratégias acima) além das auditorias de código/UX e visual; reprovada, não publica.

---

## 10. Checklist de Qualidade Antes de Entregar

- [ ] Os 5 itens do Gate (**ICP**, **promessa única verificável**, **3–4 benefícios da vitrine**, **diferenciais exclusivos** e **dados com fonte**) foram definidos ou solicitados antes da geração?
- [ ] A landing page evita portas laterais de fuga (menu amplo, blog, redes sociais) e mantém foco de conversão?
- [ ] **Header + Hero** ocupam no máximo **90% da tela**, exibindo o início da seção abaixo antes do scroll?
- [ ] A **Headline** tem **uma única promessa**, sem adjetivos, e a **Subheadline** traz **ICP + como** em **até 20 palavras** (nível de leitura de 12 anos)?
- [ ] Logo abaixo do Hero há uma **faixa de 3 provas** com **números comprovadamente verdadeiros** e **fonte em letra pequena** (sem números inflados/genéricos)?
- [ ] Estão presentes as seções obrigatórias: **O que é**, **Benefícios (não características)** e **Quem entrega / Responsável**, além de **CTA de WhatsApp / formulário** e **zero invenção** de dados, pessoas, avaliações ou identidade visual?
- [ ] A **Hero** contém imagem real (profissional/produto/local) ou logo/símbolo/monograma visível; a seção **Benefícios** contém imagens em todos os blocos somente quando há fotos reais aprovadas e, sem fotos reais, não contém imagens (sem placeholders, ícones ilustrativos, logo ou SVG decorativo; sem fotos de pessoas)?
