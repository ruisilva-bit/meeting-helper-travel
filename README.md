# Meeting Helper — Clima e Voos

Aplicação estática, sem dependências. Localmente: `npm run serve` (http://localhost:5173). Testes: `npm test`.

## Deploy no Coolify

1. **New Resource** → este repositório e o branch a publicar.
2. **Build Pack**: `Dockerfile` (recomendado). `Nixpacks`, o predefinido, também funciona (`npm start`).
3. **Ports Exposes**: `3000`.
4. Em **Domains**, indicar o domínio e fazer **Deploy**.

Para publicar a cada push: ligar o repositório através de uma GitHub App do Coolify e manter **Auto Deploy** ativo.
Não são necessárias variáveis de ambiente.
