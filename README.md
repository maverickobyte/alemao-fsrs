# Alemão FSRS

App pessoal de flashcards de alemão com repetição espaçada **FSRS** (via [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), MIT). PWA instalável no iPhone, funciona offline, sem servidor e sem conta. Os dados ficam só no aparelho.

## Publicar no GitHub Pages (uma vez)

1. Crie um repositório vazio no GitHub, por exemplo `alemao-fsrs`.
   - O GitHub Pages grátis exige repositório **público**. Isso expõe só o código do app (e as cartas iniciais). Os seus dados de estudo nunca saem do iPhone.
2. Nesta pasta, rode:

```powershell
git init -b main
git add .
git commit -m "Alemão FSRS"
git remote add origin https://github.com/SEU_USUARIO/alemao-fsrs.git
git push -u origin main
```

3. No GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save**.
4. Depois de 1–2 minutos o app fica em `https://SEU_USUARIO.github.io/alemao-fsrs/`.

## Instalar no iPhone

1. Abra o link no **Safari**.
2. Toque em **Compartilhar → Adicionar à Tela de Início**.
3. Abra pelo ícone. Use sempre por ele (não pelo Safari) para o iOS tratar como app instalado.
4. Em **Ajustes → Exportar**, faça backup de vez em quando e guarde no iCloud/Arquivos.

## Atualizar o app

Depois de mudar arquivos, aumente `VERSION` em `sw.js` (por exemplo `v2`), faça commit e `git push`. O iPhone pega a versão nova na próxima abertura (às vezes só na segunda).

## Estrutura

- `index.html`, `style.css`, `app.js`: o app
- `seed.js`: cartas iniciais (edite à vontade)
- `sw.js`, `manifest.webmanifest`, `icons/`: instalação e modo offline
- `vendor/ts-fsrs.umd.js`: algoritmo FSRS (licença em `vendor/ts-fsrs.LICENSE`)

## Visual

Tema "Bahnhof 1985": placas de estação, painel de partidas, bilhete e toques de Videotext, com modo claro, escuro ou automático (Ajustes → Tema). Fontes embutidas para funcionar offline: Barlow e Barlow Condensed (Jeremy Tribby) e VT323 (Peter Hull), ambas SIL Open Font License. Licenças em `fonts/OFL-*.txt`.
