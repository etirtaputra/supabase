This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Document import with MIRA

The Inbox can send a supplier quote or a PO to MIRA (the Hermes agent) and turn her reading into an ICAPROC draft. Only the **owner** and **buy_admin** roles can use it. Sales never sees these imports, their files or supplier names.

### Environment variables (server only)

| Name | Value |
| --- | --- |
| `MIRA_API_URL` | `https://mira-api.srv1938892.hstgr.cloud/v1` |
| `MIRA_API_KEY` | MIRA's API key. The owner sets it. Never commit it, log it or paste it in chat. |

Set both in Vercel → project **supabase** → Settings → Environment Variables → Production (and Preview if you test there), then redeploy. Do **not** give them a `NEXT_PUBLIC_` prefix: the key must never reach the browser. Locally, put them in `.env.local`, which git ignores.

If a variable is missing, the import fails with a message that names the variable. MIRA has 120 seconds to answer.

### Database

Apply `migrations/inbox_mira_import.sql` before the code goes live. It adds the `reader`, `doc_type_requested`, `text_method` and `source_text` columns to `43.0_inbox_items`, the audit table `43.1_inbox_audit`, the `can_import_documents()` rule and the storage rules for the `mira/` folder.

### How to use it

1. Open **Inbox**. Find **Send to MIRA**.
2. Pick **Quote** or **PO**.
3. Choose a PDF, a photo, an Excel or CSV file, or paste the text.
4. Wait while MIRA reads it (up to two minutes). The review screen opens.
5. Check the draft next to the source file. Fields marked red block Save; amber ones need a look. Pick the supplier, our company and the catalogue item for each line if they did not match.
6. Press **Save as quote** or **Save as draft PO**. Nothing is written before this. A quote is saved as Open; a PO is saved as Draft under an Accepted quote. The Inbox row becomes Done and links to the deal.

How it works: the server pulls the text out of the file (OCR only for a PDF with no text layer, or a photo), sends it to MIRA with a read-only instruction, and checks her JSON. If the JSON is wrong it asks her once more, then shows her raw answer. Every import, read and save is written to `43.1_inbox_audit`: who, when, the file, MIRA's raw answer and what the user changed before Save.

Tests use a local mock of MIRA's API (`lib/dev/miraMock.ts`) and never call the real one: `npm test`.
