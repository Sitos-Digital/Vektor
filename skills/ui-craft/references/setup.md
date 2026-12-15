# Setup: React + Vite + Tailwind v4 + shadcn/ui + animação

Confira a documentação atual de cada ferramenta se algum comando falhar; versões mudam.

## 1. Projeto e Tailwind
```bash
npm create vite@latest meu-app -- --template react-ts
cd meu-app
npm install
npm install tailwindcss @tailwindcss/vite
npm install -D @types/node
```

`src/index.css` (substitua o conteúdo):
```css
@import "tailwindcss";
```

## 2. Alias `@/`
`vite.config.ts`:
```ts
import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
})
```

Em `tsconfig.json` **e** `tsconfig.app.json`, dentro de `compilerOptions`:
```json
"baseUrl": ".",
"paths": { "@/*": ["./src/*"] }
```

## 3. shadcn/ui
```bash
npx shadcn@latest init
npx shadcn@latest add button input card dialog sheet navigation-menu accordion
```
O `init` gera `components.json`, `lib/utils.ts` (`cn`) e as variáveis de tema em `src/index.css`.

## 4. Animação e scroll
```bash
npm install motion gsap @gsap/react lenis
```
- `motion` é o pacote atual do Framer Motion: `import { motion } from "motion/react"`. O pacote antigo `framer-motion` continua funcionando; mantenha o que o projeto já usa.
- GSAP e seus plugins (incluindo ScrollTrigger) são gratuitos e vêm no pacote `gsap`.
- Em `src/main.tsx`: `import "lenis/dist/lenis.css"`.

## 5. Estrutura de pastas
```
src/
├── components/
│   ├── ui/          # shadcn (gerado)
│   ├── blocks/      # seções (hero, pricing, footer…), vindas do shadcnblocks e adaptadas
│   └── …            # componentes próprios (smooth-scroll, reveal…)
├── lib/utils.ts
├── index.css        # tokens do tema
└── main.tsx
```

## 6. Tokens do tema (`src/index.css`)
Mantenha o bloco `:root`/`.dark` e o `@theme inline` gerados pelo shadcn, e acrescente tokens próprios:

```css
@import "tailwindcss";

:root {
  --radius: 0.5rem;
  --background: oklch(0.99 0.005 95);
  --foreground: oklch(0.2 0.02 260);
  --primary: oklch(0.55 0.18 145);
  --primary-foreground: oklch(0.98 0.01 145);
  /* …demais variáveis geradas pelo shadcn */
}

@theme {
  --spacing-section: 6rem;      /* py-section */
  --font-sans: "Geist Variable", ui-sans-serif, system-ui, sans-serif;
  --font-display: "Fraunces Variable", ui-serif, Georgia, serif;
  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
}
```
Para trocar o tema, altere `--radius`, as cores e `--spacing-section`. Os componentes e blocos já herdam.

Fontes: instale via `@fontsource-variable/<nome>` e importe no `main.tsx`, em vez de depender de CDN.

## 7. `index.html`
```html
<html lang="pt-BR">
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#ffffff" />
```
Defina `<title>` e `<meta name="description">` reais.
