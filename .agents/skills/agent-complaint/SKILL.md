---
name: agent-complaint
description: File or comment on a countertek/lynx-pawprint agent-complaint GitHub issue after a task when concrete repository friction cost measurable effort or required a workaround. Do not use mid-task, for security holes, or from nightly complaint-fix tasks.
---

# Agent Complaint Loop (`countertek/lynx-pawprint`)

Record concrete repository friction in `countertek/lynx-pawprint` after finishing a task so recurring issues can be triaged and fixed safely overnight.

## When to File

1. **Mid-task:** Finish the primary task first; never detour to fix unrelated friction. Note the failing command, error, extra minutes/retries, and workaround used.
2. **Post-task (before final report or merge card):** Run this skill when concrete repo friction (broken script, flaky test, misleading doc, lint/typecheck edge case) cost measurable effort or required a workaround. Skip typos and self-inflicted mistakes.
3. **Same repo only:** File and comment only in `countertek/lynx-pawprint`. Never file on or link to another repository.
4. **Loop-breaker:** Nightly complaint-fix tasks and fenced `unsafe_data_reader` tasks never file or comment. Write at most one issue or occurrence comment per root cause per task.

## Public-Repository Redaction (Mandatory Before Any Write)

`countertek/lynx-pawprint` is public. Strip all of the following before posting:

- **Secrets:** API keys, tokens, cookies, passwords, `.env` values, credentials, and secret names.
- **Personal and customer data:** real names, emails, or production payloads. Use `.invalid` emails and synthetic fixtures only.
- **Machine and app internals:** absolute paths (`/Users/...`), computer or login names, IP/SSH addresses, task keys, card text, and raw crash dumps. Use repo-relative paths only.
- **Private context:** Never mention private repositories or private consumer details.

## Security Holes — Never File on GitHub

If you discover a security issue (auth/session bypass, privilege escalation, data leak, injection, XSS, SSRF, exposed credentials, broken access control, or unsafe deserialization):

- Never open or comment on a GitHub issue.
- Escalate privately via a note card titled `Security finding in countertek/lynx-pawprint: <short summary>` (or a `needs_firstmate` report) containing severity, file/symbol, impact, safe repro, and recommended next step.

## Deduplication and Filing Steps

1. Read open complaints in `countertek/lynx-pawprint`:

   ```sh
   infinitary-forge-axi read \
     --path "/repos/countertek/lynx-pawprint/issues?labels=agent-complaint&state=open&per_page=100" \
     --fields number --fields title --fields labels.name
   ```

2. Match by root cause (same script, test, lint rule, doc gap, or subsystem). Read the top 2–3 issue bodies when unsure.
3. Write via `infinitary-forge-axi write`:
   - **Shipping tasks on `countertek/lynx-pawprint`:** write directly without `--allowance`.
   - **Answer tasks on `countertek/lynx-pawprint`:** pass `--allowance d:agent-complaints-everywhere`.
   - **Duplicate root cause:** post one occurrence comment to `POST /repos/countertek/lynx-pawprint/issues/{number}/comments`.
   - **New root cause:** open one issue at `POST /repos/countertek/lynx-pawprint/issues` with `"labels": ["agent-complaint"]`.

## Templates

### New Issue Body

```markdown
## Summary
One sentence: what went wrong and where.

## Reproduction
The smallest command, file path, or sequence that triggers it (repo-relative paths only).

## Cost
- Severity: low | medium | high
- Extra time and retries: about 8 min, 2 retries
- Blast radius: one script | a test suite | build or CI | repo-wide

## Workaround used
The exact steps that got past it.

## Suggested safe fix
Optional: the smallest fix, only when confident.

<!-- complaint-occurrence v1 cost=low|medium|high -->
```

### Occurrence Comment Body

```markdown
Hit again.

- Cost: medium, about 6 min, 1 retry
- What differed: ...
- Workaround used: ...

<!-- complaint-occurrence v1 cost=medium -->
```
