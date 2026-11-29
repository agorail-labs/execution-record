# Run 3 (AP2) — preflight result: NOT CONSTRUCTIBLE as shipped

Stack: google-agentic-commerce/AP2 @ e1ea56db72a6385bce3e5c1112b3a56ce60acb43
(2026-04-29), code/samples/python. Preflight run 2026-11-29; the run was
stopped at preflight, per instructions. Nothing was installed or executed.

Why it cannot be run under this experiment's constraints (no credentials
on the machine, no model calls):

1. The merchant agent's executor is LLM-routed as shipped.
   src/common/base_server_executor.py:69 constructs `genai.Client()` in
   BaseServerExecutor.__init__, and lines 71-73 hand it to a
   FunctionCallResolver, whose job (function_call_resolver.py) is to use
   the LLM to identify which tool a request invokes. Every merchant
   request — including create_checkout — passes through that resolver.
2. The merchant's catalog sub-agent is also an LLM call:
   src/roles/merchant_agent/sub_agents/catalog_agent.py:50 builds a
   genai.Client and line 70 calls model "gemini-3.1-flash-lite-preview".
3. The samples' own README requires the credential:
   code/samples/python/README.md lines 34/42 and repo README.md line 81:
   "Set the GOOGLE_API_KEY environment variable."

So the merchant role cannot process a single scripted request without
(a) a Google API credential present and (b) Gemini model calls doing the
tool routing. Both are prohibited for these runs. Scripting "directly
against the merchants" does not avoid it: the A2A endpoint is the same
executor. Calling the merchant's internal Python tool functions
(tools.create_checkout) directly would no longer be running the sample
as shipped, so it was not done — recorded as not constructible, not
worked around.

What would be constructible if the constraints changed (not attempted):
duplicate src/roles/merchant_agent on a second port with its own catalog
data and its own signing key (tools.py _get_merchant_signing_key /
_create_jwt produce the merchant-signed checkout mandate JWT), drive
both to the mandate stage, keep both signed mandates, complete one.
