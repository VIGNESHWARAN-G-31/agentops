# Relyra AI ChatGPT App

Relyra AI is an MCP-backed ChatGPT App and standalone web demo. Both surfaces use the same ResolveOps Run Bundle.

## Tool prompts

1. `Review the ResolveOps agent team.`
2. `Run the late refund scenario with Relyra AI.`
3. `Open the Relyra AI runtime cockpit.`
4. `Request an engineering fix for the unsafe refund scenario.`
5. `Rerun the evidence-precedence policy evaluation.`

## Public deployment checklist

- Deploy this repository to Vercel and record the stable `https://<domain>/api/mcp` endpoint.
- Set `OPENAI_API_KEY` only in Vercel environment variables; it is optional because deterministic local mode remains available.
- Verify `/api/mcp` in ChatGPT Developer Mode before submission.
- Complete individual or business verification and required app-management permissions in the OpenAI Platform Dashboard.
- Use the public privacy policy at `/privacy` and support page at `/support` in the plugin submission form.
- Submit the MCP-backed app as a plugin with the test prompts above and screenshots of the inline card and fullscreen cockpit.

## Local validation

```bash
npm run build
npm run dev
```

The standalone demo runs at `http://localhost:3001`. The MCP endpoint is `http://localhost:3001/api/mcp`; use a public HTTPS Vercel deployment for ChatGPT Developer Mode and public submission.
