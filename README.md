# NEW YEAR INFERNO

React + TypeScript event-ticketing platform for New Year Inferno.

## Live deployment

- Frontend: https://inferno.dhanushags01.workers.dev
- API: Neon Function api on the production branch
- Sanity project: v8a53peq, dataset production

## Features

- Public event landing page and responsive ticket selection
- Customer checkout details: name, email, mobile, gender, date of birth, city
- Razorpay order creation and signed webhook handling
- Unique ticket numbers and QR-coded PDF tickets
- Resend email delivery with PDF attachment
- /admin event control surface
- /staff ticket validation surface
- Sanity schemas for editable event and ticket-type content
- Neon Postgres tables for events, tickets, orders, and staff roles

## Local development

Run npm install and npm run dev from the project root.

The API is deployed as a Neon Function. Set VITE_API_URL for a local frontend pointing at the deployed API.

The Sanity Studio source is in studio/. Run npm install and npm run dev inside that folder after authenticating with Sanity CLI.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
