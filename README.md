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

## Document import and Ask MIRA

The Inbox has **one upload box**, "Add a document". It takes a PI, quote, PO, payment slip, BL or AWB as a PDF, photo, Excel or CSV file. ICAPROC's own reader (Claude, server only) finds the type and makes a draft. The person checks the draft beside the file and presses Save. Nothing is written before Save.

**Ask MIRA** (`/inbox/mira`) is a chat with MIRA, the Hermes agent, so nobody has to go back and forth between Telegram and ICAPROC. Ask her anything (for example what a supplier said in a Basecamp channel). Paste a picture, drop files or attach them (up to 10 files, 20 MB each). When she enters data, it comes back as a draft in the Inbox and goes through the same review and Save. She has no direct write into ICAPROC.

Only the **owner** and **buy_admin** roles can import, review, save or chat. Sales never sees these drafts, their files or supplier names. A person sees their own chats; the owner sees all of them.

### Environment variables (server only)

| Name | Value |
| --- | --- |
| `MIRA_API_URL` | `https://mira-api.srv1938892.hstgr.cloud/v1` |
| `MIRA_API_KEY` | MIRA's API key. The owner sets it. Never commit it, log it or paste it in chat. |

Set both in Vercel → project **supabase** → Settings → Environment Variables → Production (and Preview if you test there), then redeploy. Do **not** give them a `NEXT_PUBLIC_` prefix: the key must never reach the browser. Locally, put them in `.env.local`, which git ignores.

If a variable is missing, the chat answers with a message that names the variable. MIRA has 120 seconds to answer.

### Database

Apply, in this order, before the code that needs them goes live:

1. `migrations/inbox_mira_import.sql` (+ `_grants`): MIRA rows, the audit table `43.1_inbox_audit`, `can_import_documents()`, storage rules for `mira/`.
2. `migrations/inbox_payments_mira_chat.sql`: `43.0.cost_ids`, source `chat`, document type `payment`, the chat table `43.2_mira_chat` and the private bucket `mira-chat` with its rules.

### How to use it

1. Open **Inbox** and drop the file in **Add a document**, or open **Ask MIRA** and ask her.
2. Open the draft (**Review and save**). Change the type (Quote / PI, PO, Payment) if it is wrong.
3. Check every field beside the file. Red fields block Save; amber ones need a look.
4. Press Save. A quote is saved as Open; a PO as Draft under an Accepted quote; a payment is recorded on its PO (amount per PO, bank fee, account). The Inbox row becomes Done and links to the deal.

How the chat works: files go to the person's own folder in the private `mira-chat` bucket. The server sends pictures to MIRA as pictures; if her API refuses pictures, it sends their OCR text and a download link valid for one hour instead. Other files go as their text and a link. MIRA writes an entry as an `icaproc-draft` block; the server checks it and makes the Inbox draft. Every message is kept in `43.2_mira_chat`; every draft, read and save is in `43.1_inbox_audit`.

Tests use a local mock of MIRA's API (`lib/dev/miraMock.ts`) and never call the real one: `npm test`.
